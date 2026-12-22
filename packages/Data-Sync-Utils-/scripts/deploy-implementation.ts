/**
 * Deploys one node implementation (SyncEngineV2 / SyncEngineV3) and nothing else:
 * no Factory call, so it works after the deployer has renounced its Factory roles.
 * Approval and upgrades follow through governance (safe:prepare).
 *
 *   $env:IMPLEMENTATION = "SyncEngineV3"
 *   $env:PUBLIC_NETWORK_CONFIRM = "sepolia"
 *   npm.cmd run impl:deploy:sepolia
 */
import hre, { network } from 'hardhat';
import {
  deployNodeImplementation,
  parseNodeImplementationName,
  transactionLimitsFromEnv,
} from './ops/implementation-deployment';

async function main(): Promise<void> {
  const name = parseNodeImplementationName(process.env.IMPLEMENTATION);
  const limits = transactionLimitsFromEnv(network.name, process.env);
  const { evidence, evidencePath } = await deployNodeImplementation(hre, {
    name,
    limits,
    resultsRoot: process.cwd(),
    onHash: hash => console.log(`${name} 部署交易: ${hash}`),
  });
  console.log([
    `${name} 实现: ${evidence.address}`,
    `version(): ${evidence.versionString}；Factory 登记版本 ${evidence.registryVersion}`,
    `codeHash: ${evidence.codeHash}`,
    `区块 ${evidence.blockNumber}；编译器 ${evidence.compiler.solcLongVersion} ` +
      `${evidence.compiler.evmVersion ?? ''} runs=${evidence.compiler.optimizerRuns ?? ''}`,
    `证据文件: ${evidencePath}`,
    '',
    '下一步:',
    `  源码验证: npx hardhat verify --network ${network.name} --contract ${evidence.fullyQualifiedName} ` +
      `${evidence.address} ${evidence.constructorArguments[0]}`,
    `  治理批准: npm.cmd run safe:prepare -- --kind approve-implementation --implementation ${evidence.address} ` +
      `--version ${evidence.registryVersion}`,
  ].join('\n'));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
