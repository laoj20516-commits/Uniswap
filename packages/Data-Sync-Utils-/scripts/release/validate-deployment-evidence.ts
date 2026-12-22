import minimist from 'minimist';
import { JsonRpcProvider, keccak256 } from 'ethers';
import {
  loadDeploymentEvidenceManifest,
  type SupportedChainId,
} from '../../utils/deployments';

async function main(): Promise<void> {
  const args = minimist(process.argv.slice(2), {
    string: ['root', 'rpc'],
  });
  const chainId = Number(args.chainId ?? process.env.CHAIN_ID);
  if (![1, 11155111, 31337].includes(chainId)) {
    throw new Error('--chainId must be 1, 11155111, or 31337');
  }
  const rpcUrl = args.rpc ?? process.env.GOVERNANCE_RPC_URL;
  if (typeof rpcUrl !== 'string' || rpcUrl.length === 0) {
    throw new Error('--rpc or GOVERNANCE_RPC_URL is required');
  }
  const evidence = loadDeploymentEvidenceManifest(
    chainId as SupportedChainId,
    typeof args.root === 'string' ? args.root : process.cwd()
  );
  const provider = new JsonRpcProvider(rpcUrl, chainId);
  if ((await provider.getNetwork()).chainId !== BigInt(chainId)) {
    throw new Error('RPC chain does not match evidence manifest');
  }
  const observedBlock = await provider.getBlock(evidence.evidence.observedBlockNumber);
  if (!observedBlock || observedBlock.hash !== evidence.evidence.observedBlockHash) {
    throw new Error('Observed evidence block hash does not match the chain');
  }
  for (const [name, contract] of Object.entries(evidence.evidence.contracts)) {
    const receipt = await provider.getTransactionReceipt(contract.transactionHash);
    if (!receipt || receipt.status !== 1 ||
        receipt.blockNumber !== contract.blockNumber ||
        receipt.blockHash !== contract.blockHash ||
        receipt.contractAddress?.toLowerCase() !== contract.address.toLowerCase()) {
      throw new Error(`${name} deployment receipt evidence does not match the chain`);
    }
    const code = await provider.getCode(contract.address, evidence.evidence.observedBlockNumber);
    if (code === '0x' || keccak256(code) !== contract.codeHash) {
      throw new Error(`${name} runtime code hash evidence does not match the chain`);
    }
  }
  console.log(JSON.stringify({
    valid: true,
    chainId,
    schemaVersion: evidence.schemaVersion,
    observedBlockNumber: evidence.evidence.observedBlockNumber,
    contracts: Object.keys(evidence.evidence.contracts),
    roleObservations: evidence.evidence.roles.length,
  }, null, 2));
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
