"use client";

// Shared frame for S2–S16: left sidebar + top bar. Without a session (real or guest wallet), redirects to S1. Owner: C

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";

import { DisplayNameDialog } from "@/components/shell/DisplayNameDialog";
import { SignInDialog, useServiceAuth } from "@/components/shell/ServiceAuth";
import { Toaster } from "@/components/ui/Badges";
import { Dialog, DialogTitle } from "@/components/ui/Dialog";
import { Icon, type IconName } from "@/components/ui/Icon";
import { btn, cn, sectionLabel } from "@/components/ui/styles";
import { actions, DEMO_WALLET, isServiceSession, ME, needsDisplayName, needsMyReview, notify, routes, sessionName, shortWallet, useDemo, type DemoState, type ProjectFilter } from "@/lib/app";
import { signOut } from "@/lib/backend/auth";
import { useWalletConnection } from "@/lib/solana";

export function AppShell({ children }: { children: ReactNode }) {
  const state = useDemo();
  const router = useRouter();
  const wallet = useWalletConnection();
  const wasConnected = useRef(false);

  useEffect(() => {
    if (!state || state.wallet) return;
    // Came from an invite link → return there after connecting the wallet
    const path = window.location.pathname;
    router.replace(path.startsWith("/invite/") ? `${routes.connect}?next=${encodeURIComponent(path)}` : routes.connect);
  }, [state, router]);

  // Real-wallet session sync (guest sessions are left alone)
  // - Switching accounts in the wallet app switches the session address
  // - Disconnecting from the wallet side (connected → disconnected) ends the session and returns to S1
  const session = state?.wallet ?? null;
  useEffect(() => {
    if (session && session !== DEMO_WALLET) {
      if (wallet.connected && wallet.address && wallet.address !== session) actions.connect(wallet.address);
      if (wasConnected.current && !wallet.connected && !wallet.connecting) actions.disconnect();
    }
    wasConnected.current = wallet.connected;
  }, [session, wallet.connected, wallet.connecting, wallet.address]);

  if (!state || !state.wallet) return <p className="p-12 text-center text-ink-muted">Loading…</p>;
  return (
    <ShellBody state={state} wallet={wallet}>
      {children}
    </ShellBody>
  );
}

function ShellBody({ state, wallet, children }: { state: DemoState; wallet: ReturnType<typeof useWalletConnection>; children: ReactNode }) {
  const auth = useServiceAuth(state);
  const disconnect = () => {
    actions.disconnect();
    void wallet.disconnect();
    if (auth) void signOut();
  };
  // Service mode: ask for a name only after server sign-in (not asked if the server already has one)
  const askName = needsDisplayName(state) && (!auth || auth.kind === "signed-in" || auth.kind === "unavailable");

  return (
    <div className="grid min-h-dvh grid-cols-[240px_minmax(0,1fr)] max-[680px]:block print:block">
      <Sidebar state={state} />
      <div className="flex min-w-0 flex-col">
        <Suspense fallback={<TopbarFrame title="No Free Rider Zone" state={state} />}>
          <Topbar state={state} />
        </Suspense>
        <main className="min-w-0 flex-1 p-7 max-[1000px]:p-5 max-[680px]:p-4">{children}</main>
      </div>
      <Toaster />
      {/* A real wallet connecting for the first time picks a display name first */}
      {auth && (auth.kind === "needs-signature" || auth.kind === "signing") && <SignInDialog status={auth} onDisconnect={disconnect} />}
      {askName && <DisplayNameDialog key={state.wallet} address={state.wallet!} suggested={wallet.accountLabel} onDisconnect={disconnect} />}
    </div>
  );
}

/** Notification badge = invitations received + tasks waiting for my review */
function notificationCount(state: DemoState): number {
  const reviews = state.projects.flatMap((p) => p.tasks).filter((t) => needsMyReview(t, ME.wallet)).length;
  return state.invitations.length + reviews;
}

