import {
  TransactionNotFoundError,
  TransactionReceiptNotFoundError,
  getAddress,
  parseAbi,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import { entryPoint07Abi } from "viem/account-abstraction";
import { ENTRY_POINT_V07 } from "../sponsored/plan.js";
import {
  controlled4337AccountAbi,
  controlled4337FactoryAbi,
  sponsoredPlanPaymasterAbi,
  type Level2BindingReads,
} from "../sponsored/accounts.js";
import type { SponsorFeeReads } from "../sponsored/paymasterGate.js";
import { allowanceTransferAbi, readSpenderLimits } from "../permit2/client.js";
import { pullSourceFromChain } from "../permit2/ownerControls.js";
import { PERMIT_SINGLE_TYPES, permit2Domain, toViemPermitSingle } from "../permit2/typedData.js";
import { boundedSpenderAbi } from "../relayer/abi.js";
import { erc2612Abi, readErc2612Context } from "./erc2612.js";
import type { Erc2612ProbeCache } from "./erc2612Probe.js";
import type { PermitPlanChain } from "./permitPlan.js";

const erc20AllowanceAbi = parseAbi([
  "function allowance(address owner,address spender) view returns (uint256)",
  "function balanceOf(address owner) view returns (uint256)",
]);
const userOperationEventAbi = parseAbi([
  "event UserOperationEvent(bytes32 indexed userOpHash,address indexed sender,address indexed paymaster,uint256 nonce,bool success,uint256 actualGasCost,uint256 actualGasUsed)",
]);

/** Log searches are chunked so public RPCs accept the range. */
const LOG_RANGE = 2_000n;

export function createPermitPlanChain(args: {
  client: PublicClient;
  chainId: number;
  permit2: Address;
  spender: Address;
  /** Gate for the ERC2612 method: only a token whose `permit` passed the simulation is offered. */
  erc2612Probe: Erc2612ProbeCache;
  /** EIP-7702 delegates whose owners may still be offered ERC2612 (see `readErc2612Context`). */
  erc2612Delegates: readonly Address[];
}): PermitPlanChain & Level2BindingReads & SponsorFeeReads {
  const { client, chainId } = args;
  const permit2 = getAddress(args.permit2);
  const spender = getAddress(args.spender);
  const spenderContract = { address: spender, abi: boundedSpenderAbi } as const;
  /** Immutable on the spender; a failed read is not cached. */
  let erc2612Ttl: Promise<bigint> | undefined;

  return {
    async latestBlock() {
      const block = await client.getBlock({ blockTag: "latest" });
      return { number: block.number, timestamp: block.timestamp };
    },

    async baseFeePerGas() {
      const block = await client.getBlock({ blockTag: "latest" });
      if (block.baseFeePerGas === null) throw new Error("The latest block has no base fee");
      return block.baseFeePerGas;
    },

    async erc20Allowance(owner, token, blockNumber) {
      return client.readContract({
        address: getAddress(token),
        abi: erc20AllowanceAbi,
        functionName: "allowance",
        args: [getAddress(owner), permit2],
        ...(blockNumber === undefined ? {} : { blockNumber }),
      });
    },

    async erc20Balance(owner, token) {
      return client.readContract({
        address: getAddress(token),
        abi: erc20AllowanceAbi,
        functionName: "balanceOf",
        args: [getAddress(owner)],
      });
    },

    async getCode(account, blockNumber) {
      return client.getCode({ address: getAddress(account), ...(blockNumber === undefined ? {} : { blockNumber }) });
    },

    async accountController(account, blockNumber) {
      return client.readContract({
        address: getAddress(account),
        abi: controlled4337AccountAbi,
        functionName: "controller",
        ...(blockNumber === undefined ? {} : { blockNumber }),
      });
    },

    async factoryImplementation(factory) {
      return client.readContract({
        address: getAddress(factory),
        abi: controlled4337FactoryAbi,
        functionName: "accountImplementation",
      });
    },

    async implementationPolicy(implementation) {
      const account = { address: getAddress(implementation), abi: controlled4337AccountAbi } as const;
      const [entryPoint, expectedPaymaster, accountPermit2, factory] = await Promise.all([
        client.readContract({ ...account, functionName: "entryPoint" }),
        client.readContract({ ...account, functionName: "expectedPaymaster" }),
        client.readContract({ ...account, functionName: "permit2" }),
        client.readContract({ ...account, functionName: "factory" }),
      ]);
      return { entryPoint, expectedPaymaster, permit2: accountPermit2, factory };
    },

    async paymasterPolicy(paymaster) {
      const contract = { address: getAddress(paymaster), abi: sponsoredPlanPaymasterAbi } as const;
      const [entryPoint, verifyingSigner, deposit, info] = await Promise.all([
        client.readContract({ ...contract, functionName: "entryPoint" }),
        client.readContract({ ...contract, functionName: "verifyingSigner" }),
        client.readContract({ ...contract, functionName: "getDeposit" }),
        client.readContract({
          address: ENTRY_POINT_V07,
          abi: entryPoint07Abi,
          functionName: "getDepositInfo",
          args: [getAddress(paymaster)],
        }),
      ]);
      return { entryPoint, verifyingSigner, deposit, staked: info.staked, stake: info.stake, unstakeDelaySec: info.unstakeDelaySec };
    },

    async permit2Allowance(owner, token, blockNumber) {
      const [amount, expiration, nonce] = await client.readContract({
        address: permit2,
        abi: allowanceTransferAbi,
        functionName: "allowance",
        args: [getAddress(owner), getAddress(token), spender],
        ...(blockNumber === undefined ? {} : { blockNumber }),
      });
      return { amount, expiration: BigInt(expiration), nonce: BigInt(nonce) };
    },

    async spenderState(owner, token, blockNumber) {
      const pair = [getAddress(owner), getAddress(token)] as const;
      const at = blockNumber === undefined ? {} : { blockNumber };
      const [
        source,
        tokenDisabled,
        lifetimeBudget,
        spentLifetime,
        remainingLifetime,
        erc2612Expiry,
        [maxPerPull, maxPerDay],
      ] = await Promise.all([
        client.readContract({ ...spenderContract, functionName: "pullSource", args: pair, ...at }),
        client.readContract({ ...spenderContract, functionName: "tokenDisabled", args: pair, ...at }),
        client.readContract({ ...spenderContract, functionName: "lifetimeBudget", args: pair, ...at }),
        client.readContract({ ...spenderContract, functionName: "spentLifetime", args: pair, ...at }),
        client.readContract({ ...spenderContract, functionName: "remainingLifetime", args: pair, ...at }),
        client.readContract({ ...spenderContract, functionName: "erc2612AuthorizationExpiry", args: pair, ...at }),
        readSpenderLimits({ client, spender }),
      ]);
      return {
        source: pullSourceFromChain(source),
        tokenDisabled,
        lifetimeBudget,
        spentLifetime,
        remainingLifetime,
        maxPerPull,
        maxPerDay,
        erc2612Expiry: BigInt(erc2612Expiry),
      };
    },

    async isSpenderOperator(spenderAddress, account) {
      return client.readContract({
        address: getAddress(spenderAddress),
        abi: boundedSpenderAbi,
        functionName: "operator",
        args: [getAddress(account)],
      });
    },

    async spenderAllowance(owner, token) {
      return client.readContract({
        address: getAddress(token),
        abi: erc20AllowanceAbi,
        functionName: "allowance",
        args: [getAddress(owner), spender],
      });
    },

    async erc2612Domain(owner, token) {
      const [context, probe] = await Promise.all([
        readErc2612Context({
          client,
          token,
          owner,
          deadline: 0n,
          allowed7702Delegates: args.erc2612Delegates,
        }),
        args.erc2612Probe.check(token),
      ]);
      if (context === null) return null;
      if (
        probe.kind !== "COMPATIBLE" ||
        probe.domain.name !== context.domain.name ||
        probe.domain.version !== context.domain.version
      ) {
        return null;
      }
      return { name: context.domain.name, version: context.domain.version };
    },

    async erc2612Nonce(owner, token) {
      return client.readContract({
        address: getAddress(token),
        abi: erc2612Abi,
        functionName: "nonces",
        args: [getAddress(owner)],
      });
    },

    async erc2612AuthorizationTtl() {
      erc2612Ttl ??= client
        .readContract({ ...spenderContract, functionName: "ERC2612_AUTHORIZATION_TTL" })
        .then(BigInt)
        .catch((error: unknown) => {
          erc2612Ttl = undefined;
          throw error;
        });
      return erc2612Ttl;
    },

    async getTransaction(hash) {
      try {
        const tx = await client.getTransaction({ hash });
        return { from: tx.from, to: tx.to, input: tx.input, value: tx.value };
      } catch (error) {
        if (error instanceof TransactionNotFoundError) return null;
        throw error;
      }
    },

    async getReceipt(hash) {
      try {
        const receipt = await client.getTransactionReceipt({ hash });
        return {
          status: receipt.status,
          blockNumber: receipt.blockNumber,
          logs: receipt.logs.map((log) => ({ address: log.address, topics: log.topics, data: log.data })),
        };
      } catch (error) {
        if (error instanceof TransactionReceiptNotFoundError) return null;
        throw error;
      }
    },

    async findActivationTx(owner, token, fromBlock) {
      const latest = await client.getBlockNumber();
      let found: Hex | null = null;
      for (let start = fromBlock; start <= latest; start += LOG_RANGE) {
        const end = start + LOG_RANGE - 1n < latest ? start + LOG_RANGE - 1n : latest;
        const logs = await client.getContractEvents({
          ...spenderContract,
          eventName: "AuthorizationActivated",
          args: { owner: getAddress(owner), token: getAddress(token) },
          fromBlock: start,
          toBlock: end,
        });
        const last = logs.at(-1);
        if (last?.transactionHash) found = last.transactionHash;
      }
      return found;
    },

    async findUserOperationEvent({ entryPoint, sender, nonce, fromBlock }) {
      const latest = await client.getBlockNumber();
      for (let start = fromBlock; start <= latest; start += LOG_RANGE) {
        const end = start + LOG_RANGE - 1n < latest ? start + LOG_RANGE - 1n : latest;
        const logs = await client.getContractEvents({
          address: getAddress(entryPoint),
          abi: userOperationEventAbi,
          eventName: "UserOperationEvent",
          args: { sender: getAddress(sender) },
          fromBlock: start,
          toBlock: end,
        });
        const match = logs.find((log) => log.args.nonce === nonce);
        if (match?.transactionHash && match.blockNumber !== null && match.args.userOpHash && match.args.paymaster) {
          return {
            txHash: match.transactionHash,
            blockNumber: match.blockNumber,
            userOpHash: match.args.userOpHash,
            sender: getAddress(sender),
            paymaster: getAddress(match.args.paymaster),
            nonce,
            success: match.args.success === true,
            actualGasCost: match.args.actualGasCost ?? 0n,
          };
        }
      }
      return null;
    },

    async verifyPermitSignature(owner, permit, signature) {
      return client.verifyTypedData({
        address: getAddress(owner),
        domain: permit2Domain(chainId, permit2),
        types: PERMIT_SINGLE_TYPES,
        primaryType: "PermitSingle",
        message: toViemPermitSingle(permit),
        signature,
      });
    },
  };
}
