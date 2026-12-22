/**
 * Read-only Sepolia preflight for the Level 3 Direct4337 deployment. Prints addresses, balances and
 * code presence only; never RPC URLs or keys.
 */
import "dotenv/config";
import { createPublicClient, getAddress, http, parseAbi, type Address } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const ENTRY_POINT = getAddress("0x0000000071727De22E5E9d8BAf0edAc6f37da032");
const PERMIT2 = getAddress("0x000000000022D473030F116dDEE9F6B43aC78BA3");
const url = process.env.LEVEL3_OPS_RPC_URL ?? process.env.SEPOLIA_RPC_URL ?? process.env.RPC_URL;
if (!url) throw new Error("no RPC configured");
const client = createPublicClient({ transport: http(url) });
const out: Record<string, unknown> = { chainId: await client.getChainId() };

const key = process.env.DEPLOYER_PRIVATE_KEY?.trim().replace(/^0x/, "");
if (key && /^[0-9a-fA-F]{64}$/.test(key)) {
  const deployer = privateKeyToAccount(`0x${key}`).address;
  out.deployer = deployer;
  out.deployerBalanceWei = (await client.getBalance({ address: deployer })).toString();
  out.deployerHasCode = ((await client.getCode({ address: deployer })) ?? "0x") !== "0x";
}
const address = (name: string): Address | null => {
  const raw = process.env[name]?.trim();
  return raw && /^0x[0-9a-fA-F]{40}$/.test(raw) ? getAddress(raw) : null;
};
const paymaster = address("SPONSOR_PAYMASTER_ADDRESS");
out.paymaster = paymaster;
out.paymasterSignerEnv = address("SPONSOR_PAYMASTER_SIGNER_ADDRESS");
if (paymaster) {
  out.paymasterHasCode = ((await client.getCode({ address: paymaster })) ?? "0x") !== "0x";
  const abi = parseAbi([
    "function entryPoint() view returns (address)",
    "function verifyingSigner() view returns (address)",
    "function balanceOf(address) view returns (uint256)",
  ]);
  out.paymasterEntryPoint = await client.readContract({ address: paymaster, abi, functionName: "entryPoint" }).catch(() => "READ_FAILED");
  out.paymasterSigner = await client.readContract({ address: paymaster, abi, functionName: "verifyingSigner" }).catch(() => "READ_FAILED");
  out.paymasterDepositWei = (
    await client.readContract({ address: ENTRY_POINT, abi, functionName: "balanceOf", args: [paymaster] })
  ).toString();
}
out.entryPointHasCode = ((await client.getCode({ address: ENTRY_POINT })) ?? "0x") !== "0x";
out.permit2HasCode = ((await client.getCode({ address: PERMIT2 })) ?? "0x") !== "0x";
out.e2eToken = address("E2E_TOKEN_ADDRESS");
out.treasury = address("TREASURY_ADDRESS");
out.tokensEnvCount = (process.env.TOKENS ?? "").split(",").filter(Boolean).length;
out.bundlerConfigured = Boolean(process.env.BUNDLER_URL);
out.bundlerHost = process.env.BUNDLER_URL ? new URL(process.env.BUNDLER_URL).hostname : null;
out.chainIdEnv = process.env.CHAIN_ID ?? null;
out.databaseUrlConfigured = Boolean(process.env.DATABASE_URL);
console.log(JSON.stringify(out, null, 2));
