import "server-only";
import { poolUtils, SupportedNetwork } from "@tinymanorg/tinyman-js-sdk";
import { algod, indexer } from "./algod";
import { ASSETS, BURN_APP, LP_LOCK, TEAM_WALLETS, TOKEN } from "./config";
import { avgBlockSeconds, lockAuthAddress, parseLockConfig } from "./lplock";

const NETWORK = "mainnet" as SupportedNetwork;

export type Stats = {
  updatedAt: number;
  algoUsd: number | null;
  launched: boolean;
  priceAlgo: number | null;
  priceUsd: number | null;
  fdvUsd: number | null;
  liquidityUsd: number | null;
  reserves: { algo: number; token: number } | null;
  pool: { address: string; lpAssetId: number } | null;
  lp: {
    issued: number;
    burned: number;
    burnedPct: number;
    /** time-lock (only if NEXT_PUBLIC_LP_LOCK is set and verified on-chain) */
    lock: { locker: string; locked: number; lockedPct: number; verified: boolean; unlockRound: number; unlockEtaMs: number | null; currentRound: number } | null;
  } | null;
  asa: { total: number; decimals: number; manager: string | null; freeze: string | null; clawback: string | null; reserve: string | null } | null;
  holders: number | null;
  team: { label: string; address: string; balance: number | null }[];
};

const ZERO = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAY5HFKQ";
const addrOrNull = (a: unknown) => {
  const s = a ? String(a) : "";
  return s && s !== ZERO ? s : null;
};

async function poolFor(asset1: number, asset2: number) {
  const a1 = Math.max(asset1, asset2);
  const a2 = Math.min(asset1, asset2);
  const info = await poolUtils.v2.getPoolInfo({ client: algod(), network: NETWORK, asset1ID: a1, asset2ID: a2 });
  if (!info || info.status !== "ready" || !info.poolTokenID) return null;
  const r = await poolUtils.v2.getPoolReserves(algod(), info);
  return { info, reserves: r, asset1: a1, asset2: a2 };
}

export async function algoUsd(): Promise<number | null> {
  try {
    const p = await poolFor(ASSETS.USDC, ASSETS.ALGO);
    if (!p) return null;
    // asset1 = USDC (6 dec), asset2 = ALGO (6 dec)
    return Number(p.reserves.asset1) / Number(p.reserves.asset2);
  } catch {
    return null;
  }
}

async function holderCount(asaId: number): Promise<number | null> {
  try {
    let count = 0;
    let next: string | undefined;
    for (let page = 0; page < 20; page++) {
      let q = indexer().lookupAssetBalances(asaId).currencyGreaterThan(0).limit(1000);
      if (next) q = q.nextToken(next);
      const r = await q.do();
      count += r.balances.length;
      next = r.nextToken;
      if (!next || r.balances.length === 0) break;
    }
    return count;
  } catch {
    return null;
  }
}

async function assetBalance(address: string, assetId: number): Promise<number | null> {
  try {
    const r = await algod().accountAssetInformation(address, assetId).do();
    return Number(r.assetHolding?.amount ?? 0);
  } catch {
    return null;
  }
}

export async function computeStats(): Promise<Stats> {
  const usd = await algoUsd();
  const base: Stats = {
    updatedAt: Date.now(),
    algoUsd: usd,
    launched: TOKEN.asaId > 0,
    priceAlgo: null,
    priceUsd: null,
    fdvUsd: null,
    liquidityUsd: null,
    reserves: null,
    pool: null,
    lp: null,
    asa: null,
    holders: null,
    team: TEAM_WALLETS.map((w) => ({ ...w, balance: null })),
  };
  if (TOKEN.asaId <= 0) return base;

  const dec = 10 ** TOKEN.decimals;
  const [asaRes, poolRes, holders, team] = await Promise.all([
    algod().getAssetByID(TOKEN.asaId).do().catch(() => null),
    poolFor(TOKEN.asaId, ASSETS.ALGO).catch(() => null),
    holderCount(TOKEN.asaId),
    Promise.all(TEAM_WALLETS.map(async (w) => ({ ...w, balance: ((await assetBalance(w.address, TOKEN.asaId)) ?? NaN) / dec }))),
  ]);

  if (asaRes?.params) {
    const p = asaRes.params;
    base.asa = {
      total: Number(p.total) / 10 ** Number(p.decimals),
      decimals: Number(p.decimals),
      manager: addrOrNull(p.manager),
      freeze: addrOrNull(p.freeze),
      clawback: addrOrNull(p.clawback),
      reserve: addrOrNull(p.reserve),
    };
  }
  base.holders = holders;
  base.team = team.map((t) => ({ ...t, balance: Number.isFinite(t.balance) ? t.balance : null }));

  if (poolRes) {
    // asset1 = FALCON (higher id), asset2 = ALGO (0)
    const token = Number(poolRes.reserves.asset1) / dec;
    const algo = Number(poolRes.reserves.asset2) / 1e6;
    const lpId = Number(poolRes.info.poolTokenID);
    base.pool = { address: String(poolRes.info.account.address()), lpAssetId: lpId };
    base.reserves = { algo, token };
    if (token > 0 && algo > 0) {
      base.priceAlgo = algo / token;
      if (usd) {
        base.priceUsd = base.priceAlgo * usd;
        base.fdvUsd = base.priceUsd * TOKEN.totalSupply;
        base.liquidityUsd = algo * usd * 2;
      }
    }
    const issued = Number(poolRes.reserves.issuedLiquidity);
    const burned = (await assetBalance(BURN_APP.address, lpId)) ?? 0;
    base.lp = { issued, burned, burnedPct: issued > 0 ? (burned / issued) * 100 : 0, lock: await lockStatus(lpId, issued) };
  }
  return base;
}

