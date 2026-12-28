// Simulates the /launch LP-burn group (ARC-54) from an existing LP holder, no signatures needed.
// Run: LP=<lp asset id> node --experimental-strip-types scripts/verify-burn.ts
import algosdk from "algosdk";
const LP = Number(process.env.LP || "2201078580");
const BURN = { id: 1257620981, address: "BNFIREKGRXEHCFOEQLTX3PU5SUCMRKDU7WHNBGZA4SXPW42OAHZBP7BPHY" };
const algod = new algosdk.Algodv2("", "https://mainnet-api.4160.nodely.dev", "");
const idx = new algosdk.Indexer("", "https://mainnet-idx.4160.nodely.dev", "");
const bal = await idx.lookupAssetBalances(LP).currencyGreaterThan(1000).limit(5).do();
const holder = bal.balances.find((b) => !b.isFrozen)!;
const sender = String(holder.address);
const amount = BigInt(holder.amount) / 10n;
let optedIn = true;
try { await algod.accountAssetInformation(BURN.address, LP).do(); } catch { optedIn = false; }
if (process.env.FORCE_OPTIN) optedIn = false;
console.log("holder", sender, "burn app opted in:", optedIn);
const sp = await algod.getTransactionParams().do();
const txns: algosdk.Transaction[] = [];
if (!optedIn) {
  txns.push(algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender, receiver: BURN.address, amount: 100_000, suggestedParams: sp }));
  const m = algosdk.ABIMethod.fromSignature("arc54_optIntoASA(asset)void");
  txns.push(algosdk.makeApplicationNoOpTxnFromObject({ sender, appIndex: BURN.id, appArgs: [m.getSelector(), new Uint8Array([0])], foreignAssets: [LP], suggestedParams: { ...sp, flatFee: true, fee: 2000n } }));
}
txns.push(algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject({ sender, receiver: BURN.address, assetIndex: LP, amount, suggestedParams: sp }));
if (txns.length > 1) algosdk.assignGroupID(txns);
const res = await algod.simulateTransactions(new algosdk.modelsv2.SimulateRequest({
  txnGroups: [new algosdk.modelsv2.SimulateRequestTransactionGroup({ txns: txns.map((t) => new algosdk.SignedTransaction({ txn: t })) })],
  allowEmptySignatures: true, allowUnnamedResources: true,
})).do();
console.log("simulate:", res.txnGroups[0].failureMessage ?? "OK — group would succeed");
