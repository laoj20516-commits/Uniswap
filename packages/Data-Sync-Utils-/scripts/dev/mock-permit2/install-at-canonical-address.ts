/* eslint-disable no-console */
import { ethers, network } from 'hardhat';
import fs from 'fs';
import path from 'path';

const CANONICAL_PERMIT2_ADDRESS =
  '0x000000000022D473030F116dDEE9F6B43aC78BA3';
const DEV_FORWARDER_ARTIFACT =
  'contracts/utils/Permit2Forwarder.sol:DevPermit2Forwarder';

async function requireLocalHardhatNetwork(): Promise<void> {
  const chainId = Number((await ethers.provider.getNetwork()).chainId);
  if (
    chainId !== 31337 ||
    (network.name !== 'hardhat' && network.name !== 'localhost')
  ) {
    throw new Error(
      'Refusing to install test code at the canonical Permit2 address on ' +
      `${network.name} (chain ${chainId}); this script is restricted to ` +
      'hardhat/localhost chain 31337.'
    );
  }
}

async function main(): Promise<void> {
  await requireLocalHardhatNetwork();

  const existingCode = await ethers.provider.getCode(CANONICAL_PERMIT2_ADDRESS);
  if (existingCode !== '0x') {
    console.log(
      `Canonical Permit2 test address already has code: ${CANONICAL_PERMIT2_ADDRESS}`
    );
    return;
  }

  const targetFactory = await ethers.getContractFactory('Permit2Mock');
  const target = await targetFactory.deploy();
  await target.waitForDeployment();

  const forwarderFactory = await ethers.getContractFactory(
    DEV_FORWARDER_ARTIFACT
  );
  const forwarder = await forwarderFactory.deploy(await target.getAddress());
  await forwarder.waitForDeployment();

  const runtimeCode = await ethers.provider.getCode(await forwarder.getAddress());
  if (runtimeCode === '0x') {
    throw new Error('The temporary DevPermit2Forwarder deployment has no runtime code.');
  }

  await network.provider.send('hardhat_setCode', [
    CANONICAL_PERMIT2_ADDRESS,
    runtimeCode,
  ]);

  const installedCode = await ethers.provider.getCode(CANONICAL_PERMIT2_ADDRESS);
  if (installedCode === '0x') {
    throw new Error('Failed to install the dev forwarder at the canonical test address.');
  }

  const deployment = {
    permit2Address: CANONICAL_PERMIT2_ADDRESS,
    targetImplementation: await target.getAddress(),
    sourceForwarder: await forwarder.getAddress(),
    network: network.name,
    chainId: 31337,
    devOnly: true,
    installedWithHardhatSetCode: true,
    timestamp: new Date().toISOString(),
  };

  const deploymentsDir = path.join(process.cwd(), 'deployments');
  fs.mkdirSync(deploymentsDir, { recursive: true });
  fs.writeFileSync(
    path.join(
      deploymentsDir,
      `${network.name}-permit2-at-canonical-address.json`
    ),
    JSON.stringify(deployment, null, 2)
  );

  console.log(
    `Local Permit2 test forwarder installed at ${CANONICAL_PERMIT2_ADDRESS}`
  );
  console.log(`Target implementation: ${deployment.targetImplementation}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
