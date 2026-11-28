// 온체인 확인 (읽기 전용). /api/sync confirm이 오프체인 레코드를 confirmed로 올리기 전에 쓴다. 소유자: C
// - 트랜잭션이 성공(confirmed 이상, err 없음)했는지
// - 계정에 기록된 해시가 DB의 해시와 같은지 (Project.meta_hash/agreement_hash, Task.content_hash/submission_hash)
// 프로그램이 devnet에 배포되기 전에는 계정이 없어 확인이 실패한다 → 레코드는 pending으로 남는다.
import "server-only";

import { BorshAccountsCoder, type Idl } from "@anchor-lang/core";
import { Connection, PublicKey } from "@solana/web3.js";

import idl from "@/lib/solana/idl/no_free_rider.json";

const RPC = process.env.SOLANA_RPC_URL ?? process.env.NEXT_PUBLIC_RPC_URL ?? "https://api.devnet.solana.com";
const coder = new BorshAccountsCoder(idl as Idl);
const connection = () => new Connection(RPC, "confirmed");

const hex = (bytes: number[] | Uint8Array) => Buffer.from(bytes).toString("hex");

export async function txSucceeded(signature: string): Promise<boolean> {
  const { value } = await connection().getSignatureStatus(signature, { searchTransactionHistory: true });
  return !!value && value.err === null && (value.confirmationStatus === "confirmed" || value.confirmationStatus === "finalized");
}

async function decode<T>(name: "Project" | "Task", address: string): Promise<T | null> {
  const info = await connection().getAccountInfo(new PublicKey(address), "confirmed");
  if (!info || info.owner.toBase58() !== (idl as { address: string }).address) return null;
  try {
    return coder.decode<T>(name, info.data);
  } catch {
    return null;
  }
}

// 원본 IDL(snake_case)로 디코딩하므로 필드 이름도 snake_case다
interface ProjectAccount {
  leader: PublicKey;
  meta_hash: number[];
  agreement_hash: number[];
  agreement_version: number;
  members: { wallet: PublicKey }[];
}

interface TaskAccount {
  project: PublicKey;
  index: number;
  assignee: PublicKey;
  content_hash: number[];
  submission_hash: number[];
}

export async function readProject(pda: string) {
  const a = await decode<ProjectAccount>("Project", pda);
  if (!a) return null;
  return {
    leader: a.leader.toBase58(),
    metaHash: hex(a.meta_hash),
    agreementHash: hex(a.agreement_hash),
    agreementVersion: a.agreement_version,
    members: a.members.map((m) => m.wallet.toBase58()),
  };
}

export async function readTask(pda: string) {
  const a = await decode<TaskAccount>("Task", pda);
  if (!a) return null;
  return {
    project: a.project.toBase58(),
    index: a.index,
    assignee: a.assignee.toBase58(),
    contentHash: hex(a.content_hash),
    submissionHash: hex(a.submission_hash),
  };
}
