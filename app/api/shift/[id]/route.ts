import { NextRequest } from "next/server";
import { configured, getShift } from "@/lib/sideshift";
import { badRequest, fail, json } from "@/lib/apiutil";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!configured()) return json({ error: { code: "NOT_CONFIGURED", message: "Bridge not configured yet" } }, 503);
  const { id } = await ctx.params;
  if (!/^[a-zA-Z0-9]{4,64}$/.test(id)) return badRequest("invalid id");
  try {
    return json(await getShift(id));
  } catch (e) {
    return fail(e);
  }
}
