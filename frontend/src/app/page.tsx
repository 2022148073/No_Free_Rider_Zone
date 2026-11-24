// Home. 소유자: C
import Link from "next/link";

const STEPS = [
  { title: "보증금 걸기", body: "프로젝트를 만들거나 참여하면서 모두 같은 금액의 SOL을 맡긴다." },
  { title: "태스크 배분", body: "팀장이 일을 나눠 모든 팀원에게 같은 개수로 배분한다." },
  { title: "제출·검토", body: "결과물 링크를 제출하고, 승인될 때마다 보증금이 돌아온다." },
  { title: "마감 정산", body: "끝내지 못한 몫은 모든 일을 끝낸 팀원에게 나눠진다." },
];

export default function Home() {
  return (
    <section className="mt-16">
      <h1 className="text-4xl font-bold tracking-tight">No Free Rider Zone</h1>
      <p className="mt-4 text-lg text-ink-muted">무임승차하면 보증금을 잃는 팀 프로젝트.</p>
      <div className="mt-8 flex gap-3">
        <Link href="/projects/new" className="rounded-lg bg-brand px-5 py-3 font-medium text-on-brand hover:bg-brand-hover">
          프로젝트 만들기
        </Link>
        <Link href="/projects" className="rounded-lg border border-line bg-surface px-5 py-3 font-medium">
          내 프로젝트
        </Link>
      </div>
      <ol className="mt-16 grid gap-4 sm:grid-cols-4">
        {STEPS.map((s, i) => (
          <li key={s.title} className="rounded-xl border border-line bg-surface p-5">
            <p className="text-sm text-ink-muted">{i + 1}</p>
            <p className="mt-1 font-semibold">{s.title}</p>
            <p className="mt-2 text-sm text-ink-muted">{s.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
