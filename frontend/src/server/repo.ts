// Off-chain data repository + access control. Route Handlers call it with the session wallet (actor). Owner: C
// - Access: project data is read and written only by project_members (people who joined by invite). Leader-only actions require role = leader.
// - Hashes (meta/content/submission/agreement) are always recomputed on the server with lib/solana/hash.ts. Client-sent hashes are never accepted.
// - Only draft/failed records can be edited. pending and confirmed cannot (confirmed is also blocked by a DB trigger).
// - On-chain values (deposits, status, points, assignees, signatures, approvals, refunds, settlement) are never stored or computed here.
import { randomBytes } from "node:crypto";

import { PublicKey } from "@solana/web3.js";

import type {
  AgreementDto,
  DraftDto,
  DraftTaskDto,
  InviteDto,
  InvitePreviewDto,
  MemberDto,
  NotificationDto,
  ProfileDto,
  ProjectDetailDto,
  ProjectDto,
  SubmissionDto,
  SyncDto,
  SyncStatus,
  TaskContentDto,
  TaskContentInput,
  WorkingStyleDto,
} from "@/lib/backend/types";
import { agreementHashFromChain, projectMetaHash, submissionHash, taskContentHash } from "../lib/solana/hash";
import { projectPda } from "../lib/solana/pda";

import { getDb } from "./db";
import { badRequest, conflict, forbidden, notFound } from "./errors";

type Row = Record<string, unknown>;
const db = () => getDb();

const sync = (r: Row): SyncDto => ({ status: r.sync_status as SyncStatus, txSignature: (r.tx_signature as string) ?? null });
const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : String(v));

// ---------- Users ----------

export async function getProfile(wallet: string): Promise<ProfileDto | null> {
  const rows = await db().query("select wallet, display_name from users where wallet = $1", [wallet]);
  return rows[0] ? { wallet, displayName: rows[0].display_name as string } : null;
}

export async function upsertProfile(wallet: string, displayName: string): Promise<ProfileDto> {
  await db().query(
    `insert into users (wallet, display_name) values ($1, $2)
     on conflict (wallet) do update set display_name = excluded.display_name, updated_at = now()`,
    [wallet, displayName],
  );
  return { wallet, displayName };
}

async function requireProfile(wallet: string) {
  if (!(await getProfile(wallet))) throw badRequest("Set your display name first.");
}

// ---------- Access ----------

export async function memberRole(projectId: string, wallet: string): Promise<"leader" | "member" | null> {
  const rows = await db().query("select role from project_members where project_id = $1 and wallet = $2", [projectId, wallet]);
  return (rows[0]?.role as "leader" | "member") ?? null;
}

export async function requireMember(projectId: string, wallet: string) {
  const role = await memberRole(projectId, wallet);
  if (!role) throw forbidden("You are not a member of this project.");
  return role;
}

export async function requireLeader(projectId: string, wallet: string) {
  if ((await requireMember(projectId, wallet)) !== "leader") throw forbidden("Only the project leader can do this.");
}

// ---------- Projects ----------

function randomU64(): bigint {
  return randomBytes(8).readBigUInt64LE() & ((1n << 63n) - 1n); // 63 bits, safe in both JS and the DB
}

async function membersOf(projectId: string): Promise<MemberDto[]> {
  const rows = await db().query(
    `select m.wallet, u.display_name, m.role, m.joined_at from project_members m join users u on u.wallet = m.wallet
     where m.project_id = $1 order by (m.role = 'leader') desc, m.joined_at`,
    [projectId],
  );
  return rows.map((r) => ({ wallet: r.wallet as string, displayName: r.display_name as string, role: r.role as MemberDto["role"], joinedAt: iso(r.joined_at) }));
}

function toProject(r: Row, members: MemberDto[], me: string): ProjectDto {
  return {
    id: r.id as string,
    name: r.name as string,
    description: r.description as string,
    leader: r.leader_wallet as string,
    onchainProjectId: String(r.onchain_project_id),
    projectPda: r.project_pda as string,
    metaHash: r.meta_hash as string,
    sync: sync(r),
    members,
    myRole: members.find((m) => m.wallet === me)?.role ?? "member",
    createdAt: iso(r.created_at),
  };
}

