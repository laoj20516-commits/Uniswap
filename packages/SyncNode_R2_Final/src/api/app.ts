import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import express from "express";
import { z, ZodError } from "zod";
import { getAddress, toHex, type Address, type PublicClient } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import type { config as appConfig } from "../config.js";
import { NumericBoundsError, finitePositiveUint160, positiveUint160 } from "../amount.js";
import { buildERC20Approval, readErc20Allowance } from "../approval.js";
import { requireInternalApiKey } from "../auth/middleware.js";
import { REQUEST_LOCKDOWN_TYPES, syncNodeAuthDomain, verifyOwnerLockdownRequest } from "../auth/eip712.js";
import { normalizeSignature } from "../db/store.js";
import { delegateFromCode, isDelegatedTo } from "../gas/eip7702.js";
import { buildAccountRevocationCalls } from "../onboarding/accountAuthorization.js";
import { ApprovalPlanError, NoSponsoredApprovalError, planApproval } from "../onboarding/approvalPlan.js";
import { ERC2612_DEADLINE_SECONDS, readErc2612Context } from "../onboarding/erc2612.js";
import {
  ERC2612_PROBE_TTL_MS,
  ERC2612_PROBE_VALUE,
  createErc2612ProbeCache,
  probeErc2612Permit,
  readTokenFingerprint,
} from "../onboarding/erc2612Probe.js";
import {
  DELEGATE_REVOKE_TYPES,
  DelegateFlowError,
  bootstrapDelegatedOwner,
  buildDelegatePolicy,
  delegateDisclosure,
  delegateStatus,
  relayOwnerRevoke,
  type DelegatePolicy,
  type DelegateTerms,
} from "../onboarding/delegate7702.js";
import { Erc2612RelayError, relayErc2612Permit } from "../onboarding/erc2612Relay.js";
import {
  PermitPlanError,
  activatePermitPlan,
  createPermitPlan,
  preparePlanPermit,
  readActivationStatus,
  reportWalletCallsStatus,
  type AccountBatchSponsorship,
  type ActivationStatusView,
  type PermitPlanDeps,
} from "../onboarding/permitPlan.js";
import { AccountRefusal, cachedLevel2Binding, verifyLevel2Binding, type Level2Binding } from "../sponsored/accounts.js";
import { createBundlerProxy, type BundlerProxy } from "../sponsored/bundlerProxy.js";
import { readExecutionAccountStatus } from "../sponsored/executionAccountStatus.js";
import { resolveLevel2Settings } from "../sponsored/level2Settings.js";
import { createPaymasterGate, type PaymasterGate } from "../sponsored/paymasterGate.js";
import { createSponsorRecovery, type SponsorRecovery } from "../sponsored/recovery.js";
import {
  resolveSponsoredErc2612Settings,
  sponsoredErc2612RuntimeFor,
} from "../sponsored/sponsoredErc2612Settings.js";
import { runSponsoredErc2612Activation } from "../sponsored/sponsoredErc2612AppSubmit.js";
import { createPermitPlanChain } from "../onboarding/permitPlanChain.js";
import { resolveDirect4337Settings } from "../level3/direct4337Config.js";
import { assembleDirect4337Service, mountDirect4337 } from "../level3/direct4337Service.js";
import { OperationIdError, normalizeOperationId } from "../operationId.js";
import {
  buildLockdownCalldata,
  buildSetTokenDisabledCalldata,
  createPermit2PublicClient,
  readSpenderLimits,
  readSpenderPullState,
} from "../permit2/client.js";
import { computePullCapacity } from "../permit2/ownerControls.js";
import { ExecutionPolicyError } from "../policy.js";
import type { Runtime } from "../runtime.js";
import { isAllowedToken } from "../tokenAllowlist.js";
import type { ExecutionRequest, PermitBatch, PermitDetails, PermitSingle } from "../types.js";

export type AppConfig = Pick<
  typeof appConfig,
  | "chainId"
  | "rpc"
  | "internalApiKey"
  | "authVerifyingContract"
  | "permit2Address"
  | "spenderAddress"
  | "allowedTokens"
  | "bundlerUrl"
  | "level2"
  | "permit2ApprovalTtlSeconds"
  | "treasuryAddress"
  | "delegateAmountTiers"
  | "delegateBootstrapWindowSeconds"
  | "permitPlanTtlSeconds"
  | "permitSigDeadlineSeconds"
  | "permitPlanConfirmations"
  | "erc2612Enabled"
  | "erc2612Delegates"
  | "sponsor"
  | "sponsoredErc2612"
  | "rpcUrl"
  | "level3Direct"
>;

const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/);
const decimal = z.string().regex(/^\d+$/);
const hexSig = z.string().regex(/^0x([0-9a-fA-F]{2})+$/);
const bytes32 = z.string().regex(/^0x[0-9a-fA-F]{64}$/);
const unixSeconds = z.number().int().nonnegative();
const planId = z.string().uuid();
const permitDetails = z.object({ token: address, amount: decimal, expiration: decimal, nonce: decimal });
const executionRequestBody = z.object({ operationId: bytes32, owner: address, token: address, amount: decimal });
const delegatePolicyBody = z.object({
  permit2: address,
  spender: address,
  token: address,
  relayer: address,
  amount: decimal,
  permit2Ttl: z.number().int().positive(),
  bootstrapDeadline: z.number().int().positive(),
});
const signedAuthorizationBody = z.object({
  chainId: z.number().int().nonnegative(),
  address,
  nonce: z.number().int().nonnegative(),
  r: bytes32,
  s: bytes32,
  yParity: z.number().int().min(0).max(1),
});

function toDelegatePolicy(body: z.infer<typeof delegatePolicyBody>): DelegatePolicy {
  return {
    permit2: getAddress(body.permit2),
    spender: getAddress(body.spender),
    token: getAddress(body.token),
    relayer: getAddress(body.relayer),
    amount: finitePositiveUint160(BigInt(body.amount), "policy amount"),
    permit2Ttl: body.permit2Ttl,
    bootstrapDeadline: body.bootstrapDeadline,
  };
}

