/**
 * Fixed, read-only preview of one owner = EOA PolicySpender deployment, for human review before
 * anything is sent. Reads the latest block, computes the Policy expiration once from its timestamp,
 * re-verifies the generation pins and token admission, predicts the spender, estimates the deploy gas
 * and pins the fee ceiling. Writes the fixed deployment file that `level3Eoa7702Provision.ts` must be
 * given; it recomputes every value and refuses on any difference, after `deployBy`, or above the fees.
 * Never signs or sends.
 *
 *   npx tsx scripts/level3Eoa7702DeployPreview.ts [--owner 0x…] [--deployer 0x…]
 *     [--max-fee-gwei 2] [--priority-fee-gwei 1] [--out config/level3.eoa7702.sepolia.spender-<owner>-v<version>.json]
 *
 * RPC: LEVEL3_OPS_RPC_URL / SEPOLIA_RPC_URL / RPC_URL (never printed).
 */
import "dotenv/config";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { createPublicClient, formatEther, formatGwei, getAddress, http, parseGwei } from "viem";
import { entryPoint07Abi } from "viem/account-abstraction";
import { sepolia } from "viem/chains";
import { classifyEoa7702Code } from "../src/level3/eoa7702/ambireAccount7702.js";
import { parseEoa7702Config } from "../src/level3/eoa7702/eoa7702Config.js";
import {
  EOA7702_DEPLOY_MAX_COST_WEI,
  EOA7702_DEPLOY_MAX_FEE_PER_GAS,
  EOA7702_DEPLOY_MAX_GAS,
  buildEoa7702FixedDeployment,
  checkEoa7702DeployFees,
  deriveEoa7702Policy,
  eoa7702ConfigHash,
  serializeEoa7702FixedDeployment,
} from "../src/level3/eoa7702/eoa7702DeployPlan.js";
import { verifyEoa7702Generation } from "../src/level3/eoa7702/eoa7702Provision.js";
import { createEoa7702RegistryReads, eoa7702SpenderSalt } from "../src/level3/eoa7702/eoa7702Registry.js";
import { direct4337PolicyExpiration } from "../src/level3/direct4337Provision.js";
import { level3PolicyFactoryAbi, level3PolicyTuple } from "../src/level3/direct4337Registry.js";

const { values } = parseArgs({
  options: {
    owner: { type: "string", default: "0xFe0694ccA62b46B17fdaBBF46Fd86BE2E4eFa640" },
    deployer: { type: "string", default: "0xD480a5516FFfB9D4B8edbbd66765D57fDE9ddce7" },
    config: { type: "string", default: "config/level3.eoa7702.sepolia.json" },
    "max-fee-gwei": { type: "string", default: "2" },
    "priority-fee-gwei": { type: "string", default: "1" },
    out: { type: "string" },
  },
});
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const configText = readFileSync(path.resolve(root, values.config ?? ""), "utf8");
const parsed = parseEoa7702Config(JSON.parse(configText));
if (!parsed.ok) throw new Error(`Invalid config: ${parsed.problems.join(", ")}`);
const config = parsed.config;
const owner = getAddress(values.owner ?? "");
const deployer = getAddress(values.deployer ?? "");
const maxFeePerGas = parseGwei(values["max-fee-gwei"] ?? "2");
const maxPriorityFeePerGas = parseGwei(values["priority-fee-gwei"] ?? "1");
if (maxFeePerGas > EOA7702_DEPLOY_MAX_FEE_PER_GAS) throw new Error("DEPLOY_MAX_FEE_ABOVE_CAP");
if (maxPriorityFeePerGas > maxFeePerGas) throw new Error("DEPLOY_PRIORITY_FEE_ABOVE_MAX_FEE");

const url = process.env.LEVEL3_OPS_RPC_URL ?? process.env.SEPOLIA_RPC_URL ?? process.env.RPC_URL;
if (!url) throw new Error("no RPC configured");
const client = createPublicClient({ chain: sepolia, transport: http(url) });
const reads = createEoa7702RegistryReads(client);
const generationErrors = await verifyEoa7702Generation(config, { ...reads, chainId: () => client.getChainId() });
if (generationErrors.length > 0) throw new Error(`GENERATION_UNVERIFIED:${generationErrors.join(",")}`);

