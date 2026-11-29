// POST /api/sync {kind, id, action, txSignature?, taskIndex?, version?} — records on-chain transaction results on off-chain records. Owner: C
//   sent    : the transaction was sent → pending (+ tx_signature). For tasks, records the Task PDA from taskIndex
//   failed  : the transaction failed → failed (the content can be fixed and sent again)
//   confirm : confirmed only after the server checks it directly —
//             the transaction's program ID, instruction, target PDA, signer, args (hashes, approve flag) and result + the account's current hash and agreement version.
//             Signatures already used by another record and transactions older than the record are rejected.
//   removed : (task) delete the DB row once remove_task is confirmed and the Task account is closed
// If the transaction succeeded but confirmation fails (409), the client never resends the transaction; it only calls confirm again.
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

  // confirm: check both the transaction content and the current account state
  const fresh = await syncTarget(kind, id, version); // includes the PDA recorded by sent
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
  // Submissions and reviews are confirmed by the transaction check (signer, args, success); their account state keeps changing afterwards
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
