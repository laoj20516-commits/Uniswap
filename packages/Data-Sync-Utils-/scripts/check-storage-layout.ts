import * as fs from 'fs';
import * as path from 'path';

const TARGETS = [
  ['contracts/logic/SyncEngineV2.sol', 'SyncEngineV2'],
  ['contracts/logic/SyncEngineV3.sol', 'SyncEngineV3'],
  ['contracts/logic/EmptyLogic.sol', 'EmptyLogic'],
  ['contracts/factory/SyncNodeFactory.sol', 'SyncNodeFactory'],
  ['contracts/proxy/DataNode.sol', 'DataNode'],
] as const;

/** Labels that must share identical slot/offset/type across upgradeable node impls. */
const UPGRADE_PREFIX_LABELS = [
  'ops',
  'maxBatchSize',
  'factory',
  '__gap',
] as const;

interface BuildInfo {
  solcVersion: string;
  output: {
    contracts: Record<
      string,
      Record<string, { storageLayout?: unknown }>
    >;
  };
}

interface StorageBaseline {
  compiler: string;
  contracts: Record<string, unknown>;
}

interface StorageEntry {
  label: string;
  offset: unknown;
  slot: unknown;
  type: string;
}

interface NormalizedLayout {
  storage: StorageEntry[];
  types: Record<string, unknown>;
}

