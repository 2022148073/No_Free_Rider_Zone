// Screen routes. Owner: C
// Screen numbers (S1–S16) map to routes as in the frontend/CLAUDE.md "Screens and routes" table.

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

/** Screen for the project's current stage ("Open project") */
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
      return routes.waiting(p.id); // deposits are withdrawn on S5
  }
}

/** Board screen (S11 while active, S14 during cleanup) */
export function boardRoute(p: Project): string {
  return p.status === "cleanup" ? routes.cleanup(p.id) : routes.dashboard(p.id);
}
