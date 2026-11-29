// 서버 최소 검증: DB 저장·조회, 서명 로그인(nonce 1회), 세션 위조 거부, 권한 없는 수정 거부, 확정 데이터 불변.
// 실제 Supabase 대신 pglite(메모리 PostgreSQL)에 db/schema.sql을 그대로 적용해 돌린다.
import { createPrivateKey, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { Keypair } from "@solana/web3.js";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }) }));

import { createSessionToken, verifySessionToken } from "./auth/session";
import { consumeNonce, issueNonce, verifyWalletSignature } from "./auth/siws";
import { setDbForTests, type Db } from "./db";
import * as repo from "./repo";

const pg = new PGlite();
const db: Db = { query: async (text, params) => (await pg.query(text, params as unknown[])).rows as never[] };

const A = Keypair.generate(); // 팀장
const B = Keypair.generate(); // 초대받은 팀원
const X = Keypair.generate(); // 외부인
const a = A.publicKey.toBase58();
const b = B.publicKey.toBase58();
const x = X.publicKey.toBase58();

function signWith(kp: Keypair, message: string): Uint8Array {
  // Solana secretKey = seed(32) + pubkey(32) → PKCS8 DER
  const der = Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), Buffer.from(kp.secretKey.slice(0, 32))]);
  return new Uint8Array(sign(null, Buffer.from(message), createPrivateKey({ key: der, format: "der", type: "pkcs8" })));
}

const code = (e: unknown) => (e as { status?: number; code?: string }).status ?? (e as { code?: string }).code;

beforeAll(async () => {
  process.env.SESSION_SECRET = "test-secret-test-secret-test-secret-1234";
  await pg.exec(readFileSync(join(__dirname, "../../db/schema.sql"), "utf8"));
  setDbForTests(db);
  await repo.upsertProfile(a, "Minji");
  await repo.upsertProfile(b, "Junho");
  await repo.upsertProfile(x, "Mallory");
}, 120_000); // pglite(WASM) 기동

describe("auth", () => {
  it("nonce는 한 번만 쓰이고, 서명은 해당 지갑 것만 통과한다", async () => {
    const { nonce, message } = await issueNonce({ domain: "localhost:3000", uri: "http://localhost:3000", wallet: a, chainId: "solana:devnet" });
    const issued = await consumeNonce(nonce);
    expect(issued?.wallet).toBe(a);
    expect(await consumeNonce(nonce)).toBeNull(); // 재사용 불가
    expect(verifyWalletSignature(a, message, signWith(A, message))).toBe(true);
    expect(verifyWalletSignature(a, message, signWith(X, message))).toBe(false); // 다른 지갑의 서명
    expect(verifyWalletSignature(a, message + "x", signWith(A, message))).toBe(false); // 문장 변조
  });

  it("만료된 nonce는 거부한다", async () => {
    const { nonce } = await issueNonce({ domain: "d", uri: "u", wallet: a, chainId: "c", now: new Date(Date.now() - 10 * 60_000) });
    expect(await consumeNonce(nonce)).toBeNull();
  });

  it("세션 토큰 위조·만료를 거부한다", () => {
    const { token } = createSessionToken(a);
    expect(verifySessionToken(token)?.wallet).toBe(a);
    const [body, sig] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, "base64url").toString()), wallet: x })).toString("base64url");
    expect(verifySessionToken(`${forged}.${sig}`)).toBeNull();
    expect(verifySessionToken(token, Math.floor(Date.now() / 1000) + 13 * 3600)).toBeNull();
  });
});

