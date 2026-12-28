// Simulates real Haystack swap groups WITH the platform fee on mainnet (no funds needed).
// Uses TINY (2200000000) as stand-in token. Run: npx tsx scripts/verify-platform-fee.ts
import algosdk from "algosdk";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const ALGOD = "https://mainnet-api.4160.nodely.dev";
const algod = new algosdk.Algodv2("", ALGOD, "");
const idx = new algosdk.Indexer("", "https://mainnet-idx.4160.nodely.dev", "");
const TINY = 2200000000, USDC = 31566704;

// fee receiver for the test: an existing account opted in to USDC
const usdcHolders = await idx.lookupAssetBalances(USDC).currencyGreaterThan(1_000_000).limit(3).do();
const feeAddr = String(usdcHolders.balances[1].address);
process.env.NEXT_PUBLIC_ASA_ID = String(TINY);
process.env.NEXT_PUBLIC_PLATFORM_FEE_ADDRESS = feeAddr;
process.env.NEXT_PUBLIC_PLATFORM_FEE_BPS = "50";

const { getQuote, executeSwap, platformFeeFor, netOut } = await import("../lib/haystack.ts");
const { router } = await import("../lib/haystack.ts");
const { makeXChainSigner, xchainAddress, eip712Digest } = await import("../lib/xchain.ts");

let fails = 0;
const sim = async (blobs: Uint8Array[]) =>
  (await algod.simulateTransactions(new algosdk.modelsv2.SimulateRequest({ txnGroups: [new algosdk.modelsv2.SimulateRequestTransactionGroup({ txns: blobs.map((b) => algosdk.decodeMsgpack(b, algosdk.SignedTransaction)) })], allowEmptySignatures: true, allowUnnamedResources: true })).do()).txnGroups[0];

// Reproduce executeSwap's composition but stop before submit, to simulate.
async function compose(q: any, address: string, signer: algosdk.TransactionSigner, slippage: number) {
  const swap = await router().newSwap({ quote: q, address, signer, slippage });
  const fee = platformFeeFor(q, slippage)!;
  const sp = await algod.getTransactionParams().do();
  const t = fee.assetId === 0
    ? algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender: address, receiver: feeAddr, amount: fee.amount, suggestedParams: sp })
    : algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject({ sender: address, receiver: feeAddr, assetIndex: fee.assetId, amount: fee.amount, suggestedParams: sp });
  const mode = (q.fromASAID ?? 0) === TINY || q.fromASAID === BigInt(TINY) ? "out" : "in";
  if (mode === "in") swap.addTransaction(t);
  await swap.addSwapTransactions();
  if (mode === "out") swap.addTransaction(t);
  const group = swap.buildGroup();
  const signed = await swap.sign();
  return { group, signed, fee };
}
void executeSwap;

// 1) BUY 10 ALGO → TINY from an xChain (MetaMask) account: one EIP-712 signature, fee first
{
  const evm = privateKeyToAccount(generatePrivateKey());
  const addr = xchainAddress(evm.address);
  let calls = 0;
  const signer = makeXChainSigner(evm.address, async (p) => { calls++; return evm.sign({ hash: eip712Digest(p) }); });
  const q = await getQuote({ from: 0, to: TINY, amount: 10_000_000n, address: addr });
  console.log("buy: swapped amount", q.amount?.toString?.() ?? "", "fee", platformFeeFor(q)!.amount.toString(), "µALGO");
  const { group, signed } = await compose(q, addr, signer, 1);
  const first = group[0].txn;
  const ok1 = first.type === "pay" && first.payment?.receiver.toString() === feeAddr && first.payment?.amount === 50_000n;
  console.log(ok1 ? "PASS" : "FAIL", " buy: fee 0.05 ALGO is the first txn of the group"); if (!ok1) fails++;
  console.log(calls === 1 ? "PASS" : "FAIL", ` buy: wallet signature prompts = ${calls}`); if (calls !== 1) fails++;
  const r = await sim(signed);
  const m = r.failureMessage ?? "OK";
  const ok = !/rejected by logic|logic eval/i.test(m) && /overspend|balance/i.test(m);
  console.log(ok ? "PASS" : "FAIL", " buy: group valid, LogicSig accepted (only fails: empty test account) →", m.slice(0, 90)); if (!ok) fails++;
}

// 2) SELL TINY → ALGO and TINY → USDC from a real holder (empty signatures): must fully succeed
const holders = await idx.lookupAssetBalances(TINY).currencyGreaterThan(5_000_000_000).limit(20).do();
for (const to of [0, USDC]) {
  let done = false;
  for (const h of holders.balances) {
    const addr = String(h.address);
    try { const ai = await algod.accountInformation(addr).do(); if (Number(ai.amount) < 2_000_000 || ai.authAddr) continue; } catch { continue; }
    const signer: algosdk.TransactionSigner = async (g, i) => i.map((k) => algosdk.encodeMsgpack(new algosdk.SignedTransaction({ txn: g[k] })));
    const q = await getQuote({ from: TINY, to, amount: 1_000_000_000n, address: addr });
    const { group, signed, fee } = await compose(q, addr, signer, 1);
    const last = group[group.length - 1].txn;
    const lastOk = to === 0 ? last.payment?.receiver.toString() === feeAddr : last.assetTransfer?.receiver.toString() === feeAddr;
    const r = await sim(signed);
    const m = r.failureMessage ?? "OK";
    console.log(lastOk && m === "OK" ? "PASS" : "FAIL", ` sell → ${to ? "USDC" : "ALGO"}: fee ${fee.amount} (0.5% of min out) last in group, simulate: ${m.slice(0, 80)} | net out ${netOut(q)} of ${q.quote}`);
    if (!(lastOk && m === "OK")) fails++;
    done = true; break;
  }
  if (!done) { console.log("SKIP no suitable holder"); }
}
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
