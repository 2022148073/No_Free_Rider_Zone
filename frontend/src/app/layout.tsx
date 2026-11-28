// ★ 공유 (C·D 합의 후 변경)
// 지갑 연결은 실제 Solana 지갑(Providers → NfrzProvider). 화면 데이터는 아직 @/lib/app 목업.
import type { Metadata } from "next";
import { Inter } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

import { Providers } from "@/components/Providers";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "No Free Rider Zone",
  description: "Fair work. Fair rewards. Team project deposits that come back when your work is approved.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`}>
      <body className="min-h-full bg-shell font-sans text-sm text-ink">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
