import * as fs from 'fs';
import * as path from 'path';
import dotenv from 'dotenv';
import minimist from 'minimist';
import { JsonRpcProvider } from 'ethers';
import type { GovernanceConfig, GovernanceOperation } from '../../utils/governance';
import { loadGovernanceConfig, parseOperation } from '../../utils/governance';

export interface GovernanceArguments {
  config: GovernanceConfig;
  configPath: string;
  outputPath?: string;
  operation?: GovernanceOperation;
  simulate: boolean;
  offline: boolean;
}

export function parseGovernanceArguments(options: { requireOperation?: boolean } = {}): GovernanceArguments {
  dotenv.config();
  const args = minimist(process.argv.slice(2), {
    string: ['config', 'operation', 'out'],
    boolean: ['simulate', 'send', 'help', 'offline'],
    alias: { h: 'help' },
    default: { simulate: false, send: false, offline: false },
  });
  if (args.help) {
    console.log(`Usage:
  yarn governance:<script> -- --config <governance-config.json> \\
    [--operation <op.json>] [--out <file>] [--offline] [--simulate]

Notes:
  --config    Defaults to GOVERNANCE_CONFIG from the environment / .env
  --offline   Skip live RPC reads (planning only; handoff-plan)
  --simulate  Compatibility flag; these scripts never send transactions
  --send      Rejected (transaction sending is disabled)`);
    process.exit(0);
  }
  if (args.send) {
    throw new Error('Transaction sending is intentionally disabled by these governance planning scripts');
  }
  const configArg =
    typeof args.config === 'string' ? args.config : process.env.GOVERNANCE_CONFIG?.trim();
  if (!configArg) {
    throw new Error('usage requires --config <governance-config.json> or GOVERNANCE_CONFIG');
  }

  const configPath = path.resolve(configArg);
  const config = loadGovernanceConfig(configPath);
  let operation: GovernanceOperation | undefined;
  if (options.requireOperation) {
    if (typeof args.operation !== 'string') {
      throw new Error('usage requires --operation <operation.json>');
    }
    operation = parseOperation(readJson(path.resolve(args.operation)), config.minDelay);
  }
  return {
    config,
    configPath,
    outputPath: typeof args.out === 'string' ? path.resolve(args.out) : undefined,
    operation,
    simulate: args.simulate,
    offline: Boolean(args.offline),
  };
}

/** Read-only provider on GOVERNANCE_RPC_URL; rejects an RPC whose chainId differs from the config. */
export async function connectGovernanceRpc(config: GovernanceConfig): Promise<JsonRpcProvider> {
  const rpcUrl = process.env.GOVERNANCE_RPC_URL?.trim();
  if (!rpcUrl) {
    throw new Error('GOVERNANCE_RPC_URL is required to read live chain state');
  }
  const provider = new JsonRpcProvider(rpcUrl, config.chainId, { staticNetwork: true });
  const chainId = BigInt((await provider.send('eth_chainId', [])) as string);
  if (chainId !== BigInt(config.chainId)) {
    throw new Error(`RPC chainId ${chainId} does not match governance config ${config.chainId}`);
  }
  return provider;
}

export function readJson(filePath: string): unknown {
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as unknown;
}

export function writeOrPrint(value: unknown, outputPath?: string): void {
  const serialized = `${JSON.stringify(value, null, 2)}\n`;
  if (!outputPath) {
    process.stdout.write(serialized);
    return;
  }
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, serialized);
  console.log(`Wrote dry-run artifact: ${outputPath}`);
}

export function fail(error: unknown): void {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
