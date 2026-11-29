"use client";

// Board behind the S12 and S13 modals: S11 while active, S14 during cleanup. Owner: D

import { useParams } from "next/navigation";

import { S11ProjectDashboard } from "@/components/screens/S11ProjectDashboard";
import { S14CleanupPeriod } from "@/components/screens/S14CleanupPeriod";
import { useDemo } from "@/lib/app";

export function ProjectBoard() {
  const { projectId } = useParams<{ projectId: string }>();
  const state = useDemo();
  const project = state?.projects.find((p) => p.id === projectId);
  return project?.status === "cleanup" ? <S14CleanupPeriod /> : <S11ProjectDashboard />;
}
