"use client";

// Native <dialog> modal. open = true calls showModal(); Esc and backdrop clicks call onClose. Owner: C
// Next 16 hides pages you leave with <Activity> (not unmounted). An open modal would make the whole document inert,
// so it is closed in a layout effect cleanup when hidden and reopened when shown (node_modules/next/dist/docs/.../preserving-ui-state.md).

import { useLayoutEffect, useRef, type ReactNode } from "react";

import { Icon } from "./Icon";
import { btn, cn } from "./styles";

interface DialogProps {
  open: boolean;
  onClose: () => void;
  /** Accessible title id (same as DialogTitle's id) */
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
