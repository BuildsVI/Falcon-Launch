// End-to-end check of the buy path for an EVM wallet, without spending funds:
// Haystack builds a real ALGO→TOKEN swap group (with auto opt-in) for an xChain
// account, our signer signs it with an EVM key, and algod *simulates* it.
// Expected result: LogicSig accepted; the only failure is the empty test account's balance.
// Run: ASA=<id> node --experimental-strip-types scripts/verify-swap-xchain.ts
import algosdk from "algosdk";
import { RouterClient } from "@txnlab/haystack-router";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { eip712Digest, makeXChainSigner, xchainAddress } from "../lib/xchain.ts";

const ASA = Number(process.env.ASA || "2200000000");
const algod = new algosdk.Algodv2("", "https://mainnet-api.4160.nodely.dev", "");
const evm = privateKeyToAccount(generatePrivateKey());
const addr = xchainAddress(evm.address);
const router = new RouterClient({ apiKey: process.env.NEXT_PUBLIC_HAYSTACK_API_KEY!, autoOptIn: true });
const quote = await router.newQuote({ fromASAID: 0, toASAID: ASA, amount: 5_000_000, address: addr, type: "fixed-input" });
console.log("quote out:", quote.quote.toString(), "for 5 ALGO");

let captured: Uint8Array[] = [];
const inner = makeXChainSigner(evm.address, async (p) => evm.sign({ hash: eip712Digest(p) }));
const signer: algosdk.TransactionSigner = async (g, idx) => {
  const r = await inner(g, idx);
  console.log(`group of ${g.length} txns, xChain signs ${idx.length}:`, idx.map((i) => g[i].type).join(","));
  return r;
};
const swap = await router.newSwap({ quote, address: addr, signer, slippage: 1 });
const signed = await swap.sign();
captured = signed;
const req = new algosdk.modelsv2.SimulateRequest({
  txnGroups: [new algosdk.modelsv2.SimulateRequestTransactionGroup({ txns: captured.map((b) => algosdk.decodeMsgpack(b, algosdk.SignedTransaction)) })],
  allowUnnamedResources: true,
});
const res = await algod.simulateTransactions(req).do();
const msg = res.txnGroups[0].failureMessage ?? "(none)";
console.log("simulate:", msg.slice(0, 260));
if (/rejected by logic|logic eval error/i.test(msg)) { console.log("FAIL"); process.exit(1); }
console.log(/overspend|balance/i.test(msg) ? "OK: group well-formed and signed; only fails because the test account has no ALGO" : "CHECK MESSAGE ABOVE");
