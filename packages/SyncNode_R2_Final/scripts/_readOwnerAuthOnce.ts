import "dotenv/config";
import { createPublicClient, formatUnits, getAddress, http, parseAbi } from "viem";
import { sepolia } from "viem/chains";

const rpc = process.env.SEPOLIA_RPC_URL ?? process.env.RPC_URL;
if (!rpc) throw new Error("RPC missing");

const owner = getAddress("0xE267a52Bf6A9349A28f62582ff270bBF19B88b5A");
const token = getAddress("0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238");
const spender = getAddress("0xC6Dcb35A2C97d5c9c8eCbB97eA9Fed5f6bD639D3");

const client = createPublicClient({ chain: sepolia, transport: http(rpc) });
const erc20 = parseAbi([
  "function allowance(address,address) view returns (uint256)",
  "function nonces(address) view returns (uint256)",
]);
const spenderAbi = parseAbi([
  "function remainingLifetime(address,address) view returns (uint256)",
  "function erc2612AuthorizationExpiry(address,address) view returns (uint256)",
  "function tokenDisabled(address,address) view returns (bool)",
]);

async function main() {
  const [allowance, nonce, life, expiry, disabled, block] = await Promise.all([
    client.readContract({ address: token, abi: erc20, functionName: "allowance", args: [owner, spender] }),
    client.readContract({ address: token, abi: erc20, functionName: "nonces", args: [owner] }),
    client.readContract({
      address: spender,
      abi: spenderAbi,
      functionName: "remainingLifetime",
      args: [owner, token],
    }),
    client.readContract({
      address: spender,
      abi: spenderAbi,
      functionName: "erc2612AuthorizationExpiry",
      args: [owner, token],
    }),
    client.readContract({
      address: spender,
      abi: spenderAbi,
      functionName: "tokenDisabled",
      args: [owner, token],
    }),
    client.getBlock(),
  ]);
  console.log(
    JSON.stringify(
      {
        allowance: allowance.toString(),
        allowanceUsdc: formatUnits(allowance, 6),
        nonce: nonce.toString(),
        remainingLifetime: life.toString(),
        expiry: expiry.toString(),
        now: block.timestamp.toString(),
        tokenDisabled: disabled,
        active: expiry > block.timestamp && allowance >= 1_000_000n,
      },
      null,
      2,
    ),
  );
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
