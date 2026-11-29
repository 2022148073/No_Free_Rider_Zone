"use client";

// Finds the project from the route's [projectId] and renders the screen only for members at the right stage. Owner: C

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";

import { btn, card } from "@/components/ui/styles";
import { isMember, isServiceSession, ME, projectHome, routes, statusLabel, useDemo, type DemoState, type Project, type ProjectStatus } from "@/lib/app";

interface GateProps {
  /** Project stages this screen is available for */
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
      <Notice title="Project not found" body="It may have been removed, or you may not have access to it.">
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
      <>
        {/* Service mode: when a teammate moved the project on (seen by polling), go to the current stage's screen → everyone lands where their signature is needed */}
        {isServiceSession(state) && <FollowStage href={projectHome(project)} />}
        <Notice title="This step isn't available" body={`${project.name} is currently in the “${statusLabel(project.status)}” stage.`}>
        <Link href={projectHome(project)} className={btn.primary}>
          Go to the current step
        </Link>
        </Notice>
      </>
    );
  }
  return <>{children(project, state)}</>;
}

function FollowStage({ href }: { href: string }) {
  const router = useRouter();
  useEffect(() => {
    router.replace(href);
  }, [href, router]);
  return null;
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

/** A member's avatar color index */
export function memberIndex(project: Project, wallet: string | null): number {
  return project.members.findIndex((m) => m.wallet === wallet);
}
