import * as fs from 'fs';
import {
  CANONICAL_PERMIT2,
  DEPLOYMENT_SCHEMA_VERSION,
  parseDeploymentManifestV2,
  type DeploymentManifestV2,
  type SupportedChainId,
} from './schema';
import { saveDeploymentManifest } from './store';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringField(
  value: Record<string, unknown>,
  key: string,
  fallback?: string
): string {
  const field = value[key];
  if (typeof field === 'string' && field.length > 0) {
    return field;
  }
  if (fallback !== undefined) {
    return fallback;
  }
  throw new Error(`Legacy deployment field "${key}" is missing`);
}

function stringArrayField(
  value: Record<string, unknown>,
  key: string
): string[] {
  const field = value[key];
  if (
    !Array.isArray(field) ||
    !field.every((item) => typeof item === 'string')
  ) {
    return [];
  }
  return field;
}

export interface MigrationResult {
  manifest: DeploymentManifestV2;
  writtenPath?: string;
  dryRun: boolean;
}

export function migrateLegacyDeployment(
  legacyPath: string,
  options: {
    dryRun?: boolean;
    rootDirectory?: string;
    permit2?: string;
  } = {}
): MigrationResult {
  const decoded = JSON.parse(fs.readFileSync(legacyPath, 'utf8')) as unknown;
  if (!isRecord(decoded)) {
    throw new Error('Legacy deployment must be a JSON object');
  }

  const chainId = decoded.chainId;
  if (
    typeof chainId !== 'number' ||
    ![1, 11155111, 31337].includes(chainId)
  ) {
    throw new Error('Legacy deployment has an unsupported chainId');
  }

  const environment =
    chainId === 1 ? 'mainnet' : chainId === 11155111 ? 'testnet' : 'development';
  const permit2 =
    options.permit2 ??
    (typeof decoded.permit2 === 'string'
      ? decoded.permit2
      : typeof decoded.permit2Mock === 'string'
        ? decoded.permit2Mock
        : CANONICAL_PERMIT2);

  const candidate: DeploymentManifestV2 = {
    schemaVersion: DEPLOYMENT_SCHEMA_VERSION,
    chainId: chainId as SupportedChainId,
    network: stringField(decoded, 'network', `chain-${chainId}`),
    environment,
    contracts: {
      emptyLogic: stringField(decoded, 'emptyLogicImpl'),
      factory: stringField(decoded, 'spenderFactory'),
      permit2,
    },
    governance: {},
    deployment: {
      deployer: stringField(decoded, 'deployer'),
      timestamp: stringField(
        decoded,
        'deploymentTime',
        new Date(
          typeof decoded.timestamp === 'number'
            ? decoded.timestamp * 1000
            : Date.now()
        ).toISOString()
      ),
      confirmations: 0,
    },
    roles: {
      admins: stringArrayField(decoded, 'admins'),
      upgraders: stringArrayField(decoded, 'upgraders'),
    },
    nodes: stringArrayField(decoded, 'spenders'),
  };

  const manifest = parseDeploymentManifestV2(candidate, chainId);
  const dryRun = options.dryRun !== false;
  return {
    manifest,
    dryRun,
    writtenPath: dryRun
      ? undefined
      : saveDeploymentManifest(manifest, options.rootDirectory),
  };
}
