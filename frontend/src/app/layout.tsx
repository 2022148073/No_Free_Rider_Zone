// ★ Shared (change only after C and D agree)
// Wallet connection uses a real Solana wallet (Providers → NfrzProvider).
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