const STANDING_AUTHORIZATION_NOTE =
  "The owner's authorization — an account batch (ERC-20 approve(Permit2) + Permit2.approve(spender) + " +
  "activatePermit2Allowance), a Permit2 signature, or an EIP-2612 signature — is a standing authorization: " +
  "the operator may pull within the Permit2 allowance (or, for an EIP-2612 direct authorization, the ERC-20 " +
  "allowance until its on-chain expiry) and the spender's per-pull, daily and lifetime limits without a " +
  "per-pull owner signature.";

const LEVEL2_BINDING_TTL_MS = 60_000;

function nowSeconds(): bigint {
  return BigInt(Math.floor(Date.now() / 1000));
}

function toPermitDetails(details: z.infer<typeof permitDetails>): PermitDetails {
  const amount = BigInt(details.amount);
  finitePositiveUint160(amount, "Permit2 amount");
  return {
    token: getAddress(details.token),
    amount,
    expiration: BigInt(details.expiration),
    nonce: BigInt(details.nonce),
  };
}

function toExecutionRequest(body: z.infer<typeof executionRequestBody>): ExecutionRequest {
  return {
    operationId: normalizeOperationId(body.operationId),
    owner: getAddress(body.owner),
    token: getAddress(body.token),
    amount: positiveUint160(BigInt(body.amount), "pull amount"),
  };
}

/** Builds the HTTP API. `runtime.relayer` must use the API relayer key, not the worker's. */
export function createApp(
  config: AppConfig,
  runtime: Runtime,
  publicClient: PublicClient = createPermit2PublicClient(config.rpc, config.chainId),
): express.Express {
  return createApiServer(config, runtime, publicClient).app;
}

function logJson(event: Record<string, unknown>): void {
  console.log(JSON.stringify({ at: new Date().toISOString(), ...event }));
}

/**
 * The HTTP API plus the sponsor reservation recovery loop. The caller starts `recovery` (when
 * sponsorship is configured) and stops it on shutdown.
 */
