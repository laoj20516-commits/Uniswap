/**
 * Approved Sepolia canary: Stub → estimate → Final (budget reserve) → sign → send.
 * Amount: 1 test token (raw CANARY_AMOUNT). Cap: SPONSOR_MAX_OP_COST_WEI (0.01 ETH).
 * Never prints private keys.
 *
 *   npx tsx scripts/erc2612SponsoredExecutorCanary.ts
 */
import "dotenv/config";
import { randomBytes, randomUUID } from "node:crypto";
import {
  createPublicClient,
  formatEther,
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
import { erc2612PermitTypedData, readErc2612Context } from "../src/onboarding/erc2612.js";
import type { PermitPlanRecord, SponsoredRecord } from "../src/onboarding/permitPlan.js";
import { boundedSpenderAbi } from "../src/relayer/abi.js";
import {
  controlled4337AccountAbi,
  controlled4337FactoryAbi,
  verifyLevel2Binding,
  type Level2Binding,
} from "../src/sponsored/accounts.js";
import { createBundlerProxy } from "../src/sponsored/bundlerProxy.js";
import { resolveLevel2Settings } from "../src/sponsored/level2Settings.js";
import { createPaymasterGate } from "../src/sponsored/paymasterGate.js";
import {
  computePlanHash,
  ENTRY_POINT_V07,
  SPONSORED_PLAN_VERSION,
  type SponsoredPlanTerms,
} from "../src/sponsored/plan.js";
import { buildActivateErc2612SponsoredCall } from "../src/sponsored/sponsoredErc2612Call.js";
import { runSponsoredErc2612Activation } from "../src/sponsored/sponsoredErc2612AppSubmit.js";
import { resolveSponsoredErc2612Settings } from "../src/sponsored/sponsoredErc2612Settings.js";
import { MemoryPermitPlanStore, MemorySponsorLedger } from "../tests/permitPlanFakes.js";

function env(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value && value.length > 0 ? value : undefined;
}

function required(name: string): string {
  const value = env(name);
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

function normalizePrivateKey(raw: string | undefined, label: string): Hex {
  const trimmed = raw?.trim().replace(/^['"]|['"]$/g, "");
  if (!trimmed) throw new Error(`${label} missing`);
  const withPrefix = trimmed.startsWith("0x") ? trimmed : /^[0-9a-fA-F]{64}$/.test(trimmed) ? `0x${trimmed}` : trimmed;
  if (!/^0x[0-9a-fA-F]{64}$/.test(withPrefix)) throw new Error(`${label} invalid`);
  return withPrefix as Hex;
}

function hashPlanToken(tokenHex: string): Hex {
  return keccak256(`0x${tokenHex.slice(2).toLowerCase()}`);
}

const rpcUrl = env("SEPOLIA_RPC_URL") ?? required("RPC_URL");
const client = createPublicClient({ chain: sepolia, transport: http(rpcUrl) });

const chainId = Number(env("CHAIN_ID") ?? sepolia.id);
const factory = getAddress(required("CONTROLLED_ACCOUNT_FACTORY"));
const paymaster = getAddress(required("SPONSOR_PAYMASTER_ADDRESS"));
const permit2 = getAddress(required("PERMIT2_ADDRESS"));
const spender = getAddress(required("SPENDER_ADDRESS"));
const bundlerUrl = required("BUNDLER_URL");
const paymasterSignerKey = normalizePrivateKey(env("SPONSOR_PAYMASTER_SIGNER_KEY"), "SPONSOR_PAYMASTER_SIGNER_KEY");
const controllerKey = normalizePrivateKey(
  env("SPONSOR_ERC2612_EXECUTOR_CONTROLLER_KEY"),
  "SPONSOR_ERC2612_EXECUTOR_CONTROLLER_KEY",
);
const executor = getAddress(required("SPONSOR_ERC2612_EXECUTOR"));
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

const owner = getAddress(env("CANARY_OWNER") ?? required("E2E_OWNER_ADDRESS"));
const token = getAddress(env("CANARY_TOKEN") ?? required("E2E_TOKEN_ADDRESS"));
const amount = BigInt(env("CANARY_AMOUNT") ?? "1000000");
const ownerKey = normalizePrivateKey(env("CANARY_OWNER_KEY") ?? env("E2E_OWNER_PRIVATE_KEY"), "owner permit key");

const APPROVED_MAX_OP_COST = 10n ** 16n; // 0.01 ETH
const APPROVED_AMOUNT = 1_000_000n; // 1 test token (6 decimals)

async function main(): Promise<void> {
  if (chainId !== sepolia.id) throw new Error(`Expected Sepolia, got chainId=${chainId}`);
  if (amount !== APPROVED_AMOUNT) {
    throw new Error(`CANARY_AMOUNT ${amount} != approved 1 token raw ${APPROVED_AMOUNT}`);
  }
  if (maxOpCostWei > APPROVED_MAX_OP_COST) {
    throw new Error(`SPONSOR_MAX_OP_COST_WEI ${maxOpCostWei} exceeds approved cap ${APPROVED_MAX_OP_COST}`);
  }

  const ownerAccount = privateKeyToAccount(ownerKey);
  if (getAddress(ownerAccount.address) !== owner) {
    throw new Error(`Owner key ${ownerAccount.address} != CANARY_OWNER ${owner}`);
  }

  const level2 = resolveLevel2Settings({
    accountFactory: factory,
    paymaster,
    paymasterSignerKey,
    policyId: env("SPONSOR_POLICY_ID"),
    bundlerUrl,
    paymasterValiditySeconds,
    reservationHoldSeconds: Number(env("SPONSOR_RESERVATION_HOLD_SECONDS") ?? 3600),
    globalDailyWei: env("SPONSOR_BUDGET_GLOBAL_DAILY_WEI") ? BigInt(env("SPONSOR_BUDGET_GLOBAL_DAILY_WEI")!) : undefined,
    policyDailyWei: env("SPONSOR_BUDGET_POLICY_DAILY_WEI") ? BigInt(env("SPONSOR_BUDGET_POLICY_DAILY_WEI")!) : undefined,
    minPaymasterStakeWei: minStake,
  });
  if (level2.enabled !== true) throw new Error(`Level 2 off: ${"warning" in level2 ? level2.warning : "incomplete"}`);

  const sponsored = resolveSponsoredErc2612Settings({
    enabled: true,
    executor,
    executorControllerKey: controllerKey,
    level2,
  });
  if (sponsored.enabled !== true) {
    throw new Error(sponsored.warning ?? "Sponsored ERC2612 Executor not enabled");
  }

  const isOperator = await client.readContract({
    address: spender,
    abi: boundedSpenderAbi,
    functionName: "operator",
    args: [executor],
  });
  if (!isOperator) throw new Error(`operator(${executor})=false — abort canary`);

  const verified = await verifyLevel2Binding({
    chainId,
    factory,
    paymaster,
    paymasterSigner: privateKeyToAccount(paymasterSignerKey).address,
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
            abi: parseAbi(["function entryPoint() view returns (address)"]),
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
            address: ENTRY_POINT_V07,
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
  if (!verified.ok) throw new Error(`Level 2 binding failed: ${verified.errors.join("; ")}`);
  const binding: Level2Binding = verified.binding;

  const block = await client.getBlock();
  const deadline = block.timestamp + 600n;
  const ctx = await readErc2612Context({ client, token, owner, deadline });
  if (ctx === null) throw new Error("EIP-2612 context unavailable for canary owner/token");

  console.log(
    JSON.stringify({
      phase: "permit_context",
      owner,
      token,
      amount: amount.toString(),
      nonce: ctx.nonce.toString(),
      deadline: ctx.deadline.toString(),
      maxOpCostEth: formatEther(maxOpCostWei),
      executor,
      operator: true,
    }),
  );

  const permitSignature = await ownerAccount.signTypedData(erc2612PermitTypedData(ctx, spender, amount));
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
  const controller = privateKeyToAccount(controllerKey).address;

  const issued: SponsoredPlanTerms = {
    version: SPONSORED_PLAN_VERSION,
    planId,
    policyId: level2.policyId,
    chainId,
    controller,
    executionAccount: executor,
    accountFamily: "ERC4337",
    accountImplementation: binding.implementation,
    accountFactory: binding.factory,
    accountCodeHash: binding.codeHash,
    entryPoint: binding.entryPoint,
    expectedPaymaster: binding.paymaster,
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
    erc2612Domain: { name: ctx.domain.name, version: ctx.domain.version },
    permit: null,
    erc2612Permit: { nonce: ctx.nonce, deadline: ctx.deadline },
    signature: permitSignature,
    activation: { status: "NONE", txHash: null, relayerNonce: null, grantedAmount: null, error: null },
    sponsored: sponsoredRecord,
  };

  const store = new MemoryPermitPlanStore();
  await store.insert(plan);
  const ledger = new MemorySponsorLedger(store);
  const paymasterSigner = privateKeyToAccount(paymasterSignerKey);

  const budget = {
    globalDailyWei: env("SPONSOR_BUDGET_GLOBAL_DAILY_WEI") ? BigInt(env("SPONSOR_BUDGET_GLOBAL_DAILY_WEI")!) : null,
    policyDailyWei: env("SPONSOR_BUDGET_POLICY_DAILY_WEI") ? BigInt(env("SPONSOR_BUDGET_POLICY_DAILY_WEI")!) : null,
    ownerDailyWei: env("SPONSOR_BUDGET_OWNER_DAILY_WEI") ? BigInt(env("SPONSOR_BUDGET_OWNER_DAILY_WEI")!) : null,
    tokenDailyWei: env("SPONSOR_BUDGET_TOKEN_DAILY_WEI") ? BigInt(env("SPONSOR_BUDGET_TOKEN_DAILY_WEI")!) : null,
  };

  const gate = createPaymasterGate({
    chainId,
    policyId: level2.policyId,
    binding: async () => binding,
    signPaymasterHash: (hash) => paymasterSigner.signMessage({ message: { raw: hash } }),
    validitySeconds: paymasterValiditySeconds,
    paymasterVerificationGasLimit,
    maxStubsPerPlan,
    maxOpCostWei,
    maxPriorityFeeWei,
    baseFeeMultiplier,
    maxPreVerificationGas,
    maxOpGas,
    budget,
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
    log: (event) => console.log(JSON.stringify({ phase: "gate", ...event })),
    logUserOperationSamples: false,
  });

  const bundler = createBundlerProxy({
    chainId,
    bundlerUrl,
    binding: async () => binding,
    hasSponsorablePlan: (sender) => store.hasSponsorablePlan(sender, BigInt(Math.floor(Date.now() / 1000))),
    ratePerMinute: Number(env("SPONSOR_RATE_PER_MINUTE") ?? "30"),
    nowMs: () => Date.now(),
    log: (event) => console.log(JSON.stringify({ phase: "bundler", ...event })),
  });

  console.log(JSON.stringify({ phase: "submit_start", planId, validation: "CANARY APPROVED", final: true, send: true }));

  const outcome = await runSponsoredErc2612Activation({
    chainId,
    spender,
    settings: sponsored,
    binding,
    plan,
    signature: permitSignature,
    planToken,
    client,
    baseFeePerGas: async () => {
      const b = await client.getBlock();
      return b.baseFeePerGas ?? 0n;
    },
    maxPriorityFeeWei,
    gate,
    bundler,
    ledger,
    persistSignedUserOp: async (packed, userOpHash) => {
      await store.saveSponsoredSignedUserOp(planId, packed, userOpHash);
      console.log(JSON.stringify({ phase: "persisted_signed_user_op", userOpHash }));
    },
  });

  console.log(JSON.stringify({ phase: "submit_outcome", outcome }));

  const [allowance, expiry, remainingLifetime, tokenDisabled] = await Promise.all([
    client.readContract({
      address: token,
      abi: parseAbi(["function allowance(address,address) view returns (uint256)"]),
      functionName: "allowance",
      args: [owner, spender],
    }),
    client.readContract({
      address: spender,
      abi: boundedSpenderAbi,
      functionName: "erc2612AuthorizationExpiry",
      args: [owner, token],
    }),
    client.readContract({
      address: spender,
      abi: boundedSpenderAbi,
      functionName: "remainingLifetime",
      args: [owner, token],
    }),
    client.readContract({
      address: spender,
      abi: boundedSpenderAbi,
      functionName: "tokenDisabled",
      args: [owner, token],
    }),
  ]);

  const latest = await client.getBlock();
  const readback = {
    allowance: allowance.toString(),
    erc2612AuthorizationExpiry: expiry.toString(),
    remainingLifetime: remainingLifetime.toString(),
    tokenDisabled,
    now: latest.timestamp.toString(),
    allowanceOk: allowance >= amount,
    expiryOk: expiry > latest.timestamp,
  };
  console.log(JSON.stringify({ phase: "eoa_readback", ...readback }));

  if (outcome.kind !== "submitted" || !readback.allowanceOk || !readback.expiryOk) {
    process.exitCode = 2;
    console.log(
      JSON.stringify({
        phase: "canary_result",
        ok: false,
        validation: "VALIDATION PENDING — canary did not fully confirm",
      }),
    );
    return;
  }

  console.log(
    JSON.stringify({
      phase: "canary_result",
      ok: true,
      txHash: outcome.hash,
      planId,
      amount: amount.toString(),
      maxOpCostEth: formatEther(maxOpCostWei),
      note: "User EOA ACTIVE via sponsored Executor path; Final+send completed under approved caps",
    }),
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