export type ActivityItem = { id: string; round: number; time: number; kind: "buy" | "sell" | "transfer" | "optin"; amount: number; account: string };

export async function recentActivity(poolAddress: string | null, limit = 12): Promise<ActivityItem[]> {
  if (TOKEN.asaId <= 0) return [];
  // The indexer returns oldest first, so query a recent window (widening if quiet) and sort newest first.
  const last = Number((await algod().status().do()).lastRound);
  let txns: any[] = [];
  for (const window of [2_000, 30_000, 300_000]) {
    let q = indexer().searchForTransactions().assetID(TOKEN.asaId).txType("axfer").minRound(Math.max(last - window, 0)).limit(1000);
    if (poolAddress) q = q.address(poolAddress);
    txns = (await q.do()).transactions;
    if (txns.length >= limit) break;
  }
  txns.sort((a, b) => Number(b.confirmedRound ?? 0) - Number(a.confirmedRound ?? 0) || Number(b.intraRoundOffset ?? 0) - Number(a.intraRoundOffset ?? 0));
  const dec = 10 ** TOKEN.decimals;
  const out: ActivityItem[] = [];
  // swaps move the token in inner transactions (router / pool app calls) → flatten
  const flat = (t: any): any[] => [t, ...((t.innerTxns ?? []) as any[]).flatMap(flat)];
  for (const root of txns) {
    for (const t of flat(root)) {
      const x = t.assetTransferTransaction;
      if (!x || Number(x.assetId) !== TOKEN.asaId) continue;
      const sender = String(t.sender);
      const receiver = String(x.receiver);
      const amount = Number(x.amount) / dec;
      let kind: ActivityItem["kind"] = "transfer";
      if (amount === 0 && sender === receiver) kind = "optin";
      else if (poolAddress && sender === poolAddress) kind = "buy";
      else if (poolAddress && receiver === poolAddress) kind = "sell";
      else continue;
      out.push({ id: String(root.id), round: Number(root.confirmedRound ?? 0), time: Number(root.roundTime ?? 0), kind, amount, account: kind === "buy" ? receiver : sender });
    }
    if (out.length >= limit) break;
  }
  return out;
}

/** Verifies the LP time-lock on-chain: the locker must be rekeyed to the exact lock program. */
async function lockStatus(lpId: number, issued: number): Promise<NonNullable<Stats["lp"]>["lock"]> {
  const cfg = parseLockConfig(LP_LOCK);
  if (!cfg) return null;
  try {
    const [info, blocks] = await Promise.all([algod().accountInformation(cfg.locker).do(), avgBlockSeconds(algod(), 2000)]);
    const holding = (info.assets ?? []).find((a) => Number(a.assetId) === lpId);
    const locked = Number(holding?.amount ?? 0);
    const verified = !!info.authAddr && String(info.authAddr) === lockAuthAddress(cfg.owner, cfg.unlockRound);
    const remaining = cfg.unlockRound - blocks.last;
    return {
      locker: cfg.locker,
      locked,
      lockedPct: issued > 0 ? (locked / issued) * 100 : 0,
      verified,
      unlockRound: cfg.unlockRound,
      unlockEtaMs: remaining > 0 ? Date.now() + remaining * blocks.secs * 1000 : null,
      currentRound: blocks.last,
    };
  } catch {
    return null;
  }
}
