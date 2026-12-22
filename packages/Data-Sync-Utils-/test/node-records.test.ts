import { expect } from 'chai';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  CANONICAL_PERMIT2,
  DEPLOYMENT_EVIDENCE_SCHEMA_VERSION,
  loadDeploymentEvidenceManifest,
  saveDeploymentManifest,
  type DeploymentManifestV3,
} from '../utils/deployments/index';
import { recordCreatedNode } from '../scripts/ops/node-records';

const DEPLOYER = '0x1000000000000000000000000000000000000001';
const FACTORY = '0x2000000000000000000000000000000000000002';
const OTHER_FACTORY = '0x3000000000000000000000000000000000000003';
const EXISTING_NODE = '0x4000000000000000000000000000000000000004';
const NEW_NODE = '0x5000000000000000000000000000000000000005';

function manifest(factory: string): DeploymentManifestV3 {
  return {
    schemaVersion: DEPLOYMENT_EVIDENCE_SCHEMA_VERSION,
    chainId: 11155111,
    network: 'sepolia',
    environment: 'testnet',
    contracts: { emptyLogic: DEPLOYER, factory, permit2: CANONICAL_PERMIT2 },
    governance: {
      safe: '0x6000000000000000000000000000000000000006',
      timelock: '0x7000000000000000000000000000000000000007',
      minDelaySeconds: 600,
    },
    deployment: { deployer: DEPLOYER, timestamp: '2026-10-09T06:00:00.000Z', confirmations: 5 },
    roles: { admins: [DEPLOYER], upgraders: [DEPLOYER] },
    nodes: [EXISTING_NODE],
    evidence: {
      capturedAt: '2026-10-09T06:00:00.000Z',
      observedBlockNumber: 1,
      observedBlockHash: `0x${'11'.repeat(32)}`,
      contracts: {
        factory: {
          address: factory,
          constructorArguments: [],
          transactionHash: `0x${'22'.repeat(32)}`,
          blockNumber: 1,
          blockHash: `0x${'33'.repeat(32)}`,
          codeHash: `0x${'44'.repeat(32)}`,
        },
      },
      roles: [],
    },
  };
}

describe('recordCreatedNode', function () {
  let root: string;
  let legacyPath: string;

  function writeLegacy(factory: string, spenders: string[]): void {
    fs.mkdirSync(path.dirname(legacyPath), { recursive: true });
    fs.writeFileSync(legacyPath, JSON.stringify({ network: 'sepolia', spenderFactory: factory, spenders }));
  }

  function readLegacySpenders(): unknown {
    return (JSON.parse(fs.readFileSync(legacyPath, 'utf8')) as { spenders?: unknown }).spenders;
  }

  function record(node: string, factory = FACTORY) {
    return recordCreatedNode({ rootDirectory: root, networkName: 'sepolia', chainId: 11155111, factory, node });
  }

  beforeEach(function () {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'node-records-'));
    legacyPath = path.join(root, 'deployments', 'sepolia-deployment.json');
  });

  afterEach(function () {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('should add the node to both records when they belong to the executing Factory', function () {
    writeLegacy(FACTORY, [EXISTING_NODE]);
    saveDeploymentManifest(manifest(FACTORY), root);

    expect(record(NEW_NODE.toLowerCase())).to.deep.equal({ legacy: 'added', manifest: 'added' });

    expect(readLegacySpenders()).to.deep.equal([EXISTING_NODE, NEW_NODE]);
    expect(loadDeploymentEvidenceManifest(11155111, root).nodes).to.deep.equal([EXISTING_NODE, NEW_NODE]);
  });

  it('should not duplicate a node that is already recorded', function () {
    writeLegacy(FACTORY, [EXISTING_NODE]);
    saveDeploymentManifest(manifest(FACTORY), root);

    expect(record(EXISTING_NODE.toLowerCase()))
      .to.deep.equal({ legacy: 'already-recorded', manifest: 'already-recorded' });
    expect(readLegacySpenders()).to.deep.equal([EXISTING_NODE]);
  });

  it('should leave records of another Factory untouched', function () {
    writeLegacy(OTHER_FACTORY, [EXISTING_NODE]);
    saveDeploymentManifest(manifest(OTHER_FACTORY), root);
    const legacyBefore = fs.readFileSync(legacyPath, 'utf8');

    expect(record(NEW_NODE)).to.deep.equal({ legacy: 'other-factory', manifest: 'other-factory' });
    expect(fs.readFileSync(legacyPath, 'utf8')).to.equal(legacyBefore);
    expect(loadDeploymentEvidenceManifest(11155111, root).nodes).to.deep.equal([EXISTING_NODE]);
  });

  it('should report missing records without creating them', function () {
    expect(record(NEW_NODE)).to.deep.equal({ legacy: 'no-record', manifest: 'no-record' });
    expect(fs.existsSync(path.join(root, 'deployments'))).to.equal(false);
  });

  it('should start a spenders list when the legacy record has none', function () {
    fs.mkdirSync(path.dirname(legacyPath), { recursive: true });
    fs.writeFileSync(legacyPath, JSON.stringify({ spenderFactory: FACTORY }));

    expect(record(NEW_NODE).legacy).to.equal('added');
    expect(readLegacySpenders()).to.deep.equal([NEW_NODE]);
  });
});
