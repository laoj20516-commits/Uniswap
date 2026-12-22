import { describe, expect, it } from "vitest";
import { classifyWriteFailure, extractTxHashFromError } from "../src/relayer/broadcast.js";

describe("broadcast classification", () => {
  it("extracts a tx hash from nested error shapes", () => {
    const hash = "0x1111111111111111111111111111111111111111111111111111111111111111";
    expect(extractTxHashFromError({ cause: { hash } })).toBe(hash);
    expect(extractTxHashFromError(new Error(`failed after ${hash}`))).toBe(hash);
  });

  it("marks hash-bearing failures as uncertain so quota stays reserved", () => {
    const hash = "0x2222222222222222222222222222222222222222222222222222222222222222";
    const outcome = classifyWriteFailure(new Error("timeout"), hash, 7);
    expect(outcome).toEqual({ kind: "uncertain", error: "timeout", hash, nonce: 7 });
  });

  it("marks clear pre-broadcast rejections as rejected", () => {
    const outcome = classifyWriteFailure(new Error("insufficient funds for gas"));
    expect(outcome.kind).toBe("rejected");
  });

  it("defaults ambiguous network errors without a hash to uncertain", () => {
    const outcome = classifyWriteFailure(new Error("fetch failed"));
    expect(outcome.kind).toBe("uncertain");
  });
});
