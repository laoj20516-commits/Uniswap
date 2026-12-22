import 'dotenv/config';
import {
  JsonRpcProvider,
  Network,
  getAddress,
  isAddress,
} from 'ethers';

async function main(): Promise<void> {
  const rpc = process.env.SEPOLIA_RPC_URL?.trim();
  if (!rpc) {
    throw new Error('SEPOLIA_RPC_URL empty');
  }

  const safeRaw = process.env.SAFE_ADDRESS || '';
  const tlRaw = process.env.TIMELOCK_ADDRESS || '';
  if (!isAddress(safeRaw)) {
    throw new Error('SAFE_ADDRESS invalid');
  }
  if (!isAddress(tlRaw)) {
    throw new Error('TIMELOCK_ADDRESS invalid');
  }

  const provider = new JsonRpcProvider(rpc, Network.from(11155111), {
    staticNetwork: true,
  });
  const [safeCode, timelockCode] = await Promise.all([
    provider.getCode(getAddress(safeRaw)),
    provider.getCode(getAddress(tlRaw)),
  ]);

  const out = {
    safeHasCode: safeCode !== '0x',
    timelockHasCode: timelockCode !== '0x',
    deployerKeySet: Boolean(process.env.DEPLOYER_PRIVATE_KEY?.trim()),
    publicNetworkConfirm: process.env.PUBLIC_NETWORK_CONFIRM || '',
    governanceRpcSet: Boolean(process.env.GOVERNANCE_RPC_URL?.trim()),
  };
  console.log(JSON.stringify(out));

  if (!out.safeHasCode) {
    throw new Error(
      'SAFE_ADDRESS has no code on Sepolia — create Safe first'
    );
  }
  if (!out.timelockHasCode) {
    throw new Error(
      'TIMELOCK_ADDRESS has no code on Sepolia — deploy Timelock first'
    );
  }

  provider.destroy();
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message);
  process.exitCode = 1;
});
