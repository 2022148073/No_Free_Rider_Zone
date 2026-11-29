"use client";

// Invite link landing (service mode). Shows the invitation from the server; joining adds you as an off-chain member and goes to the waiting room (S5). Owner: C
// Joining on-chain (the deposit) is a separate transaction made from the waiting room.

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { btn, card, cn } from "@/components/ui/styles";
import { actions, formatDateTime, isServiceSession, routes, useDemo } from "@/lib/app";
import { useAuthStatus } from "@/lib/backend/auth";
import { api } from "@/lib/backend/client";
import type { InvitePreviewDto } from "@/lib/backend/types";

export function InviteLink() {
  const { code } = useParams<{ code: string }>();
  const state = useDemo();
  const auth = useAuthStatus();
  const router = useRouter();
  const [preview, setPreview] = useState<InvitePreviewDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const signedIn = auth.kind === "signed-in" && auth.wallet === state?.wallet;

  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    api
      .previewInvite(code)
      .then((p) => live && setPreview(p))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [code, signedIn]);

  if (!state) return null;
  if (!isServiceSession(state)) {
    return (
      <Box title="Connect your wallet to join">
        <p className="text-sm text-ink-muted">Invitation links need a connected wallet. Guest mode only shows sample projects.</p>
        <Link href={routes.projects} className={cn(btn.secondary, "mt-5")}>
          Back to My Projects
        </Link>
      </Box>
    );
  }
  if (error) {
    return (
      <Box title="Invitation unavailable">
        <p role="alert" className="text-sm text-ink-muted">
          {error}
        </p>
        <Link href={routes.projects} className={cn(btn.secondary, "mt-5")}>
          Back to My Projects
        </Link>
      </Box>
    );
  }
  if (!preview) return <p className="p-12 text-center text-ink-muted">{signedIn ? "Loading invitation…" : "Sign in with your wallet to view this invitation."}</p>;

  const join = async () => {
    setJoining(true);
    try {
      const projectId = await actions.acceptInvite(code);
      router.push(routes.waiting(projectId));
    } catch (e) {
      setError((e as Error).message);
      setJoining(false);
    }
  };

  return (
    <Box title={preview.projectName}>
      {preview.description && <p className="mb-4 text-sm leading-relaxed text-ink-soft">{preview.description}</p>}
      <dl className="grid grid-cols-2 gap-3 text-[13px]">
        <div>
          <dt className="text-ink-muted">Invited by</dt>
          <dd className="font-semibold">{preview.leaderName}</dd>
        </div>
        <div>
          <dt className="text-ink-muted">Members so far</dt>
          <dd className="font-semibold">{preview.memberCount}</dd>
        </div>
        <div className="col-span-2">
          <dt className="text-ink-muted">Link expires</dt>
          <dd>{formatDateTime(Date.parse(preview.expiresAt))}</dd>
        </div>
      </dl>
      <p className="mt-4 text-xs text-ink-dim">Joining adds you to the team workspace. The deposit is a separate on-chain step (not connected yet).</p>
      <div className="mt-5 flex justify-end gap-2.5">
        <Link href={routes.projects} className={btn.secondary}>
          Not now
        </Link>
        {preview.alreadyMember ? (
          <Link href={routes.waiting(preview.projectId)} className={btn.primary}>
            Open project
          </Link>
        ) : (
          <button type="button" disabled={joining} className={cn(btn.primary, "min-w-32")} onClick={join}>
            {joining ? "Joining…" : "Join project"}
          </button>
        )}
      </div>
    </Box>
  );
}

function Box({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className={cn(card, "mx-auto mt-6 max-w-[520px] p-6")}>
      <p className="mb-1 text-xs text-ink-muted">Project invitation</p>
      <h2 className="mb-4 text-[22px] font-bold tracking-tight">{title}</h2>
      {children}
    </section>
  );
}
