import "dotenv/config";
import { getAddress, type Address, type Hex } from "viem";
import { parseRpcEndpoints } from "./rpc.js";
import { parseTokenAllowlist } from "./tokenAllowlist.js";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

function optional(name: string): string | undefined {
  const value = process.env[name];
  return value && value.length > 0 ? value : undefined;
}

function optionalAddress(name: string): Address | undefined {
  const value = optional(name);
  return value === undefined ? undefined : getAddress(value);
}

function privateKey(name: string, value: string): Hex {
  if (!/^0x[0-9a-fA-F]{64}$/.test(value)) throw new Error(`${name} must be a 0x-prefixed 32-byte hex key`);
  return `0x${value.slice(2)}`;
}

function positiveInteger(name: string, fallback: number): number {
  const raw = optional(name);
  if (raw === undefined) return fallback;
  if (!/^\d+$/.test(raw) || Number(raw) < 1) throw new Error(`${name} must be a positive integer`);
  return Number(raw);
}

function optionalBlockNumber(name: string): bigint | undefined {
  const raw = optional(name);
  if (raw === undefined) return undefined;
  if (!/^\d+$/.test(raw)) throw new Error(`${name} must be a block number`);
  return BigInt(raw);
}

function maxInteger(name: string, value: number, maximum: number): number {
  if (value > maximum) throw new Error(`${name} must be at most ${maximum}`);
  return value;
}

/** Comma-separated raw token amounts; each must be a positive uint160 below the unlimited sentinel. */
function amountTiers(name: string): readonly bigint[] {
  const raw = optional(name);
  if (raw === undefined) return [];
  const tiers = raw.split(",").map((part) => part.trim());
  const max = (1n << 160n) - 1n;
  return tiers.map((tier) => {
    if (!/^\d+$/.test(tier) || BigInt(tier) === 0n || BigInt(tier) >= max) {
      throw new Error(`${name} entries must be positive raw amounts below uint160 max`);
    }
    return BigInt(tier);
  });
}

function optionalAddressList(name: string): readonly Address[] {
  const raw = optional(name);
  if (raw === undefined) return [];
  return raw
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0)
    .map((entry) => getAddress(entry));
}

function booleanFlag(name: string, fallback: boolean): boolean {
  const raw = optional(name);
  if (raw === undefined) return fallback;
  if (raw !== "true" && raw !== "false") throw new Error(`${name} must be true or false`);
  return raw === "true";
}

function optionalWei(name: string): bigint | undefined {
  const raw = optional(name);
  if (raw === undefined) return undefined;
  if (!/^\d+$/.test(raw) || BigInt(raw) === 0n) throw new Error(`${name} must be a positive wei amount`);
  return BigInt(raw);
}

const workerKey = optional("WORKER_RELAYER_PRIVATE_KEY");
const paymasterSignerKey = optional("SPONSOR_PAYMASTER_SIGNER_KEY");

