"use client";

// App-wide providers: Solana wallet connection (NfrzProvider). Wallet errors appear as a notification at the bottom. Owner: C

import type { ReactNode } from "react";

import { notify } from "@/lib/app";
import { NfrzProvider } from "@/lib/solana";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <NfrzProvider
      onError={(error) => {
        // e.g. the user rejected in the wallet. Auto-reconnect failures are ignored
        if (error.name === "WalletNotReadyError") return notify("Wallet not found. Install a Solana wallet such as Phantom.");
        if (error.name === "WalletConnectionError" || error.name === "WalletWindowClosedError") return notify("Wallet connection was cancelled.");
        if (error.name !== "WalletNotSelectedError") notify(`Wallet error: ${error.message || error.name}`);
      }}
    >
      {children}
    </NfrzProvider>
  );
}
