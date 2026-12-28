"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useBalance } from "wagmi";
import { mainnet } from "wagmi/chains";
import { useQuery } from "@tanstack/react-query";
import { useSession } from "@/lib/session";
import { useActivity } from "@/lib/activity";
import { EXPLORER, TOKEN } from "@/lib/config";
import { cleanAmount, errMsg, fmt, fromBase } from "@/lib/format";
import { cpOut, useStats } from "@/lib/useStats";
import {
  createShift,
  fetchPair,
  fetchPermissions,
  fetchShift,
  loadFlow,
  phaseOf,
  saveFlow,
  sendAlgoDeposit,
  sendEthDeposit,
  swapAlgoToToken,
  swapTokenToAlgo,
  waitEth,
  type Flow,
} from "@/lib/bridge";

const G = "#087f35";
const A = "#b45309";
const D = "#5f6368";
const W = "#0a0a0a";
const ETH_GAS_RESERVE = 0.003;
const ALGO_KEPT = 0.25; // min balance + opt-in + fees kept on the Algorand side for a buy
const SLIPPAGE = 2; // % for the automatic swap leg

type StepState = "idle" | "pending" | "done" | "fail";

export default function BridgePanel({ onConnect }: { onConnect: () => void }) {
  const { session, account, refreshAccount, signing } = useSession();
  const { add } = useActivity();
  const { data: stats } = useStats();
  const [dir, setDir] = useState<"buy" | "sell">("buy");
  const [input, setInput] = useState("");
  const [flow, setFlowState] = useState<Flow | null>(null);
  const [running, setRunning] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const autoSwapRef = useRef<string | null>(null);

  const evm = session?.kind === "evm" ? session.evmAddress : undefined;
  const launched = TOKEN.asaId > 0;
  const tk = `$${TOKEN.ticker}`;

  const perms = useQuery({ queryKey: ["ss-perms"], queryFn: fetchPermissions, staleTime: 10 * 60_000, retry: 0 });
  const ethBal = useBalance({ address: evm as `0x${string}` | undefined, chainId: mainnet.id, query: { enabled: !!evm, refetchInterval: 15_000 } });

  const amountNum = Number(input);
  const valid = amountNum > 0 && Number.isFinite(amountNum);
  const [debounced, setDebounced] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(valid ? amountNum : 0), 500);
    return () => clearTimeout(t);
  }, [amountNum, valid]);

  // estimate amount for the pair endpoint (it expects the deposit amount)
  const pairAmount = useMemo(() => {
    if (!debounced) return 0;
    if (dir === "buy") return debounced;
    const r = stats?.reserves;
    return r ? cpOut(debounced, r.token, r.algo) : 0;
  }, [debounced, dir, stats?.reserves]);

  const pair = useQuery({
    queryKey: ["ss-pair", dir, pairAmount ? Number(pairAmount.toPrecision(3)) : 0],
    queryFn: () => fetchPair(dir, pairAmount || undefined),
    staleTime: 30_000,
    retry: 0,
  });

  const est = useMemo(() => {
    const r = stats?.reserves;
    const rate = Number(pair.data?.rate ?? 0);
    if (!valid || !r || !rate) return null;
    if (dir === "buy") {
      const algo = amountNum * rate;
      const tokens = cpOut(Math.max(algo - ALGO_KEPT, 0), r.algo, r.token);
      return { algo, out: tokens, outLabel: tk };
    }
    const algo = cpOut(amountNum, r.token, r.algo);
    return { algo, out: algo * rate, outLabel: "ETH" };
  }, [stats?.reserves, pair.data?.rate, valid, amountNum, dir, tk]);

  const min = Number(pair.data?.min ?? 0);
  const max = Number(pair.data?.max ?? 0);
  const depositSide = dir === "buy" ? amountNum : est?.algo ?? 0;
  const belowMin = valid && min > 0 && depositSide > 0 && depositSide < min;
  const aboveMax = valid && max > 0 && depositSide > max;

  // ---------- persistence ----------
  const setFlow = useCallback((f: Flow | null) => {
    setFlowState(f);
    if (f) saveFlow(f);
  }, []);
  const update = useCallback(
    (p: Partial<Flow>) => {
      setFlowState((prev) => {
        if (!prev) return prev;
        const next = { ...prev, ...p };
        saveFlow(next);
        return next;
      });
    },
    [],
  );

  useEffect(() => {
    setErr(null);
    if (!evm) return setFlowState(null);
    let f = loadFlow(evm);
    // interrupted before anything irreversible happened → forget it
    if (f && ((f.dir === "buy" && f.step === "creating" && !f.shift) || (f.dir === "sell" && f.step === "swap" && !f.swapTx))) {
      saveFlow(null, evm);
      f = null;
    }
    setFlowState(f);
    if (f) setDir(f.dir);
  }, [evm]);

  // ---------- poll SideShift while it works ----------
  useEffect(() => {
    if (!flow || flow.step !== "shifting" || !flow.shift) return;
    let stop = false;
    const tick = async () => {
      try {
        const s = await fetchShift(flow.shift!.id);
        if (stop) return;
        const ph = phaseOf(s.status);
        const shift = { ...flow.shift!, status: s.status, depositHash: s.depositHash, settleHash: s.settleHash, settleAmount: s.settleAmount ?? flow.shift!.settleAmount, issue: s.issue };
        if (ph === "settled") {
          add({ text: `> sideshift settled: ${fmt(Number(shift.settleAmount), 6)} ${flow.dir === "buy" ? "ALGO" : "ETH"}`, tail: "✓", status: "ok" });
          refreshAccount();
          update({ shift, step: flow.dir === "buy" ? "swap" : "done" });
        } else if (ph === "refund") {
          update({ shift, step: "refunded", error: s.issue ? `Refund: ${s.issue}` : "SideShift refunded the deposit" });
        } else if (ph === "expired") {
          update({ shift, step: "failed", error: "The quote expired before a deposit arrived. Nothing was exchanged." });
        } else {
          update({ shift });
        }
      } catch {
        /* transient — keep polling */
      }
    };
    tick();
    const iv = setInterval(tick, 5000);
    return () => {
      stop = true;
      clearInterval(iv);
    };
  }, [flow?.step, flow?.shift?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- actions ----------
  const guard = async (fn: () => Promise<void>) => {
    setErr(null);
    setRunning(true);
    try {
      await fn();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setRunning(false);
      refreshAccount();
      ethBal.refetch();
    }
  };

  const startBuy = () =>
    guard(async () => {
      if (!session || !evm) throw new Error("Connect an EVM wallet");
      const f: Flow = { v: 1, dir: "buy", evm, algo: session.address, createdAt: Date.now(), input, step: "creating" };
      setFlow(f);
      add({ text: `> buy with ${fmt(amountNum, 5)} ETH · started`, status: "info" });
      const shift = await createShift("buy", input, evm, session.address).catch((e) => {
        setFlow(null);
        saveFlow(null, evm);
        throw e;
      });
      const withShift: Flow = { ...f, shift, step: "deposit" };
      setFlow(withShift);
      await depositEth(withShift);
    });

  const depositEth = async (f: Flow) => {
    const hash = await sendEthDeposit(f.evm, f.shift!);
    add({ text: "> eth tx", href: EXPLORER.ethTx(hash), short: `${hash.slice(0, 6)}…${hash.slice(-4)}`, tail: "sent to SideShift · pending…", status: "pending" });
    const next: Flow = { ...f, ethTx: hash, step: "shifting" };
    setFlow(next);
    waitEth(hash).catch(() => {});
  };

  const runBuySwap = useCallback(
    async (f: Flow) => {
      if (!session || session.address !== f.algo) throw new Error("Switch back to the wallet that started this order");
      const received = Number(f.shift?.settleAmount ?? 0);
      const res = await swapAlgoToToken(f.algo, session.signer, received, SLIPPAGE);
      const tx = res.inputTxId ?? res.txIds[res.txIds.length - 1];
      add({ text: "> tx", href: EXPLORER.tx(tx), short: `${tx.slice(0, 4)}…${tx.slice(-2)}`, tail: `${fmt(res.algoIn, 3)} ALGO → ~${fmt(res.tokensOut, 0)} ${tk} ✓`, status: "ok" });
      update({ step: "done", swapTx: tx, tokensOut: res.tokensOut });
    },
    [session, add, update, tk],
  );

  // auto-prompt the swap once ALGO has arrived (user still has to approve it)
  useEffect(() => {
    if (!flow || flow.dir !== "buy" || flow.step !== "swap" || !flow.shift || running) return;
    if (autoSwapRef.current === flow.shift.id || !session || session.address !== flow.algo) return;
    autoSwapRef.current = flow.shift.id;
    guard(() => runBuySwap(flow));
  }, [flow, session, running]); // eslint-disable-line react-hooks/exhaustive-deps

  const startSell = () =>
    guard(async () => {
      if (!session || !evm) throw new Error("Connect an EVM wallet");
      const f: Flow = { v: 1, dir: "sell", evm, algo: session.address, createdAt: Date.now(), input, step: "swap" };
      setFlow(f);
      add({ text: `> sell ${fmt(amountNum, 0)} ${tk} for ETH · started`, status: "info" });
      const res = await swapTokenToAlgo(session.address, session.signer, input, SLIPPAGE).catch((e) => {
        setFlow(null);
        saveFlow(null, evm);
        throw e;
      });
      const tx = res.inputTxId ?? res.txIds[res.txIds.length - 1];
      add({ text: "> tx", href: EXPLORER.tx(tx), short: `${tx.slice(0, 4)}…${tx.slice(-2)}`, tail: `${tk} → ${fmt(res.algoReceived, 3)} ALGO ✓`, status: "ok" });
      const next: Flow = { ...f, swapTx: tx, algoFromSwap: res.algoReceived, step: "creating" };
      setFlow(next);
      await sellDeposit(next);
    });

  const sellDeposit = async (f: Flow) => {
    if (!session) throw new Error("Connect your wallet");
    const algoAmt = Math.floor((f.algoFromSwap ?? 0) * 1e6) / 1e6;
    if (min && algoAmt < min) throw new Error(`SideShift minimum is ${min} ALGO. Your ${fmt(algoAmt, 3)} ALGO stay in your Algorand account (Swap tab to use them).`);
    let cur = f;
    if (!cur.shift) {
      const shift = await createShift("sell", algoAmt.toFixed(6), f.evm, f.algo);
      cur = { ...f, shift, step: "deposit" };
      setFlow(cur);
    }
    const tx = await sendAlgoDeposit(f.algo, session.signer, cur.shift!);
    add({ text: "> tx", href: EXPLORER.tx(tx), short: `${tx.slice(0, 4)}…${tx.slice(-2)}`, tail: `${cur.shift!.depositAmount} ALGO → SideShift · pending…`, status: "pending" });
    setFlow({ ...cur, algoDepositTx: tx, step: "shifting" });
  };

  const resume = () =>
    guard(async () => {
      if (!flow) return;
      if (flow.dir === "buy") {
        if (flow.step === "deposit" && flow.shift) {
          // only send if SideShift still has no deposit for this order
          const s = await fetchShift(flow.shift.id);
          if (phaseOf(s.status) === "waiting" && Date.parse(flow.shift.expiresAt) > Date.now() + 60_000) return depositEth(flow);
          if (phaseOf(s.status) === "waiting") return update({ step: "failed", error: "The quote expired before the ETH was sent. Nothing was exchanged." });
          return update({ step: "shifting" });
        }
        if (flow.step === "swap") return runBuySwap(flow);
      } else {
        if (flow.step === "creating" || flow.step === "deposit") {
          if (flow.shift) {
            const s = await fetchShift(flow.shift.id);
            if (phaseOf(s.status) !== "waiting") return update({ step: "shifting" });
            if (Date.parse(flow.shift.expiresAt) < Date.now() + 30_000) {
              update({ shift: undefined, step: "creating" });
              return sellDeposit({ ...flow, shift: undefined });
            }
          }
          return sellDeposit(flow);
        }
      }
    });

  const reset = () => {
    if (evm) saveFlow(null, evm);
    setFlowState(null);
    setErr(null);
    setInput("");
    autoSwapRef.current = null;
  };

  // ---------- view ----------
  if (!session) {
    return (
      <Wrap>
        <p style={{ margin: 0, fontSize: 13 }}>Buy {tk} straight from ETH on Ethereum with Rabby, MetaMask or any EVM wallet — no Algorand wallet needed.</p>
        <button className="btn btn-primary" onClick={onConnect} style={{ minHeight: 52 }}>{"> Connect wallet"}</button>
      </Wrap>
    );
  }
  if (session.kind !== "evm") {
    return (
      <Wrap>
        <div className="notice notice-ok">You&apos;re connected with {session.walletName}. ETH payments need an EVM wallet (Rabby, MetaMask…). With ALGO or USDC, use the Swap tab.</div>
      </Wrap>
    );
  }

  const active = flow && !["done", "failed", "refunded"].includes(flow.step) ? flow : null;
  const steps = stepModel(flow, dir, tk);
  const ethAvail = Math.max(Number(ethBal.data?.formatted ?? 0) - ETH_GAS_RESERVE, 0);
  const tokenBal = account ? fromBase(account.assets[TOKEN.asaId]?.amount ?? 0n, TOKEN.decimals) : 0;
  const inputMax = dir === "buy" ? ethAvail : tokenBal;

  let btn: { label: string; disabled: boolean; act: () => void };
  if (!launched) btn = { label: "Opens at launch", disabled: true, act: () => {} };
  else if (perms.data && !perms.data.configured) btn = { label: "ETH route not enabled yet", disabled: true, act: () => {} };
  else if (perms.data && !perms.data.createShift) btn = { label: "Not available in your region", disabled: true, act: () => {} };
  else if (running || signing) btn = { label: signing ? `Approve in ${session.walletName}…` : "Working…", disabled: true, act: () => {} };
  else if (flow?.step === "done") btn = { label: "✓ Done — new order", disabled: false, act: reset };
  else if (flow && ["failed", "refunded"].includes(flow.step)) btn = { label: "Start a new order", disabled: false, act: reset };
  else if (active?.step === "shifting") btn = { label: "SideShift is processing… (you can close this tab)", disabled: true, act: () => {} };
  else if (active?.step === "creating" && active.dir === "buy") btn = { label: "Preparing order…", disabled: true, act: () => {} };
  else if (active) btn = { label: active.dir === "buy" && active.step === "swap" ? `> Sign swap ALGO → ${tk}` : "> Resume order", disabled: false, act: resume };
  else if (!valid) btn = { label: "Enter an amount", disabled: true, act: () => {} };
  else if (amountNum > inputMax + 1e-12) btn = { label: `Insufficient ${dir === "buy" ? "ETH (keep some for gas)" : tk}`, disabled: true, act: () => {} };
  else if (belowMin) btn = { label: `Minimum ${dir === "buy" ? fmt(min, 5) + " ETH" : "≈" + fmt(min, 2) + " ALGO worth"}`, disabled: true, act: () => {} };
  else if (aboveMax) btn = { label: "Amount above route maximum", disabled: true, act: () => {} };
  else btn = { label: dir === "buy" ? `> Buy ${tk} with ETH` : `> Sell ${tk} for ETH`, disabled: false, act: dir === "buy" ? startBuy : startSell };

  return (
    <Wrap>
      <div role="group" aria-label="direction" style={{ display: "flex", gap: 4, padding: 3, border: "1px solid rgba(0,0,0,0.08)", borderRadius: 10, alignSelf: "flex-start" }}>
        {(["buy", "sell"] as const).map((d) => (
          <button key={d} className="seg" disabled={!!active} aria-pressed={dir === d} onClick={() => { setDir(d); setInput(""); }} style={{ minHeight: 32, padding: "0 14px", fontSize: 13, fontWeight: 600, background: dir === d ? W : "transparent", color: dir === d ? "#fff" : D }}>
            {d === "buy" ? "Buy with ETH" : "Sell for ETH"}
          </button>
        ))}
      </div>

      {!active && flow?.step !== "done" && (
        <div className="box" style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 8 }}>
          <div className="row" style={{ fontSize: 12, color: D }}>
            <label htmlFor="eth">{dir === "buy" ? "You send (Ethereum)" : "You sell"}</label>
            <span>
              bal {dir === "buy" ? fmt(Number(ethBal.data?.formatted ?? 0), 5) + " ETH" : fmt(tokenBal, 0) + " " + tk}
              <button className="link" style={{ fontSize: 12, marginLeft: 6 }} onClick={() => setInput(String(Math.floor(inputMax * (dir === "buy" ? 1e5 : 1)) / (dir === "buy" ? 1e5 : 1)))}>max</button>
            </span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <input id="eth" className="field" inputMode="decimal" autoComplete="off" placeholder="0.00" value={input} onChange={(e) => setInput(cleanAmount(e.target.value))} style={{ flex: "1 1 auto", fontSize: 24, minHeight: 40 }} />
            <span style={{ flex: "0 0 auto", fontWeight: 600, color: W }}>{dir === "buy" ? "ETH" : tk}</span>
          </div>
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12, color: D, padding: "4px 2px" }}>
        <div className="row"><span>You receive (est.)</span><span style={{ color: W, fontSize: 14 }}>{est ? `~${fmt(est.out, dir === "buy" ? 0 : 5)} ${est.outLabel}` : "—"}</span></div>
        <div className="row"><span>Via</span><span style={{ color: "#2a2a2a" }}>{est ? `~${fmt(est.algo, 2)} ALGO` : "—"}</span></div>
        <div className="row"><span>Route</span><span style={{ color: "#2a2a2a" }}>{dir === "buy" ? "SideShift · Haystack · Tinyman" : "Tinyman · Haystack · SideShift"}</span></div>
      </div>

      <ol aria-label="steps" style={{ listStyle: "none", margin: 0, padding: "14px 0 2px", borderTop: "1px solid rgba(0,0,0,0.07)", display: "flex", flexDirection: "column", gap: 14 }}>
        {steps.map((st, i) => {
          const color = st.state === "done" ? G : st.state === "idle" ? "#c4c7cc" : A;
          return (
            <li key={i} style={{ display: "flex", gap: 12 }}>
              <span className={st.state === "pending" ? "blink" : ""} style={{ flex: "0 0 auto", width: 24, height: 24, display: "flex", alignItems: "center", justifyContent: "center", border: `1px solid ${color}`, borderRadius: 7, fontSize: 12, color, background: st.state === "done" ? "rgba(22,163,74,0.12)" : "transparent" }}>
                {st.state === "done" ? "✓" : st.state === "fail" ? "✗" : st.state === "pending" ? "…" : String(i + 1)}
              </span>
              <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0, fontSize: 13 }}>
                <span style={{ color: st.state === "idle" ? D : W }}>{st.title}</span>
                {st.note && <span style={{ fontSize: 12, color: st.state === "fail" ? A : D }}>{st.note}</span>}
                {st.links.length > 0 && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "2px 12px", fontSize: 12 }}>
                    {st.links.map((l) => (
                      <a key={l.href} href={l.href} target="_blank" rel="noopener" style={{ color: G }}>{l.label} ↗</a>
                    ))}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {flow?.error && <div className="notice">{flow.error}</div>}
      {err && <div className="notice">{err}</div>}

      <button className="btn btn-primary" disabled={btn.disabled} onClick={btn.act} style={{ minHeight: 52, fontSize: 14, letterSpacing: "0.04em" }}>{btn.label}</button>
    </Wrap>
  );
}