/** Creates a project draft. The server picks project_id, the PDA and meta_hash for create_project */
export async function createProject(actor: string, input: { name: string; description: string }): Promise<ProjectDto> {
  await requireProfile(actor);
  const onchainId = randomU64();
  const pda = projectPda(new PublicKey(actor), onchainId).toBase58();
  const metaHash = await projectMetaHash(input);
  const rows = await db().query(
    `insert into projects (leader_wallet, onchain_project_id, project_pda, name, description, meta_hash)
     values ($1, $2, $3, $4, $5, $6) returning *`,
    [actor, onchainId.toString(), pda, input.name, input.description, metaHash],
  );
  await db().query("insert into project_members (project_id, wallet, role) values ($1, $2, 'leader')", [rows[0].id, actor]);
  return toProject(rows[0], await membersOf(rows[0].id as string), actor);
}

export async function listProjects(actor: string): Promise<ProjectDto[]> {
  const rows = await db().query(
    `select p.* from projects p join project_members m on m.project_id = p.id and m.wallet = $1 order by p.created_at desc`,
    [actor],
  );
  return Promise.all(rows.map(async (r) => toProject(r, await membersOf(r.id as string), actor)));
}

async function projectRow(projectId: string): Promise<Row> {
  const rows = await db().query("select * from projects where id = $1", [projectId]);
  if (!rows[0]) throw notFound("Project not found.");
  return rows[0];
}

/** Leader only, and only before it is on-chain (draft/failed): change name and description */
export async function updateProjectMeta(actor: string, projectId: string, input: { name: string; description: string }) {
  await requireLeader(projectId, actor);
  const metaHash = await projectMetaHash(input);
  const rows = await db().query(
    `update projects set name = $2, description = $3, meta_hash = $4, sync_status = 'draft', tx_signature = null, updated_at = now()
     where id = $1 and sync_status in ('draft', 'failed') returning *`,
    [projectId, input.name, input.description, metaHash],
  );
  if (!rows[0]) throw conflict("The project was already sent on-chain. Its name and description can no longer change.");
  return toProject(rows[0], await membersOf(projectId), actor);
}

export async function getProjectDetail(actor: string, projectId: string): Promise<ProjectDetailDto> {
  await requireMember(projectId, actor);
  const p = await projectRow(projectId);
  const [members, styles, tasks, draft, agreement, crs, subs] = await Promise.all([
    membersOf(projectId),
    db().query("select *, busy_start::text as bs, busy_end::text as be from working_styles where project_id = $1", [projectId]),
    db().query("select *, due::text as due_s from tasks where project_id = $1 order by task_index nulls last, created_at", [projectId]),
    db().query("select * from ai_drafts where project_id = $1 and status = 'draft' order by created_at desc limit 1", [projectId]),
    db().query("select * from agreements where project_id = $1 order by version desc limit 1", [projectId]),
    db().query("select * from change_requests where project_id = $1 order by created_at", [projectId]),
    db().query(
      `select s.*, exists (select 1 from submission_files f where f.submission_id = s.id) as has_file
       from submissions s join tasks t on t.id = s.task_id where t.project_id = $1 order by s.created_at`,
      [projectId],
    ),
  ]);
  const reviews = subs.length
    ? await db().query("select * from reviews where submission_id = any($1::uuid[]) order by created_at", [subs.map((s) => s.id)])
    : [];
  return {
    ...toProject(p, members, actor),
    workingStyles: Object.fromEntries(styles.map((s) => [s.wallet as string, toStyle(s)])),
    tasks: tasks.map(toTask),
    draft: draft[0] ? toDraft(draft[0]) : null,
    agreement: agreement[0] ? toAgreement(agreement[0]) : null,
    changeRequests: crs.map((c) => ({
      id: c.id as string,
      author: c.author as string,
      note: c.note as string,
      agreementVersion: (c.agreement_version as number) ?? null,
      createdAt: iso(c.created_at),
    })),
    submissions: subs.map((s) => toSubmission(s, reviews.filter((r) => r.submission_id === s.id))),
  };
}

