// 소유자: C
import Link from "next/link";

import { WalletButton } from "@/lib/solana";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-surface/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-5xl items-center gap-8 px-4 sm:px-8">
        <Link href="/" className="font-semibold tracking-tight">
          No Free Rider Zone
        </Link>
        <nav className="hidden gap-6 text-sm sm:flex">
          <Link href="/projects">내 프로젝트</Link>
          <Link href="/projects/new">새 프로젝트</Link>
        </nav>
        <div className="ml-auto">
          <WalletButton />
        </div>
      </div>
    </header>
  );
}
