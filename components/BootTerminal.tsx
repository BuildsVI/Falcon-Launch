"use client";

import { useEffect, useMemo, useState } from "react";
import { TOKEN } from "@/lib/config";

const G = "#087f35";
const D = "#5f6368";

export default function BootTerminal() {
  const lines = useMemo(
    () => [
      `> initializing ${TOKEN.name}...`,
      "> chain: algorand ......... OK",
      "> finality: ~3s ........... OK",
      "> post-quantum state proofs (Falcon) ... OK",
      "> ready.",
    ],
    [],
  );
  const total = lines.reduce((n, l) => n + l.length, 0);
  const [typed, setTyped] = useState(0);
  const booted = typed >= total;

  useEffect(() => {
    if (booted) return;
    const iv = setInterval(() => setTyped((t) => Math.min(t + 2, total)), 20);
    return () => clearInterval(iv);
  }, [booted, total]);

  let left = typed;
  const out: { text: string; color: string; cur: boolean }[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (left <= 0 && i > 0) break;
    const take = Math.min(left, lines[i].length);
    left -= take;
    const doneLine = take === lines[i].length;
    const isLast = left <= 0 || i === lines.length - 1;
    out.push({ text: lines[i].slice(0, take), color: i === lines.length - 1 ? G : D, cur: isLast && (!doneLine || i === lines.length - 1) });
    if (!doneLine) break;
  }

  return (
    <section aria-label="boot sequence" className="glass" style={{ display: "flex", flexDirection: "column", borderRadius: 18, overflow: "hidden" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 22px", borderBottom: "1px solid rgba(0,0,0,0.07)", fontSize: 12, color: D }}>
        <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span aria-hidden="true" style={{ display: "flex", gap: 6 }}>
            {[0, 1, 2].map((i) => (
              <span key={i} style={{ width: 10, height: 10, borderRadius: "50%", background: "#d4d7db" }} />
            ))}
          </span>
          session — zsh
        </span>
        {!booted && (
          <button className="link" onClick={() => setTyped(total)} style={{ fontSize: 12, color: D, minHeight: 24 }}>skip</button>
        )}
      </div>
      <div style={{ padding: "16px 22px 20px", minHeight: "8.5em", background: "rgba(255,255,255,0.35)", fontSize: 12.5, lineHeight: 1.7, display: "flex", flexDirection: "column" }}>
        {out.map((l, i) => (
          <div key={i} style={{ whiteSpace: "pre-wrap", color: l.color }}>
            {l.text}
            {l.cur && <span className="blink" style={{ color: G }}>▍</span>}
          </div>
        ))}
      </div>
    </section>
  );
}
