// Central configuration. Everything public is read from NEXT_PUBLIC_* env vars
// so the same build can be pointed at the real ASA once it exists.

const env = (v: string | undefined, d: string) => (v && v.trim() !== "" ? v.trim() : d);

export const TOKEN = {
  name: env(process.env.NEXT_PUBLIC_TOKEN_NAME, "Falcon"),
  ticker: env(process.env.NEXT_PUBLIC_TICKER, "FALCON"),
  decimals: Number(env(process.env.NEXT_PUBLIC_DECIMALS, "6")),
  /** 0 until the ASA is created. Trading is disabled while 0. */
  asaId: Number(env(process.env.NEXT_PUBLIC_ASA_ID, "0")),
  totalSupply: 1_000_000_000,
};

export const LAUNCHED = TOKEN.asaId > 0;

/** Supply split (percent of total supply). */
export const ALLOCATION = {
  pool: Number(env(process.env.NEXT_PUBLIC_ALLOC_POOL, "95")),
  dev: Number(env(process.env.NEXT_PUBLIC_ALLOC_DEV, "3")),
  team: Number(env(process.env.NEXT_PUBLIC_ALLOC_TEAM, "2")),
};

/** "label:ADDRESS,label:ADDRESS" — published team / dev / test wallets. */
export const TEAM_WALLETS: { label: string; address: string }[] = env(process.env.NEXT_PUBLIC_TEAM_WALLETS, "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean)
  .map((s) => {
    const i = s.indexOf(":");
    return i > 0 ? { label: s.slice(0, i).trim(), address: s.slice(i + 1).trim() } : { label: "team", address: s };
  });

export const ALGOD_URL = env(process.env.NEXT_PUBLIC_ALGOD_URL, "https://mainnet-api.4160.nodely.dev");
export const INDEXER_URL = env(process.env.NEXT_PUBLIC_INDEXER_URL, "https://mainnet-idx.4160.nodely.dev");

export const HAYSTACK = {
  apiKey: env(process.env.NEXT_PUBLIC_HAYSTACK_API_KEY, process.env.NEXT_PUBLIC_HAYSTACK_API_KEY!),
  /** Earns 25% of the router fee. Leave empty to disable. */
  referrer: env(process.env.NEXT_PUBLIC_HAYSTACK_REFERRER, ""),
  feeBps: Number(env(process.env.NEXT_PUBLIC_HAYSTACK_FEE_BPS, "15")),
};

/** Platform fee on swaps made on this site (sent to the fee wallet in the same signed group). */
export const PLATFORM_FEE = {
  address: env(process.env.NEXT_PUBLIC_PLATFORM_FEE_ADDRESS, "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAY5HFKQ"),
  /** 50 = 0.5%. 0 disables. Capped at 100 (1%). */
  bps: Math.min(Math.max(Number(env(process.env.NEXT_PUBLIC_PLATFORM_FEE_BPS, "50")) || 0, 0), 100),
  /** Also charge it on the Algorand leg of the ETH bridge flows (SideShift commission applies there anyway). */
  onBridge: env(process.env.NEXT_PUBLIC_PLATFORM_FEE_ON_BRIDGE, "0") === "1",
};

/** LP time-lock: "LOCKER_ADDRESS:OWNER_ADDRESS:UNLOCK_ROUND" (set after locking from /launch). */
export const LP_LOCK = env(process.env.NEXT_PUBLIC_LP_LOCK, "");

export const ETH_RPC_URL = env(process.env.NEXT_PUBLIC_ETH_RPC_URL, "");

export const LINKS = {
  x: env(process.env.NEXT_PUBLIC_X_URL, "https://x.com/"),
  telegram: env(process.env.NEXT_PUBLIC_TELEGRAM_URL, "https://t.me/"),
  site: env(process.env.NEXT_PUBLIC_SITE_URL, "https://falcon.example"),
};

export const ASSETS = {
  ALGO: 0,
  USDC: 31566704,
} as const;

/** ARC-54 burn app (mainnet). Anything sent to its address can never leave. */
export const BURN_APP = {
  id: 1257620981,
  address: "BNFIREKGRXEHCFOEQLTX3PU5SUCMRKDU7WHNBGZA4SXPW42OAHZBP7BPHY",
};

/** Tinyman v2 validator app (mainnet) and the ALGO/USDC pool used for the ALGO price. */
export const TINYMAN_V2_APP_ID = 1002541853;

export const EXPLORER = {
  tx: (id: string) => `https://allo.info/tx/${id}`,
  asset: (id: number) => `https://allo.info/asset/${id}`,
  account: (a: string) => `https://allo.info/account/${a}`,
  ethTx: (h: string) => `https://etherscan.io/tx/${h}`,
  shift: (id: string) => `https://sideshift.ai/orders/${id}`,
};

/** ALGO kept untouched on every account: base min balance headroom + fees. */
export const ALGO_FEE_BUFFER = 0.05;
