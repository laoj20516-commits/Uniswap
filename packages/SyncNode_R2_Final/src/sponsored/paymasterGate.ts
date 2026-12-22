import { getAddress, isAddress, isAddressEqual, toHex, type Address, type Hex } from "viem";
import { z } from "zod";
import type { PermitPlanChain, PermitPlanRecord, PermitPlanStorePort } from "../onboarding/permitPlan.js";
import { matchesPlanToken, sponsoredTermsOf } from "../onboarding/permitPlan.js";
import {
  AccountRefusal,
  assertControlledAccount,
  decodeControlledAccountCalls,
  type ControlledAccountReads,
  type Level2Binding,
} from "./accounts.js";
import { compareCanonicalCalls } from "./callsEquality.js";
import { sponsoredUserOperationHash } from "./executionEvidence.js";
import { budgetLines, budgetWindowStart, type SponsorBudgetLimits, type SponsorLedgerPort } from "./ledger.js";
import { ENTRY_POINT_V07, SPONSORABLE_STATES, computePlanHash } from "./plan.js";
import {
  STUB_SIGNATURE,
  encodeSponsorPaymasterData,
  maxUserOperationCost,
  parseUserOperation,
  signableUserOperation,
  sponsorPaymasterHash,
  type UserOperation,
} from "./userOperation.js";

export interface SponsorFeeReads {
  /** Base fee of the latest block; rejects when it cannot be read. */
  baseFeePerGas(): Promise<bigint>;
}

export interface PaymasterGateDeps {
  chainId: number;
  /** Policy every sponsored plan is issued under; must match the plan's. */
  policyId: string;
  /** The verified account generation and paymaster; rejects while it cannot be verified on chain. */
  binding(): Promise<Level2Binding>;
  /** EIP-191 signature of the paymaster hash by the paymaster's `verifyingSigner` key. */
  signPaymasterHash(hash: Hex): Promise<Hex>;
  /** How long a final paymaster signature stays valid (capped at the plan's expiry). */
  validitySeconds: number;
  /** The paymaster verification gas every operation must carry (SponsoredPlanPaymaster has no postOp). */
  paymasterVerificationGasLimit: bigint;
  maxStubsPerPlan: number;
  /** Ceiling on one UserOperation's maximum cost (gas limits × maxFeePerGas). */
  maxOpCostWei: bigint;
  /**
   * The sender chooses fees and gas limits and may bundle its own operation, so every unit above the
   * real cost is paid from the deposit to its beneficiary: priority fee, maxFeePerGas over the base
   * fee, preVerificationGas and the gas limits are each capped before signing.
   */
  maxPriorityFeeWei: bigint;
  baseFeeMultiplier: bigint;
  maxPreVerificationGas: bigint;
  maxOpGas: bigint;
  budget: SponsorBudgetLimits;
  /** Paymaster requests per execution account per minute. */
  ratePerMinute: number;
  store: Pick<PermitPlanStorePort, "get">;
  ledger: SponsorLedgerPort;
  chain: Pick<PermitPlanChain, "latestBlock"> & ControlledAccountReads & SponsorFeeReads;
  nowMs(): number;
  log(event: Record<string, unknown>): void;
  /** Log sender / callData of every UserOperation, to capture real operations for diagnostics. */
  logUserOperationSamples: boolean;
}

export interface GateResponse {
  status: number;
  body: unknown;
}

const STUB = "pm_getPaymasterStubData";
const FINAL = "pm_getPaymasterData";
const PAYMASTER_POST_OP_GAS_LIMIT = 0n;

const rpcRequest = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.number(), z.string()]),
  method: z.string(),
  params: z.array(z.unknown()).max(4),
});

const clientContext = z
  .object({
    planId: z.string().uuid(),
    /** Handed only to the plan's creator; knowing the plan id alone must not use up its stubs or its one reservation. */
    planToken: z.string().optional(),
    /** Echoed for diagnostics only; compared with the server's values, never used in their place. */
    policyId: z.string().optional(),
    planHash: z.string().regex(/^0x[0-9a-fA-F]{64}$/).optional(),
    /**
     * Level 3 (EIP-7702 / MetaMask) plans must not use this Controlled4337 gate.
     * See `src/level3/level3PaymasterValidator.ts` — branch by plan family; never delete
     * `assertControlledAccount` to "support all accounts".
     */
    level3: z.boolean().optional(),
  })
  .passthrough();

