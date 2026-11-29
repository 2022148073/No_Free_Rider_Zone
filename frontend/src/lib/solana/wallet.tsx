"use client";

// Wallet connection provider. Owner: C
// - Wallets are auto-detected via Wallet Standard (Phantom, Solflare, Backpack, ...), so no adapters are registered.
// - Screens use `useWalletConnection()` for connection state and address and to open the connect modal.
// - `useNfrz().api` is the chain API, registered with the store by ServiceAuth in service mode.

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
  /** Connected wallet address (base58). null if not connected */
  wallet: string | null;
  api: NfrzApi;
}

const NfrzContext = createContext<NfrzContextValue | null>(null);

export function NfrzProvider({ children, onError }: { children: ReactNode; onError?: (error: WalletError) => void }) {
  return (
    <ConnectionProvider endpoint={RPC_URL}>
      {/* autoConnect: connect as soon as a wallet is picked in the modal, and reconnect to the last wallet on reload */}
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
  if (!ctx) throw new Error("useNfrz must be used inside NfrzProvider.");
  return ctx;
}

export interface WalletConnection {
  /** Connected wallet address (base58). null if not connected */
  address: string | null;
  connected: boolean;
  /** Connecting or auto-reconnecting */
  connecting: boolean;
  /** Selected wallet name (e.g. "Phantom") */
  walletName: string | null;
  /**
   * Account name reported by the wallet (Wallet Standard `WalletAccount.label`). Optional, so null for some wallets.
   * Not verified whether Phantom fills it in — only used as the default display name.
   */
  accountLabel: string | null;
  /** Opens the wallet picker. Picking a wallet connects via autoConnect */
  openModal: () => void;
  disconnect: () => Promise<void>;
  /** Signs a message (for server sign-in). undefined if the wallet does not support it */
  signMessage: ((message: Uint8Array) => Promise<Uint8Array>) | undefined;
}

/** Wallet connection state used by screens */
export function useWalletConnection(): WalletConnection {
  const { publicKey, connected, connecting, wallet, disconnect, signMessage } = useWallet();
  const { setVisible } = useWalletModal();
  const openModal = useCallback(() => setVisible(true), [setVisible]);
  const safeDisconnect = useCallback(async () => {
    try {
      await disconnect();
    } catch {
      // ignore cases such as an already disconnected wallet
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

/** For Wallet Standard adapters, reads the connected account's label (null if none) */
function standardAccountLabel(adapter: unknown, address: string | null): string | null {
  if (!address || !adapter || typeof adapter !== "object" || !("wallet" in adapter)) return null;
  const accounts = (adapter as { wallet?: { accounts?: readonly { address: string; label?: string }[] } }).wallet?.accounts ?? [];
  const label = accounts.find((a) => a.address === address)?.label?.trim();
  return label || null;
}

/** Wallet connect button. Client-only rendering to avoid SSR hydration mismatches. */
export const WalletButton = dynamic(
  () => import("@solana/wallet-adapter-react-ui").then((m) => m.WalletMultiButton),
  { ssr: false },
);
