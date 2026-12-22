import { isAddress, isAddressEqual, recoverMessageAddress, toHex, type Address } from "viem";
import { z } from "zod";
import type { Level2Binding } from "./accounts.js";
import { ENTRY_POINT_V07 } from "./plan.js";
import {
  decodeSponsorPaymasterData,
  parseUserOperation,
  signableUserOperation,
  sponsorPaymasterHash,
  type UserOperation,
} from "./userOperation.js";

export interface BundlerProxyDeps {
  chainId: number;
  /** Upstream ERC-4337 bundler; the URL (and any API key in it) never leaves this process. */
  bundlerUrl: string;
  binding(): Promise<Level2Binding>;
  /** The sender is the execution account of a plan that can still be sponsored (gas estimation is for those only). */
  hasSponsorablePlan(sender: Address): Promise<boolean>;
  /** Estimate / send requests per sender per minute. */
  ratePerMinute: number;
  nowMs(): number;
  log(event: Record<string, unknown>): void;
}

export interface BundlerResponse {
  status: number;
  body: unknown;
}

const rpcRequest = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.number(), z.string()]),
  method: z.string(),
  params: z.array(z.unknown()).max(3).default([]),
});

const bytes32 = z.string().regex(/^0x[0-9a-fA-F]{64}$/);

/** Operations naming a sender: only Level 2 operations (our EntryPoint, paymaster and factory) pass. */
const SEND_METHOD = "eth_sendUserOperation";
const OPERATION_METHODS = new Set(["eth_estimateUserOperationGas", SEND_METHOD]);
const LOOKUP_METHODS = new Set(["eth_getUserOperationReceipt", "eth_getUserOperationByHash"]);
const GAS_PRICE_METHOD = "pimlico_getUserOperationGasPrice";

/** ERC-7769: an entity's stake or unstake delay is below the bundler's minimum; `data` carries both minimums. */
const STAKE_TOO_LOW = -32505;

function stakeRefusal(body: unknown): unknown {
  if (typeof body !== "object" || body === null || !("error" in body)) return undefined;
  const { error } = body;
  if (typeof error !== "object" || error === null || !("code" in error) || error.code !== STAKE_TOO_LOW) return undefined;
  return "data" in error ? error.data : null;
}

/** Alto (Pimlico) refuses fees below its quotes of the last seconds with only this message, no code of its own. */
const FEE_BELOW_QUOTE = /^(maxFeePerGas|maxPriorityFeePerGas) must be at least \d+/;
export const FEE_TOO_LOW = "FEE_TOO_LOW";

/**
 * Tags the bundler's fee refusal with `data.reason = FEE_TOO_LOW` (code and message unchanged), so the
 * page can re-quote and ask for a new signature without parsing the bundler's wording.
 */
function tagFeeRefusal(body: unknown): { body: unknown; tagged: boolean } {
  if (typeof body !== "object" || body === null || !("error" in body)) return { body, tagged: false };
  const { error } = body;
  if (typeof error !== "object" || error === null || !("message" in error) || typeof error.message !== "string") {
    return { body, tagged: false };
  }
  if (!FEE_BELOW_QUOTE.test(error.message)) return { body, tagged: false };
  const data = "data" in error && typeof error.data === "object" && error.data !== null ? error.data : {};
  return { body: { ...body, error: { ...error, data: { ...data, reason: FEE_TOO_LOW } } }, tagged: true };
}

function rpcError(id: number | string | null, code: number, reason: string, message: string): BundlerResponse {
  return { status: 200, body: { jsonrpc: "2.0", id, error: { code, message: `${reason}: ${message}`, data: { reason } } } };
}

/**
 * Restricted ERC-4337 bundler RPC for the Direct4337 path. Serves only what a Controlled4337Account
 * UserOperation needs (estimate, send, receipt / lookup, gas price, supported EntryPoints) and refuses
 * any operation for another EntryPoint, paymaster or factory, so the bundler credentials cannot be
 * used to relay arbitrary operations. Validity of the operation itself is the EntryPoint's and the
 * paymaster gate's job; this proxy only narrows who may reach the bundler.
 */
