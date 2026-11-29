// Minimal server checks: DB save/read, wallet sign-in (one-time nonce), forged sessions rejected, unauthorized changes rejected, confirmed data immutable.
// Runs db/schema.sql unchanged on pglite (in-memory PostgreSQL) instead of a real Supabase.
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

const A = Keypair.generate(); // leader
const B = Keypair.generate(); // invited teammate
const X = Keypair.generate(); // outsider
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
}, 120_000); // pglite (WASM) startup

describe("auth", () => {
  it("a nonce is used only once and only the wallet's own signature passes", async () => {
    const { nonce, message } = await issueNonce({ domain: "localhost:3000", uri: "http://localhost:3000", wallet: a, chainId: "solana:devnet" });
    const issued = await consumeNonce(nonce);
    expect(issued?.wallet).toBe(a);
    expect(await consumeNonce(nonce)).toBeNull(); // cannot be reused
    expect(verifyWalletSignature(a, message, signWith(A, message))).toBe(true);
    expect(verifyWalletSignature(a, message, signWith(X, message))).toBe(false); // another wallet's signature
    expect(verifyWalletSignature(a, message + "x", signWith(A, message))).toBe(false); // tampered message
  });

  it("rejects expired nonces", async () => {
    const { nonce } = await issueNonce({ domain: "d", uri: "u", wallet: a, chainId: "c", now: new Date(Date.now() - 10 * 60_000) });
    expect(await consumeNonce(nonce)).toBeNull();
  });

  it("rejects forged and expired session tokens", () => {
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

  it("saves and reads profiles and projects", async () => {
    expect((await repo.getProfile(a))?.displayName).toBe("Minji");
    const p = await repo.createProject(a, { name: "Business 101", description: "Team 3" });
    projectId = p.id;
    expect(p.sync.status).toBe("draft");
    expect(p.metaHash).toMatch(/^[0-9a-f]{64}$/);
    expect(p.members.map((m) => m.wallet)).toEqual([a]);
    expect((await repo.listProjects(a)).map((q) => q.id)).toContain(projectId);
    expect(await repo.listProjects(x)).toEqual([]);
  });

  it("non-members cannot read or write", async () => {
    await expect(repo.getProjectDetail(x, projectId)).rejects.toSatisfy((e) => code(e) === 403);
    await expect(repo.saveTaskContent(x, projectId, crypto.randomUUID(), { title: "t", description: "", criteria: [], due: "2026-12-10", hours: null, why: null })).rejects.toSatisfy((e) => code(e) === 403);
    await expect(repo.createInvite(x, projectId, 3, 24)).rejects.toSatisfy((e) => code(e) === 403);
  });

  it("only teammates who joined by invite get access, and leader-only actions are rejected", async () => {
    const inv = await repo.createInvite(a, projectId, 1, 24);
    expect((await repo.previewInvite(b, inv.code)).projectName).toBe("Business 101");
    await repo.acceptInvite(b, inv.code);
    expect((await repo.getProjectDetail(b, projectId)).members).toHaveLength(2);
    await expect(repo.acceptInvite(x, inv.code)).rejects.toSatisfy((e) => code(e) === 404); // max_uses of 1 used up
    await expect(repo.updateProjectMeta(b, projectId, { name: "hacked", description: "" })).rejects.toSatisfy((e) => code(e) === 403);
    expect((await repo.listNotifications(a)).map((n) => n.kind)).toContain("invite_accepted");
  });

  it("working styles are saved only for oneself", async () => {
    await repo.saveWorkingStyle(b, projectId, { good: ["Research"], avoid: ["Video"], hours: 6, busyStart: "2026-12-01", busyEnd: "2026-12-03", notes: "" });
    const d = await repo.getProjectDetail(a, projectId);
    expect(d.workingStyles[b]).toMatchObject({ good: ["Research"], busyStart: "2026-12-01" });
    expect(d.workingStyles[a]).toBeUndefined();
  });

  it("confirmed task content is not overwritten; edits become a pending revision", async () => {
    const id = crypto.randomUUID();
    const t = await repo.saveTaskContent(a, projectId, id, { title: "Research", description: "d", criteria: ["5 sources"], due: "2026-12-10", hours: 4, why: null });
    // retry (same id) → idempotent update
    const again = await repo.saveTaskContent(a, projectId, id, { title: "Research", description: "d", criteria: ["5 sources"], due: "2026-12-10", hours: 4, why: null });
    expect(again.contentHash).toBe(t.contentHash);
    await pg.query("update tasks set sync_status = 'confirmed' where id = $1", [id]);
    await expect(pg.query("update tasks set title = 'changed' where id = $1", [id])).rejects.toThrow(/immutable/); // DB trigger
    const edited = await repo.saveTaskContent(a, projectId, id, { title: "Research v2", description: "d", criteria: ["5 sources"], due: "2026-12-10", hours: 4, why: null });
    expect(edited.title).toBe("Research");
    expect(edited.contentHash).toBe(t.contentHash);
    expect(edited.pending?.content.title).toBe("Research v2");
    await expect(repo.deleteTask(a, projectId, id)).rejects.toSatisfy((e) => code(e) === 409);
  });

  it("AI drafts are saved only with members as assignees and points totaling 100", async () => {
    const task = (assignee: string, points: number) => ({ id: crypto.randomUUID(), title: "T", description: "", criteria: [], due: "2026-12-10", hours: 2, why: "w", assignee, points });
    const base = { id: null, brief: "brief", count: 2, approach: "even" as const, model: "m", edited: false, regenerationsLeft: 2 };
    await expect(repo.saveDraft(a, projectId, { ...base, tasks: [task(a, 50), task(x, 50)] })).rejects.toSatisfy((e) => code(e) === 400);
    await expect(repo.saveDraft(a, projectId, { ...base, tasks: [task(a, 50), task(b, 40)] })).rejects.toSatisfy((e) => code(e) === 400);
    const d = await repo.saveDraft(a, projectId, { ...base, tasks: [task(a, 50), task(b, 50)] });
    expect((await repo.getProjectDetail(b, projectId)).draft?.id).toBe(d.id);
  });

  it("you cannot review your own submission or review the same submission twice", async () => {
    const taskId = crypto.randomUUID();
    await repo.saveTaskContent(a, projectId, taskId, { title: "Slides", description: "", criteria: [], due: "2026-12-10", hours: null, why: null });
    const sub = await repo.createSubmission(b, projectId, taskId, { url: "https://x.test", note: "done", fileName: null, checked: [] });
    await expect(repo.createReview(b, projectId, taskId, { submissionId: sub.id, decision: "approved", reason: "" })).rejects.toSatisfy((e) => code(e) === 403);
    await repo.createReview(a, projectId, taskId, { submissionId: sub.id, decision: "rejected", reason: "missing sources" });
    await expect(repo.createReview(a, projectId, taskId, { submissionId: sub.id, decision: "approved", reason: "" })).rejects.toSatisfy((e) => code(e) === "23505");
    expect((await repo.listNotifications(b)).map((n) => n.kind)).toContain("submission_rejected");
  });

  it("attachments: only the submitter uploads (matching name, once) and only members download", async () => {
    const taskId = crypto.randomUUID();
    await repo.saveTaskContent(a, projectId, taskId, { title: "Report", description: "", criteria: [], due: "2026-12-10", hours: null, why: null });
    const sub = await repo.createSubmission(b, projectId, taskId, { url: "", note: "report", fileName: "report.pdf", checked: [] });
    const file = { name: "report.pdf", type: "application/pdf", data: new Uint8Array([1, 2, 3]), sha256: "ab".repeat(32) };
    await expect(repo.saveSubmissionFile(a, projectId, taskId, sub.id, file)).rejects.toSatisfy((e) => code(e) === 403); // not the submitter
    await expect(repo.saveSubmissionFile(b, projectId, taskId, sub.id, { ...file, name: "other.pdf" })).rejects.toSatisfy((e) => code(e) === 400);
    await repo.saveSubmissionFile(b, projectId, taskId, sub.id, file);
    await expect(repo.saveSubmissionFile(b, projectId, taskId, sub.id, file)).rejects.toSatisfy((e) => code(e) === 409); // only once
    expect(Array.from((await repo.getSubmissionFile(a, projectId, taskId, sub.id)).data)).toEqual([1, 2, 3]);
    await expect(repo.getSubmissionFile(x, projectId, taskId, sub.id)).rejects.toSatisfy((e) => code(e) === 403); // outsider
    expect((await repo.getProjectDetail(a, projectId)).submissions.find((v) => v.id === sub.id)?.hasFile).toBe(true);
  });
});
