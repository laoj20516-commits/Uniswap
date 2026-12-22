import {
  BaseError,
  createPublicClient,
  createWalletClient,
  decodeErrorResult,
  encodeFunctionData,
  getAddress,
  isHex,
  type Address,
  type Hex,
  type SignedAuthorization,
  type TransactionReceipt,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { isDelegatedTo } from "../gas/eip7702.js";
import type { DelegateActivationState, DelegatePolicy } from "../onboarding/delegate7702.js";
import { readSpenderPullState } from "../permit2/client.js";
import { rpcTransport, type RpcEndpoints } from "../rpc.js";
import { bounded7702DelegateAbi, bounded7702DelegateFactoryAbi, boundedSpenderActivationErrorsAbi } from "./abi.js";
import { classifyWriteFailure, type BroadcastOutcome } from "./broadcast.js";

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));
const delegateRevertAbi = [...bounded7702DelegateAbi, ...boundedSpenderActivationErrorsAbi];

/** Raw revert bytes: `RawContractError.data` (hex or `{ data }`) or `ContractFunctionRevertedError.raw`. */
function ownRevertData(cause: unknown): Hex | undefined {
  if (typeof cause !== "object" || cause === null) return undefined;
  if ("raw" in cause && isHex(cause.raw)) return cause.raw;
  if (!("data" in cause)) return undefined;
  const { data } = cause;
  if (isHex(data)) return data;
  if (typeof data === "object" && data !== null && "data" in data && isHex(data.data)) return data.data;
  return undefined;
}

function revertData(error: BaseError): Hex | undefined {
  return ownRevertData(error.walk((cause) => ownRevertData(cause) !== undefined));
}

/**
 * Names a simulation revert of a delegated owner's call: delegate errors (`AlreadyBootstrapped()`,
 * `BootstrapExpired(…)`, …), spender errors it bubbles up, or `Error(string)` reasons.
 */
export function describeDelegateRevert(error: unknown): string {
  if (!(error instanceof BaseError)) return errorText(error);
  const data = revertData(error);
  if (data === undefined || data === "0x") return error.shortMessage;
  try {
    const { errorName, args } = decodeErrorResult({ abi: delegateRevertAbi, data });
    return `${errorName}(${(args ?? []).map((arg) => String(arg)).join(", ")})`;
  } catch {
    return `reverted with unrecognized data ${data.slice(0, 10)}`;
  }
}

/**
 * Relayer side of the Bounded7702Delegate flow: deploys policy delegates through the factory,
 * sends the owner's EIP-7702 authorization with `bootstrap()` as one type-4 transaction, and
 * relays revocations. Must be the policy `relayer` (the delegate checks msg.sender).
 */
export class Delegate7702Relayer {
  private readonly account;
  private readonly publicClient;
  private readonly walletClient;
  readonly factory: Address;
  readonly permit2: Address;
  readonly spender: Address;

  constructor(args: { rpc: RpcEndpoints; privateKey: Hex; chainId: number; factory: Address; permit2: Address; spender: Address }) {
    if (args.chainId !== sepolia.id) throw new Error("This reference build is pinned to Sepolia");
    this.account = privateKeyToAccount(args.privateKey);
    const transport = rpcTransport(args.rpc);
    this.publicClient = createPublicClient({ chain: sepolia, transport });
    this.walletClient = createWalletClient({ account: this.account, chain: sepolia, transport });
    this.factory = getAddress(args.factory);
    this.permit2 = getAddress(args.permit2);
    this.spender = getAddress(args.spender);
  }

  get address(): Address {
    return this.account.address;
  }

  predict(policy: DelegatePolicy): Promise<Address> {
    return this.publicClient.readContract({
      address: this.factory,
      abi: bounded7702DelegateFactoryAbi,
      functionName: "predict",
      args: [policy],
    });
  }

  async isDeployed(policy: DelegatePolicy): Promise<boolean> {
    const code = await this.publicClient.getCode({ address: await this.predict(policy) });
    return code !== undefined && code !== "0x";
  }

