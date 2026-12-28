"use client";

import { useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WagmiProvider } from "wagmi";
import { NetworkConfigBuilder, NetworkId, WalletManager, WalletProvider } from "@txnlab/use-wallet-react";
import { pera } from "@perawallet/use-wallet-pera";
import { defly } from "@txnlab/use-wallet-defly";
import { lute } from "@galaxypay/use-wallet-lute";
import { wagmiConfig } from "@/lib/wagmi";
import { ALGOD_URL, TOKEN } from "@/lib/config";
import { SessionProvider } from "@/lib/session";
import { ActivityProvider } from "@/lib/activity";

export default function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } } }));
  const [manager] = useState(
    () =>
      new WalletManager({
        wallets: [pera(), defly(), lute({ siteName: `${TOKEN.name} terminal` })],
        networks: new NetworkConfigBuilder().mainnet({ algod: { baseServer: ALGOD_URL, token: "", port: "" } }).build(),
        defaultNetwork: NetworkId.MAINNET,
      }),
  );
  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <WalletProvider manager={manager}>
          <SessionProvider>
            <ActivityProvider>{children}</ActivityProvider>
          </SessionProvider>
        </WalletProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