// ---------- Invites ----------

export async function createInvite(actor: string, projectId: string, maxUses: number, ttlHours: number): Promise<InviteDto> {
  await requireLeader(projectId, actor);
  const code = randomBytes(12).toString("base64url");
  const rows = await db().query(
    `insert into invites (code, project_id, created_by, expires_at, max_uses) values ($1, $2, $3, now() + make_interval(hours => $4), $5) returning *`,
    [code, projectId, actor, ttlHours, maxUses],
  );
  return { code, expiresAt: iso(rows[0].expires_at), maxUses, uses: 0 };
}

async function validInvite(code: string): Promise<Row> {
  const rows = await db().query("select * from invites where code = $1 and revoked_at is null and expires_at > now() and uses < max_uses", [code]);
  if (!rows[0]) throw notFound("This invitation link is invalid or expired.");
  return rows[0];
}

export async function previewInvite(actor: string, code: string): Promise<InvitePreviewDto> {
  const inv = await validInvite(code);
  const p = await projectRow(inv.project_id as string);
  const members = await membersOf(p.id as string);
  return {
    code,
    projectId: p.id as string,
    projectName: p.name as string,
    description: p.description as string,
    leaderName: members.find((m) => m.role === "leader")?.displayName ?? "",
    memberCount: members.length,
    expiresAt: iso(inv.expires_at),
    alreadyMember: members.some((m) => m.wallet === actor),
  };
}

/** Accept an invite → added to the off-chain access list. Joining on-chain (join_project deposit) is a separate transaction */
export async function acceptInvite(actor: string, code: string): Promise<{ projectId: string }> {
  await requireProfile(actor);
  const inv = await validInvite(code);
  const projectId = inv.project_id as string;
  if (await memberRole(projectId, actor)) return { projectId };
  // Increment the use count atomically (concurrent accepts never exceed max_uses)
  const used = await db().query(
    "update invites set uses = uses + 1 where code = $1 and revoked_at is null and expires_at > now() and uses < max_uses returning project_id",
    [code],
  );
  if (!used[0]) throw notFound("This invitation link is invalid or expired.");
  await db().query("insert into project_members (project_id, wallet, role, invite_code) values ($1, $2, 'member', $3) on conflict do nothing", [projectId, actor, code]);
  const leader = (await projectRow(projectId)).leader_wallet as string;
  await notify(leader, projectId, "invite_accepted", { wallet: actor });
  return { projectId };
}

// ---------- Working styles ----------

function toStyle(r: Row): WorkingStyleDto {
  return {
    good: r.good as string[],
    avoid: r.avoid as string[],
    hours: r.hours as number,
    busyStart: (r.bs as string) ?? "",
    busyEnd: (r.be as string) ?? "",
    notes: r.notes as string,
  };
}

/** Saves only one's own */
export async function saveWorkingStyle(actor: string, projectId: string, s: WorkingStyleDto) {
  await requireMember(projectId, actor);
  await db().query(
    `insert into working_styles (project_id, wallet, good, avoid, hours, busy_start, busy_end, notes)
     values ($1, $2, $3, $4, $5, $6, $7, $8)
     on conflict (project_id, wallet) do update set good = excluded.good, avoid = excluded.avoid, hours = excluded.hours,
       busy_start = excluded.busy_start, busy_end = excluded.busy_end, notes = excluded.notes, updated_at = now()`,
    [projectId, actor, s.good, s.avoid, s.hours, s.busyStart || null, s.busyEnd || null, s.notes],
  );
}

// ---------- Task content ----------

