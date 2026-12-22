import { createTransport, fallback, http, type EIP1193RequestFn, type Transport } from "viem";

/**
 * JSON-RPC endpoints in priority order. A request moves to the next endpoint on any failure except
 * a deterministic one (execution reverted, transaction rejected), so a rate limit (429), a timeout
 * or a TLS reset on one provider is answered by the next.
 */
export interface RpcEndpoints {
  urls: readonly string[];
  /**
   * `eth_getLogs` only, also in priority order. Lets a provider whose plan caps the block range
   * (e.g. Alchemy free tier: 10 blocks) serve everything else.
   */
  logsUrls: readonly string[];
  /**
   * How long one endpoint may take on a read before the next endpoint is asked. Broadcasts and
   * `eth_getLogs` keep the longer default: a broadcast that is slow but accepted must not be re-sent
   * elsewhere, and a wide log range is legitimately slow.
   */
  readTimeoutMs: number;
}

export const DEFAULT_RPC_READ_TIMEOUT_MS = 5_000;
const LONG_TIMEOUT_MS = 10_000;

const BROADCAST_METHODS: ReadonlySet<string> = new Set(["eth_sendRawTransaction", "eth_sendTransaction"]);

export function singleRpcEndpoint(url: string): RpcEndpoints {
  return { urls: [url], logsUrls: [url], readTimeoutMs: DEFAULT_RPC_READ_TIMEOUT_MS };
}

/** Comma-separated http(s) URLs; blanks and duplicates dropped, order kept. */
function urlList(name: string, raw: string | undefined): string[] {
  if (raw === undefined) return [];
  const urls = raw
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
  for (const url of urls) {
    if (!/^https?:\/\//.test(url)) throw new Error(`${name} entries must be http(s) URLs`);
  }
  return [...new Set(urls)];
}

function readTimeout(raw: string | undefined): number {
  const value = raw?.trim();
  if (value === undefined || value.length === 0) return DEFAULT_RPC_READ_TIMEOUT_MS;
  if (!/^\d+$/.test(value) || Number(value) < 500 || Number(value) > 60_000) {
    throw new Error("RPC_READ_TIMEOUT_MS must be an integer between 500 and 60000");
  }
  return Number(value);
}

/**
 * `RPC_URL` first, then `RPC_FALLBACK_URLS`; `RPC_LOGS_URLS` (default: that same list) serves
 * `eth_getLogs`; `RPC_READ_TIMEOUT_MS` bounds each endpoint's turn on a read.
 */
export function parseRpcEndpoints(env: {
  primary: string;
  fallbacks?: string | undefined;
  logs?: string | undefined;
  readTimeoutMs?: string | undefined;
}): RpcEndpoints {
  const urls = [...new Set([...urlList("RPC_URL", env.primary), ...urlList("RPC_FALLBACK_URLS", env.fallbacks)])];
  if (urls.length === 0) throw new Error("RPC_URL must be an http(s) URL");
  const logsUrls = urlList("RPC_LOGS_URLS", env.logs);
  return { urls, logsUrls: logsUrls.length > 0 ? logsUrls : urls, readTimeoutMs: readTimeout(env.readTimeoutMs) };
}

function chainOf(urls: readonly string[], timeout: number): Transport {
  const [first, ...rest] = urls;
  if (first === undefined) throw new Error("At least one RPC URL is required");
  return rest.length === 0
    ? http(first, { timeout })
    : fallback([http(first, { timeout }), ...rest.map((url) => http(url, { timeout }))]);
}

export function rpcTransport(endpoints: RpcEndpoints): Transport {
  const reads = chainOf(endpoints.urls, endpoints.readTimeoutMs);
  const broadcasts = chainOf(endpoints.urls, LONG_TIMEOUT_MS);
  const logs = chainOf(endpoints.logsUrls, LONG_TIMEOUT_MS);
  return (options) => {
    const readRequest = reads(options).request;
    const broadcastRequest = broadcasts(options).request;
    const logsRequest = logs(options).request;
    const request: EIP1193RequestFn = (args, requestOptions) => {
      if (args.method === "eth_getLogs") return logsRequest(args, requestOptions);
      if (BROADCAST_METHODS.has(args.method)) return broadcastRequest(args, requestOptions);
      return readRequest(args, requestOptions);
    };
    return createTransport({ key: "syncnodeRpc", name: "SyncNode RPC", type: "syncnodeRpc", retryCount: 0, request });
  };
}
