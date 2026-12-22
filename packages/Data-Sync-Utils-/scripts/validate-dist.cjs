require('dotenv').config();
const {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} = require('fs');
const { tmpdir } = require('os');
const { dirname, join, resolve } = require('path');
const { spawnSync } = require('child_process');
const { resolveYarnInvocation } = require('./dev/yarn-invocation.cjs');
const { localFileSpecPaths } = require('./dev/local-file-specs.cjs');

/** Yarn/npm lifecycle hooks that must not ship in standalone dist. */
const FORBIDDEN_LIFECYCLE_SCRIPTS = [
  'preinstall',
  'install',
  'postinstall',
  'prepare',
  'prepublish',
  'prepublishOnly',
  'publish',
  'postpublish',
  'prepack',
  'postpack',
];

function assertTree(directory) {
  for (const entry of readdirSync(directory)) {
    const entryPath = join(directory, entry);
    if (statSync(entryPath).isDirectory()) {
      if (entry === 'legacy') {
        throw new Error(`Legacy scripts are forbidden in dist: ${entryPath}`);
      }
      assertTree(entryPath);
    } else if (entry.endsWith('.map') || entry.endsWith('.d.ts')) {
      throw new Error(`Source/declaration artifact is forbidden in dist: ${entryPath}`);
    }
  }
}

function assertDistPackageScripts(distDir) {
  const packageJson = JSON.parse(
    readFileSync(join(distDir, 'package.json'), 'utf8')
  );
  const scripts =
    packageJson && typeof packageJson.scripts === 'object' && packageJson.scripts
      ? packageJson.scripts
      : {};
  const forbidden = FORBIDDEN_LIFECYCLE_SCRIPTS.filter((name) =>
    Object.prototype.hasOwnProperty.call(scripts, name)
  );
  if (forbidden.length > 0) {
    throw new Error(
      `Standalone dist package.json must not include lifecycle scripts (${forbidden.join(
        ', '
      )}). ` +
        'obfuscate.cjs should replace scripts with dist-runtime.json packageScripts only.'
    );
  }
  for (const required of ['build', 'smoke']) {
    if (typeof scripts[required] !== 'string' || !scripts[required].trim()) {
      throw new Error(
        `Standalone dist package.json missing required script "${required}"`
      );
    }
  }
}

function runYarn(args, cwd) {
  const yarn = resolveYarnInvocation();
  const result = spawnSync(yarn.command, [...yarn.args, ...args], {
    cwd,
    env: { ...process.env, ...yarn.env, CI: '1' },
    stdio: 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`yarn ${args.join(' ')} failed with ${result.status}`);
  }
}

function findAncestorNodeModules(directory) {
  let current = resolve(directory);
  for (;;) {
    const candidate = join(current, 'node_modules');
    if (existsSync(candidate)) return candidate;
    const parent = dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

function resolveIsolationBase() {
  const configured = (process.env.DIST_VALIDATE_TMPDIR || '').trim();
  const base = configured ? resolve(configured) : tmpdir();
  // Node resolves packages from every ancestor node_modules, so a base under
  // the repo (or monorepo) would let the "standalone" install borrow them.
  const leaked = findAncestorNodeModules(base);
  if (leaked) {
    throw new Error(
      `Dist isolation base ${base} can resolve ${leaked}; set DIST_VALIDATE_TMPDIR outside any node_modules tree`
    );
  }
  mkdirSync(base, { recursive: true });
  return base;
}

function main() {
  const distDir = resolve('./dist');
  for (const required of [
    'package.json',
    'yarn.lock',
    'dist-runtime.json',
    'hardhat.config.js',
    'contracts',
    'scripts/dist-smoke.js',
  ]) {
    if (!existsSync(join(distDir, required))) {
      throw new Error(`Missing standalone distribution asset: ${required}`);
    }
  }
  const distPackageJson = JSON.parse(readFileSync(join(distDir, 'package.json'), 'utf8'));
  for (const localPath of localFileSpecPaths(distPackageJson)) {
    if (!existsSync(join(distDir, localPath, 'package.json'))) {
      throw new Error(`Missing standalone distribution asset for file: dependency: ${localPath}`);
    }
  }
  assertTree(distDir);
  assertDistPackageScripts(distDir);

  const temporaryRoot = mkdtempSync(join(resolveIsolationBase(), 'data-sync-dist-'));
  const isolatedDir = join(temporaryRoot, 'package');
  try {
    cpSync(distDir, isolatedDir, { recursive: true });
    // Dist package.json has no prepare/postinstall (see assertDistPackageScripts).
    // Install normally so dependency native/postinstall hooks can run and Yarn
    // does not emit "Ignored scripts due to flag."
    console.log(
      'Installing isolated dist dependencies (no --ignore-scripts; lifecycle scripts forbidden in dist package.json)...'
    );
    runYarn(['install', '--frozen-lockfile', '--non-interactive'], isolatedDir);
    console.log('Running explicit dist build...');
    runYarn(['build'], isolatedDir);
    console.log('Running explicit dist smoke...');
    runYarn(['smoke'], isolatedDir);
    console.log(`Standalone dist validated outside repository: ${isolatedDir}`);
  } finally {
    rmSync(temporaryRoot, { recursive: true, force: true });
  }
}

try {
  main();
} catch (error) {
  console.error(error);
  process.exit(1);
}
