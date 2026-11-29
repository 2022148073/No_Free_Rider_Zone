// Display formatting helpers. Owner: C
// Amounts are integers (micro-USDC in guest mode, lamports in service mode) and become strings only for display.

import { lamportsToSol, solToLamports } from "../solana/format";

export const USDC = 1_000_000;
const DAY = 86_400_000;

/** Amount unit. Guest mode = micro-USDC, service mode = lamports (the store switches it per session) */
let amountUnit: "USDC" | "SOL" = "USDC";
export function setAmountUnit(unit: "USDC" | "SOL") {
  amountUnit = unit;
}
export function getAmountUnit() {
  return amountUnit;
}

/**
 * Amount display. Guest: 10_000_000 micro-USDC → "10 USDC". Service mode: 1_500_000_000 lamports → "1.5 SOL" (up to 4 decimals, rounded down).
 * Display only. Math uses integers (lamports as bigint).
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

/** Minimum deposit (on-chain MIN_DEPOSIT_LAMPORTS) */
export const MIN_DEPOSIT_LAMPORTS = 10_000_000n;

/** "0.5" SOL → lamports bigint. null if malformed (e.g. more than 9 decimals) or below the minimum deposit */
export function parseSolDeposit(input: string): bigint | null {
  const v = solToLamports(input);
  return v !== null && v >= MIN_DEPOSIT_LAMPORTS ? v : null;
}

/** Unix seconds → ms (screen times are ms, on-chain times are seconds) */
export const secToMs = (s: number) => s * 1000;
/** ms → Unix seconds (rounded down) */
export const msToSec = (ms: number) => Math.floor(ms / 1000);

/** "10" / "10.5" → micro-USDC. null if malformed */
export function parseUsdc(input: string): number | null {
  const m = input.trim().match(/^(\d{1,7})(?:\.(\d{1,2}))?$/);
  if (!m) return null;
  return Number(m[1]) * USDC + Number((m[2] ?? "").padEnd(2, "0")) * 10_000;
}

/** "7xK2...9fQ" (design notation) */
export function shortWallet(wallet: string): string {
  return wallet.length > 10 ? `${wallet.slice(0, 4)}...${wallet.slice(-3)}` : wallet;
}

/** Time left → "7 days left" */
export function daysLeft(deadline: number, now: number): string {
  const diff = deadline - now;
  if (diff <= 0) return "Ended";
  if (diff < DAY) return "Ends today";
  // useNow() refreshes every 30 s, so ceil would show a just-created 7-day project as "8 days"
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

/** ms → local "YYYY-MM-DD" */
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
