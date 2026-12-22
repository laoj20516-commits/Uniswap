/**
 * Predict the project Executor address for SPONSOR_ERC2612_EXECUTOR (no deployment, no broadcast).
 *
 *   npx tsx scripts/predictErc2612Executor.ts
 *
 * Prints only public addresses — never the controller private key.
 */
import "dotenv/config";
import { createPublicClient, getAddress, http, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";

const key = process.env.SPONSOR_ERC2612_EXECUTOR_CONTROLLER_KEY;
const factoryValue = process.env.CONTROLLED_ACCOUNT_FACTORY;
const rpc = process.env.SEPOLIA_RPC_URL ?? process.env.RPC_URL;

if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key)) {
  throw new Error("Executor controller key missing or invalid");
}
if (!factoryValue || !rpc) {
  throw new Error("Factory or RPC missing");
}

const controller = privateKeyToAccount(key as `0x${string}`).address;
const factory = getAddress(factoryValue);

const client = createPublicClient({
  chain: sepolia,
  transport: http(rpc),
});

if ((await client.getChainId()) !== sepolia.id) {
  throw new Error("RPC is not Sepolia");
}

const executor = await client.readContract({
  address: factory,
  abi: parseAbi(["function getAddress(address controller, uint256 salt) view returns (address)"]),
  functionName: "getAddress",
  args: [controller, 0n],
});

const code = await client.getCode({ address: executor });
const deployed = code !== undefined && code !== "0x";

console.log({
  controller,
  factory,
  executor,
  salt: 0,
  deployed,
  note: "Put executor into SPONSOR_ERC2612_EXECUTOR — never use the controller address as Executor",
});
