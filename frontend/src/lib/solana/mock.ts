// ★ 공유 파일 (인터페이스 변경 PR에서 함께 수정). 기본 소유자: C
// 프로그램 배포 전 개발용 목업. 규칙은 docs/INTERFACE.md "동작 상세"를 그대로 따른다.
// 데이터는 메모리에만 있고 새로고침하면 초기화된다. 연결한 지갑이 바뀌어도 초기화된다.
//
// 시드 데이터 (연결한 지갑 = 나):
//   1. 캡스톤 디자인      Active, 내가 팀장. 검토 대기 태스크 있음 → 팀장 검토 화면 확인용
//   2. 데이터베이스 팀플  Active, 내가 팀원. 내 태스크 Todo/InReview → 제출 화면 확인용
//   3. 웹 프로그래밍 과제 Recruiting, 내가 비멤버 → 참여 화면 확인용 (내 목록에는 안 보임. 주소로 접근)
//   4. 알고리즘 스터디    Active, 마감 지남, 나는 완료자 → 정산·수령 확인용

import { NfrzError } from "./errors";
import { nowSeconds, utf8Length } from "./format";
import {
  NFR_LIMITS,
  type CreateProjectInput,
  type MemberInfo,
  type NfrzApi,
  type ProjectView,
  type TaskStatus,
  type TaskView,
} from "./types";

const SOL = 1_000_000_000n;
const DAY = 86_400;
const DELAY_MS = 300;

/** 비로그인 상태에서 목록을 볼 때 쓰는 가짜 "나" */
const PLACEHOLDER_ME = fakeAddress("me");

/** 주소처럼 보이는 결정적 문자열 (실제 공개키 아님) */
function fakeAddress(label: string): string {
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let h = 2166136261;
  let out = "";
  for (let i = 0; i < 44; i++) {
    h = Math.imul(h ^ label.charCodeAt(i % label.length) ^ i, 16777619) >>> 0;
    out += alphabet[h % 58];
  }
  return out;
}

const ALICE = fakeAddress("alice");
const BOB = fakeAddress("bob");
const CAROL = fakeAddress("carol");
const DAVE = fakeAddress("dave");

interface Store {
  me: string;
  projects: Map<string, ProjectView>;
  tasks: Map<string, TaskView>;
}

let store: Store | null = null;
let sigCounter = 0;

function member(wallet: string, deposited: bigint, taskCount: number, approvedCount = 0, refunded = 0n): MemberInfo {
  return { wallet, deposited, refunded, taskCount, approvedCount, settled: false };
}

function task(project: string, index: number, assignee: string, title: string, status: TaskStatus, refunded = 0n): TaskView {
  const now = nowSeconds();
  return {
    address: fakeAddress(`${project}-task-${index}`),
    project,
    index,
    assignee,
    title,
    submissionUri: status === "Todo" ? "" : `https://github.com/example/repo/pull/${index + 1}`,
    status,
    rejectCount: 0,
    submittedAt: status === "Todo" ? 0 : now - DAY,
    reviewedAt: status === "Approved" ? now - DAY / 2 : 0,
    refunded,
  };
}

