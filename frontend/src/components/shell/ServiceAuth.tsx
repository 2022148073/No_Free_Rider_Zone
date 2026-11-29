"use client";

// 서비스 모드 로그인: 연결된 지갑의 서버 세션을 확인하고, 없으면 지갑 서명을 받아 로그인한 뒤 서버 데이터를 불러온다. 소유자: C
// 지갑을 바꾸면(AppShell이 세션 지갑을 바꿈) 새 지갑으로 다시 확인한다.

import { useEffect, useRef } from "react";

import { Dialog } from "@/components/ui/Dialog";
import { btn, cn } from "@/components/ui/styles";
import { actions, isServiceSession, notify, setChainApi, shortWallet, type DemoState } from "@/lib/app";
import { checkSession, signIn, useAuthStatus, type AuthStatus } from "@/lib/backend/auth";
import { useNfrz, useWalletConnection } from "@/lib/solana";

/** 팀원이 다른 브라우저에서 한 입금·서명·제출·승인을 반영하는 재조회 주기 */
const POLL_MS = 15_000;

/** 서비스 세션이면 로그인 상태를 관리하고 현재 상태를 돌려준다 (데모 세션은 null) */
export function useServiceAuth(state: DemoState): AuthStatus | null {
  const status = useAuthStatus();
  const service = isServiceSession(state);
  const wallet = state.wallet;
  const synced = useRef<string | null>(null);
  const warned = useRef<string | null>(null);
  const { api: chainApi } = useNfrz();

  // 연결된 지갑으로 서명하는 체인 API를 저장소에 넘긴다 (조회·트랜잭션)
  useEffect(() => {
    setChainApi(service ? chainApi : null);
  }, [service, chainApi]);

  // 로그인된 동안 주기적으로 서버·온체인을 다시 읽는다 (탭이 보일 때만)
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

  // 로그인되면 한 번 서버 데이터를 불러온다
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

/** 지갑 소유 확인 (서명만, 트랜잭션·수수료 없음). 서명하기 전에는 닫을 수 없다 */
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
