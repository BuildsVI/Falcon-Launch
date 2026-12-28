// Mainnet simulate checks for the LP time-lock (no funds needed):
//  1. the lock group (fund, opt-in, LP transfer, rekey) is valid
//  2. before the unlock round the program rejects: LP withdrawal, close-out, rekey to owner, rekey to attacker
//  3. from the unlock round it accepts ONLY the rekey-back-to-owner payment
// Run: LP=<lp asset id> node --experimental-strip-types scripts/verify-lplock.ts
import algosdk from "algosdk";
import { buildLockGroup, lockProgram, lockAuthAddress } from "../lib/lplock.ts";

const LP = Number(process.env.LP || "2201078580");
const algod = new algosdk.Algodv2("", "https://mainnet-api.4160.nodely.dev", "");
const idx = new algosdk.Indexer("", "https://mainnet-idx.4160.nodely.dev", "");
const sp = await algod.getTransactionParams().do();
const now = Number((await algod.status().do()).lastRound);

const holders = await idx.lookupAssetBalances(LP).currencyGreaterThan(1000).limit(5).do();
const owner = String(holders.balances[0].address);
const amount = BigInt(holders.balances[0].amount) / 10n;

const sim = async (stxns: algosdk.SignedTransaction[]) =>
  (await algod.simulateTransactions(new algosdk.modelsv2.SimulateRequest({ txnGroups: [new algosdk.modelsv2.SimulateRequestTransactionGroup({ txns: stxns })], allowEmptySignatures: true, allowUnnamedResources: true })).do()).txnGroups[0].failureMessage ?? "OK";
const rejected = (m: string) => /rejected by logic|logic eval error|assert failed/i.test(m);
let fail = 0;
const check = (name: string, ok: boolean, msg: string) => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}  →  ${msg.slice(0, 110)}`); if (!ok) fail++; };

// 1. lock group
const unlockFuture = now + 1_000_000;
const g = buildLockGroup({ owner, lpAssetId: LP, lpAmount: amount, unlockRound: unlockFuture, sp });
const stx = g.txns.map((t, i) => (i === 1 || i === 3 ? algosdk.decodeMsgpack((g.lockerSigned as any)[i], algosdk.SignedTransaction) : new algosdk.SignedTransaction({ txn: t })));
const m1 = await sim(stx);
check("lock group valid", m1 === "OK", m1);
check("rekey target = program address", g.txns[3].rekeyTo?.toString() === lockAuthAddress(owner, unlockFuture), g.authAddr);

// program evaluated directly (escrow form: same logic as the rekeyed locker)
const run = async (unlockRound: number, mk: (from: string) => algosdk.Transaction) => {
  const lsig = new algosdk.LogicSigAccount(lockProgram(owner, unlockRound), []);
  const from = lsig.address().toString();
  const signed = algosdk.signLogicSigTransactionObject(mk(from), lsig).blob;
  return sim([algosdk.decodeMsgpack(signed, algosdk.SignedTransaction)]);
};
const attacker = algosdk.generateAccount().addr.toString();
const axferOut = (from: string) => algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject({ sender: from, receiver: attacker, assetIndex: LP, amount: 1, suggestedParams: sp });
const closeOut = (from: string) => algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender: from, receiver: from, amount: 0, closeRemainderTo: attacker, suggestedParams: sp });
const rekeyTo = (to: string) => (from: string) => algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender: from, receiver: from, amount: 0, rekeyTo: to, suggestedParams: { ...sp, flatFee: true, fee: 1000n } });
const payOut = (from: string) => algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender: from, receiver: attacker, amount: 1000, suggestedParams: sp });
const bigFee = (from: string) => algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender: from, receiver: from, amount: 0, rekeyTo: owner, suggestedParams: { ...sp, flatFee: true, fee: 2_000_000n } });

// 2. locked (unlock in the future)
for (const [n, f] of [["LP withdrawal", axferOut], ["close-out", closeOut], ["ALGO out", payOut], ["rekey to owner (too early)", rekeyTo(owner)], ["rekey to attacker", rekeyTo(attacker)]] as const) {
  const m = await run(unlockFuture, f); check(`locked: ${n} rejected`, rejected(m), m);
}
// 3. unlocked (unlock round already passed)
const past = now - 10;
const okMsg = await run(past, rekeyTo(owner));
check("unlocked: rekey to owner accepted by program", !rejected(okMsg), okMsg);
for (const [n, f] of [["LP withdrawal", axferOut], ["close-out", closeOut], ["ALGO out", payOut], ["rekey to attacker", rekeyTo(attacker)], ["fee drain", bigFee]] as const) {
  const m = await run(past, f); check(`unlocked: ${n} rejected`, rejected(m), m);
}
console.log(fail ? `\n${fail} FAILED` : "\nALL PASS");
process.exit(fail ? 1 : 0);
