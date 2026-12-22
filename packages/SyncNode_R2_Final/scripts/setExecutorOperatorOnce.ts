/**
 * One-shot: BoundedSpender.setOperator(executor, true) from ADMIN (DEPLOYER_PRIVATE_KEY).
 * Approved broadcast only — never prints private keys.
 */
import "dotenv/config";
import { createPublicClient, createWalletClient, getAddress, http, parseAbi, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";

const EXECUTOR = getAddress("0xB7478B8a1CeD0fA55B67280Ff512069B2a451e7F");
const SPENDER = getAddress("0xC6Dcb35A2C97d5c9c8eCbB97eA9Fed5f6bD639D3");
const EXPECTED_ADMIN = getAddress("0xD480a5516FFfB9D4B8edbbd66765D57fDE9ddce7");

const rawKey = process.env.DEPLOYER_PRIVATE_KEY?.trim().replace(/^['"]|['"]$/g, "");
const key =
  rawKey === undefined
    ? undefined
    : rawKey.startsWith("0x")
      ? rawKey
      : /^[0-9a-fA-F]{64}$/.test(rawKey)
        ? `0x${rawKey}`
        : rawKey;
const rpc = process.env.SEPOLIA_RPC_URL ?? process.env.RPC_URL;
if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key)) {
  throw new Error("DEPLOYER_PRIVATE_KEY missing or invalid");
}
if (!rpc) throw new Error("SEPOLIA_RPC_URL / RPC_URL missing");

const account = privateKeyToAccount(key as Hex);
if (getAddress(account.address) !== EXPECTED_ADMIN) {
  throw new Error(`DEPLOYER key address ${account.address} != expected admin ${EXPECTED_ADMIN}`);
}

const abi = parseAbi([
  "function setOperator(address account, bool allowed)",
  "function operator(address account) view returns (bool)",
]);

const publicClient = createPublicClient({ chain: sepolia, transport: http(rpc) });
const wallet = createWalletClient({ account, chain: sepolia, transport: http(rpc) });

const before = await publicClient.readContract({
  address: SPENDER,
  abi,
  functionName: "operator",
  args: [EXECUTOR],
});
console.log(
  JSON.stringify({
    phase: "before",
    admin: account.address,
    spender: SPENDER,
    executor: EXECUTOR,
    operator: before,
  }),
);

if (before === true) {
  console.log(JSON.stringify({ phase: "skip", reason: "already operator" }));
  process.exit(0);
}

await publicClient.simulateContract({
  account,
  address: SPENDER,
  abi,
  functionName: "setOperator",
  args: [EXECUTOR, true],
});
console.log(JSON.stringify({ phase: "simulate", ok: true }));

const hash = await wallet.writeContract({
  address: SPENDER,
  abi,
  functionName: "setOperator",
  args: [EXECUTOR, true],
});
console.log(JSON.stringify({ phase: "sent", hash }));

const receipt = await publicClient.waitForTransactionReceipt({ hash });
const after = await publicClient.readContract({
  address: SPENDER,
  abi,
  functionName: "operator",
  args: [EXECUTOR],
});
console.log(
  JSON.stringify({
    phase: "confirmed",
    hash,
    status: receipt.status,
    blockNumber: receipt.blockNumber.toString(),
    operator: after,
  }),
);

if (receipt.status !== "success" || after !== true) {
  process.exitCode = 2;
}
