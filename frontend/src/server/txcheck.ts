// Transaction content checks (pure functions, testable). Used by /api/sync confirm. Owner: C
// "The transaction succeeded" is not enough: we check that our program's exact instruction ran, on the right account (Project/Task PDA),
// signed by the right wallet, with the right arguments (hashes, approve flag).

import idlJson from "../lib/solana/idl/no_free_rider.json";

/** Normalized getTransaction result */
export interface NormalizedTx {
  err: unknown;
  /** Unix seconds */
  blockTime: number | null;
  /** Signing accounts (base58) */
  signers: string[];
  instructions: { programId: string; accounts: string[]; data: Uint8Array }[];
}

export interface IxExpectation {
  /** IDL instruction name (snake_case) */
  ix: string;
  /** IDL account name → required address */
  accounts: Record<string, string>;
  /** IDL account name that must sign */
  signer: string;
  /** Check on the decoded arguments */
  args?: (a: Record<string, unknown>) => boolean;
  /** Reject transactions older than this time (Unix seconds) to prevent reusing earlier transactions */
  notBefore?: number;
}

export type Decoder = (data: Uint8Array) => { name: string; data: Record<string, unknown> } | null;

const IX_ACCOUNTS = new Map<string, string[]>(
  (idlJson as { instructions: { name: string; accounts: { name: string }[] }[] }).instructions.map((i) => [i.name, i.accounts.map((a) => a.name)]),
);

const norm = (s: string) => s.replace(/_/g, "").toLowerCase();

/** Reads an argument whether it is named in snake_case or camelCase */
export function arg(a: Record<string, unknown>, snake: string): unknown {
  if (snake in a) return a[snake];
  const camel = snake.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
  return a[camel];
}

/** 32-byte array argument → hex */
export function argHex(a: Record<string, unknown>, snake: string): string {
  const v = arg(a, snake) as number[] | Uint8Array | undefined;
  return v ? Array.from(v, (b) => b.toString(16).padStart(2, "0")).join("") : "";
}

/** null if valid, otherwise the reason */
export function checkProgramTx(tx: NormalizedTx | null, programId: string, expect: IxExpectation, decode: Decoder): string | null {
  if (!tx) return "Transaction not found.";
  if (tx.err) return "Transaction failed on-chain.";
  if (expect.notBefore !== undefined && tx.blockTime !== null && tx.blockTime < expect.notBefore) return "Transaction is older than this record.";
  const names = IX_ACCOUNTS.get(expect.ix);
  if (!names) return `Unknown instruction ${expect.ix}.`;
  for (const ix of tx.instructions) {
    if (ix.programId !== programId) continue;
    const decoded = decode(ix.data);
    if (!decoded || norm(decoded.name) !== norm(expect.ix)) continue;
    const at = (name: string) => ix.accounts[names.indexOf(name)];
    const accountsOk = Object.entries(expect.accounts).every(([name, address]) => at(name) === address);
    if (!accountsOk) continue;
    if (!tx.signers.includes(at(expect.signer) ?? "")) return "The required wallet did not sign this transaction.";
    if (expect.args && !expect.args(decoded.data)) return "Transaction arguments do not match this record.";
    return null;
  }
  return `No matching ${expect.ix} instruction for this record.`;
}

// ---------- /api/sync rules (pure functions) ----------

export type SyncKindName = "project" | "task" | "task_update" | "task_removed" | "agreement" | "submission" | "review";
type Row = Record<string, unknown>;

/** Who may change this record's sync status. null if allowed */
export function syncActorError(kind: SyncKindName, row: Row, actor: string, role: "leader" | "member" | null): string | null {
  if (!role) return "You are not a member of this project.";
  if (kind === "project" && role !== "leader") return "Only the project leader can do this.";
  if (kind === "submission" && row.submitter !== actor) return "Only the submitter can update this submission.";
  if (kind === "review" && row.reviewer !== actor) return "Only the reviewer can update this review.";
  return null;
}

const createdSec = (row: Row) => Math.floor(new Date(String(row.created_at)).getTime() / 1000) - 300; // allow 5 minutes of clock skew

/**
 * Per record kind, what "the right transaction" looks like. The row must include the project and task PDAs.
 * - project: create_project (leader signs, meta_hash and project_id match)
 * - task / task_update: create_task / update_task (Task PDA, content_hash = hash of the stored content)
 * - task_removed: remove_task (Task PDA)
 * - agreement: propose_agreement (Project PDA, agreement_hash matches)
 * - submission: submit_task (submitter = signer = assignee account, submission_hash matches)
 * - review: review_task (reviewer signs, approve = decision)
 */
export function syncExpectation(kind: SyncKindName, row: Row): IxExpectation {
  const notBefore = createdSec(row);
  switch (kind) {
    case "project":
      return {
        ix: "create_project",
        accounts: { leader: String(row.leader_wallet), project: String(row.project_pda) },
        signer: "leader",
        args: (a) => argHex(a, "meta_hash") === row.meta_hash && String(arg(a, "project_id")) === String(row.onchain_project_id),
        notBefore,
      };
    case "task":
      return { ix: "create_task", accounts: { project: String(row.project_pda), task: String(row.task_pda) }, signer: "author", args: (a) => argHex(a, "content_hash") === row.content_hash, notBefore };
    case "task_update":
      return { ix: "update_task", accounts: { project: String(row.project_pda), task: String(row.task_pda) }, signer: "author", args: (a) => argHex(a, "content_hash") === row.pending_hash };
    case "task_removed":
      return { ix: "remove_task", accounts: { project: String(row.project_pda), task: String(row.task_pda) }, signer: "author" };
    case "agreement":
      return { ix: "propose_agreement", accounts: { project: String(row.project_pda) }, signer: "member", args: (a) => argHex(a, "agreement_hash") === row.agreement_hash, notBefore };
    case "submission":
      return {
        ix: "submit_task",
        accounts: { assignee: String(row.submitter), task: String(row.task_pda) },
        signer: "assignee",
        args: (a) => argHex(a, "submission_hash") === row.submission_hash,
        notBefore,
      };
    case "review":
      return {
        ix: "review_task",
        accounts: { reviewer: String(row.reviewer), task: String(row.task_pda) },
        signer: "reviewer",
        args: (a) => arg(a, "approve") === (row.decision === "approved"),
        notBefore,
      };
  }
}
