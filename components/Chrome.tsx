// Shared page chrome: background, header shell, footer. Server-safe (no hooks).
import type { ReactNode } from "react";
import Link from "next/link";
import { EXPLORER, TOKEN } from "@/lib/config";

const BG_LINES = [
  "> initializing falcon...",
  "chain: algorand ...... OK",
  "8F3K2QZL7XM4 confirmed ✓",
  "> falcon-1024 :: verify",
  "state_proof round 52104377",
  "> ready_",
  "XQ7KL4MA · D3FL9QZE · LUT3",
];

export function Background() {
  return (
    <div aria-hidden="true" style={{ position: "absolute", inset: 0, zIndex: 0, pointerEvents: "none", overflow: "hidden", background: "#f3f4f5" }}>
      <div style={{ position: "absolute", top: -60, left: -40, right: -40, display: "flex", flexDirection: "column", gap: 10, fontSize: "clamp(64px, 9vw, 128px)", lineHeight: 1.15, fontWeight: 700, letterSpacing: "-0.02em", color: "#0a0a0a", opacity: 0.11, filter: "blur(7px)" }}>
        {[...BG_LINES, ...BG_LINES].map((l, i) => (
          <div key={i} style={{ whiteSpace: "nowrap" }}>{l}</div>
        ))}
      </div>
      <div style={{ position: "absolute", top: "18%", right: -140, width: 520, height: 520, borderRadius: "50%", background: "#1a1a1a", opacity: 0.14, filter: "blur(90px)" }} />
      <div style={{ position: "absolute", bottom: -180, left: -120, width: 600, height: 600, borderRadius: "50%", background: "#1a1a1a", opacity: 0.1, filter: "blur(110px)" }} />
    </div>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  return (
    <div style={{ position: "relative", minHeight: "100vh", overflow: "hidden" }}>
      <Background />
      {children}
    </div>
  );
}

export function HeaderBar({ active, right }: { active: "main" | "docs"; right: ReactNode }) {
  const navStyle = (on: boolean) => ({
    display: "inline-flex",
    alignItems: "center",
    minHeight: 44,
    color: on ? "#0a0a0a" : "#5f6368",
    textDecoration: "none",
    boxShadow: on ? "inset 0 -2px 0 #0a0a0a" : "none",
  });
  return (
    <header className="glass" style={{ position: "relative", zIndex: 2, borderWidth: "0 0 1px 0", borderRadius: 0 }}>
      <div style={{ maxWidth: 1120, margin: "0 auto", padding: "12px clamp(16px, 3vw, 32px)", display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "12px 24px" }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px 32px" }}>
          <Link href="/" style={{ display: "flex", alignItems: "center", gap: 10, textDecoration: "none", color: "#0a0a0a" }}>
            <span aria-hidden="true" style={{ display: "inline-block", width: 10, height: 18, background: "#0a0a0a" }} />
            <span style={{ fontWeight: 700, fontSize: 15, letterSpacing: "0.02em" }}>${TOKEN.ticker}</span>
          </Link>
          <nav aria-label="pages" style={{ display: "flex", gap: 20, fontSize: 13 }}>
            <Link href="/" aria-current={active === "main" ? "page" : undefined} style={navStyle(active === "main")}>main</Link>
            <Link href="/docs" aria-current={active === "docs" ? "page" : undefined} style={navStyle(active === "docs")}>docs</Link>
          </nav>
        </div>
        {right}
      </div>
    </header>
  );
}

export function Footer() {
  const explorer = TOKEN.asaId > 0 ? EXPLORER.asset(TOKEN.asaId) : "https://allo.info/";
  return (
    <footer style={{ position: "relative", zIndex: 1, borderTop: "1px solid rgba(0,0,0,0.07)" }}>
      <div style={{ maxWidth: 1120, margin: "0 auto", padding: "20px clamp(16px, 3vw, 32px) 32px", display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "12px 24px", fontSize: 12 }}>
        <span style={{ fontWeight: 700, color: "#0a0a0a" }}>${TOKEN.ticker}</span>
        <nav aria-label="links" style={{ display: "flex", flexWrap: "wrap", gap: "4px 20px" }}>
          <a href="https://app.tinyman.org/" target="_blank" rel="noopener" style={{ color: "#5f6368" }}>Tinyman pool</a>
          <a href={explorer} target="_blank" rel="noopener" style={{ color: "#5f6368" }}>Explorer</a>
        </nav>
      </div>
    </footer>
  );
}
