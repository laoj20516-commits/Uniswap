/**
 * One-off Etherscan verification of Bounded7702DelegateFactory delegates — the same code path the
 * worker runs periodically. Without an address it verifies every delegate the factory has deployed
 * since DELEGATE_FACTORY_FROM_BLOCK; with one it verifies only that delegate (and refuses
 * addresses the factory did not deploy).
 *
 *   npm run verify:delegate
 *   npm run verify:delegate -- 0x<delegate>
 */
import "dotenv/config";
import { createPublicClient, getAddress, http, isAddress } from "viem";
import { sepolia } from "viem/chains";
import {
  findDelegateDeployments,
  loadVerificationArtifact,
  verifyDelegateDeployment,
  type VerificationControl,
} from "../src/verification/delegateVerification.js";
import { createEtherscanVerifier } from "../src/verification/etherscan.js";

const target = process.argv[2];
if (target !== undefined && !isAddress(target)) throw new Error("Usage: npm run verify:delegate [-- 0x<delegate>]");
const factoryEnv = process.env.DELEGATE_FACTORY_ADDRESS ?? "";
const fromBlockEnv = process.env.DELEGATE_FACTORY_FROM_BLOCK ?? "";
const etherscanApiKey = process.env.ETHERSCAN_API_KEY;
const rpcUrl = process.env.SEPOLIA_RPC_URL ?? process.env.RPC_URL;
if (!isAddress(factoryEnv) || !/^\d+$/.test(fromBlockEnv)) {
  throw new Error("Set DELEGATE_FACTORY_ADDRESS and DELEGATE_FACTORY_FROM_BLOCK");
}
if (!etherscanApiKey) throw new Error("Set ETHERSCAN_API_KEY");
if (!rpcUrl) throw new Error("Set SEPOLIA_RPC_URL (or RPC_URL)");
const factory = getAddress(factoryEnv);
const fromBlock = BigInt(fromBlockEnv);

const client = createPublicClient({ chain: sepolia, transport: http(rpcUrl) });
const deployments = await findDelegateDeployments({ client, factory, fromBlock, toBlock: await client.getBlockNumber() });
const selected = target === undefined ? deployments : deployments.filter((d) => d.delegate === getAddress(target));
if (target !== undefined && selected.length === 0) {
  throw new Error(`${getAddress(target)} has no DelegateDeployed event from ${factory} since block ${fromBlock}`);
}

const control: VerificationControl = { sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)), stopping: () => false };
const deps = {
  etherscan: createEtherscanVerifier({ apiKey: etherscanApiKey, chainId: sepolia.id }),
  artifact: loadVerificationArtifact(),
  pollAttempts: 15,
  pollDelayMs: 10_000,
};
let failed = 0;
for (const deployment of selected) {
  const result = await verifyDelegateDeployment(deployment, deps, control);
  if (result.status === "FAILED" || result.status === "RETRY_LATER") failed += 1;
  const { amount, permit2Ttl, bootstrapDeadline, token } = deployment.policy;
  console.log(
    `${result.delegate} token=${token} amount=${amount} ttl=${permit2Ttl}s deadline=${bootstrapDeadline}: ${result.status}` +
      ("reason" in result ? ` — ${result.reason}` : "of" in result ? ` of ${result.of}` : ""),
  );
}
console.log(`${selected.length} delegate(s) checked, ${failed} not verified`);
process.exit(failed === 0 ? 0 : 1);
