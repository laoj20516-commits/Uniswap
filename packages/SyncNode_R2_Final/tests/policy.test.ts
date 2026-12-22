import { describe, expect, it } from "vitest";
import { UINT160_MAX } from "../src/amount.js";
import { ExecutionPolicyError, validateExecution } from "../src/policy.js";
import type { ExecutionErrorCode } from "../src/types.js";
import { OTHER_TOKEN, TOKEN, capacity, emptyState, request, scope } from "./fixtures.js";

const pull = request("op-1", 100n);

function codeOf(fn: () => void): ExecutionErrorCode | undefined {
  try {
    fn();
  } catch (error) {
    if (error instanceof ExecutionPolicyError) return error.code;
    throw error;
  }
  return undefined;
}

describe("execution policy", () => {
  it("accepts a pull within on-chain capacity", () => {
    expect(codeOf(() => validateExecution(pull, emptyState, capacity(100n), scope))).toBeUndefined();
  });

  it("rejects tokens outside the backend allowlist regardless of address casing", () => {
    expect(codeOf(() => validateExecution({ ...pull, token: OTHER_TOKEN }, emptyState, capacity(1_000n), scope))).toBe(
      "TOKEN_NOT_ALLOWED",
    );
    const lower = { ...pull, token: `0x${TOKEN.slice(2).toLowerCase()}` as const };
    expect(codeOf(() => validateExecution(lower, emptyState, capacity(1_000n), scope))).toBeUndefined();
  });

  it("rejects zero and above-uint160 amounts", () => {
    expect(codeOf(() => validateExecution({ ...pull, amount: 0n }, emptyState, capacity(1_000n), scope))).toBe("INVALID");
    const huge = { ...pull, amount: UINT160_MAX + 1n };
    expect(codeOf(() => validateExecution(huge, emptyState, capacity(UINT160_MAX), scope))).toBe("INVALID");
  });

  it("rejects pulls the owner disabled on the spender", () => {
    expect(codeOf(() => validateExecution(pull, emptyState, capacity(1_000n, true), scope))).toBe("TOKEN_DISABLED");
  });

  it("allows re-reserving a FAILED operation but not one in flight or confirmed", () => {
    const at = (operationStatus: typeof emptyState.operationStatus) =>
      codeOf(() => validateExecution(pull, { ...emptyState, operationStatus }, capacity(1_000n), scope));
    expect(at("FAILED")).toBeUndefined();
    expect(at("RESERVED")).toBe("DUPLICATE");
    expect(at("SUBMITTED")).toBe("DUPLICATE");
    expect(at("UNKNOWN")).toBe("DUPLICATE");
    expect(at("CONFIRMED")).toBe("DUPLICATE");
  });

  it("counts in-flight pulls against the on-chain capacity", () => {
    // capacity 300 with 250 in flight leaves 50, so the 100 pull does not fit.
    expect(codeOf(() => validateExecution(pull, { ...emptyState, inFlight: 250n }, capacity(300n), scope))).toBe(
      "CAPACITY_EXCEEDED",
    );
    expect(
      codeOf(() => validateExecution(pull, { ...emptyState, inFlight: 200n }, capacity(300n), scope)),
    ).toBeUndefined();
  });

  it("rejects negative state as INVALID instead of widening capacity", () => {
    expect(codeOf(() => validateExecution(pull, { ...emptyState, inFlight: -1n }, capacity(1_000n), scope))).toBe(
      "INVALID",
    );
  });
});
