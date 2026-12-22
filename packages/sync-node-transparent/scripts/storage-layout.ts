/**
 * Storage-layout baseline freeze + check for the Transparent SyncNode upgrade line.
 *
 *   ts-node scripts/storage-layout.ts          # check against baseline
 *   ts-node scripts/storage-layout.ts --write  # (re)generate baseline
 *
 * Asserts, for EmptyLogic -> DataNode -> SyncEngineV2 -> SyncEngineV3:
 *   - each implementation directly inherits the previous one (strict single line);
 *   - each step only appends sequential storage (previous layout is a prefix of the next);
 *   - EmptyLogic / DataNode occupy no sequential slots (OZ 5.x Ownable/Pausable/ReentrancyGuard
 *     are ERC-7201 namespaced) and SyncEngineV2.ops sits at slot 0;
 *   - the layout matches the frozen baseline.
 */
import * as fs from 'fs';
import * as path from 'path';
import { artifacts } from 'hardhat';
import { chainViolations, ContractLayout, prefixViolations, StorageEntry } from './lib/storageLayoutRules';

const UPGRADE_LINE: { fqn: string; name: string }[] = [
  { fqn: 'contracts/logic/EmptyLogic.sol:EmptyLogic', name: 'EmptyLogic' },
  { fqn: 'contracts/proxy/DataNode.sol:DataNode', name: 'DataNode' },
  { fqn: 'contracts/logic/SyncEngineV2.sol:SyncEngineV2', name: 'SyncEngineV2' },
  { fqn: 'contracts/logic/SyncEngineV3.sol:SyncEngineV3', name: 'SyncEngineV3' },
];

const BASELINE_PATH = path.join(__dirname, '..', 'security', 'storage-layout-baseline.json');

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function layoutOf(fqn: string): Promise<ContractLayout> {
  const [source, name] = fqn.split(':');
  const buildInfo = await artifacts.getBuildInfo(fqn);
  if (!buildInfo) {
    throw new Error(`No build info for ${fqn}. Run \`hardhat compile\` first.`);
  }
  const output = buildInfo.output.contracts?.[source]?.[name] as
    | { storageLayout?: { storage: StorageEntry[]; types: Record<string, unknown> } }
    | undefined;
  const sl = output?.storageLayout;
  if (!sl) {
    throw new Error(`No storageLayout for ${fqn}. Enable outputSelection 'storageLayout'.`);
  }
  const storage = sl.storage.map((s) => ({ label: s.label, slot: s.slot, offset: s.offset, type: s.type }));
  return { storage, types: sl.types ?? {} };
}

async function directBasesOf(fqn: string): Promise<string[]> {
  const [source, name] = fqn.split(':');
  const buildInfo = await artifacts.getBuildInfo(fqn);
  const ast: unknown = buildInfo?.output.sources?.[source]?.ast;
  if (!isRecord(ast) || !Array.isArray(ast.nodes)) {
    throw new Error(`No AST for ${fqn}. Run \`hardhat compile\` first.`);
  }
  const definition = ast.nodes.find(
    (node: unknown) => isRecord(node) && node.nodeType === 'ContractDefinition' && node.name === name,
  );
  if (!isRecord(definition) || !Array.isArray(definition.baseContracts)) {
    throw new Error(`No ContractDefinition for ${fqn} in its AST`);
  }
  return definition.baseContracts.map((base: unknown) => {
    if (!isRecord(base) || !isRecord(base.baseName) || typeof base.baseName.name !== 'string') {
      throw new Error(`Unreadable base contract entry in ${fqn}`);
    }
    return base.baseName.name;
  });
}

function sequentialInvariantViolations(layouts: Record<string, ContractLayout>): string[] {
  const violations: string[] = [];
  for (const boot of ['EmptyLogic', 'DataNode']) {
    if (layouts[boot].storage.length !== 0) {
      violations.push(
        `${boot} must have no sequential storage (ERC-7201 namespaced only); found: ${JSON.stringify(layouts[boot].storage)}`,
      );
    }
  }
  const ops = layouts.SyncEngineV2.storage.find((s) => s.label === 'ops');
  if (!ops || ops.slot !== '0') {
    violations.push(`SyncEngineV2.ops must be at slot 0; got ${JSON.stringify(ops)}`);
  }
  return violations;
}

async function main(): Promise<void> {
  const write = process.argv.includes('--write');

  const layouts: Record<string, ContractLayout> = {};
  const chain: { name: string; directBases: string[] }[] = [];
  for (const t of UPGRADE_LINE) {
    layouts[t.name] = await layoutOf(t.fqn);
    chain.push({ name: t.name, directBases: await directBasesOf(t.fqn) });
  }

  const violations = [...chainViolations(chain), ...sequentialInvariantViolations(layouts)];
  for (let i = 1; i < UPGRADE_LINE.length; i++) {
    const prev = UPGRADE_LINE[i - 1].name;
    const next = UPGRADE_LINE[i].name;
    violations.push(...prefixViolations(prev, layouts[prev], next, layouts[next]));
  }
  if (violations.length > 0) {
    for (const v of violations) {
      console.error(`Upgrade-safety violation: ${v}`);
    }
    process.exitCode = 1;
    return;
  }

  const serialized = JSON.stringify(layouts, null, 2) + '\n';

  if (write) {
    fs.mkdirSync(path.dirname(BASELINE_PATH), { recursive: true });
    fs.writeFileSync(BASELINE_PATH, serialized);
    console.log(`Storage-layout baseline written: ${path.relative(process.cwd(), BASELINE_PATH)}`);
    return;
  }

  if (!fs.existsSync(BASELINE_PATH)) {
    throw new Error(`Baseline missing: ${BASELINE_PATH}. Run with --write to create it.`);
  }
  if (fs.readFileSync(BASELINE_PATH, 'utf8') !== serialized) {
    console.error('Storage layout changed vs baseline. If intentional, re-freeze with --write.');
    process.exitCode = 1;
    return;
  }
  const steps = UPGRADE_LINE.map((t) => t.name).join(' -> ');
  console.log(`Storage layout matches baseline. Every step of ${steps} is append-only.`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
