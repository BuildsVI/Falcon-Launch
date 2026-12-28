import { recentActivity, computeStats } from "@/lib/chainstats";
import { json } from "@/lib/apiutil";

export const dynamic = "force-dynamic";

let pool: string | null = null;
let cache: { at: number; data: unknown } | null = null;

export async function GET() {
  const now = Date.now();
  if (!cache || now - cache.at > 8_000) {
    try {
      if (!pool) pool = (await computeStats()).pool?.address ?? null;
      cache = { at: now, data: await recentActivity(pool) };
    } catch (e) {
      if (!cache) return json([], 200);
    }
  }
  return json(cache!.data, 200, { "cache-control": "public, s-maxage=8, stale-while-revalidate=30" });
}
