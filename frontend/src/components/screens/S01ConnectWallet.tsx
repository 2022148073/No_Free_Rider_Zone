"use client";

// S1 / Connect wallet. 목업: 실제 지갑 대신 데모 지갑으로 "연결"한 뒤 S2로 이동한다. 소유자: C

import { useRouter } from "next/navigation";

import { Icon } from "@/components/ui/Icon";
import { actions, routes, useDemo } from "@/lib/app";

export function S01ConnectWallet() {
  const router = useRouter();
  const state = useDemo();

  const connect = () => {
    actions.connect();
    router.push(routes.projects);
  };

  return (
    <div className="space-bg relative grid min-h-dvh place-items-center overflow-hidden p-6">
      <section aria-labelledby="brand-title" className="relative w-[min(100%,480px)] rounded-[14px] border border-line-strong bg-card/95 px-[42px] pb-11 pt-[52px] text-center shadow-2xl max-[460px]:px-6 max-[460px]:pb-7 max-[460px]:pt-9">
        <h1 id="brand-title" className="text-[29px] font-bold leading-tight tracking-tight max-[460px]:text-[25px]">
          No Free Rider Zone
        </h1>
        <p className="mb-9 mt-4 text-[17px] leading-normal text-ink-muted max-[460px]:mb-7 max-[460px]:text-base">Fair work. Fair rewards.</p>
        <button
          type="button"
          onClick={connect}
          disabled={!state}
          className="flex h-[50px] w-full items-center justify-center gap-2.5 rounded-[7px] bg-brand text-sm font-semibold text-white transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-light disabled:opacity-45"
        >
          <Icon name="wallet" className="size-[19px]" />
          {state?.wallet ? "Continue with demo wallet" : "Connect wallet"}
        </button>
        <p className="mt-4 text-xs text-ink-dim">Demo mode · a mock wallet is used. No real wallet or transaction.</p>
      </section>
    </div>
  );
}
