import { JsonRpcProvider } from 'ethers';
import { validateGovernanceTopology } from '../../utils/governance-validation';
import { fail, parseGovernanceArguments, writeOrPrint } from './common';

async function main(): Promise<void> {
  const { config, outputPath } = parseGovernanceArguments();
  const rpcUrl = process.env.GOVERNANCE_RPC_URL;
  if (!rpcUrl) {
    throw new Error('GOVERNANCE_RPC_URL is required for read-only validation');
  }
  const provider = new JsonRpcProvider(rpcUrl, config.chainId);
  const report = await validateGovernanceTopology(provider, config);
  writeOrPrint(report, outputPath);
  if (!report.topologyReady) {
    process.exitCode = 2;
  }
}

main().catch(fail);
