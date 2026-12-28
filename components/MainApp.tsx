"use client";

import { useState } from "react";
import { HeaderBar, Footer, Shell } from "./Chrome";
import { WalletButton, WalletModal } from "./WalletModal";
import BootTerminal from "./BootTerminal";
import TokenStats from "./TokenStats";
import SwapPanel from "./SwapPanel";
import BridgePanel from "./BridgePanel";
import ActivityPanel from "./ActivityPanel";
import { TOKEN } from "@/lib/config";

const W = "#0a0a0a";
const D = "#5f6368";

export default function MainApp() {
  const [walletOpen, setWalletOpen] = useState(false);
  const [tab, setTab] = useState<"swap" | "eth">("swap");
  const open = () => setWalletOpen(true);

  const tabStyle = (on: boolean) => ({ minHeight: 48, padding: "0 12px", fontSize: 13, borderRadius: 0, color: on ? W : D, boxShadow: `inset 0 -2px 0 ${on ? W : "transparent"}` });

  return (
    <Shell>
      <HeaderBar active="main" right={<WalletButton onOpen={open} />} />
      <main style={{ position: "relative", zIndex: 1, maxWidth: 1120, margin: "0 auto", padding: "clamp(28px, 5vw, 56px) clamp(16px, 3vw, 32px) 48px", display: "flex", flexDirection: "column", gap: 32 }}>
        <section aria-label="intro" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h1 style={{ margin: 0, fontSize: "clamp(48px, 7vw, 84px)", lineHeight: 1, fontWeight: 700, letterSpacing: "-0.04em", color: W }}>{TOKEN.name}</h1>
          <p style={{ margin: 0, fontSize: "clamp(18px, 2.2vw, 22px)", lineHeight: 1.35, color: "#2a2a2a" }}>Ready for the post-quantum era.</p>
        </section>

        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "stretch", gap: 24 }}>
          <div style={{ flex: "1 1 420px", minWidth: 0, display: "flex", flexDirection: "column", gap: 24 }}>
            <BootTerminal />
            <TokenStats />
          </div>
          <div style={{ flex: "1 1 420px", minWidth: 0, display: "flex", flexDirection: "column", gap: 24 }}>
            <section aria-label="trade" className="glass" style={{ borderRadius: 18, display: "flex", flexDirection: "column" }}>
              <div role="tablist" aria-label="mode" style={{ display: "flex", borderBottom: "1px solid rgba(0,0,0,0.07)", padding: "0 8px" }}>
                <button role="tab" className="seg" aria-selected={tab === "swap"} onClick={() => setTab("swap")} style={tabStyle(tab === "swap")}>Swap</button>
                <button role="tab" className="seg" aria-selected={tab === "eth"} onClick={() => setTab("eth")} style={tabStyle(tab === "eth")}>Bridge from ETH</button>
              </div>
              {tab === "swap" ? <SwapPanel onConnect={open} /> : <BridgePanel onConnect={open} />}
            </section>
            <ActivityPanel />
          </div>
        </div>
      </main>
      <Footer />
      <WalletModal open={walletOpen} onClose={() => setWalletOpen(false)} />
    </Shell>
  );
}
