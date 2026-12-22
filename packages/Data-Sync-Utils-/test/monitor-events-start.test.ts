import { expect } from 'chai';
import {
  CANONICAL_PERMIT2,
  DEPLOYMENT_EVIDENCE_SCHEMA_VERSION,
  DEPLOYMENT_SCHEMA_VERSION,
  type DeploymentManifestV2,
  type DeploymentManifestV3,
} from '../utils/deployments/index';
import { manifestScanStartBlock } from '../scripts/monitor-events';

const ADDRESS_A = '0x1000000000000000000000000000000000000001';
const ADDRESS_B = '0x2000000000000000000000000000000000000002';

function legacyManifest(blockNumber?: number): DeploymentManifestV2 {
  return {
    schemaVersion: DEPLOYMENT_SCHEMA_VERSION,
    chainId: 11155111,
    network: 'sepolia',
    environment: 'testnet',
    contracts: { emptyLogic: ADDRESS_A, factory: ADDRESS_B, permit2: CANONICAL_PERMIT2 },
    governance: {},
    deployment: {
      deployer: ADDRESS_A,
      timestamp: '2026-10-02T11:29:55.708Z',
      confirmations: 5,
      ...(blockNumber === undefined ? {} : { blockNumber }),
    },
    roles: { admins: [ADDRESS_A], upgraders: [ADDRESS_A] },
    nodes: [],
  };
}

function evidenceManifest(options: {
  deploymentBlock?: number;
  factoryBlock?: number;
}): DeploymentManifestV3 {
  return {
    ...legacyManifest(options.deploymentBlock),
    schemaVersion: DEPLOYMENT_EVIDENCE_SCHEMA_VERSION,
    evidence: {
      capturedAt: '2026-10-02T11:29:56.000Z',
      observedBlockNumber: 11828700,
      observedBlockHash: `0x${'11'.repeat(32)}`,
      contracts: options.factoryBlock === undefined
        ? {}
        : {
          factory: {
            address: ADDRESS_B,
            constructorArguments: [],
            transactionHash: `0x${'22'.repeat(32)}`,
            blockNumber: options.factoryBlock,
            blockHash: `0x${'33'.repeat(32)}`,
            codeHash: `0x${'44'.repeat(32)}`,
          },
        },
      roles: [],
    },
  };
}

describe('manifestScanStartBlock', function () {
  it('should prefer the recorded deployment block', function () {
    expect(manifestScanStartBlock(
      evidenceManifest({ deploymentBlock: 11828664, factoryBlock: 11828000 })
    )).to.equal(11828664);
  });

  it('should fall back to the Factory evidence block for v3 manifests without one', function () {
    expect(manifestScanStartBlock(evidenceManifest({ factoryBlock: 11828664 }))).to.equal(11828664);
  });

  it('should return undefined when neither source records a block', function () {
    expect(manifestScanStartBlock(evidenceManifest({}))).to.equal(undefined);
    expect(manifestScanStartBlock(legacyManifest())).to.equal(undefined);
  });
});
