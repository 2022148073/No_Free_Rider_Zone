// 트랜잭션 내용 검증 (순수 함수, 테스트 가능). /api/sync confirm에서 쓴다. 소유자: C
// "성공한 트랜잭션"만으로는 부족하다: 우리 프로그램의 그 instruction이, 그 계정(Project/Task PDA)에 대해,
// 그 지갑의 서명으로, 그 인자(해시·승인 여부)로 실행됐는지 모두 확인한다.

import idlJson from "../lib/solana/idl/no_free_rider.json";

/** getTransaction 결과를 정규화한 형태 */
export interface NormalizedTx {
  err: unknown;
  /** Unix 초 */
  blockTime: number | null;
  /** 서명한 계정 (base58) */
  signers: string[];
  instructions: { programId: string; accounts: string[]; data: Uint8Array }[];
}

export interface IxExpectation {
  /** IDL instruction 이름 (snake_case) */
  ix: string;
  /** IDL 계정 이름 → 있어야 하는 주소 */
  accounts: Record<string, string>;
  /** 서명해야 하는 IDL 계정 이름 */
  signer: string;
  /** 디코딩한 인자 검사 */
  args?: (a: Record<string, unknown>) => boolean;
  /** 이 시각(Unix 초)보다 오래된 트랜잭션은 거부 (이전 트랜잭션 재사용 방지) */
  notBefore?: number;
}

export type Decoder = (data: Uint8Array) => { name: string; data: Record<string, unknown> } | null;

const IX_ACCOUNTS = new Map<string, string[]>(
  (idlJson as { instructions: { name: string; accounts: { name: string }[] }[] }).instructions.map((i) => [i.name, i.accounts.map((a) => a.name)]),
);

const norm = (s: string) => s.replace(/_/g, "").toLowerCase();

/** 인자 이름이 snake/camel 어느 쪽이든 읽는다 */
export function arg(a: Record<string, unknown>, snake: string): unknown {
  if (snake in a) return a[snake];
  const camel = snake.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
  return a[camel];
}

/** 32바이트 배열 인자 → hex */
export function argHex(a: Record<string, unknown>, snake: string): string {
  const v = arg(a, snake) as number[] | Uint8Array | undefined;
  return v ? Array.from(v, (b) => b.toString(16).padStart(2, "0")).join("") : "";
}

/** 문제가 없으면 null, 있으면 사유 */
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

// ---------- /api/sync 규칙 (순수 함수) ----------

export type SyncKindName = "project" | "task" | "task_update" | "task_removed" | "agreement" | "submission" | "review";
type Row = Record<string, unknown>;

/** 누가 이 레코드의 동기화 상태를 바꿀 수 있는가. 문제없으면 null */
export function syncActorError(kind: SyncKindName, row: Row, actor: string, role: "leader" | "member" | null): string | null {
  if (!role) return "You are not a member of this project.";
  if (kind === "project" && role !== "leader") return "Only the project leader can do this.";
  if (kind === "submission" && row.submitter !== actor) return "Only the submitter can update this submission.";
  if (kind === "review" && row.reviewer !== actor) return "Only the reviewer can update this review.";
  return null;
}

const createdSec = (row: Row) => Math.floor(new Date(String(row.created_at)).getTime() / 1000) - 300; // 시계 오차 5분 허용

/**
 * 레코드 종류별로 "이 트랜잭션이 맞는가" 기대값. 행에는 프로젝트·태스크 PDA가 함께 들어 있어야 한다.
 * - project: create_project(leader 서명, meta_hash·project_id 일치)
 * - task / task_update: create_task / update_task (Task PDA, content_hash = 저장 내용 해시)
 * - task_removed: remove_task (Task PDA)
 * - agreement: propose_agreement (Project PDA, agreement_hash 일치)
 * - submission: submit_task (제출자 = 서명자 = assignee 계정, submission_hash 일치)
 * - review: review_task (검토자 서명, approve = decision)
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
