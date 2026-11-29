// On-chain reads and transaction checks (server only, read-only). Owner: C
// - Program ID is config.PROGRAM_ID (same as the client); RPC is SOLANA_RPC_URL (or NEXT_PUBLIC_RPC_URL) — must be the same cluster.
// - Decoded with the raw IDL (snake_case), so account fields are snake_case too.
import "server-only";

import { BorshAccountsCoder, BorshInstructionCoder, type Idl } from "@anchor-lang/core";
import { Connection, PublicKey, type VersionedTransactionResponse } from "@solana/web3.js";

import { PROGRAM_ID, RPC_URL } from "@/lib/solana/config";
import idlJson from "@/lib/solana/idl/no_free_rider.json";

import { checkProgramTx, type IxExpectation, type NormalizedTx } from "./txcheck";

const RPC = process.env.SOLANA_RPC_URL ?? RPC_URL;
const IDL = { ...(idlJson as object), address: PROGRAM_ID } as Idl;
const accounts = new BorshAccountsCoder(IDL);
const instructions = new BorshInstructionCoder(IDL);
const connection = () => new Connection(RPC, "confirmed");

const hex = (bytes: number[] | Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const str = (v: { toString(): string }) => v.toString();

export async function txSucceeded(signature: string): Promise<boolean> {
  const { value } = await connection().getSignatureStatus(signature, { searchTransactionHistory: true });
  return !!value && value.err === null && (value.confirmationStatus === "confirmed" || value.confirmationStatus === "finalized");
}

function decode<T>(name: "Project" | "Task", data: Buffer): T | null {
  try {
    return accounts.decode<T>(name, data);
  } catch {
    return null; // a different account or an unexpected layout
  }
}

/* eslint-disable @typescript-eslint/no-explicit-any -- accounts decoded by BorshAccountsCoder */
function project(address: string, a: any) {
  return {
    address,
    leader: a.leader.toBase58() as string,
    metaHash: hex(a.meta_hash),
    depositLamports: BigInt(str(a.deposit_lamports)),
    teamSize: Number(a.team_size),
    status: Object.keys(a.status)[0] as string,
    deadline: Number(str(a.deadline)),
    cleanupPeriod: Number(str(a.cleanup_period)),
    agreementHash: hex(a.agreement_hash),
    agreementVersion: Number(a.agreement_version),
    members: (a.members as any[]).map((m) => m.wallet.toBase58() as string),
  };
}

function task(address: string, a: any) {
  return {
    address,
    project: a.project.toBase58() as string,
    index: Number(a.index),
    assignee: a.assignee.toBase58() as string,
    points: Number(a.points),
    contentHash: hex(a.content_hash),
    submissionHash: hex(a.submission_hash),
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export type ChainProjectRead = ReturnType<typeof project>;
export type ChainTaskRead = ReturnType<typeof task>;

export async function readProject(pda: string): Promise<ChainProjectRead | null> {
  const info = await connection().getAccountInfo(new PublicKey(pda), "confirmed");
  if (!info || info.owner.toBase58() !== PROGRAM_ID) return null;
  const a = decode("Project", info.data);
  return a ? project(pda, a) : null;
}

export async function readTask(pda: string): Promise<ChainTaskRead | null> {
  const info = await connection().getAccountInfo(new PublicKey(pda), "confirmed");
  if (!info || info.owner.toBase58() !== PROGRAM_ID) return null;
  const a = decode("Task", info.data);
  return a ? task(pda, a) : null;
}

/** The project's live tasks (index order) */
export async function readTasks(projectPda: string): Promise<ChainTaskRead[]> {
  const list = await connection().getProgramAccounts(new PublicKey(PROGRAM_ID), {
    commitment: "confirmed",
    filters: [{ memcmp: { offset: 8, bytes: projectPda } }],
  });
  return list
    .map((x) => {
      const a = decode("Task", x.account.data);
      return a ? task(x.pubkey.toBase58(), a) : null;
    })
    .filter((t): t is ChainTaskRead => t !== null && t.project === projectPda)
    .sort((a, b) => a.index - b.index);
}

function normalize(tx: VersionedTransactionResponse): NormalizedTx {
  const msg = tx.transaction.message;
  const keys = msg.staticAccountKeys.map((k) => k.toBase58());
  return {
    err: tx.meta?.err ?? null,
    blockTime: tx.blockTime ?? null,
    signers: keys.slice(0, msg.header.numRequiredSignatures),
    instructions: msg.compiledInstructions.map((ix) => ({
      programId: keys[ix.programIdIndex],
      accounts: ix.accountKeyIndexes.map((i) => keys[i]),
      data: ix.data,
    })),
  };
}

/** Whether the transaction succeeded with the expected instruction, accounts, signer and args. null if so, otherwise the reason */
export async function verifyProgramTx(signature: string, expect: IxExpectation): Promise<string | null> {
  const tx = await connection().getTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
  return checkProgramTx(tx ? normalize(tx) : null, PROGRAM_ID, expect, (data) => {
    const d = instructions.decode(Buffer.from(data).toString("hex"), "hex");
    return d ? { name: d.name, data: d.data as Record<string, unknown> } : null;
  });
}
