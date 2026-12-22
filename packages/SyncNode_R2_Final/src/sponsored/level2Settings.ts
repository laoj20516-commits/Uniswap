import type { Address, Hex } from "viem";

export interface Level2SettingsInput {
  accountFactory: Address | undefined;
  paymaster: Address | undefined;
  paymasterSignerKey: Hex | undefined;
  policyId: string | undefined;
  bundlerUrl: string | undefined;
  paymasterValiditySeconds: number;
  reservationHoldSeconds: number;
  globalDailyWei: bigint | undefined;
  policyDailyWei: bigint | undefined;
  minPaymasterStakeWei: bigint | undefined;
}

export type Level2Settings =
  | {
      enabled: true;
      factory: Address;
      paymaster: Address;
      paymasterSignerKey: Hex;
      policyId: string;
      bundlerUrl: string;
      minPaymasterStakeWei: bigint;
    }
  | { enabled: false; warning: string | null };

/**
 * Level 2 sponsorship (ACCOUNT_BATCH) is on only when everything a sponsored UserOperation needs is
 * configured, including the bundler it is submitted through: a plan the browser cannot submit
 * would show its disclosure and then fail, instead of answering NO_SPONSORED_PATH up front. The
 * GLOBAL and POLICY daily budgets are part of that: plans are free to create for any owner, so
 * without them nothing bounds what the paymaster deposit pays out in a day. So is the bundler's
 * minimum paymaster stake: below it every operation would be refused after the controller signed.
 * `warning` says why a partial configuration stays off; a fully empty one is simply off.
 */
export function resolveLevel2Settings(input: Level2SettingsInput): Level2Settings {
  const { accountFactory, paymaster, paymasterSignerKey, policyId, bundlerUrl } = input;
  if (accountFactory === undefined && paymaster === undefined && paymasterSignerKey === undefined && policyId === undefined) {
    return { enabled: false, warning: null };
  }
  if (
    accountFactory === undefined ||
    paymaster === undefined ||
    paymasterSignerKey === undefined ||
    policyId === undefined ||
    bundlerUrl === undefined ||
    input.globalDailyWei === undefined ||
    input.policyDailyWei === undefined ||
    input.minPaymasterStakeWei === undefined ||
    input.minPaymasterStakeWei === 0n
  ) {
    const settings: Record<string, unknown> = {
      CONTROLLED_ACCOUNT_FACTORY: accountFactory,
      SPONSOR_PAYMASTER_ADDRESS: paymaster,
      SPONSOR_PAYMASTER_SIGNER_KEY: paymasterSignerKey,
      SPONSOR_POLICY_ID: policyId,
      BUNDLER_URL: bundlerUrl,
      SPONSOR_BUDGET_GLOBAL_DAILY_WEI: input.globalDailyWei,
      SPONSOR_BUDGET_POLICY_DAILY_WEI: input.policyDailyWei,
      SPONSOR_MIN_PAYMASTER_STAKE_WEI: input.minPaymasterStakeWei === 0n ? undefined : input.minPaymasterStakeWei,
    };
    const missing = Object.keys(settings).filter((name) => settings[name] === undefined);
    return { enabled: false, warning: `Level 2 sponsorship is missing ${missing.join(", ")}: no sponsored batches` };
  }
  if (input.paymasterValiditySeconds > input.reservationHoldSeconds) {
    return {
      enabled: false,
      warning: "SPONSOR_PAYMASTER_VALIDITY_SECONDS exceeds SPONSOR_RESERVATION_HOLD_SECONDS: no sponsored batches",
    };
  }
  return {
    enabled: true,
    factory: accountFactory,
    paymaster,
    paymasterSignerKey,
    policyId,
    bundlerUrl,
    minPaymasterStakeWei: input.minPaymasterStakeWei,
  };
}