export function createBundlerProxy(deps: BundlerProxyDeps) {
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

  async function forward(request: { id: number | string; method: string; params: unknown[] }): Promise<BundlerResponse> {
    let response: Response;
    try {
      response = await fetch(deps.bundlerUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: request.id, method: request.method, params: request.params }),
      });
    } catch {
      return rpcError(request.id, -32603, "BUNDLER_UNAVAILABLE", "The bundler could not be reached");
    }
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      return rpcError(request.id, -32603, "BUNDLER_UNAVAILABLE", `The bundler answered HTTP ${response.status} without JSON`);
    }
    return { status: 200, body };
  }

  /** Only operations carrying final paymaster data this backend signed (and still valid) are sent. */
  async function signedByUs(op: UserOperation, binding: Level2Binding): Promise<boolean> {
    const signable = signableUserOperation(op);
    const data = op.paymasterData === undefined ? null : decodeSponsorPaymasterData(op.paymasterData);
    if (signable === null || data === null || data.validUntil <= Math.floor(deps.nowMs() / 1000)) return false;
    const hash = sponsorPaymasterHash({
      op: signable,
      chainId: deps.chainId,
      paymaster: binding.paymaster,
      validUntil: data.validUntil,
      validAfter: data.validAfter,
    });
    try {
      return isAddressEqual(await recoverMessageAddress({ message: { raw: hash }, signature: data.signature }), binding.paymasterSigner);
    } catch {
      return false;
    }
  }

  async function checkOperation(id: number | string, method: string, params: unknown[]): Promise<BundlerResponse | null> {
    const [rawUserOp, entryPoint] = params;
    if (typeof entryPoint !== "string" || !isAddress(entryPoint, { strict: false }) || !isAddressEqual(entryPoint, ENTRY_POINT_V07)) {
      return rpcError(id, -32602, "ENTRYPOINT_UNSUPPORTED", `Only EntryPoint ${ENTRY_POINT_V07} is served`);
    }
    const parsed = parseUserOperation(rawUserOp);
    if (!parsed.ok) return rpcError(id, -32602, parsed.code, parsed.message);
    const op = parsed.userOp;
    let binding: Level2Binding;
    try {
      binding = await deps.binding();
    } catch {
      return rpcError(id, -32603, "SPONSOR_UNAVAILABLE", "The sponsored account generation is not verified on chain");
    }
    if (op.paymaster === undefined || !isAddressEqual(op.paymaster, binding.paymaster)) {
      return rpcError(id, -32602, "PAYMASTER_REQUIRED", "Only operations paid by the project paymaster are relayed");
    }
    if (op.deployment !== undefined && !isAddressEqual(op.deployment.factory, binding.factory)) {
      return rpcError(id, -32602, "ACCOUNT_FACTORY_NOT_ALLOWED", "Only Controlled4337Account deployments are relayed");
    }
    if (rateLimited(op.sender)) return rpcError(id, -32005, "RATE_LIMITED", "Too many bundler requests for this account");
    if (method === SEND_METHOD) {
      if (!(await signedByUs(op, binding))) {
        return rpcError(id, -32602, "PAYMASTER_SIGNATURE_INVALID", "Only operations with live paymaster data signed by this backend are sent");
      }
    } else if (!(await deps.hasSponsorablePlan(op.sender))) {
      return rpcError(id, -32602, "NO_SPONSORABLE_PLAN", "The sender has no plan that can still be sponsored");
    }
    return null;
  }

  return async function handle(body: unknown): Promise<BundlerResponse> {
    const parsed = rpcRequest.safeParse(body);
    if (!parsed.success) return { status: 400, body: { error: "Invalid JSON-RPC request" } };
    const request = parsed.data;
    const { id, method, params } = request;

    if (method === "eth_supportedEntryPoints") return { status: 200, body: { jsonrpc: "2.0", id, result: [ENTRY_POINT_V07] } };
    if (method === "eth_chainId") return { status: 200, body: { jsonrpc: "2.0", id, result: toHex(deps.chainId) } };
    if (method === GAS_PRICE_METHOD) return forward({ id, method, params: [] });
    if (LOOKUP_METHODS.has(method)) {
      if (params.length !== 1 || !bytes32.safeParse(params[0]).success) {
        return rpcError(id, -32602, "INVALID_PARAMS", "Expected [userOpHash]");
      }
      return forward(request);
    }
    if (OPERATION_METHODS.has(method)) {
      const refused = await checkOperation(id, method, params);
      if (refused !== null) {
        deps.log({ event: "bundler-refused", method, reason: refused.body });
        return refused;
      }
      const answer = await forward({ id, method, params: params.slice(0, 2) });
      const stake = stakeRefusal(answer.body);
      // Every sponsored operation fails the same way until the paymaster stake is raised.
      if (stake !== undefined) deps.log({ event: "bundler-paymaster-stake-too-low", method, data: stake });
      const fee = tagFeeRefusal(answer.body);
      if (fee.tagged) deps.log({ event: "bundler-fee-too-low", method, reason: answer.body });
      return { status: answer.status, body: fee.body };
    }
    return rpcError(id, -32601, "METHOD_NOT_ALLOWED", "Only ERC-4337 UserOperation methods are served");
  };
}

export type BundlerProxy = ReturnType<typeof createBundlerProxy>;