function toTask(r: Row): TaskContentDto {
  return {
    id: r.id as string,
    taskIndex: (r.task_index as number) ?? null,
    taskPda: (r.task_pda as string) ?? null,
    title: r.title as string,
    description: r.description as string,
    criteria: r.criteria as string[],
    due: (r.due_s as string) ?? String(r.due),
    hours: r.hours === null || r.hours === undefined ? null : Number(r.hours),
    why: (r.why as string) ?? null,
    contentHash: r.content_hash as string,
    sync: sync(r),
    startedAt: r.started_at ? iso(r.started_at) : null,
    pending: r.pending_hash
      ? { content: r.pending_content as TaskContentInput, hash: r.pending_hash as string, txSignature: (r.pending_tx as string) ?? null }
      : null,
  };
}

async function taskRow(projectId: string, taskId: string): Promise<Row> {
  const rows = await db().query("select *, due::text as due_s from tasks where id = $1 and project_id = $2", [taskId, projectId]);
  if (!rows[0]) throw notFound("Task not found.");
  return rows[0];
}

/**
 * Saves task content (idempotent: sending the same id again updates it).
 * - draft/failed: content changes directly.
 * - confirmed: the original stays; the revision goes to pending_* (promoted after update_task is confirmed).
 * - pending: rejected while waiting for the transaction result.
 */
export async function saveTaskContent(
  actor: string,
  projectId: string,
  taskId: string,
  c: TaskContentInput & { hours: number | null; why: string | null },
): Promise<TaskContentDto> {
  await requireMember(projectId, actor);
  const hash = await taskContentHash(c);
  const existing = await db().query("select sync_status from tasks where id = $1", [taskId]);
  if (!existing[0]) {
    const rows = await db().query(
      `insert into tasks (id, project_id, title, description, criteria, due, content_hash, hours, why, created_by)
       values ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10) returning *, due::text as due_s`,
      [taskId, projectId, c.title, c.description, JSON.stringify(c.criteria), c.due, hash, c.hours, c.why, actor],
    );
    return toTask(rows[0]);
  }
  const cur = await taskRow(projectId, taskId);
  const status = cur.sync_status as SyncStatus;
  if (status === "pending") throw conflict("This task is waiting for its on-chain transaction.");
  if (status === "confirmed") {
    const rows = await db().query(
      `update tasks set pending_content = $3::jsonb, pending_hash = $4, pending_tx = null, hours = $5, why = $6, updated_at = now()
       where id = $1 and project_id = $2 returning *, due::text as due_s`,
      [taskId, projectId, JSON.stringify({ title: c.title, description: c.description, criteria: c.criteria, due: c.due }), hash, c.hours, c.why],
    );
    return toTask(rows[0]);
  }
  const rows = await db().query(
    `update tasks set title = $3, description = $4, criteria = $5::jsonb, due = $6, content_hash = $7, hours = $8, why = $9,
       sync_status = 'draft', tx_signature = null, updated_at = now()
     where id = $1 and project_id = $2 and sync_status in ('draft', 'failed') returning *, due::text as due_s`,
    [taskId, projectId, c.title, c.description, JSON.stringify(c.criteria), c.due, hash, c.hours, c.why],
  );
  if (!rows[0]) throw conflict("This task changed on-chain status. Reload and try again.");
  return toTask(rows[0]);
}

/** "Start task" marker (recorded once). The route checks the assignee against the on-chain Task */
export async function markTaskStarted(actor: string, projectId: string, taskId: string) {
  await requireMember(projectId, actor);
  await taskRow(projectId, taskId);
  await db().query("update tasks set started_at = coalesce(started_at, now()) where id = $1 and project_id = $2", [taskId, projectId]);
}

/** Deletes only tasks not on-chain yet (draft/failed) */
export async function deleteTask(actor: string, projectId: string, taskId: string) {
  await requireMember(projectId, actor);
  const rows = await db().query("delete from tasks where id = $1 and project_id = $2 and sync_status in ('draft', 'failed') returning id", [taskId, projectId]);
  if (!rows[0]) {
    await taskRow(projectId, taskId); // 404 if missing
    throw conflict("This task is on-chain. Remove it with remove_task first.");
  }
}

