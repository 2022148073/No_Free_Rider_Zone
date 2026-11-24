// ★ 공유 (C·D 합의 후 변경)
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

import { SiteHeader } from "@/components/ui/SiteHeader";
import { NfrzProvider } from "@/lib/solana";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "No Free Rider Zone",
  description: "보증금으로 지키는 팀 프로젝트. 맡은 일을 끝내야 돌려받는다.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <NfrzProvider>
          <SiteHeader />
          <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-16 sm:px-8">{children}</main>
        </NfrzProvider>
      </body>
    </html>
  );
}
