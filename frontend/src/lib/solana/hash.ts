// Hashes recorded on-chain (sha256 of off-chain data). Owner: C
// Built from JSON with a fixed field order so the same input always gives the same hash (docs/INTERFACE.md "Hashes").

import type { Hash32 } from "./types";

/** sha256 of a string → 64 lowercase hex chars */
export async function sha256Hex(text: string): Promise<Hash32> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** 64 hex chars → 32 bytes (for instruction arguments) */
export function hashToBytes(hash: Hash32): number[] {
  if (!/^[0-9a-f]{64}$/.test(hash)) throw new Error("hash must be 64 lowercase hex chars");
  return Array.from({ length: 32 }, (_, i) => parseInt(hash.slice(i * 2, i * 2 + 2), 16));
}

/** create_project meta_hash: project name and description */
export function projectMetaHash(meta: { name: string; description: string }): Promise<Hash32> {
  return sha256Hex(JSON.stringify({ v: 1, name: meta.name, description: meta.description }));
}

/** create_task / update_task content_hash: task title, description, completion criteria, due date */
export function taskContentHash(task: { title: string; description: string; criteria: string[]; due: string }): Promise<Hash32> {
  return sha256Hex(JSON.stringify({ v: 1, title: task.title, description: task.description, criteria: task.criteria, due: task.due }));
}

/** submit_task submission_hash: evidence link, note, file name */
export function submissionHash(sub: { url: string; note: string; fileName: string | null }): Promise<Hash32> {
  return sha256Hex(JSON.stringify({ v: 1, url: sub.url, note: sub.note, fileName: sub.fileName }));
}

/**
 * agreement_hash for propose_agreement / sign_agreement.
 * Covers every money rule (deposit, deadlines, each task's assignee, points and content hash). Tasks are in index order.
 */
export function agreementHash(a: {
  project: string;
  depositLamports: bigint;
  teamSize: number;
  deadline: number;
  cleanupPeriod: number;
  tasks: { index: number; assignee: string; points: number; contentHash: Hash32 }[];
}): Promise<Hash32> {
  const tasks = [...a.tasks]
    .sort((x, y) => x.index - y.index)
    .map((t) => ({ index: t.index, assignee: t.assignee, points: t.points, contentHash: t.contentHash }));
  return sha256Hex(
    JSON.stringify({
      v: 1,
      project: a.project,
      depositLamports: a.depositLamports.toString(),
      teamSize: a.teamSize,
      deadline: a.deadline,
      cleanupPeriod: a.cleanupPeriod,
      tasks,
    }),
  );
}

/**
 * Recomputes agreement_hash from on-chain Project and Task account values only (shared by client and server).
 * Used before propose to get the hash to propose, and before sign to check the recorded hash matches the actual tasks.
 */
export function agreementHashFromChain(
  project: { address: string; depositLamports: bigint; teamSize: number; deadline: number; cleanupPeriod: number },
  tasks: { index: number; assignee: string; points: number; contentHash: Hash32 }[],
): Promise<Hash32> {
  return agreementHash({
    project: project.address,
    depositLamports: project.depositLamports,
    teamSize: project.teamSize,
    deadline: project.deadline,
    cleanupPeriod: project.cleanupPeriod,
    tasks: tasks.map((t) => ({ index: t.index, assignee: t.assignee, points: t.points, contentHash: t.contentHash })),
  });
}
