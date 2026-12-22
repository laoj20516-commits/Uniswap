/**
 * Readonly preflight for ERC-2612 Sponsored Executor (no eth_sendUserOperation / no setOperator / no Final).
 *
 * Checks: Level 2 binding, paymaster verifyingSigner vs config, Executor address/controller/operator,
 * bundler EntryPoint v0.7, owner tokenDisabled / lifetime / permit nonce readiness,
 * and a real Stub→estimate path:
 *   canary plan → owner signs accurate EIP-2612 Permit (signature only) → activate calldata →
 *   Executor + deploy state + planId nonce key → in-process pm_getPaymasterStubData →
 *   eth_estimateUserOperationGas.
 *
 *   npx tsx scripts/erc2612SponsoredExecutorPreflight.ts
 *
 * Optional: CANARY_OWNER, CANARY_TOKEN, CANARY_AMOUNT (raw uint160). Defaults: E2E_* or Circle USDC 1e6.
 * Permit signing key: E2E_OWNER_PRIVATE_KEY (or CANARY_OWNER_KEY) matching CANARY_OWNER — never broadcast.
 * Never prints private keys. Does not call pm_getPaymasterData or eth_sendUserOperation.
 */
import "dotenv/config";
import { randomBytes, randomUUID } from "node:crypto";
import {
  createPublicClient,
  encodeFunctionData,
  formatEther,
  formatGwei,
  getAddress,
  http,
  keccak256,
  parseAbi,
  toHex,
  type Address,
  type Hex,
} from "viem";
import { entryPoint07Abi } from "viem/account-abstraction";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import {
  erc2612PermitTypedData,
  readErc2612Context,
} from "../src/onboarding/erc2612.js";
import type { PermitPlanRecord, SponsoredRecord } from "../src/onboarding/permitPlan.js";
import { boundedSpenderAbi } from "../src/relayer/abi.js";
import {
  controlled4337AccountAbi,
  controlled4337FactoryAbi,
  predictControlledAccount,
  verifyLevel2Binding,
  type Level2Binding,
} from "../src/sponsored/accounts.js";
import { executorNonceKeyForPlan } from "../src/sponsored/executorNonce.js";
import { resolveLevel2Settings } from "../src/sponsored/level2Settings.js";
import { createPaymasterGate } from "../src/sponsored/paymasterGate.js";
import {
  computePlanHash,
  ENTRY_POINT_V07,
  SPONSORED_PLAN_VERSION,
  type SponsoredPlanTerms,
} from "../src/sponsored/plan.js";
import { buildActivateErc2612SponsoredCall } from "../src/sponsored/sponsoredErc2612Call.js";
import { resolveSponsoredErc2612Settings } from "../src/sponsored/sponsoredErc2612Settings.js";
import { MemoryPermitPlanStore, MemorySponsorLedger } from "../tests/permitPlanFakes.js";

const ENTRY = ENTRY_POINT_V07;
const DEFAULT_USDC = getAddress("0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238");

type Check = { name: string; ok: boolean; detail: string };

function env(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value && value.length > 0 ? value : undefined;
}

