// POST /api/sync {kind, id, action, txSignature?, taskIndex?, version?} — 온체인 트랜잭션 결과를 오프체인 레코드에 반영. 소유자: C
//   sent    : 트랜잭션을 보냈다 → pending (+ tx_signature). task는 taskIndex로 Task PDA를 기록한다
//   failed  : 트랜잭션 실패 → failed (내용을 고쳐 다시 보낼 수 있다)
//   confirm : 서버가 RPC로 트랜잭션 성공과 계정의 해시를 직접 확인한 뒤에만 confirmed
// 확인 전에는 confirmed로 표시하지 않는다. 클라이언트의 "성공했다"는 말은 믿지 않는다.
import { PublicKey } from "@solana/web3.js";

import type { SyncAction, SyncKind } from "@/lib/backend/types";
import { taskPda } from "@/lib/solana/pda";
import { readProject, readTask, txSucceeded } from "@/server/chain";
import { badRequest, conflict, forbidden, handle, int, json, readJson, requireDb, requireSession, txSig, uuid } from "@/server/http";
import { markConfirmed, markFailed, markSent, requireLeader, requireMember, syncTarget } from "@/server/repo";
import { getDb } from "@/server/db";

const KINDS: SyncKind[] = ["project", "task", "task_update", "agreement", "submission", "review"];
const ACTIONS: SyncAction[] = ["sent", "failed", "confirm"];

export const POST = handle(async (req: Request) => {
  const s = await requireSession();
  requireDb();
  const b = await readJson(req);
  const kind = b.kind as SyncKind;
  const action = b.action as SyncAction;
  if (!KINDS.includes(kind) || !ACTIONS.includes(action)) throw badRequest("Unknown kind or action.");
  const id = uuid(b.id, "id");
  const version = kind === "agreement" ? int(b.version, "version", 1, 100_000) : undefined;
  const row = await syncTarget(kind, id, version);
  const projectId = row.project_id as string;

  // 권한: 프로젝트 = 팀장, 제출·검토 = 작성자 본인, 태스크·합의서 = 멤버
  if (kind === "project") await requireLeader(projectId, s.wallet);
  else await requireMember(projectId, s.wallet);
  if (kind === "submission" && row.submitter !== s.wallet) throw forbidden("Only the submitter can update this submission.");
  if (kind === "review" && row.reviewer !== s.wallet) throw forbidden("Only the reviewer can update this review.");

  const table = { project: "projects", task: "tasks", task_update: "tasks", agreement: "agreements", submission: "submissions", review: "reviews" }[kind];
  const where = kind === "agreement" ? "project_id = $1 and version = $2" : "id = $1";
  const params = kind === "agreement" ? [projectId, version] : [id];

  if (action === "sent") {
    const tx = txSig(b.txSignature);
    if (kind === "task_update") {
      if (!row.pending_hash) throw conflict("There is no pending change for this task.");
      await getDb().query("update tasks set pending_tx = $2 where id = $1", [id, tx]);
    } else {
      await markSent(table, where, params, tx);
      if (kind === "task") {
        const index = int(b.taskIndex, "taskIndex", 0, 4_000_000_000);
        const pda = taskPda(new PublicKey(row.project_pda as string), index).toBase58();
        await getDb().query("update tasks set task_index = $2, task_pda = $3 where id = $1 and sync_status = 'pending'", [id, index, pda]);
      }
    }
    return json({ status: "pending" });
  }

  if (action === "failed") {
    if (kind === "task_update") await getDb().query("update tasks set pending_tx = null where id = $1", [id]);
    else await markFailed(table, where, params);
    return json({ status: kind === "task_update" ? "confirmed" : "failed" });
  }

  // confirm
  const tx = kind === "task_update" ? (row.pending_tx as string | null) : (row.tx_signature as string | null);
  if (!tx) throw conflict("No transaction was recorded for this record.");
  if (!(await txSucceeded(tx))) throw conflict("The transaction is not confirmed on-chain yet.");

  let ok = true;
  if (kind === "project") {
    const p = await readProject(row.project_pda as string);
    ok = !!p && p.metaHash === row.meta_hash && p.leader === row.leader_wallet;
  } else if (kind === "task" || kind === "task_update") {
    const t = row.task_pda ? await readTask(row.task_pda as string) : null;
    const expected = kind === "task" ? row.content_hash : row.pending_hash;
    ok = !!t && t.project === row.project_pda && t.contentHash === expected;
  } else if (kind === "agreement") {
    const p = await readProject(row.project_pda as string);
    ok = !!p && p.agreementHash === row.agreement_hash;
  } else if (kind === "submission") {
    const t = row.task_pda ? await readTask(row.task_pda as string) : null;
    ok = !!t && t.submissionHash === row.submission_hash && t.assignee === row.submitter;
  }
  if (!ok) throw conflict("The on-chain account does not match this record yet.");

  if (kind === "task_update") {
    const c = row.pending_content as { title: string; description: string; criteria: string[]; due: string };
    await getDb().query(
      `update tasks set title = $2, description = $3, criteria = $4::jsonb, due = $5, content_hash = pending_hash,
         pending_content = null, pending_hash = null, pending_tx = null, updated_at = now() where id = $1`,
      [id, c.title, c.description, JSON.stringify(c.criteria), c.due],
    );
  } else {
    await markConfirmed(table, where, params);
  }
  return json({ status: "confirmed" });
});
