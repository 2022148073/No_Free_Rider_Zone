"use client";

// S2 / My Projects. Project cards, invitation banner and overview. Owner: C

import Link from "next/link";
import { useState } from "react";

import { Icon } from "@/components/ui/Icon";
import { btn, card, cn } from "@/components/ui/styles";
import {
  actions,
  daysLeft,
  filterGroup,
  isMember,
  memberName,
  memberProgress,
  ME,
  needsMyReview,
  projectHome,
  routes,
  settlementResults,
  statusLabel,
  usdc,
  useDemo,
  useNow,
  type DemoState,
  type Project,
  type ProjectFilter,
  displayStatus,
} from "@/lib/app";

type Sort = "Default" | "Name" | "Deadline";

export function S02MyProjects() {
  const state = useDemo();
  const now = useNow();
  const [query, setQuery] = useState("");
  const [list, setList] = useState(false);
  const [menu, setMenu] = useState<"filter" | "sort" | null>(null);
  const [sort, setSort] = useState<Sort>("Default");
  if (!state) return null;

  const mine = state.projects.filter((p) => isMember(p, ME.wallet));
  let visible = mine.filter(
    (p) => p.name.toLowerCase().includes(query.trim().toLowerCase()) && (state.filter === "All" || filterGroup(displayStatus(p)) === state.filter),
  );
  if (sort === "Name") visible = [...visible].sort((a, b) => a.name.localeCompare(b.name));
  if (sort === "Deadline") visible = [...visible].sort((a, b) => a.deadline - b.deadline);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_272px] gap-4 max-[1200px]:grid-cols-[minmax(0,1fr)_240px] max-[960px]:grid-cols-1">
      <section className="flex min-w-0 flex-col px-4 pb-5 pt-2 max-[680px]:px-0">
        <div className="relative mb-3 flex min-h-8 flex-wrap items-center gap-2">
          <button type="button" aria-label="Grid view" aria-pressed={!list} className={cn(btn.icon, !list && "bg-brand-soft text-brand-light")} onClick={() => setList(false)}>
            <Icon name="grid" className="size-4" />
          </button>
          <button type="button" aria-label="List view" aria-pressed={list} className={cn(btn.icon, list && "bg-brand-soft text-brand-light")} onClick={() => setList(true)}>
            <Icon name="list" className="size-4" />
          </button>
          <label className="ml-2 flex h-[34px] w-60 items-center gap-2.5 rounded-lg bg-input px-3 text-ink-muted max-[680px]:w-full max-[680px]:ml-0">
            <Icon name="search" className="size-4" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search projects"
              placeholder="Search projects..."
              className="w-full min-w-0 bg-transparent text-xs text-ink outline-none placeholder:text-ink-muted"
            />
          </label>
          <div className="ml-auto flex items-center gap-5 pr-2">
            <button type="button" className="flex items-center gap-2 p-1 text-xs" onClick={() => setMenu(menu === "filter" ? null : "filter")}>
              <Icon name="filter" className="size-4 text-ink-muted" />
              Filter{state.filter !== "All" && `: ${state.filter}`}
            </button>
            <button type="button" className="flex items-center gap-2 p-1 text-xs" onClick={() => setMenu(menu === "sort" ? null : "sort")}>
              <Icon name="sort" className="size-4 text-ink-muted" />
              Sort
            </button>
            <Link href={routes.newProject} className={cn(btn.primary, "min-h-[34px] rounded-[7px] px-3.5 text-xs")}>
              <Icon name="plus" className="size-4" />
              Start a new project
            </Link>
          </div>
          {menu && (
            <div className="absolute right-40 top-10 z-10 min-w-[150px] rounded-lg border border-line bg-input p-1.5 shadow-xl">
              {(menu === "filter" ? (["All", "In progress", "Recruiting", "Done"] as ProjectFilter[]) : (["Default", "Name", "Deadline"] as Sort[])).map((v) => (
                <button
                  key={v}
                  type="button"
                  className="block w-full rounded-md p-2 text-left text-xs hover:bg-brand-soft"
                  onClick={() => {
                    if (menu === "filter") actions.setFilter(v as ProjectFilter);
                    else setSort(v as Sort);
                    setMenu(null);
                  }}
                >
                  {(menu === "filter" ? state.filter === v : sort === v) ? "✓ " : ""}
                  {v}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className={cn("grid gap-4", list ? "grid-cols-1" : "grid-cols-[repeat(auto-fill,minmax(240px,272px))] max-[1200px]:grid-cols-[repeat(auto-fit,minmax(210px,1fr))]")}>
          {visible.map((p) => (
            <ProjectCard key={p.id} project={p} now={now} list={list} />
          ))}
          <article className={cn("flex flex-col rounded-[9px] bg-card p-[18px]", list ? "min-h-[150px]" : "min-h-[280px]")}>
            <h2 className="mb-[18px] max-w-[200px] text-[17px] font-semibold leading-snug">Start with a clear agreement</h2>
            <p className="text-xs leading-relaxed text-ink-muted">Create a project, invite your teammates, and decide what done looks like before anyone starts.</p>
            <Link href={routes.newProject} className={cn(btn.soft, "mt-auto w-full", list && "mt-4 max-w-[260px]")}>
              <Icon name="plus" className="size-4 text-brand-light" />
              New project
            </Link>
          </article>
        </div>

        <div className="mt-auto pt-6">
          {state.invitations.map((inv) => {
            const p = state.projects.find((x) => x.id === inv.projectId);
            if (!p) return null;
            return (
              <div key={inv.projectId} className="mb-2 flex min-h-12 flex-wrap items-center gap-3 rounded-md bg-subcard px-3.5 py-3 text-xs text-ink-soft">
                <span className="text-brand-light">
                  <Icon name="bell" className="size-[19px]" />
                </span>
                <span>
                  {memberName(p, inv.from)} invited you to <strong className="font-semibold text-ink">{p.name}</strong>
                </span>
                <Link href={routes.notifications} className={cn(btn.ghost, "ml-auto gap-3 text-[11px]")}>
                  View invitation <Icon name="arrow" className="size-4 text-brand-light" />
                </Link>
              </div>
            );
          })}
          <p className="mt-5 text-[10px] text-ink-muted">Expected refunds assume all assigned work is complete and approved.</p>
        </div>
      </section>

      <Overview state={state} mine={mine} />
    </div>
  );
}

function ProjectCard({ project: p, now, list }: { project: Project; now: number; list: boolean }) {
  const reviews = p.tasks.filter((t) => needsMyReview(t, ME.wallet)).length;
  const me = memberProgress(p, ME.wallet);
  const settled = p.status === "settled" ? settlementResults(p).find((r) => r.wallet === ME.wallet) : undefined;
  const role = p.leader === ME.wallet ? "Team leader" : "Teammate";
  const amount = settled ? settled.final : p.tasks.length ? me.expected : p.depositUnits;

  return (
    <article className={cn("flex min-w-0 flex-col rounded-[9px] bg-card p-[18px]", list ? "min-h-0" : "min-h-[280px]")}>
      <h2 className="mb-3 text-[17px] font-semibold leading-snug">{p.name}</h2>
      <p className="mb-1.5 text-xs leading-relaxed text-ink-muted">
        {role} · {p.members.length}/{p.teamSize} members
      </p>
      <div className="flex items-center gap-2 text-xs text-ink-muted">
        <Icon name="clock" className="size-3.5" />
        {p.status === "settled" ? "Settled" : p.status === "cleanup" ? `Cleanup · ${daysLeft(p.cleanupEndsAt ?? now, now)}` : daysLeft(p.deadline, now)}
      </div>
      {reviews > 0 ? (
        <Link href={projectHome(p)} className={cn("my-4 flex items-center gap-2 rounded-[5px] bg-brand-soft/70 p-2 text-[11px] text-brand-ink", list && "max-w-[260px]")}>
          <Icon name="review" className="size-[17px]" />
          {reviews} review request{reviews === 1 ? "" : "s"}
        </Link>
      ) : (
        <div className="h-[50px]" />
      )}
      <div className="text-[11px] text-ink-muted">
        {settled ? "Final payout" : p.tasks.length ? "Expected refund" : "Your deposit"}
        <strong className="mt-1 block text-base font-semibold text-ink">{usdc(amount)}</strong>
      </div>
      <div className={cn("mt-auto flex items-center justify-between gap-1.5 border-t border-line-strong pt-4", list && "mt-3")}>
        <span
          className={cn(
            "min-w-[89px] rounded-[5px] px-2.5 py-1.5 text-[10px]",
            p.status === "recruiting" ? "bg-info-soft text-info-ink" : displayStatus(p) === "settled" ? "bg-success-soft text-success-ink" : "bg-brand-soft text-brand-ink",
          )}
        >
          {statusLabel(displayStatus(p))}
        </span>
        <Link href={projectHome(p)} className={cn(btn.ghost, "gap-6 text-[11px]")}>
          Open project <Icon name="arrow" className="size-4 text-brand-light" />
        </Link>
      </div>
    </article>
  );
}

function Overview({ state, mine }: { state: DemoState; mine: Project[] }) {
  const count = (g: string) => mine.filter((p) => filterGroup(displayStatus(p)) === g).length;
  const metrics = [
    ["Total projects", mine.length, "border-brand-light"],
    ["Completed", count("Done"), "border-success"],
    ["In progress", count("In progress"), "border-info"],
    ["Recruiting", count("Recruiting"), "border-warning"],
  ] as const;
  return (
    <aside className={cn(card, "h-fit min-w-0 border-0 bg-sidebar pb-4")}>
      <div className="flex h-[34px] items-center rounded-md bg-input px-3.5 text-xs font-semibold">Overview</div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-[18px] px-3 pb-9 pt-4 max-[960px]:pb-4">
        {metrics.map(([label, value, border]) => (
          <div key={label} className={cn("min-h-[45px] border-l-2 pl-2.5 text-[10px] text-ink-muted", border)}>
            {label}
            <strong className="mt-1.5 block text-xl font-semibold text-ink">{value}</strong>
          </div>
        ))}
      </div>
      <div className="flex h-[34px] items-center rounded-md bg-input px-3.5 text-xs font-semibold">Project completion</div>
      {mine.length === 0 && <p className="px-3.5 py-4 text-[11px] text-ink-muted">No projects yet. {state.invitations.length ? "Check your invitation." : ""}</p>}
      {mine.map((p) => {
        const pr = memberProgress(p, ME.wallet);
        return (
          <div key={p.id} className="px-3.5 py-4 text-[11px]">
            <h3 className="mb-3 text-[11px] font-medium">{p.name}</h3>
            <div className="flex justify-between text-[10px] text-ink-muted">
              <span>My completion</span>
              <b className="font-semibold text-brand-light">{Math.round(pr.completion * 100)}%</b>
            </div>
            <div className="my-3 h-1 overflow-hidden rounded-md bg-track">
              <div className="h-full bg-brand" style={{ width: `${Math.round(pr.completion * 100)}%` }} />
            </div>
            <small className="text-[10px] text-ink-muted">{statusLabel(displayStatus(p))}</small>
          </div>
        );
      })}
    </aside>
  );
}
