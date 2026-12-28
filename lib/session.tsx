"use client";

// One "trader" session, whatever wallet the user brought:
//  - kind "evm":  Rabby / MetaMask / any EVM wallet → its xChain Algorand account
//  - kind "algo": Pera / Defly / Lute (native Algorand wallets)
// Switching accounts inside Rabby/MetaMask switches the session instantly.

import algosdk from "algosdk";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useAccount, useConnect, useDisconnect, type Connector } from "wagmi";
import { useWallet } from "@txnlab/use-wallet-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Hex } from "viem";
import { makeXChainSigner, typedDataJson, xchainAddress } from "./xchain";
import { getAccount, type AccountSnapshot } from "./algod";
import { ALGO_FEE_BUFFER } from "./config";

export type Session = {
  kind: "evm" | "algo";
  address: string; // Algorand address used for trading
  evmAddress?: `0x${string}`;
  walletName: string;
  signer: algosdk.TransactionSigner;
};

type Ctx = {
  session: Session | null;
  account: AccountSnapshot | null;
  refreshAccount: () => void;
  connectEvm: (c: Connector) => Promise<void>;
  connectAlgo: (walletId: string) => Promise<void>;
  disconnect: () => Promise<void>;
  evmConnectors: readonly Connector[];
  algoWallets: { id: string; name: string; icon?: string }[];
  /** set while a wallet signature prompt is open */
  signing: boolean;
};

const SessionCtx = createContext<Ctx | null>(null);
const PREF_KEY = "falcon:walletKind";

function readPref(): "evm" | "algo" | null {
  try {
    const v = localStorage.getItem(PREF_KEY);
    return v === "evm" || v === "algo" ? v : null;
  } catch {
    return null;
  }
}
function writePref(v: "evm" | "algo" | null) {
  try {
    if (v) localStorage.setItem(PREF_KEY, v);
    else localStorage.removeItem(PREF_KEY);
  } catch {
    /* storage unavailable */
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const evm = useAccount();
  const { connectors, connectAsync } = useConnect();
  const { disconnectAsync } = useDisconnect();
  const algo = useWallet();
  const [pref, setPref] = useState<"evm" | "algo" | null>(null);
  const [signing, setSigning] = useState(false);

  useEffect(() => setPref(readPref()), []);

  const evmConnectors = useMemo(() => {
    const discovered = connectors.filter((c) => c.id !== "injected");
    return discovered.length ? discovered : connectors;
  }, [connectors]);

  const evmSession = useMemo<Session | null>(() => {
    if (!evm.isConnected || !evm.address || !evm.connector) return null;
    const evmAddress = evm.address.toLowerCase() as `0x${string}`;
    const connector = evm.connector;
    const signPayloadWithWallet = async (payload: Uint8Array): Promise<Hex> => {
      const provider = (await connector.getProvider()) as { request: (a: { method: string; params: unknown[] }) => Promise<unknown> };
      setSigning(true);
      try {
        return (await provider.request({ method: "eth_signTypedData_v4", params: [evm.address, typedDataJson(payload)] })) as Hex;
      } finally {
        setSigning(false);
      }
    };
    return {
      kind: "evm",
      address: xchainAddress(evmAddress),
      evmAddress,
      walletName: connector.name || "EVM wallet",
      signer: makeXChainSigner(evmAddress, signPayloadWithWallet),
    };
  }, [evm.isConnected, evm.address, evm.connector]);

  const algoSession = useMemo<Session | null>(() => {
    if (!algo.activeAddress || !algo.activeWallet) return null;
    const signer = algo.transactionSigner;
    return {
      kind: "algo",
      address: algo.activeAddress,
      walletName: algo.activeWallet.metadata?.name ?? algo.activeWallet.id,
      signer: async (g, idx) => {
        setSigning(true);
        try {
          return await signer(g, idx);
        } finally {
          setSigning(false);
        }
      },
    };
  }, [algo.activeAddress, algo.activeWallet, algo.transactionSigner]);

  const session = useMemo(() => {
    if (pref === "algo" && algoSession) return algoSession;
    if (pref === "evm" && evmSession) return evmSession;
    return evmSession ?? algoSession;
  }, [pref, evmSession, algoSession]);

  const accountQuery = useQuery({
    queryKey: ["account", session?.address],
    queryFn: () => getAccount(session!.address, ALGO_FEE_BUFFER),
    enabled: !!session?.address,
    refetchInterval: 6000,
  });

  const connectEvm = useCallback(
    async (c: Connector) => {
      if (algo.activeWallet) await algo.activeWallet.disconnect().catch(() => {});
      await connectAsync({ connector: c });
      writePref("evm");
      setPref("evm");
    },
    [algo.activeWallet, connectAsync],
  );

  const connectAlgo = useCallback(
    async (walletId: string) => {
      const w = algo.wallets.find((x) => x.id === walletId);
      if (!w) throw new Error("Wallet not available");
      if (evm.isConnected) await disconnectAsync().catch(() => {});
      await w.connect();
      w.setActive();
      writePref("algo");
      setPref("algo");
    },
    [algo.wallets, evm.isConnected, disconnectAsync],
  );

  const disconnect = useCallback(async () => {
    if (session?.kind === "evm") await disconnectAsync().catch(() => {});
    if (session?.kind === "algo") await algo.activeWallet?.disconnect().catch(() => {});
    writePref(null);
    setPref(null);
    qc.removeQueries({ queryKey: ["account"] });
  }, [session?.kind, disconnectAsync, algo.activeWallet, qc]);

  const algoWallets = useMemo(
    () => algo.wallets.map((w) => ({ id: w.id, name: w.metadata?.name ?? w.id, icon: w.metadata?.icon })),
    [algo.wallets],
  );

  const value: Ctx = {
    session,
    account: accountQuery.data ?? null,
    refreshAccount: () => void accountQuery.refetch(),
    connectEvm,
    connectAlgo,
    disconnect,
    evmConnectors,
    algoWallets,
    signing,
  };
  return <SessionCtx.Provider value={value}>{children}</SessionCtx.Provider>;
}

export function useSession(): Ctx {
  const c = useContext(SessionCtx);
  if (!c) throw new Error("useSession outside SessionProvider");
  return c;
}
