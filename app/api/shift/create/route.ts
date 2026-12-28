import { NextRequest } from "next/server";
import algosdk from "algosdk";
import { configured, createFixed, quote, userIpFrom, type Direction } from "@/lib/sideshift";
import { badRequest, fail, json } from "@/lib/apiutil";
import { xchainAddress } from "@/lib/xchain";

export const dynamic = "force-dynamic";

const isEvm = (a: unknown): a is string => typeof a === "string" && /^0x[0-9a-fA-F]{40}$/.test(a);
const isAlgo = (a: unknown): a is string => typeof a === "string" && algosdk.isValidAddress(a);

export async function POST(req: NextRequest) {
  if (!configured()) return json({ error: { code: "NOT_CONFIGURED", message: "Bridge not configured yet" } }, 503);
  let body: { dir?: Direction; amount?: string; evmAddress?: string; algoAddress?: string };
  try {
    body = await req.json();
  } catch {
    return badRequest("invalid JSON");
  }
  const { dir, amount, evmAddress, algoAddress } = body;
  if (dir !== "buy" && dir !== "sell") return badRequest("dir must be buy or sell");
  if (typeof amount !== "string" || !/^\d+(\.\d+)?$/.test(amount) || Number(amount) <= 0) return badRequest("invalid amount");
  if (!isEvm(evmAddress) || !isAlgo(algoAddress)) return badRequest("invalid addresses");
  // The Algorand side must be the xChain account of this EVM wallet, so funds can
  // only ever land on (or refund to) an account the same wallet controls.
  if (xchainAddress(evmAddress) !== algoAddress) return badRequest("Algorand address does not belong to this EVM wallet");

  const ip = userIpFrom(req.headers);
  try {
    const q = await quote(dir, amount, ip);
    const settle = dir === "buy" ? algoAddress : evmAddress;
    const refund = dir === "buy" ? evmAddress : algoAddress;
    const shift = await createFixed(q.id, settle, refund, ip);
    return json(shift, 201);
  } catch (e) {
    return fail(e);
  }
}
