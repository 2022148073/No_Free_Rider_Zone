// Sample data for guest mode. Owner: C
// The guest wallet is Minji. Projects at every stage let each screen be checked right away (frontend/CLAUDE.md "Sample projects").
// - Business 101 - Team 3 : invited, not joined yet (S4 → start of the full flow, used by e2e)
// - The other six        : one each in recruiting / agreement / signing / active / cleanup / settled
// Wallet addresses are not real keys.

import { slugify, toDateInput, USDC } from "./format";
import type { DemoState, Member, Person, Project, Review, Task, TaskStatus, WorkingStyle } from "./types";

/** Bump when the sample structure changes → discards the old saved state and starts from the new sample data */
export const DEMO_VERSION = 2;

export const ME: Person = { wallet: "7xK2mQ4vR8sT3nWc6HdJ1aZbE5uFgLpY2qXr7k9fQ", name: "Minji" };

export const JUNHO: Person = { wallet: "Jun8hqR3cW5tVx2mNp7sK4dFgH6jL9aBzE1yT5uQ", name: "Junho" };
export const SEOYEON: Person = { wallet: "Se8yQn4pR7tWc2xVm5kH3jFd9gL6aZbN1uE7rT2w", name: "Seoyeon" };
export const TAEWOO: Person = { wallet: "Tae3wQo8pR5tYc2xVn7mK4dHj6gF9aLzB1sE5uQy", name: "Taewoo" };
export const HYERIN: Person = { wallet: "Hye7rN4pQ2tWc8xVm5kJ3dFg9hL6aZbR1uE7sT3n", name: "Hyerin" };
export const DOHYUN: Person = { wallet: "Doh5yN8pQ3tWc2xVm7kJ4dFg6hL9aZbR1uE5sT2k", name: "Dohyun" };

/** People added when simulating teammate deposits in a new project */
export const DEMO_TEAMMATES: Person[] = [JUNHO, SEOYEON, TAEWOO, HYERIN, DOHYUN];

const STYLES: Record<string, WorkingStyle> = {
  Junho: { good: ["Research"], avoid: ["Video"], hours: 6, busyStart: "", busyEnd: "", notes: "" },
  Seoyeon: { good: ["Slides/Design"], avoid: ["Coding"], hours: 4, busyStart: "", busyEnd: "", notes: "" },
  Taewoo: { good: ["Presenting"], avoid: ["Writing"], hours: 4, busyStart: "", busyEnd: "", notes: "" },
  Hyerin: { good: ["Coding"], avoid: [], hours: 8, busyStart: "", busyEnd: "", notes: "" },
  Dohyun: { good: ["Video", "Coordination"], avoid: [], hours: 5, busyStart: "", busyEnd: "", notes: "" },
};

