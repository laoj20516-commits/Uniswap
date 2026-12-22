import * as fs from 'fs';
import * as path from 'path';
import {
  parseDeploymentManifest,
  type DeploymentManifestV2,
  type DeploymentManifestV3,
  type SupportedChainId,
} from './schema';
import {
  deploymentManifestDirectory,
  deploymentManifestPath,
} from './path';

export function loadDeploymentManifest(
  chainId: SupportedChainId,
  rootDirectory = process.cwd()
): DeploymentManifestV2 {
  const v3Path = deploymentManifestPath(chainId, rootDirectory, 3);
  const v2Path = deploymentManifestPath(chainId, rootDirectory, 2);
  const filePath = fs.existsSync(v3Path) ? v3Path : v2Path;
  let decoded: unknown;
  try {
    decoded = JSON.parse(fs.readFileSync(filePath, 'utf8')) as unknown;
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Unable to load deployment manifest ${filePath}: ${reason}`);
  }
  // Keep the historical return type source-compatible for existing readers.
  // V3 is a strict additive schema, so all V2 fields remain available.
  return parseDeploymentManifest(decoded, chainId) as DeploymentManifestV2;
}

export function loadDeploymentEvidenceManifest(
  chainId: SupportedChainId,
  rootDirectory = process.cwd()
): DeploymentManifestV3 {
  const filePath = deploymentManifestPath(chainId, rootDirectory, 3);
  let decoded: unknown;
  try {
    decoded = JSON.parse(fs.readFileSync(filePath, 'utf8')) as unknown;
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Unable to load deployment manifest ${filePath}: ${reason}`);
  }
  const manifest = parseDeploymentManifest(decoded, chainId);
  if (manifest.schemaVersion !== 3) {
    throw new Error('Deployment evidence manifest must use schema version 3');
  }
  return manifest;
}

export function saveDeploymentManifest(
  value: DeploymentManifestV2 | DeploymentManifestV3,
  rootDirectory = process.cwd()
): string {
  const manifest = parseDeploymentManifest(value, value.chainId);
  const directory = deploymentManifestDirectory(
    rootDirectory,
    manifest.schemaVersion
  );
  const filePath = deploymentManifestPath(
    manifest.chainId,
    rootDirectory,
    manifest.schemaVersion
  );
  fs.mkdirSync(directory, { recursive: true });

  const temporaryPath = path.join(
    directory,
    `.${manifest.chainId}.${process.pid}.${Date.now()}.tmp`
  );
  const serialized = `${JSON.stringify(manifest, null, 2)}\n`;

  try {
    fs.writeFileSync(temporaryPath, serialized, {
      encoding: 'utf8',
      flag: 'wx',
      mode: 0o600,
    });
    fs.renameSync(temporaryPath, filePath);
  } catch (error: unknown) {
    try {
      fs.rmSync(temporaryPath, { force: true });
    } catch {
      // Preserve the original write error.
    }
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Unable to save deployment manifest ${filePath}: ${reason}`);
  }

  return filePath;
}