describe("projects & access control", () => {
  let projectId = "";

  it("프로필·프로젝트를 저장하고 조회한다", async () => {
    expect((await repo.getProfile(a))?.displayName).toBe("Minji");
    const p = await repo.createProject(a, { name: "Business 101", description: "Team 3" });
    projectId = p.id;
    expect(p.sync.status).toBe("draft");
    expect(p.metaHash).toMatch(/^[0-9a-f]{64}$/);
    expect(p.members.map((m) => m.wallet)).toEqual([a]);
    expect((await repo.listProjects(a)).map((q) => q.id)).toContain(projectId);
    expect(await repo.listProjects(x)).toEqual([]);
  });

  it("멤버가 아니면 읽기·쓰기를 거부한다", async () => {
    await expect(repo.getProjectDetail(x, projectId)).rejects.toSatisfy((e) => code(e) === 403);
    await expect(repo.saveTaskContent(x, projectId, crypto.randomUUID(), { title: "t", description: "", criteria: [], due: "2026-12-10", hours: null, why: null })).rejects.toSatisfy((e) => code(e) === 403);
    await expect(repo.createInvite(x, projectId, 3, 24)).rejects.toSatisfy((e) => code(e) === 403);
  });

  it("초대 링크로 들어온 팀원만 접근하고, 팀장 전용 동작은 거부한다", async () => {
    const inv = await repo.createInvite(a, projectId, 1, 24);
    expect((await repo.previewInvite(b, inv.code)).projectName).toBe("Business 101");
    await repo.acceptInvite(b, inv.code);
    expect((await repo.getProjectDetail(b, projectId)).members).toHaveLength(2);
    await expect(repo.acceptInvite(x, inv.code)).rejects.toSatisfy((e) => code(e) === 404); // max_uses 1 소진
    await expect(repo.updateProjectMeta(b, projectId, { name: "hacked", description: "" })).rejects.toSatisfy((e) => code(e) === 403);
    expect((await repo.listNotifications(a)).map((n) => n.kind)).toContain("invite_accepted");
  });

  it("업무 성향은 본인 것만 저장된다", async () => {
    await repo.saveWorkingStyle(b, projectId, { good: ["Research"], avoid: ["Video"], hours: 6, busyStart: "2026-12-01", busyEnd: "2026-12-03", notes: "" });
    const d = await repo.getProjectDetail(a, projectId);
    expect(d.workingStyles[b]).toMatchObject({ good: ["Research"], busyStart: "2026-12-01" });
    expect(d.workingStyles[a]).toBeUndefined();
  });

  it("확정된 태스크 내용은 덮어쓰지 않고 수정안(pending)으로 둔다", async () => {
    const id = crypto.randomUUID();
    const t = await repo.saveTaskContent(a, projectId, id, { title: "Research", description: "d", criteria: ["5 sources"], due: "2026-12-10", hours: 4, why: null });
    // 재시도(같은 id) → 멱등 갱신
    const again = await repo.saveTaskContent(a, projectId, id, { title: "Research", description: "d", criteria: ["5 sources"], due: "2026-12-10", hours: 4, why: null });
    expect(again.contentHash).toBe(t.contentHash);
    await pg.query("update tasks set sync_status = 'confirmed' where id = $1", [id]);
    await expect(pg.query("update tasks set title = 'changed' where id = $1", [id])).rejects.toThrow(/immutable/); // DB 트리거
    const edited = await repo.saveTaskContent(a, projectId, id, { title: "Research v2", description: "d", criteria: ["5 sources"], due: "2026-12-10", hours: 4, why: null });
    expect(edited.title).toBe("Research");
    expect(edited.contentHash).toBe(t.contentHash);
    expect(edited.pending?.content.title).toBe("Research v2");
    await expect(repo.deleteTask(a, projectId, id)).rejects.toSatisfy((e) => code(e) === 409);
  });

  it("AI 초안은 멤버에게만, 포인트 합 100일 때만 저장된다", async () => {
    const task = (assignee: string, points: number) => ({ id: crypto.randomUUID(), title: "T", description: "", criteria: [], due: "2026-12-10", hours: 2, why: "w", assignee, points });
    const base = { id: null, brief: "brief", count: 2, approach: "even" as const, model: "m", edited: false, regenerationsLeft: 2 };
    await expect(repo.saveDraft(a, projectId, { ...base, tasks: [task(a, 50), task(x, 50)] })).rejects.toSatisfy((e) => code(e) === 400);
    await expect(repo.saveDraft(a, projectId, { ...base, tasks: [task(a, 50), task(b, 40)] })).rejects.toSatisfy((e) => code(e) === 400);
    const d = await repo.saveDraft(a, projectId, { ...base, tasks: [task(a, 50), task(b, 50)] });
    expect((await repo.getProjectDetail(b, projectId)).draft?.id).toBe(d.id);
  });

  it("자기 제출은 검토할 수 없고, 같은 제출에 두 번 검토할 수 없다", async () => {
    const taskId = crypto.randomUUID();
    await repo.saveTaskContent(a, projectId, taskId, { title: "Slides", description: "", criteria: [], due: "2026-12-10", hours: null, why: null });
    const sub = await repo.createSubmission(b, projectId, taskId, { url: "https://x.test", note: "done", fileName: null, checked: [] });
    await expect(repo.createReview(b, projectId, taskId, { submissionId: sub.id, decision: "approved", reason: "" })).rejects.toSatisfy((e) => code(e) === 403);
    await repo.createReview(a, projectId, taskId, { submissionId: sub.id, decision: "rejected", reason: "missing sources" });
    await expect(repo.createReview(a, projectId, taskId, { submissionId: sub.id, decision: "approved", reason: "" })).rejects.toSatisfy((e) => code(e) === "23505");
    expect((await repo.listNotifications(b)).map((n) => n.kind)).toContain("submission_rejected");
  });

  it("첨부 파일: 제출자만 올리고(이름 일치·1회), 멤버만 내려받는다", async () => {
    const taskId = crypto.randomUUID();
    await repo.saveTaskContent(a, projectId, taskId, { title: "Report", description: "", criteria: [], due: "2026-12-10", hours: null, why: null });
    const sub = await repo.createSubmission(b, projectId, taskId, { url: "", note: "report", fileName: "report.pdf", checked: [] });
    const file = { name: "report.pdf", type: "application/pdf", data: new Uint8Array([1, 2, 3]), sha256: "ab".repeat(32) };
    await expect(repo.saveSubmissionFile(a, projectId, taskId, sub.id, file)).rejects.toSatisfy((e) => code(e) === 403); // 제출자 아님
    await expect(repo.saveSubmissionFile(b, projectId, taskId, sub.id, { ...file, name: "other.pdf" })).rejects.toSatisfy((e) => code(e) === 400);
    await repo.saveSubmissionFile(b, projectId, taskId, sub.id, file);
    await expect(repo.saveSubmissionFile(b, projectId, taskId, sub.id, file)).rejects.toSatisfy((e) => code(e) === 409); // 한 번만
    expect(Array.from((await repo.getSubmissionFile(a, projectId, taskId, sub.id)).data)).toEqual([1, 2, 3]);
    await expect(repo.getSubmissionFile(x, projectId, taskId, sub.id)).rejects.toSatisfy((e) => code(e) === 403); // 외부인
    expect((await repo.getProjectDetail(a, projectId)).submissions.find((v) => v.id === sub.id)?.hasFile).toBe(true);
  });
});