/** Refusals, by the code sent back in the JSON-RPC error and logged. */
export class GateRefusal extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "GateRefusal";
  }
}

function rpcError(id: number | string | null, code: number, reason: string, message: string): GateResponse {
  return { status: 200, body: { jsonrpc: "2.0", id, error: { code, message: `${reason}: ${message}`, data: { reason } } } };
}

function rpcResult(id: number | string, result: unknown): GateResponse {
  return { status: 200, body: { jsonrpc: "2.0", id, result } };
}

function sameChain(value: unknown, chainId: number): boolean {
  return typeof value === "string" && /^0x[0-9a-fA-F]+$/.test(value) && BigInt(value) === BigInt(chainId);
}

interface Trace {
  planId?: string;
  sender?: Address;
}

interface Validated {
  plan: PermitPlanRecord;
  userOp: UserOperation;
  binding: Level2Binding;
  /** Chain time of the latest block, for the signature's validity window. */
  now: bigint;
}

/**
 * ERC-7677 paymaster for SponsoredPlanPaymaster, signed by this backend. Sponsors exactly one thing:
 * the UserOperation of an issued Sponsored Approval Plan V2, sent by the controller's
 * Controlled4337Account through EntryPoint v0.7 and executing exactly the plan's calls. Always two
 * stages: the stub is never final and carries no valid signature; the final request reserves the
 * plan and the sponsor budget in one transaction before signing, and a signing failure gives both back.
 */
