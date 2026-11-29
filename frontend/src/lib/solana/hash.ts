// 온체인에 기록하는 해시(오프체인 데이터의 sha256) 계산. 소유자: C
// 같은 입력이면 누구나 같은 해시를 얻도록 필드 순서를 고정한 JSON으로 만든다 (docs/INTERFACE.md "해시").

import type { Hash32 } from "./types";

/** 문자열의 sha256 → 소문자 hex 64자 */
export async function sha256Hex(text: string): Promise<Hash32> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** hex 64자 → 32바이트 (instruction 인자용) */
export function hashToBytes(hash: Hash32): number[] {
  if (!/^[0-9a-f]{64}$/.test(hash)) throw new Error("hash must be 64 lowercase hex chars");
  return Array.from({ length: 32 }, (_, i) => parseInt(hash.slice(i * 2, i * 2 + 2), 16));
}

/** create_project의 meta_hash: 프로젝트 이름·설명 */
export function projectMetaHash(meta: { name: string; description: string }): Promise<Hash32> {
  return sha256Hex(JSON.stringify({ v: 1, name: meta.name, description: meta.description }));
}

/** create_task / update_task의 content_hash: 태스크 제목·설명·완료 기준·마감일 */
export function taskContentHash(task: { title: string; description: string; criteria: string[]; due: string }): Promise<Hash32> {
  return sha256Hex(JSON.stringify({ v: 1, title: task.title, description: task.description, criteria: task.criteria, due: task.due }));
}

/** submit_task의 submission_hash: 증빙 링크·메모·파일 이름 */
export function submissionHash(sub: { url: string; note: string; fileName: string | null }): Promise<Hash32> {
  return sha256Hex(JSON.stringify({ v: 1, url: sub.url, note: sub.note, fileName: sub.fileName }));
}

/**
 * propose_agreement / sign_agreement의 agreement_hash.
 * 금전 규칙(보증금·마감·태스크별 담당자·포인트·내용 해시)을 모두 담는다. tasks는 index 순.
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
 * 온체인 Project·Task 계정 값만으로 agreement_hash를 다시 계산한다 (클라이언트·서버 공통).
 * propose 전에는 제안할 해시를, sign 전에는 온체인에 기록된 해시가 실제 태스크와 맞는지 확인하는 데 쓴다.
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