function seed(me: string): Store {
  const now = nowSeconds();
  const projects = new Map<string, ProjectView>();
  const tasks = new Map<string, TaskView>();
  const add = (p: ProjectView, ts: TaskView[]) => {
    projects.set(p.address, p);
    ts.forEach((t) => tasks.set(t.address, t));
  };
  const base = (address: string, leader: string, name: string, deposit: bigint): ProjectView => ({
    address,
    leader,
    projectId: BigInt(now),
    name,
    depositLamports: deposit,
    deadline: now + 3 * DAY,
    status: "Active",
    taskCount: 0,
    completedMembers: 0,
    settlementPool: 0n,
    claimedCompleters: 0,
    members: [],
    createdAt: now - 2 * DAY,
  });

  // 1. 내가 팀장
  const p1 = fakeAddress(`${me}-capstone`);
  add(
    {
      ...base(p1, me, "캡스톤 디자인", 1n * SOL),
      taskCount: 8,
      members: [member(me, SOL, 2, 1, SOL / 2n), member(ALICE, SOL, 2, 1, SOL / 2n), member(BOB, SOL, 2), member(CAROL, SOL, 2)],
    },
    [
      task(p1, 0, me, "요구사항 명세서 작성", "Approved", SOL / 2n),
      task(p1, 1, me, "최종 발표 자료", "Todo"),
      task(p1, 2, ALICE, "DB 스키마 설계", "Approved", SOL / 2n),
      task(p1, 3, ALICE, "API 서버 구현", "InReview"),
      task(p1, 4, BOB, "로그인 화면", "InReview"),
      task(p1, 5, BOB, "대시보드 화면", "Todo"),
      task(p1, 6, CAROL, "테스트 시나리오", "Todo"),
      task(p1, 7, CAROL, "배포 스크립트", "Todo"),
    ],
  );

  // 2. 내가 팀원
  const p2 = fakeAddress(`${me}-database`);
  add(
    {
      ...base(p2, DAVE, "데이터베이스 팀플", SOL / 2n),
      taskCount: 6,
      members: [member(DAVE, SOL / 2n, 2), member(me, SOL / 2n, 2), member(ALICE, SOL / 2n, 2)],
    },
    [
      task(p2, 0, DAVE, "ERD 작성", "InReview"),
      task(p2, 1, DAVE, "보고서 취합", "Todo"),
      task(p2, 2, me, "정규화 분석", "InReview"),
      task(p2, 3, me, "쿼리 최적화 실험", "Todo"),
      task(p2, 4, ALICE, "인덱스 설계", "Todo"),
      task(p2, 5, ALICE, "발표", "Todo"),
    ],
  );

  // 3. 모집 중, 나는 비멤버
  const p3 = fakeAddress(`${me}-webprog`);
  add({ ...base(p3, BOB, "웹 프로그래밍 과제", SOL / 10n), status: "Recruiting", members: [member(BOB, SOL / 10n, 0), member(CAROL, SOL / 10n, 0)] }, []);

  // 4. 마감 지남, 나는 완료자, DAVE는 무임승차
  const p4 = fakeAddress(`${me}-algo`);
  add(
    {
      ...base(p4, me, "알고리즘 스터디", SOL),
      deadline: now - 3600,
      taskCount: 4,
      completedMembers: 1,
      members: [member(me, SOL, 2, 2, SOL), member(DAVE, SOL, 2)],
    },
    [
      task(p4, 0, me, "DP 문제 풀이", "Approved", SOL / 2n),
      task(p4, 1, me, "그래프 문제 풀이", "Approved", SOL / 2n),
      task(p4, 2, DAVE, "그리디 문제 풀이", "Todo"),
      task(p4, 3, DAVE, "정리 노트", "Todo"),
    ],
  );

  return { me, projects, tasks };
}

function getStore(me: string | null): Store {
  const key = me ?? PLACEHOLDER_ME;
  if (!store || store.me !== key) store = seed(key);
  return store;
}

const delay = () => new Promise((r) => setTimeout(r, DELAY_MS));
const signature = () => `mockSig${++sigCounter}`;

function fail(code: ConstructorParameters<typeof NfrzError>[0]): never {
  throw new NfrzError(code);
}

function checkString(s: string, max: number, tooLong: "NameTooLong" | "TitleTooLong" | "UriTooLong") {
  if (s.trim() === "") fail("EmptyString");
  if (utf8Length(s) > max) fail(tooLong);
}

