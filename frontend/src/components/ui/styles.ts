// Shared class bundles. Colors use only the globals.css @theme tokens. Owner: C

export function cn(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-light";

export const btn = {
  primary: cn(
    "inline-flex min-h-10 items-center justify-center gap-2 rounded-[10px] bg-linear-to-r from-brand-from to-brand-to px-4 text-[13px] font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:brightness-100",
    focus,
  ),
  secondary: cn(
    "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-line bg-input px-4 text-[13px] font-semibold text-ink-soft transition hover:brightness-115 disabled:cursor-not-allowed disabled:opacity-45",
    focus,
  ),
  soft: cn(
    "inline-flex min-h-9 items-center justify-center gap-2 rounded-lg bg-brand-soft px-3 text-[12px] font-semibold text-brand-ink transition hover:brightness-115 disabled:cursor-not-allowed disabled:opacity-45",
    focus,
  ),
  ghost: cn("inline-flex items-center gap-1.5 rounded text-[12px] font-semibold text-brand-ink hover:underline disabled:opacity-45", focus),
  icon: cn("grid size-8 place-items-center rounded-md text-ink-dim transition hover:bg-subcard hover:text-ink", focus),
};

export const card = "rounded-xl border border-line bg-card";

export const input = cn(
  "w-full min-w-0 rounded-lg border border-line bg-subcard px-3 py-2.5 text-[13px] text-ink placeholder:text-ink-dim",
  focus,
);

export const label = "mb-1.5 block text-[13px] font-semibold text-ink-soft";

export const sectionLabel = "text-[10px] font-semibold uppercase tracking-wider text-ink-dim";
