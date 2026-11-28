// 소유자: C
// NEXT_PUBLIC_* 값은 빌드 시점에 인라인된다. .env.example 참고.

export const CLUSTER = process.env.NEXT_PUBLIC_CLUSTER ?? "devnet";
export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL ?? "https://api.devnet.solana.com";
export const PROGRAM_ID = process.env.NEXT_PUBLIC_PROGRAM_ID ?? "JCLEuVdKYJhWCgpbRYhN1NLpKaJvFdZRi5zxM5Ma7KGp";
/** true면 데이터(api)만 목업. 지갑 연결은 항상 실제 지갑 */
export const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === "true";

/** 트랜잭션·주소를 Solana Explorer에서 열기 */
export function explorerUrl(kind: "tx" | "address", value: string): string {
  return `https://explorer.solana.com/${kind}/${value}?cluster=${CLUSTER}`;
}

/** S1에 "지갑 없이 데모로 둘러보기"를 보여 줄지. 기본 켜짐, "false"면 숨김 (제출·시연용 빌드에서 선택) */
export const DEMO_WALLET_ENABLED = process.env.NEXT_PUBLIC_DEMO_WALLET !== "false";
