"use client";

import { useState } from "react";
import { EXPLORER, TOKEN } from "@/lib/config";
import { fmt, shortAddr, usd } from "@/lib/format";
import { useStats } from "@/lib/useStats";

const G = "#087f35";
const A = "#b45309";
const D = "#5f6368";

export default function TokenStats() {
  const { data: s } = useStats();
  const [copied, setCopied] = useState(false);
  const launched = TOKEN.asaId > 0;

  const stats = [
    { label: "Price", value: s?.priceUsd != null ? usd(s.priceUsd) : "—", sub: "" },
    { label: "Market cap (FDV)", value: usd(s?.fdvUsd), sub: "" },
    { label: "Liquidity", value: usd(s?.liquidityUsd), sub: s?.reserves ? `${fmt(s.reserves.algo, 0)} ALGO pair` : "ALGO pair" },
    { label: "Holders", value: s?.holders != null ? fmt(s.holders, 0) + (s.holders >= 20000 ? "+" : "") : "—", sub: "" },
  ];

  const fcOff = s?.asa ? !s.asa.freeze && !s.asa.clawback : null;
  const mgrOff = s?.asa ? !s.asa.manager : null;

  return (
    <section aria-label="token stats" className="glass" style={{ flex: "1 1 auto", display: "flex", flexDirection: "column", gap: 12, borderRadius: 18, padding: "20px 22px" }}>
      <h2 style={{ margin: 0, fontSize: 12, fontWeight: 500, color: D, letterSpacing: "0.08em" }}>TOKEN</h2>
      <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", borderTop: "1px solid rgba(0,0,0,0.07)" }}>
        {stats.map((x) => (
          <div key={x.label} style={{ padding: "14px 0", borderBottom: "1px solid rgba(0,0,0,0.07)", display: "flex", flexDirection: "column", gap: 2 }}>
            <dt style={{ fontSize: 12, color: D }}>{x.label}</dt>
            <dd style={{ margin: 0, fontSize: 18, color: "#0a0a0a", fontWeight: 500, wordBreak: "break-all" }}>
              {x.value} <span style={{ fontSize: 12, fontWeight: 400, color: D }}>{x.sub}</span>
            </dd>
          </div>
        ))}
      </dl>
      <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 13 }}>
        <div className="row" style={{ flexWrap: "wrap" }}>
          <span className="muted">asa id</span>
          <span style={{ display: "flex", gap: 12, color: "#0a0a0a" }}>
            {launched ? TOKEN.asaId : "pending"}
            {launched && (
              <button className="link" style={{ fontSize: 12 }} onClick={() => { navigator.clipboard?.writeText(String(TOKEN.asaId)).catch(() => {}); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
                {copied ? "copied ✓" : "copy"}
              </button>
            )}
          </span>
        </div>
        <div className="row" style={{ flexWrap: "wrap" }}>
          <span className="muted">freeze / clawback</span>
          <span style={{ color: fcOff === false ? A : "#0a0a0a" }}>{fcOff == null ? "—" : fcOff ? "disabled" : "ENABLED"}</span>
        </div>
        <div className="row" style={{ flexWrap: "wrap" }}>
          <span className="muted">manager</span>
          <span style={{ color: mgrOff === false ? A : "#0a0a0a" }}>{mgrOff == null ? "—" : mgrOff ? "none (immutable)" : shortAddr(s!.asa!.manager!)}</span>
        </div>
        {launched && (
          <a href={EXPLORER.asset(TOKEN.asaId)} target="_blank" rel="noopener" style={{ alignSelf: "flex-start", display: "inline-flex", alignItems: "center", minHeight: 36, color: G, fontSize: 13 }}>
            Verify on allo.info ↗
          </a>
        )}
      </div>
    </section>
  );
}
