// 목업 시드 데이터. 소유자: C
// 연결한 목업 지갑 = Minji. "Business 101 - Team 3"은 Junho가 만든 프로젝트이고 Minji는 초대받은 상태(S4)로 시작한다.
// 지갑 주소는 실제 키가 아니다.

import { USDC } from "./format";
import type { DemoState, Member, Person, Project, WorkingStyle } from "./types";

export const DEMO_VERSION = 1;

export const ME: Person = { wallet: "7xK2mQ4vR8sT3nWc6HdJ1aZbE5uFgLpY2qXr7k9fQ", name: "Minji" };

export const JUNHO: Person = { wallet: "Jun8hqR3cW5tVx2mNp7sK4dFgH6jL9aBzE1yT5uQ", name: "Junho" };
export const SEOYEON: Person = { wallet: "Se8yQn4pR7tWc2xVm5kH3jFd9gL6aZbN1uE7rT2w", name: "Seoyeon" };
export const TAEWOO: Person = { wallet: "Tae3wQo8pR5tYc2xVn7mK4dHj6gF9aLzB1sE5uQy", name: "Taewoo" };

/** 새 프로젝트에서 "팀원 입금 시뮬레이션" 때 채워 넣는 사람들 */
export const DEMO_TEAMMATES: Person[] = [
  JUNHO,
  SEOYEON,
  TAEWOO,
  { wallet: "Hye7rN4pQ2tWc8xVm5kJ3dFg9hL6aZbR1uE7sT3n", name: "Hyerin" },
  { wallet: "Doh5yN8pQ3tWc2xVm7kJ4dFg6hL9aZbR1uE5sT2k", name: "Dohyun" },
];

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

export function seedState(now: number): DemoState {
  const b101: Project = {
    id: SEED_PROJECT_ID,
    name: "Business 101 - Team 3",
    description: "Business 101 group assignment",
    leader: JUNHO.wallet,
    depositUnits: 10 * USDC,
    teamSize: 4,
    createdAt: now - 2 * HOUR,
    depositDeadline: now + 47 * HOUR + 32 * 60_000,
    deadline: now + 7 * DAY,
    cleanupEndsAt: null,
    status: "recruiting",
    members: [demoMember(JUNHO), demoMember(SEOYEON), demoMember(TAEWOO)],
    tasks: [],
    changeRequests: [],
    inviteCode: "b101-team3",
    draft: null,
  };
  return {
    version: DEMO_VERSION,
    wallet: null,
    projects: [b101],
    invitations: [{ projectId: b101.id, from: JUNHO.wallet, at: now - HOUR }],
    filter: "All",
  };
}
