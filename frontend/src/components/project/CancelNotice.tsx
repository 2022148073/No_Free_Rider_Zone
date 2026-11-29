"use client";

// 서비스 모드: 시작 전 마감이 지난 프로젝트의 취소·보증금 반환 안내 (S5·S7·S10). 소유자: C
// 온체인 cancel_project 조건과 같은 rules.canCancel로 보여 주고, 버튼은 실제 트랜잭션을 보낸다.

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
