import { createPublicClient } from "viem";
import { sepolia } from "viem/chains";
import { config } from "../config.js";
import { ExecutionWorker } from "../jobs/worker.js";
import { retiredSettingWarnings } from "../retiredSettings.js";
import { rpcTransport } from "../rpc.js";
import { createRuntime } from "../runtime.js";
import {
  DelegateVerificationLoop,
  findDelegateDeployments,
  loadVerificationArtifact,
  verifyDelegateDeployment,
} from "../verification/delegateVerification.js";
import { createEtherscanVerifier } from "../verification/etherscan.js";
import { resolveWorkerRelayerKey } from "./workerKey.js";

for (const warning of retiredSettingWarnings(process.env)) console.warn(warning);
const { store, relayer, executor, queue } = createRuntime(
  config,
  resolveWorkerRelayerKey(config.relayerPrivateKey, config.workerRelayerPrivateKey),
);

if (!(await relayer.isOperator())) {
  await store.pool.end();
  throw new Error(`Worker relayer ${relayer.operatorAddress} is not an operator on ${relayer.spender}`);
}

const worker = new ExecutionWorker(queue, executor, {
  pollIntervalMs: Number(process.env.WORKER_POLL_MS ?? "5000"),
  batchSize: Number(process.env.WORKER_BATCH_SIZE ?? "10"),
  maxAttempts: Number(process.env.WORKER_MAX_ATTEMPTS ?? "5"),
});

function delegateVerificationLoop(): DelegateVerificationLoop | undefined {
  const { delegateFactoryAddress: factory, delegateFactoryFromBlock: fromBlock, etherscanApiKey } = config;
  if (!factory) return undefined;
  if (!etherscanApiKey || fromBlock === undefined) {
    console.warn("Delegate Etherscan verification off: set ETHERSCAN_API_KEY and DELEGATE_FACTORY_FROM_BLOCK");
    return undefined;
  }
  const client = createPublicClient({ chain: sepolia, transport: rpcTransport(config.rpc) });
  const deps = {
    etherscan: createEtherscanVerifier({ apiKey: etherscanApiKey, chainId: config.chainId }),
    artifact: loadVerificationArtifact(),
    pollAttempts: 12,
    pollDelayMs: 10_000,
  };
  return new DelegateVerificationLoop({
    fromBlock,
    intervalMs: config.delegateVerifyIntervalSeconds * 1000,
    latestBlock: () => client.getBlockNumber(),
    findDeployments: (from, to) => findDelegateDeployments({ client, factory, fromBlock: from, toBlock: to }),
    verify: (deployment, control) => verifyDelegateDeployment(deployment, deps, control),
    log: (message) => console.log(`[verify] ${message}`),
  });
}
const verification = delegateVerificationLoop();

let stopping = false;
async function shutdown(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  console.log(`SyncNode R2 worker: ${signal} received, finishing the current job`);
  await Promise.all([worker.stop(), verification?.stop()]);
  await store.pool.end();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

worker.start();
verification?.start();
console.log(
  `SyncNode R2 worker started as operator ${relayer.operatorAddress}` +
    (verification ? `; verifying delegates every ${config.delegateVerifyIntervalSeconds}s` : ""),
);
