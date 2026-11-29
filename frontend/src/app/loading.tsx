// ★ Shared. Suspense boundary for every page, so useParams in dynamic routes ([projectId]) does not block prerendering.
export default function Loading() {
  return <p className="mt-12 text-center text-ink-muted">Loading…</p>;
}
