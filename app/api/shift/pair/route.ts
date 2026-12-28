import { NextRequest } from "next/server";
import { pair, userIpFrom, type Direction } from "@/lib/sideshift";
import { badRequest, fail, json } from "@/lib/apiutil";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const dir = req.nextUrl.searchParams.get("dir") as Direction | null;
  if (dir !== "buy" && dir !== "sell") return badRequest("dir must be buy or sell");
  const amount = Number(req.nextUrl.searchParams.get("amount") || "0");
  try {
    return json(await pair(dir, userIpFrom(req.headers), Number.isFinite(amount) ? amount : undefined));
  } catch (e) {
    return fail(e);
  }
}
