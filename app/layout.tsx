import type { Metadata } from "next";
import "./globals.css";
import { TOKEN } from "@/lib/config";

export const metadata: Metadata = {
  title: `$${TOKEN.ticker} — ${TOKEN.name} on Algorand`,
  description: `${TOKEN.name} ($${TOKEN.ticker}) — a memecoin on Algorand. Buy with ALGO, or straight from MetaMask / Rabby with ETH.`,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&display=swap" />
      </head>
      <body>{children}</body>
    </html>
  );
}
