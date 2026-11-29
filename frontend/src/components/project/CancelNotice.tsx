"use client";

// Service mode: cancel and deposit-return notice for projects whose pre-start deadline passed (S5, S7, S10). Owner: C
// Shown with rules.canCancel (same conditions as on-chain cancel_project); the button sends a real transaction.

import { btn } from "@/components/ui/styles";
import { actions, canCancel, depositOwed, isServiceSession, ME, useNow, type Project } from "@/lib/app";

export function CancelNotice({ project: p }: { project: Project }) {
  const now = useNow();
  if (!isServiceSession() || !p.chain) return null;
  const cancelled = p.status === "cancelled";
  if (!cancelled && (!now || !canCancel(p, now))) return null;
  const owed = depositOwed(p, ME.wallet);
  const returned = !!p.chain.members.find((m) => m.wallet === ME.wallet)?.claimed;
  return (
    <div role="status" className="mb-4 flex flex-wrap items-center gap-3 rounded-lg bg-warning-soft px-3 py-2.5 text-xs text-warning-ink">
      <span className="flex-1">
        {cancelled ? "This project was cancelled before it started." : "The deadline passed before the project started, so it can be cancelled and deposits returned."}{" "}
        {returned ? "Your deposit was returned." : owed ? "You can withdraw your deposit." : ""}
      </span>
      {(owed || !cancelled) && (
        <button type="button" className={btn.primary} onClick={() => actions.cancelAndWithdraw(p.id)}>
          {owed ? (cancelled ? "Withdraw deposit" : "Cancel & withdraw deposit") : "Cancel project"}
        </button>
      )}
    </div>
  );
}
