/**
 * Hard gate: EmptyLogic / DataNode / SyncEngineV2 storage-layout compatibility.
 *
 * Reads solc storageLayout from Hardhat build-info (not the truncated contract artifact).
 *
 * OZ 4.9 layout prefix (shared):
 *   slot 0: Initializable packed
 *   slot 1..50: Initializable.__gap[50]
 *   slot 51: Ownable._owner
 *   slot 52..100: Ownable.__gap[49]
 *   slot 101+: implementation-owned gap / SyncEngine fields
 *
 * SyncEngineV2 consumes EmptyLogic's trailing __gap[50] as:
 *   ops + _reentrancyStatus + _pauseStatus + allowedRouters + __gap[46]
 */
import fs from 'fs';
import path from 'path';

interface StorageItem {
  label: string;
  slot: string;
  offset: number;
  type: string;
  contract: string;
}

function packageRoot(): string {
  if (path.basename(__dirname) === 'scripts' && path.basename(path.dirname(__dirname)) === 'dist') {
    return path.join(__dirname, '../..');
  }
  return path.join(__dirname, '..');
}

function loadStorageFromBuildInfo(sourceName: string, contractName: string): StorageItem[] {
  const buildInfoDir = path.join(packageRoot(), 'artifacts/build-info');
  if (!fs.existsSync(buildInfoDir)) {
    throw new Error('artifacts/build-info missing — run hardhat compile first');
  }

  for (const file of fs.readdirSync(buildInfoDir)) {
    if (!file.endsWith('.json')) continue;
    const json = JSON.parse(fs.readFileSync(path.join(buildInfoDir, file), 'utf8')) as {
      output?: {
        contracts?: Record<string, Record<string, { storageLayout?: { storage: StorageItem[] } }>>;
      };
    };
    const entry = json.output?.contracts?.[sourceName]?.[contractName];
    if (entry?.storageLayout?.storage?.length) {
      return entry.storageLayout.storage;
    }
  }

  throw new Error(
    `storageLayout not found for ${sourceName}:${contractName}. ` +
      'Ensure solidity outputSelection includes storageLayout and recompile.',
  );
}

/** Trailing __gap declared on the most-derived contract (last __gap entry). */
function trailingGapSlot(items: StorageItem[]): bigint {
  const gaps = items.filter((item) => item.label === '__gap');
  if (gaps.length === 0) {
    throw new Error('no __gap found');
  }
  return BigInt(gaps[gaps.length - 1].slot);
}

function slotOf(items: StorageItem[], label: string): bigint {
  const found = items.find((item) => item.label === label);
  if (!found) {
    throw new Error(`storage var "${label}" not found`);
  }
  return BigInt(found.slot);
}

function assertNoOzGuardBases(items: StorageItem[]): void {
  const bannedLabels = new Set(['_status', '_paused']);
  // Our engine uses _reentrancyStatus / _pauseStatus — OZ would emit _status / _paused
  for (const item of items) {
    if (bannedLabels.has(item.label)) {
      throw new Error(
        `Unexpected OZ Pausable/Reentrancy storage label "${item.label}" — SyncEngineV2 must use gap-local status vars`,
      );
    }
  }
}

function main(): void {
  const empty = loadStorageFromBuildInfo('contracts/logic/EmptyLogic.sol', 'EmptyLogic');
  const dataNode = loadStorageFromBuildInfo('contracts/proxy/DataNode.sol', 'DataNode');
  const engine = loadStorageFromBuildInfo('contracts/logic/SyncEngineV2.sol', 'SyncEngineV2');

  assertNoOzGuardBases(engine);

  const emptyGap = trailingGapSlot(empty);
  const dataGap = trailingGapSlot(dataNode);
  if (emptyGap !== dataGap) {
    throw new Error(`EmptyLogic trailing __gap (${emptyGap}) != DataNode trailing __gap (${dataGap})`);
  }

  const emptyOwner = slotOf(empty, '_owner');
  const dataOwner = slotOf(dataNode, '_owner');
  const engineOwner = slotOf(engine, '_owner');
  if (emptyOwner !== dataOwner || emptyOwner !== engineOwner) {
    throw new Error(
      `Ownable _owner slot mismatch: Empty=${emptyOwner} DataNode=${dataOwner} Engine=${engineOwner}`,
    );
  }

  const opsSlot = slotOf(engine, 'ops');
  const reentrancySlot = slotOf(engine, '_reentrancyStatus');
  const pauseSlot = slotOf(engine, '_pauseStatus');
  const routersSlot = slotOf(engine, 'allowedRouters');
  const engineGap = trailingGapSlot(engine);

  if (opsSlot !== emptyGap) {
    throw new Error(
      `FAIL: SyncEngineV2.ops must occupy EmptyLogic trailing __gap start. emptyGap=${emptyGap} ops=${opsSlot}`,
    );
  }
  if (reentrancySlot !== opsSlot + 1n) {
    throw new Error(`FAIL: _reentrancyStatus must be ops+1 (got ${reentrancySlot})`);
  }
  if (pauseSlot !== opsSlot + 2n) {
    throw new Error(`FAIL: _pauseStatus must be ops+2 (got ${pauseSlot})`);
  }
  if (routersSlot !== opsSlot + 3n) {
    throw new Error(`FAIL: allowedRouters must be ops+3 (got ${routersSlot})`);
  }
  if (engineGap !== opsSlot + 4n) {
    throw new Error(`FAIL: SyncEngineV2 trailing __gap must start at ops+4 (got ${engineGap})`);
  }

  const outDir = path.join(packageRoot(), 'storage-layouts');
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
  }
  for (const [name, items] of [
    ['EmptyLogic', empty],
    ['DataNode', dataNode],
    ['SyncEngineV2', engine],
  ] as const) {
    fs.writeFileSync(path.join(outDir, `${name}.json`), JSON.stringify(items, null, 2));
  }

  process.stdout.write(
    [
      'storage-layout PASS',
      `  EmptyLogic/DataNode trailing __gap @ slot ${emptyGap}`,
      `  SyncEngineV2 ops/_reentrancy/_pause/allowedRouters @ ${opsSlot}+0/+1/+2/+3`,
      `  SyncEngineV2 trailing __gap[46] @ slot ${engineGap}`,
      `  Ownable _owner @ slot ${emptyOwner}`,
      '',
    ].join('\n'),
  );
}

main();
