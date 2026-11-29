// Arguments and accounts of key transactions, PDAs and amount units (no network). Owner: C
import { BorshInstructionCoder, type Idl } from "@anchor-lang/core";
import { Connection, Keypair, PublicKey, SystemProgram } from "@solana/web3.js";
import { describe, expect, it } from "vitest";

import { getAmountUnit, parseSolDeposit, secToMs, setAmountUnit, usdc } from "../app/format";
import { PROGRAM_ID } from "./config";
import { lamportsToSol, solToLamports } from "./format";
import { build, IDL, makeProgram } from "./program";
import { projectPda, taskPda } from "./pda";

const program = makeProgram(new Connection("http://127.0.0.1:1"), null); // builds instructions only (no RPC calls)
const coder = new BorshInstructionCoder(IDL as unknown as Idl);
const leader = Keypair.generate().publicKey;
const member = Keypair.generate().publicKey;
const hash = "ab".repeat(32);
const decode = (data: Buffer) => coder.decode(data.toString("hex"), "hex")!;
const keys = (ix: { keys: { pubkey: PublicKey; isSigner: boolean; isWritable: boolean }[] }) => ix.keys.map((k) => [k.pubkey.toBase58(), k.isSigner, k.isWritable]);

describe("PDA", () => {
  it("project/task PDAs use the INTERFACE.md seeds and the Program ID", () => {
    const id = 42n;
    const le = Buffer.alloc(8);
    le.writeBigUInt64LE(id);
    const [expected] = PublicKey.findProgramAddressSync([Buffer.from("project"), leader.toBuffer(), le], new PublicKey(PROGRAM_ID));
    expect(projectPda(leader, id).toBase58()).toBe(expected.toBase58());
    const idx = Buffer.alloc(4);
    idx.writeUInt32LE(3);
    const [t] = PublicKey.findProgramAddressSync([Buffer.from("task"), expected.toBuffer(), idx], new PublicKey(PROGRAM_ID));
    expect(taskPda(expected, 3).toBase58()).toBe(t.toBase58());
    expect(IDL.address).toBe(PROGRAM_ID);
  });
});

describe("instruction layout", () => {
  it("create_project: args (u64, hash, lamports, times in seconds) and accounts (leader signer, Project PDA, System)", async () => {
    const ix = await build.createProject(program, leader, {
      projectId: 7n,
      metaHash: hash,
      depositLamports: 100_000_000n,
      teamSize: 4,
      depositDeadline: 1_800_000_000,
      deadline: 1_800_600_000,
      cleanupPeriodSecs: 172_800,
    });
    expect(ix.programId.toBase58()).toBe(PROGRAM_ID);
    expect(keys(ix)).toEqual([
      [leader.toBase58(), true, true],
      [projectPda(leader, 7n).toBase58(), false, true],
      [SystemProgram.programId.toBase58(), false, false],
    ]);
    const d = decode(ix.data);
    const a = d.data as Record<string, { toString(): string } | number[]>;
    expect(d.name).toMatch(/create_?project/i);
    expect(String(a.project_id ?? a.projectId)).toBe("7");
    expect(String(a.deposit_lamports ?? a.depositLamports)).toBe("100000000");
    expect(String(a.deadline)).toBe("1800600000");
    expect(Buffer.from((a.meta_hash ?? a.metaHash) as number[]).toString("hex")).toBe(hash);
  });

  it("create_task: Task PDA = [task, project, task_count]", async () => {
    const project = projectPda(leader, 7n);
    const ix = await build.createTask(program, member, project, 5, { assignee: leader.toBase58(), points: 25, contentHash: hash });
    expect(keys(ix).slice(0, 3)).toEqual([
      [member.toBase58(), true, true],
      [project.toBase58(), false, true],
      [taskPda(project, 5).toBase58(), false, true],
    ]);
    const a = decode(ix.data).data as Record<string, unknown>;
    expect(a.points).toBe(25);
    expect((a.assignee as PublicKey).toBase58()).toBe(leader.toBase58());
  });

  it("review_task: reviewer signer, assignee account, approve argument", async () => {
    const project = projectPda(leader, 7n);
    const task = taskPda(project, 0);
    const ix = await build.reviewTask(program, member, project, task, leader, false);
    expect(keys(ix)).toEqual([
      [member.toBase58(), true, false],
      [project.toBase58(), false, true],
      [task.toBase58(), false, true],
      [leader.toBase58(), false, true],
    ]);
    expect(decode(ix.data).data).toMatchObject({ approve: false });
  });

  it("submit_task and sign_agreement: 32-byte hash arguments", async () => {
    const project = projectPda(leader, 7n);
    const sub = decode((await build.submitTask(program, member, project, taskPda(project, 1), hash)).data).data as Record<string, number[]>;
    expect(Buffer.from(sub.submission_hash ?? sub.submissionHash).toString("hex")).toBe(hash);
    const sign = decode((await build.signAgreement(program, member, project, hash)).data).data as Record<string, number[]>;
    expect(Buffer.from(sign.agreement_hash ?? sign.agreementHash).toString("hex")).toBe(hash);
  });
});

describe("amount and time units", () => {
  it("SOL ↔ lamports exact with bigint, minimum deposit 0.01 SOL", () => {
    expect(solToLamports("1.5")).toBe(1_500_000_000n);
    expect(solToLamports("0.000000001")).toBe(1n);
    expect(solToLamports("0.0000000001")).toBeNull(); // 10 decimals
    expect(lamportsToSol(1_000_000_001n)).toBe("1.000000001");
    expect(parseSolDeposit("0.01")).toBe(10_000_000n);
    expect(parseSolDeposit("0.009")).toBeNull();
    expect(parseSolDeposit("abc")).toBeNull();
  });

  it("service mode shows SOL; seconds → ms", () => {
    const prev = getAmountUnit();
    setAmountUnit("SOL");
    expect(usdc(1_500_000_000)).toBe("1.5 SOL");
    expect(usdc(333_333_333)).toBe("0.3333 SOL");
    setAmountUnit(prev);
    expect(secToMs(1_800_000_000)).toBe(1_800_000_000_000);
  });
});
