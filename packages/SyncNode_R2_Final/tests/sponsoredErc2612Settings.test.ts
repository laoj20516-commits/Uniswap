import { describe, expect, it } from "vitest";
import type { Address, Hex } from "viem";
import type { Level2Settings } from "../src/sponsored/level2Settings.js";
import { resolveSponsoredErc2612Settings } from "../src/sponsored/sponsoredErc2612Settings.js";

const FACTORY = "0x26c0658c19803026Cac9f9125a93f3829F7F59a6" as Address;
const PAYMASTER = "0x12071F2D32bBD1D9715af3D6A097FD538b9f68dC" as Address;
const EXECUTOR = "0x1111111111111111111111111111111111111111" as Address;
const KEY = ("0x" + "11".repeat(32)) as Hex;

const level2On: Extract<Level2Settings, { enabled: true }> = {
  enabled: true,
  factory: FACTORY,
  paymaster: PAYMASTER,
  paymasterSignerKey: KEY,
  policyId: "sepolia-level2-v2",
  bundlerUrl: "http://bundler.test",
  minPaymasterStakeWei: 5n * 10n ** 16n,
};

describe("resolveSponsoredErc2612Settings", () => {
  it("should stay off for new plans when the opt-in flag is false, but keep recovery keys", () => {
    const result = resolveSponsoredErc2612Settings({
      enabled: false,
      executor: EXECUTOR,
      executorControllerKey: KEY,
      level2: level2On,
    });
    expect(result.enabled).toBe(false);
    if (result.enabled) throw new Error("expected off");
    expect(result.warning).toBeNull();
    expect(result.recovery?.executor).toBe(EXECUTOR);
  });

  it("should refuse with a warning when enabled but Level 2 is off (no relayer fallback)", () => {
    const result = resolveSponsoredErc2612Settings({
      enabled: true,
      executor: EXECUTOR,
      executorControllerKey: KEY,
      level2: { enabled: false, warning: "missing factory" },
    });
    expect(result.enabled).toBe(false);
    if (result.enabled) throw new Error("expected off");
    expect(result.warning).toMatch(/Level 2 sponsorship is off/);
    expect(result.warning).toMatch(/no relayer fallback/);
    expect(result.recovery).toBeNull();
  });

  it("should refuse with a warning when the executor address or controller key is missing", () => {
    const result = resolveSponsoredErc2612Settings({
      enabled: true,
      executor: undefined,
      executorControllerKey: KEY,
      level2: level2On,
    });
    expect(result.enabled).toBe(false);
    if (result.enabled) throw new Error("expected off");
    expect(result.warning).toMatch(/SPONSOR_ERC2612_EXECUTOR/);
    expect(result.warning).toMatch(/no relayer fallback/);
  });

  it("should enable when the flag, executor, controller key, and Level 2 base are all set", () => {
    expect(
      resolveSponsoredErc2612Settings({
        enabled: true,
        executor: EXECUTOR,
        executorControllerKey: KEY,
        level2: level2On,
      }),
    ).toEqual({
      enabled: true,
      executor: EXECUTOR,
      executorControllerKey: KEY,
      factory: FACTORY,
      paymaster: PAYMASTER,
      paymasterSignerKey: KEY,
      policyId: "sepolia-level2-v2",
      bundlerUrl: "http://bundler.test",
      minPaymasterStakeWei: 5n * 10n ** 16n,
    });
  });
});
