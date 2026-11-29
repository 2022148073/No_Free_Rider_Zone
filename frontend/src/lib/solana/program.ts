// Anchor client (NfrzApi implementation). Owner: C
// - Reads: program.account.* converted to the types.ts shape (bigint amounts, Unix seconds, hex hashes).
// - Writes: build the instruction → simulate (program errors are caught before the wallet prompt) → connected wallet signs → send → confirm.
//   Distinguishes wallet rejection (UserRejected), execution failure (TxFailed, or the NfrErrorName for program errors) and slow confirmation (TxTimeout, with signature).
//   On slow confirmation it checks whether the transaction already succeeded and never resends it.
// - Uses config.PROGRAM_ID only (PDA derivation, IDL address and server checks all use the same value).

import { AnchorProvider, BN, Program, type Idl } from "@anchor-lang/core";
import type { AnchorWallet } from "@solana/wallet-adapter-react";
import { PublicKey, SystemProgram, Transaction, type Connection, type TransactionInstruction } from "@solana/web3.js";

import { PROGRAM_ID } from "./config";
import { NfrzError } from "./errors";
import { hashToBytes } from "./hash";
import idlJson from "./idl/no_free_rider.json";
import type { NoFreeRider } from "./idl/no_free_rider";
import { projectPda, taskPda } from "./pda";
import type { CreateProjectInput, Hash32, MemberInfo, NfrErrorName, NfrzApi, ProjectStatus, ProjectView, TaskInput, TaskStatus, TaskView } from "./types";

/** Every NfrzApi method name (for building stubs) */
export const NFRZ_API_METHODS = [
  "getProject",
  "listMyProjects",
  "listTasks",
  "createProject",
  "joinProject",
  "lockMembers",
  "createTask",
  "updateTask",
  "removeTask",
  "proposeAgreement",
  "signAgreement",
  "requestChanges",
  "submitTask",
  "reviewTask",
  "endWorkPeriod",
  "takeOverTask",
  "settleProject",
  "claimSettlement",
  "cancelProject",
  "withdrawDeposit",
] as const satisfies readonly (keyof NfrzApi)[];

/** API whose every method fails with `message` (placeholder) */
export function unimplementedApi(message: string): NfrzApi {
  const fail = async (): Promise<never> => {
    throw new NfrzError("Unknown", message);
  };
  return Object.fromEntries(NFRZ_API_METHODS.map((m) => [m, fail])) as unknown as NfrzApi;
}

/** Sets the IDL address to config.PROGRAM_ID (after a deploy, only NEXT_PUBLIC_PROGRAM_ID needs to change) */
export const IDL = { ...(idlJson as object), address: PROGRAM_ID } as unknown as NoFreeRider;

const ERROR_NAMES = new Map<number, NfrErrorName>((idlJson as { errors: { code: number; name: NfrErrorName }[] }).errors.map((e) => [e.code, e.name]));

/** Read-only wallet (signing throws) */
const READ_ONLY_WALLET = {
  publicKey: PublicKey.default,
  signTransaction: async () => {
    throw new NfrzError("WalletNotConnected");
  },
  signAllTransactions: async () => {
    throw new NfrzError("WalletNotConnected");
  },
} as unknown as AnchorWallet;

export function makeProgram(connection: Connection, wallet: AnchorWallet | null): Program<NoFreeRider> {
  return new Program<NoFreeRider>(IDL as unknown as Idl as NoFreeRider, new AnchorProvider(connection, wallet ?? READ_ONLY_WALLET, { commitment: "confirmed" }));
}

// ---------- Conversion ----------