// ---------- AI drafts ----------

function toDraft(r: Row): DraftDto {
  return {
    id: r.id as string,
    brief: r.brief as string,
    count: r.task_count as number,
    approach: r.approach as DraftDto["approach"],
    tasks: r.tasks as DraftTaskDto[],
    model: (r.model as string) ?? null,
    edited: r.edited as boolean,
    regenerationsLeft: r.regenerations_left as number,
    status: r.status as DraftDto["status"],
    createdAt: iso(r.created_at),
  };
}

/** Saves a draft. Proposed assignees must be project members; points are integers 1–100 totaling 100 */
export async function saveDraft(
  actor: string,
  projectId: string,
  d: { id: string | null; brief: string; count: number; approach: "even" | "strengths"; tasks: DraftTaskDto[]; model: string | null; edited: boolean; regenerationsLeft: number },
): Promise<DraftDto> {
  await requireMember(projectId, actor);
  const members = new Set((await membersOf(projectId)).map((m) => m.wallet));
  if (d.tasks.some((t) => t.assignee !== null && !members.has(t.assignee))) throw badRequest("A draft task is assigned to someone outside the project.");
  if (d.tasks.some((t) => !Number.isInteger(t.points) || t.points < 1 || t.points > 100)) throw badRequest("Each draft task needs 1–100 whole points.");
  if (d.tasks.reduce((s, t) => s + t.points, 0) !== 100) throw badRequest("Draft points must total 100.");
  const tasks = JSON.stringify(d.tasks);
  if (d.id) {
    const rows = await db().query(
      `update ai_drafts set brief = $3, task_count = $4, approach = $5, tasks = $6::jsonb, edited = $7, regenerations_left = $8, updated_at = now()
       where id = $1 and project_id = $2 and status = 'draft' returning *`,
      [d.id, projectId, d.brief, d.count, d.approach, tasks, d.edited, d.regenerationsLeft],
    );
    if (!rows[0]) throw notFound("Draft not found.");
    return toDraft(rows[0]);
  }
  await db().query("update ai_drafts set status = 'discarded', updated_at = now() where project_id = $1 and status = 'draft'", [projectId]);
  const rows = await db().query(
    `insert into ai_drafts (project_id, created_by, brief, task_count, approach, tasks, model, edited, regenerations_left)
     values ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9) returning *`,
    [projectId, actor, d.brief, d.count, d.approach, tasks, d.model, d.edited, d.regenerationsLeft],
  );
  return toDraft(rows[0]);
}

export async function closeDraft(actor: string, projectId: string, draftId: string, status: "applied" | "discarded") {
  await requireMember(projectId, actor);
  await db().query("update ai_drafts set status = $3, updated_at = now() where id = $1 and project_id = $2 and status = 'draft'", [draftId, projectId, status]);
}

// ---------- Agreements ----------

function toAgreement(r: Row): AgreementDto {
  return {
    version: r.version as number,
    content: r.content as Record<string, unknown>,
    agreementHash: r.agreement_hash as string,
    sync: sync(r),
    createdBy: r.created_by as string,
    createdAt: iso(r.created_at),
  };
}

/** On-chain snapshot used to compute the agreement (the route reads it from the RPC) */
export interface ChainAgreementSnapshot {
  project: string;
  depositLamports: bigint;
  teamSize: number;
  deadline: number;
  cleanupPeriod: number;
  /** on-chain agreement_version once this proposal is confirmed (= current + 1) */
  onchainVersion: number;
  tasks: { address: string; index: number; assignee: string; points: number; contentHash: string }[];
}

/**
 * Saves a new agreement version. agreement_hash is computed with hash.ts (agreementHashFromChain) from the actual on-chain tasks
 * (assignee, points, contentHash) and project values. Money values sent by the client are never used.
 */
