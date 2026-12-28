import algosdk from "algosdk";
import { ALGOD_URL, INDEXER_URL } from "./config";

let _algod: algosdk.Algodv2 | null = null;
let _indexer: algosdk.Indexer | null = null;

export function algod(): algosdk.Algodv2 {
  if (!_algod) _algod = new algosdk.Algodv2("", ALGOD_URL, "");
  return _algod;
}

export function indexer(): algosdk.Indexer {
  if (!_indexer) _indexer = new algosdk.Indexer("", INDEXER_URL, "");
  return _indexer;
}

export type AccountSnapshot = {
  address: string;
  exists: boolean;
  algo: number; // whole ALGO
  minBalance: number; // whole ALGO
  spendableAlgo: number; // algo - minBalance - fee buffer, never negative
  assets: Record<number, { amount: bigint; frozen: boolean }>;
};

export async function getAccount(address: string, feeBuffer = 0.05): Promise<AccountSnapshot> {
  try {
    const info = await algod().accountInformation(address).do();
    const assets: AccountSnapshot["assets"] = {};
    for (const h of info.assets ?? []) assets[Number(h.assetId)] = { amount: BigInt(h.amount), frozen: !!h.isFrozen };
    const algo = Number(info.amount) / 1e6;
    const minBalance = Number(info.minBalance) / 1e6;
    return { address, exists: Number(info.amount) > 0, algo, minBalance, spendableAlgo: Math.max(algo - minBalance - feeBuffer, 0), assets };
  } catch {
    return { address, exists: false, algo: 0, minBalance: 0.1, spendableAlgo: 0, assets: {} };
  }
}

export async function waitForConfirmation(txId: string, rounds = 8) {
  return algosdk.waitForConfirmation(algod(), txId, rounds);
}
