"use client";

// 앱 전체 Provider: Solana 지갑 연결(NfrzProvider). 지갑 오류는 화면 하단 알림으로 보여 준다. 소유자: C

import type { ReactNode } from "react";

import { notify } from "@/lib/app";
import { NfrzProvider } from "@/lib/solana";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <NfrzProvider
      onError={(error) => {
        // 사용자가 지갑에서 거절한 경우 등. 자동 재연결 실패는 조용히 넘긴다
        if (error.name === "WalletNotReadyError") return notify("Wallet not found. Install a Solana wallet such as Phantom.");
        if (error.name === "WalletConnectionError" || error.name === "WalletWindowClosedError") return notify("Wallet connection was cancelled.");
        if (error.name !== "WalletNotSelectedError") notify(`Wallet error: ${error.message || error.name}`);
      }}
    >
      {children}
    </NfrzProvider>
  );
}
