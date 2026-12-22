import { createPublicClient } from "viem";
import { sepolia } from "viem/chains";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { DEFAULT_RPC_READ_TIMEOUT_MS, parseRpcEndpoints, rpcTransport, type RpcEndpoints } from "../src/rpc.js";

const PRIMARY = "https://primary.example/rpc";
const FALLBACK = "https://fallback.example/rpc";
const LOGS = "https://logs.example/rpc";
const SPENDER = "0xC6Dcb35A2C97d5c9c8eCbB97eA9Fed5f6bD639D3" as const;
const SIGNED_TX = "0x02f86c0180843b9aca00843b9aca0082520894c6dcb35a2c97d5c9c8ecbb97ea9fed5f6bd639d38080c001a0" as const;

describe("parseRpcEndpoints", () => {
  it("should put RPC_URL first, then the fallbacks in order, without duplicates or blanks", () => {
    expect(parseRpcEndpoints({ primary: PRIMARY, fallbacks: ` ${FALLBACK}, ,${PRIMARY},${LOGS}` })).toEqual({
      urls: [PRIMARY, FALLBACK, LOGS],
      logsUrls: [PRIMARY, FALLBACK, LOGS],
      readTimeoutMs: DEFAULT_RPC_READ_TIMEOUT_MS,
    });
  });

  it("should route eth_getLogs to RPC_LOGS_URLS when it is set", () => {
    expect(parseRpcEndpoints({ primary: PRIMARY, fallbacks: FALLBACK, logs: `${LOGS},${FALLBACK}` })).toMatchObject({
      urls: [PRIMARY, FALLBACK],
      logsUrls: [LOGS, FALLBACK],
    });
  });

  it("should use the main list for eth_getLogs when RPC_LOGS_URLS is unset or blank", () => {
    expect(parseRpcEndpoints({ primary: PRIMARY, logs: " , " })).toMatchObject({ urls: [PRIMARY], logsUrls: [PRIMARY] });
  });

  it("should reject entries that are not http(s) URLs", () => {
    expect(() => parseRpcEndpoints({ primary: "wss://primary.example" })).toThrow("RPC_URL");
    expect(() => parseRpcEndpoints({ primary: PRIMARY, fallbacks: "infura" })).toThrow("RPC_FALLBACK_URLS");
    expect(() => parseRpcEndpoints({ primary: PRIMARY, logs: "ftp://logs.example" })).toThrow("RPC_LOGS_URLS");
    expect(() => parseRpcEndpoints({ primary: " " })).toThrow("RPC_URL");
  });

  it("should read RPC_READ_TIMEOUT_MS, defaulting when blank and refusing nonsense", () => {
    expect(parseRpcEndpoints({ primary: PRIMARY, readTimeoutMs: " 3000 " }).readTimeoutMs).toBe(3_000);
    expect(parseRpcEndpoints({ primary: PRIMARY, readTimeoutMs: " " }).readTimeoutMs).toBe(DEFAULT_RPC_READ_TIMEOUT_MS);
    for (const raw of ["abc", "1.5", "100", "120000"]) {
      expect(() => parseRpcEndpoints({ primary: PRIMARY, readTimeoutMs: raw })).toThrow("RPC_READ_TIMEOUT_MS");
    }
  });
});

type Reply =
  | { result: unknown; delayMs?: number }
  | { error: { code: number; message: string; data?: string } }
  | { status: number }
  | { hang: true };

