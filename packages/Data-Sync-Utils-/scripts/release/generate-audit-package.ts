import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';

const ROOT = process.cwd();
const INCLUDE = [
  'contracts',
  'scripts',
  'src',
  'types',
  'utils',
  'test',
  'security',
  'security-reports',
  'docs/runbooks',
  '.github/workflows',
  'deployments/v2',
  'deployments/v3',
  'governance-artifacts',
  'results/operations',
  'coverage',
  'artifacts/build-info',
  'out/build-info',
  'audit/audit-report.md',
  'SECURITY.md',
  'package.json',
  'yarn.lock',
  'tsconfig.json',
  'hardhat.config.ts',
  'foundry.toml',
  '.solhint.json',
];
const EXCLUDED_NAMES = new Set(['node_modules', 'dist', 'artifacts', 'cache', 'coverage', 'results']);

function option(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function walk(entry: string): string[] {
  if (!fs.existsSync(entry)) return [];
  const stat = fs.statSync(entry);
  if (stat.isFile()) return [entry];
  return fs.readdirSync(entry, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap(child => EXCLUDED_NAMES.has(child.name) ? [] : walk(path.join(entry, child.name)));
}

function sha256(filePath: string): string {
  // Buffer is not assignable to BinaryLike under current @types/node (ArrayBufferLike).
  return crypto
    .createHash('sha256')
    .update(new Uint8Array(fs.readFileSync(filePath)))
    .digest('hex');
}

function git(args: string[]): string | null {
  const result = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8', shell: false });
  return result.status === 0 ? result.stdout.trim() : null;
}

function main(): void {
  const timestamp = new Date().toISOString();
  const packageId = timestamp.replace(/[:.]/g, '-');
  const outputDirectory = path.resolve(
    option('output') ?? path.join('audit', 'packages', packageId)
  );
  if (fs.existsSync(outputDirectory)) {
    throw new Error(`Refusing to overwrite existing audit package: ${outputDirectory}`);
  }

  const files = [...new Set(INCLUDE.flatMap(item => walk(path.resolve(ROOT, item))))]
    .filter(file => !file.startsWith(outputDirectory))
    .map(file => ({
      path: path.relative(ROOT, file).replace(/\\/g, '/'),
      bytes: fs.statSync(file).size,
      sha256: sha256(file),
    }))
    .sort((a, b) => a.path.localeCompare(b.path));

  const manifests = files
    .filter(file => /^deployments\/v\d+\/\d+\.json$/.test(file.path))
    .map(file => file.path);
  const commit = git(['rev-parse', 'HEAD']);
  const status = git(['status', '--porcelain']);
  const provenance = {
    generatedAt: timestamp,
    generator: 'scripts/release/generate-audit-package.ts',
    generatorSha256: sha256(__filename),
    node: process.version,
    platform: `${process.platform}-${process.arch}`,
    git: {
      commit,
      repositoryDetected: commit !== null,
      workingTreeClean: status === null ? null : status.length === 0,
      statusSha256: status === null
        ? null
        : crypto.createHash('sha256').update(status).digest('hex'),
    },
  };
  const auditPackage = {
    schemaVersion: 1,
    packageId,
    project: 'data-sync-utils',
    auditStatus: 'pending-third-party-audit',
    assuranceNotice:
      'This package is evidence for review. It is not an audit report, certification, ' +
      'or claim that the system is secure.',
    provenance,
    chainIsolation: {
      manifestPattern: 'deployments/v{schemaVersion}/{chainId}.json',
      includedManifests: manifests,
      note: 'Runtime tools select exactly the connected chain ID and never fall back ' +
        'across chains.',
    },
    files,
  };

  fs.mkdirSync(outputDirectory, { recursive: true, mode: 0o700 });
  fs.writeFileSync(
    path.join(outputDirectory, 'audit-package.json'),
    `${JSON.stringify(auditPackage, null, 2)}\n`,
    { encoding: 'utf8', mode: 0o600 }
  );
  fs.writeFileSync(
    path.join(outputDirectory, 'SHA256SUMS'),
    `${files.map(file => `${file.sha256}  ${file.path}`).join('\n')}\n`,
    { encoding: 'utf8', mode: 0o600 }
  );
  fs.writeFileSync(
    path.join(outputDirectory, 'PROVENANCE.json'),
    `${JSON.stringify(provenance, null, 2)}\n`,
    { encoding: 'utf8', mode: 0o600 }
  );
  console.log(outputDirectory);
}

if (require.main === module) {
  try {
    main();
  } catch (error: unknown) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

export { main };
