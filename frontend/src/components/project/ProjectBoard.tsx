"use client";

// S12·S13 모달 뒤에 깔리는 보드: 진행 중이면 S11, 정리 기간이면 S14. 소유자: D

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
