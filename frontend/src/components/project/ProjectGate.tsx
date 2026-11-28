"use client";

// 경로의 [projectId]로 프로젝트를 찾고, 멤버 여부·진행 단계가 맞을 때만 화면을 그린다. 소유자: C

import Link from "next/link";
import { useParams } from "next/navigation";
import type { ReactNode } from "react";

import { btn, card } from "@/components/ui/styles";
import { isMember, ME, projectHome, routes, statusLabel, useDemo, type DemoState, type Project, type ProjectStatus } from "@/lib/app";

interface GateProps {
  /** 이 화면을 쓸 수 있는 프로젝트 단계 */
  allowed: ProjectStatus[];
  children: (project: Project, state: DemoState) => ReactNode;
}

export function ProjectGate({ allowed, children }: GateProps) {
  const { projectId } = useParams<{ projectId: string }>();
  const state = useDemo();
  if (!state) return null;

  const project = state.projects.find((p) => p.id === projectId);
  if (!project) {
    return (
      <Notice title="Project not found" body="It may have been removed when the demo data was reset.">
        <Link href={routes.projects} className={btn.primary}>
          Back to My Projects
        </Link>
      </Notice>
    );
  }
  if (!isMember(project, ME.wallet)) {
    return (
      <Notice title="You haven't joined this project" body="Review the invitation and deposit to join.">
        <Link href={routes.notifications} className={btn.primary}>
          View invitation
        </Link>
      </Notice>
    );
  }
  if (!allowed.includes(project.status)) {
    return (
      <Notice title="This step isn't available" body={`${project.name} is currently in the “${statusLabel(project.status)}” stage.`}>
        <Link href={projectHome(project)} className={btn.primary}>
          Go to the current step
        </Link>
      </Notice>
    );
  }
  return <>{children(project, state)}</>;
}

function Notice({ title, body, children }: { title: string; body: string; children: ReactNode }) {
  return (
    <section className={`${card} mx-auto mt-12 max-w-md p-7 text-center`}>
      <h2 className="text-xl font-bold">{title}</h2>
      <p className="mb-6 mt-2 text-sm text-ink-muted">{body}</p>
      <div className="flex justify-center">{children}</div>
    </section>
  );
}

export function Breadcrumb({ project, current }: { project: Project; current?: string }) {
  return (
    <p className="mb-3 text-xs text-ink-dim">
      <Link href={routes.projects} className="hover:text-ink">
        My Projects
      </Link>{" "}
      / <span className="text-ink-muted">{current ?? project.name}</span>
    </p>
  );
}

/** 멤버의 아바타 색 index */
export function memberIndex(project: Project, wallet: string | null): number {
  return project.members.findIndex((m) => m.wallet === wallet);
}
