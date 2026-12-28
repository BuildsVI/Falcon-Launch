import "server-only";
import { NextResponse } from "next/server";
import { SideShiftError } from "./sideshift";

export function json(data: unknown, status = 200, headers?: Record<string, string>) {
  return NextResponse.json(data, { status, headers });
}

export function fail(e: unknown) {
  if (e instanceof SideShiftError) {
    return json({ error: { code: e.code, message: e.message, ...(e.extra ?? {}) } }, e.status >= 500 ? 502 : e.status);
  }
  const message = e instanceof Error ? e.message : String(e);
  return json({ error: { code: "INTERNAL", message } }, 500);
}

export function badRequest(message: string) {
  return json({ error: { code: "BAD_REQUEST", message } }, 400);
}
