"use client";

import { useQuery } from "@tanstack/react-query";
import { useActivity } from "@/lib/activity";
import { EXPLORER, TOKEN } from "@/lib/config";
import { fmt, shortAddr } from "@/lib/format";

const color = { ok: "#087f35", pending: "#b45309", fail: "#b45309", info: "#5f6368" } as const;

type Item = { id: string; time: number; kind: "buy" | "sell" | "transfer" | "optin"; amount: number; account: string };

export default function ActivityPanel() {
  const { logs } = useActivity();
  const feed = useQuery({
    queryKey: ["activity"],
    queryFn: async (): Promise<Item[]> => {
      const r = await fetch("/api/activity");
      return r.ok ? r.json() : [];
    },
    refetchInterval: 10_000,
    enabled: TOKEN.asaId > 0,
  });
  const trades = (feed.data ?? []).filter((t) => t.kind === "buy" || t.kind === "sell").slice(0, 6);

  return (
    <section aria-label="activity" className="glass" style={{ flex: "1 1 auto", borderRadius: 18, padding: "20px 22px", display: "flex", flexDirection: "column", gap: 12, fontSize: 12 }}>
      <h2 style={{ margin: 0, fontSize: 12, fontWeight: 500, color: "#5f6368", letterSpacing: "0.08em" }}>ACTIVITY</h2>
      <div aria-live="polite" style={{ display: "flex", flexDirection: "column", gap: 4, minHeight: 40 }}>
        {logs.length === 0 && (
          <div style={{ color: "#80868b" }}>
            &gt; no transactions yet<span className="blink">_</span>
          </div>
        )}
        {logs.map((g) => (
          <div key={g.id} style={{ display: "flex", flexWrap: "wrap", gap: "0 8px", color: color[g.status] }}>
            <span>{g.text}</span>
            {g.href && (
              <a href={g.href} target="_blank" rel="noopener" style={{ color: "#2a2a2a" }}>{g.short}</a>
            )}
            <span className={g.status === "pending" ? "blink" : ""}>{g.tail}</span>
          </div>
        ))}
      </div>
      {trades.length > 0 && (
        <>
          <h3 style={{ margin: "6px 0 0", fontSize: 11, fontWeight: 500, color: "#80868b", letterSpacing: "0.08em" }}>LAST TRADES</h3>
          <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
            {trades.map((t) => (
              <a key={t.id} href={EXPLORER.tx(t.id)} target="_blank" rel="noopener" style={{ display: "flex", justifyContent: "space-between", gap: 8, textDecoration: "none", color: t.kind === "buy" ? "#087f35" : "#b45309" }}>
                <span>
                  {t.kind === "buy" ? "buy " : "sell"} {fmt(t.amount, 0)} ${TOKEN.ticker}
                </span>
                <span style={{ color: "#5f6368" }}>
                  {shortAddr(t.account)} · {t.time ? new Date(t.time * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""}
                </span>
              </a>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
