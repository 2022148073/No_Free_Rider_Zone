"use client";

// Display name for a wallet connecting for the first time. Cannot be closed until a name is set. Owner: C
// Pre-filled with the account name (label) if the wallet provides one.

import { useState } from "react";

import { Dialog } from "@/components/ui/Dialog";
import { btn, cn, input, label } from "@/components/ui/styles";
import { actions, DISPLAY_NAME_MAX, isServiceSession, notify, shortWallet } from "@/lib/app";

export function DisplayNameDialog({ address, suggested, onDisconnect }: { address: string; suggested: string | null; onDisconnect: () => void }) {
  const [name, setName] = useState(suggested?.slice(0, DISPLAY_NAME_MAX) ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const service = isServiceSession();

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return setError("Enter a name your teammates will recognize.");
    if (trimmed.length > DISPLAY_NAME_MAX) return setError(`Use ${DISPLAY_NAME_MAX} characters or fewer.`);
    setSaving(true);
    try {
      // Service mode saves to the server (DB) first, then applies it
      await actions.saveDisplayName(address, trimmed);
      notify(`Welcome, ${trimmed}!`);
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  };

  return (
    // A name is required to use the app, so Esc and backdrop clicks do not close it
    <Dialog open onClose={() => {}} labelledBy="display-name-title" className="w-[min(460px,calc(100%-32px))]">
      <form onSubmit={save} noValidate>
        <h2 id="display-name-title" className="mb-2 text-[21px] font-bold tracking-tight">
          What should your team call you?
        </h2>
        <p className="mb-5 text-[13px] leading-relaxed text-ink-muted">
          Your teammates will see this name instead of your wallet address <span className="font-mono text-ink-soft">{shortWallet(address)}</span>. You only set it once for this wallet.
        </p>
        <label htmlFor="display-name" className={label}>
          Display name
        </label>
        <input
          id="display-name"
          autoFocus
          maxLength={DISPLAY_NAME_MAX}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
          placeholder="e.g. Minji"
          className={input}
        />
        <p className="mt-1.5 text-[11px] text-ink-dim">
          {suggested ? "Suggested from your wallet account name. " : ""}Up to {DISPLAY_NAME_MAX} characters. {service ? "Saved to your account so teammates see it." : "Saved in this browser."}
        </p>
        {error && (
          <p role="alert" className="mt-2 text-xs text-danger-ink">
            {error}
          </p>
        )}
        <div className="mt-5 flex justify-end gap-2.5">
          <button type="button" className={btn.secondary} onClick={onDisconnect}>
            Disconnect
          </button>
          <button type="submit" disabled={saving} className={cn(btn.primary, "min-w-28")}>
            {saving ? "Saving…" : "Continue"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