export async function createAgreementVersion(actor: string, projectId: string, snap: ChainAgreementSnapshot, terms: string[]): Promise<AgreementDto> {
  await requireMember(projectId, actor);
  const p = await projectRow(projectId);
  if (p.project_pda !== snap.project) throw badRequest("On-chain project does not match this project.");
  const hash = await agreementHashFromChain({ address: snap.project, depositLamports: snap.depositLamports, teamSize: snap.teamSize, deadline: snap.deadline, cleanupPeriod: snap.cleanupPeriod }, snap.tasks);
  const rows0 = await db().query("select id, task_pda from tasks where project_id = $1 and task_pda is not null", [projectId]);
  const idByPda = new Map(rows0.map((r) => [r.task_pda as string, r.id as string]));
  const content = {
    project: snap.project,
    depositLamports: snap.depositLamports.toString(),
    teamSize: snap.teamSize,
    deadline: snap.deadline,
    cleanupPeriod: snap.cleanupPeriod,
    onchainVersion: snap.onchainVersion,
    tasks: snap.tasks.map((t) => ({ index: t.index, assignee: t.assignee, points: t.points, contentHash: t.contentHash, taskPda: t.address, taskId: idByPda.get(t.address) ?? null })),
    terms,
  };
  const rows = await db().query(
    `insert into agreements (project_id, version, content, agreement_hash, created_by)
     values ($1, coalesce((select max(version) from agreements where project_id = $1), 0) + 1, $2::jsonb, $3, $4) returning *`,
    [projectId, JSON.stringify(content), hash, actor],
  );
  return toAgreement(rows[0]);
}

export async function projectPdaOf(projectId: string): Promise<string> {
  return (await projectRow(projectId)).project_pda as string;
}

/** Deletes the DB row of a task whose remove_task was confirmed (even confirmed rows, since the on-chain account is closed) */
export async function deleteRemovedTask(taskId: string) {
  await db().query("delete from tasks where id = $1", [taskId]);
}

/** Whether this transaction signature is already used by another record (prevents reusing earlier or other projects' transactions) */
export async function txUsedElsewhere(signature: string, table: string, id: string): Promise<boolean> {
  const rows = await db().query(
    `select 1 from (
       select 'projects' as t, id::text as id, tx_signature from projects
       union all select 'tasks', id::text, tx_signature from tasks
       union all select 'tasks', id::text, pending_tx from tasks
       union all select 'agreements', project_id::text || ':' || version, tx_signature from agreements
       union all select 'submissions', id::text, tx_signature from submissions
       union all select 'reviews', id::text, tx_signature from reviews
     ) x where x.tx_signature = $1 and not (x.t = $2 and x.id = $3) limit 1`,
    [signature, table, id],
  );
  return rows.length > 0;
}

export async function addChangeRequest(actor: string, projectId: string, note: string) {
  await requireMember(projectId, actor);
  const v = await db().query("select max(version) as v from agreements where project_id = $1", [projectId]);
  await db().query("insert into change_requests (project_id, author, note, agreement_version) values ($1, $2, $3, $4)", [projectId, actor, note, v[0]?.v ?? null]);
  for (const m of await membersOf(projectId)) if (m.wallet !== actor) await notify(m.wallet, projectId, "change_requested", { author: actor });
}

// ---------- Submissions and reviews ----------

function toSubmission(r: Row, reviews: Row[]): SubmissionDto {
  return {
    id: r.id as string,
    taskId: r.task_id as string,
    submitter: r.submitter as string,
    url: r.url as string,
    note: r.note as string,
    fileName: (r.file_name as string) ?? null,
    checked: r.checked as number[],
    submissionHash: r.submission_hash as string,
    sync: sync(r),
    createdAt: iso(r.created_at),
    hasFile: r.has_file === true,
    reviews: reviews.map((v) => ({
      id: v.id as string,
      reviewer: v.reviewer as string,
      decision: v.decision as "approved" | "rejected",
      reason: v.reason as string,
      sync: sync(v),
      createdAt: iso(v.created_at),
    })),
  };
}

