import { NextRequest } from "next/server";
import { configured, permissions, secretInfo, userIpFrom } from "@/lib/sideshift";
import { json } from "@/lib/apiutil";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!configured()) return json({ createShift: false, configured: false });
  try {
    const p = await permissions(userIpFrom(req.headers));
    return json({ ...p, configured: true, secret: secretInfo() });
  } catch (e) {
    return json({ createShift: false, configured: true, secret: secretInfo(), error: String((e as Error).message) });
  }
}
