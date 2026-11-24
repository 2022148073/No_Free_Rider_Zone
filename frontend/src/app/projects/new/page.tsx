"use client";

// 프로젝트 생성. 소유자: C
// TODO(C): 이름·1인 보증금(SOL)·마감일 입력 → api.createProject → /projects/[address]로 이동.
//   검증: utf8Length(name) ≤ NFR_LIMITS.nameMaxLen, solToLamports(입력) ≥ NFR_LIMITS.minDepositLamports, 마감 > 현재

export default function NewProjectPage() {
  return (
    <section className="mt-12">
      <h1 className="text-2xl font-bold">새 프로젝트</h1>
      <p className="mt-4 text-ink-muted">TODO(C): 생성 폼</p>
    </section>
  );
}
