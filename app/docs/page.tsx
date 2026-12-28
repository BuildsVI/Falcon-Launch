import Link from "next/link";
import type { ReactNode } from "react";
import { HeaderBar, Footer, Shell } from "@/components/Chrome";
import CopyButton from "@/components/CopyButton";
import { BURN_APP, EXPLORER, TOKEN } from "@/lib/config";

export const metadata = { title: `docs — $${TOKEN.ticker}` };

function Section({ title, warn, children }: { title: string; warn?: boolean; children: ReactNode }) {
  return (
    <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 180px), 1fr))", gap: "6px 24px" }}>
      <h2 style={{ margin: 0, fontSize: 12, fontWeight: 600, letterSpacing: "0.1em", color: warn ? "#b45309" : "#0a0a0a" }}>{title}</h2>
      <div style={{ gridColumn: "span 2", minWidth: 0, display: "flex", flexDirection: "column", gap: 6 }}>{children}</div>
    </section>
  );
}

const P = ({ children, strong }: { children: ReactNode; strong?: boolean }) => <p style={{ margin: 0, color: strong ? "#0a0a0a" : undefined }}>{children}</p>;

export default function DocsPage() {
  const tk = `$${TOKEN.ticker}`;
  const T = TOKEN.ticker.toUpperCase();
  const launched = TOKEN.asaId > 0;
  const asa = launched ? String(TOKEN.asaId) : "announced at launch";
  return (
    <Shell>
      <HeaderBar
        active="docs"
        right={
          <Link href="/" className="btn-ghost" style={{ borderRadius: 10, display: "inline-flex", alignItems: "center", minHeight: 40, padding: "0 16px", fontSize: 13, textDecoration: "none" }}>
            Buy {tk} →
          </Link>
        }
      />
      <div style={{ position: "relative", zIndex: 1, maxWidth: 820, margin: "0 auto", padding: "clamp(24px, 5vw, 56px) clamp(12px, 3vw, 32px) 48px", lineHeight: 1.65 }}>
        <div className="glass" style={{ borderRadius: 18, padding: "clamp(20px, 4vw, 40px)", display: "flex", flexDirection: "column", gap: 32 }}>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "4px 16px", color: "#5f6368", fontSize: 12, paddingBottom: 12, borderBottom: "1px solid rgba(0,0,0,0.07)" }}>
            <span>{T}(1)</span>
            <span>Algorand Memecoin Manual</span>
            <span>{T}(1)</span>
          </div>
          <main style={{ display: "flex", flexDirection: "column", gap: 32 }}>
            <Section title="NAME">
              <P strong>{TOKEN.name} ({tk})</P>
              <P>ASA ID {asa} · supply 1,000,000,000 · liquidity locked.</P>
            </Section>

            <Section title="HOW TO BUY">
              <P><span style={{ color: "#0a0a0a" }}>With MetaMask / Rabby (ETH):</span> connect → ETH tab → enter ETH → approve. Your ETH is exchanged to ALGO and lands on the Algorand account your EVM wallet controls; then you sign the swap to {tk}. Two approvals.</P>
              <P><span style={{ color: "#0a0a0a" }}>With ALGO or USDC:</span> connect (Rabby, MetaMask, Pera, Defly or Lute) → Swap → buy.</P>
            </Section>

            <Section title="WHAT IS OPT-IN">
              <P>Algorand accounts must accept a token before receiving it. Your first buy includes the opt-in automatically; it keeps 0.1 ALGO as minimum balance, refunded if you opt out later.</P>
            </Section>

            <Section title="WHY ALGORAND / POST-QUANTUM">
              <P>Algorand signs its State Proofs with Falcon, a NIST-selected post-quantum signature scheme, protecting chain history against future quantum computers.</P>
              <P>It executed its first post-quantum mainnet transaction in 2025 and is rolling out native post-quantum accounts.</P>
            </Section>

            <Section title="RISKS" warn>
              <P>Volatility · low liquidity · bridge risk · smart-contract risk.</P>
            </Section>

            <Section title="CONTRACTS & LINKS">
              <div style={{ display: "grid", gridTemplateColumns: "minmax(80px, max-content) minmax(0, 1fr)", gap: "6px 20px" }}>
                <span style={{ color: "#5f6368" }}>ASA ID</span>
                <span style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "4px 12px", color: "#0a0a0a", wordBreak: "break-all" }}>
                  {asa} {launched && <CopyButton text={String(TOKEN.asaId)} />}
                </span>
                <span style={{ color: "#5f6368" }}>Pool</span>
                <a href="https://app.tinyman.org/" target="_blank" rel="noopener">Tinyman v2 · {tk}/ALGO ↗</a>
                <span style={{ color: "#5f6368" }}>LP burn</span>
                <a href={EXPLORER.account(BURN_APP.address)} target="_blank" rel="noopener" style={{ wordBreak: "break-all" }}>ARC-54 burn app {BURN_APP.id} ↗</a>
                <span style={{ color: "#5f6368" }}>Explorer</span>
                {launched ? (
                  <a href={EXPLORER.asset(TOKEN.asaId)} target="_blank" rel="noopener" style={{ wordBreak: "break-all" }}>allo.info/asset/{TOKEN.asaId} ↗</a>
                ) : (
                  <span>—</span>
                )}
              </div>
            </Section>
          </main>
          <footer style={{ display: "flex", flexDirection: "column", gap: 10, borderTop: "1px solid rgba(0,0,0,0.07)", paddingTop: 14 }}>
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "4px 16px", color: "#5f6368", fontSize: 12 }}>
              <span>{TOKEN.name} 1.0</span>
              <span>December 2026</span>
              <span>{T}(1)</span>
            </div>
          </footer>
        </div>
      </div>
      <Footer />
    </Shell>
  );
}