const block = await client.getBlock({ blockTag: "latest" });
const expiration = direct4337PolicyExpiration(block.timestamp, config.policyTemplate.policyTtlSeconds);
const policy = deriveEoa7702Policy(config, owner, expiration);
const salt = eoa7702SpenderSalt(config.chainId, owner, policy.version);
const spender = await reads.predictPolicySpender(config.policyFactory.address, policy, salt);
const spenderCode = await client.getCode({ address: spender });
const gasEstimate = await client.estimateContractGas({
  address: config.policyFactory.address,
  abi: level3PolicyFactoryAbi,
  functionName: "deploy",
  args: [level3PolicyTuple(policy), salt],
  account: deployer,
  blockNumber: block.number,
});
const fixed = buildEoa7702FixedDeployment({
  config,
  configHash: eoa7702ConfigHash(configText),
  owner,
  deployer,
  previewBlock: { number: block.number, timestamp: block.timestamp },
  spender,
  gasEstimate,
  maxFeePerGas,
  maxPriorityFeePerGas,
});
if (fixed.policy.expiration !== expiration || fixed.salt !== salt) throw new Error("PREVIEW_INCONSISTENT");

const ownerCode = await client.getCode({ address: owner });
const [paymasterDeposit, deployerBalance, ownerNonce, entryPointNonce] = await Promise.all([
  client.readContract({ address: config.binding.entryPoint, abi: entryPoint07Abi, functionName: "balanceOf", args: [config.binding.paymaster] }),
  client.getBalance({ address: deployer }),
  client.getTransactionCount({ address: owner }),
  client.readContract({ address: config.binding.entryPoint, abi: entryPoint07Abi, functionName: "getNonce", args: [owner, 0n] }),
]);
const baseFee = block.baseFeePerGas ?? 0n;
const feeErrors = checkEoa7702DeployFees({ estimate: gasEstimate, baseFeePerGas: baseFee, balance: deployerBalance, fees: fixed.fees });

const out = path.resolve(root, values.out ?? `config/level3.eoa7702.sepolia.spender-${owner.slice(2, 10).toLowerCase()}-v${policy.version}.json`);
writeFileSync(out, `${serializeEoa7702FixedDeployment(fixed)}\n`);
const iso = (seconds: bigint | number) => new Date(Number(seconds) * 1000).toISOString();

console.log(
  JSON.stringify(
    {
      readOnly: true,
      fixedDeploymentFile: path.relative(root, out),
      previewBlock: { number: block.number.toString(), timestamp: block.timestamp.toString(), timestampIso: iso(block.timestamp) },
      expiration: {
        rule: "ceil((blockTimestamp + policyTtlSeconds) / 86400) * 86400",
        policyTtlSeconds: config.policyTemplate.policyTtlSeconds,
        blockPlusTtlIso: iso(block.timestamp + BigInt(config.policyTemplate.policyTtlSeconds)),
        expiration,
        expirationIso: iso(expiration),
      },
      deployBy: { timestamp: fixed.deployBy.toString(), iso: iso(fixed.deployBy) },
      owner: { address: owner, delegation: classifyEoa7702Code(ownerCode, config.binding.delegateImplementation).kind, eoaNonce: ownerNonce, entryPointNonce: entryPointNonce.toString() },
      policyHash: fixed.policyHash,
      salt: fixed.salt,
      spender: { predicted: spender, alreadyDeployed: spenderCode !== undefined && spenderCode !== "0x" },
      fees: {
        gasEstimate: gasEstimate.toString(),
        gasLimit: fixed.fees.gasLimit.toString(),
        gasLimitOverEstimatePercent: Number((fixed.fees.gasLimit * 10_000n) / gasEstimate) / 100,
        gasCap: EOA7702_DEPLOY_MAX_GAS.toString(),
        maxFeePerGasGwei: formatGwei(fixed.fees.maxFeePerGas),
        maxPriorityFeePerGasGwei: formatGwei(fixed.fees.maxPriorityFeePerGas),
        maxCostEth: formatEther(fixed.fees.maxCostWei),
        approvedCeilingEth: formatEther(EOA7702_DEPLOY_MAX_COST_WEI),
        currentBaseFeeGwei: formatGwei(baseFee),
        refusalsNow: feeErrors,
      },
      deployerBalanceEth: formatEther(deployerBalance),
      paymasterDepositEth: formatEther(paymasterDeposit),
    },
    null,
    2,
  ),
);