/**
 * Saves submission evidence (before submit_task). Whether the actor is the assignee is decided on-chain, not here:
 * the submit_task transaction (assignee must sign) and the /api/sync confirm hash check settle it.
 */
export async function createSubmission(
  actor: string,
  projectId: string,
  taskId: string,
  s: { url: string; note: string; fileName: string | null; checked: number[] },
): Promise<SubmissionDto> {
  await requireMember(projectId, actor);
  await taskRow(projectId, taskId);
  const hash = await submissionHash(s);
  const rows = await db().query(
    `insert into submissions (task_id, submitter, url, note, file_name, checked, submission_hash) values ($1, $2, $3, $4, $5, $6::jsonb, $7) returning *`,
    [taskId, actor, s.url, s.note, s.fileName, JSON.stringify(s.checked), hash],
  );
  for (const m of await membersOf(projectId)) if (m.wallet !== actor) await notify(m.wallet, projectId, "review_requested", { taskId, submissionId: rows[0].id });
  return toSubmission(rows[0], []);
}

// ---------- Submission attachments ----------

/** 4 MB: request bodies on Vercel Functions are capped at 4.5 MB (multipart overhead included) */
export const MAX_FILE_BYTES = 4 * 1024 * 1024;

async function submissionOf(projectId: string, taskId: string, submissionId: string): Promise<Row> {
  const rows = await db().query(
    "select s.* from submissions s join tasks t on t.id = s.task_id where s.id = $1 and t.id = $2 and t.project_id = $3",
    [submissionId, taskId, projectId],
  );
  if (!rows[0]) throw notFound("Submission not found.");
  return rows[0];
}

/** Saves an attachment (the submitter only, once per submission, file name must match the submission record) */
export async function saveSubmissionFile(
  actor: string,
  projectId: string,
  taskId: string,
  submissionId: string,
  f: { name: string; type: string; data: Uint8Array; sha256: string },
) {
  await requireMember(projectId, actor);
  const sub = await submissionOf(projectId, taskId, submissionId);
  if (sub.submitter !== actor) throw forbidden("Only the submitter can attach a file.");
  if (sub.file_name !== f.name) throw badRequest("The file name does not match this submission.");
  if (f.data.length < 1 || f.data.length > MAX_FILE_BYTES) throw badRequest("Files must be 4 MB or smaller.");
  const rows = await db().query(
    `insert into submission_files (submission_id, file_name, content_type, size, sha256, data) values ($1, $2, $3, $4, $5, $6)
     on conflict (submission_id) do nothing returning submission_id`,
    [submissionId, f.name, f.type || "application/octet-stream", f.data.length, f.sha256, f.data],
  );
  if (!rows[0]) throw conflict("A file is already attached to this submission.");
}

/** Attachment (project members only) */
export async function getSubmissionFile(actor: string, projectId: string, taskId: string, submissionId: string) {
  await requireMember(projectId, actor);
  await submissionOf(projectId, taskId, submissionId);
  const rows = await db().query("select file_name, size, data from submission_files where submission_id = $1", [submissionId]);
  if (!rows[0]) throw notFound("No file is attached to this submission.");
  return { name: rows[0].file_name as string, data: rows[0].data as Uint8Array };
}

/** Saves a review reason. You cannot review your own submission, and only once per submission (the vote itself is the on-chain review_task) */
export async function createReview(
  actor: string,
  projectId: string,
  taskId: string,
  r: { submissionId: string; decision: "approved" | "rejected"; reason: string },
) {
  await requireMember(projectId, actor);
  const subs = await db().query("select s.* from submissions s join tasks t on t.id = s.task_id where s.id = $1 and t.id = $2 and t.project_id = $3", [r.submissionId, taskId, projectId]);
  const sub = subs[0];
  if (!sub) throw notFound("Submission not found.");
  if (sub.submitter === actor) throw forbidden("You cannot review your own submission.");
  if (r.decision === "rejected" && !r.reason) throw badRequest("Give a reason when rejecting.");
  const rows = await db().query(
    "insert into reviews (submission_id, reviewer, decision, reason) values ($1, $2, $3, $4) returning *",
    [r.submissionId, actor, r.decision, r.reason],
  );
  if (r.decision === "rejected") await notify(sub.submitter as string, projectId, "submission_rejected", { taskId, reviewer: actor });
  return rows[0].id as string;
}

