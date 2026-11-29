"use client";

// S3 / Create project. Modal over S2. After creating, shows the invite link and continues to S5 (waiting room). Owner: C

import { useRouter } from "next/navigation";
import { useLayoutEffect, useState } from "react";

import { Dialog } from "@/components/ui/Dialog";
import { Icon } from "@/components/ui/Icon";
import { btn, cn, input, label } from "@/components/ui/styles";
import { actions, DEFAULT_DEPOSIT_UNITS, isServiceSession, parseSolDeposit, parseUsdc, routes, usdc, type Project } from "@/lib/app";

/** Created project + invite link to share (service mode: the real link issued by the server) */
type Created = { project: Project; link: string };

const NAME_MAX = 100;
const SIZE_MIN = 2;
const SIZE_MAX = 6;

export function S03CreateProject() {
  const router = useRouter();
  const [created, setCreated] = useState<Created | null>(null);
  const close = () => router.push(routes.projects);

  // Clear the result when leaving (hidden by Activity) so the form is fresh next time
  useLayoutEffect(() => () => setCreated(null), []);

  return created ? (
    <CreatedDialog project={created.project} link={created.link} onClose={close} onOpen={() => router.push(routes.waiting(created.project.id))} />
  ) : (
    <CreateDialog onClose={close} onCreated={setCreated} />
  );
}

function CreateDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (c: Created) => void }) {
  const [name, setName] = useState("");
  const [deadlineDays, setDeadlineDays] = useState(7);
  const service = isServiceSession();
  // Service mode uses SOL (lamports bigint); guest mode uses USDC
  const [deposit, setDeposit] = useState(service ? "0.1" : String(DEFAULT_DEPOSIT_UNITS / 1_000_000));
  const [size, setSize] = useState(4);
  const [windowHours, setWindowHours] = useState(48);
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Service mode custom timing (minutes). Real on-chain time checks still apply
  const [demo, setDemo] = useState(false);
  const [demoMin, setDemoMin] = useState({ deposit: "2", deadline: "5", cleanup: "1" });

  const depositLamports = service ? parseSolDeposit(deposit) : null;
  /** For display and summary (service mode: lamports as number, display only) */
  const depositUnits = service ? (depositLamports === null ? null : Number(depositLamports)) : parseUsdc(deposit);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError("Enter a project name.");
    if (service && depositLamports === null) return setError("Enter a deposit of at least 0.01 SOL (up to 9 decimals).");
    if (!service && (depositUnits === null || depositUnits < 10_000)) return setError("Enter a deposit of at least 0.01 USDC (up to 2 decimals).");
    if (depositUnits === null) return;
    let demoTiming: { depositSecs: number; deadlineSecs: number; cleanupSecs: number } | undefined;
    if (service && demo) {
      const [d, w, c] = [demoMin.deposit, demoMin.deadline, demoMin.cleanup].map((v) => (/^\d{1,4}$/.test(v.trim()) ? Number(v) * 60 : NaN));
      if (![d, w, c].every((x) => x >= 60)) return setError("Times must be whole minutes (1 or more).");
      if (d > w) return setError("The deposit window must end before (or with) the work deadline.");
      demoTiming = { depositSecs: d, deadlineSecs: w, cleanupSecs: c };
    }
    const input = { name, description, depositUnits, depositLamports: depositLamports ?? undefined, demoTiming, teamSize: size, deadlineDays, depositWindowHours: windowHours };
    if (!isServiceSession()) {
      const project = actions.createProject(input);
      onCreated({ project, link: `https://nofreerider.zone/join/${project.inviteCode}` });
      return;
    }
    // Service mode: create the project (off-chain) and the invite link on the server
    setSaving(true);
    try {
      const project = await actions.createProjectService(input, window.location.origin);
      onCreated({ project, link: project.inviteUrl });
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  };

  return (
    <Dialog open onClose={onClose} labelledBy="create-title" className="w-[min(1040px,calc(100%-40px))] p-0">
      <div className="flex h-[42px] items-center gap-2.5 bg-sidebar px-[18px] text-xs text-ink-muted">
        <Icon name="file" className="size-4 text-brand-light" />
        My Projects &nbsp;/&nbsp; New project
        <span className="ml-auto rounded-[5px] bg-input px-2 py-1.5 text-[10px]">Esc</span>
        <button type="button" className={btn.icon} onClick={onClose} aria-label="Close">
          <Icon name="x" className="size-[18px]" />
        </button>
      </div>
      <form onSubmit={submit} className="px-[39px] pb-6 pt-[26px] max-[960px]:p-6 max-[680px]:p-[18px]">
        <h2 id="create-title" className="mb-2 text-[28px] font-semibold tracking-tight">
          Create project
        </h2>
        <p className="mb-[34px] text-sm text-ink-muted max-[680px]:mb-5">Set the basics. Your team will agree on the tasks together.</p>

        <div className="grid grid-cols-[minmax(0,1.89fr)_minmax(0,1fr)] items-start gap-6 max-[680px]:grid-cols-1">
          <section className="rounded-[9px] border border-line-strong bg-subcard px-[23px] pb-[30px] pt-5 max-[960px]:p-[18px]">
            <h3 className="mb-3 text-base font-semibold">Project details</h3>
            <div className="grid grid-cols-2 gap-x-5 gap-y-[18px] max-[680px]:gap-3">
              <div className="col-span-2">
                <label htmlFor="project-name" className={label}>
                  Project name
                </label>
                <input id="project-name" required maxLength={NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} placeholder="Business 101 - Team 3" className={cn(input, "bg-panel")} />
              </div>
              <div>
                <label htmlFor="deadline" className={label}>
                  Deadline
                </label>
                <select id="deadline" value={deadlineDays} onChange={(e) => setDeadlineDays(Number(e.target.value))} className={cn(input, "bg-panel")}>
                  {[3, 7, 14, 30].map((d) => (
                    <option key={d} value={d}>
                      In {d} days
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="deposit" className={label}>
                  Deposit per person
                </label>
                <div className={cn(input, "flex items-center gap-1.5 bg-panel py-0")}>
                  <input id="deposit" inputMode="decimal" required value={deposit} onChange={(e) => setDeposit(e.target.value)} className="min-h-10 w-full min-w-0 bg-transparent outline-none" />
                  <span className="text-[11px] text-ink-muted">{service ? "SOL" : "USDC"}</span>
                </div>
              </div>
              <div>
                <span className={label} id="size-label">
                  Team size ({SIZE_MIN}–{SIZE_MAX})
                </span>
                <div role="group" aria-labelledby="size-label" className={cn(input, "flex items-center justify-between bg-panel p-1")}>
                  <button type="button" className="size-8 rounded-[5px] bg-input text-xl text-ink-muted disabled:opacity-45" aria-label="Decrease team size" disabled={size <= SIZE_MIN} onClick={() => setSize(size - 1)}>
                    −
                  </button>
                  <output aria-live="polite" className="font-medium">
                    {size}
                  </output>
                  <button type="button" className="size-8 rounded-[5px] bg-input text-xl text-ink-muted disabled:opacity-45" aria-label="Increase team size" disabled={size >= SIZE_MAX} onClick={() => setSize(size + 1)}>
                    +
                  </button>
                </div>
              </div>
              <div>
                <label htmlFor="deposit-window" className={label}>
                  Deposit window
                </label>
                <select id="deposit-window" value={windowHours} onChange={(e) => setWindowHours(Number(e.target.value))} className={cn(input, "bg-panel")}>
                  {[24, 48, 72].map((h) => (
                    <option key={h} value={h}>
                      {h} hours
                    </option>
                  ))}
                </select>
              </div>
              {service && (
                <div className="col-span-2 rounded-lg border border-dashed border-line-strong p-3">
                  <label className="flex items-center gap-2 text-[13px] font-semibold">
                    <input type="checkbox" checked={demo} onChange={(e) => setDemo(e.target.checked)} />
                    Custom timing (minutes)
                  </label>
                  {demo && (
                    <div className="mt-3 grid grid-cols-3 gap-3 max-[680px]:grid-cols-1">
                      {(
                        [
                          ["deposit", "Deposit window"],
                          ["deadline", "Work deadline"],
                          ["cleanup", "Cleanup period"],
                        ] as const
                      ).map(([k, text]) => (
                        <div key={k}>
                          <label htmlFor={`demo-${k}`} className={label}>
                            {text}
                          </label>
                          <input id={`demo-${k}`} inputMode="numeric" value={demoMin[k]} onChange={(e) => setDemoMin({ ...demoMin, [k]: e.target.value })} className={cn(input, "bg-panel")} />
                        </div>
                      ))}
                      <p className="col-span-3 text-[11px] text-ink-dim max-[680px]:col-span-1">
                        Replaces the deadline and deposit window above. Real on-chain time checks still apply — e.g. 2 people, 0.01 SOL, 2 / 5 / 1 minutes.
                      </p>
                    </div>
                  )}
                </div>
              )}
              <div className="col-span-2">
                <label htmlFor="description" className={label}>
                  Description (optional)
                </label>
                <textarea id="description" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Business 101 group assignment" className={cn(input, "h-[98px] resize-y bg-panel")} />
              </div>
            </div>
          </section>

          <div>
            <section className="rounded-[9px] border border-line-strong bg-subcard p-[23px] max-[960px]:p-[18px]">
              <p className="mb-[26px] text-[10px] font-semibold uppercase text-ink-muted">Your project pool</p>
              <p className="mb-2.5 break-words text-4xl font-bold tracking-tight" data-testid="pool-amount">
                {usdc((depositUnits ?? 0) * size)}
              </p>
              <p className="mb-5 text-sm text-ink-soft">
                {size} people × {usdc(depositUnits ?? 0)}
              </p>
              <div className="mb-9 flex items-start gap-3 border-t border-line-strong pt-5 text-xs leading-relaxed text-ink-muted max-[680px]:mb-5">
                <Icon name="lock" className="mt-0.5 size-4 text-brand-light" />
                <span>
                  Everyone deposits the same amount.
                  <br />
                  Funds stay locked until settlement.
                </span>
              </div>
              {error && (
                <p role="alert" className="mb-3 text-xs text-danger-ink">
                  {error}
                </p>
              )}
              <button type="submit" disabled={saving} className={cn(btn.primary, "h-11 w-full")}>
                {saving ? "Creating…" : "Create and get invite link"}
              </button>
            </section>
            <p className="mt-5 flex items-center gap-2.5 text-[11px] text-ink-muted">
              <Icon name="lock" className="size-[15px] text-ink-dim" />
              You will confirm the project setup with your wallet.
            </p>
          </div>
        </div>

        <footer className="mt-[26px] flex items-center gap-3">
          <button type="button" className={cn(btn.secondary, "min-w-[98px]")} onClick={onClose}>
            Cancel
          </button>
          <small className="ml-auto text-[11px] text-ink-dim">Your project list stays open in the background.</small>
        </footer>
      </form>
    </Dialog>
  );
}

function CreatedDialog({ project, link, onClose, onOpen }: { project: Project; link: string; onClose: () => void; onOpen: () => void }) {
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied("done");
    } catch {
      setCopied("failed");
    }
  };

  return (
    <Dialog open onClose={onClose} labelledBy="created-title" className="w-[min(440px,calc(100%-32px))]">
      <h2 id="created-title" className="mb-3 text-[21px] font-bold">
        Project created
      </h2>
      <p className="text-[13px] leading-relaxed text-ink-muted">
        <strong className="text-ink">{project.name}</strong> was added to My Projects. Share this invite link with your team.
      </p>
      <input readOnly value={link} aria-label="Invite link" className={cn(input, "my-3")} onFocus={(e) => e.target.select()} />
      <p className="text-xs text-ink-dim">
        {isServiceSession()
          ? "Your deposit was sent with the create transaction. If it failed, retry from the waiting room. The link works for 72 hours."
          : "Share this invite link with your team."}
      </p>
      {copied === "failed" && <p className="mt-2 text-xs text-warning-ink">Copy unavailable. Select the link to copy it manually.</p>}
      <div className="mt-5 flex justify-end gap-2.5">
        <button type="button" className={btn.secondary} onClick={copy}>
          {copied === "done" ? "Copied!" : "Copy link"}
        </button>
        <button type="button" className={btn.primary} onClick={onOpen}>
          Open waiting room
        </button>
      </div>
    </Dialog>
  );
}
