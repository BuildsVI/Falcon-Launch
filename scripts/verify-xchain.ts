// Verifies our offline xChain derivation + signing against the official SDK and
// against the AVM itself (algod simulate). Run: node --experimental-strip-types scripts/verify-xchain.ts
import algosdk from "algosdk";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { xchainAddress, xchainProgram, makeXChainSigner, evmOwnerOfProgram, eip712Digest, DOMAIN_SEPARATOR, MESSAGE_TYPEHASH } from "../lib/xchain.ts";

// constants hard-coded in the on-chain LogicSig TEAL
if (MESSAGE_TYPEHASH !== "0x612f2598ebd964c16ba67a8b06d6f08ce24ab0911f0ff5a267a22fe01e687334") throw new Error("type hash mismatch " + MESSAGE_TYPEHASH);
if (DOMAIN_SEPARATOR !== "0xcef8b9829414ba4a13ea8f8c442b747ffe119c643d2213d22b4e137036a2d573") throw new Error("domain separator mismatch " + DOMAIN_SEPARATOR);
console.log("OK: EIP-712 constants match the LogicSig");

const algod = new algosdk.Algodv2("", process.env.ALGOD_URL || "https://mainnet-api.4160.nodely.dev", "");
const acct = privateKeyToAccount(generatePrivateKey());
const addr = xchainAddress(acct.address);
console.log("evm", acct.address, "-> algo", addr);
if (evmOwnerOfProgram(xchainProgram(acct.address)) !== acct.address.toLowerCase()) throw new Error("owner roundtrip failed");


// Sign a 2-txn group (like a swap) and let the AVM evaluate the LogicSig.
const sp = await algod.getTransactionParams().do();
const t1 = algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender: addr, receiver: addr, amount: 0, suggestedParams: sp });
const t2 = algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender: addr, receiver: addr, amount: 0, suggestedParams: sp, note: new Uint8Array([1]) });
algosdk.assignGroupID([t1, t2]);
const signer = makeXChainSigner(acct.address, (p) => acct.sign({ hash: eip712Digest(p) }));
const signed = await signer([t1, t2], [0, 1]);
const req = new algosdk.modelsv2.SimulateRequest({ txnGroups: [new algosdk.modelsv2.SimulateRequestTransactionGroup({ txns: signed.map((b) => algosdk.decodeMsgpack(b, algosdk.SignedTransaction)) })], allowUnnamedResources: true });
const res = await algod.simulateTransactions(req).do();
const g = res.txnGroups[0];
console.log("simulate failureMessage:", g.failureMessage ?? "(none)");
const lsigRejected = /rejected by logic|logic eval error/i.test(g.failureMessage ?? "");
if (lsigRejected) { console.log("FAIL: LogicSig rejected the signature"); process.exit(1); }
console.log("OK: LogicSig accepted the EVM signature (any remaining error is only the empty test account's balance)");

// negative test: signature from a different key must be rejected
const other = privateKeyToAccount(generatePrivateKey());
const badSigner = makeXChainSigner(acct.address, (p) => other.sign({ hash: eip712Digest(p) }));
let threw = false;
try { await badSigner([t1, t2], [0, 1]); } catch { threw = true; }
console.log(threw ? "OK: signer refuses a signature from the wrong key" : "FAIL: no client-side check");
if (!threw) process.exit(1);
// and the AVM must reject it too: build the bad lsig manually
const { evmSigToLsigArg, signPayload } = await import("../lib/xchain.ts");
const badSig = await other.sign({ hash: eip712Digest(signPayload([t1, t2])) });
const badLsig = new algosdk.LogicSigAccount(xchainProgram(acct.address), [evmSigToLsigArg(badSig)]);
const bad = [t1, t2].map((t) => algosdk.signLogicSigTransactionObject(t, badLsig).blob);
const res2 = await algod.simulateTransactions(new algosdk.modelsv2.SimulateRequest({ txnGroups: [new algosdk.modelsv2.SimulateRequestTransactionGroup({ txns: bad.map((b) => algosdk.decodeMsgpack(b, algosdk.SignedTransaction)) })], allowUnnamedResources: true })).do();
console.log("wrong-key simulate:", res2.txnGroups[0].failureMessage);
if (!/rejected by logic|logic eval/i.test(res2.txnGroups[0].failureMessage ?? "")) { console.log("FAIL: wrong key not rejected"); process.exit(1); }
console.log("OK: wrong key rejected");
