// 표시용 포맷 유틸. 소유자: C
// 금액은 micro-USDC 정수로 다루고 표시할 때만 문자열로 바꾼다.

import { lamportsToSol, solToLamports } from "../solana/format";

export const USDC = 1_000_000;
const DAY = 86_400_000;

/** 금액 단위. 데모·목업 = micro-USDC, 서비스 모드 = lamports (store가 세션에 맞춰 바꾼다) */
let amountUnit: "USDC" | "SOL" = "USDC";
export function setAmountUnit(unit: "USDC" | "SOL") {
  amountUnit = unit;
}
export function getAmountUnit() {
  return amountUnit;
}

/**
 * 금액 표시. 데모: 10_000_000 micro-USDC → "10 USDC". 서비스 모드: 1_500_000_000 lamports → "1.5 SOL" (소수 4자리까지 내림 표시).
 * 표시 전용이다. 계산은 정수(lamports는 bigint)로 한다.
 */
export function usdc(units: number, withUnit = true): string {
  if (amountUnit === "SOL") {
    const [whole, frac = ""] = lamportsToSol(BigInt(Math.trunc(units))).split(".");
    const text = `${BigInt(whole).toLocaleString("en-US")}${frac.slice(0, 4).replace(/0+$/, "") ? `.${frac.slice(0, 4).replace(/0+$/, "")}` : ""}`;
    return withUnit ? `${text} SOL` : text;
  }
  const text = (units / USDC).toLocaleString("en-US", { maximumFractionDigits: 2 });
  return withUnit ? `${text} USDC` : text;
}

/** 최소 보증금 (온체인 MIN_DEPOSIT_LAMPORTS) */
export const MIN_DEPOSIT_LAMPORTS = 10_000_000n;

/** "0.5" SOL → lamports bigint. 형식이 잘못됐거나(소수 9자리 초과 등) 최소 보증금 미만이면 null */
export function parseSolDeposit(input: string): bigint | null {
  const v = solToLamports(input);
  return v !== null && v >= MIN_DEPOSIT_LAMPORTS ? v : null;
}

/** Unix 초 → ms (화면 시각은 ms, 온체인 시각은 초) */
export const secToMs = (s: number) => s * 1000;
/** ms → Unix 초 (내림) */
export const msToSec = (ms: number) => Math.floor(ms / 1000);

/** "10" / "10.5" → micro-USDC. 형식이 잘못되면 null */
export function parseUsdc(input: string): number | null {
  const m = input.trim().match(/^(\d{1,7})(?:\.(\d{1,2}))?$/);
  if (!m) return null;
  return Number(m[1]) * USDC + Number((m[2] ?? "").padEnd(2, "0")) * 10_000;
}

/** "7xK2...9fQ" (디자인 표기) */
export function shortWallet(wallet: string): string {
  return wallet.length > 10 ? `${wallet.slice(0, 4)}...${wallet.slice(-3)}` : wallet;
}

/** 남은 기간 → "7 days left" */
export function daysLeft(deadline: number, now: number): string {
  const diff = deadline - now;
  if (diff <= 0) return "Ended";
  if (diff < DAY) return "Ends today";
  // useNow()는 30초마다 갱신되므로 ceil을 쓰면 방금 만든 7일 프로젝트가 "8 days"로 보인다
  const days = Math.max(1, Math.round(diff / DAY));
  return `${days} day${days === 1 ? "" : "s"} left`;
}

/** → "47h 32m remaining" */
export function countdown(deadline: number, now: number): string {
  const diff = deadline - now;
  if (diff <= 0) return "Deadline passed";
  const h = Math.floor(diff / 3_600_000);
  const m = Math.floor((diff % 3_600_000) / 60_000);
  return `${h}h ${m}m remaining`;
}

/** ms → 로컬 기준 "YYYY-MM-DD" */
export function toDateInput(ms: number): string {
  const d = new Date(ms);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
}

/** "YYYY-MM-DD" → "In 7 days" / "Today" / "2 days overdue" */
export function dueLabel(due: string, now: number): string {
  const target = new Date(`${due}T00:00:00`).getTime();
  const today = new Date(`${toDateInput(now)}T00:00:00`).getTime();
  const n = Math.round((target - today) / DAY);
  if (Number.isNaN(n)) return "No due date";
  if (n === 0) return "Today";
  if (n === 1) return "In 1 day";
  if (n > 1) return `In ${n} days`;
  return `${-n} day${n === -1 ? "" : "s"} overdue`;
}

/** → "Nov 28, 14:20" */
export function formatDateTime(ms: number): string {
  return new Date(ms).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
}

export function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "project";
}
