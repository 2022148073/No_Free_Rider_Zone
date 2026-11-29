"use client";

// Service-mode sign-in: checks the connected wallet's server session; if missing, signs in with a wallet signature, then loads server data. Owner: C
// Switching wallets (AppShell switches the session wallet) checks again with the new wallet.

import { useEffect, useRef } from "react";

import { Dialog } from "@/components/ui/Dialog";
import { btn, cn } from "@/components/ui/styles";
import { actions, isServiceSession, notify, setChainApi, shortWallet, type DemoState } from "@/lib/app";
import { checkSession, signIn, useAuthStatus, type AuthStatus } from "@/lib/backend/auth";
import { useNfrz, useWalletConnection } from "@/lib/solana";

/** Polling interval for picking up deposits, signatures, submissions and approvals made in other browsers */
const POLL_MS = 8_000;

/** For service sessions, manages sign-in and returns the current status (null for guest sessions) */
export function useServiceAuth(state: DemoState): AuthStatus | null {
  const status = useAuthStatus();
  const service = isServiceSession(state);
  const wallet = state.wallet;
  const synced = useRef<string | null>(null);
  const warned = useRef<string | null>(null);
  const { api: chainApi } = useNfrz();

  // Hand the store the chain API that signs with the connected wallet (reads and transactions)
  useEffect(() => {
    setChainApi(service ? chainApi : null);
  }, [service, chainApi]);

  // While signed in, periodically re-read the server and the chain (only while the tab is visible)
  useEffect(() => {
    if (!service || status.kind !== "signed-in" || status.wallet !== wallet) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") actions.poll().catch(() => {});
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [service, status, wallet]);

  useEffect(() => {
    if (service && wallet) void checkSession(wallet);
  }, [service, wallet]);

  // Load server data once after sign-in
  useEffect(() => {
    if (!service || status.kind !== "signed-in" || status.wallet !== wallet || synced.current === wallet) return;
    synced.current = wallet;
    actions.syncFromServer(status.profile?.displayName).catch((e: Error) => notify(`Could not load your projects: ${e.message}`));
  }, [service, status, wallet]);

  useEffect(() => {
    if (status.kind === "unavailable" && warned.current !== status.wallet) {
      warned.current = status.wallet;
      notify(`Server unavailable — changes stay in this browser. (${status.error})`);
    }
  }, [status]);

  if (!service) return null;
  return status.kind !== "idle" && "wallet" in status && status.wallet === wallet ? status : { kind: "checking", wallet: wallet! };
}

/** Proves wallet ownership (signature only, no transaction or fee). Cannot be closed before signing */
export function SignInDialog({ status, onDisconnect }: { status: Extract<AuthStatus, { kind: "needs-signature" | "signing" }>; onDisconnect: () => void }) {
  const wallet = useWalletConnection();
  const signing = status.kind === "signing";
  return (
    <Dialog open onClose={() => {}} labelledBy="sign-in-title" className="w-[min(460px,calc(100%-32px))]">
      <h2 id="sign-in-title" className="mb-2 text-[21px] font-bold tracking-tight">
        Verify your wallet
      </h2>
      <p className="mb-4 text-[13px] leading-relaxed text-ink-muted">
        Sign a one-time message to prove you own <span className="font-mono text-ink-soft">{shortWallet(status.wallet)}</span>. This is not a transaction and costs no fees.
      </p>
      {status.kind === "needs-signature" && status.error && (
        <p role="alert" className="mb-3 text-xs text-danger-ink">
          {status.error}
        </p>
      )}
      <div className="mt-5 flex justify-end gap-2.5">
        <button type="button" className={btn.secondary} onClick={onDisconnect}>
          Disconnect
        </button>
        <button type="button" disabled={signing} className={cn(btn.primary, "min-w-36")} onClick={() => void signIn(status.wallet, wallet.signMessage)}>
          {signing ? "Check your wallet…" : "Sign message"}
        </button>
      </div>
    </Dialog>
  );
}
