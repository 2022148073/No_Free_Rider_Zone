// Amount, address and time formatting. Owner: C
// Amounts are always lamports as bigint and become strings only for display. Never computed with Number.

const LAMPORTS_PER_SOL = 1_000_000_000n;

/** 1500000000n → "1.5" */
export function lamportsToSol(lamports: bigint): string {
  const negative = lamports < 0n;
  const abs = negative ? -lamports : lamports;
  const whole = abs / LAMPORTS_PER_SOL;
  const frac = (abs % LAMPORTS_PER_SOL).toString().padStart(9, "0").replace(/0+$/, "");
  return `${negative ? "-" : ""}${whole}${frac ? `.${frac}` : ""}`;
}

/** "1.5" → 1500000000n. null if malformed */
export function solToLamports(sol: string): bigint | null {
  const m = sol.trim().match(/^(\d+)(?:\.(\d{0,9}))?$/);
  if (!m) return null;
  return BigInt(m[1]) * LAMPORTS_PER_SOL + BigInt((m[2] ?? "").padEnd(9, "0"));
}

/** "AbCd…WxYz" */
export function shortAddress(address: string, chars = 4): string {
  return address.length <= chars * 2 + 1 ? address : `${address.slice(0, chars)}…${address.slice(-chars)}`;
}

/** For string length limits (the program counts bytes) */
export function utf8Length(s: string): number {
  return new TextEncoder().encode(s).length;
}

/** Unix seconds → localized date and time */
export function formatTime(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleString("ko-KR", { dateStyle: "medium", timeStyle: "short" });
}

export function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}
