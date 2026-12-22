import { describe, expect, it } from "vitest";
import { resolveLevel2Settings, type Level2SettingsInput } from "../src/sponsored/level2Settings.js";
import { ACCOUNT_FACTORY, PAYMASTER } from "./permitPlanFakes.js";

const SIGNER_KEY = `0x${"11".repeat(32)}` as const;
const BUNDLER_URL = "https://bundler.example/rpc?apikey=secret-key";
const MIN_STAKE = 5n * 10n ** 16n;

function input(overrides: Partial<Level2SettingsInput> = {}): Level2SettingsInput {
  return {
    accountFactory: ACCOUNT_FACTORY,
    paymaster: PAYMASTER,
    paymasterSignerKey: SIGNER_KEY,
    policyId: "syncnode-level2-sepolia",
    bundlerUrl: BUNDLER_URL,
    paymasterValiditySeconds: 600,
    reservationHoldSeconds: 3_600,
    globalDailyWei: 10n ** 16n,
    policyDailyWei: 10n ** 16n,
    minPaymasterStakeWei: MIN_STAKE,
    ...overrides,
  };
}

describe("resolveLevel2Settings", () => {
  it("should enable sponsorship when the factory, paymaster, signer key, policy and bundler are all set", () => {
    expect(resolveLevel2Settings(input())).toEqual({
      enabled: true,
      factory: ACCOUNT_FACTORY,
      paymaster: PAYMASTER,
      paymasterSignerKey: SIGNER_KEY,
      policyId: "syncnode-level2-sepolia",
      bundlerUrl: BUNDLER_URL,
      minPaymasterStakeWei: MIN_STAKE,
    });
  });

  it("should stay off without a warning when no Level 2 setting is configured, even with a bundler", () => {
    const off = input({ accountFactory: undefined, paymaster: undefined, paymasterSignerKey: undefined, policyId: undefined });
    expect(resolveLevel2Settings(off)).toEqual({ enabled: false, warning: null });
    expect(resolveLevel2Settings({ ...off, bundlerUrl: undefined })).toEqual({ enabled: false, warning: null });
    expect(resolveLevel2Settings({ ...off, globalDailyWei: undefined, policyDailyWei: undefined })).toEqual({
      enabled: false,
      warning: null,
    });
  });

  it("should stay off and name both budgets when Level 2 is configured without daily GLOBAL and POLICY budgets", () => {
    const settings = resolveLevel2Settings(input({ globalDailyWei: undefined, policyDailyWei: undefined }));
    expect(settings).toEqual({
      enabled: false,
      warning: "Level 2 sponsorship is missing SPONSOR_BUDGET_GLOBAL_DAILY_WEI, SPONSOR_BUDGET_POLICY_DAILY_WEI: no sponsored batches",
    });
  });

  it("should stay off and name BUNDLER_URL when everything but the bundler is set", () => {
    const settings = resolveLevel2Settings(input({ bundlerUrl: undefined }));
    expect(settings.enabled).toBe(false);
    expect(settings.enabled === false && settings.warning).toBe(
      "Level 2 sponsorship is missing BUNDLER_URL: no sponsored batches",
    );
  });

  it.each([
    ["accountFactory", "CONTROLLED_ACCOUNT_FACTORY"],
    ["paymaster", "SPONSOR_PAYMASTER_ADDRESS"],
    ["paymasterSignerKey", "SPONSOR_PAYMASTER_SIGNER_KEY"],
    ["policyId", "SPONSOR_POLICY_ID"],
    ["globalDailyWei", "SPONSOR_BUDGET_GLOBAL_DAILY_WEI"],
    ["policyDailyWei", "SPONSOR_BUDGET_POLICY_DAILY_WEI"],
    ["minPaymasterStakeWei", "SPONSOR_MIN_PAYMASTER_STAKE_WEI"],
  ] as const)("should stay off and name %s when only it is missing", (field, name) => {
    const settings = resolveLevel2Settings(input({ [field]: undefined }));
    expect(settings).toEqual({ enabled: false, warning: `Level 2 sponsorship is missing ${name}: no sponsored batches` });
  });

  it("should treat a zero minimum paymaster stake as missing", () => {
    expect(resolveLevel2Settings(input({ minPaymasterStakeWei: 0n }))).toEqual({
      enabled: false,
      warning: "Level 2 sponsorship is missing SPONSOR_MIN_PAYMASTER_STAKE_WEI: no sponsored batches",
    });
  });

  it("should stay off when the paymaster signature outlives the reservation hold", () => {
    expect(resolveLevel2Settings(input({ paymasterValiditySeconds: 3_601 }))).toEqual({
      enabled: false,
      warning: "SPONSOR_PAYMASTER_VALIDITY_SECONDS exceeds SPONSOR_RESERVATION_HOLD_SECONDS: no sponsored batches",
    });
    expect(resolveLevel2Settings(input({ paymasterValiditySeconds: 3_600 })).enabled).toBe(true);
  });

  it("should never put the signer key or the bundler URL in a warning", () => {
    const settings = resolveLevel2Settings(input({ policyId: undefined }));
    const warning = settings.enabled ? "" : (settings.warning ?? "");
    expect(warning).not.toContain(SIGNER_KEY);
    expect(warning).not.toContain("secret-key");
  });
});
