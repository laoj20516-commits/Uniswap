/**
 * Encode SyncNodeFactory Timelock operations into operation.json.
 *
 * Post-handoff: use this + governance:payload / governance:safe-builder.
 * Do NOT use yarn update / yarn canary:* with a deployer EOA after renounce.
 * Offline: create-spender gets no expectedSpender here; safe:prepare reads the
 * chain and records the CREATE2 address.
 */
import fs from 'fs';
import path from 'path';
import minimist from 'minimist';
import { loadGovernanceConfig } from '../../utils/governance';
import {
  FACTORY_OPERATION_KINDS,
  buildOperationArtifact,
  encodeFactoryOperation,
  type FactoryOperationKind,
} from '../../utils/governance-operations';
import { fail, writeOrPrint } from './common';

function isKind(value: string): value is FactoryOperationKind {
  return (FACTORY_OPERATION_KINDS as string[]).includes(value);
}

async function main(): Promise<void> {
  const args = minimist(process.argv.slice(2), {
    string: [
      'config',
      'kind',
      'factory',
      'owner',
      'node',
      'implementation',
      'version',
      'delay',
      'salt',
      'predecessor',
      'out',
      'batch-limit',
      'initializer',
      'cursor',
      'page-size',
    ],
  });
  const optionalNumber = (value: unknown): number | undefined =>
    typeof value === 'string' && value.trim() !== '' ? Number(value) : undefined;

  if (!args.kind || !isKind(String(args.kind))) {
    throw new Error(
      `kind must be one of: ${FACTORY_OPERATION_KINDS.join(', ')}`
    );
  }
  const kind = args.kind as FactoryOperationKind;

  const configPath =
    typeof args.config === 'string'
      ? args.config
      : process.env.GOVERNANCE_CONFIG;
  const config = configPath
    ? loadGovernanceConfig(path.resolve(configPath))
    : undefined;

  const factory =
    (typeof args.factory === 'string' ? args.factory : undefined) ??
    config?.factory;
  if (!factory) {
    throw new Error('Provide --factory or --config with factory');
  }

  const delay =
    (typeof args.delay === 'string' ? args.delay : undefined) ??
    (config ? String(config.minDelay) : undefined);
  if (!delay) {
    throw new Error('Provide --delay or --config with minDelay');
  }

  const operation = encodeFactoryOperation({
    kind,
    factory,
    delay,
    owner: typeof args.owner === 'string' ? args.owner : undefined,
    node: typeof args.node === 'string' ? args.node : undefined,
    implementation:
      typeof args.implementation === 'string' ? args.implementation : undefined,
    implementationVersion:
      typeof args.version === 'string' ? args.version : undefined,
    batchLimit:
      typeof args['batch-limit'] === 'string'
        ? Number(args['batch-limit'])
        : undefined,
    initializer: typeof args.initializer === 'string' ? args.initializer : undefined,
    cursor: optionalNumber(args.cursor),
    pageSize: optionalNumber(args['page-size']),
    salt: typeof args.salt === 'string' ? args.salt : undefined,
    predecessor:
      typeof args.predecessor === 'string' ? args.predecessor : undefined,
  });

  const artifact = buildOperationArtifact(operation);

  const outputPath =
    typeof args.out === 'string' ? path.resolve(args.out) : undefined;
  if (outputPath) {
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  }
  writeOrPrint(artifact, outputPath);
}

main().catch(fail);
