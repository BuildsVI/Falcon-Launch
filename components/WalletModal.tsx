"use client";

import { useState } from "react";
import { useBalance } from "wagmi";
import { mainnet } from "wagmi/chains";
import { useSession } from "@/lib/session";
import { EXPLORER, TOKEN } from "@/lib/config";
import { errMsg, fmt, fromBase, shortAddr } from "@/lib/format";

export function WalletButton({ onOpen }: { onOpen: () => void }) {
  const { session } = useSession();
  return (
    <button className="btn btn-ghost" onClick={onOpen} style={{ minHeight: 40, padding: "0 16px", fontSize: 13, display: "inline-flex", alignItems: "center", gap: 8 }}>
      <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: "50%", background: session ? "#16a34a" : "#c4c7cc" }} />
      {session ? `${session.walletName} · ${session.evmAddress ? shortAddr(session.evmAddress, 6, 4) : shortAddr(session.address)}` : "Connect wallet"}
    </button>
  );
}

export function WalletModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { session, account, evmConnectors, algoWallets, connectEvm, connectAlgo, disconnect } = useSession();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const eth = useBalance({ address: session?.evmAddress, chainId: mainnet.id, query: { enabled: !!session?.evmAddress && open } });
  if (!open) return null;

  const run = async (id: string, fn: () => Promise<void>) => {
    setBusy(id);
    setError(null);
    try {
      await fn();
      onClose();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(null);
    }
  };

  const tokenBal = account && TOKEN.asaId ? account.assets[TOKEN.asaId] : undefined;

  return (
    <div className="modal-bg" onClick={onClose} role="dialog" aria-modal="true" aria-label="wallet">
      <div className="modal glass" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ alignItems: "center" }}>
          <strong style={{ color: "#0a0a0a" }}>{session ? "Wallet" : "Connect a wallet"}</strong>
          <button className="link muted" onClick={onClose} style={{ fontSize: 12 }}>close</button>
        </div>

        {session ? (
          <>
            <div className="box" style={{ padding: 12, display: "flex", flexDirection: "column", gap: 6, fontSize: 12 }}>
              <div className="row"><span className="muted">wallet</span><span>{session.walletName}</span></div>
              {session.evmAddress && (
                <div className="row"><span className="muted">evm</span><span>{shortAddr(session.evmAddress, 6, 4)}</span></div>
              )}
              <div className="row">
                <span className="muted">algorand</span>
                <span style={{ display: "flex", gap: 10 }}>
                  <a href={EXPLORER.account(session.address)} target="_blank" rel="noopener">{shortAddr(session.address, 6, 4)}</a>
                  <button className="link" style={{ fontSize: 12 }} onClick={() => { navigator.clipboard?.writeText(session.address).catch(() => {}); setCopied(true); setTimeout(() => setCopied(false), 1400); }}>{copied ? "copied ✓" : "copy"}</button>
                </span>
              </div>
              {session.evmAddress && <div className="row"><span className="muted">ETH</span><span>{eth.data ? fmt(Number(eth.data.formatted), 5) : "…"}</span></div>}
              <div className="row"><span className="muted">ALGO</span><span>{account ? fmt(account.algo, 4) : "…"}</span></div>
              {TOKEN.asaId > 0 && <div className="row"><span className="muted">${TOKEN.ticker}</span><span>{tokenBal ? fmt(fromBase(tokenBal.amount, TOKEN.decimals), 0) : "0"}</span></div>}
            </div>
            {session.kind === "evm" && (
              <p className="muted" style={{ margin: 0, fontSize: 12 }}>
                Your {session.walletName} address controls this Algorand account (xChain Account). To trade from another wallet, just switch account in {session.walletName} — this page follows it.
              </p>
            )}
            <button className="btn btn-ghost" style={{ minHeight: 44 }} onClick={() => run("disconnect", disconnect)} disabled={!!busy}>
              Disconnect
            </button>
          </>
        ) : (
          <>
            <div style={{ fontSize: 12 }} className="muted">EVM wallet — Rabby, MetaMask, Coinbase… (buy with ETH or ALGO)</div>
            {evmConnectors.map((c) => (
              <button key={c.uid} className="btn btn-ghost wallet-row" disabled={!!busy} onClick={() => run(c.uid, () => connectEvm(c))}>
                <span style={{ display: "flex", alignItems: "center", gap: 10, color: "#0a0a0a" }}>
                  {c.icon ? <img src={c.icon} alt="" /> : null}
                  {c.id === "injected" ? "Browser wallet" : c.name}
                </span>
                <span className="muted" style={{ fontSize: 12 }}>{busy === c.uid ? "approve in wallet…" : "EVM"}</span>
              </button>
            ))}
            <div style={{ fontSize: 12, marginTop: 4 }} className="muted">Algorand wallet</div>
            {algoWallets.map((w) => (
              <button key={w.id} className="btn btn-ghost wallet-row" disabled={!!busy} onClick={() => run(w.id, () => connectAlgo(w.id))}>
                <span style={{ display: "flex", alignItems: "center", gap: 10, color: "#0a0a0a" }}>
                  {w.icon ? <img src={w.icon} alt="" /> : null}
                  {w.name}
                </span>
                <span className="muted" style={{ fontSize: 12 }}>{busy === w.id ? "approve in wallet…" : "Algorand"}</span>
              </button>
            ))}
            <p className="muted" style={{ margin: 0, fontSize: 11 }}>
              On mobile, open this page inside the MetaMask or Rabby app browser, or use Pera.
            </p>
          </>
        )}
        {error && <div className="notice">{error}</div>}
      </div>
    </div>
  );
}