/** `wallet`이 null이면 조회만 가능한 목업 API */
export function createMockApi(wallet: string | null): NfrzApi {
  const s = () => getStore(wallet);
  const me = () => wallet ?? fail("WalletNotConnected");
  const project = (address: string) => s().projects.get(address) ?? fail("NotFound");
  const taskOf = (address: string) => s().tasks.get(address) ?? fail("NotFound");
  const memberIdx = (p: ProjectView, w: string) => p.members.findIndex((m) => m.wallet === w);

  return {
    async getProject(address) {
      await delay();
      const p = s().projects.get(address);
      return p ? structuredClone(p) : null;
    },

    async listMyProjects(w) {
      await delay();
      return [...s().projects.values()]
        .filter((p) => p.members.some((m) => m.wallet === w))
        .sort((a, b) => b.createdAt - a.createdAt)
        .map((p) => structuredClone(p));
    },

    async listTasks(projectAddress) {
      await delay();
      return [...s().tasks.values()]
        .filter((t) => t.project === projectAddress)
        .sort((a, b) => a.index - b.index)
        .map((t) => structuredClone(t));
    },

    async createProject({ name, depositLamports, deadline }: CreateProjectInput) {
      await delay();
      const leader = me();
      checkString(name, NFR_LIMITS.nameMaxLen, "NameTooLong");
      if (depositLamports < NFR_LIMITS.minDepositLamports) fail("DepositTooSmall");
      const now = nowSeconds();
      if (deadline <= now) fail("DeadlineInPast");
      const projectId = BigInt(Date.now());
      const address = fakeAddress(`${leader}-${projectId}`);
      s().projects.set(address, {
        address,
        leader,
        projectId,
        name,
        depositLamports,
        deadline,
        status: "Recruiting",
        taskCount: 0,
        completedMembers: 0,
        settlementPool: 0n,
        claimedCompleters: 0,
        members: [member(leader, depositLamports, 0)],
        createdAt: now,
      });
      return { address, signature: signature() };
    },

    async joinProject(projectAddress) {
      await delay();
      const w = me();
      const p = project(projectAddress);
      if (p.status !== "Recruiting") fail("InvalidStatus");
      if (memberIdx(p, w) >= 0) fail("AlreadyMember");
      if (p.members.length >= NFR_LIMITS.maxMembers) fail("ProjectFull");
      p.members.push(member(w, p.depositLamports, 0));
      return signature();
    },

    async lockMembers(projectAddress) {
      await delay();
      const p = project(projectAddress);
      if (p.leader !== me()) fail("NotLeader");
      if (p.status !== "Recruiting") fail("InvalidStatus");
      if (p.members.length < NFR_LIMITS.minMembers) fail("NotEnoughMembers");
      p.status = "Planning";
      return signature();
    },

    async createTask(projectAddress, assignee, title) {
      await delay();
      const p = project(projectAddress);
      if (p.leader !== me()) fail("NotLeader");
      if (p.status !== "Planning") fail("InvalidStatus");
      checkString(title, NFR_LIMITS.titleMaxLen, "TitleTooLong");
      const idx = memberIdx(p, assignee);
      if (idx < 0) fail("NotMember");
      if (p.taskCount >= NFR_LIMITS.maxTasks) fail("TooManyTasks");
      const t = task(p.address, p.taskCount, assignee, title, "Todo");
      s().tasks.set(t.address, t);
      p.members[idx].taskCount += 1;
      p.taskCount += 1;
      return signature();
    },

    async startProject(projectAddress) {
      await delay();
      const p = project(projectAddress);
      if (p.leader !== me()) fail("NotLeader");
      if (p.status !== "Planning") fail("InvalidStatus");
      const first = p.members[0].taskCount;
      if (first === 0 || p.members.some((m) => m.taskCount !== first)) fail("UnequalTaskCounts");
      p.status = "Active";
      return signature();
    },

    async submitTask(taskAddress, submissionUri) {
      await delay();
      const t = taskOf(taskAddress);
      const p = project(t.project);
      if (t.assignee !== me()) fail("NotAssignee");
      if (p.status !== "Active") fail("InvalidStatus");
      if (nowSeconds() >= p.deadline) fail("DeadlinePassed");
      if (t.status !== "Todo") fail("InvalidTaskStatus");
      checkString(submissionUri, NFR_LIMITS.uriMaxLen, "UriTooLong");
      t.status = "InReview";
      t.submissionUri = submissionUri;
      t.submittedAt = nowSeconds();
      return signature();
    },

    async reviewTask(taskAddress, approve) {
      await delay();
      const reviewer = me();
      const t = taskOf(taskAddress);
      const p = project(t.project);
      if (p.status !== "Active") fail("InvalidStatus");
      if (nowSeconds() >= p.deadline) fail("DeadlinePassed");
      if (t.status !== "InReview") fail("InvalidTaskStatus");
      const allowed =
        reviewer !== t.assignee &&
        (t.assignee === p.leader ? memberIdx(p, reviewer) >= 0 : reviewer === p.leader);
      if (!allowed) fail("InvalidReviewer");

      t.reviewedAt = nowSeconds();
      if (!approve) {
        t.status = "Todo";
        t.rejectCount += 1;
        return signature();
      }
      const m = p.members[memberIdx(p, t.assignee)];
      const isLast = m.approvedCount + 1 >= m.taskCount;
      const refund = isLast ? m.deposited - m.refunded : m.deposited / BigInt(m.taskCount);
      m.refunded += refund;
      m.approvedCount += 1;
      if (m.approvedCount === m.taskCount) p.completedMembers += 1;
      t.status = "Approved";
      t.refunded = refund;
      return signature();
    },

    async settleProject(projectAddress) {
      await delay();
      me();
      const p = project(projectAddress);
      if (p.status !== "Active") fail("InvalidStatus");
      if (nowSeconds() < p.deadline) fail("DeadlineNotReached");
      p.settlementPool = p.members.reduce((sum, m) => sum + (m.deposited - m.refunded), 0n);
      p.status = "Settled";
      return signature();
    },

    async claimSettlement(projectAddress) {
      await delay();
      const w = me();
      const p = project(projectAddress);
      if (p.status !== "Settled") fail("InvalidStatus");
      const idx = memberIdx(p, w);
      if (idx < 0) fail("NotMember");
      const m = p.members[idx];
      if (m.settled) fail("AlreadyClaimed");

      if (p.completedMembers === 0) {
        if (m.deposited === m.refunded) fail("NothingToClaim");
      } else {
        if (m.approvedCount !== m.taskCount) fail("NothingToClaim");
        p.claimedCompleters += 1;
      }
      m.settled = true;
      return signature();
    },
  };
}
