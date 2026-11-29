"use client";

// Wallet sign-in state (service mode). Owner: C
// Checks that the server session (httpOnly cookie) belongs to the connected wallet; otherwise signs in again with a wallet signature.

import { useSyncExternalStore } from "react";

import { api, ApiError } from "./client";
import type { ProfileDto } from "./types";

export type AuthStatus =
  | { kind: "idle" }
  | { kind: "checking"; wallet: string }
  /** This wallet needs to sign */
  | { kind: "needs-signature"; wallet: string; error?: string }
  | { kind: "signing"; wallet: string }
  | { kind: "signed-in"; wallet: string; profile: ProfileDto | null }
  /** Server (SESSION_SECRET or DB) not configured → works in this browser only */
  | { kind: "unavailable"; wallet: string; error: string };

let status: AuthStatus = { kind: "idle" };
const listeners = new Set<() => void>();

function set(next: AuthStatus) {
  status = next;
  listeners.forEach((l) => l());
}

export function useAuthStatus(): AuthStatus {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => status,
    () => status,
  );
}

export function getAuthStatus(): AuthStatus {
  return status;
}

const unavailable = (e: unknown) => e instanceof ApiError && (e.status === 503 || e.code === "NETWORK");

/** Checks whether the server session belongs to this wallet. A different or missing session needs a signature */
export async function checkSession(wallet: string): Promise<AuthStatus> {
  if ((status.kind === "signed-in" || status.kind === "checking" || status.kind === "signing") && status.wallet === wallet) return status;
  set({ kind: "checking", wallet });
  try {
    const s = await api.session();
    if (s.wallet === wallet) {
      set({ kind: "signed-in", wallet, profile: s.profile });
      return status;
    }
    await api.logout().catch(() => {}); // drop another wallet's session
  } catch (e) {
    if (unavailable(e)) {
      set({ kind: "unavailable", wallet, error: (e as Error).message });
      return status;
    }
  }
  set({ kind: "needs-signature", wallet });
  return status;
}

function toBase64(bytes: Uint8Array): string {
  let s = "";
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s);
}

/** Signs the server-built message (with nonce) with the wallet to sign in */
export async function signIn(wallet: string, signMessage: ((m: Uint8Array) => Promise<Uint8Array>) | undefined): Promise<AuthStatus> {
  if (!signMessage) {
    set({ kind: "needs-signature", wallet, error: "This wallet cannot sign messages. Try another wallet." });
    return status;
  }
  set({ kind: "signing", wallet });
  try {
    const { nonce, message } = await api.nonce(wallet);
    const signature = await signMessage(new TextEncoder().encode(message));
    const s = await api.verify(nonce, toBase64(signature));
    if (s.wallet !== wallet) throw new Error("Signed in with a different wallet.");
    set({ kind: "signed-in", wallet, profile: s.profile });
  } catch (e) {
    if (unavailable(e)) set({ kind: "unavailable", wallet, error: (e as Error).message });
    else set({ kind: "needs-signature", wallet, error: (e as Error)?.message || "Signing was cancelled." });
  }
  return status;
}

export function setSignedInProfile(profile: ProfileDto) {
  if (status.kind === "signed-in" && status.wallet === profile.wallet) set({ ...status, profile });
}

export async function signOut() {
  set({ kind: "idle" });
  await api.logout().catch(() => {});
}