  /** Idempotent CREATE2 deploy; the relayer pays once per policy, shared by its owners. */
  async ensureDeployed(policy: DelegatePolicy): Promise<Address> {
    const delegate = await this.predict(policy);
    if (await this.isDeployed(policy)) return delegate;
    const { request } = await this.publicClient.simulateContract({
      account: this.account,
      address: this.factory,
      abi: bounded7702DelegateFactoryAbi,
      functionName: "deploy",
      args: [policy],
    });
    const receipt = await this.wait(await this.walletClient.writeContract(request));
    if (receipt.status !== "success") throw new Error(`Delegate deployment reverted in ${receipt.transactionHash}`);
    return delegate;
  }

  async readOwnerState(owner: Address): Promise<{ code: Hex | undefined; nonce: number }> {
    const [code, nonce] = await Promise.all([
      this.publicClient.getCode({ address: owner }),
      this.publicClient.getTransactionCount({ address: owner, blockTag: "pending" }),
    ]);
    return { code, nonce };
  }

  async readActivation(owner: Address, token: Address, delegate: Address): Promise<DelegateActivationState> {
    const [delegationCode, state] = await Promise.all([
      this.publicClient.getCode({ address: owner }),
      readSpenderPullState({ client: this.publicClient, permit2: this.permit2, spender: this.spender, owner, token }),
    ]);
    const bootstrapped = isDelegatedTo(delegationCode, delegate)
      ? await this.publicClient.readContract({ address: owner, abi: bounded7702DelegateAbi, functionName: "isBootstrapped" })
      : false;
    return {
      delegationCode,
      bootstrapped,
      source: state.source,
      permit2Amount: state.permit2Amount,
      permit2Expiration: state.permit2Expiration,
    };
  }

  /**
   * One transaction from the relayer to the owner's address: with `authorization` it is type 4,
   * so the delegation is applied before `bootstrap()` runs. Simulated first; a simulation revert
   * is definitive and nothing is broadcast.
   */
  async bootstrap(call: { owner: Address; authorization?: SignedAuthorization }): Promise<BroadcastOutcome> {
    const to = getAddress(call.owner);
    const data = encodeFunctionData({ abi: bounded7702DelegateAbi, functionName: "bootstrap" });
    const authorizationList = call.authorization ? [call.authorization] : undefined;
    const nonce = await this.publicClient.getTransactionCount({ address: this.account.address, blockTag: "pending" });
    try {
      await this.publicClient.call({ account: this.account.address, to, data, ...(authorizationList ? { authorizationList } : {}) });
    } catch (error) {
      return { kind: "rejected", error: describeDelegateRevert(error) };
    }
    try {
      const hash = await this.walletClient.sendTransaction({ to, data, ...(authorizationList ? { authorizationList } : {}) });
      return { kind: "submitted", hash, nonce };
    } catch (error) {
      return classifyWriteFailure(error, undefined, nonce);
    }
  }

  async relayerRevoke(owner: Address): Promise<BroadcastOutcome> {
    const nonce = await this.publicClient.getTransactionCount({ address: this.account.address, blockTag: "pending" });
    let simulated;
    try {
      simulated = await this.publicClient.simulateContract({
        account: this.account,
        address: getAddress(owner),
        abi: bounded7702DelegateAbi,
        functionName: "relayerRevoke",
      });
    } catch (error) {
      return { kind: "rejected", error: describeDelegateRevert(error) };
    }
    try {
      return { kind: "submitted", hash: await this.walletClient.writeContract(simulated.request), nonce };
    } catch (error) {
      return classifyWriteFailure(error, undefined, nonce);
    }
  }

  async ownerRevoke(call: { owner: Address; deadline: bigint; signature: Hex }): Promise<BroadcastOutcome> {
    const nonce = await this.publicClient.getTransactionCount({ address: this.account.address, blockTag: "pending" });
    let simulated;
    try {
      simulated = await this.publicClient.simulateContract({
        account: this.account,
        address: getAddress(call.owner),
        abi: bounded7702DelegateAbi,
        functionName: "ownerRevoke",
        args: [call.deadline, call.signature],
      });
    } catch (error) {
      return { kind: "rejected", error: describeDelegateRevert(error) };
    }
    try {
      return { kind: "submitted", hash: await this.walletClient.writeContract(simulated.request), nonce };
    } catch (error) {
      return classifyWriteFailure(error, undefined, nonce);
    }
  }

  wait(hash: Hex): Promise<TransactionReceipt> {
    return this.publicClient.waitForTransactionReceipt({ hash, confirmations: 2, timeout: 120_000 });
  }
}
