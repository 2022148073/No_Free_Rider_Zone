// Owner: C
// NEXT_PUBLIC_* values are inlined at build time. See .env.example.

export const CLUSTER = process.env.NEXT_PUBLIC_CLUSTER ?? "devnet";
export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL ?? "https://api.devnet.solana.com";
export const PROGRAM_ID = process.env.NEXT_PUBLIC_PROGRAM_ID ?? "2JH4JB1CAhBg664KYX74HMwJpjK8sUsaTU3Rvy52tthK";
/** true = sample data only (guest-style). Wallet connections are always real */
export const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === "true";

/** Opens a transaction or address in Solana Explorer */
export function explorerUrl(kind: "tx" | "address", value: string): string {
  return `https://explorer.solana.com/${kind}/${value}?cluster=${CLUSTER}`;
}

/** Whether S1 shows "Explore without a wallet". On by default; "false" hides it */
export const DEMO_WALLET_ENABLED = process.env.NEXT_PUBLIC_DEMO_WALLET !== "false";
