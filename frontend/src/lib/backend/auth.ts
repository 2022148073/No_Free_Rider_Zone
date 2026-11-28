"use client";

// 지갑 서명 로그인 상태 (서비스 모드). 소유자: C
// 서버 세션(httpOnly 쿠키)이 지금 연결된 지갑의 것인지 확인하고, 아니면 지갑 서명을 받아 새로 로그인한다.

import { useSyncExternalStore } from "react";

import { api, ApiError } from "./client";
import type { ProfileDto } from "./types";

export type AuthStatus =
  | { kind: "idle" }
  | { kind: "checking"; wallet: string }
  /** 이 지갑의 서명이 필요하다 */
  | { kind: "needs-signature"; wallet: string; error?: string }
  | { kind: "signing"; wallet: string }
  | { kind: "signed-in"; wallet: string; profile: ProfileDto | null }
  /** 서버(SESSION_SECRET·DB)가 설정되지 않음 → 이 브라우저에서만 동작 */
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

/** 서버 세션이 이 지갑 것인지 확인. 다른 지갑이거나 없으면 서명이 필요하다 */
export async function checkSession(wallet: string): Promise<AuthStatus> {
  if ((status.kind === "signed-in" || status.kind === "checking" || status.kind === "signing") && status.wallet === wallet) return status;
  set({ kind: "checking", wallet });
  try {
    const s = await api.session();
    if (s.wallet === wallet) {
      set({ kind: "signed-in", wallet, profile: s.profile });
      return status;
    }
    await api.logout().catch(() => {}); // 다른 지갑의 세션은 버린다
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

/** 서버가 만든 문장(nonce 포함)에 지갑으로 서명해 로그인한다 */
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
