import {
  createPublicClient,
  createWalletClient,
  getAddress,
  parseSignature,
  type Address,
  type Hex,
  type TransactionReceipt,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { finitePositiveUint160, positiveUint160 } from "../amount.js";
import type { Erc2612ActivationCall } from "../onboarding/erc2612Relay.js";
import { readSpenderPullState } from "../permit2/client.js";
import { computePullCapacity } from "../permit2/ownerControls.js";
import { toViemPermitBatch, toViemPermitSingle } from "../permit2/typedData.js";
import type { OnChainPullCapacity, PermitBatch, PermitSingle } from "../types.js";
import { boundedSpenderAbi } from "./abi.js";
import { rpcTransport, type RpcEndpoints } from "../rpc.js";
import { classifyWriteFailure, type BroadcastOutcome } from "./broadcast.js";

export interface PullCall {
  owner: Address;
  token: Address;
  amount: bigint;
}

export class Permit2Relayer {
  private readonly account;
  private readonly publicClient;
  private readonly walletClient;
  readonly spender: Address;
  readonly permit2: Address;

  constructor(args: { rpc: RpcEndpoints; privateKey: Hex; chainId: number; spender: Address; permit2: Address }) {
    if (args.chainId !== sepolia.id) throw new Error("This reference build is pinned to Sepolia");
    this.account = privateKeyToAccount(args.privateKey);
    const transport = rpcTransport(args.rpc);
    this.publicClient = createPublicClient({ chain: sepolia, transport });
    this.walletClient = createWalletClient({ account: this.account, chain: sepolia, transport });
    this.spender = getAddress(args.spender);
    this.permit2 = getAddress(args.permit2);
  }

  get operatorAddress(): Address {
    return this.account.address;
  }

  async getTransactionCount(): Promise<number> {
    return this.publicClient.getTransactionCount({
      address: this.account.address,
      blockTag: "pending",
    });
  }

  async activatePermitSingle(owner: Address, permit: PermitSingle, signature: Hex): Promise<Hex> {
    if (getAddress(permit.spender) !== this.spender) {
      throw new Error("Permit spender must equal configured spender");
    }
    finitePositiveUint160(permit.details.amount, "Permit2 amount");
    const { request } = await this.publicClient.simulateContract({
      account: this.account,
      address: this.spender,
      abi: boundedSpenderAbi,
      functionName: "activatePermitSingle",
      args: [getAddress(owner), toViemPermitSingle(permit), signature],
    });
    return this.walletClient.writeContract(request);
  }

  /**
   * `activatePermitSingle` with a classified outcome. Nothing is sent before the nonce read and
   * the simulation succeed, so their failures are `rejected`; the write uses that exact nonce.
   */
  async submitActivatePermitSingle(owner: Address, permit: PermitSingle, signature: Hex): Promise<BroadcastOutcome> {
    if (getAddress(permit.spender) !== this.spender) {
      return { kind: "rejected", error: "Permit spender must equal configured spender" };
    }
    let nonce: number;
    let simulated;
    try {
      finitePositiveUint160(permit.details.amount, "Permit2 amount");
      nonce = await this.getTransactionCount();
      simulated = await this.publicClient.simulateContract({
        account: this.account,
        address: this.spender,
        abi: boundedSpenderAbi,
        functionName: "activatePermitSingle",
        args: [getAddress(owner), toViemPermitSingle(permit), signature],
      });
    } catch (error) {
      return { kind: "rejected", error: error instanceof Error ? error.message : String(error) };
    }
    try {
      const hash = await this.walletClient.writeContract({ ...simulated.request, nonce });
      return { kind: "submitted", hash, nonce };
    } catch (error) {
      return classifyWriteFailure(error, undefined, nonce);
    }
  }

  async activatePermitBatch(owner: Address, permit: PermitBatch, signature: Hex): Promise<Hex> {
    if (getAddress(permit.spender) !== this.spender) {
      throw new Error("Permit spender must equal configured spender");
    }
    for (const details of permit.details) finitePositiveUint160(details.amount, "Permit2 amount");
    const { request } = await this.publicClient.simulateContract({
      account: this.account,
      address: this.spender,
      abi: boundedSpenderAbi,
      functionName: "activatePermitBatch",
      args: [getAddress(owner), toViemPermitBatch(permit), signature],
    });
    return this.walletClient.writeContract(request);
  }

  async isOperator(): Promise<boolean> {
    return this.publicClient.readContract({
      address: this.spender,
      abi: boundedSpenderAbi,
      functionName: "operator",
      args: [this.account.address],
    });
  }

  async readPullCapacity(owner: Address, token: Address): Promise<OnChainPullCapacity> {
    const state = await readSpenderPullState({
      client: this.publicClient,
      permit2: this.permit2,
      spender: this.spender,
      owner,
      token,
    });
    return { pullableNow: computePullCapacity(state).pullableNow, tokenDisabled: state.tokenDisabled };
  }

  async pull(call: PullCall): Promise<BroadcastOutcome> {
    positiveUint160(call.amount, "pull amount");
    const nonce = await this.getTransactionCount();
    let simulated;
    try {
      simulated = await this.publicClient.simulateContract({
        account: this.account,
        address: this.spender,
        abi: boundedSpenderAbi,
        functionName: "pull",
        args: [getAddress(call.owner), getAddress(call.token), call.amount],
      });
    } catch (error) {
      // Simulation never broadcasts: the revert is definitive and nothing is in flight.
      return { kind: "rejected", error: error instanceof Error ? error.message : String(error) };
    }
    try {
      const hash = await this.walletClient.writeContract(simulated.request);
      return { kind: "submitted", hash, nonce };
    } catch (error) {
      return classifyWriteFailure(error, undefined, nonce);
    }
  }

  /** Relays the owner's EIP-2612 permit for this spender through `activateErc2612Permit`. */
  async activateErc2612Permit(call: Erc2612ActivationCall): Promise<BroadcastOutcome> {
    let nonce: number;
    let simulated;
    try {
      finitePositiveUint160(call.value, "EIP-2612 value");
      const signature = parseSignature(call.signature);
      const v = signature.v ?? BigInt(signature.yParity + 27);
      nonce = await this.getTransactionCount();
      simulated = await this.publicClient.simulateContract({
        account: this.account,
        address: this.spender,
        abi: boundedSpenderAbi,
        functionName: "activateErc2612Permit",
        args: [
          getAddress(call.owner),
          getAddress(call.token),
          call.value,
          call.deadline,
          Number(v),
          signature.r,
          signature.s,
        ],
      });
    } catch (error) {
      return { kind: "rejected", error: error instanceof Error ? error.message : String(error) };
    }
    try {
      const hash = await this.walletClient.writeContract({ ...simulated.request, nonce });
      return { kind: "submitted", hash, nonce };
    } catch (error) {
      return classifyWriteFailure(error, undefined, nonce);
    }
  }

  async wait(hash: Hex): Promise<TransactionReceipt> {
    return this.publicClient.waitForTransactionReceipt({ hash, confirmations: 2, timeout: 120_000 });
  }

  async getReceipt(hash: Hex): Promise<TransactionReceipt | null> {
    try {
      return await this.publicClient.getTransactionReceipt({ hash });
    } catch {
      return null;
    }
  }

  async getTransaction(hash: Hex) {
    return this.publicClient.getTransaction({ hash });
  }
}
