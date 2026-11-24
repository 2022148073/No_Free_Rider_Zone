"use client";

// 지갑 연결 Provider. 앱 전체에서 `useNfrz()`로 wallet·api를 얻는다. 소유자: C
// 지갑은 Wallet Standard 자동 감지(Phantom, Solflare, Backpack 등)라 어댑터를 따로 등록하지 않는다.
// NEXT_PUBLIC_USE_MOCK은 데이터(api)만 목업으로 바꾸고 지갑 연결은 항상 실제로 한다.

import { ConnectionProvider, WalletProvider, useAnchorWallet, useConnection, useWallet } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import "@solana/wallet-adapter-react-ui/styles.css";
import dynamic from "next/dynamic";
import { createContext, useContext, useMemo, type ReactNode } from "react";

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

export function NfrzProvider({ children }: { children: ReactNode }) {
  return (
    <ConnectionProvider endpoint={RPC_URL}>
      <WalletProvider wallets={[]} autoConnect>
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

/** 지갑 연결 버튼. SSR 하이드레이션 불일치를 피하려고 클라이언트에서만 렌더링한다. */
export const WalletButton = dynamic(
  () => import("@solana/wallet-adapter-react-ui").then((m) => m.WalletMultiButton),
  { ssr: false },
);