function normalizeLayout(value: unknown): NormalizedLayout {
  if (!isRecord(value) || !Array.isArray(value.storage) ||
      !isRecord(value.types)) {
    throw new Error('Malformed compiler storageLayout output');
  }
  const storage = value.storage.map((entry) => {
    if (!isRecord(entry)) {
      throw new Error('Malformed storageLayout entry');
    }
    return {
      label: String(entry.label),
      offset: entry.offset,
      slot: entry.slot,
      type: String(entry.type),
    };
  });
  return { storage, types: value.types as Record<string, unknown> };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseBuildInfo(value: unknown, filePath: string): BuildInfo {
  if (
    !isRecord(value) ||
    typeof value.solcVersion !== 'string' ||
    !isRecord(value.output) ||
    !isRecord(value.output.contracts)
  ) {
    throw new Error(`Malformed Hardhat build info: ${filePath}`);
  }
  return value as unknown as BuildInfo;
}

function collectBaseline(): StorageBaseline {
  const directory = path.resolve('artifacts', 'build-info');
  const files = fs
    .readdirSync(directory)
    .filter((file) => file.endsWith('.json'))
    .map((file) => path.join(directory, file))
    .sort(
      (left, right) =>
        fs.statSync(right).mtimeMs - fs.statSync(left).mtimeMs
    );
  if (files.length === 0) {
    throw new Error('No Hardhat build-info files; run yarn build first');
  }

  const contracts: Record<string, unknown> = {};
  let compiler = '';
  for (const filePath of files) {
    const decoded = JSON.parse(fs.readFileSync(filePath, 'utf8')) as unknown;
    const buildInfo = parseBuildInfo(decoded, filePath);
    compiler ||= buildInfo.solcVersion;
    for (const [sourceName, contractName] of TARGETS) {
      const key = `${sourceName}:${contractName}`;
      if (contracts[key] !== undefined) {
        continue;
      }
      const layout =
        buildInfo.output.contracts[sourceName]?.[contractName]?.storageLayout;
      if (layout !== undefined) {
        contracts[key] = normalizeLayout(layout);
      }
    }
  }

  const missing = TARGETS.map(
    ([source, contract]) => `${source}:${contract}`
  ).filter((key) => contracts[key] === undefined);
  if (missing.length > 0) {
    throw new Error(`Missing storage layouts: ${missing.join(', ')}`);
  }
  return { compiler, contracts };
}

function entryByLabel(
  layout: NormalizedLayout,
  label: string
): StorageEntry | undefined {
  return layout.storage.find((entry) => entry.label === label);
}

/**
 * DataNode / EmptyLogic / SyncEngineV2 must share business prefix + __gap length.
 * SyncEngine may declare additional variables after the shared prefix.
 */
function assertUpgradeablePrefixCompatible(
  contracts: Record<string, unknown>
): void {
  const keys = [
    'contracts/proxy/DataNode.sol:DataNode',
    'contracts/logic/EmptyLogic.sol:EmptyLogic',
    'contracts/logic/SyncEngineV2.sol:SyncEngineV2',
    'contracts/logic/SyncEngineV3.sol:SyncEngineV3',
  ] as const;
  const layouts = keys.map((key) => {
    const layout = contracts[key];
    if (!layout || !isRecord(layout) || !Array.isArray(layout.storage)) {
      throw new Error(`Missing layout for upgrade prefix check: ${key}`);
    }
    return layout as unknown as NormalizedLayout;
  });
  const [dataNode, emptyLogic, syncEngine, syncEngineV3] = layouts;

  for (const label of UPGRADE_PREFIX_LABELS) {
    const base = entryByLabel(dataNode, label);
    if (!base) {
      throw new Error(`DataNode missing storage label "${label}"`);
    }
    for (const [name, layout] of [
      ['EmptyLogic', emptyLogic],
      ['SyncEngineV2', syncEngine],
      ['SyncEngineV3', syncEngineV3],
    ] as const) {
      const other = entryByLabel(layout, label);
      if (!other) {
        throw new Error(`${name} missing storage label "${label}"`);
      }
      if (
        other.slot !== base.slot ||
        other.offset !== base.offset ||
        other.type !== base.type
      ) {
        throw new Error(
          `Upgrade prefix mismatch for "${label}": DataNode vs ${name} ` +
            '(slot/offset/type)'
        );
      }
    }
  }

  const gapType = entryByLabel(dataNode, '__gap')?.type ?? '';
  if (!gapType.includes('46')) {
    throw new Error(
      `Expected __gap length 46 for DataNode/EmptyLogic/SyncEngineV2, got type ${gapType}`
    );
  }

  console.log(
    'Upgradeable prefix OK: DataNode ≡ EmptyLogic ≡ SyncEngineV2 ' +
      '(ops/maxBatchSize/factory/__gap[46]).'
  );
}

const baselinePath = path.resolve(
  'security',
  'storage-layout-baseline.json'
);
const current = collectBaseline();
assertUpgradeablePrefixCompatible(current.contracts);
const serialized = `${JSON.stringify(current, null, 2)}\n`;

if (process.argv.includes('--write')) {
  fs.mkdirSync(path.dirname(baselinePath), { recursive: true });
  fs.writeFileSync(baselinePath, serialized, 'utf8');
  console.log(`Storage layout baseline written to ${baselinePath}`);
} else {
  if (!fs.existsSync(baselinePath)) {
    throw new Error(
      'Storage baseline is missing; review and run storage:baseline'
    );
  }
  const expected = fs.readFileSync(baselinePath, 'utf8');
  // Normalize EOLs: Windows checkouts may store CRLF while JSON.stringify uses LF.
  const normalizeEol = (text: string): string => text.replace(/\r\n/g, '\n');
  if (normalizeEol(expected) !== normalizeEol(serialized)) {
    const decodedExpected = JSON.parse(expected) as unknown;
    const expectedContracts =
      isRecord(decodedExpected) && isRecord(decodedExpected.contracts)
        ? decodedExpected.contracts
        : {};
    const changedContracts = Object.keys(current.contracts).filter(
      (name) =>
        JSON.stringify(expectedContracts[name]) !==
        JSON.stringify(current.contracts[name])
    );
    const removedContracts = Object.keys(expectedContracts).filter(
      (name) => !(name in current.contracts)
    );
    const names = [...changedContracts, ...removedContracts];
    throw new Error(
      `Storage layout changed for: ${names.length > 0 ? names.join(', ') : '(metadata/formatting only)'}. ` +
        'Review compatibility before updating baseline.'
    );
  }
  console.log('Storage layouts match the reviewed baseline.');
}
