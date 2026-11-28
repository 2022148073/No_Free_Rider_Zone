"use client";

// 처음 연결한 지갑의 표시 이름 입력. 이름을 정할 때까지 닫을 수 없다. 소유자: C
// 지갑이 계정 이름(label)을 알려 주면 기본값으로 채운다.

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
      // 서비스 모드는 서버(DB)에 저장한 뒤 반영한다
      await actions.saveDisplayName(address, trimmed);
      notify(`Welcome, ${trimmed}!`);
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  };

  return (
    // 이름을 정해야 앱을 쓸 수 있으므로 Esc·배경 클릭으로 닫히지 않는다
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
          {suggested ? "Suggested from your wallet account name. " : ""}Up to {DISPLAY_NAME_MAX} characters. {service ? "Saved to your account so teammates see it." : "Saved in this browser for now (mock data)."}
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