function Sidebar({ state }: { state: DemoState }) {
  const router = useRouter();
  const wallet = useWalletConnection();
  const [howOpen, setHowOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const count = notificationCount(state);

  const goFilter = (filter: ProjectFilter) => {
    actions.setFilter(filter);
    router.push(routes.projects);
  };

  return (
    <aside className="sticky top-0 flex h-dvh flex-col overflow-y-auto border-r print:hidden border-line bg-sidebar px-3 pt-[26px] max-[680px]:static max-[680px]:h-auto max-[680px]:overflow-visible max-[680px]:flex-row max-[680px]:items-center max-[680px]:gap-3 max-[680px]:py-3">
      {/* Logo on the first line, app name below (side by side on narrow screens) */}
      <Link href={routes.projects} className="mx-3 mb-[30px] block max-[680px]:m-0 max-[680px]:flex max-[680px]:items-center max-[680px]:gap-2">
        <Image src="/logo.png" alt="" width={48} height={48} priority className="mb-3.5 size-12 rounded-[11px] max-[680px]:mb-0 max-[680px]:size-7 max-[680px]:rounded-md" />
        <span className="block text-2xl font-bold leading-tight tracking-tight max-[680px]:text-base">
          No Free
          <br className="max-[680px]:hidden" /> Rider Zone
          <span className="mt-2 block h-[3px] w-[34px] bg-brand max-[680px]:hidden" />
        </span>
      </Link>

      <div className="contents max-[680px]:hidden">
        <p className={cn(sectionLabel, "mx-3 mb-3")}>Workspace</p>
        <Suspense fallback={null}>
          <NavLinks count={count} />
        </Suspense>

        <div className="mx-3 my-6 h-px bg-line" />
        <p className={cn(sectionLabel, "mx-3 mb-3")}>Project space</p>
        {(
          [
            ["In progress", "bg-brand-light"],
            ["Recruiting", "bg-info"],
            ["Done", "bg-warning"],
          ] as const
        ).map(([f, dot]) => (
          <button
            key={f}
            type="button"
            onClick={() => goFilter(f)}
            className={cn(
              "flex min-h-[42px] w-full items-center gap-3 rounded-lg px-3.5 text-left text-[13px] text-ink-muted hover:bg-subcard",
              state.filter === f && "text-ink",
            )}
          >
            <span className={cn("size-2 rounded-full", dot)} />
            {f}
          </button>
        ))}

        <div className="mx-3 my-6 h-px bg-line" />
        <button type="button" onClick={() => setHowOpen(true)} className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3.5 text-sm text-ink-muted hover:bg-subcard">
          <Icon name="book" />
          How it works
        </button>

        <div className="mx-2 mb-14 mt-auto rounded-[10px] bg-subcard p-3.5 text-xs leading-relaxed text-ink-muted">
          <strong className="mb-1.5 block font-semibold text-ink">Good teams start here.</strong>
          Agree on the work.
          <br />
          Move forward together.
        </div>

        <div className="relative -mx-3 border-t border-line">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            className="flex w-full items-center gap-3 px-6 pb-7 pt-5 text-left text-[13px]"
          >
            <span className="text-ink-muted">
              <Icon name="wallet" />
            </span>
            <span>
              <span className="font-semibold" data-testid="session-name">
                {sessionName(state)}
              </span>
              <small className="mt-0.5 block text-[11px] text-ink-muted">
                {state.wallet === DEMO_WALLET ? "Guest" : `Connected · ${wallet.walletName ?? "wallet"}`} · {shortWallet(state.wallet ?? "")}
              </small>
            </span>
            <span className="ml-auto text-ink-muted">
              <Icon name="chevron" className="size-4" />
            </span>
          </button>
          {menuOpen && (
            <div className="absolute bottom-full left-3 right-3 mb-1 rounded-lg border border-line bg-input p-1.5 shadow-xl">
              {!isServiceSession(state) && (
                <button
                  type="button"
                  className="block w-full rounded-md p-2 text-left text-xs hover:bg-brand-soft"
                  onClick={() => {
                    setMenuOpen(false);
                    actions.reset();
                    notify("Sample data reset.");
                    router.push(routes.projects);
                  }}
                >
                  Reset sample data
                </button>
              )}
              <button
                type="button"
                className="block w-full rounded-md p-2 text-left text-xs hover:bg-brand-soft"
                onClick={() => {
                  setMenuOpen(false);
                  actions.disconnect();
                  void wallet.disconnect();
                  if (isServiceSession(state)) void signOut();
                }}
              >
                Disconnect
              </button>
            </div>
          )}
        </div>
      </div>

      <HowItWorks open={howOpen} onClose={() => setHowOpen(false)} />
    </aside>
  );
}

function NavLinks({ count }: { count: number }) {
  const pathname = usePathname();
  const items: { href: string; label: string; icon: IconName; active: boolean; badge?: number }[] = [
    { href: routes.projects, label: "My Projects", icon: "grid", active: pathname.startsWith("/projects") },
    { href: routes.notifications, label: "Notifications", icon: "bell", active: pathname.startsWith(routes.notifications), badge: count },
  ];
  return items.map((it) => (
    <Link
      key={it.label}
      href={it.href}
      aria-current={it.active ? "page" : undefined}
      className={cn(
        "my-1.5 flex min-h-11 items-center gap-3 rounded-lg px-3.5 text-sm text-ink-muted hover:bg-subcard",
        it.active && "bg-brand-soft font-semibold text-brand-ink hover:bg-brand-soft",
      )}
    >
      <span className={it.active ? "text-brand-light" : undefined}>
        <Icon name={it.icon} />
      </span>
      {it.label}
      {!!it.badge && <span className="ml-auto grid h-[22px] min-w-[22px] place-items-center rounded-md bg-brand-soft text-xs text-brand-ink">{it.badge}</span>}
    </Link>
  ));
}

function Topbar({ state }: { state: DemoState }) {
  const pathname = usePathname();
  const title = pathname.startsWith(routes.notifications) ? "Notifications" : "My Projects";
  return <TopbarFrame title={title} state={state} />;
}

function TopbarFrame({ title, state }: { title: string; state: DemoState }) {
  const count = notificationCount(state);
  return (
    <header className="flex h-[72px] shrink-0 print:hidden items-center gap-4 border-b border-line bg-sidebar px-6 max-[680px]:h-[60px] max-[680px]:px-3">
      <h1 className="mr-auto whitespace-nowrap text-xl font-semibold max-[680px]:text-base">{title}</h1>
      <span className="flex items-center gap-2 rounded-md bg-success-soft px-2.5 py-1.5 text-[11px] text-success-ink">
        <span className="size-1.5 rounded-full bg-success" />
        {isServiceSession(state) ? "Devnet · on-chain" : "Sample data"}
      </span>
      <Link href={routes.notifications} aria-label={`${count} notifications`} className="relative grid h-[34px] w-7 place-items-center text-ink-muted max-[680px]:hidden">
        <Icon name="bell" />
        {count > 0 && <span className="absolute -right-1.5 -top-1 grid size-4 place-items-center rounded-full bg-brand text-[10px] text-white">{count}</span>}
      </Link>
      <div title={state.wallet ?? undefined} className="flex h-[38px] min-w-[166px] items-center justify-center gap-2 rounded-lg bg-input px-3 text-[13px] font-medium max-[1000px]:min-w-[110px] max-[680px]:hidden">
        <span className="max-w-[120px] truncate">{sessionName(state)}</span>
        <span className="text-xs font-normal text-ink-muted max-[1000px]:hidden">{shortWallet(state.wallet ?? "")}</span>
      </div>
    </header>
  );
}

function HowItWorks({ open, onClose }: { open: boolean; onClose: () => void }) {
  const steps = [
    ["Deposit", "Everyone deposits the same amount into the project pool."],
    ["Agree", "Split the work into tasks with points (100 total) and sign the agreement."],
    ["Submit & review", "Submit evidence. Teammates approve against the agreed criteria (2/3 threshold)."],
    ["Clean up", "After the deadline, unfinished tasks can be taken over by anyone."],
    ["Settle", "You get back the value of the work you completed."],
  ];
  return (
    <Dialog open={open} onClose={onClose} labelledBy="how-title">
      <DialogTitle id="how-title" onClose={onClose}>
        How it works
      </DialogTitle>
      <ol className="grid gap-3">
        {steps.map(([t, d], i) => (
          <li key={t} className="flex gap-3 text-sm leading-relaxed text-ink-soft">
            <span className="grid size-6 shrink-0 place-items-center rounded-md bg-subcard text-xs font-bold text-ink">{i + 1}</span>
            <span>
              <strong className="font-semibold text-ink">{t}</strong> — {d}
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-5 flex justify-end">
        <button type="button" className={btn.secondary} onClick={onClose}>
          Close
        </button>
      </div>
    </Dialog>
  );
}
