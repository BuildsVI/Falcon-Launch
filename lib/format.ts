export function fmt(n: number, maxFrac = 2): string {
  if (!Number.isFinite(n)) return "—";
  return n.toLocaleString("en-US", { maximumFractionDigits: maxFrac });
}

/** Compact USD: $1.2K, $3.4M, tiny prices keep significant digits. */
export function usd(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  if (n === 0) return "$0";
  if (Math.abs(n) < 0.01) return "$" + n.toPrecision(3);
  if (Math.abs(n) >= 1e6) return "$" + (n / 1e6).toFixed(2) + "M";
  if (Math.abs(n) >= 1e3) return "$" + (n / 1e3).toFixed(1) + "K";
  return "$" + n.toFixed(2);
}

export function toBase(amount: string | number, decimals: number): bigint {
  const s = String(amount).trim();
  if (!/^\d*\.?\d*$/.test(s) || s === "" || s === ".") return 0n;
  const [i, f = ""] = s.split(".");
  const frac = (f + "0".repeat(decimals)).slice(0, decimals);
  return BigInt(i || "0") * 10n ** BigInt(decimals) + BigInt(frac || "0");
}

export function fromBase(v: bigint | number, decimals: number): number {
  return Number(v) / 10 ** decimals;
}

export function shortAddr(a: string, head = 4, tail = 4): string {
  if (!a) return "";
  return a.length <= head + tail + 1 ? a : `${a.slice(0, head)}…${a.slice(-tail)}`;
}

export function cleanAmount(v: string): string {
  const s = v.replace(",", ".").replace(/[^0-9.]/g, "");
  const parts = s.split(".");
  return parts.length > 2 ? parts[0] + "." + parts.slice(1).join("") : s;
}

export function errMsg(e: unknown): string {
  if (!e) return "Unknown error";
  const any = e as { shortMessage?: string; message?: string; data?: { message?: string } };
  const m = any.shortMessage || any.data?.message || any.message || String(e);
  if (/user rejected|rejected the request|denied|4001|cancel/i.test(m)) return "Rejected in wallet";
  if (/overspend|below min/i.test(m)) return "Not enough ALGO for fees / minimum balance";
  // Router/pool minimum-output check: the price moved between quote and confirmation.
  if (/logic eval error: (assert failed|err opcode)/i.test(m)) return "Price moved while you were signing. Nothing was spent — try again, or raise max slippage.";
  return m.length > 180 ? m.slice(0, 180) + "…" : m;
}
