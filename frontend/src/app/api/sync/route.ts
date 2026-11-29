// POST /api/sync {kind, id, action, txSignature?, taskIndex?, version?} — 온체인 트랜잭션 결과를 오프체인 레코드에 반영. 소유자: C
//   sent    : 트랜잭션을 보냈다 → pending (+ tx_signature). task는 taskIndex로 Task PDA를 기록한다
//   failed  : 트랜잭션 실패 → failed (내용을 고쳐 다시 보낼 수 있다)
//   confirm : 서버가 직접 확인한 뒤에만 confirmed —
//             트랜잭션의 프로그램 ID·instruction·대상 PDA·서명자·인자(해시·승인 여부)·실행 결과 + 계정의 현재 해시·합의서 버전.
//             다른 레코드에 이미 쓰인 서명이나 레코드보다 오래된 트랜잭션은 거부한다.
//   removed : (task) remove_task가 확인되고 Task 계정이 닫혔으면 DB 행 삭제
// 트랜잭션이 성공했는데 확정이 실패하면(409) 클라이언트는 트랜잭션을 다시 보내지 않고 confirm만 다시 호출한다.
import { PublicKey } from "@solana/web3.js";

import type { SyncAction, SyncKind } from "@/lib/backend/types";
import { taskPda } from "@/lib/solana/pda";
import { readProject, readTask, verifyProgramTx } from "@/server/chain";
import { getDb } from "@/server/db";
import { badRequest, conflict, forbidden, handle, int, json, readJson, requireDb, requireSession, txSig, uuid } from "@/server/http";
import { deleteRemovedTask, markConfirmed, markFailed, markSent, memberRole, syncTarget, txUsedElsewhere } from "@/server/repo";
import { syncActorError, syncExpectation } from "@/server/txcheck";

const KINDS: SyncKind[] = ["project", "task", "task_update", "agreement", "submission", "review"];
const ACTIONS: SyncAction[] = ["sent", "failed", "confirm", "removed"];
const TABLE = { project: "projects", task: "tasks", task_update: "tasks", agreement: "agreements", submission: "submissions", review: "reviews" } as const;

export const POST = handle(async (req: Request) => {
  const s = await requireSession();
  requireDb();
  const b = await readJson(req);
  const kind = b.kind as SyncKind;
  const action = b.action as SyncAction;
  if (!KINDS.includes(kind) || !ACTIONS.includes(action)) throw badRequest("Unknown kind or action.");
  if (action === "removed" && kind !== "task") throw badRequest("removed applies to tasks only.");
  const id = uuid(b.id, "id");
  const version = kind === "agreement" ? int(b.version, "version", 1, 100_000) : undefined;
  const row = await syncTarget(kind, id, version);
  const projectId = row.project_id as string;

  const denied = syncActorError(kind, row, s.wallet, await memberRole(projectId, s.wallet));
  if (denied) throw forbidden(denied);

  const table = TABLE[kind];
  const where = kind === "agreement" ? "project_id = $1 and version = $2" : "id = $1";
  const params = kind === "agreement" ? [projectId, version] : [id];
  const recordKey = kind === "agreement" ? `${projectId}:${version}` : id;

  if (action === "sent") {
    const tx = txSig(b.txSignature);
    if (await txUsedElsewhere(tx, table, recordKey)) throw conflict("This transaction is already recorded for another record.");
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

  if (action === "removed") {
    const tx = txSig(b.txSignature);
    if (!row.task_pda) throw conflict("This task was never on-chain.");
    const problem = await verifyProgramTx(tx, syncExpectation("task_removed", row));
    if (problem) throw conflict(problem);
    if (await readTask(row.task_pda as string)) throw conflict("The task account still exists on-chain.");
    await deleteRemovedTask(id);
    return json({ status: "removed" });
  }

  // confirm: 트랜잭션 내용 + 현재 계정 상태를 모두 확인
  const fresh = await syncTarget(kind, id, version); // sent에서 기록한 PDA 포함
  const tx = (kind === "task_update" ? fresh.pending_tx : fresh.tx_signature) as string | null;
  if (!tx) throw conflict("No transaction was recorded for this record.");
  if (await txUsedElsewhere(tx, table, recordKey)) throw conflict("This transaction is already recorded for another record.");
  if ((kind === "task" || kind === "task_update" || kind === "submission" || kind === "review") && !fresh.task_pda) throw conflict("The task is not linked to an on-chain account yet.");

  const problem = await verifyProgramTx(tx, syncExpectation(kind, fresh));
  if (problem) throw conflict(problem);

  let ok = true;
  if (kind === "project") {
    const p = await readProject(fresh.project_pda as string);
    ok = !!p && p.metaHash === fresh.meta_hash && p.leader === fresh.leader_wallet;
  } else if (kind === "task" || kind === "task_update") {
    const t = await readTask(fresh.task_pda as string);
    ok = !!t && t.project === fresh.project_pda && t.contentHash === (kind === "task" ? fresh.content_hash : fresh.pending_hash);
  } else if (kind === "agreement") {
    const p = await readProject(fresh.project_pda as string);
    const expected = (fresh.content as { onchainVersion?: number }).onchainVersion;
    ok = !!p && p.agreementHash === fresh.agreement_hash && p.agreementVersion === expected;
  }
  // submission·review는 트랜잭션 검증(서명자·인자·성공)으로 확정. 이후 상태는 계속 바뀌므로 계정 값으로 다시 보지 않는다
  if (!ok) throw conflict("The on-chain account does not match this record.");

  if (kind === "task_update") {
    const c = fresh.pending_content as { title: string; description: string; criteria: string[]; due: string };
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
