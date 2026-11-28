"use client";

// 지갑 연결 Provider. 소유자: C
// - 지갑은 Wallet Standard 자동 감지(Phantom, Solflare, Backpack 등)라 어댑터를 따로 등록하지 않는다.
// - 화면은 `useWalletConnection()`으로 연결 상태·주소를 얻고 연결 모달을 연다.
// - `useNfrz().api`(체인 API)는 프로그램 연동 단계에서 쓴다. 지금 화면 데이터는 @/lib/app 목업.

import type { WalletError } from "@solana/wallet-adapter-base";
import { ConnectionProvider, WalletProvider, useAnchorWallet, useConnection, useWallet } from "@solana/wallet-adapter-react";
import { WalletModalProvider, useWalletModal } from "@solana/wallet-adapter-react-ui";
import "@solana/wallet-adapter-react-ui/styles.css";
import dynamic from "next/dynamic";
import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";

import { RPC_URL, USE_MOCK } from "./config";
import { createMockApi } from "./mock";
import { createProgramApi } from "./program";
import type { NfrzApi } from "./types";

interface NfrzContextValue {
  /** 연결한 지갑 주소 (base58). 미연결이면 null */
  wallet: string | null;
  api: NfrzApi;
}

const NfrzContext = createContext<NfrzContextValue | null>(null);

export function NfrzProvider({ children, onError }: { children: ReactNode; onError?: (error: WalletError) => void }) {
  return (
    <ConnectionProvider endpoint={RPC_URL}>
      {/* autoConnect: 모달에서 지갑을 고르면 바로 연결하고, 새로고침 시 마지막 지갑에 자동 재연결 */}
      <WalletProvider wallets={[]} autoConnect onError={onError}>
        <WalletModalProvider>
          <ApiProvider>{children}</ApiProvider>
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}

function ApiProvider({ children }: { children: ReactNode }) {
  const { connection } = useConnection();
  const anchorWallet = useAnchorWallet();
  const { publicKey } = useWallet();
  const wallet = publicKey?.toBase58() ?? null;

  const value = useMemo<NfrzContextValue>(
    () => ({
      wallet,
      api: USE_MOCK ? createMockApi(wallet) : createProgramApi(connection, anchorWallet ?? null),
    }),
    [wallet, connection, anchorWallet],
  );

  return <NfrzContext.Provider value={value}>{children}</NfrzContext.Provider>;
}

export function useNfrz(): NfrzContextValue {
  const ctx = useContext(NfrzContext);
  if (!ctx) throw new Error("useNfrz는 NfrzProvider 안에서만 쓸 수 있습니다.");
  return ctx;
}

export interface WalletConnection {
  /** 연결된 지갑 주소 (base58). 미연결이면 null */
  address: string | null;
  connected: boolean;
  /** 연결·자동 재연결 진행 중 */
  connecting: boolean;
  /** 선택한 지갑 이름 (예: "Phantom") */
  walletName: string | null;
  /**
   * 지갑이 알려 준 계정 이름 (Wallet Standard `WalletAccount.label`). 선택 항목이라 지갑에 따라 null이다.
   * Phantom이 채워 주는지는 확인되지 않았다 — 표시 이름 입력의 기본값으로만 쓴다.
   */
  accountLabel: string | null;
  /** 지갑 선택 모달 열기. 지갑을 고르면 autoConnect로 연결된다 */
  openModal: () => void;
  disconnect: () => Promise<void>;
  /** 메시지 서명 (서버 로그인용). 지원하지 않는 지갑이면 undefined */
  signMessage: ((message: Uint8Array) => Promise<Uint8Array>) | undefined;
}

/** 화면에서 쓰는 지갑 연결 상태 */
export function useWalletConnection(): WalletConnection {
  const { publicKey, connected, connecting, wallet, disconnect, signMessage } = useWallet();
  const { setVisible } = useWalletModal();
  const openModal = useCallback(() => setVisible(true), [setVisible]);
  const safeDisconnect = useCallback(async () => {
    try {
      await disconnect();
    } catch {
      // 이미 끊긴 경우 등은 무시
    }
  }, [disconnect]);

  const address = publicKey?.toBase58() ?? null;
  return {
    address,
    connected,
    connecting,
    walletName: wallet?.adapter.name ?? null,
    accountLabel: standardAccountLabel(wallet?.adapter, address),
    openModal,
    disconnect: safeDisconnect,
    signMessage,
  };
}

/** Wallet Standard 지갑 어댑터면 연결된 계정의 label을 읽는다 (없으면 null) */
function standardAccountLabel(adapter: unknown, address: string | null): string | null {
  if (!address || !adapter || typeof adapter !== "object" || !("wallet" in adapter)) return null;
  const accounts = (adapter as { wallet?: { accounts?: readonly { address: string; label?: string }[] } }).wallet?.accounts ?? [];
  const label = accounts.find((a) => a.address === address)?.label?.trim();
  return label || null;
}

/** 지갑 연결 버튼. SSR 하이드레이션 불일치를 피하려고 클라이언트에서만 렌더링한다. */
export const WalletButton = dynamic(
  () => import("@solana/wallet-adapter-react-ui").then((m) => m.WalletMultiButton),
  { ssr: false },
);