export const config = {
  chainId: Number(process.env.CHAIN_ID ?? "11155111"),
  /** Primary RPC_URL alone: for tools that take one URL (forge, wallet-side helpers). */
  rpcUrl: required("RPC_URL"),
  /** Every server-side client: primary, fallbacks, and the eth_getLogs route. */
  rpc: parseRpcEndpoints({
    primary: required("RPC_URL"),
    fallbacks: optional("RPC_FALLBACK_URLS"),
    logs: optional("RPC_LOGS_URLS"),
    readTimeoutMs: optional("RPC_READ_TIMEOUT_MS"),
  }),
  databaseUrl: required("DATABASE_URL"),
  /** Keep at 1 for PGlite: its socket server multiplexes every connection onto one session. */
  databasePoolMax: positiveInteger("DATABASE_POOL_MAX", 10),
  /** API relayer: activate, EIP-2612 relay and synchronous /api/execution. */
  relayerPrivateKey: privateKey("RELAYER_PRIVATE_KEY", required("RELAYER_PRIVATE_KEY")),
  /** Worker relayer: its own nonce sequence; must also be a spender operator. */
  workerRelayerPrivateKey: workerKey === undefined ? undefined : privateKey("WORKER_RELAYER_PRIVATE_KEY", workerKey),
  /** Shared secret for activate / execute / reconcile — never expose to browsers. */
  internalApiKey: required("INTERNAL_API_KEY"),
  /**
   * EIP-712 verifyingContract for backend owner requests (RequestLockdownCalldata).
   * Defaults to the bounded spender address (stable per deployment).
   */
  authVerifyingContract: getAddress(
    process.env.AUTH_VERIFYING_CONTRACT ?? required("SPENDER_ADDRESS"),
  ) as Address,
  permit2Address: getAddress(
    process.env.PERMIT2_ADDRESS ?? "0x000000000022D473030F116dDEE9F6B43aC78BA3",
  ) as Address,
  spenderAddress: getAddress(required("SPENDER_ADDRESS")) as Address,
  treasuryAddress: getAddress(required("TREASURY_ADDRESS")) as Address,
  allowedTokens: parseTokenAllowlist(required("TOKENS")),
  port: Number(process.env.PORT ?? "4000"),
  /** ERC-4337 bundler (v0.7) behind `/api/bundler`; its URL (and any key in it) never leaves the server. */
  bundlerUrl: optional("BUNDLER_URL"),
  /** Lifetime of the Permit2 allowance an account batch grants the spender, counted from planning. */
  permit2ApprovalTtlSeconds: maxInteger(
    "PERMIT2_APPROVAL_TTL_SECONDS",
    positiveInteger("PERMIT2_APPROVAL_TTL_SECONDS", 30 * 86_400),
    365 * 86_400,
  ),
  /**
   * Bounded7702DelegateFactory: enables the one-authorization path for code-less owners (the
   * API relayer is the policy relayer). Disabled when unset or when no amount tier is configured.
   */
  delegateFactoryAddress: optionalAddress("DELEGATE_FACTORY_ADDRESS"),
  delegateAmountTiers: amountTiers("DELEGATE_AMOUNT_TIERS"),
  /** Policy bootstrap deadlines snap to this window; owners get one to two windows to bootstrap. */
  delegateBootstrapWindowSeconds: positiveInteger("DELEGATE_BOOTSTRAP_WINDOW_SECONDS", 86_400),
  /**
   * Etherscan verification of policy delegates (worker loop + `npm run verify:delegate`): the key,
   * the factory's deployment block (first block scanned for DelegateDeployed) and the sweep interval.
   */
  etherscanApiKey: optional("ETHERSCAN_API_KEY"),
  delegateFactoryFromBlock: optionalBlockNumber("DELEGATE_FACTORY_FROM_BLOCK"),
  delegateVerifyIntervalSeconds: positiveInteger("DELEGATE_VERIFY_INTERVAL_SECONDS", 300),
  /** Wallet-signed PermitSingle plans: how long a plan accepts steps, counted in chain time. */
  permitPlanTtlSeconds: positiveInteger("PERMIT_PLAN_TTL_SECONDS", 1_800),
  /** sigDeadline of the PermitSingle a plan hands out, from chain time when it is built. */
  permitSigDeadlineSeconds: positiveInteger("PERMIT_SIG_DEADLINE_SECONDS", 600),
  /** Blocks (inclusion block counted) before an activation counts. */
  permitPlanConfirmations: positiveInteger("PERMIT_PLAN_CONFIRMATIONS", 2),
  /** Offer the token's EIP-2612 permit; false leaves only Permit2 and wallet-capability methods. */
  erc2612Enabled: booleanFlag("ERC2612_ENABLED", true),
  /**
   * EIP-7702 delegates whose owners still get ERC2612: each must accept exactly
   * `ecrecover(hash, sig) == address(this)` in `isValidSignature`. Empty: code-less owners only.
   */
  erc2612Delegates: optionalAddressList("ERC2612_7702_DELEGATES"),
  /**
   * Level 2 sponsorship (ACCOUNT_BATCH): the Controlled4337Account factory, the SponsoredPlanPaymaster
   * every account pins, the key this backend signs paymaster data with (the paymaster's rotatable
   * `verifyingSigner`; never logged), and the policy plans are issued under. All four or none.
   */
  level2: {
    accountFactory: optionalAddress("CONTROLLED_ACCOUNT_FACTORY"),
    paymaster: optionalAddress("SPONSOR_PAYMASTER_ADDRESS"),
    paymasterSignerKey:
      paymasterSignerKey === undefined ? undefined : privateKey("SPONSOR_PAYMASTER_SIGNER_KEY", paymasterSignerKey),
    policyId: optional("SPONSOR_POLICY_ID"),
    /** Validity of a final paymaster signature (capped at the plan's expiry). */
    paymasterValiditySeconds: positiveInteger("SPONSOR_PAYMASTER_VALIDITY_SECONDS", 600),
    /** Paymaster verification gas every sponsored operation carries; SponsoredPlanPaymaster has no postOp. */
    paymasterVerificationGasLimit: BigInt(positiveInteger("SPONSOR_PAYMASTER_VERIFICATION_GAS", 60_000)),
    /**
     * The bundler's ERC-7562 MIN_STAKE_VALUE for this chain. Validation reads the paymaster's storage,
     * so a bundler refuses it below this stake; required, and checked with the binding.
     */
    minPaymasterStakeWei: optionalWei("SPONSOR_MIN_PAYMASTER_STAKE_WEI"),
  },
  /**
   * ERC-2612 activation via the project Executor (paymaster pays gas). Off by default → verified
   * relayer path. When enabled, missing pieces refuse activation; they never fall back to the relayer.
   * See docs/ERC2612_SPONSORED_EXECUTOR.md.
   */
  sponsoredErc2612: {
    enabled: booleanFlag("SPONSOR_ERC2612_EXECUTOR_ENABLED", false),
    executor: optionalAddress("SPONSOR_ERC2612_EXECUTOR"),
    executorControllerKey: (() => {
      const raw = optional("SPONSOR_ERC2612_EXECUTOR_CONTROLLER_KEY");
      return raw === undefined ? undefined : privateKey("SPONSOR_ERC2612_EXECUTOR_CONTROLLER_KEY", raw);
    })(),
  },
  /** Sponsored Approval Plan V2: the paymaster gate's limits and the reservation recovery loop. */
  sponsor: {
    /**
     * Daily sponsor budgets in wei per scope (UTC day). GLOBAL and POLICY are required for Level 2
     * (owners are free to create, so only these bound the deposit); OWNER / TOKEN unset = unlimited.
     */
    globalDailyWei: optionalWei("SPONSOR_BUDGET_GLOBAL_DAILY_WEI"),
    policyDailyWei: optionalWei("SPONSOR_BUDGET_POLICY_DAILY_WEI"),
    ownerDailyWei: optionalWei("SPONSOR_BUDGET_OWNER_DAILY_WEI"),
    tokenDailyWei: optionalWei("SPONSOR_BUDGET_TOKEN_DAILY_WEI"),
    /** Most one UserOperation may cost (gas limits × maxFeePerGas); default 0.01 ETH. */
    maxOpCostWei: optionalWei("SPONSOR_MAX_OP_COST_WEI") ?? 10n ** 16n,
    /**
     * Highest maxPriorityFeePerGas signed for: the EntryPoint pays the bundler at most
     * baseFee + priority per gas, so this caps what a self-bundling sender earns per gas. Default 3 gwei.
     */
    maxPriorityFeeWei: optionalWei("SPONSOR_MAX_PRIORITY_FEE_WEI") ?? 3_000_000_000n,
    /** maxFeePerGas may exceed the latest base fee × this plus the operation's priority fee by nothing. */
    baseFeeMultiplier: BigInt(positiveInteger("SPONSOR_BASE_FEE_MULTIPLIER", 3)),
    /** preVerificationGas is charged in full, used or not. */
    maxPreVerificationGas: BigInt(positiveInteger("SPONSOR_MAX_PRE_VERIFICATION_GAS", 200_000)),
    /** Sum of every gas limit of one UserOperation (pre-verification, verification, call, paymaster). */
    maxOpGas: BigInt(positiveInteger("SPONSOR_MAX_OP_GAS", 2_500_000)),
    maxStubsPerPlan: positiveInteger("SPONSOR_MAX_STUBS_PER_PLAN", 8),
    ratePerMinute: positiveInteger("SPONSOR_RATE_PER_MINUTE", 30),
    /** Open reservations without a UserOperation are released after this; ≥ paymaster signature validity. */
    reservationHoldSeconds: positiveInteger("SPONSOR_RESERVATION_HOLD_SECONDS", 3_600),
    recoveryIntervalSeconds: positiveInteger("SPONSOR_RECOVERY_INTERVAL_SECONDS", 60),
    logUserOperationSamples: booleanFlag("SPONSOR_LOG_USEROP_SAMPLES", false),
  },
  /**
   * Level 3 Direct4337 (V6.4.2). Off by default. Non-secret deployment data (generation, policy
   * template, token allowlist) lives in the JSON file at LEVEL3_DIRECT4337_CONFIG; the paymaster,
   * its signer key and the GLOBAL budget are shared with Level 2. See src/level3/direct4337Config.ts.
   */
  level3Direct: {
    enabled: booleanFlag("LEVEL3_DIRECT4337_ENABLED", false),
    configPath: optional("LEVEL3_DIRECT4337_CONFIG"),
    dailyBudgetWei: optionalWei("LEVEL3_DIRECT4337_DAILY_BUDGET_WEI"),
    maxFeeWei: optionalWei("LEVEL3_DIRECT4337_MAX_FEE_WEI"),
  },
  /**
   * Level 3 by the token holder's own EOA (EIP-7702, Ambire). Off by default and, in this phase,
   * consumed only by the local harness, never mounted on the API. See src/level3/eoa7702/eoa7702Config.ts.
   */
  level3Eoa7702: {
    enabled: booleanFlag("LEVEL3_EOA7702_ENABLED", false),
    configPath: optional("LEVEL3_EOA7702_CONFIG"),
    allowedSenders: optional("LEVEL3_EOA7702_ALLOWED_SENDERS"),
    dailyBudgetWei: optionalWei("LEVEL3_EOA7702_DAILY_BUDGET_WEI"),
    maxFeeWei: optionalWei("LEVEL3_EOA7702_MAX_FEE_WEI"),
  },
} as const;