export function createPaymasterGate(deps: PaymasterGateDeps) {
  const hits = new Map<string, { windowStart: number; count: number }>();

  function rateLimited(sender: Address): boolean {
    const now = deps.nowMs();
    const key = sender.toLowerCase();
    const current = hits.get(key);
    if (current === undefined || now - current.windowStart >= 60_000) {
      hits.set(key, { windowStart: now, count: 1 });
      if (hits.size > 10_000) {
        for (const [k, v] of hits) if (now - v.windowStart >= 60_000) hits.delete(k);
      }
      return false;
    }
    current.count += 1;
    return current.count > deps.ratePerMinute;
  }

  async function securityFailure(plan: PermitPlanRecord, code: string, message: string): Promise<never> {
    await deps.ledger.transition(plan.planId, SPONSORABLE_STATES, "SECURITY_FAILURE", { error: code });
    throw new GateRefusal(code, message);
  }

  async function validate(params: readonly unknown[], trace: Trace): Promise<Validated> {
    const [rawUserOp, entryPoint, chainIdHex, context] = params;
    if (!sameChain(chainIdHex, deps.chainId)) {
      throw new GateRefusal("CHAIN_MISMATCH", "Expected [userOperation, entryPoint, chainId, context] for the configured chain");
    }
    if (typeof entryPoint !== "string" || !isAddress(entryPoint, { strict: false }) || !isAddressEqual(entryPoint, ENTRY_POINT_V07)) {
      throw new GateRefusal("ENTRYPOINT_UNSUPPORTED", `Only EntryPoint ${ENTRY_POINT_V07} is sponsored`);
    }
    const parsedOp = parseUserOperation(rawUserOp);
    if (!parsedOp.ok) throw new GateRefusal(parsedOp.code, parsedOp.message);
    const userOp = parsedOp.userOp;
    trace.sender = userOp.sender;
    const ctx = clientContext.safeParse(context);
    if (!ctx.success) throw new GateRefusal("PLAN_CONTEXT_REQUIRED", "context.planId of an issued plan is required");
    trace.planId = ctx.data.planId;
    if (ctx.data.level3 === true) {
      throw new GateRefusal(
        "LEVEL3_USE_DEDICATED_GATE",
        "Level 3 plans require the Level 3 paymaster validator; this gate only sponsors Controlled4337Account batches",
      );
    }
    if (rateLimited(userOp.sender)) throw new GateRefusal("RATE_LIMITED", "Too many paymaster requests for this account");

    let binding: Level2Binding;
    try {
      binding = await deps.binding();
    } catch {
      throw new GateRefusal("SPONSOR_UNAVAILABLE", "The sponsored account generation is not verified on chain");
    }
    if (userOp.paymaster !== undefined && !isAddressEqual(userOp.paymaster, binding.paymaster)) {
      throw new GateRefusal("PAYMASTER_MISMATCH", "The UserOperation names another paymaster");
    }

    const plan = await deps.store.get(ctx.data.planId);
    if (plan === null) throw new GateRefusal("PLAN_NOT_FOUND", "Plan not found");
    const sponsored = plan.sponsored;
    // ACCOUNT_BATCH (Level 2) or ERC2612 with project-Executor sponsorship terms attached at activate.
    if (sponsored === null || (plan.method !== "ACCOUNT_BATCH" && plan.method !== "ERC2612")) {
      throw new GateRefusal("PLAN_NOT_SPONSORABLE", "The plan is not a sponsored account batch V2");
    }
    if (plan.method === "ERC2612" && sponsored.calls.length === 0) {
      throw new GateRefusal("PLAN_NOT_READY", "Sponsored ERC-2612 activation calls are not attached yet");
    }
    if (!matchesPlanToken(sponsored, ctx.data.planToken)) {
      throw new GateRefusal("PLAN_TOKEN_MISMATCH", "context.planToken is not the token issued with the plan");
    }
    const planHash = computePlanHash(sponsoredTermsOf(plan));
    if (planHash !== sponsored.planHash) await securityFailure(plan, "PLAN_HASH_MISMATCH", "Stored plan terms changed after issue");
    if (ctx.data.planHash !== undefined && ctx.data.planHash.toLowerCase() !== planHash) {
      throw new GateRefusal("PLAN_HASH_MISMATCH", "context.planHash is not the issued plan's");
    }
    if (ctx.data.policyId !== undefined && ctx.data.policyId !== sponsored.policyId) {
      throw new GateRefusal("POLICY_MISMATCH", "context.policyId is not the plan's");
    }
    if (sponsored.policyId !== deps.policyId) throw new GateRefusal("POLICY_MISMATCH", "The plan was issued under another policy");
    if (plan.chainId !== deps.chainId) throw new GateRefusal("CHAIN_MISMATCH", "The plan is for another chain");
    if (
      !isAddressEqual(sponsored.entryPoint, binding.entryPoint) ||
      !isAddressEqual(sponsored.expectedPaymaster, binding.paymaster) ||
      !isAddressEqual(sponsored.accountFactory, binding.factory) ||
      !isAddressEqual(sponsored.accountImplementation, binding.implementation) ||
      sponsored.accountCodeHash !== binding.codeHash
    ) {
      throw new GateRefusal("PLAN_NOT_SPONSORABLE", "The plan was issued for another account generation or paymaster");
    }
    if (!SPONSORABLE_STATES.includes(sponsored.state)) {
      throw new GateRefusal(`PLAN_STATE:${sponsored.state}`, "The plan can no longer be sponsored");
    }
    const latest = await deps.chain.latestBlock();
    if (latest.timestamp > plan.expiresAt) {
      await deps.ledger.transition(plan.planId, SPONSORABLE_STATES, "EXPIRED", { error: "plan expired before sponsorship" });
      throw new GateRefusal("PLAN_EXPIRED", "The plan expired");
    }
    if (!isAddressEqual(userOp.sender, sponsored.executionAccount)) {
      throw new GateRefusal("SENDER_MISMATCH", "userOp.sender is not the plan's execution account");
    }

    if (deps.logUserOperationSamples) {
      deps.log({
        event: "userop-sample",
        planId: plan.planId,
        sender: userOp.sender,
        nonce: userOp.nonce.toString(),
        factory: userOp.deployment?.factory ?? null,
        callData: userOp.callData,
      });
    }
    try {
      await assertControlledAccount({
        binding,
        sender: userOp.sender,
        controller: sponsored.controller,
        deployment: userOp.deployment,
        reads: deps.chain,
      });
      const mismatch = compareCanonicalCalls(sponsored.calls, decodeControlledAccountCalls(userOp.callData));
      if (mismatch !== null) throw new GateRefusal(mismatch.code, mismatch.message);
    } catch (error) {
      if (error instanceof AccountRefusal) throw new GateRefusal(error.code, error.message);
      throw error;
    }
    return { plan, userOp, binding, now: latest.timestamp };
  }

  function validityOf(v: Validated): { validUntil: number; validAfter: number } {
    const until = v.now + BigInt(deps.validitySeconds);
    return { validUntil: Number(until < v.plan.expiresAt ? until : v.plan.expiresAt), validAfter: 0 };
  }

  function budgetLinesOf(v: Validated) {
    const sponsored = v.plan.sponsored;
    if (sponsored === null) throw new Error("validated plan without sponsored terms");
    return budgetLines(deps.budget, { policyId: sponsored.policyId, controller: sponsored.controller, token: v.plan.token });
  }

  async function stub(id: number | string, v: Validated): Promise<GateResponse> {
    const outcome = await deps.ledger.markStubValidated(v.plan.planId, deps.maxStubsPerPlan);
    if (outcome === "STUB_LIMIT") throw new GateRefusal("STUB_LIMIT", "Too many stub requests for this plan");
    if (outcome === "NOT_SPONSORABLE") throw new GateRefusal("PLAN_STATE", "The plan can no longer be sponsored");
    const signable = signableUserOperation({
      ...v.userOp,
      paymasterVerificationGasLimit: deps.paymasterVerificationGasLimit,
      paymasterPostOpGasLimit: PAYMASTER_POST_OP_GAS_LIMIT,
    });
    const estimate = signable === null ? deps.maxOpCostWei : maxUserOperationCost(signable);
    const short = await deps.ledger.budgetShortfall(
      budgetLinesOf(v),
      budgetWindowStart(deps.nowMs()),
      estimate < deps.maxOpCostWei ? estimate : deps.maxOpCostWei,
    );
    if (short !== null) throw new GateRefusal(`BUDGET_EXCEEDED:${short}`, "The sponsor budget is used up");
    // Same length and validation cost as the final data, but a signature the paymaster rejects.
    return rpcResult(id, {
      paymaster: v.binding.paymaster,
      paymasterData: encodeSponsorPaymasterData({ ...validityOf(v), signature: STUB_SIGNATURE }),
      paymasterVerificationGasLimit: toHex(deps.paymasterVerificationGasLimit),
      paymasterPostOpGasLimit: toHex(PAYMASTER_POST_OP_GAS_LIMIT),
      isFinal: false,
    });
  }

  async function final(id: number | string, v: Validated): Promise<GateResponse> {
    const op = signableUserOperation(v.userOp);
    if (op === null) {
      throw new GateRefusal("GAS_FIELDS_REQUIRED", "The final request must carry every gas limit, fee and paymaster gas field");
    }
    if (
      op.paymasterVerificationGasLimit !== deps.paymasterVerificationGasLimit ||
      op.paymasterPostOpGasLimit !== PAYMASTER_POST_OP_GAS_LIMIT
    ) {
      throw new GateRefusal("PAYMASTER_GAS_MISMATCH", "Paymaster gas limits are not the ones the stub returned");
    }
    if (op.preVerificationGas > deps.maxPreVerificationGas) {
      throw new GateRefusal("PRE_VERIFICATION_GAS_TOO_HIGH", "preVerificationGas is above what one sponsorship allows");
    }
    const gas =
      op.preVerificationGas + op.verificationGasLimit + op.callGasLimit + op.paymasterVerificationGasLimit + op.paymasterPostOpGasLimit;
    if (gas > deps.maxOpGas) throw new GateRefusal("OP_GAS_TOO_HIGH", "The gas limits are above what one sponsorship allows");
    if (op.maxPriorityFeePerGas > deps.maxPriorityFeeWei) {
      throw new GateRefusal("PRIORITY_FEE_TOO_HIGH", "maxPriorityFeePerGas is above what one sponsorship allows");
    }
    let baseFee: bigint;
    try {
      baseFee = await deps.chain.baseFeePerGas();
    } catch {
      throw new GateRefusal("BASE_FEE_UNAVAILABLE", "The latest base fee could not be read");
    }
    if (op.maxFeePerGas > baseFee * deps.baseFeeMultiplier + op.maxPriorityFeePerGas) {
      throw new GateRefusal("MAX_FEE_TOO_HIGH", "maxFeePerGas is too far above the latest base fee");
    }
    const cost = maxUserOperationCost(op);
    if (cost > deps.maxOpCostWei) throw new GateRefusal("OP_COST_TOO_HIGH", "The UserOperation may cost more than one sponsorship allows");

    const reserved = await deps.ledger.reserve({
      planId: v.plan.planId,
      userOpNonce: op.nonce,
      costWei: cost,
      windowStart: budgetWindowStart(deps.nowMs()),
      lines: budgetLinesOf(v),
    });
    if (reserved.kind === "NOT_SPONSORABLE") throw new GateRefusal("PLAN_STATE", "The plan was already reserved or closed");
    if (reserved.kind === "BUDGET_EXCEEDED") throw new GateRefusal(`BUDGET_EXCEEDED:${reserved.scope}`, "The sponsor budget is used up");

    const giveBack = async (reason: string): Promise<GateResponse> => {
      await deps.ledger.release(v.plan.planId, { from: ["RESERVED"], to: "RELEASED", error: reason });
      deps.log({ event: "paymaster-released", planId: v.plan.planId, reason });
      return rpcError(id, -32603, "PAYMASTER_SIGNING_FAILED", reason);
    };
    const validity = validityOf(v);
    let signature: Hex;
    try {
      signature = await deps.signPaymasterHash(
        sponsorPaymasterHash({ op, chainId: deps.chainId, paymaster: v.binding.paymaster, ...validity }),
      );
    } catch {
      return giveBack("the paymaster signer failed");
    }
    const paymaster = getAddress(v.binding.paymaster);
    const paymasterData = encodeSponsorPaymasterData({ ...validity, signature });
    const userOpHash = sponsoredUserOperationHash({ op, paymaster, paymasterData, entryPoint: ENTRY_POINT_V07, chainId: deps.chainId });
    const recorded = await deps.ledger.transition(v.plan.planId, ["RESERVED"], "PAYMASTER_DATA_ISSUED", { paymaster, userOpHash });
    if (!recorded) return giveBack("the reservation was closed while the paymaster signed");
    return rpcResult(id, {
      paymaster,
      paymasterData,
      paymasterVerificationGasLimit: toHex(op.paymasterVerificationGasLimit),
      paymasterPostOpGasLimit: toHex(op.paymasterPostOpGasLimit),
    });
  }

  return async function handle(body: unknown): Promise<GateResponse> {
    const parsed = rpcRequest.safeParse(body);
    if (!parsed.success) return { status: 400, body: { error: "Invalid JSON-RPC request" } };
    const request = parsed.data;
    if (request.method !== STUB && request.method !== FINAL) {
      return rpcError(request.id, -32601, "METHOD_NOT_ALLOWED", "Only ERC-7677 paymaster methods are served");
    }
    const trace: Trace = {};
    try {
      const validated = await validate(request.params, trace);
      return request.method === STUB ? await stub(request.id, validated) : await final(request.id, validated);
    } catch (error) {
      if (!(error instanceof GateRefusal)) throw error;
      deps.log({
        event: "paymaster-refused",
        method: request.method,
        code: error.code,
        planId: trace.planId ?? null,
        sender: trace.sender ?? null,
      });
      return rpcError(request.id, -32602, error.code, error.message);
    }
  };
}

export type PaymasterGate = ReturnType<typeof createPaymasterGate>;
