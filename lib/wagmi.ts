import { createConfig, http } from "wagmi";
import { mainnet } from "wagmi/chains";
import { injected } from "@wagmi/core";
import { ETH_RPC_URL } from "./config";

// Injected + EIP-6963 discovery: every installed browser wallet (Rabby, MetaMask,
// Coinbase Wallet, Brave, OKX…) shows up as its own connector. Mobile users open
// the site inside the MetaMask / Rabby in-app browser.
export const wagmiConfig = createConfig({
  chains: [mainnet],
  connectors: [injected({ shimDisconnect: true })],
  multiInjectedProviderDiscovery: true,
  transports: { [mainnet.id]: http(ETH_RPC_URL || undefined) },
  ssr: false,
});

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}
