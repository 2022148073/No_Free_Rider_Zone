// ★ 공유 (C·D 합의 후 변경)
// 지금은 목업 모드라 Solana 지갑 Provider(@/lib/solana NfrzProvider)를 마운트하지 않는다. 실연결 시 여기서 감싼다.
import type { Metadata } from "next";
import { Inter } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "No Free Rider Zone",
  description: "Fair work. Fair rewards. Team project deposits that come back when your work is approved.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`}>
      <body className="min-h-full bg-shell font-sans text-sm text-ink">{children}</body>
    </html>
  );
}
