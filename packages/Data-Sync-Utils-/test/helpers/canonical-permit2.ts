import fs from 'fs';
import path from 'path';
import { getAddress, isHexString, keccak256 } from 'ethers';
import { ethers, network } from 'hardhat';

export const CANONICAL_PERMIT2_ADDRESS = getAddress('0x000000000022D473030F116dDEE9F6B43aC78BA3');

const SNAPSHOT_PATH = path.join(__dirname, '..', 'fixtures', 'canonical-permit2.mainnet.json');

export interface CanonicalPermit2Snapshot {
  address: string;
  chainId: number;
  blockNumber: number;
  deployedBytecode: string;
  codeHash: string;
}

/**
 * Runtime code of the canonical Permit2 as read from Ethereum mainnet
 * (test/fixtures/canonical-permit2.mainnet.json). The mainnet fork suite asserts
 * that it still equals the on-chain code.
 */
export function loadCanonicalPermit2Snapshot(): CanonicalPermit2Snapshot {
  const raw: unknown = JSON.parse(fs.readFileSync(SNAPSHOT_PATH, 'utf8'));
  if (typeof raw !== 'object' || raw === null) {
    throw new Error(`${SNAPSHOT_PATH}: expected a JSON object`);
  }
  const { address, chainId, blockNumber, deployedBytecode, codeHash } = raw as Record<string, unknown>;
  if (typeof address !== 'string' || getAddress(address) !== CANONICAL_PERMIT2_ADDRESS) {
    throw new Error(`${SNAPSHOT_PATH}: address is not the canonical Permit2`);
  }
  if (chainId !== 1 || typeof blockNumber !== 'number' || !Number.isSafeInteger(blockNumber)) {
    throw new Error(`${SNAPSHOT_PATH}: expected a mainnet chainId and an integer blockNumber`);
  }
  if (typeof deployedBytecode !== 'string' || !isHexString(deployedBytecode) || deployedBytecode.length <= 2) {
    throw new Error(`${SNAPSHOT_PATH}: deployedBytecode is not non-empty hex`);
  }
  if (typeof codeHash !== 'string' || keccak256(deployedBytecode) !== codeHash) {
    throw new Error(`${SNAPSHOT_PATH}: codeHash does not match deployedBytecode`);
  }
  return { address: CANONICAL_PERMIT2_ADDRESS, chainId, blockNumber, deployedBytecode, codeHash };
}

/**
 * Puts the mainnet Permit2 runtime at its canonical address on the local Hardhat
 * chain. Permit2 recomputes its EIP-712 domain whenever block.chainid differs from
 * the cached mainnet id, so signatures for chain 31337 verify for real. Returns
 * the code that was there before so the caller can restore it.
 */
export async function installCanonicalPermit2(): Promise<string> {
  const { chainId } = await ethers.provider.getNetwork();
  if (network.name !== 'hardhat' || chainId !== 31337n) {
    throw new Error(
      `Refusing to set code at the canonical Permit2 on ${network.name} (chain ${chainId}); local Hardhat only`
    );
  }
  const previous = await ethers.provider.getCode(CANONICAL_PERMIT2_ADDRESS);
  const { deployedBytecode } = loadCanonicalPermit2Snapshot();
  await network.provider.send('hardhat_setCode', [CANONICAL_PERMIT2_ADDRESS, deployedBytecode]);
  return previous;
}

export async function restoreCanonicalPermit2Code(previous: string): Promise<void> {
  await network.provider.send('hardhat_setCode', [CANONICAL_PERMIT2_ADDRESS, previous]);
}
