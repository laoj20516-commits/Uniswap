import * as fs from 'fs';
import * as path from 'path';

const ROOT = process.cwd();
const EXCLUDED = new Set([
  '.git',
  'node_modules',
  'artifacts',
  'cache',
  'coverage',
  'out',
  'typechain-types',
  'logs',
  'lib',
  'test-results',
  'deployments',
  'security-reports',
  'packages',
]);
const TEXT_EXTENSIONS = new Set([
  '.ts',
  '.js',
  '.json',
  '.yml',
  '.yaml',
  '.md',
  '.sol',
  '.toml',
  '.txt',
  '.bat',
  '.cmd',
  '.ps1',
  '.sh',
]);
const PATTERNS = [
  /(?:PRIVATE_KEY|privateKey)\s*["']?\s*[:=]\s*["']?0x[0-9a-fA-F]{64}/,
  /(?:mnemonic|seed phrase)\s*["']?\s*[:=]\s*["'][^"']{12,}/i,
];

function collect(directory: string, files: string[]): void {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (EXCLUDED.has(entry.name)) {
      continue;
    }
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      collect(fullPath, files);
    } else if (
      TEXT_EXTENSIONS.has(path.extname(entry.name)) ||
      entry.name.startsWith('.env')
    ) {
      files.push(fullPath);
    }
  }
}

const files: string[] = [];
collect(ROOT, files);
const findings: string[] = [];
for (const filePath of files) {
  if (path.basename(filePath) === '.env') {
    continue;
  }
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  lines.forEach((line, index) => {
    if (PATTERNS.some((pattern) => pattern.test(line))) {
      findings.push(`${path.relative(ROOT, filePath)}:${index + 1}`);
    }
  });
}

if (findings.length > 0) {
  throw new Error(`Potential embedded secrets:\n${findings.join('\n')}`);
}
console.log(`Secret scan passed (${files.length} text files checked).`);
