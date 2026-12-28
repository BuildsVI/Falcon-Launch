# $FALCON — terminal swap site

Next.js app for **Falcon ($FALCON)**, a memecoin on Algorand mainnet. Users trade from the wallet they already have:

- **Rabby / MetaMask / any EVM wallet** — through Algorand **xChain Accounts**: the EVM address controls a deterministic Algorand account; every Algorand transaction is approved with one EIP-712 signature and verified on-chain by a LogicSig.
- **Pera / Defly / Lute** — native Algorand wallets via use-wallet v5.

Flows:

| Tab | Flow | Signatures |
|---|---|---|
| Swap | ALGO/USDC ⇄ FALCON (Haystack Router → Tinyman v2), opt-in included | 1 |
| ETH → Buy | ETH → SideShift → ALGO on the user's xChain account → FALCON | 2 (ETH send + swap) |
| ETH → Sell | FALCON → ALGO → SideShift → ETH to the user's EVM wallet | 2 |

ETH orders are persisted per EVM address and resume after a reload. Switching account in the EVM wallet switches the session.

Env vars: **[.env.example](.env.example)**.

## Structure

```
app/                 pages (/, /docs, /launch) + API routes
  api/shift/*        SideShift proxy (server-side secret, x-user-ip)
  api/stats          price, FDV, liquidity, holders, LP-burn, ASA roles (on-chain, cached 15s)
  api/activity       recent pool trades (indexer)
components/          UI ported from design/*.dc.html
lib/xchain.ts        xChain LogicSig: address derivation, EIP-712 payload, signer
lib/session.tsx      unified wallet session (EVM xChain | native Algorand)
lib/haystack.ts      quotes + swap execution
lib/bridge.ts        ETH ⇄ FALCON order state machine
lib/chainstats.ts    on-chain stats (Tinyman pool reserves, ARC-54 burn, indexer)
scripts/             mainnet checks (no funds needed)
design/              original design files (spec)
```

## Checks

```bash
npm run verify:xchain        # derivation + EIP-712 constants vs the on-chain LogicSig, AVM simulate (valid sig accepted, wrong key rejected)
ASA=<id> npm run verify:swap # Haystack swap group (with opt-in) signed by an xChain account, simulated on mainnet
npm run typecheck && npm run build
```

## Third parties

Haystack Router (TxnLab), Tinyman v2, SideShift.ai (custodial for the minutes an ETH ⇄ ALGO order takes; may restrict regions), Nodely public nodes, ARC-54 burn app.
