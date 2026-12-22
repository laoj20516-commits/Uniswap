import * as path from 'path';
import type { SupportedChainId } from './schema';

export function deploymentManifestDirectory(
  rootDirectory = process.cwd(),
  schemaVersion: 2 | 3 = 3
): string {
  return path.resolve(rootDirectory, 'deployments', `v${schemaVersion}`);
}

export function deploymentManifestPath(
  chainId: SupportedChainId,
  rootDirectory = process.cwd(),
  schemaVersion: 2 | 3 = 3
): string {
  return path.join(
    deploymentManifestDirectory(rootDirectory, schemaVersion),
    `${chainId}.json`
  );
}