const pk = (s: string) => new PublicKey(s);
const big = (v: { toString(): string }) => BigInt(v.toString());
const num = (v: { toString(): string } | number) => Number(v.toString());
const bn = (v: bigint | number) => new BN(v.toString());
const hex = (bytes: number[] | Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
/** { inReview: {} } → "InReview" */
const variant = <T extends string>(o: object) => {
  const k = Object.keys(o)[0] ?? "";
  return (k.charAt(0).toUpperCase() + k.slice(1)) as T;
};

/* eslint-disable @typescript-eslint/no-explicit-any -- account objects decoded by Anchor */
export function toProjectView(address: string, a: any): ProjectView {
  return {
    address,
    leader: a.leader.toBase58(),
    projectId: big(a.projectId),
    metaHash: hex(a.metaHash),
    depositLamports: big(a.depositLamports),
    teamSize: num(a.teamSize),
    status: variant<ProjectStatus>(a.status),
    createdAt: num(a.createdAt),
    depositDeadline: num(a.depositDeadline),
    deadline: num(a.deadline),
    cleanupPeriod: num(a.cleanupPeriod),
    cleanupEndsAt: num(a.cleanupEndsAt),
    pool: big(a.pool),
    paidOut: big(a.paidOut),
    taskCount: num(a.taskCount),
    liveTasks: num(a.liveTasks),
    totalPoints: num(a.totalPoints),
    agreementHash: hex(a.agreementHash),
    agreementVersion: num(a.agreementVersion),
    settlementPool: big(a.settlementPool),
    recipients: num(a.recipients),
    settleAll: !!a.settleAll,
    claimedRecipients: num(a.claimedRecipients),
    settlementPaid: big(a.settlementPaid),
    members: (a.members as any[]).map(
      (m): MemberInfo => ({
        wallet: m.wallet.toBase58(),
        deposited: big(m.deposited),
        points: num(m.points),
        taskCount: num(m.taskCount),
        donePoints: num(m.donePoints),
        refunded: big(m.refunded),
        signed: !!m.signed,
        claimed: !!m.claimed,
        settlement: big(m.settlement),
      }),
    ),
  };
}

export function toTaskView(address: string, a: any): TaskView {
  return {
    address,
    project: a.project.toBase58(),
    index: num(a.index),
    assignee: a.assignee.toBase58(),
    originalAssignee: a.originalAssignee ? a.originalAssignee.toBase58() : null,
    points: num(a.points),
    contentHash: hex(a.contentHash),
    status: variant<TaskStatus>(a.status),
    submissionHash: hex(a.submissionHash),
    submittedAt: num(a.submittedAt),
    approvals: num(a.approvals),
    rejectCount: num(a.rejectCount),
    refunded: big(a.refunded),
    doneAt: num(a.doneAt),
    payer: a.payer.toBase58(),
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

// ---------- Instruction builders (no network, testable) ----------

type P = Program<NoFreeRider>;
const system = SystemProgram.programId;

export const build = {
  createProject: (p: P, leader: PublicKey, i: CreateProjectInput) =>
    p.methods
      .createProject(bn(i.projectId), hashToBytes(i.metaHash), bn(i.depositLamports), i.teamSize, bn(i.depositDeadline), bn(i.deadline), bn(i.cleanupPeriodSecs))
      .accountsPartial({ leader, project: projectPda(leader, i.projectId), systemProgram: system })
      .instruction(),
  joinProject: (p: P, member: PublicKey, project: PublicKey) => p.methods.joinProject().accountsPartial({ member, project, systemProgram: system }).instruction(),
  lockMembers: (p: P, leader: PublicKey, project: PublicKey) => p.methods.lockMembers().accountsPartial({ leader, project }).instruction(),
  /** index = the project's current task_count (seed of the new Task PDA) */
  createTask: (p: P, author: PublicKey, project: PublicKey, index: number, t: TaskInput) =>
    p.methods
      .createTask(pk(t.assignee), t.points, hashToBytes(t.contentHash))
      .accountsPartial({ author, project, task: taskPda(project, index), systemProgram: system })
      .instruction(),
  updateTask: (p: P, author: PublicKey, project: PublicKey, task: PublicKey, t: TaskInput) =>
    p.methods.updateTask(pk(t.assignee), t.points, hashToBytes(t.contentHash)).accountsPartial({ author, project, task }).instruction(),
  removeTask: (p: P, author: PublicKey, project: PublicKey, task: PublicKey, payer: PublicKey) =>
    p.methods.removeTask().accountsPartial({ author, project, task, payer }).instruction(),
  proposeAgreement: (p: P, member: PublicKey, project: PublicKey, hash: Hash32) =>
    p.methods.proposeAgreement(hashToBytes(hash)).accountsPartial({ member, project }).instruction(),
  signAgreement: (p: P, member: PublicKey, project: PublicKey, hash: Hash32) => p.methods.signAgreement(hashToBytes(hash)).accountsPartial({ member, project }).instruction(),
  requestChanges: (p: P, member: PublicKey, project: PublicKey) => p.methods.requestChanges().accountsPartial({ member, project }).instruction(),
  submitTask: (p: P, assignee: PublicKey, project: PublicKey, task: PublicKey, hash: Hash32) =>
    p.methods.submitTask(hashToBytes(hash)).accountsPartial({ assignee, project, task }).instruction(),
  reviewTask: (p: P, reviewer: PublicKey, project: PublicKey, task: PublicKey, assignee: PublicKey, approve: boolean) =>
    p.methods.reviewTask(approve).accountsPartial({ reviewer, project, task, assignee }).instruction(),
  endWorkPeriod: (p: P, caller: PublicKey, project: PublicKey) => p.methods.endWorkPeriod().accountsPartial({ caller, project }).instruction(),
  takeOverTask: (p: P, member: PublicKey, project: PublicKey, task: PublicKey) => p.methods.takeOverTask().accountsPartial({ member, project, task }).instruction(),
  settleProject: (p: P, caller: PublicKey, project: PublicKey) => p.methods.settleProject().accountsPartial({ caller, project }).instruction(),
  claimSettlement: (p: P, member: PublicKey, project: PublicKey) => p.methods.claimSettlement().accountsPartial({ member, project }).instruction(),
  cancelProject: (p: P, caller: PublicKey, project: PublicKey) => p.methods.cancelProject().accountsPartial({ caller, project }).instruction(),
  withdrawDeposit: (p: P, member: PublicKey, project: PublicKey) => p.methods.withdrawDeposit().accountsPartial({ member, project }).instruction(),
};

// ---------- Sending ----------

/** Simulation or execution error → NfrzError (program errors use the NfrError name) */
export function programError(err: unknown, logs: string[] | null | undefined, signature?: string): NfrzError {
  const custom = (err as { InstructionError?: [number, { Custom?: number } | string] } | null)?.InstructionError?.[1];
  const code = typeof custom === "object" && custom ? custom.Custom : undefined;
  const name = code !== undefined ? ERROR_NAMES.get(code) : undefined;
  if (name) return new NfrzError(name, undefined, signature);
  const hint = (logs ?? []).find((l) => /insufficient|error/i.test(l));
  return new NfrzError("TxFailed", hint ? `Transaction failed: ${hint.slice(0, 160)}` : "Transaction failed.", signature);
}

function isRejection(e: unknown): boolean {
  const msg = `${(e as Error)?.name ?? ""} ${(e as Error)?.message ?? ""}`;
  return /reject|denied|cancel|declined/i.test(msg);
}

async function send(connection: Connection, wallet: AnchorWallet | null, ixs: TransactionInstruction[]): Promise<string> {
  if (!wallet) throw new NfrzError("WalletNotConnected");
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  const tx = new Transaction({ feePayer: wallet.publicKey, blockhash, lastValidBlockHeight }).add(...ixs);

  // 1) Simulate: report state and permission errors before opening the wallet prompt
  const sim = await connection.simulateTransaction(tx);
  if (sim.value.err) throw programError(sim.value.err, sim.value.logs);

  // 2) Wallet signature (the private key never leaves the wallet)
  let signed: Transaction;
  try {
    signed = await wallet.signTransaction(tx);
  } catch (e) {
    throw new NfrzError(isRejection(e) ? "UserRejected" : "Unknown", isRejection(e) ? undefined : `Wallet error: ${(e as Error)?.message ?? e}`);
  }

  // 3) Send (preflight skipped because we simulated) → 4) confirm
  const signature = await connection.sendRawTransaction(signed.serialize(), { skipPreflight: true, maxRetries: 5 });
  try {
    const res = await connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, "confirmed");
    if (res.value.err) throw programError(res.value.err, null, signature);
    return signature;
  } catch (e) {
    if (e instanceof NfrzError) throw e;
    // Slow confirmation or expired blockhash: check once more whether it landed. Never resend
    const st = (await connection.getSignatureStatus(signature, { searchTransactionHistory: true }).catch(() => null))?.value;
    if (st?.err) throw programError(st.err, null, signature);
    if (st?.confirmationStatus === "confirmed" || st?.confirmationStatus === "finalized") return signature;
    throw new NfrzError("TxTimeout", undefined, signature);
  }
}

export function createProgramApi(connection: Connection, wallet: AnchorWallet | null): NfrzApi {
  const program = makeProgram(connection, wallet);
  const me = () => {
    if (!wallet) throw new NfrzError("WalletNotConnected");
    return wallet.publicKey;
  };
  const run = async (ix: Promise<TransactionInstruction>) => send(connection, wallet, [await ix]);
  const taskOf = async (address: string) => {
    const a = await program.account.task.fetchNullable(pk(address));
    if (!a) throw new NfrzError("NotFound", "Task not found on-chain.");
    return toTaskView(address, a);
  };

  return {
    async getProject(address) {
      const a = await program.account.project.fetchNullable(pk(address));
      return a ? toProjectView(address, a) : null;
    },
    async listMyProjects(wallet) {
      const all = await program.account.project.all();
      return all
        .map((x) => toProjectView(x.publicKey.toBase58(), x.account))
        .filter((p) => p.members.some((m) => m.wallet === wallet))
        .sort((a, b) => b.createdAt - a.createdAt);
    },
    async listTasks(projectAddress) {
      const all = await program.account.task.all([{ memcmp: { offset: 8, bytes: projectAddress } }]);
      return all.map((x) => toTaskView(x.publicKey.toBase58(), x.account)).sort((a, b) => a.index - b.index);
    },

    async createProject(input) {
      const address = projectPda(me(), input.projectId).toBase58();
      const signature = await run(build.createProject(program, me(), input));
      return { address, signature };
    },
    joinProject: (project) => run(build.joinProject(program, me(), pk(project))),
    lockMembers: (project) => run(build.lockMembers(program, me(), pk(project))),

    async createTask(projectAddress, input) {
      const p = await program.account.project.fetchNullable(pk(projectAddress));
      if (!p) throw new NfrzError("NotFound", "Project not found on-chain.");
      const index = num(p.taskCount);
      const signature = await run(build.createTask(program, me(), pk(projectAddress), index, input));
      return { address: taskPda(pk(projectAddress), index).toBase58(), signature, index };
    },
    async updateTask(taskAddress, input) {
      const t = await taskOf(taskAddress);
      return run(build.updateTask(program, me(), pk(t.project), pk(taskAddress), input));
    },
    async removeTask(taskAddress) {
      const t = await taskOf(taskAddress);
      return run(build.removeTask(program, me(), pk(t.project), pk(taskAddress), pk(t.payer)));
    },
    proposeAgreement: (project, hash) => run(build.proposeAgreement(program, me(), pk(project), hash)),
    signAgreement: (project, hash) => run(build.signAgreement(program, me(), pk(project), hash)),
    requestChanges: (project) => run(build.requestChanges(program, me(), pk(project))),

    async submitTask(taskAddress, hash) {
      const t = await taskOf(taskAddress);
      return run(build.submitTask(program, me(), pk(t.project), pk(taskAddress), hash));
    },
    async reviewTask(taskAddress, approve) {
      const t = await taskOf(taskAddress);
      return run(build.reviewTask(program, me(), pk(t.project), pk(taskAddress), pk(t.assignee), approve));
    },

    endWorkPeriod: (project) => run(build.endWorkPeriod(program, me(), pk(project))),
    async takeOverTask(taskAddress) {
      const t = await taskOf(taskAddress);
      return run(build.takeOverTask(program, me(), pk(t.project), pk(taskAddress)));
    },
    settleProject: (project) => run(build.settleProject(program, me(), pk(project))),
    claimSettlement: (project) => run(build.claimSettlement(program, me(), pk(project))),
    cancelProject: (project) => run(build.cancelProject(program, me(), pk(project))),
    async withdrawDeposit(project, cancelFirst = false) {
      const ixs = [await build.withdrawDeposit(program, me(), pk(project))];
      if (cancelFirst) ixs.unshift(await build.cancelProject(program, me(), pk(project)));
      return send(connection, wallet, ixs);
    },
  };
}