// ---------- Notifications ----------

async function notify(recipient: string, projectId: string, kind: NotificationDto["kind"], payload: Record<string, unknown>) {
  await db().query("insert into notifications (recipient, project_id, kind, payload) values ($1, $2, $3, $4::jsonb)", [recipient, projectId, kind, JSON.stringify(payload)]);
}

export async function listNotifications(actor: string): Promise<NotificationDto[]> {
  const rows = await db().query(
    `select n.*, p.name as project_name from notifications n left join projects p on p.id = n.project_id
     where n.recipient = $1 order by n.created_at desc limit 50`,
    [actor],
  );
  return rows.map((r) => ({
    id: r.id as string,
    projectId: (r.project_id as string) ?? null,
    projectName: (r.project_name as string) ?? null,
    kind: r.kind as NotificationDto["kind"],
    payload: r.payload as Record<string, unknown>,
    readAt: r.read_at ? iso(r.read_at) : null,
    createdAt: iso(r.created_at),
  }));
}

export async function markNotificationsRead(actor: string, ids: string[]) {
  await db().query("update notifications set read_at = now() where recipient = $1 and id = any($2::uuid[]) and read_at is null", [actor, ids]);
}

// ---------- On-chain sync status ----------

export const SYNC_TABLES = { project: "projects", task: "tasks", agreement: "agreements", submission: "submissions", review: "reviews" } as const;

/** The record to sync and its project, for permission checks */
export async function syncTarget(kind: keyof typeof SYNC_TABLES | "task_update", id: string, version?: number) {
  const q: Record<string, [string, unknown[]]> = {
    project: ["select p.*, p.id as project_id from projects p where p.id = $1", [id]],
    task: ["select t.*, p.project_pda, p.leader_wallet from tasks t join projects p on p.id = t.project_id where t.id = $1", [id]],
    task_update: ["select t.*, p.project_pda, p.leader_wallet from tasks t join projects p on p.id = t.project_id where t.id = $1", [id]],
    agreement: ["select a.*, p.project_pda from agreements a join projects p on p.id = a.project_id where a.project_id = $1 and a.version = $2", [id, version ?? 0]],
    submission: [
      "select s.*, t.project_id, t.task_pda, t.id as task_id from submissions s join tasks t on t.id = s.task_id where s.id = $1",
      [id],
    ],
    review: [
      "select r.*, t.project_id, t.task_pda from reviews r join submissions s on s.id = r.submission_id join tasks t on t.id = s.task_id where r.id = $1",
      [id],
    ],
  };
  const [sql, params] = q[kind];
  const rows = await db().query(sql, params);
  if (!rows[0]) throw notFound();
  return rows[0];
}

/** draft/failed → pending (transaction sent). Confirmed records are never touched */
export async function markSent(table: string, where: string, params: unknown[], tx: string) {
  const rows = await db().query(
    `update ${table} set sync_status = 'pending', tx_signature = $${params.length + 1} where ${where} and sync_status in ('draft', 'failed', 'pending') returning 1`,
    [...params, tx],
  );
  if (!rows[0]) throw conflict("This record is already confirmed on-chain.");
}

export async function markFailed(table: string, where: string, params: unknown[]) {
  await db().query(`update ${table} set sync_status = 'failed' where ${where} and sync_status = 'pending'`, params);
}

export async function markConfirmed(table: string, where: string, params: unknown[], extra = "") {
  await db().query(`update ${table} set sync_status = 'confirmed', confirmed_at = now()${extra} where ${where} and sync_status <> 'confirmed'`, params);
}

