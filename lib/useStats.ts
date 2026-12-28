"use client";

import { useQuery } from "@tanstack/react-query";
import type { Stats } from "./chainstats";

export function useStats() {
  return useQuery({
    queryKey: ["stats"],
    queryFn: async (): Promise<Stats> => {
      const r = await fetch("/api/stats");
      if (!r.ok) throw new Error("stats unavailable");
      return r.json();
    },
    refetchInterval: 20_000,
    staleTime: 10_000,
  });
}

/** Constant-product output for the FALCON/ALGO pool (Tinyman v2, 0.3% fee). */
export function cpOut(amountIn: number, reserveIn: number, reserveOut: number, fee = 0.003): number {
  if (!(amountIn > 0) || !(reserveIn > 0) || !(reserveOut > 0)) return 0;
  const a = amountIn * (1 - fee);
  return (reserveOut * a) / (reserveIn + a);
}