describe("rpcTransport", () => {
  let fetchSpy: MockInstance<typeof fetch>;
  let replies: Record<string, Reply>;

  const requestedUrls = () => fetchSpy.mock.calls.map(([url]) => String(url));
  const requestedMethod = (index: number) =>
    (JSON.parse(String(fetchSpy.mock.calls[index]?.[1]?.body)) as { method: string }).method;
  const endpoints = (overrides: Partial<RpcEndpoints> = {}): RpcEndpoints => ({
    urls: [PRIMARY, FALLBACK],
    logsUrls: [PRIMARY, FALLBACK],
    readTimeoutMs: DEFAULT_RPC_READ_TIMEOUT_MS,
    ...overrides,
  });
  const client = (rpc: RpcEndpoints) => createPublicClient({ chain: sepolia, transport: rpcTransport(rpc) });

  beforeEach(() => {
    replies = {};
    fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      const reply = replies[String(url)] ?? { status: 503 };
      if ("hang" in reply) {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        });
      }
      if ("status" in reply) return new Response("unavailable", { status: reply.status });
      if ("delayMs" in reply && reply.delayMs) await new Promise((resolve) => setTimeout(resolve, reply.delayMs));
      const { id } = JSON.parse(String(init?.body)) as { id: number };
      return new Response(JSON.stringify({ jsonrpc: "2.0", id, ...reply }), { headers: { "Content-Type": "application/json" } });
    });
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  it("should answer from the next endpoint when the primary is rate limited", async () => {
    replies[PRIMARY] = { status: 429 };
    replies[FALLBACK] = { result: "0x10" };

    await expect(client(endpoints()).getBlockNumber()).resolves.toBe(16n);

    expect(requestedUrls()).toEqual([PRIMARY, FALLBACK]);
  });

  it("should ask the next endpoint once the primary has not answered a read within the read timeout", async () => {
    replies[PRIMARY] = { hang: true };
    replies[FALLBACK] = { result: "0x10" };
    const started = Date.now();

    await expect(client(endpoints({ readTimeoutMs: 50 })).getBlockNumber()).resolves.toBe(16n);

    expect(Date.now() - started).toBeLessThan(2_000);
    expect(requestedUrls()).toEqual([PRIMARY, FALLBACK]);
  });

  it("should not re-send a broadcast elsewhere just because it took longer than the read timeout", async () => {
    const hash = `0x${"ab".repeat(32)}`;
    replies[PRIMARY] = { result: hash, delayMs: 200 };
    replies[FALLBACK] = { result: hash };

    await expect(client(endpoints({ readTimeoutMs: 50 })).sendRawTransaction({ serializedTransaction: SIGNED_TX })).resolves.toBe(hash);

    expect(requestedUrls()).toEqual([PRIMARY]);
  });

  it("should surface a revert from the primary without asking the next endpoint", async () => {
    replies[PRIMARY] = { error: { code: 3, message: "execution reverted", data: "0x" } };
    replies[FALLBACK] = { result: "0x" };

    await expect(client(endpoints()).call({ to: SPENDER, data: "0x12345678" })).rejects.toThrow(/reverted/i);

    expect(requestedUrls()).toEqual([PRIMARY]);
  });

  it("should send eth_getLogs to the logs endpoints and everything else to the main endpoints", async () => {
    replies[PRIMARY] = { result: "0x20" };
    replies[LOGS] = { result: [] };
    const rpc = client(endpoints({ logsUrls: [LOGS] }));

    await expect(rpc.getLogs({ address: SPENDER, fromBlock: 1n, toBlock: 2n })).resolves.toEqual([]);
    await expect(rpc.getBlockNumber()).resolves.toBe(32n);

    expect(requestedUrls()).toEqual([LOGS, PRIMARY]);
    expect(requestedMethod(0)).toBe("eth_getLogs");
    expect(requestedMethod(1)).toBe("eth_blockNumber");
  });

  it("should give eth_getLogs the longer timeout", async () => {
    replies[PRIMARY] = { result: [], delayMs: 200 };

    await expect(
      client(endpoints({ readTimeoutMs: 50 })).getLogs({ address: SPENDER, fromBlock: 1n, toBlock: 2n }),
    ).resolves.toEqual([]);

    expect(requestedUrls()).toEqual([PRIMARY]);
  });

  it("should fall back for eth_getLogs when the first logs endpoint refuses the range", async () => {
    replies[PRIMARY] = { error: { code: -32600, message: "you can make eth_getLogs requests with up to a 10 block range" } };
    replies[FALLBACK] = { result: [] };

    await expect(client(endpoints()).getLogs({ address: SPENDER, fromBlock: 1n, toBlock: 2_000n })).resolves.toEqual([]);

    expect(requestedUrls()).toEqual([PRIMARY, FALLBACK]);
  });
});