function Wrap({ children }: { children: React.ReactNode }) {
  return <div role="tabpanel" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>{children}</div>;
}

type StepView = { title: string; state: StepState; note?: string; links: { label: string; href: string }[] };

function stepModel(f: Flow | null, dir: "buy" | "sell", tk: string): StepView[] {
  const s = f?.shift;
  const shiftLink = s ? [{ label: `sideshift ${s.id}`, href: EXPLORER.shift(s.id) }] : [];
  const failed = f?.step === "failed" || f?.step === "refunded";
  if ((f?.dir ?? dir) === "buy") {
    const st = f?.step ?? "idle";
    const after = (x: string[]) => x.includes(st);
    return [
      {
        title: "Send ETH (one approval in your wallet)",
        state: !f ? "idle" : f.ethTx ? "done" : failed ? "fail" : "pending",
        note: s ? `${s.depositAmount} ETH → SideShift` : undefined,
        links: f?.ethTx ? [{ label: `eth ${f.ethTx.slice(0, 6)}…${f.ethTx.slice(-4)}`, href: EXPLORER.ethTx(f.ethTx) }] : [],
      },
      {
        title: "SideShift: ETH → ALGO to your Algorand account",
        state: !f || !f.ethTx ? "idle" : after(["swap", "done"]) ? "done" : failed ? "fail" : "pending",
        note: s && f?.ethTx ? (after(["swap", "done"]) ? `${s.settleAmount} ALGO arrived` : `status: ${s.status ?? "waiting"} · ~${s.settleAmount} ALGO`) : undefined,
        links: f?.ethTx ? shiftLink : [],
      },
      {
        title: `ALGO → ${tk} (one signature)`,
        state: st === "done" ? "done" : st === "swap" ? "pending" : "idle",
        note: st === "done" && f?.tokensOut ? `+${fmt(f.tokensOut, 0)} ${tk} in your account` : st === "swap" ? "approve the swap in your wallet" : undefined,
        links: f?.swapTx ? [{ label: `swap ${f.swapTx.slice(0, 4)}…`, href: EXPLORER.tx(f.swapTx) }] : [],
      },
    ];
  }
  const st = f?.step ?? "idle";
  return [
    {
      title: `${tk} → ALGO (one signature)`,
      state: !f ? "idle" : f.swapTx ? "done" : failed ? "fail" : "pending",
      note: f?.algoFromSwap ? `${fmt(f.algoFromSwap, 3)} ALGO` : undefined,
      links: f?.swapTx ? [{ label: `swap ${f.swapTx.slice(0, 4)}…`, href: EXPLORER.tx(f.swapTx) }] : [],
    },
    {
      title: "Send ALGO to SideShift (one signature)",
      state: !f?.swapTx ? "idle" : f.algoDepositTx ? "done" : failed ? "fail" : "pending",
      note: s ? `${s.depositAmount} ALGO` : undefined,
      links: f?.algoDepositTx ? [{ label: `tx ${f.algoDepositTx.slice(0, 4)}…`, href: EXPLORER.tx(f.algoDepositTx) }] : [],
    },
    {
      title: "SideShift: ALGO → ETH to your wallet",
      state: st === "done" ? "done" : st === "shifting" ? "pending" : failed && f?.algoDepositTx ? "fail" : "idle",
      note: s && f?.algoDepositTx ? (st === "done" ? `${s.settleAmount} ETH sent` : `status: ${s.status ?? "waiting"} · ~${s.settleAmount} ETH`) : undefined,
      links: f?.algoDepositTx ? [...shiftLink, ...(s?.settleHash ? [{ label: "eth payout", href: EXPLORER.ethTx(s.settleHash) }] : [])] : [],
    },
  ];
}
