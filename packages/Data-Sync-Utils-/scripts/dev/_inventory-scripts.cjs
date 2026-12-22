const fs = require('fs');
const path = require('path');

function walk(dir, acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, acc);
    else if (/\.(ts|js|cjs|sh)$/.test(e.name)) acc.push(p);
  }
  return acc;
}

function toPosix(p) {
  return p.split(path.sep).join('/');
}

const all = walk('scripts').map(toPosix);
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const cmds = Object.values(pkg.scripts).map(String);

function isWired(rel) {
  const short = rel.replace(/^scripts\//, '');
  return cmds.some((cmd) => cmd.includes(short) || cmd.includes(rel));
}

const librarySuffixes = [
  '/common', 'node-session', 'local-logs', 'logger', 'deployment-logger', 'contracts-config',
  'address-config', 'production-config', 'utils', 'checkpoints',
];
const libraryRe = new RegExp(
  `(^scripts/(utils|safety|ops|types)\\b|(${librarySuffixes.join('|')})\\.ts$)`
);

const testFiles = fs.existsSync('test') ? walk('test') : [];
const testText = testFiles.map((p) => fs.readFileSync(p, 'utf8')).join('\n');

function hasUnitTest(rel) {
  const base = path.basename(rel).replace(/\.(ts|js|cjs|sh)$/, '');
  const short = rel.replace(/^scripts\//, '');
  return [short, `'../scripts/${short}`, `"../scripts/${short}`, base]
    .some((needle) => testText.includes(needle));
}

const categories = { wired: [], unwiredEntry: [], libraryOrSupport: [], legacy: [] };
for (const rel of all) {
  if (rel.startsWith('scripts/legacy/')) {
    categories.legacy.push(rel);
    continue;
  }
  if (libraryRe.test(rel)) {
    categories.libraryOrSupport.push(rel);
    continue;
  }
  if (isWired(rel)) categories.wired.push(rel);
  else categories.unwiredEntry.push(rel);
}

const result = {
  totals: {
    all: all.length,
    wired: categories.wired.length,
    unwiredEntry: categories.unwiredEntry.length,
    libraryOrSupport: categories.libraryOrSupport.length,
    legacy: categories.legacy.length,
  },
  unwiredEntry: categories.unwiredEntry
    .sort()
    .map((f) => ({ file: f, unitTest: hasUnitTest(f) })),
  wiredWithoutUnitTest: categories.wired.filter((f) => !hasUnitTest(f)).sort(),
  wiredWithUnitTest: categories.wired.filter((f) => hasUnitTest(f)).sort(),
  missingPackageTargets: ['scripts/logs/manage-logs.ts', 'scripts/logs/local-logs.ts'].map((f) => ({
    file: f,
    exists: fs.existsSync(f),
    referencedInPackage: cmds.some((c) => c.includes('logs/manage-logs') || c.includes('logs:')),
  })),
  legacy: categories.legacy.sort(),
};

fs.writeFileSync('results/script-inventory.json', JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
