// 금액·주소·시간 표시 유틸. 소유자: C
// 금액은 항상 lamports bigint로 다루고, 표시할 때만 문자열로 바꾼다. Number로 계산하지 않는다.

const LAMPORTS_PER_SOL = 1_000_000_000n;

/** 1500000000n → "1.5" */
export function lamportsToSol(lamports: bigint): string {
  const negative = lamports < 0n;
  const abs = negative ? -lamports : lamports;
  const whole = abs / LAMPORTS_PER_SOL;
  const frac = (abs % LAMPORTS_PER_SOL).toString().padStart(9, "0").replace(/0+$/, "");
  return `${negative ? "-" : ""}${whole}${frac ? `.${frac}` : ""}`;
}

/** "1.5" → 1500000000n. 형식이 잘못되면 null */
export function solToLamports(sol: string): bigint | null {
  const m = sol.trim().match(/^(\d+)(?:\.(\d{0,9}))?$/);
  if (!m) return null;
  return BigInt(m[1]) * LAMPORTS_PER_SOL + BigInt((m[2] ?? "").padEnd(9, "0"));
}

/** "AbCd…WxYz" */
export function shortAddress(address: string, chars = 4): string {
  return address.length <= chars * 2 + 1 ? address : `${address.slice(0, chars)}…${address.slice(-chars)}`;
}

/** 문자열 상한 검사용 (프로그램은 바이트로 센다) */
export function utf8Length(s: string): number {
  return new TextEncoder().encode(s).length;
}

/** Unix 초 → "2026. 11. 29. 오후 6:00" */
export function formatTime(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleString("ko-KR", { dateStyle: "medium", timeStyle: "short" });
}

export function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}
