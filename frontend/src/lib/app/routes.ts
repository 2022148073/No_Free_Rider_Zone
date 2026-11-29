// 화면 경로. 소유자: C
// 화면 번호(S1~S16)와 경로의 대응은 frontend/CLAUDE.md "화면과 경로" 표를 따른다.

import type { Project } from "./types";

export const routes = {
  connect: "/", // S1
  projects: "/projects", // S2
  newProject: "/projects/new", // S3
  notifications: "/notifications", // S4
  waiting: (id: string) => `/projects/${id}/waiting`, // S5
  workingStyle: (id: string) => `/projects/${id}/waiting/style`, // S6
  agreement: (id: string) => `/projects/${id}/agreement`, // S7
  draftSetup: (id: string) => `/projects/${id}/agreement/draft`, // S8
  draftResult: (id: string) => `/projects/${id}/agreement/draft/result`, // S9
  signing: (id: string) => `/projects/${id}/signing`, // S10
  dashboard: (id: string) => `/projects/${id}`, // S11
  task: (id: string, taskId: string) => `/projects/${id}/tasks/${taskId}`, // S12
  review: (id: string, taskId: string) => `/projects/${id}/tasks/${taskId}/review`, // S13
  cleanup: (id: string) => `/projects/${id}/cleanup`, // S14
  settlement: (id: string) => `/projects/${id}/settlement`, // S15
  report: (id: string) => `/projects/${id}/report`, // S16
};

/** 프로젝트 상태에 맞는 화면 ("Open project") */
export function projectHome(p: Project): string {
  switch (p.status) {
    case "recruiting":
      return routes.waiting(p.id);
    case "agreement":
      return routes.agreement(p.id);
    case "signing":
      return routes.signing(p.id);
    case "active":
      return routes.dashboard(p.id);
    case "cleanup":
      return routes.cleanup(p.id);
    case "settled":
      return routes.settlement(p.id);
    case "cancelled":
      return routes.waiting(p.id); // S5에서 보증금 반환
  }
}

/** 보드 화면 (진행 중이면 S11, 정리 기간이면 S14) */
export function boardRoute(p: Project): string {
  return p.status === "cleanup" ? routes.cleanup(p.id) : routes.dashboard(p.id);
}