export function demoMember(person: Person, paid = true): Member {
  return { ...person, paid, signed: false, claimed: false, workingStyle: STYLES[person.name] ?? null };
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export const SEED_PROJECT_ID = "p-b101-team3";

/** Sample project ids per stage (for screens and tests) */
export const SEED_IDS = {
  invited: SEED_PROJECT_ID,
  recruiting: "p-mkt201-team1",
  agreement: "p-ds301-team2",
  signing: "p-design-team5",
  active: "p-econ210-team4",
  cleanup: "p-hist150-team6",
  settled: "p-stat110-team8",
} as const;

// ---------- Builders ----------

interface TaskOpts {
  description?: string;
  criteria?: string[];
  /** Original assignee of a taken-over task */
  original?: Person;
  /** Approvers when in review/done */
  approvedBy?: Person[];
  /** Rejection reason (progress status) */
  feedback?: string;
  /** Submission time */
  at?: number;
}

function task(projectId: string, title: string, assignee: Person, points: number, status: TaskStatus, due: number, o: TaskOpts = {}): Task {
  const criteria = o.criteria ?? ["Meets the agreed scope", "Sources or data cited", "Shared with the team"];
  const at = o.at ?? due - 2 * DAY;
  const submitted = status === "review" || status === "done";
  const reviews: Review[] = (o.approvedBy ?? []).map((p, i) => ({ reviewer: p.wallet, decision: "approved", reason: "", at: at + (i + 1) * HOUR }));
  return {
    id: `${projectId}-${slugify(title)}`,
    title,
    description: o.description ?? `${title} for the team assignment.`,
    criteria,
    assignee: assignee.wallet,
    originalAssignee: o.original?.wallet ?? null,
    points,
    due: toDateInput(due),
    hours: null,
    why: null,
    status,
    submission: submitted
      ? { checked: criteria.map((_, i) => i), url: `https://docs.example/${slugify(title)}`, note: `${title} is ready for team review.`, fileName: null, at }
      : null,
    reviews,
    feedback: o.feedback ?? null,
    doneAt: status === "done" ? at + 3 * HOUR : null,
    approvedBy: status === "done" ? reviews.map((r) => r.reviewer) : [],
  };
}

interface ProjectOpts {
  id: string;
  name: string;
  leader: Person;
  members: Member[];
  depositUsdc: number;
  status: Project["status"];
  createdAt: number;
  deadline: number;
  depositDeadline?: number;
  cleanupEndsAt?: number | null;
  tasks?: Task[];
  changeRequests?: Project["changeRequests"];
  description?: string;
}

function project(o: ProjectOpts): Project {
  return {
    id: o.id,
    name: o.name,
    description: o.description ?? "",
    leader: o.leader.wallet,
    depositUnits: o.depositUsdc * USDC,
    teamSize: o.members.length,
    createdAt: o.createdAt,
    depositDeadline: o.depositDeadline ?? o.createdAt + 48 * HOUR,
    deadline: o.deadline,
    cleanupEndsAt: o.cleanupEndsAt ?? null,
    status: o.status,
    members: o.members,
    tasks: o.tasks ?? [],
    changeRequests: o.changeRequests ?? [],
    inviteCode: o.id.replace(/^p-/, ""),
    draft: null,
  };
}

/** Members of a project that has been signed (started or later) */
function signed(...people: Person[]): Member[] {
  return people.map((p) => ({ ...demoMember(p), signed: true }));
}

// ---------- Sample projects ----------

export function seedState(now: number): DemoState {
  // 1. Invited (S4): 3/4 deposited, only my seat left
  const b101: Project = {
    ...project({
      id: SEED_IDS.invited,
      name: "Business 101 - Team 3",
      description: "Business 101 group assignment",
      leader: JUNHO,
      members: [demoMember(JUNHO), demoMember(SEOYEON), demoMember(TAEWOO)],
      depositUsdc: 10,
      status: "recruiting",
      createdAt: now - 2 * HOUR,
      depositDeadline: now + 47 * HOUR + 32 * 60_000,
      deadline: now + 7 * DAY,
    }),
    teamSize: 4,
    inviteCode: "b101-team3",
  };

  // 2. Recruiting (S5): I am the leader, Dohyun has not paid + 1 open seat
  const recruiting: Project = {
    ...project({
      id: SEED_IDS.recruiting,
      name: "Marketing 201 - Team 1",
      leader: ME,
      members: [{ ...demoMember(ME), workingStyle: null }, demoMember(HYERIN), demoMember(DOHYUN, false)],
      depositUsdc: 5,
      status: "recruiting",
      createdAt: now - 28 * HOUR,
      depositDeadline: now + 20 * HOUR,
      deadline: now + 10 * DAY,
    }),
    teamSize: 4,
  };

  // 3. Writing the agreement (S7): 70/100 points, Hyerin has no task → validation warning + change request
  const agreementDeadline = now + 12 * DAY;
  const agreement = project({
    id: SEED_IDS.agreement,
    name: "Data Science 301 - Team 2",
    leader: SEOYEON,
    members: [demoMember(SEOYEON), { ...demoMember(ME), workingStyle: { good: ["Writing", "Coordination"], avoid: ["Coding"], hours: 6, busyStart: "", busyEnd: "", notes: "" } }, demoMember(HYERIN)],
    depositUsdc: 15,
    status: "agreement",
    createdAt: now - 3 * DAY,
    deadline: agreementDeadline,
    tasks: [
      task(SEED_IDS.agreement, "Data cleaning", ME, 40, "ready", agreementDeadline - DAY, { criteria: ["No missing values", "Cleaning notebook shared"] }),
      task(SEED_IDS.agreement, "Model training", SEOYEON, 30, "ready", agreementDeadline - DAY, { criteria: ["Baseline model", "Accuracy report"] }),
    ],
    changeRequests: [{ author: SEOYEON.wallet, note: "Hyerin still needs a task — maybe the final report?", at: now - 5 * HOUR }],
  });

  // 4. Signing (S10): Dohyun and Junho signed, Seoyeon and I have not → 2 of 4
  const signingDeadline = now + 9 * DAY;
  const signing: Project = {
    ...project({
      id: SEED_IDS.signing,
      name: "Design Thinking - Team 5",
      leader: DOHYUN,
      members: [demoMember(DOHYUN), demoMember(ME), demoMember(JUNHO), demoMember(SEOYEON)],
      depositUsdc: 10,
      status: "signing",
      createdAt: now - 4 * DAY,
      deadline: signingDeadline,
      tasks: [
        task(SEED_IDS.signing, "User interviews", JUNHO, 25, "ready", signingDeadline - DAY, { criteria: ["5 interviews", "Interview notes"] }),
        task(SEED_IDS.signing, "Persona and journey map", SEOYEON, 25, "ready", signingDeadline - DAY, { criteria: ["2 personas", "Journey map"] }),
        task(SEED_IDS.signing, "Prototype", ME, 25, "ready", signingDeadline - DAY, { criteria: ["Clickable prototype", "3 key flows"] }),
        task(SEED_IDS.signing, "Usability test report", DOHYUN, 25, "ready", signingDeadline - DAY, { criteria: ["3 test sessions", "Findings summary"] }),
      ],
    }),
  };
  signing.members.forEach((m) => (m.signed = m.wallet === DOHYUN.wallet || m.wallet === JUNHO.wallet));

  // 5. In progress (S11–S13): 1 waiting for my review, 1 of my tasks rejected, 2 done, Taewoo has not started
  const activeDeadline = now + 3 * DAY;
  const A = SEED_IDS.active;
  const active = project({
    id: A,
    name: "Economics 210 - Team 4",
    leader: ME,
    members: signed(ME, JUNHO, SEOYEON, TAEWOO),
    depositUsdc: 8,
    status: "active",
    createdAt: now - 6 * DAY,
    deadline: activeDeadline,
    tasks: [
      task(A, "Literature review", JUNHO, 20, "review", activeDeadline - DAY, { criteria: ["8 academic sources", "Annotated bibliography"], approvedBy: [SEOYEON], at: now - 10 * HOUR }),
      task(A, "Data analysis", ME, 30, "progress", activeDeadline - DAY, {
        criteria: ["Cleaned dataset", "3 charts", "Method notes"],
        feedback: "Add a chart for the 2020–2024 trend.",
      }),
      task(A, "Policy brief", SEOYEON, 25, "done", activeDeadline - DAY, { approvedBy: [ME, JUNHO], at: now - 2 * DAY }),
      task(A, "Presentation", TAEWOO, 15, "ready", activeDeadline - DAY, { criteria: ["10-minute talk", "Slides shared"] }),
      task(A, "Summary handout", ME, 10, "done", activeDeadline - DAY, { approvedBy: [JUNHO, SEOYEON], at: now - DAY }),
    ],
  });

  // 6. Cleanup (S14): Dohyun's essay is unfinished → can be taken over
  const cleanupDeadline = now - DAY;
  const C = SEED_IDS.cleanup;
  const cleanup = project({
    id: C,
    name: "History 150 - Team 6",
    leader: HYERIN,
    members: signed(HYERIN, ME, DOHYUN),
    depositUsdc: 12,
    status: "cleanup",
    createdAt: now - 10 * DAY,
    deadline: cleanupDeadline,
    cleanupEndsAt: now + DAY,
    tasks: [
      task(C, "Primary sources", HYERIN, 35, "done", cleanupDeadline - DAY, { approvedBy: [ME, DOHYUN] }),
      task(C, "Timeline poster", ME, 35, "done", cleanupDeadline - DAY, { approvedBy: [HYERIN, DOHYUN] }),
      task(C, "Essay draft", DOHYUN, 30, "progress", cleanupDeadline - DAY, { criteria: ["2,000-word essay", "Citations in Chicago style"] }),
    ],
  });

  // 7. Settled (S15·S16): Junho took over Taewoo's task; Taewoo's remaining task was split among completers
  const settledDeadline = now - 5 * DAY;
  const S = SEED_IDS.settled;
  const settled = project({
    id: S,
    name: "Statistics 110 - Team 8",
    leader: JUNHO,
    members: signed(JUNHO, ME, SEOYEON, TAEWOO),
    depositUsdc: 10,
    status: "settled",
    createdAt: now - 14 * DAY,
    deadline: settledDeadline,
    cleanupEndsAt: now - 3 * DAY,
    tasks: [
      task(S, "Survey design", JUNHO, 25, "done", settledDeadline - DAY, { approvedBy: [ME, SEOYEON] }),
      task(S, "Data collection", ME, 25, "done", settledDeadline - DAY, { approvedBy: [JUNHO, SEOYEON] }),
      task(S, "Regression analysis", SEOYEON, 25, "done", settledDeadline - DAY, { approvedBy: [ME, JUNHO] }),
      task(S, "Final slides", JUNHO, 15, "done", settledDeadline, { original: TAEWOO, approvedBy: [ME, SEOYEON], at: now - 4 * DAY }),
      task(S, "Q&A prep", TAEWOO, 10, "ready", settledDeadline - DAY),
    ],
  });

  return {
    version: DEMO_VERSION,
    wallet: null,
    projects: [b101, recruiting, agreement, signing, active, cleanup, settled],
    invitations: [{ projectId: b101.id, from: JUNHO.wallet, at: now - HOUR }],
    filter: "All",
  };
}
