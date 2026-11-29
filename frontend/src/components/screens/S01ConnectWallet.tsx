"use client";

// S1 / Connect wallet. Connect a real Solana wallet (Wallet Standard), then go to S2. Owner: C
// - "Connect wallet": wallet picker → approve in the wallet → session starts with the connected address
// - "Explore without a wallet": guest session with sample data (hidden when NEXT_PUBLIC_DEMO_WALLET=false)
// With NEXT_PUBLIC_USE_MOCK=false, a real wallet uses the server and the on-chain program (frontend/CLAUDE.md).

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Toaster } from "@/components/ui/Badges";
import { Icon } from "@/components/ui/Icon";
import { actions, routes, shortWallet, useDemo } from "@/lib/app";
import { DEMO_WALLET_ENABLED, useWalletConnection } from "@/lib/solana";

/** Where to go after connecting. Returns to the invite link if the user came from one (?next=/invite/...) */
function afterConnect(): string {
  const next = new URLSearchParams(window.location.search).get("next");
  return next && /^\/invite\/[\w-]+$/.test(next) ? next : routes.projects;
}

export function S01ConnectWallet() {
  const router = useRouter();
  const state = useDemo();
  const wallet = useWalletConnection();
  /** Whether "Connect wallet" was pressed on this screen. Only then navigate automatically after connecting */
  const [pending, setPending] = useState(false);

  // When a wallet is picked and approved in the modal, start the session with the connected address
  useEffect(() => {
    if (!pending || !wallet.connected || !wallet.address) return;
    actions.connect(wallet.address);
    router.push(afterConnect());
  }, [pending, wallet.connected, wallet.address, router]);

  const connect = () => {
    if (wallet.connected && wallet.address) {
      actions.connect(wallet.address);
      router.push(afterConnect());
      return;
    }
    setPending(true);
    wallet.openModal();
  };

  const startDemo = () => {
    actions.connect();
    router.push(routes.projects);
  };

  const label = wallet.connecting
    ? "Connecting…"
    : wallet.connected && wallet.address
      ? `Continue as ${shortWallet(wallet.address)}`
      : "Connect wallet";

  return (
    <div className="space-bg relative grid min-h-dvh place-items-center overflow-hidden p-6">
      <section aria-labelledby="brand-title" className="relative w-[min(100%,480px)] rounded-[14px] border border-line-strong bg-card/95 px-[42px] pb-11 pt-[52px] text-center shadow-2xl max-[460px]:px-6 max-[460px]:pb-7 max-[460px]:pt-9">
        <Image src="/logo.png" alt="" width={88} height={88} priority className="mx-auto mb-5 size-[88px] rounded-[20px] shadow-lg max-[460px]:size-[72px] max-[460px]:rounded-2xl" />
        <h1 id="brand-title" className="text-[29px] font-bold leading-tight tracking-tight max-[460px]:text-[25px]">
          No Free Rider Zone
        </h1>
        <p className="mb-9 mt-4 text-[17px] leading-normal text-ink-muted max-[460px]:mb-7 max-[460px]:text-base">Fair work. Fair rewards.</p>
        <button
          type="button"
          onClick={connect}
          disabled={!state || wallet.connecting}
          className="flex h-[50px] w-full items-center justify-center gap-2.5 rounded-[7px] bg-brand text-sm font-semibold text-white transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-light disabled:opacity-45"
        >
          <Icon name="wallet" className="size-[19px]" />
          {label}
        </button>
        <p className="mt-4 text-xs text-ink-dim">Solana devnet · Phantom, Solflare, Backpack and other Solana wallets</p>
        {DEMO_WALLET_ENABLED && (
          <button
            type="button"
            onClick={startDemo}
            disabled={!state}
            className="mt-5 text-xs font-medium text-brand-ink underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-light disabled:opacity-45"
          >
            Explore without a wallet
          </button>
        )}
      </section>
      <Toaster />
    </div>
  );
}