export function createApiServer(
  config: AppConfig,
  runtime: Runtime,
  publicClient: PublicClient = createPermit2PublicClient(config.rpc, config.chainId),
): { app: express.Express; recovery: SponsorRecovery | null } {
  const { store, relayer, executor, queue } = runtime;
  const requireInternal = requireInternalApiKey(config.internalApiKey);
  const app = express();
  app.use(express.json({ limit: "128kb" }));
  app.set("json replacer", (_key: string, value: unknown) => (typeof value === "bigint" ? value.toString() : value));

  const erc2612Probe = createErc2612ProbeCache({
    chainId: config.chainId,
    ttlMs: ERC2612_PROBE_TTL_MS,
    nowMs: () => Date.now(),
    fingerprint: (token) => readTokenFingerprint(publicClient, token),
    probe: (token) =>
      probeErc2612Permit({ client: publicClient, token, spender: config.spenderAddress, value: ERC2612_PROBE_VALUE }),
  });

  async function isTokenSupported(token: Address): Promise<boolean> {
    return isAllowedToken(config.allowedTokens, token);
  }

  function unsupportedToken(tokens: readonly Address[]): Address | undefined {
    return tokens.find((token) => !isAllowedToken(config.allowedTokens, token));
  }

  app.get("/health", (_req, res) => res.json({ ok: true, chainId: config.chainId }));

  /**
   * Level 3 capability probe (internal). Empty MetaMask allowlist ⇒ unsupported.
   * Does not issue Controlled4337 plans and does not claim wallet compatibility.
   */
  app.get("/api/level3/config", requireInternal, (_req, res) => {
    res.json({
      enabled: true,
      chainId: config.chainId,
      level3WalletSupport: "unsupported",
      phase0AllowlistEmpty: true,
      message:
        "Level 3 MetaMask EIP-7702 adapter allowlist is empty; keep Level 2 / ERC-2612 until Phase 0 real-wallet proof",
    });
  });

  app.post("/api/level3/capabilities", requireInternal, async (req, res, next) => {
    try {
      const { createLevel3AccountAdapter } = await import("../level3/accountAdapter.js");
      const body = z.object({ owner: address, chainId: z.number().int().positive() }).parse(req.body);
      if (body.chainId !== config.chainId) {
        res.status(400).json({ error: "chainId does not match this SyncNode" });
        return;
      }
      const adapter = createLevel3AccountAdapter({
        getCode: (account) => publicClient.getCode({ address: account }),
      });
      res.json(await adapter.inspectAccount(getAddress(body.owner), body.chainId));
    } catch (error) {
      next(error);
    }
  });

  /**
   * Level 3 Direct4337 (V6.4.2), internal only. Off unless LEVEL3_DIRECT4337_ENABLED and every
   * shared Level 2 / config check passes and the service assembles; otherwise 404 with the reason
   * logged. The legacy EIP-7702 /api/level3/config and /capabilities above stay unsupported.
   */
  const level3Direct = mountDirect4337({
    flagEnabled: config.level3Direct.enabled,
    resolve: () =>
      resolveDirect4337Settings(config.level3Direct, (path) => readFileSync(path, "utf8"), {
        chainId: config.chainId,
        allowedTokens: config.allowedTokens,
        bundlerUrl: config.bundlerUrl,
        paymaster: config.level2.paymaster,
        paymasterSignerKey: config.level2.paymasterSignerKey,
        paymasterValiditySeconds: config.level2.paymasterValiditySeconds,
        paymasterVerificationGasLimit: config.level2.paymasterVerificationGasLimit,
        minPaymasterStakeWei: config.level2.minPaymasterStakeWei,
        globalDailyWei: config.sponsor.globalDailyWei,
        maxOpCostWei: config.sponsor.maxOpCostWei,
        maxOpGas: config.sponsor.maxOpGas,
        maxPreVerificationGas: config.sponsor.maxPreVerificationGas,
        maxPriorityFeeWei: config.sponsor.maxPriorityFeeWei,
      }),
    assemble: (settings) =>
      assembleDirect4337Service({
        settings,
        pool: store.pool,
        rpcUrl: config.rpcUrl,
        internalApiKey: config.internalApiKey,
        log: logJson,
      }),
    requireInternal,
    log: logJson,
  });
  app.use("/api/level3/direct", level3Direct.router);

  /** Public: EIP-712 schema for owner requests to this backend, plus the authorization boundary. */
  app.get("/api/auth/typed-data", (_req, res) => {
    res.json({
      backendRequests: {
        domain: syncNodeAuthDomain(config.chainId, config.authVerifyingContract),
        types: { RequestLockdownCalldata: REQUEST_LOCKDOWN_TYPES.RequestLockdownCalldata },
      },
      authorization: STANDING_AUTHORIZATION_NOTE,
      revocation:
        "Owner calls BoundedPermit2Spender.setTokenDisabled(token, true) and/or Permit2.lockdown " +
        "(POST /api/permit2/lockdown-calldata). The backend has no revoke that cancels on-chain allowance.",
    });
  });

  /**
   * Public: effective pull capacity. Permit2 allowance alone overstates it — the spender's
   * lifetime budget, per-pull / daily limits and the owner's kill switch also apply.
   */
  app.get("/api/permit2/allowance", async (req, res, next) => {
    try {
      const owner = getAddress(address.parse(req.query.owner));
      const token = getAddress(address.parse(req.query.token));
      const state = await readSpenderPullState({
        client: publicClient,
        permit2: config.permit2Address,
        spender: config.spenderAddress,
        owner,
        token,
      });
      const capacity = computePullCapacity(state);
      res.json({
        owner,
        token,
        spender: config.spenderAddress,
        supported: isAllowedToken(config.allowedTokens, token),
        tokenDisabled: state.tokenDisabled,
        source: state.source,
        permit2: {
          amount: state.permit2Amount,
          expiration: state.permit2Expiration,
          nonce: state.permit2Nonce,
        },
        erc2612Direct: {
          allowance: state.erc20Allowance,
          expiration: state.erc20Expiration,
        },
        spenderLimits: {
          remainingLifetime: state.remainingLifetime,
          maxPerPull: state.maxPerPull,
          maxPerDay: state.maxPerDay,
          spentToday: state.spentToday,
        },
        chainTimestamp: state.chainTimestamp,
        pullableNow: capacity.pullableNow,
        limitedBy: capacity.limitedBy,
      });
    } catch (error) {
      next(error);
    }
  });

  /**
   * Public: how the owner authorizes the spender without paying gas, given wallet capabilities.
   * Account owners get one sponsored batch (`plan.calls`); pulls are always relayed afterwards.
   */
  app.post("/api/onboarding/approval-plan", async (req, res, next) => {
    try {
      const body = z
        .object({
          owner: address,
          token: address,
          requiredAmount: decimal,
          wallet: z.object({
            supports4337: z.boolean(),
            // Accepted for older clients, but never selects the retired two-signature path.
            supports7702: z.boolean().optional(),
          }),
        })
        .parse(req.body);
      const owner = getAddress(body.owner);
      const token = getAddress(body.token);
      if (!(await isTokenSupported(token))) {
        return res.status(400).json({ error: `Token ${token} is not served by this backend` });
      }
      const currentAllowance = await readErc20Allowance({
        client: publicClient,
        token,
        owner,
        spender: config.permit2Address,
      });
      const requiredAmount = BigInt(body.requiredAmount);
      const ownerContext =
        config.erc2612Enabled && currentAllowance < requiredAmount
          ? await readErc2612Context({
              client: publicClient,
              token,
              owner,
              deadline: nowSeconds() + ERC2612_DEADLINE_SECONDS,
              allowed7702Delegates: config.erc2612Delegates,
            })
          : null;
      const probe = ownerContext ? await erc2612Probe.check(token) : null;
      const erc2612 =
        ownerContext &&
        probe?.kind === "COMPATIBLE" &&
        probe.domain.name === ownerContext.domain.name &&
        probe.domain.version === ownerContext.domain.version
          ? ownerContext
          : null;
      const plan = planApproval({
        token,
        permit2: config.permit2Address,
        spender: config.spenderAddress,
        requiredAmount,
        currentAllowance,
        ...(erc2612 ? { erc2612 } : {}),
        wallet: { supports4337: body.wallet.supports4337 },
        runtime: {
          relayerReady: true,
          // Wallet-sent ERC-4337 approvals are not sponsored: smart-account owners use the Level 2
          // ACCOUNT_BATCH plan (POST /api/permit2/plans).
          erc4337Ready: false,
        },
        permit2Expiration: nowSeconds() + BigInt(config.permit2ApprovalTtlSeconds),
      });
      res.json({ owner, currentAllowance, plan, authorization: STANDING_AUTHORIZATION_NOTE });
    } catch (error) {
      next(error);
    }
  });

  /**
   * Internal only: activate the owner's EIP-2612 permit for BoundedSpender (relayer pays gas).
   * This single signature is the owner's whole authorization; no Permit2 step follows. Internal
   * so the public cannot make the relayer spend gas.
   */
  app.post("/api/onboarding/erc2612-permit", requireInternal, async (req, res, next) => {
    try {
      const body = z
        .object({
          owner: address,
          token: address,
          value: decimal,
          deadline: decimal,
          signature: hexSig,
        })
        .parse(req.body);
      const result = await relayErc2612Permit(
        {
          spender: config.spenderAddress,
          nowSeconds,
          isTokenSupported,
          readContext: (args) =>
            readErc2612Context({ client: publicClient, ...args, allowed7702Delegates: config.erc2612Delegates }),
          submitActivation: (call) => relayer.activateErc2612Permit(call),
          waitForReceipt: (hash) => relayer.wait(hash),
        },
        {
          owner: getAddress(body.owner),
          token: getAddress(body.token),
          value: BigInt(body.value),
          deadline: BigInt(body.deadline),
          signature: normalizeSignature(body.signature),
        },
      );
      res.status(result.status === "UNKNOWN" ? 202 : 200).json(result);
    } catch (error) {
      next(error);
    }
  });

  const planChain = createPermitPlanChain({
    client: publicClient,
    chainId: config.chainId,
    permit2: config.permit2Address,
    spender: config.spenderAddress,
    erc2612Probe,
    erc2612Delegates: config.erc2612Delegates,
  });

  // Level 2 sponsorship: Controlled4337Account factory + SponsoredPlanPaymaster + its signer key + a
  // policy id. The generation is verified on chain (lazily, retried after a failure) before any plan
  // is issued or signed for under it.
  const { level2 } = config;
  const level2Settings = resolveLevel2Settings({
    accountFactory: level2.accountFactory,
    paymaster: level2.paymaster,
    paymasterSignerKey: level2.paymasterSignerKey,
    policyId: level2.policyId,
    bundlerUrl: config.bundlerUrl,
    paymasterValiditySeconds: level2.paymasterValiditySeconds,
    reservationHoldSeconds: config.sponsor.reservationHoldSeconds,
    globalDailyWei: config.sponsor.globalDailyWei,
    policyDailyWei: config.sponsor.policyDailyWei,
    minPaymasterStakeWei: level2.minPaymasterStakeWei,
  });
  if (!level2Settings.enabled && level2Settings.warning !== null) console.warn(level2Settings.warning);
  const sponsoredErc2612Settings = resolveSponsoredErc2612Settings({
    enabled: config.sponsoredErc2612.enabled,
    executor: config.sponsoredErc2612.executor,
    executorControllerKey: config.sponsoredErc2612.executorControllerKey,
    level2: level2Settings,
  });
  if (!sponsoredErc2612Settings.enabled && sponsoredErc2612Settings.warning !== null) {
    console.warn(sponsoredErc2612Settings.warning);
  }
  const paymasterSigner = level2Settings.enabled
    ? {
        factory: level2Settings.factory,
        paymaster: level2Settings.paymaster,
        policyId: level2Settings.policyId,
        bundlerUrl: level2Settings.bundlerUrl,
        minPaymasterStakeWei: level2Settings.minPaymasterStakeWei,
        account: privateKeyToAccount(level2Settings.paymasterSignerKey),
      }
    : null;
  const readLevel2Binding =
    paymasterSigner === null
      ? null
      : cachedLevel2Binding(
          () =>
            verifyLevel2Binding({
              chainId: config.chainId,
              factory: paymasterSigner.factory,
              paymaster: paymasterSigner.paymaster,
              paymasterSigner: paymasterSigner.account.address,
              permit2: config.permit2Address,
              minPaymasterStake: paymasterSigner.minPaymasterStakeWei,
              reads: planChain,
            })
              .then((verified) => {
                if (!verified.ok) throw new Error(verified.errors.join("; "));
                logJson({
                  event: "level2-binding-verified",
                  factory: verified.binding.factory,
                  implementation: verified.binding.implementation,
                  paymaster: verified.binding.paymaster,
                  deposit: verified.deposit.toString(),
                });
                return verified.binding;
              })
              .catch((error: unknown) => {
                logJson({ event: "level2-binding-unverified", error: error instanceof Error ? error.message : String(error) });
                throw error;
              }),
          LEVEL2_BINDING_TTL_MS,
          () => Date.now(),
        );
  function level2Binding(): Promise<Level2Binding> {
    if (readLevel2Binding === null) return Promise.reject(new Error("Level 2 sponsorship is not configured"));
    return readLevel2Binding();
  }
  const sponsorship: AccountBatchSponsorship | null =
    paymasterSigner === null ? null : { policyId: paymasterSigner.policyId, binding: level2Binding };
  const sponsorLimits = {
    globalDailyWei: config.sponsor.globalDailyWei ?? null,
    policyDailyWei: config.sponsor.policyDailyWei ?? null,
    ownerDailyWei: config.sponsor.ownerDailyWei ?? null,
    tokenDailyWei: config.sponsor.tokenDailyWei ?? null,
  };
  const gate: PaymasterGate | null =
    paymasterSigner === null
      ? null
      : createPaymasterGate({
          chainId: config.chainId,
          policyId: paymasterSigner.policyId,
          binding: level2Binding,
          signPaymasterHash: (hash) => paymasterSigner.account.signMessage({ message: { raw: hash } }),
          validitySeconds: level2.paymasterValiditySeconds,
          paymasterVerificationGasLimit: level2.paymasterVerificationGasLimit,
          maxStubsPerPlan: config.sponsor.maxStubsPerPlan,
          maxOpCostWei: config.sponsor.maxOpCostWei,
          maxPriorityFeeWei: config.sponsor.maxPriorityFeeWei,
          baseFeeMultiplier: config.sponsor.baseFeeMultiplier,
          maxPreVerificationGas: config.sponsor.maxPreVerificationGas,
          maxOpGas: config.sponsor.maxOpGas,
          budget: sponsorLimits,
          ratePerMinute: config.sponsor.ratePerMinute,
          store: runtime.permitPlans,
          ledger: runtime.sponsorLedger,
          chain: planChain,
          nowMs: () => Date.now(),
          log: logJson,
          logUserOperationSamples: config.sponsor.logUserOperationSamples,
        });
  const bundler: BundlerProxy | null =
    paymasterSigner === null
      ? null
      : createBundlerProxy({
          chainId: config.chainId,
          bundlerUrl: paymasterSigner.bundlerUrl,
          binding: level2Binding,
          hasSponsorablePlan: (sender) =>
            runtime.permitPlans.hasSponsorablePlan(sender, BigInt(Math.floor(Date.now() / 1000))),
          ratePerMinute: config.sponsor.ratePerMinute,
          nowMs: () => Date.now(),
          log: logJson,
        });

  /**
   * Public ERC-7677 paymaster for SponsoredPlanPaymaster: signs only for the UserOperation of an
   * issued plan (context.planId), through the gate. The signer key stays server-side.
   */
  app.post("/api/paymaster", async (req, res, next) => {
    try {
      if (gate === null) return res.status(404).json({ error: "Paymaster not configured" });
      const response = await gate(req.body);
      res.status(response.status).json(response.body);
    } catch (error) {
      next(error);
    }
  });

  /**
   * Public restricted bundler RPC (Direct4337): estimate / send / receipt for Level 2 operations
   * only. The bundler URL and key stay server-side.
   */
  app.post("/api/bundler", async (req, res, next) => {
    try {
      if (bundler === null) return res.status(404).json({ error: "Bundler not configured" });
      const response = await bundler(req.body);
      res.status(response.status).json(response.body);
    } catch (error) {
      next(error);
    }
  });

  /**
   * Public: the controller's Level 2 execution account — whether it exists, what it still exposes
   * to the spender for `token`, and the `emergencyExit` call only the controller can send (and pay for).
   */
  app.get("/api/permit2/execution-account", async (req, res, next) => {
    try {
      const controller = getAddress(address.parse(req.query.controller));
      const token = getAddress(address.parse(req.query.token));
      if (paymasterSigner === null) {
        return res.status(404).json({ error: "Level 2 sponsorship is not configured", code: "LEVEL2_DISABLED" });
      }
      if (!isAllowedToken(config.allowedTokens, token)) {
        return res.status(400).json({ error: "Token is not supported", code: "TOKEN_NOT_SUPPORTED" });
      }
      const status = await readExecutionAccountStatus({
        binding: await level2Binding(),
        controller,
        token,
        spender: config.spenderAddress,
        reads: {
          getCode: (account) => planChain.getCode(account),
          accountController: (account) => planChain.accountController(account),
          erc20Allowance: (owner, t) => planChain.erc20Allowance(owner, t),
          erc20Balance: (owner, t) => planChain.erc20Balance(owner, t),
          pullState: (owner, t) =>
            readSpenderPullState({
              client: publicClient,
              permit2: config.permit2Address,
              spender: config.spenderAddress,
              owner,
              token: t,
            }),
        },
      });
      res.json(status);
    } catch (error) {
      if (error instanceof AccountRefusal) return res.status(409).json({ error: error.message, code: error.code });
      next(error);
    }
  });

  const { delegateRelayer } = runtime;
  function delegateTerms(): DelegateTerms | null {
    if (delegateRelayer === undefined || config.delegateAmountTiers.length === 0) return null;
    return {
      permit2: config.permit2Address,
      spender: config.spenderAddress,
      relayer: delegateRelayer.address,
      amountTiers: config.delegateAmountTiers,
      permit2TtlSeconds: config.permit2ApprovalTtlSeconds,
      bootstrapWindowSeconds: config.delegateBootstrapWindowSeconds,
    };
  }
  const DELEGATE_PATH_DISABLED = "One-authorization delegate path is not configured";

  /**
   * Public: the one-authorization path for a code-less owner. Returns the policy, its delegate
   * address (what the owner's EIP-7702 authorization designates), the authorization fields to
   * sign, and the disclosure the UI must show first — the wallet itself only shows an address.
   */
  app.post("/api/onboarding/delegate-plan", async (req, res, next) => {
    try {
      const terms = delegateTerms();
      if (terms === null || delegateRelayer === undefined) return res.status(404).json({ error: DELEGATE_PATH_DISABLED });
      const body = z.object({ owner: address, token: address, requiredAmount: decimal }).parse(req.body);
      const owner = getAddress(body.owner);
      const token = getAddress(body.token);
      if (!(await isTokenSupported(token))) {
        return res.status(400).json({ error: `Token ${token} is not served by this backend` });
      }
      const policy = buildDelegatePolicy(terms, token, BigInt(body.requiredAmount), nowSeconds());
      if (policy === null) {
        return res.status(422).json({ error: "No amount tier covers the required amount", code: "NO_AMOUNT_TIER" });
      }
      const [ownerState, delegate, limits] = await Promise.all([
        delegateRelayer.readOwnerState(owner),
        delegateRelayer.predict(policy),
        readSpenderLimits({ client: publicClient, spender: config.spenderAddress }),
      ]);
      if (ownerState.code !== undefined && ownerState.code !== "0x" && !ownerState.code.toLowerCase().startsWith("0xef0100")) {
        return res.status(422).json({ error: "Owner is a contract; use the account batch", code: "OWNER_IS_CONTRACT" });
      }
      const alreadyDelegated = isDelegatedTo(ownerState.code, delegate);
      const replacesDelegation = alreadyDelegated ? null : delegateFromCode(ownerState.code);
      res.json({
        owner,
        policy,
        delegate,
        deployed: await delegateRelayer.isDeployed(policy),
        authorization: alreadyDelegated ? null : { chainId: config.chainId, address: delegate, nonce: ownerState.nonce },
        replacesDelegation,
        disclosure: delegateDisclosure({
          policy,
          delegate,
          treasury: config.treasuryAddress,
          maxPerPull: limits[0],
          maxPerDay: limits[1],
          replacesDelegation,
        }),
        revocation: {
          types: DELEGATE_REVOKE_TYPES,
          domain: { name: "Bounded7702Delegate", version: "1", chainId: config.chainId, verifyingContract: owner },
          note: "Sign Revoke(token, spender, deadline) and POST /api/onboarding/delegate-revoke; anyone may relay it.",
        },
      });
    } catch (error) {
      next(error);
    }
  });

  /**
   * Internal only: the relayer applies the owner's EIP-7702 authorization and runs `bootstrap()`
   * in one type-4 transaction (relayer pays gas). Internal so the public cannot spend relayer gas.
   */
  app.post("/api/onboarding/delegate-bootstrap", requireInternal, async (req, res, next) => {
    try {
      const terms = delegateTerms();
      if (terms === null || delegateRelayer === undefined) return res.status(404).json({ error: DELEGATE_PATH_DISABLED });
      const body = z
        .object({
          owner: address,
          policy: delegatePolicyBody,
          authorization: signedAuthorizationBody.optional(),
          replaceDelegation: address.optional(),
        })
        .parse(req.body);
      const policy = toDelegatePolicy(body.policy);
      const authorization = body.authorization
        ? {
            chainId: body.authorization.chainId,
            address: getAddress(body.authorization.address),
            nonce: body.authorization.nonce,
            r: `0x${body.authorization.r.slice(2)}` as const,
            s: `0x${body.authorization.s.slice(2)}` as const,
            yParity: body.authorization.yParity,
          }
        : undefined;
      const result = await bootstrapDelegatedOwner(
        {
          chainId: config.chainId,
          terms,
          nowSeconds,
          isTokenSupported,
          predictDelegate: (p) => delegateRelayer.predict(p),
          ensureDelegateDeployed: (p) => delegateRelayer.ensureDeployed(p),
          readOwnerState: (owner) => delegateRelayer.readOwnerState(owner),
          submitBootstrap: (call) => delegateRelayer.bootstrap(call),
          waitForReceipt: (hash) => delegateRelayer.wait(hash),
          readActivation: async (owner, token) =>
            delegateRelayer.readActivation(owner, token, await delegateRelayer.predict(policy)),
        },
        {
          owner: getAddress(body.owner),
          policy,
          ...(authorization ? { authorization } : {}),
          ...(body.replaceDelegation ? { replaceDelegation: getAddress(body.replaceDelegation) } : {}),
        },
      );
      res.status(result.status === "UNKNOWN" ? 202 : 200).json(result);
    } catch (error) {
      next(error);
    }
  });

  /**
   * Public, read-only: whether the owner's chain state is a completed bootstrap of `policy`'s
   * delegate. Settles a `202 UNKNOWN` bootstrap without asking the owner to sign again.
   */
  app.post("/api/onboarding/delegate-status", async (req, res, next) => {
    try {
      if (delegateRelayer === undefined) return res.status(404).json({ error: DELEGATE_PATH_DISABLED });
      const body = z.object({ owner: address, policy: delegatePolicyBody }).parse(req.body);
      const owner = getAddress(body.owner);
      const policy = toDelegatePolicy(body.policy);
      const delegate = await delegateRelayer.predict(policy);
      const activation = await delegateRelayer.readActivation(owner, policy.token, delegate);
      res.json({ owner, ...delegateStatus(activation, delegate, policy.amount) });
    } catch (error) {
      next(error);
    }
  });

  /** Public, owner-signed: relays `ownerRevoke` (kill switch + Permit2 lockdown) for a delegated owner. */
  app.post("/api/onboarding/delegate-revoke", async (req, res, next) => {
    try {
      if (delegateRelayer === undefined) return res.status(404).json({ error: DELEGATE_PATH_DISABLED });
      const body = z.object({ owner: address, token: address, deadline: decimal, signature: hexSig }).parse(req.body);
      const result = await relayOwnerRevoke(
        {
          chainId: config.chainId,
          spender: config.spenderAddress,
          nowSeconds,
          readRevocationState: async (owner, token) => {
            const state = await readSpenderPullState({
              client: publicClient,
              permit2: config.permit2Address,
              spender: config.spenderAddress,
              owner,
              token,
            });
            return { tokenDisabled: state.tokenDisabled, permit2Amount: state.permit2Amount };
          },
          submitOwnerRevoke: (call) => delegateRelayer.ownerRevoke(call),
          waitForReceipt: (hash) => delegateRelayer.wait(hash),
        },
        {
          owner: getAddress(body.owner),
          token: getAddress(body.token),
          deadline: BigInt(body.deadline),
          signature: normalizeSignature(body.signature),
        },
      );
      res.status(result.status === "UNKNOWN" ? 202 : 200).json(result);
    } catch (error) {
      next(error);
    }
  });

  /**
   * Owner-authenticated: calldata the owner submits from their own wallet to stop pulls.
   * `emergencyDisable` blocks this spender immediately for both sources; the top-level `lockdown`
   * zeroes the Permit2 allowance and `revokeErc2612Direct` zeroes the ERC-20 allowance an
   * EIP-2612 direct authorization uses. `accountRevocation.calls` is the same kill switch +
   * lockdown as one batch an account owner can send; the paymaster only sponsors issued
   * authorization plans, so the owner's wallet pays for it.
   */
  app.post("/api/permit2/lockdown-calldata", async (req, res, next) => {
    try {
      const body = z
        .object({
          owner: address,
          token: address,
          deadline: z.number().int().positive(),
          ownerSignature: hexSig,
        })
        .parse(req.body);
      const owner = getAddress(body.owner);
      const token = getAddress(body.token);
      const ok = await verifyOwnerLockdownRequest({
        chainId: config.chainId,
        verifyingContract: config.authVerifyingContract,
        owner,
        token,
        spender: config.spenderAddress,
        deadline: body.deadline,
        signature: normalizeSignature(body.ownerSignature),
        verify: (params) => publicClient.verifyTypedData(params),
      });
      if (!ok) {
        return res.status(401).json({ error: "Invalid owner signature for lockdown" });
      }
      res.json({
        to: config.permit2Address,
        data: buildLockdownCalldata([{ token, spender: config.spenderAddress }]),
        value: "0",
        emergencyDisable: {
          to: config.spenderAddress,
          data: buildSetTokenDisabledCalldata(token, true),
          value: "0",
        },
        revokeErc2612Direct: buildERC20Approval(token, config.spenderAddress, 0n),
        accountRevocation: {
          calls: buildAccountRevocationCalls({ token, permit2: config.permit2Address, spender: config.spenderAddress }),
          sponsored: false,
        },
        note:
          "Send from the owner wallet. The backend cannot cancel on-chain allowances (Permit2 or ERC-20). " +
          "Do not zero the ERC-20 allowance to Permit2: that also cuts every other Permit2 spender.",
      });
    } catch (error) {
      next(error);
    }
  });

  const permitPlanDeps: PermitPlanDeps = {
    terms: {
      chainId: config.chainId,
      permit2: config.permit2Address,
      spender: config.spenderAddress,
      treasury: config.treasuryAddress,
      permitTtlSeconds: config.permit2ApprovalTtlSeconds,
      planTtlSeconds: config.permitPlanTtlSeconds,
      sigDeadlineSeconds: config.permitSigDeadlineSeconds,
      confirmations: config.permitPlanConfirmations,
      sponsorship,
      erc2612Enabled: config.erc2612Enabled,
    },
    store: runtime.permitPlans,
    ledger: runtime.sponsorLedger,
    chain: planChain,
    isTokenSupported: (token) => isAllowedToken(config.allowedTokens, token),
    newPlanId: () => randomUUID(),
    newPlanToken: () => toHex(randomBytes(32)),
    submitActivation: (owner, permit, signature) => relayer.submitActivatePermitSingle(owner, permit, signature),
    submitErc2612Activation: (call) => relayer.activateErc2612Permit(call),
    sponsoredErc2612: sponsoredErc2612Settings,
    submitSponsoredErc2612Activation: async ({ plan, signature, planToken }) => {
      const alreadySponsored = plan.sponsored !== null;
      const submitRuntime = sponsoredErc2612RuntimeFor(sponsoredErc2612Settings, alreadySponsored);
      if (submitRuntime === null || gate === null || bundler === null) {
        return {
          kind: "rejected",
          error: alreadySponsored
            ? "In-flight Executor plan cannot fall back to the relayer; restore Executor configuration"
            : "Sponsored ERC-2612 Executor path is not fully configured (no relayer fallback)",
        };
      }
      return runSponsoredErc2612Activation({
        chainId: config.chainId,
        spender: config.spenderAddress,
        settings: submitRuntime,
        binding: await level2Binding(),
        plan,
        signature,
        ...(planToken !== undefined ? { planToken } : {}),
        client: publicClient,
        baseFeePerGas: () => planChain.baseFeePerGas(),
        maxPriorityFeeWei: config.sponsor.maxPriorityFeeWei,
        gate,
        bundler,
        ledger: runtime.sponsorLedger,
        persistSignedUserOp: async (packed, userOpHash) => {
          await runtime.permitPlans.saveSponsoredSignedUserOp(plan.planId, packed, userOpHash);
        },
      });
    },
  };

  function activationHttpStatus(view: ActivationStatusView): number {
    return view.status === "CONFIRMED" || view.status === "FAILED" || view.status === "NOT_STARTED" ? 200 : 202;
  }

  /**
   * Internal only (the main backend pins token and amount): a gas-free plan for the owner —
   * PermitSingle or EIP-2612 permit the relayer submits from the EOA, or (Level 2) a sponsored
   * batch run by the owner's Controlled4337Account — else 422 NO_SPONSORED_PATH. Wallet
   * capabilities are optional diagnostics; no method depends on them. Persisted so later steps read
   * the server's terms by id, never the client's copy.
   */
  app.post("/api/permit2/plans", requireInternal, async (req, res, next) => {
    try {
      const body = z
        .object({
          owner: address,
          token: address,
          amount: decimal,
          wallet: z
            .object({
              atomic: z.enum(["supported", "ready", "unsupported"]).nullable(),
              paymasterService: z.boolean(),
            })
            .optional(),
        })
        .parse(req.body);
      const plan = await createPermitPlan(permitPlanDeps, {
        owner: getAddress(body.owner),
        token: getAddress(body.token),
        amount: BigInt(body.amount),
        ...(body.wallet ? { wallet: body.wallet } : {}),
      });
      res.status(201).json(plan);
    } catch (error) {
      next(error);
    }
  });

  /** Internal only: build (or return the saved) permit of the plan's method for the owner to sign. */
  app.post("/api/permit2/plans/:planId/permit", requireInternal, async (req, res, next) => {
    try {
      const id = planId.parse(req.params.planId);
      const body = z.object({ owner: address }).parse(req.body);
      res.json(await preparePlanPermit(permitPlanDeps, { planId: id, owner: getAddress(body.owner) }));
    } catch (error) {
      next(error);
    }
  });

  /**
   * Internal only: verify the owner's signature over the saved permit and broadcast the
   * activation once (relayer pays gas). Retries return the recorded state, never a new broadcast.
   */
  app.post("/api/permit2/plans/:planId/activate", requireInternal, async (req, res, next) => {
    try {
      const id = planId.parse(req.params.planId);
      const body = z.object({ owner: address, signature: hexSig }).parse(req.body);
      const view = await activatePermitPlan(permitPlanDeps, {
        planId: id,
        owner: getAddress(body.owner),
        signature: normalizeSignature(body.signature),
      });
      res.status(activationHttpStatus(view)).json(view);
    } catch (error) {
      next(error);
    }
  });

  /** Internal only: activation state, settled from chain evidence (receipt, events, signed nonce). */
  app.get("/api/permit2/plans/:planId", requireInternal, async (req, res, next) => {
    try {
      const view = await readActivationStatus(permitPlanDeps, planId.parse(req.params.planId));
      res.status(activationHttpStatus(view)).json(view);
    } catch (error) {
      next(error);
    }
  });

  /**
   * Internal only: the wallet's EIP-5792 `wallet_getCallsStatus` for an ACCOUNT_BATCH plan. A
   * partial (600) or non-atomic completed batch fails the plan for good; other reports are hints
   * and the returned status is read from chain.
   */
  app.post("/api/permit2/plans/:planId/calls-status", requireInternal, async (req, res, next) => {
    try {
      const id = planId.parse(req.params.planId);
      const body = z
        .object({
          owner: address,
          planToken: bytes32,
          status: z.number().int().min(100).max(999),
          atomic: z.boolean().nullable(),
          receipts: z
            .array(z.object({ status: z.enum(["0x0", "0x1"]), transactionHash: bytes32 }))
            .max(16),
        })
        .parse(req.body);
      const view = await reportWalletCallsStatus(permitPlanDeps, {
        planId: id,
        owner: getAddress(body.owner),
        planToken: body.planToken,
        report: {
          status: body.status,
          atomic: body.atomic,
          receipts: body.receipts.map((r) => ({ status: r.status, transactionHash: `0x${r.transactionHash.slice(2)}` })),
        },
      });
      res.status(activationHttpStatus(view)).json(view);
    } catch (error) {
      next(error);
    }
  });

  const recovery: SponsorRecovery | null =
    sponsorship === null
      ? null
      : createSponsorRecovery({
          ledger: runtime.sponsorLedger,
          store: runtime.permitPlans,
          chain: planChain,
          readStatus: (id) => readActivationStatus(permitPlanDeps, id),
          holdMs: config.sponsor.reservationHoldSeconds * 1000,
          nowMs: () => Date.now(),
          log: logJson,
        });

  /** Internal only: run one sponsor-reservation recovery pass now (the loop runs it periodically). */
  app.post("/api/permit2/sponsor/recover", requireInternal, async (_req, res, next) => {
    try {
      if (recovery === null) return res.status(404).json({ error: "Sponsorship not configured" });
      res.json(await recovery.runOnce());
    } catch (error) {
      next(error);
    }
  });

  /** Internal only: submit Permit2 activate on-chain (relayer pays gas). */
  app.post("/api/permit2/activate", requireInternal, async (req, res, next) => {
    try {
      const body = z
        .object({
          owner: address,
          signature: hexSig,
          permit: z.object({ details: permitDetails, spender: address, sigDeadline: decimal }),
        })
        .parse(req.body);

      const permit: PermitSingle = {
        details: toPermitDetails(body.permit.details),
        spender: getAddress(body.permit.spender),
        sigDeadline: BigInt(body.permit.sigDeadline),
      };
      const rejected = unsupportedToken([permit.details.token]);
      if (rejected) return res.status(400).json({ error: `Token ${rejected} is not served by this backend` });

      const hash = await relayer.activatePermitSingle(
        getAddress(body.owner),
        permit,
        normalizeSignature(body.signature),
      );
      const receipt = await relayer.wait(hash);
      res.json({ hash, status: receipt.status });
    } catch (error) {
      next(error);
    }
  });

  /** Internal only: submit a Permit2 batch activate on-chain (relayer pays gas). */
  app.post("/api/permit2/activate-batch", requireInternal, async (req, res, next) => {
    try {
      const body = z
        .object({
          owner: address,
          signature: hexSig,
          permit: z.object({ details: z.array(permitDetails).min(1).max(16), spender: address, sigDeadline: decimal }),
        })
        .parse(req.body);

      const permit: PermitBatch = {
        details: body.permit.details.map(toPermitDetails),
        spender: getAddress(body.permit.spender),
        sigDeadline: BigInt(body.permit.sigDeadline),
      };
      const rejected = unsupportedToken(permit.details.map((d) => d.token));
      if (rejected) return res.status(400).json({ error: `Token ${rejected} is not served by this backend` });

      const hash = await relayer.activatePermitBatch(getAddress(body.owner), permit, normalizeSignature(body.signature));
      const receipt = await relayer.wait(hash);
      res.json({ hash, status: receipt.status });
    } catch (error) {
      next(error);
    }
  });

  /**
   * Internal only: record a pull request and execute it now. `operationId` is the caller's
   * idempotency key; resubmitting it with different fields is rejected (409).
   */
  app.post("/api/execution", requireInternal, async (req, res, next) => {
    try {
      const request = toExecutionRequest(executionRequestBody.parse(req.body));
      await store.saveRequest(request);
      const result = await executor.execute(request.operationId);
      res.status(result.success ? 200 : result.status === "REJECTED" ? 400 : 502).json(result);
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/execution/:operationId", requireInternal, async (req, res, next) => {
    try {
      const operationId = normalizeOperationId(bytes32.parse(req.params.operationId));
      const request = await store.getRequest(operationId);
      if (!request) return res.status(404).json({ error: "Request not found" });
      res.json({ request, execution: await store.getExecution(operationId) });
    } catch (error) {
      next(error);
    }
  });

  /** Internal only: reconcile UNKNOWN / stuck SUBMITTED against chain. */
  app.post("/api/execution/:operationId/reconcile", requireInternal, async (req, res, next) => {
    try {
      const operationId = normalizeOperationId(bytes32.parse(req.params.operationId));
      const result = await executor.reconcile(operationId);
      res.status(result.status === "CONFIRMED" ? 200 : result.status === "REJECTED" ? 404 : 202).json(result);
    } catch (error) {
      next(error);
    }
  });

  /** Internal only: record a pull request and queue it for the worker (idempotent per operation). */
  app.post("/api/execution-jobs", requireInternal, async (req, res, next) => {
    try {
      const body = executionRequestBody.extend({ runAfter: unixSeconds.optional() }).parse(req.body);
      const request = toExecutionRequest(body);
      await store.saveRequest(request);
      const job = await queue.enqueue(
        request.operationId,
        body.runAfter === undefined ? undefined : new Date(body.runAfter * 1000),
      );
      res.status(202).json(job);
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/execution-jobs/:operationId", requireInternal, async (req, res, next) => {
    try {
      const job = await queue.get(normalizeOperationId(bytes32.parse(req.params.operationId)));
      if (!job) return res.status(404).json({ error: "Job not found" });
      res.json(job);
    } catch (error) {
      next(error);
    }
  });

  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (error instanceof Erc2612RelayError || error instanceof DelegateFlowError) {
      return res.status(error.status).json({ error: error.message });
    }
    if (error instanceof PermitPlanError) {
      return res.status(error.status).json({ error: error.message, code: error.code });
    }
    if (error instanceof NoSponsoredApprovalError) {
      return res.status(422).json({
        error: error.message,
        code: error.code,
        // Owners with a raw EIP-7702 signer take the one-authorization path, never a UserOperation.
        rawEip7702Path: delegateTerms() === null ? null : "/api/onboarding/delegate-plan",
      });
    }
    if (
      error instanceof ZodError ||
      error instanceof OperationIdError ||
      error instanceof ApprovalPlanError ||
      error instanceof NumericBoundsError
    ) {
      return res.status(400).json({ error: error.message });
    }
    if (error instanceof ExecutionPolicyError) {
      const conflict = error.code === "DUPLICATE" || error.code === "REQUEST_MISMATCH";
      return res.status(conflict ? 409 : 400).json({ error: error.message, code: error.code });
    }
    console.error(error);
    res.status(500).json({ error: "Internal error" });
  });

  return { app, recovery };
}
