import { getAddress, type Address, type Hex } from "viem";
import type { Level2Settings } from "./level2Settings.js";

export interface SponsoredErc2612SettingsInput {
  /** Explicit opt-in. When false / unset, the verified relayer ERC2612 path stays in use. */
  enabled: boolean;
  executor: Address | undefined;
  /** Private key of the Executor's Controlled4337Account controller (signs UserOperations). */
  executorControllerKey: Hex | undefined;
  /** Level 2 sponsorship base (factory, paymaster, bundler, budgets, stake). */
  level2: Level2Settings;
}

export type SponsoredErc2612Runtime = {
  executor: Address;
  executorControllerKey: Hex;
  factory: Address;
  paymaster: Address;
  paymasterSignerKey: Hex;
  policyId: string;
  bundlerUrl: string;
  minPaymasterStakeWei: bigint;
};

export type SponsoredErc2612Settings =
  | ({ enabled: true } & SponsoredErc2612Runtime)
  | {
      enabled: false;
      warning: string | null;
      /**
       * Keys + Level 2 base still available so in-flight Executor plans can resume after the switch
       * is turned off. Null when recovery is impossible (must not fall back to the relayer).
       */
      recovery: SponsoredErc2612Runtime | null;
    };

function runtimeFrom(input: SponsoredErc2612SettingsInput): SponsoredErc2612Runtime | null {
  if (input.level2.enabled !== true) return null;
  if (input.executor === undefined || input.executorControllerKey === undefined) return null;
  return {
    executor: getAddress(input.executor),
    executorControllerKey: input.executorControllerKey,
    factory: input.level2.factory,
    paymaster: input.level2.paymaster,
    paymasterSignerKey: input.level2.paymasterSignerKey,
    policyId: input.level2.policyId,
    bundlerUrl: input.level2.bundlerUrl,
    minPaymasterStakeWei: input.level2.minPaymasterStakeWei,
  };
}

/**
 * New ERC-2612 plans use the Executor path only when `enabled` is true and every piece is present.
 * Turning the switch off does not strip `recovery`: plans that already attached Executor terms must
 * keep resuming on that path (never silently switch to the relayer).
 */
export function resolveSponsoredErc2612Settings(input: SponsoredErc2612SettingsInput): SponsoredErc2612Settings {
  const recovery = runtimeFrom(input);
  if (!input.enabled) {
    return { enabled: false, warning: null, recovery };
  }
  if (recovery === null) {
    if (input.level2.enabled !== true) {
      return {
        enabled: false,
        warning:
          "SPONSOR_ERC2612_EXECUTOR_ENABLED is set but Level 2 sponsorship is off: sponsored ERC-2612 activation is refused (no relayer fallback)",
        recovery: null,
      };
    }
    const missing = [
      input.executor === undefined ? "SPONSOR_ERC2612_EXECUTOR" : null,
      input.executorControllerKey === undefined ? "SPONSOR_ERC2612_EXECUTOR_CONTROLLER_KEY" : null,
    ].filter((name): name is string => name !== null);
    return {
      enabled: false,
      warning: `SPONSOR_ERC2612_EXECUTOR_ENABLED is set but missing ${missing.join(", ")}: sponsored ERC-2612 activation is refused (no relayer fallback)`,
      recovery: null,
    };
  }
  return { enabled: true, ...recovery };
}

/** Runtime used to submit or resume: new plans need `enabled`; in-flight plans may use `recovery`. */
export function sponsoredErc2612RuntimeFor(
  settings: SponsoredErc2612Settings,
  alreadySponsored: boolean,
): SponsoredErc2612Runtime | null {
  if (settings.enabled) return settings;
  if (alreadySponsored) return settings.recovery;
  return null;
}
