"use client";

// 네이티브 <dialog> 모달. open이 true면 showModal(), Esc·배경 클릭은 onClose. 소유자: C
// Next 16은 떠난 페이지를 <Activity>로 숨겨 둔다(언마운트하지 않음). 모달을 닫지 않으면 문서 전체가 inert가 되므로
// 숨겨질 때 layout effect cleanup에서 닫고, 다시 보일 때 연다 (node_modules/next/dist/docs/.../preserving-ui-state.md).

import { useLayoutEffect, useRef, type ReactNode } from "react";

import { Icon } from "./Icon";
import { btn, cn } from "./styles";

interface DialogProps {
  open: boolean;
  onClose: () => void;
  /** 접근성 제목 id (DialogTitle의 id와 같게) */
  labelledBy: string;
  className?: string;
  children: ReactNode;
}

export function Dialog({ open, onClose, labelledBy, className, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
    return () => {
      if (d.open) d.close();
    };
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className={cn(
        "m-auto max-h-[calc(100dvh-40px)] w-[min(540px,calc(100%-32px))] overflow-auto rounded-[14px] border border-line-strong bg-card p-6 text-ink shadow-2xl backdrop:bg-backdrop",
        className,
      )}
    >
      {open && children}
    </dialog>
  );
}

export function DialogTitle({ id, children, onClose, className }: { id: string; children: ReactNode; onClose?: () => void; className?: string }) {
  return (
    <div className="mb-3 flex items-start justify-between gap-3">
      <h2 id={id} className={cn("text-[21px] font-bold tracking-tight", className)}>
        {children}
      </h2>
      {onClose && (
        <button type="button" className={btn.icon} onClick={onClose} aria-label="Close">
          <Icon name="x" className="size-[18px]" />
        </button>
      )}
    </div>
  );
}
