import { expect } from 'chai';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  CANONICAL_PERMIT2,
  DEPLOYMENT_EVIDENCE_SCHEMA_VERSION,
  DEPLOYMENT_SCHEMA_VERSION,
  loadDeploymentManifest,
  parseDeploymentManifest,
  parseDeploymentManifestV2,
  parseDeploymentManifestV3,
  saveDeploymentManifest,
  type DeploymentManifestV2,
  type DeploymentManifestV3,
} from '../utils/deployments/index';

const ADDRESS_A = '0x1000000000000000000000000000000000000001';
const ADDRESS_B = '0x2000000000000000000000000000000000000002';
const ADDRESS_C = '0x3000000000000000000000000000000000000003';

function manifest(chainId: 1 | 11155111 | 31337): DeploymentManifestV2 {
  return {
    schemaVersion: DEPLOYMENT_SCHEMA_VERSION,
    chainId,
    network: chainId === 1 ? 'mainnet' : 'test',
    environment:
      chainId === 1
        ? 'mainnet'
        : chainId === 11155111
          ? 'testnet'
          : 'development',
    contracts: {
      emptyLogic: ADDRESS_A,
      factory: ADDRESS_B,
      permit2: CANONICAL_PERMIT2,
    },
    governance:
      chainId === 31337
        ? {}
        : {
          safe: ADDRESS_A,
          timelock: ADDRESS_B,
          minDelaySeconds: 172800,
        },
    deployment: {
      deployer: ADDRESS_C,
      timestamp: '2026-01-01T00:00:00.000Z',
      confirmations: 5,
    },
    roles: {
      admins: [ADDRESS_A],
      upgraders: [ADDRESS_B],
    },
    nodes: [],
  };
}

describe('DeploymentManifestV2', function () {
  it('round-trips through the chain-isolated atomic store', function () {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'data-sync-manifest-'));
    try {
      const writtenPath = saveDeploymentManifest(manifest(31337), root);
      expect(writtenPath).to.equal(
        path.join(root, 'deployments', 'v2', '31337.json')
      );
      expect(loadDeploymentManifest(31337, root)).to.deep.equal(
        manifest(31337)
      );
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('retains V2 read compatibility when no V3 manifest exists', function () {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'data-sync-manifest-'));
    try {
      saveDeploymentManifest(manifest(31337), root);
      expect(loadDeploymentManifest(31337, root).schemaVersion).to.equal(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('rejects manifests from another chain', function () {
    expect(() => parseDeploymentManifestV2(manifest(1), 11155111)).to.throw(
      'does not match'
    );
  });

  it('rejects non-canonical Permit2 on public networks', function () {
    const candidate = manifest(1);
    candidate.contracts.permit2 = ADDRESS_C;
    expect(() => parseDeploymentManifestV2(candidate)).to.throw(
      'canonical Permit2'
    );
  });

  it('rejects malformed JSON values before use', function () {
    expect(() =>
      parseDeploymentManifestV2({
        ...manifest(31337),
        contracts: {
          ...manifest(31337).contracts,
          factory: 'not-an-address',
        },
      })
    ).to.throw('not an address');
  });
});

describe('DeploymentManifestV3 evidence', function () {
  function evidenceManifest(): DeploymentManifestV3 {
    return {
      ...manifest(31337),
      schemaVersion: DEPLOYMENT_EVIDENCE_SCHEMA_VERSION,
      evidence: {
        capturedAt: '2026-01-01T00:01:00.000Z',
        observedBlockNumber: 2,
        observedBlockHash: `0x${'11'.repeat(32)}`,
        contracts: {
          factory: {
            address: ADDRESS_B,
            constructorArguments: [ADDRESS_A, ADDRESS_C, ADDRESS_C],
            transactionHash: `0x${'22'.repeat(32)}`,
            blockNumber: 2,
            blockHash: `0x${'11'.repeat(32)}`,
            codeHash: `0x${'33'.repeat(32)}`,
          },
        },
        roles: [{
          contract: ADDRESS_B,
          role: `0x${'00'.repeat(32)}`,
          account: ADDRESS_C,
          granted: true,
        }],
      },
    };
  }

  it('writes V3 separately and prefers it over a retained V2 manifest', function () {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'data-sync-evidence-'));
    try {
      saveDeploymentManifest(manifest(31337), root);
      const written = saveDeploymentManifest(evidenceManifest(), root);
      expect(written).to.equal(path.join(root, 'deployments', 'v3', '31337.json'));
      expect(loadDeploymentManifest(31337, root).schemaVersion).to.equal(3);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('rejects malformed receipt and code-hash evidence', function () {
    const candidate = evidenceManifest();
    candidate.evidence.contracts.factory.codeHash = '0x1234';
    expect(() => parseDeploymentManifestV3(candidate)).to.throw('must be 32 bytes');
  });

  it('dispatches both supported schema versions', function () {
    expect(parseDeploymentManifest(manifest(31337)).schemaVersion).to.equal(2);
    expect(parseDeploymentManifest(evidenceManifest()).schemaVersion).to.equal(3);
  });
});