function required(name: string): string {
  const value = env(name);
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

function redactUrl(url: string): string {
  return url.replace(/apikey=[^&]+/i, "apikey=***").replace(/\/v2\/[A-Za-z0-9_-]+/, "/v2/***");
}

const checks: Check[] = [];
function record(name: string, ok: boolean, detail: string): void {
  checks.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}: ${detail}`);
}

const rpcUrl = env("SEPOLIA_RPC_URL") ?? required("RPC_URL");
const client = createPublicClient({ chain: sepolia, transport: http(rpcUrl) });

const chainId = Number(env("CHAIN_ID") ?? sepolia.id);
const factory = getAddress(required("CONTROLLED_ACCOUNT_FACTORY"));
const paymaster = getAddress(required("SPONSOR_PAYMASTER_ADDRESS"));
const permit2 = getAddress(required("PERMIT2_ADDRESS"));
const spender = getAddress(required("SPENDER_ADDRESS"));
const bundlerUrl = required("BUNDLER_URL");
const configuredSignerAddress = env("SPONSOR_PAYMASTER_SIGNER_ADDRESS");
const paymasterSignerKey = env("SPONSOR_PAYMASTER_SIGNER_KEY");
const minStake = BigInt(env("SPONSOR_MIN_PAYMASTER_STAKE_WEI") ?? "50000000000000000");
const maxOpCostWei = BigInt(env("SPONSOR_MAX_OP_COST_WEI") ?? "10000000000000000");
const maxPriorityFeeWei = BigInt(env("SPONSOR_MAX_PRIORITY_FEE_WEI") ?? "3000000000");
const baseFeeMultiplier = BigInt(env("SPONSOR_BASE_FEE_MULTIPLIER") ?? "3");
const paymasterVerificationGasLimit = BigInt(env("SPONSOR_PAYMASTER_VERIFICATION_GAS") ?? "60000");
const maxStubsPerPlan = Number(env("SPONSOR_MAX_STUBS_PER_PLAN") ?? "8");
const maxPreVerificationGas = BigInt(env("SPONSOR_MAX_PRE_VERIFICATION_GAS") ?? "200000");
const maxOpGas = BigInt(env("SPONSOR_MAX_OP_GAS") ?? "2500000");
const paymasterValiditySeconds = Number(env("SPONSOR_PAYMASTER_VALIDITY_SECONDS") ?? "600");
const permitTtlSeconds = Number(env("PERMIT_TTL_SECONDS") ?? "2592000");

const owner = getAddress(env("CANARY_OWNER") ?? env("E2E_OWNER_ADDRESS") ?? "0x0000000000000000000000000000000000000001");
const token = getAddress(env("CANARY_TOKEN") ?? env("E2E_TOKEN_ADDRESS") ?? DEFAULT_USDC);
const amount = BigInt(env("CANARY_AMOUNT") ?? "1000000");
const ownerPermitKey = (env("CANARY_OWNER_KEY") ?? env("E2E_OWNER_PRIVATE_KEY")) as Hex | undefined;

function hashPlanToken(tokenHex: string): Hex {
  return keccak256(`0x${tokenHex.slice(2).toLowerCase()}`);
}

const level2 = resolveLevel2Settings({
  accountFactory: factory,
  paymaster,
  paymasterSignerKey: paymasterSignerKey as Hex | undefined,
  policyId: env("SPONSOR_POLICY_ID"),
  bundlerUrl,
  paymasterValiditySeconds: Number(env("SPONSOR_PAYMASTER_VALIDITY_SECONDS") ?? 600),
  reservationHoldSeconds: Number(env("SPONSOR_RESERVATION_HOLD_SECONDS") ?? 3600),
  globalDailyWei: env("SPONSOR_BUDGET_GLOBAL_DAILY_WEI") ? BigInt(env("SPONSOR_BUDGET_GLOBAL_DAILY_WEI")!) : undefined,
  policyDailyWei: env("SPONSOR_BUDGET_POLICY_DAILY_WEI") ? BigInt(env("SPONSOR_BUDGET_POLICY_DAILY_WEI")!) : undefined,
  minPaymasterStakeWei: minStake,
});

const enabledFlag = (env("SPONSOR_ERC2612_EXECUTOR_ENABLED") ?? "false").toLowerCase() === "true";
const executorEnv = env("SPONSOR_ERC2612_EXECUTOR");
const controllerKey = env("SPONSOR_ERC2612_EXECUTOR_CONTROLLER_KEY") as Hex | undefined;

const sponsored = resolveSponsoredErc2612Settings({
  enabled: enabledFlag,
  executor: executorEnv ? getAddress(executorEnv) : undefined,
  executorControllerKey: controllerKey,
  level2,
});

console.log("=== ERC-2612 Sponsored Executor readonly preflight ===");
console.log(`chainId=${chainId} rpc=${redactUrl(rpcUrl)}`);
console.log(`spender=${spender} permit2=${permit2}`);
console.log(`factory=${factory} paymaster=${paymaster}`);
console.log(`bundler=${redactUrl(bundlerUrl)}`);
console.log(`canary owner=${owner} token=${token} amount=${amount}`);
console.log(`SPONSOR_ERC2612_EXECUTOR_ENABLED=${enabledFlag}`);
console.log("");

async function bundlerRpc(method: string, params: unknown[]): Promise<unknown> {
  const res = await fetch(bundlerUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const body = (await res.json()) as { result?: unknown; error?: { message?: string } };
  if (body.error) throw new Error(body.error.message ?? JSON.stringify(body.error));
  return body.result;
}

async function main(): Promise<void> {
  if (chainId !== sepolia.id) {
    record("chain", false, `configured CHAIN_ID=${chainId}, expected Sepolia ${sepolia.id}`);
  } else {
    record("chain", true, `Sepolia ${sepolia.id}`);
  }

  // --- Paymaster signer vs config ---
  let onchainSigner: Address | undefined;
  try {
    onchainSigner = await client.readContract({
      address: paymaster,
      abi: parseAbi(["function verifyingSigner() view returns (address)"]),
      functionName: "verifyingSigner",
    });
  } catch (error) {
    record("paymaster.verifyingSigner", false, error instanceof Error ? error.message : String(error));
  }

  if (onchainSigner) {
    if (configuredSignerAddress) {
      const match = getAddress(configuredSignerAddress) === getAddress(onchainSigner);
      record(
        "paymaster.signer vs SPONSOR_PAYMASTER_SIGNER_ADDRESS",
        match,
        match
          ? `on-chain ${onchainSigner} == config`
          : `on-chain ${onchainSigner} != config ${getAddress(configuredSignerAddress)}`,
      );
    } else {
      record("paymaster.signer vs SPONSOR_PAYMASTER_SIGNER_ADDRESS", false, "SPONSOR_PAYMASTER_SIGNER_ADDRESS unset");
    }
    if (paymasterSignerKey) {
      const fromKey = privateKeyToAccount(paymasterSignerKey as Hex).address;
      const match = getAddress(fromKey) === getAddress(onchainSigner);
      record(
        "paymaster.signer vs SPONSOR_PAYMASTER_SIGNER_KEY",
        match,
        match ? `key address matches on-chain ${onchainSigner}` : `key address ${fromKey} != on-chain ${onchainSigner}`,
      );
    } else {
      record("paymaster.signer vs SPONSOR_PAYMASTER_SIGNER_KEY", false, "SPONSOR_PAYMASTER_SIGNER_KEY unset");
    }
  }

  // --- Level 2 binding ---
  let verifiedBinding: Level2Binding | undefined;
  if (!paymasterSignerKey || level2.enabled !== true) {
    record("level2.settings", false, level2.enabled === true ? "ok" : `Level 2 off: ${"warning" in level2 ? level2.warning : "incomplete"}`);
  } else {
    const verified = await verifyLevel2Binding({
      chainId,
      factory,
      paymaster,
      paymasterSigner: privateKeyToAccount(paymasterSignerKey as Hex).address,
      permit2,
      minPaymasterStake: minStake,
      reads: {
        getCode: (address) => client.getCode({ address }),
        factoryImplementation: (f) =>
          client.readContract({ address: f, abi: controlled4337FactoryAbi, functionName: "accountImplementation" }),
        implementationPolicy: async (implementation) => {
          const account = { address: implementation, abi: controlled4337AccountAbi } as const;
          const [entryPoint, expectedPaymaster, accountPermit2, accountFactory] = await Promise.all([
            client.readContract({ ...account, functionName: "entryPoint" }),
            client.readContract({ ...account, functionName: "expectedPaymaster" }),
            client.readContract({ ...account, functionName: "permit2" }),
            client.readContract({ ...account, functionName: "factory" }),
          ]);
          return { entryPoint, expectedPaymaster, permit2: accountPermit2, factory: accountFactory };
        },
        paymasterPolicy: async (pm) => {
          const [entryPoint, verifyingSigner, deposit, info] = await Promise.all([
            client.readContract({
              address: pm,
              abi: parseAbi(["function entryPoint() view returns (address)", "function verifyingSigner() view returns (address)", "function getDeposit() view returns (uint256)"]),
              functionName: "entryPoint",
            }),
            client.readContract({
              address: pm,
              abi: parseAbi(["function verifyingSigner() view returns (address)"]),
              functionName: "verifyingSigner",
            }),
            client.readContract({
              address: pm,
              abi: parseAbi(["function getDeposit() view returns (uint256)"]),
              functionName: "getDeposit",
            }),
            client.readContract({
              address: ENTRY,
              abi: entryPoint07Abi,
              functionName: "getDepositInfo",
              args: [pm],
            }),
          ]);
          return {
            entryPoint,
            verifyingSigner,
            deposit,
            staked: info.staked,
            stake: info.stake,
            unstakeDelaySec: info.unstakeDelaySec,
          };
        },
      },
    });
    if (verified.ok) {
      verifiedBinding = verified.binding;
      record(
        "level2.binding",
        true,
        `impl=${verified.binding.implementation} codeHash=${verified.binding.codeHash} deposit=${formatEther(verified.deposit)} ETH`,
      );
    } else {
      record("level2.binding", false, verified.errors.join("; "));
    }
  }

  // --- Bundler EntryPoint v0.7 ---
  try {
    const supported = (await bundlerRpc("eth_supportedEntryPoints", [])) as string[];
    const ok = Array.isArray(supported) && supported.some((e) => getAddress(e) === ENTRY);
    record(
      "bundler.EntryPoint v0.7",
      ok,
      ok ? `supports ${ENTRY}` : `supported=${JSON.stringify(supported)}`,
    );
  } catch (error) {
    record("bundler.EntryPoint v0.7", false, error instanceof Error ? error.message : String(error));
  }

  // --- Executor controller vs config ---
  let executor: Address | undefined;
  let controller: Address | undefined;
  let bindingImpl: Address | undefined;
  let deployed = false;

  if (sponsored.enabled !== true) {
    const reason =
      sponsored.enabled === false
        ? sponsored.warning ??
          (enabledFlag
            ? "enabled flag set but runtime incomplete"
            : "SPONSOR_ERC2612_EXECUTOR_ENABLED is not true (new plans stay on relayer)")
        : "not enabled";
    record("executor.config", false, reason);
  } else {
    const runtime = sponsored;
    controller = privateKeyToAccount(runtime.executorControllerKey).address;
    const impl = await client.readContract({
      address: runtime.factory,
      abi: controlled4337FactoryAbi,
      functionName: "accountImplementation",
    });
    bindingImpl = impl;
    const predicted = predictControlledAccount({
      factory: runtime.factory,
      implementation: impl,
      controller,
    });
    executor = runtime.executor;
    const addrOk = getAddress(executor) === getAddress(predicted);
    record(
      "executor.address vs controller",
      addrOk,
      addrOk
        ? `${executor} == factory.getAddress(controller=${controller}, 0)`
        : `config ${executor} != predicted ${predicted} for controller ${controller}`,
    );

    if (controller && getAddress(controller) === getAddress(onchainSigner ?? "0x0000000000000000000000000000000000000000")) {
      record(
        "executor.controller ≠ paymaster.signer (recommended)",
        false,
        "same address for both — allowed but recommended to split keys",
      );
    } else if (controller && onchainSigner) {
      record(
        "executor.controller ≠ paymaster.signer (recommended)",
        true,
        `controller=${controller} paymasterSigner=${onchainSigner}`,
      );
    }

    const code = await client.getCode({ address: executor });
    deployed = code !== undefined && code !== "0x";
    record("executor.deployment", true, deployed ? "already deployed" : "not deployed (UserOp will include factory createAccount)");

    if (deployed) {
      const onchainController = await client.readContract({
        address: executor,
        abi: controlled4337AccountAbi,
        functionName: "controller",
      });
      const ok = getAddress(onchainController) === getAddress(controller);
      record(
        "executor.on-chain controller",
        ok,
        ok ? `controller()=${onchainController}` : `controller()=${onchainController} != key ${controller}`,
      );
      const expectedPm = await client.readContract({
        address: executor,
        abi: controlled4337AccountAbi,
        functionName: "expectedPaymaster",
      });
      const pmOk = getAddress(expectedPm) === getAddress(paymaster);
      record(
        "executor.expectedPaymaster",
        pmOk,
        pmOk ? `expectedPaymaster=${expectedPm}` : `${expectedPm} != ${paymaster}`,
      );
    }

    const isOperator = await client.readContract({
      address: spender,
      abi: boundedSpenderAbi,
      functionName: "operator",
      args: [executor],
    });
    record(
      "executor.operator(spender)",
      isOperator,
      isOperator ? `operator(${executor})=true` : `operator(${executor})=false — admin must setOperator(executor, true)`,
    );
  }

  // --- Owner EOA readiness (permit-adjacent) ---
  const ownerIsPlaceholder = owner === getAddress("0x0000000000000000000000000000000000000001");
  if (ownerIsPlaceholder) {
    record("owner.canary identity", false, "Set CANARY_OWNER (or E2E_OWNER_ADDRESS) for owner checks");
  } else {
    try {
      const [tokenDisabled, remainingLifetime, erc2612Expiry, allowance, nonce] = await Promise.all([
        client.readContract({ address: spender, abi: boundedSpenderAbi, functionName: "tokenDisabled", args: [owner, token] }),
        client.readContract({ address: spender, abi: boundedSpenderAbi, functionName: "remainingLifetime", args: [owner, token] }),
        client.readContract({
          address: spender,
          abi: boundedSpenderAbi,
          functionName: "erc2612AuthorizationExpiry",
          args: [owner, token],
        }),
        client.readContract({
          address: token,
          abi: parseAbi(["function allowance(address,address) view returns (uint256)"]),
          functionName: "allowance",
          args: [owner, spender],
        }),
        client.readContract({
          address: token,
          abi: parseAbi(["function nonces(address) view returns (uint256)"]),
          functionName: "nonces",
          args: [owner],
        }),
      ]);
      const latest = await client.getBlock();
      record("owner.tokenDisabled", !tokenDisabled, tokenDisabled ? "tokenDisabled=true" : "false");
      record(
        "owner.remainingLifetime",
        remainingLifetime === 0n || remainingLifetime >= amount,
        `remainingLifetime=${remainingLifetime} (0 means unset / use defaults after activate); amount=${amount}`,
      );
      record(
        "owner.erc2612Expiry (pre-activate)",
        true,
        `erc2612AuthorizationExpiry=${erc2612Expiry} now=${latest.timestamp} (pre-activate often 0)`,
      );
      record("owner.permit.nonce", true, `token.nonces(owner)=${nonce} (canary Permit must use this nonce)`);
      record(
        "owner.allowance→spender (pre-activate)",
        true,
        `allowance=${allowance} (expect 0 before activate; post-activate ≥ ${amount})`,
      );
      const deadlineHint = latest.timestamp + 600n;
      record("owner.permit.deadline hint", true, `suggest deadline ≥ ${deadlineHint} (now+600s); must be > now at submit`);
    } catch (error) {
      record("owner.reads", false, error instanceof Error ? error.message : String(error));
    }
  }

  // --- Real Stub → estimate (no Final / no send / no state override) ---
  let estimateSummary: {
    planId: string;
    nonceKey: string;
    permitNonce: string;
    deadline: string;
    callGasLimit: bigint;
    verificationGasLimit: bigint;
    preVerificationGas: bigint;
    maxFeePerGas: bigint;
    maxPriorityFeePerGas: bigint;
    maxCostWei: bigint;
    withinCap: boolean;
    stateOverrideUsed: false;
    finalCalled: false;
    sendCalled: false;
  } | null = null;

  if (
    sponsored.enabled !== true ||
    executor === undefined ||
    controller === undefined ||
    bindingImpl === undefined ||
    verifiedBinding === undefined ||
    paymasterSignerKey === undefined ||
    level2.enabled !== true ||
    ownerIsPlaceholder
  ) {
    record(
      "estimate.real Stub→eth_estimateUserOperationGas",
      false,
      "skipped: need Executor enabled + Level 2 binding + CANARY_OWNER (and matching owner key for Permit)",
    );
  } else if (!ownerPermitKey || !/^0x[0-9a-fA-F]{64}$/.test(ownerPermitKey)) {
    record(
      "estimate.real Stub→eth_estimateUserOperationGas",
      false,
      "E2E_OWNER_PRIVATE_KEY (or CANARY_OWNER_KEY) missing/invalid — needed to sign accurate Permit (signature only)",
    );
  } else {
    const estimateExecutor = executor;
    const estimateController = controller;
    const estimateBinding = verifiedBinding;
    const policyId = level2.policyId;
    if (!/^0x[0-9a-fA-F]{64}$/.test(paymasterSignerKey)) {
      record("estimate.real Stub→eth_estimateUserOperationGas", false, "SPONSOR_PAYMASTER_SIGNER_KEY format invalid");
    } else {
    const estimatePaymasterKey = paymasterSignerKey as Hex;
    const ownerAccount = privateKeyToAccount(ownerPermitKey);
    if (getAddress(ownerAccount.address) !== getAddress(owner)) {
      record(
        "estimate.owner key matches CANARY_OWNER",
        false,
        `key address ${ownerAccount.address} != CANARY_OWNER ${owner}`,
      );
    } else {
      record("estimate.owner key matches CANARY_OWNER", true, owner);
      try {
        const block = await client.getBlock();
        const deadline = block.timestamp + 600n;
        const ctx = await readErc2612Context({ client, token, owner, deadline });
        if (ctx === null) {
          record("estimate.erc2612 context", false, "token/owner not EIP-2612 ready (domain or owner signing path)");
        } else {
          record(
            "estimate.erc2612 context",
            true,
            `nonce=${ctx.nonce} deadline=${ctx.deadline} domain=${ctx.domain.name}@${ctx.domain.version}`,
          );

          const typed = erc2612PermitTypedData(ctx, spender, amount);
          const permitSignature = await ownerAccount.signTypedData(typed);
          record("estimate.permit signed (not broadcast)", true, "EIP-2612 Permit signed for exact canary params");

          const planId = randomUUID();
          const planToken = toHex(randomBytes(32));
          const call = buildActivateErc2612SponsoredCall({
            spender,
            owner,
            token,
            value: amount,
            deadline: ctx.deadline,
            signature: permitSignature,
          });
          const authorizationExpiration = block.timestamp + BigInt(permitTtlSeconds);
          const expiresAt = block.timestamp + BigInt(paymasterValiditySeconds) + 1_200n;

          const issued: SponsoredPlanTerms = {
            version: SPONSORED_PLAN_VERSION,
            planId,
            policyId,
            chainId,
            controller: estimateController,
            executionAccount: estimateExecutor,
            accountFamily: "ERC4337",
            accountImplementation: estimateBinding.implementation,
            accountFactory: estimateBinding.factory,
            accountCodeHash: estimateBinding.codeHash,
            entryPoint: estimateBinding.entryPoint,
            expectedPaymaster: estimateBinding.paymaster,
            token,
            permit2,
            spender,
            amount,
            expiration: authorizationExpiration,
            createdAt: block.timestamp,
            expiresAt,
            calls: [call],
          };

          const sponsoredRecord: SponsoredRecord = {
            version: SPONSORED_PLAN_VERSION,
            policyId: issued.policyId,
            controller: issued.controller,
            executionAccount: issued.executionAccount,
            accountFamily: "ERC4337",
            accountImplementation: issued.accountImplementation,
            accountFactory: issued.accountFactory,
            accountCodeHash: issued.accountCodeHash,
            entryPoint: issued.entryPoint,
            expectedPaymaster: issued.expectedPaymaster,
            createdAt: issued.createdAt,
            calls: [call],
            planHash: computePlanHash(issued),
            clientTokenHash: hashPlanToken(planToken),
            state: "ISSUED",
            stubCount: 0,
            userOpNonce: null,
            costWei: null,
            paymaster: null,
            userOpHash: null,
            signedUserOp: null,
            planToken,
            txHash: null,
            grantedAmount: null,
            actualGasCost: null,
            error: null,
          };

          const plan: PermitPlanRecord = {
            planId,
            owner,
            chainId,
            token,
            permit2,
            spender,
            amount,
            method: "ERC2612",
            permitTtlSeconds,
            permit2Expiration: authorizationExpiration,
            createdBlock: block.number,
            expiresAt,
            erc2612Domain: {
              name: ctx.domain.name,
              version: ctx.domain.version,
            },
            permit: null,
            erc2612Permit: {
              nonce: ctx.nonce,
              deadline: ctx.deadline,
            },
            signature: permitSignature,
            activation: { status: "NONE", txHash: null, relayerNonce: null, grantedAmount: null, error: null },
            sponsored: sponsoredRecord,
          };

          const store = new MemoryPermitPlanStore();
          await store.insert(plan);
          const ledger = new MemorySponsorLedger(store);
          const paymasterSigner = privateKeyToAccount(estimatePaymasterKey);
          const gate = createPaymasterGate({
            chainId,
            policyId,
            binding: async () => estimateBinding,
            signPaymasterHash: (hash) => paymasterSigner.signMessage({ message: { raw: hash } }),
            validitySeconds: paymasterValiditySeconds,
            paymasterVerificationGasLimit,
            maxStubsPerPlan,
            maxOpCostWei,
            maxPriorityFeeWei,
            baseFeeMultiplier,
            maxPreVerificationGas,
            maxOpGas,
            budget: {
              globalDailyWei: env("SPONSOR_BUDGET_GLOBAL_DAILY_WEI")
                ? BigInt(env("SPONSOR_BUDGET_GLOBAL_DAILY_WEI")!)
                : null,
              policyDailyWei: env("SPONSOR_BUDGET_POLICY_DAILY_WEI")
                ? BigInt(env("SPONSOR_BUDGET_POLICY_DAILY_WEI")!)
                : null,
              ownerDailyWei: env("SPONSOR_BUDGET_OWNER_DAILY_WEI")
                ? BigInt(env("SPONSOR_BUDGET_OWNER_DAILY_WEI")!)
                : null,
              tokenDailyWei: env("SPONSOR_BUDGET_TOKEN_DAILY_WEI")
                ? BigInt(env("SPONSOR_BUDGET_TOKEN_DAILY_WEI")!)
                : null,
            },
            ratePerMinute: Number(env("SPONSOR_RATE_PER_MINUTE") ?? "30"),
            store,
            ledger,
            chain: {
              latestBlock: async () => {
                const b = await client.getBlock();
                return { number: b.number, timestamp: b.timestamp };
              },
              baseFeePerGas: async () => {
                const b = await client.getBlock();
                return b.baseFeePerGas ?? 0n;
              },
              getCode: (address) => client.getCode({ address }),
              accountController: async (account) =>
                client.readContract({
                  address: account,
                  abi: controlled4337AccountAbi,
                  functionName: "controller",
                }),
            },
            nowMs: () => Date.now(),
            log: () => undefined,
            logUserOperationSamples: false,
          });

          const callData = encodeFunctionData({
            abi: controlled4337AccountAbi,
            functionName: "execute",
            args: [call.to, call.value, call.data],
          });
          const nonceKey = executorNonceKeyForPlan(planId);
          const nonce = await client.readContract({
            address: ENTRY,
            abi: entryPoint07Abi,
            functionName: "getNonce",
            args: [estimateExecutor, nonceKey],
          });
          record(
            "estimate.plan nonce key",
            true,
            `planId=${planId} nonceKey=${nonceKey} packedNonce=${nonce} (not key=0)`,
          );

          let maxPriorityFeePerGas = maxPriorityFeeWei;
          try {
            const gasPrice = (await bundlerRpc("pimlico_getUserOperationGasPrice", [])) as {
              standard?: { maxFeePerGas?: string; maxPriorityFeePerGas?: string };
            };
            if (gasPrice.standard?.maxPriorityFeePerGas) {
              const quoted = BigInt(gasPrice.standard.maxPriorityFeePerGas);
              if (quoted < maxPriorityFeeWei) maxPriorityFeePerGas = quoted;
            }
          } catch {
            // optional bundler gas price helper
          }
          const baseFee = block.baseFeePerGas ?? 0n;
          const maxFeePerGas = baseFee * baseFeeMultiplier + maxPriorityFeePerGas;

          const userOp: Record<string, string> = {
            sender: estimateExecutor,
            nonce: toHex(nonce),
            callData,
            callGasLimit: toHex(400_000n),
            verificationGasLimit: toHex(deployed ? 300_000n : 900_000n),
            preVerificationGas: toHex(100_000n),
            maxFeePerGas: toHex(maxFeePerGas),
            maxPriorityFeePerGas: toHex(maxPriorityFeePerGas),
            signature:
              "0xfffffffffffffffffffffffffffffff0000000000000000000000000000000007aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1c",
            paymaster,
            paymasterVerificationGasLimit: toHex(paymasterVerificationGasLimit),
            paymasterPostOpGasLimit: toHex(0n),
          };
          if (!deployed) {
            userOp.factory = factory;
            userOp.factoryData = encodeFunctionData({
              abi: controlled4337FactoryAbi,
              functionName: "createAccount",
              args: [estimateController, 0n],
            });
          }

          const stubResponse = await gate({
            jsonrpc: "2.0",
            id: 1,
            method: "pm_getPaymasterStubData",
            params: [userOp, ENTRY, toHex(chainId), { planId, planToken }],
          });
          if (stubResponse.status !== 200) {
            record(
              "estimate.real Stub",
              false,
              `pm_getPaymasterStubData refused: ${JSON.stringify(stubResponse.body)}`,
            );
          } else {
            const stubBody = stubResponse.body as {
              result?: {
                paymaster?: string;
                paymasterData?: string;
                paymasterVerificationGasLimit?: string;
                paymasterPostOpGasLimit?: string;
              };
              error?: unknown;
            };
            if (stubBody.result?.paymasterData === undefined) {
              record("estimate.real Stub", false, `no stub result: ${JSON.stringify(stubResponse.body)}`);
            } else {
              record(
                "estimate.real Stub",
                true,
                `paymaster=${stubBody.result.paymaster} dataLen=${stubBody.result.paymasterData.length} (STUB only; Final not called)`,
              );
              userOp.paymaster = stubBody.result.paymaster ?? paymaster;
              userOp.paymasterData = stubBody.result.paymasterData;
              if (stubBody.result.paymasterVerificationGasLimit) {
                userOp.paymasterVerificationGasLimit = stubBody.result.paymasterVerificationGasLimit;
              }
              if (stubBody.result.paymasterPostOpGasLimit) {
                userOp.paymasterPostOpGasLimit = stubBody.result.paymasterPostOpGasLimit;
              }

              try {
                const estimated = (await bundlerRpc("eth_estimateUserOperationGas", [userOp, ENTRY])) as {
                  callGasLimit?: string;
                  verificationGasLimit?: string;
                  preVerificationGas?: string;
                };
                const callGasLimit = BigInt(estimated.callGasLimit ?? "0");
                const verificationGasLimit = BigInt(estimated.verificationGasLimit ?? "0");
                const preVerificationGas = BigInt(estimated.preVerificationGas ?? "0");
                const pmVerifHex = userOp.paymasterVerificationGasLimit ?? toHex(paymasterVerificationGasLimit);
                const pmVerif = BigInt(pmVerifHex);
                const totalGas = callGasLimit + verificationGasLimit + preVerificationGas + pmVerif;
                const maxCostWei = totalGas * maxFeePerGas;
                estimateSummary = {
                  planId,
                  nonceKey: nonceKey.toString(),
                  permitNonce: ctx.nonce.toString(),
                  deadline: ctx.deadline.toString(),
                  callGasLimit,
                  verificationGasLimit,
                  preVerificationGas,
                  maxFeePerGas,
                  maxPriorityFeePerGas,
                  maxCostWei,
                  withinCap: maxCostWei <= maxOpCostWei,
                  stateOverrideUsed: false,
                  finalCalled: false,
                  sendCalled: false,
                };
                record(
                  "estimate.real Stub→eth_estimateUserOperationGas",
                  estimateSummary.withinCap,
                  `deployed=${deployed} call=${callGasLimit} verif=${verificationGasLimit} pre=${preVerificationGas} ` +
                    `maxFee=${formatGwei(maxFeePerGas)} gwei priority=${formatGwei(maxPriorityFeePerGas)} gwei ` +
                    `maxCost=${formatEther(maxCostWei)} ETH cap=${formatEther(maxOpCostWei)} ETH ` +
                    `(no stateOverride; no Final; no send)`,
                );
              } catch (estimateError) {
                const msg = estimateError instanceof Error ? estimateError.message : String(estimateError);
                const unauthorized = /0x82b42900/i.test(msg);
                record(
                  "estimate.real Stub→eth_estimateUserOperationGas",
                  false,
                  unauthorized
                    ? `${msg} → Unauthorized() — expected while operator(executor)=false; after admin setOperator(true), re-run for fee numbers (still no Final/send unless confirmed)`
                    : msg,
                );
              }
            }
          }
        }
      } catch (error) {
        record(
          "estimate.real Stub→eth_estimateUserOperationGas",
          false,
          error instanceof Error ? error.message : String(error),
        );
      }
    }
    }
  }

  console.log("\n=== Summary ===");
  const failed = checks.filter((c) => !c.ok);
  console.log(`${checks.length - failed.length}/${checks.length} checks passed`);
  if (failed.length > 0) {
    console.log("Blocking:");
    for (const f of failed) console.log(`  - ${f.name}: ${f.detail}`);
  }

  console.log("\n=== Broadcast packet (fill after PASS; do not broadcast yet) ===");
  console.log(
    JSON.stringify(
      {
        validation: "VALIDATION PENDING",
        broadcastAuthorized: false,
        chain: { id: chainId, name: "sepolia" },
        contracts: {
          entryPoint: ENTRY,
          permit2,
          spender,
          factory,
          paymaster,
          executor: executor ?? null,
          executorController: controller ?? null,
          paymasterVerifyingSigner: onchainSigner ?? null,
          token,
          treasury: env("TREASURY_ADDRESS") ?? null,
        },
        authorization: {
          owner,
          amountRaw: amount.toString(),
          note: "User signs EIP-2612 Permit(owner, spender, amount, nonce, deadline); nonce must match token.nonces(owner) at prepare time",
        },
        fees: estimateSummary
          ? {
              source:
                "real canary Permit + in-process pm_getPaymasterStubData + eth_estimateUserOperationGas (no Final/send; no stateOverride)",
              planId: estimateSummary.planId,
              nonceKey: estimateSummary.nonceKey,
              permitNonce: estimateSummary.permitNonce,
              deadline: estimateSummary.deadline,
              callGasLimit: estimateSummary.callGasLimit.toString(),
              verificationGasLimit: estimateSummary.verificationGasLimit.toString(),
              preVerificationGas: estimateSummary.preVerificationGas.toString(),
              maxFeePerGasWei: estimateSummary.maxFeePerGas.toString(),
              maxPriorityFeePerGasWei: estimateSummary.maxPriorityFeePerGas.toString(),
              estimatedMaxCostWei: estimateSummary.maxCostWei.toString(),
              estimatedMaxCostEth: formatEther(estimateSummary.maxCostWei),
              capMaxOpCostWei: maxOpCostWei.toString(),
              capMaxOpCostEth: formatEther(maxOpCostWei),
              withinCap: estimateSummary.withinCap,
              stateOverrideUsed: estimateSummary.stateOverrideUsed,
              finalCalled: estimateSummary.finalCalled,
              sendCalled: estimateSummary.sendCalled,
            }
          : { source: "unavailable — fix estimate blockers and re-run" },
        budgets: {
          globalDailyWei: env("SPONSOR_BUDGET_GLOBAL_DAILY_WEI") ?? null,
          policyDailyWei: env("SPONSOR_BUDGET_POLICY_DAILY_WEI") ?? null,
        },
      },
      null,
      2,
    ),
  );

  if (failed.length > 0) process.exitCode = 2;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
