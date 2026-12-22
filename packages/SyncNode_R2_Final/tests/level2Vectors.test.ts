import { encodeFunctionData, getAddress, hashTypedData, parseAbi, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { getUserOperationHash } from "viem/account-abstraction";
import { describe, expect, it } from "vitest";
import {
  controlled4337AccountAbi,
  controlledAccountCodeHash,
  controlledAccountFactoryData,
  controlledUserOperationTypedData,
  predictControlledAccount,
} from "../src/sponsored/accounts.js";
import { packedUserOperationHash, sponsoredUserOperationHash } from "../src/sponsored/executionEvidence.js";
import { ENTRY_POINT_V07 } from "../src/sponsored/plan.js";
import {
  encodeSponsorPaymasterData,
  initCodeOf,
  packUint128Pair,
  sponsorPaymasterHash,
  type SignableUserOperation,
} from "../src/sponsored/userOperation.js";

/**
 * The same operation as test/Level2Vectors.t.sol, computed offline: every value below is what the
 * real contracts (EntryPoint v0.7, SponsoredPlanPaymaster, Controlled4337Account / Factory) produced
 * on the Sepolia chain id. The forge test pins the same constants.
 */
const CHAIN_ID = 11_155_111;
// Anvil accounts #0 and #2 — public test keys, never funded on a real network.
const controllerKey = privateKeyToAccount("0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80");
const paymasterSignerKey = privateKeyToAccount("0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a");

const FACTORY: Address = getAddress("0xF62849F9A0B5Bf2913b396098F7c7019b51A820a");
const IMPLEMENTATION: Address = getAddress("0x4f81992FCe2E1846dD528eC0102e6eE1f61ed3e2");
const PAYMASTER: Address = getAddress("0x2e234DAe75C793f67A35089C9d99245E1C58470b");
const ACCOUNT: Address = getAddress("0xFEf62BAB9b1a8a53dd111226519731171e5F8287");
const CODE_HASH: Hex = "0xb394daca8476d7d4089dcbb4529b59f4d3e80d32cd88626b0cb4a0ef96360136";
const PAYMASTER_HASH: Hex = "0x6afc94edd5a9ad1d6caa5906f7afc4be2ddc4c6f38e9382565c7ff4bec0935e7";
const PAYMASTER_SIGNATURE: Hex =
  "0x984d29eb2600113b9de24d1041f7ab570baf0585b0384b855cc456d3d6d286de1ae2d302e30b58911e7f81b9e3aab67de7935a344ce93b9e263715f7ab7586231b";
const USER_OP_HASH: Hex = "0xf80ac20954bc168b07b08f60ff6e98ba33e24f687bbc0fd19440d53b3f450b14";
const CONTROLLER_DIGEST: Hex = "0x9fc4fdb64be0f76028ffa8b50eab57c89108cedc50dd9a05e7d19e5e4458c8e6";
const CONTROLLER_SIGNATURE: Hex =
  "0xe1b8eb2c77db50b60da07adb7cd1bba142855d41cc6ff8815e7b96df114376283f5ef7e5974d900b4a79a0d06be6d8b5367a1cbce3bf4726bb2b7e8eda816aa91c";

const SEPOLIA_USDC: Address = getAddress("0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238");
const PERMIT2: Address = getAddress("0x000000000022D473030F116dDEE9F6B43aC78BA3");
const VALID_UNTIL = 1_800_000_600;

const op: SignableUserOperation = {
  sender: ACCOUNT,
  nonce: 0n,
  deployment: { factory: FACTORY, data: controlledAccountFactoryData(controllerKey.address) },
  callData: encodeFunctionData({
    abi: controlled4337AccountAbi,
    functionName: "executeBatch",
    args: [
      [
        {
          target: SEPOLIA_USDC,
          value: 0n,
          data: encodeFunctionData({
            abi: parseAbi(["function approve(address spender,uint256 amount) returns (bool)"]),
            functionName: "approve",
            args: [PERMIT2, 100_000_000n],
          }),
        },
      ],
    ],
  }),
  callGasLimit: 500_000n,
  verificationGasLimit: 1_000_000n,
  preVerificationGas: 60_000n,
  maxFeePerGas: 2_000_000_000n,
  maxPriorityFeePerGas: 1_000_000_000n,
  paymasterVerificationGasLimit: 60_000n,
  paymasterPostOpGasLimit: 0n,
};

describe("Level 2 cross-language vectors (test/Level2Vectors.t.sol)", () => {
  it("should predict the factory's account address and clone code hash offline", () => {
    expect(predictControlledAccount({ factory: FACTORY, implementation: IMPLEMENTATION, controller: controllerKey.address })).toBe(
      ACCOUNT,
    );
    expect(controlledAccountCodeHash(IMPLEMENTATION)).toBe(CODE_HASH);
  });

  it("should compute SponsoredPlanPaymaster.getHash and sign it exactly as the paymaster verifies", async () => {
    const hash = sponsorPaymasterHash({ op, chainId: CHAIN_ID, paymaster: PAYMASTER, validUntil: VALID_UNTIL, validAfter: 0 });
    expect(hash).toBe(PAYMASTER_HASH);
    expect(await paymasterSignerKey.signMessage({ message: { raw: hash } })).toBe(PAYMASTER_SIGNATURE);
  });

  it("should compute EntryPoint.getUserOpHash from both the unpacked and the packed operation", () => {
    const paymasterData = encodeSponsorPaymasterData({ validUntil: VALID_UNTIL, validAfter: 0, signature: PAYMASTER_SIGNATURE });
    const viemHash = getUserOperationHash({
      chainId: CHAIN_ID,
      entryPointAddress: ENTRY_POINT_V07,
      entryPointVersion: "0.7",
      userOperation: {
        sender: op.sender,
        nonce: op.nonce,
        factory: FACTORY,
        factoryData: op.deployment?.data ?? "0x",
        callData: op.callData,
        callGasLimit: op.callGasLimit,
        verificationGasLimit: op.verificationGasLimit,
        preVerificationGas: op.preVerificationGas,
        maxFeePerGas: op.maxFeePerGas,
        maxPriorityFeePerGas: op.maxPriorityFeePerGas,
        paymaster: PAYMASTER,
        paymasterVerificationGasLimit: op.paymasterVerificationGasLimit,
        paymasterPostOpGasLimit: op.paymasterPostOpGasLimit,
        paymasterData,
        signature: "0x",
      },
    });
    expect(viemHash).toBe(USER_OP_HASH);
    const packed = packedUserOperationHash(
      {
        sender: op.sender,
        nonce: op.nonce,
        initCode: initCodeOf(op),
        callData: op.callData,
        accountGasLimits: packUint128Pair(op.verificationGasLimit, op.callGasLimit),
        preVerificationGas: op.preVerificationGas,
        gasFees: packUint128Pair(op.maxPriorityFeePerGas, op.maxFeePerGas),
        paymasterAndData: `${PAYMASTER}${packUint128Pair(60_000n, 0n).slice(2)}${paymasterData.slice(2)}`,
        signature: "0x",
      },
      ENTRY_POINT_V07,
      CHAIN_ID,
    );
    expect(packed).toBe(USER_OP_HASH);
    expect(sponsoredUserOperationHash({ op, paymaster: PAYMASTER, paymasterData, entryPoint: ENTRY_POINT_V07, chainId: CHAIN_ID })).toBe(
      USER_OP_HASH,
    );
  });

  it("should produce the controller's EIP-712 digest and signature the account accepts", async () => {
    const typedData = controlledUserOperationTypedData({ account: ACCOUNT, chainId: CHAIN_ID, userOpHash: USER_OP_HASH });
    expect(hashTypedData(typedData)).toBe(CONTROLLER_DIGEST);
    expect(await controllerKey.signTypedData(typedData)).toBe(CONTROLLER_SIGNATURE);
  });
});
