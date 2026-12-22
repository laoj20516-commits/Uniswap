/**
 * Release manifest freeze + check: ABI hash, creation-bytecode hash, and
 * deployed-bytecode hash for the core Transparent SyncNode contracts.
 *
 *   npx hardhat run ...  (not used; run via ts-node so args pass through)
 *   ts-node scripts/release-manifest.ts            # check against manifest
 *   ts-node scripts/release-manifest.ts --write    # (re)generate manifest
 *
 * Used to lock the audited artifact set before deployment. A mismatch means the
 * compiled output drifted from the frozen baseline (source, solc, or settings).
 */
import * as fs from 'fs';
import * as path from 'path';
import { artifacts } from 'hardhat';
import { keccak256, toUtf8Bytes } from 'ethers';

const TARGETS: { fqn: string; name: string }[] = [
  { fqn: 'contracts/logic/EmptyLogic.sol:EmptyLogic', name: 'EmptyLogic' },
  { fqn: 'contracts/proxy/DataNode.sol:DataNode', name: 'DataNode' },
  { fqn: 'contracts/logic/SyncEngineV2.sol:SyncEngineV2', name: 'SyncEngineV2' },
  { fqn: 'contracts/logic/SyncEngineV3.sol:SyncEngineV3', name: 'SyncEngineV3' },
  { fqn: 'contracts/factory/SyncNodeFactory.sol:SyncNodeFactory', name: 'SyncNodeFactory' },
];

const MANIFEST_PATH = path.join(__dirname, '..', 'security', 'release-manifest.json');

type Entry = {
  name: string;
  fqn: string;
  abiEntryCount: number;
  abiHash: string;
  bytecodeHash: string;
  deployedBytecodeHash: string;
};

async function entryOf(fqn: string, name: string): Promise<Entry> {
  const art = await artifacts.readArtifact(fqn);
  // Stable ABI serialization: the artifact ABI order is deterministic from solc output.
  const abiHash = keccak256(toUtf8Bytes(JSON.stringify(art.abi)));
  if (!art.bytecode || art.bytecode === '0x') {
    throw new Error(`${name} has empty creation bytecode`);
  }
  return {
    name,
    fqn,
    abiEntryCount: art.abi.length,
    abiHash,
    bytecodeHash: keccak256(art.bytecode),
    deployedBytecodeHash: keccak256(art.deployedBytecode),
  };
}

async function main(): Promise<void> {
  const write = process.argv.includes('--write');

  const entries: Entry[] = [];
  for (const t of TARGETS) {
    entries.push(await entryOf(t.fqn, t.name));
  }
  const manifest = { contracts: entries };
  const serialized = JSON.stringify(manifest, null, 2) + '\n';

  if (write) {
    fs.mkdirSync(path.dirname(MANIFEST_PATH), { recursive: true });
    fs.writeFileSync(MANIFEST_PATH, serialized);
    console.log(`Release manifest written: ${path.relative(process.cwd(), MANIFEST_PATH)}`);
    for (const e of entries) {
      console.log(`  ${e.name}: deployedBytecodeHash=${e.deployedBytecodeHash}`);
    }
    return;
  }

  if (!fs.existsSync(MANIFEST_PATH)) {
    throw new Error(`Manifest missing: ${MANIFEST_PATH}. Run with --write to create it.`);
  }
  if (fs.readFileSync(MANIFEST_PATH, 'utf8') !== serialized) {
    console.error('Release manifest changed vs baseline. If intentional, re-freeze with --write.');
    process.exitCode = 1;
    return;
  }
  console.log('Release manifest matches baseline (ABI + bytecode hashes).');
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
