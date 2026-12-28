"use client";

// Creator-only console (/launch, enabled with NEXT_PUBLIC_ENABLE_LAUNCH=1).
// Every step builds the exact transaction and asks the creator wallet to sign.
// Nothing here holds keys.

import algosdk from "algosdk";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { HeaderBar, Footer, Shell } from "./Chrome";
import { WalletButton, WalletModal } from "./WalletModal";
import { useSession } from "@/lib/session";
import { algod } from "@/lib/algod";
import { ALLOCATION, BURN_APP, EXPLORER, LINKS, LP_LOCK, TOKEN } from "@/lib/config";
import { avgBlockSeconds, buildLockGroup, buildUnlockTxn, formatLockConfig, parseLockConfig } from "@/lib/lplock";
import { errMsg, fmt, shortAddr } from "@/lib/format";
import { useStats } from "@/lib/useStats";

const LIQUIDITY_USD = Number(process.env.NEXT_PUBLIC_LAUNCH_LIQUIDITY_USD || "1200");

export default function LaunchApp() {
  const { session, account, refreshAccount } = useSession();
  const { data: stats, refetch: refetchStats } = useStats();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; href?: string } | null>(null);
  const [lockMonths, setLockMonths] = useState(12);
  const lockCfg = parseLockConfig(LP_LOCK);

  const enabled = process.env.NEXT_PUBLIC_ENABLE_LAUNCH === "1";
  const created = useQuery({
    queryKey: ["created", session?.address],
    enabled: !!session,
    queryFn: async () => {
      const info = await algod().accountInformation(session!.address).do();
      return (info.createdAssets ?? []).map((a) => ({ id: Number(a.index), unit: a.params?.unitName, name: a.params?.name }));
    },
  });

  const supplyBase = BigInt(TOKEN.totalSupply) * 10n ** BigInt(TOKEN.decimals);
  const poolTokens = (TOKEN.totalSupply * ALLOCATION.pool) / 100;
  const algoForPool = stats?.algoUsd ? LIQUIDITY_USD / stats.algoUsd : null;
  const startPriceUsd = algoForPool && stats?.algoUsd ? (algoForPool * stats.algoUsd) / poolTokens : null;

  async function run(id: string, fn: () => Promise<{ text: string; href?: string }>) {
    setBusy(id);
    setMsg(null);
    try {
      const r = await fn();
      setMsg({ ok: true, ...r });
    } catch (e) {
      setMsg({ ok: false, text: errMsg(e) });
    } finally {
      setBusy(null);
      refreshAccount();
      created.refetch();
      refetchStats();
    }
  }

  const createAsa = () =>
    run("asa", async () => {
      if (!session) throw new Error("Connect the creator wallet");
      const dup = (created.data ?? []).find((a) => a.unit === TOKEN.ticker);
      if (dup) throw new Error(`This wallet already created ${TOKEN.ticker}: ASA ${dup.id}. Not creating a second one.`);
      const sp = await algod().getTransactionParams().do();
      const txn = algosdk.makeAssetCreateTxnWithSuggestedParamsFromObject({
        sender: session.address,
        total: supplyBase,
        decimals: TOKEN.decimals,
        defaultFrozen: false,
        unitName: TOKEN.ticker,
        assetName: TOKEN.name,
        assetURL: LINKS.site,
        // manager / reserve / freeze / clawback intentionally empty → immutable, no freeze, no clawback
        suggestedParams: sp,
      });
      const [blob] = await session.signer([txn], [0]);
      const { txid } = await algod().sendRawTransaction(blob).do();
      const res = await algosdk.waitForConfirmation(algod(), txid, 8);
      const id = Number(res.assetIndex);
      return { text: `ASA created: ${id}. Set NEXT_PUBLIC_ASA_ID=${id} in Vercel and redeploy.`, href: EXPLORER.asset(id) };
    });

  const lockLp = () =>
    run("lock", async () => {
      if (!session) throw new Error("Connect the creator wallet");
      if (!stats?.pool) throw new Error("Pool not found yet (set NEXT_PUBLIC_ASA_ID and create the Tinyman pool first)");
      const lpId = stats.pool.lpAssetId;
      const mine = account?.assets[lpId]?.amount ?? 0n;
      if (mine <= 0n) throw new Error("This wallet holds no LP tokens for the pool");
      const { last, secs } = await avgBlockSeconds(algod(), 5000);
      const unlockRound = last + Math.ceil((lockMonths * 30.44 * 86400) / secs);
      const sp = await algod().getTransactionParams().do();
      const g = buildLockGroup({ owner: session.address, lpAssetId: lpId, lpAmount: mine, unlockRound, sp });
      const ownerSigned = (await session.signer(g.txns, [0, 2])).filter((b): b is Uint8Array => !!b);
      if (ownerSigned.length !== 2) throw new Error("Wallet did not sign both transactions");
      const blobs = [ownerSigned[0], g.lockerSigned[1], ownerSigned[1], g.lockerSigned[3]];
      const { txid } = await algod().sendRawTransaction(blobs).do();
      await algosdk.waitForConfirmation(algod(), txid, 8);
      const eta = new Date(Date.now() + (unlockRound - last) * secs * 1000).toLocaleDateString();
      return {
        text: `LP locked in ${g.locker} until round ${unlockRound} (≈ ${eta}). Now set NEXT_PUBLIC_LP_LOCK=${formatLockConfig(g.config)} in Vercel and redeploy.`,
        href: EXPLORER.account(g.locker),
      };
    });

  const unlockLp = () =>
    run("unlock", async () => {
      if (!lockCfg) throw new Error("NEXT_PUBLIC_LP_LOCK is not set");
      const sp = await algod().getTransactionParams().do();
      if (Number(sp.firstValid) < lockCfg.unlockRound) throw new Error(`Still locked until round ${lockCfg.unlockRound}`);
      const { txid } = await algod().sendRawTransaction(buildUnlockTxn(lockCfg, sp)).do();
      await algosdk.waitForConfirmation(algod(), txid, 8);
      return { text: `Locker ${lockCfg.locker} is controlled by ${lockCfg.owner} again.`, href: EXPLORER.tx(txid) };
    });

  const burnLp = () =>
    run("burn", async () => {
      if (!session) throw new Error("Connect the creator wallet");
      if (!stats?.pool) throw new Error("Pool not found yet (set NEXT_PUBLIC_ASA_ID and create the Tinyman pool first)");
      const lpId = stats.pool.lpAssetId;
      const mine = account?.assets[lpId]?.amount ?? 0n;
      if (mine <= 0n) throw new Error("This wallet holds no LP tokens for the pool");
      const sp = await algod().getTransactionParams().do();
      let appOptedIn = true;
      try {
        await algod().accountAssetInformation(BURN_APP.address, lpId).do();
      } catch {
        appOptedIn = false;
      }
      const txns: algosdk.Transaction[] = [];
      if (!appOptedIn) {
        txns.push(algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender: session.address, receiver: BURN_APP.address, amount: 100_000, suggestedParams: sp }));
        const method = algosdk.ABIMethod.fromSignature("arc54_optIntoASA(asset)void");
        txns.push(
          algosdk.makeApplicationNoOpTxnFromObject({
            sender: session.address,
            appIndex: BURN_APP.id,
            appArgs: [method.getSelector(), new Uint8Array([0])],
            foreignAssets: [lpId],
            suggestedParams: { ...sp, flatFee: true, fee: 2000n },
          }),
        );
      }
      txns.push(algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject({ sender: session.address, receiver: BURN_APP.address, assetIndex: lpId, amount: mine, suggestedParams: sp }));
      if (txns.length > 1) algosdk.assignGroupID(txns);
      const signed = await session.signer(txns, txns.map((_, i) => i));
      const { txid } = await algod().sendRawTransaction(signed).do();
      await algosdk.waitForConfirmation(algod(), txid, 8);
      const last = txns[txns.length - 1].txID();
      return { text: `Burned ${mine.toString()} LP units into the ARC-54 burn app.`, href: EXPLORER.tx(last) };
    });

  if (!enabled) {
    return (
      <Shell>
        <HeaderBar active="main" right={null} />
        <main style={{ position: "relative", zIndex: 1, maxWidth: 720, margin: "0 auto", padding: 32 }}>
          <div className="glass" style={{ borderRadius: 18, padding: 24 }}>Launch console disabled.</div>
        </main>
      </Shell>
    );
  }

  const Step = ({ n, title, children }: { n: number; title: string; children: React.ReactNode }) => (
    <section className="glass" style={{ borderRadius: 18, padding: 20, display: "flex", flexDirection: "column", gap: 10 }}>
      <h2 style={{ margin: 0, fontSize: 14, color: "#0a0a0a" }}>{n}. {title}</h2>
      {children}
    </section>
  );

  const lpPct = stats?.lp?.burnedPct ?? 0;

  return (
    <Shell>
      <HeaderBar active="main" right={<WalletButton onOpen={() => setOpen(true)} />} />
      <main style={{ position: "relative", zIndex: 1, maxWidth: 760, margin: "0 auto", padding: "32px clamp(16px, 3vw, 32px) 48px", display: "flex", flexDirection: "column", gap: 16, fontSize: 13 }}>
        <h1 style={{ margin: 0, fontSize: 28, color: "#0a0a0a" }}>Launch console — ${TOKEN.ticker}</h1>
        <div className="notice">Creator only. Use a fresh Pera wallet for the dev wallet. Every button opens one signature request; read it before approving.</div>
        {session && (
          <div className="box" style={{ padding: 12 }}>
            creator: <a href={EXPLORER.account(session.address)} target="_blank" rel="noopener">{shortAddr(session.address, 8, 6)}</a> · {account ? fmt(account.algo, 3) : "…"} ALGO
          </div>
        )}

        <Step n={1} title="Create the ASA">
          <div className="box" style={{ padding: 12, display: "grid", gridTemplateColumns: "max-content 1fr", gap: "4px 16px" }}>
            <span className="muted">name / unit</span><span>{TOKEN.name} / {TOKEN.ticker}</span>
            <span className="muted">total supply</span><span>{fmt(TOKEN.totalSupply, 0)} (decimals {TOKEN.decimals})</span>
            <span className="muted">url</span><span>{LINKS.site}</span>
            <span className="muted">manager / reserve</span><span>none (immutable)</span>
            <span className="muted">freeze / clawback</span><span>none</span>
          </div>
          {TOKEN.asaId > 0 ? (
            <div className="notice notice-ok">ASA configured: {TOKEN.asaId}</div>
          ) : (
            <button className="btn btn-primary" style={{ minHeight: 48 }} disabled={!session || !!busy} onClick={createAsa}>
              {busy === "asa" ? "Approve in wallet…" : session ? "> Create ASA" : "Connect creator wallet first"}
            </button>
          )}
          {(created.data ?? []).length > 0 && <div className="muted">Assets created by this wallet: {created.data!.map((a) => `${a.unit} (${a.id})`).join(", ")}</div>}
        </Step>

        <Step n={2} title="Set the ASA ID and redeploy">
          <P>In Vercel → Settings → Environment Variables: <code>NEXT_PUBLIC_ASA_ID</code> = the ID from step 1. Redeploy. Steps 3–4 need it.</P>
        </Step>

        <Step n={3} title="Create the Tinyman pool + initial liquidity">
          <P>On <a href="https://app.tinyman.org/" target="_blank" rel="noopener">app.tinyman.org</a> with this same wallet: Pool → Create new pool → ${TOKEN.ticker} (ASA {TOKEN.asaId || "…"}) / ALGO, then add liquidity:</P>
          <div className="box" style={{ padding: 12, display: "grid", gridTemplateColumns: "max-content 1fr", gap: "4px 16px" }}>
            <span className="muted">${TOKEN.ticker}</span><span>{fmt(poolTokens, 0)} ({ALLOCATION.pool}% of supply)</span>
            <span className="muted">ALGO</span><span>{algoForPool ? `${fmt(algoForPool, 0)} ALGO (≈ $${fmt(LIQUIDITY_USD, 0)} at $${fmt(stats!.algoUsd!, 4)})` : "…"}</span>
            <span className="muted">start price</span><span>{startPriceUsd ? `$${startPriceUsd.toPrecision(3)} · FDV ≈ $${fmt(startPriceUsd * TOKEN.totalSupply, 0)}` : "…"}</span>
            <span className="muted">keep in wallet</span><span>{fmt((TOKEN.totalSupply * (ALLOCATION.dev + ALLOCATION.team)) / 100, 0)} (dev {ALLOCATION.dev}% + team {ALLOCATION.team}%)</span>
          </div>
          <P>Status: {stats?.pool ? <span className="ok">pool found · {fmt(stats.reserves?.algo ?? 0, 0)} ALGO / {fmt(stats.reserves?.token ?? 0, 0)} ${TOKEN.ticker}</span> : <span className="warn">no pool yet</span>}</P>
        </Step>

        <Step n={4} title="Lock the LP tokens (time-lock) — or burn them below">
          <P>Moves all LP tokens of this wallet into a new locker account that is rekeyed, in the same atomic group, to a time-lock program. Until the unlock round nobody (including you) can move, close or rekey it. After it, the only allowed action gives the locker back to this wallet.</P>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span className="muted">lock for</span>
            {[6, 12, 18, 24].map((m) => (
              <button key={m} className="btn btn-ghost" style={{ minHeight: 36, padding: "0 12px", fontWeight: lockMonths === m ? 700 : 400 }} onClick={() => setLockMonths(m)}>{m} months</button>
            ))}
          </div>
          {lockCfg ? (
            <P>Configured lock: locker {shortAddr(lockCfg.locker, 6, 4)} · unlock round {lockCfg.unlockRound} · {stats?.lp?.lock ? (stats.lp.lock.verified ? `verified on-chain ✓ · ${fmt(stats.lp.lock.lockedPct, 1)}% of LP` : "NOT verified") : "…"}</P>
          ) : null}
          <button className="btn btn-primary" style={{ minHeight: 48 }} disabled={!session || !stats?.pool || !!busy} onClick={lockLp}>
            {busy === "lock" ? "Approve in wallet…" : `> Lock LP for ${lockMonths} months`}
          </button>
          {lockCfg && (
            <button className="btn btn-ghost" style={{ minHeight: 40 }} disabled={!!busy} onClick={unlockLp}>
              {busy === "unlock" ? "Unlocking…" : "Unlock (only works after the unlock round)"}
            </button>
          )}
        </Step>

        <Step n={4} title="Burn the LP tokens (ARC-54)">
          <P>Sends all LP tokens of this wallet to the ARC-54 burn app {BURN_APP.id}. Irreversible: the liquidity can never be withdrawn.</P>
          <P>Now: {stats?.lp ? `${fmt(lpPct, 2)}% of LP burned` : "—"}</P>
          <button className="btn btn-primary" style={{ minHeight: 48 }} disabled={!session || !stats?.pool || !!busy || lpPct >= 99.9} onClick={burnLp}>
            {busy === "burn" ? "Approve in wallet…" : lpPct >= 99.9 ? "LP burned ✓" : "> Burn LP tokens"}
          </button>
        </Step>

        <Step n={5} title="Team wallets + test buys">
          <P>Send the {ALLOCATION.team}% team share to the team wallets (they must opt in first). Put every team/dev/test wallet in <code>NEXT_PUBLIC_TEAM_WALLETS</code> so the docs list them.</P>
        </Step>

        {msg && (
          <div className={msg.ok ? "notice notice-ok" : "notice"}>
            {msg.text} {msg.href && <a href={msg.href} target="_blank" rel="noopener">view ↗</a>}
          </div>
        )}
      </main>
      <Footer />
      <WalletModal open={open} onClose={() => setOpen(false)} />
    </Shell>
  );
}

function P({ children }: { children: React.ReactNode }) {
  return <p style={{ margin: 0 }}>{children}</p>;
}
