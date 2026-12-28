"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "@/lib/session";
import { useActivity } from "@/lib/activity";
import { ASSETS, EXPLORER, TOKEN } from "@/lib/config";
import { cleanAmount, errMsg, fmt, fromBase, toBase } from "@/lib/format";
import { executeSwap, getQuote, impactPct, type Quote } from "@/lib/haystack";
import { cpOut, useStats } from "@/lib/useStats";

const W = "#0a0a0a";
const D = "#5f6368";
const A = "#b45309";

type Side = "buy" | "sell";
type Asset = "ALGO" | "USDC";

export default function SwapPanel({ onConnect }: { onConnect: () => void }) {
  const { session, account, refreshAccount, signing } = useSession();
  const { add, patch } = useActivity();
  const { data: stats } = useStats();
  const [side, setSide] = useState<Side>("buy");
  const [asset, setAsset] = useState<Asset>("ALGO");
  const [amount, setAmount] = useState("");
  const [slip, setSlip] = useState("1.0");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteErr, setQuoteErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<"" | "sign" | "confirm">("");
  const [err, setErr] = useState<string | null>(null);
  const reqId = useRef(0);

  const launched = TOKEN.asaId > 0;
  const tk = `$${TOKEN.ticker}`;
  const assetId = ASSETS[asset];
  const assetDec = 6;
  const fromId = side === "buy" ? assetId : TOKEN.asaId;
  const toId = side === "buy" ? TOKEN.asaId : assetId;
  const fromDec = side === "buy" ? assetDec : TOKEN.decimals;
  const toDec = side === "buy" ? TOKEN.decimals : assetDec;

  const optedIn = !!(account && account.assets[TOKEN.asaId]);
  const balance = useMemo(() => {
    if (!account) return 0;
    if (side === "sell") return fromBase(account.assets[TOKEN.asaId]?.amount ?? 0n, TOKEN.decimals);
    if (asset === "USDC") return fromBase(account.assets[ASSETS.USDC]?.amount ?? 0n, 6);
    return Math.max(account.spendableAlgo - (optedIn ? 0 : 0.1), 0);
  }, [account, side, asset, optedIn]);

  const a = Number(amount);
  const valid = a > 0 && Number.isFinite(a);
  const slippage = Math.min(Math.max(Number(slip) || 1, 0.1), 50);

  // debounce quotes
  useEffect(() => {
    setQuote(null);
    setQuoteErr(null);
    if (!launched || !valid) return;
    const id = ++reqId.current;
    setQuoting(true);
    const t = setTimeout(async () => {
      try {
        const q = await getQuote({ from: fromId, to: toId, amount: toBase(amount, fromDec), address: session?.address });
        if (id === reqId.current) setQuote(q);
      } catch (e) {
        if (id === reqId.current) setQuoteErr(errMsg(e));
      } finally {
        if (id === reqId.current) setQuoting(false);
      }
    }, 650);
    return () => clearTimeout(t);
  }, [amount, fromId, toId, fromDec, valid, launched, session?.address]);

  const out = quote ? fromBase(quote.quote, toDec) : 0;
  const minOut = out * (1 - slippage / 100);

  // impact vs. pool spot price (ALGO pairs), fallback to the router's figure
  const impact = useMemo(() => {
    if (!quote) return null;
    const r = stats?.reserves;
    if (r && asset === "ALGO") {
      const spot = side === "buy" ? r.token / r.algo : r.algo / r.token;
      const eff = out / a;
      if (spot > 0 && eff > 0) return Math.max((1 - eff / spot) * 100, 0);
    }
    return impactPct(quote);
  }, [quote, stats?.reserves, asset, side, out, a]);

  // rate line from reserves (no quote needed)
  const rateText = useMemo(() => {
    const r = stats?.reserves;
    if (!r || !stats?.algoUsd) return "—";
    const perAlgo = r.token / r.algo;
    if (side === "buy") return asset === "ALGO" ? `1 ALGO ≈ ${fmt(perAlgo, 0)} ${tk}` : `1 USDC ≈ ${fmt(perAlgo / stats.algoUsd, 0)} ${tk}`;
    const per1M = (1e6 * r.algo) / r.token;
    return `1M ${tk} ≈ ${asset === "ALGO" ? fmt(per1M, 3) + " ALGO" : fmt(per1M * stats.algoUsd, 3) + " USDC"}`;
  }, [stats, side, asset, tk]);

  const estOut = useMemo(() => {
    if (quote || !valid || asset !== "ALGO" || !stats?.reserves) return null;
    const r = stats.reserves;
    return side === "buy" ? cpOut(a, r.algo, r.token) : cpOut(a, r.token, r.algo);
  }, [quote, valid, asset, stats?.reserves, side, a]);

  async function doSwap() {
    if (!session || !quote) return;
    setErr(null);
    const desc = side === "buy" ? `swap ${fmt(a, 4)} ${asset} → ~${fmt(out, 0)} ${tk}` : `swap ${fmt(a, 0)} ${tk} → ~${fmt(out, 4)} ${asset}`;
    const lid = add({ text: `> ${desc}`, tail: "approve in wallet…", status: "pending" });
    try {
      setBusy("sign");
      // fresh quote right before signing (prices move fast at launch)
      const q = await getQuote({ from: fromId, to: toId, amount: toBase(amount, fromDec), address: session.address });
      setBusy("confirm");
      const res = await executeSwap({ quote: q, address: session.address, signer: session.signer, slippage });
      const txId = res.inputTxId ?? res.txIds[res.txIds.length - 1];
      patch(lid, { text: "> tx", href: EXPLORER.tx(txId), short: `${txId.slice(0, 4)}…${txId.slice(-2)}`, tail: `${desc} · confirmed ✓`, status: "ok" });
      setAmount("");
      setQuote(null);
    } catch (e) {
      const m = errMsg(e);
      setErr(m);
      patch(lid, { tail: `failed ✗ — ${m}`, status: "fail" });
    } finally {
      setBusy("");
      refreshAccount();
    }
  }

  let btn: { label: string; disabled: boolean; act: () => void };
  if (!launched) btn = { label: "Trading opens at launch", disabled: true, act: () => {} };
  else if (busy === "sign" || signing) btn = { label: `Approve in ${session?.walletName ?? "wallet"}…`, disabled: true, act: () => {} };
  else if (busy === "confirm") btn = { label: "Confirming (~3s)…", disabled: true, act: () => {} };
  else if (!session) btn = { label: "> Connect wallet", disabled: false, act: onConnect };
  else if (!valid) btn = { label: "Enter an amount", disabled: true, act: () => {} };
  else if (a > balance + 1e-9) btn = { label: `Insufficient ${side === "buy" ? asset : tk}`, disabled: true, act: () => {} };
  else if (quoting) btn = { label: "Getting best route…", disabled: true, act: () => {} };
  else if (!quote) btn = { label: quoteErr ? "No route — try another amount" : "Enter an amount", disabled: true, act: () => {} };
  else btn = { label: `> ${side === "buy" ? "Buy" : "Sell"} ${tk}`, disabled: false, act: doSwap };

  const segBtn = (on: boolean) => ({ minHeight: 32, padding: "0 10px", fontSize: 12, fontWeight: 600, background: on ? W : "transparent", color: on ? "#fff" : D });
  const AssetPicker = (
    <div role="group" aria-label="asset" style={{ flex: "0 0 auto", display: "flex", gap: 2, padding: 2, border: "1px solid rgba(0,0,0,0.08)", borderRadius: 10 }}>
      {(["ALGO", "USDC"] as Asset[]).map((n) => (
        <button key={n} className="seg" aria-pressed={asset === n} onClick={() => setAsset(n)} style={segBtn(asset === n)}>{n}</button>
      ))}
    </div>
  );

  const noAlgoHint = session?.kind === "evm" && side === "buy" && asset === "ALGO" && account && account.algo < 0.3;

  return (
    <div role="tabpanel" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
      <div role="group" aria-label="side" style={{ display: "flex", gap: 4, padding: 3, border: "1px solid rgba(0,0,0,0.08)", borderRadius: 10, alignSelf: "flex-start" }}>
        {(["buy", "sell"] as Side[]).map((s) => (
          <button key={s} className="seg" aria-pressed={side === s} onClick={() => { setSide(s); setAmount(""); }} style={{ minHeight: 32, padding: "0 18px", fontSize: 13, fontWeight: 600, background: side === s ? W : "transparent", color: side === s ? "#fff" : D }}>
            {s === "buy" ? "Buy" : "Sell"}
          </button>
        ))}
      </div>

      <div className="box" style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 8 }}>
        <div className="row" style={{ fontSize: 12, color: D, gap: 8 }}>
          <label htmlFor="amt">You pay</label>
          <span>
            bal {fmt(balance, side === "sell" ? 0 : 4)} {side === "buy" ? asset : tk}
            <button className="link" onClick={() => setAmount(String(Math.floor(balance * 10 ** (side === "sell" ? 0 : 4)) / 10 ** (side === "sell" ? 0 : 4)))} style={{ fontSize: 12, marginLeft: 6 }}>max</button>
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <input id="amt" className="field" inputMode="decimal" autoComplete="off" placeholder="0.00" value={amount} onChange={(e) => setAmount(cleanAmount(e.target.value))} style={{ flex: "1 1 auto", fontSize: 24, minHeight: 40 }} />
          {side === "buy" ? AssetPicker : <span style={{ flex: "0 0 auto", fontWeight: 600, color: W }}>{tk}</span>}
        </div>
      </div>

      <div aria-hidden="true" style={{ display: "flex", justifyContent: "center", margin: "-8px 0", position: "relative", zIndex: 1 }}>
        <span style={{ width: 28, height: 28, display: "flex", alignItems: "center", justifyContent: "center", border: "1px solid rgba(0,0,0,0.08)", borderRadius: 10, background: "#fff", color: D, fontSize: 12, boxShadow: "0 2px 8px rgba(15,23,42,0.08)" }}>↓</span>
      </div>

      <div className="box" style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ fontSize: 12, color: D }}>You receive (est.)</div>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div aria-live="polite" style={{ flex: "1 1 auto", minWidth: 0, fontSize: 24, minHeight: 40, display: "flex", alignItems: "center", color: quote ? W : "#a3a8ae", overflow: "hidden", textOverflow: "ellipsis" }}>
            {quote ? fmt(out, side === "buy" ? 0 : 4) : estOut ? `~${fmt(estOut, side === "buy" ? 0 : 4)}` : quoting ? "…" : "0.00"}
          </div>
          {side === "buy" ? <span style={{ flex: "0 0 auto", fontWeight: 600, color: W }}>{tk}</span> : AssetPicker}
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12, color: D, padding: "4px 2px" }}>
        <div className="row"><span>Rate</span><span style={{ color: "#2a2a2a" }}>{rateText}</span></div>
        <div className="row"><span>Price impact</span><span style={{ color: impact != null && impact > 3 ? A : "#2a2a2a" }}>{impact == null ? "—" : impact < 0.01 ? "<0.01%" : impact.toFixed(2) + "%"}</span></div>
        <div className="row"><span>Min. received</span><span style={{ color: "#2a2a2a" }}>{quote ? `${fmt(minOut, side === "buy" ? 0 : 4)} ${side === "buy" ? tk : asset}` : "—"}</span></div>
        <div className="row" style={{ alignItems: "center" }}>
          <label htmlFor="slip">Max. slippage</label>
          <span className="box" style={{ display: "flex", alignItems: "center", gap: 2, padding: "2px 8px", color: "#2a2a2a" }}>
            <input id="slip" className="field" inputMode="decimal" value={slip} onChange={(e) => setSlip(cleanAmount(e.target.value))} style={{ width: 36, textAlign: "right", fontSize: 12, minHeight: 24 }} />%
          </span>
        </div>
        <div className="row"><span>Route</span><span style={{ color: "#2a2a2a" }}>Haystack · Tinyman v2</span></div>
      </div>

      {impact != null && impact > 10 && <div className="notice">High price impact ({impact.toFixed(1)}%). Consider a smaller amount.</div>}
      {noAlgoHint && <div className="notice notice-ok">No ALGO on this account yet. Use the “ETH” tab to buy straight from ETH.</div>}
      {session && side === "buy" && !optedIn && launched && <div style={{ fontSize: 11, color: D }}>First buy includes the {tk} opt-in (0.1 ALGO stays reserved in your account).</div>}
      {quoteErr && valid && <div className="notice">{quoteErr}</div>}
      {err && <div className="notice">{err}</div>}

      <button className="btn btn-primary" disabled={btn.disabled} onClick={btn.act} style={{ minHeight: 52, fontSize: 14, letterSpacing: "0.04em" }}>{btn.label}</button>
      <div style={{ fontSize: 11, color: D, textAlign: "center" }}><a href="https://x.com/Rabby_io" target="_blank" rel="noopener noreferrer" style={{ color: "inherit", textDecoration: "underline", textUnderlineOffset: 2 }}>Rabby</a> · <a href="https://x.com/MetaMask" target="_blank" rel="noopener noreferrer" style={{ color: "inherit", textDecoration: "underline", textUnderlineOffset: 2 }}>MetaMask</a> · <a href="https://x.com/PeraAlgoWallet" target="_blank" rel="noopener noreferrer" style={{ color: "inherit", textDecoration: "underline", textUnderlineOffset: 2 }}>Pera</a> · Defly · Lute</div>
    </div>
  );
}
