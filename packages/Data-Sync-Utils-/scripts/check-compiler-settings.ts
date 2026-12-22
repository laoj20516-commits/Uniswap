import * as fs from 'fs';
import * as path from 'path';

/**
 * Production build pins. Source pragmas stay `^0.8.20`, so this gate is what keeps CI on the exact
 * compiler, EVM target, optimizer and OpenZeppelin release the deployed bytecode is built with.
 */
export const PRODUCTION_COMPILER = {
  solc: '0.8.26',
  evmVersion: 'cancun',
  optimizerEnabled: true,
  optimizerRuns: 200,
  openZeppelin: '5.6.1',
} as const;

export const OPENZEPPELIN_PACKAGES = ['@openzeppelin/contracts', '@openzeppelin/contracts-upgradeable'] as const;

export interface CompilerObservation {
  source: string;
  solc?: string;
  evmVersion?: string;
  optimizerEnabled?: boolean;
  optimizerRuns?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Settings solc actually received, from a Hardhat build-info file. */
export function observeBuildInfo(value: unknown, source: string): CompilerObservation {
  const settings = isRecord(value) && isRecord(value.input) && isRecord(value.input.settings)
    ? value.input.settings
    : {};
  const optimizer = isRecord(settings.optimizer) ? settings.optimizer : {};
  return {
    source,
    solc: isRecord(value) && typeof value.solcVersion === 'string' ? value.solcVersion : undefined,
    evmVersion: typeof settings.evmVersion === 'string' ? settings.evmVersion : undefined,
    optimizerEnabled: typeof optimizer.enabled === 'boolean' ? optimizer.enabled : undefined,
    optimizerRuns: typeof optimizer.runs === 'number' ? optimizer.runs : undefined,
  };
}

/** `[profile.default]` keys of foundry.toml; other tables are ignored. */
export function observeFoundryProfile(toml: string, source: string): CompilerObservation {
  const values = new Map<string, string>();
  let inDefault = false;
  for (const rawLine of toml.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    const table = /^\[([^\]]+)\]$/.exec(line);
    if (table) {
      inDefault = table[1]?.trim() === 'profile.default';
      continue;
    }
    const entry = /^([A-Za-z0-9_]+)\s*=\s*(.+)$/.exec(line);
    if (inDefault && entry?.[1] && entry[2]) {
      values.set(entry[1], entry[2].trim().replace(/^"(.*)"$/, '$1'));
    }
  }
  const optimizer = values.get('optimizer');
  const runs = values.get('optimizer_runs');
  return {
    source,
    solc: values.get('solc') ?? values.get('solc_version'),
    evmVersion: values.get('evm_version'),
    optimizerEnabled: optimizer === 'true' ? true : optimizer === 'false' ? false : undefined,
    optimizerRuns: runs !== undefined && /^\d+$/.test(runs) ? Number(runs) : undefined,
  };
}

export function findCompilerDrift(observations: CompilerObservation[]): string[] {
  const expected = {
    solc: PRODUCTION_COMPILER.solc,
    evmVersion: PRODUCTION_COMPILER.evmVersion,
    optimizerEnabled: PRODUCTION_COMPILER.optimizerEnabled,
    optimizerRuns: PRODUCTION_COMPILER.optimizerRuns,
  };
  const drift: string[] = [];
  for (const observation of observations) {
    for (const [field, want] of Object.entries(expected)) {
      const got = observation[field as keyof typeof expected];
      if (got !== want) {
        drift.push(`${observation.source}: ${field} is ${String(got)}, expected ${String(want)}`);
      }
    }
  }
  return drift;
}

/** Declared (package.json) and installed (node_modules) versions must both be the exact pin. */
export function findOpenZeppelinDrift(
  declared: Record<string, unknown>,
  installed: Record<string, string | undefined>
): string[] {
  const pin = PRODUCTION_COMPILER.openZeppelin;
  const drift: string[] = [];
  for (const name of OPENZEPPELIN_PACKAGES) {
    if (declared[name] !== pin) {
      drift.push(`package.json: ${name} is ${String(declared[name])}, expected exact ${pin}`);
    }
    if (installed[name] !== pin) {
      drift.push(`node_modules: ${name} is ${String(installed[name])}, expected ${pin}`);
    }
  }
  return drift;
}

function readJson(filePath: string): unknown {
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as unknown;
}

export function collectCompilerDrift(root: string): string[] {
  const buildInfoDir = path.join(root, 'artifacts', 'build-info');
  const buildInfos = fs.existsSync(buildInfoDir)
    ? fs.readdirSync(buildInfoDir).filter((file) => file.endsWith('.json'))
    : [];
  if (buildInfos.length === 0) {
    return [`${buildInfoDir}: no Hardhat build-info; run yarn build first`];
  }
  const observations = buildInfos.map((file) =>
    observeBuildInfo(readJson(path.join(buildInfoDir, file)), `build-info/${file}`)
  );
  observations.push(
    observeFoundryProfile(fs.readFileSync(path.join(root, 'foundry.toml'), 'utf8'), 'foundry.toml')
  );

  const manifest = readJson(path.join(root, 'package.json'));
  const dependencies = isRecord(manifest) && isRecord(manifest.dependencies) ? manifest.dependencies : {};
  const installed: Record<string, string | undefined> = {};
  for (const name of OPENZEPPELIN_PACKAGES) {
    const installedManifest = readJson(path.join(root, 'node_modules', name, 'package.json'));
    installed[name] = isRecord(installedManifest) && typeof installedManifest.version === 'string'
      ? installedManifest.version
      : undefined;
  }

  return [...findCompilerDrift(observations), ...findOpenZeppelinDrift(dependencies, installed)];
}

if (require.main === module) {
  const drift = collectCompilerDrift(process.cwd());
  if (drift.length > 0) {
    console.error(`Compiler settings drift from the production pins:\n  ${drift.join('\n  ')}`);
    process.exitCode = 1;
  } else {
    const { solc, evmVersion, optimizerRuns, openZeppelin } = PRODUCTION_COMPILER;
    console.log(
      `Compiler settings match production: solc ${solc}, EVM ${evmVersion}, ` +
        `optimizer ${optimizerRuns} runs, OpenZeppelin ${openZeppelin}.`
    );
  }
}
