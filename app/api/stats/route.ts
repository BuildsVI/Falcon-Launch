import { computeStats, type Stats } from "@/lib/chainstats";
import { json } from "@/lib/apiutil";

export const dynamic = "force-dynamic";

let cache: { at: number; data: Stats } | null = null;
let inflight: Promise<Stats> | null = null;

export async function GET() {
  const now = Date.now();
  if (!cache || now - cache.at > 15_000) {
    inflight ??= computeStats().finally(() => (inflight = null));
    try {
      cache = { at: now, data: await inflight };
    } catch (e) {
      if (!cache) return json({ error: { code: "STATS", message: (e as Error).message } }, 502);
    }
  }
  return json(cache!.data, 200, { "cache-control": "public, s-maxage=15, stale-while-revalidate=60" });
}
