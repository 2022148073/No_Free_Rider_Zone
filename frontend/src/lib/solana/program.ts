// 실제 Anchor 클라이언트 (NfrzApi 구현). 소유자: C
// - 조회: program.account.*로 읽어 types.ts 형태(bigint 금액, Unix 초, hex 해시)로 바꾼다.
// - 변경: instruction을 만들고 → 시뮬레이션(프로그램 오류는 지갑 창 전에 잡는다) → 연결된 지갑이 서명 → 전송 → 확인.
//   지갑 거절(UserRejected) / 실행 실패(TxFailed, 프로그램 오류는 NfrErrorName) / 확인 지연(TxTimeout, signature 포함)을 구분한다.
//   확인 지연이면 상태를 조회해 이미 성공했는지 확인하고, 같은 트랜잭션을 다시 보내지 않는다.
// - Program ID는 config.PROGRAM_ID 하나만 쓴다 (PDA 계산·IDL 주소·서버 확인이 같은 값을 쓴다).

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

/** NfrzApi의 모든 메서드 이름 (stub 생성용) */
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

/** 모든 메서드가 `message`로 실패하는 API (목업용) */
export function unimplementedApi(message: string): NfrzApi {
  const fail = async (): Promise<never> => {
    throw new NfrzError("Unknown", message);
  };
  return Object.fromEntries(NFRZ_API_METHODS.map((m) => [m, fail])) as unknown as NfrzApi;
}

/** IDL의 주소를 config.PROGRAM_ID로 맞춘다 (배포 후 NEXT_PUBLIC_PROGRAM_ID만 바꾸면 된다) */
export const IDL = { ...(idlJson as object), address: PROGRAM_ID } as unknown as NoFreeRider;

const ERROR_NAMES = new Map<number, NfrErrorName>((idlJson as { errors: { code: number; name: NfrErrorName }[] }).errors.map((e) => [e.code, e.name]));

/** 조회 전용 지갑 (서명하면 오류) */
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

// ---------- 변환 ----------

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

/* eslint-disable @typescript-eslint/no-explicit-any -- Anchor가 디코딩한 계정 객체 */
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

// ---------- instruction 만들기 (네트워크 없이, 테스트 가능) ----------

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
  /** index = 프로젝트의 현재 task_count (새 Task PDA seed) */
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

// ---------- 전송 ----------

/** 시뮬레이션·실행 오류 → NfrzError (프로그램 오류는 NfrError 이름) */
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

  // 1) 시뮬레이션: 상태·권한 오류를 지갑 창을 띄우기 전에 알려 준다
  const sim = await connection.simulateTransaction(tx);
  if (sim.value.err) throw programError(sim.value.err, sim.value.logs);

  // 2) 지갑 서명 (개인 키는 지갑에만 있다)
  let signed: Transaction;
  try {
    signed = await wallet.signTransaction(tx);
  } catch (e) {
    throw new NfrzError(isRejection(e) ? "UserRejected" : "Unknown", isRejection(e) ? undefined : `Wallet error: ${(e as Error)?.message ?? e}`);
  }

  // 3) 전송 (시뮬레이션을 했으므로 preflight 생략) → 4) 확인
  const signature = await connection.sendRawTransaction(signed.serialize(), { skipPreflight: true, maxRetries: 5 });
  try {
    const res = await connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, "confirmed");
    if (res.value.err) throw programError(res.value.err, null, signature);
    return signature;
  } catch (e) {
    if (e instanceof NfrzError) throw e;
    // 확인 지연·blockhash 만료: 실제로 처리됐는지 한 번 더 본다. 다시 보내지 않는다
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
