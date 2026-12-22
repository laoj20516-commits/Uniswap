import { describe, expect, it } from "vitest";
import { resolveWorkerRelayerKey } from "../src/relayer/workerKey.js";

const API_KEY = `0x${"11".repeat(32)}` as const;
const WORKER_KEY = `0x${"22".repeat(32)}` as const;

describe("resolveWorkerRelayerKey", () => {
  it("should return the worker key when it differs from the API relayer key", () => {
    expect(resolveWorkerRelayerKey(API_KEY, WORKER_KEY)).toBe(WORKER_KEY);
  });

  it("should refuse to start without a dedicated worker key", () => {
    expect(() => resolveWorkerRelayerKey(API_KEY, undefined)).toThrow(/WORKER_RELAYER_PRIVATE_KEY is required/);
  });

  it("should refuse a worker key equal to the API key regardless of hex casing", () => {
    const upper = `0x${"AA".repeat(32)}` as const;
    const lower = `0x${"aa".repeat(32)}` as const;
    expect(() => resolveWorkerRelayerKey(upper, lower)).toThrow(/must differ/);
  });
});
