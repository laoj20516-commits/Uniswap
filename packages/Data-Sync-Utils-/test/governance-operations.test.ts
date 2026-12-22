import { expect } from 'chai';
import { Interface, ZeroAddress, ZeroHash, getAddress, id } from 'ethers';
import {
  FACTORY_OPERATION_KINDS,
  buildOperationArtifact,
  describeFactoryCall,
  encodeFactoryOperation,
  parseExpectedSpender,
  timelockOperationState,
} from '../utils/governance-operations';
import { buildTimelockPayloads, hashOperation, parseOperation } from '../utils/governance';

const factoryAbi = new Interface([
  'function approveImplementation(address implementation, uint64 version)',
  'function setProxyUpgradeTarget(address proxy, address target)',
]);

describe('governance factory operation encoder', function () {
  const factory = '0x3000000000000000000000000000000000000003';
  const node = '0xCafac3dD18aC6c6e92c921884f9E4176737C052c';
  const implementation = '0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9';

  it('encodes canary-set / clear / upgrade', function () {
    const setOp = encodeFactoryOperation({
      kind: 'canary-set',
      factory,
      node,
      implementation,
      delay: 172800,
      salt: id('test-set'),
    });
    expect(setOp.target).to.equal(factory);
    expect(setOp.data.startsWith('0x')).to.equal(true);
    expect(setOp.data.length).to.be.greaterThan(10);

    const clearOp = encodeFactoryOperation({
      kind: 'canary-clear',
      factory,
      node,
      delay: '60',
      salt: id('test-clear'),
    });
    expect(clearOp.data).to.not.equal(setOp.data);

    const upgradeOp = encodeFactoryOperation({
      kind: 'canary-upgrade',
      factory,
      node,
      delay: 60,
      salt: id('test-upgrade'),
    });
    expect(hashOperation(upgradeOp)).to.equal(
      buildTimelockPayloads(upgradeOp).operationId
    );
  });

  it('encodes fleet template and batch upgrade', function () {
    const template = encodeFactoryOperation({
      kind: 'set-template',
      factory,
      implementation,
      delay: 172800,
      predecessor: ZeroHash,
      salt: id('test-template'),
    });
    const batch = encodeFactoryOperation({
      kind: 'batch-upgrade-all',
      factory,
      delay: 172800,
      salt: id('test-batch'),
    });
    expect(template.data).to.not.equal(batch.data);
    expect(buildTimelockPayloads(template).cancel).to.match(/^0x/);
  });

  it('should encode approveImplementation calldata when kind is approve-implementation', function () {
    const approveOp = encodeFactoryOperation({
      kind: 'approve-implementation',
      factory,
      implementation,
      implementationVersion: '2',
      delay: 172800,
      salt: id('test-approve'),
    });

    expect(approveOp.target).to.equal(factory);
    const decoded = factoryAbi.decodeFunctionData('approveImplementation', approveOp.data);
    expect(decoded[0]).to.equal(getAddress(implementation));
    expect(decoded[1]).to.equal(2n);
  });

  it('should produce the same calldata for string and number versions', function () {
    const base = { kind: 'approve-implementation' as const, factory, implementation, delay: 60, salt: id('v') };
    expect(encodeFactoryOperation({ ...base, implementationVersion: 3 }).data).to.equal(
      encodeFactoryOperation({ ...base, implementationVersion: '3' }).data
    );
  });

  it('should chain canary-set after approve-implementation via predecessor', function () {
    const approveOp = encodeFactoryOperation({
      kind: 'approve-implementation',
      factory,
      implementation,
      implementationVersion: 2,
      delay: 172800,
      salt: id('chain-approve'),
    });
    const setOp = encodeFactoryOperation({
      kind: 'canary-set',
      factory,
      node,
      implementation,
      delay: 172800,
      predecessor: hashOperation(approveOp),
      salt: id('chain-set'),
    });

    expect(setOp.predecessor).to.equal(buildTimelockPayloads(approveOp).operationId);
    const decoded = factoryAbi.decodeFunctionData('setProxyUpgradeTarget', setOp.data);
    expect(decoded[0]).to.equal(getAddress(node));
    expect(decoded[1]).to.equal(getAddress(implementation));
  });

  it('should reject approve-implementation when version is missing, zero, non-integer or above uint64', function () {
    const base = { kind: 'approve-implementation' as const, factory, implementation, delay: 1 };
    for (const implementationVersion of [undefined, 0, '0', '-1', '1.5', 'abc', (2n ** 64n).toString()]) {
      expect(() => encodeFactoryOperation({ ...base, implementationVersion })).to.throw(
        'implementationVersion must be an unsigned integer'
      );
    }
    expect(() =>
      encodeFactoryOperation({ ...base, implementationVersion: (2n ** 64n - 1n).toString() })
    ).to.not.throw();
  });

  it('should reject approve-implementation when implementation is missing or zero', function () {
    const base = { kind: 'approve-implementation' as const, factory, implementationVersion: 2, delay: 1 };
    expect(() => encodeFactoryOperation(base)).to.throw('implementation must be a valid address');
    expect(() =>
      encodeFactoryOperation({ ...base, implementation: '0x0000000000000000000000000000000000000000' })
    ).to.throw('implementation must not be the zero address');
  });

  it('rejects missing node for canary kinds', function () {
    expect(() =>
      encodeFactoryOperation({
        kind: 'canary-upgrade',
        factory,
        delay: 1,
      })
    ).to.throw('node must be a valid address');
  });

  describe('initializer-carrying upgrades', function () {
    const upgradeCalls = new Interface([
      'function upgradeSpender(address proxy)',
      'function upgradeSpenderWithData(address proxy, bytes data)',
      'function upgradeSpendersPage(uint256 cursor, uint256 pageSize, bytes data)',
    ]);
    const initializeV3 = new Interface(['function initializeV3()']).encodeFunctionData('initializeV3', []);

    it('should encode upgradeSpenderWithData when canary-upgrade names an initializer', function () {
      const operation = encodeFactoryOperation({
        kind: 'canary-upgrade', factory, node, delay: 60, initializer: 'initializeV3', salt: id('c'),
      });

      const call = upgradeCalls.parseTransaction({ data: operation.data });
      expect(call?.name).to.equal('upgradeSpenderWithData');
      expect(call?.args[0]).to.equal(getAddress(node));
      expect(call?.args[1]).to.equal(initializeV3);
    });

    it('should keep plain upgradeSpender when the initializer is omitted or none', function () {
      const plain = encodeFactoryOperation({ kind: 'canary-upgrade', factory, node, delay: 60, salt: id('p') });
      const none = encodeFactoryOperation({
        kind: 'canary-upgrade', factory, node, delay: 60, initializer: 'none', salt: id('p'),
      });

      expect(upgradeCalls.parseTransaction({ data: plain.data })?.name).to.equal('upgradeSpender');
      expect(none.data).to.equal(plain.data);
    });

    it('should encode upgradeSpendersPage with cursor, page size and initializer data', function () {
      const operation = encodeFactoryOperation({
        kind: 'upgrade-page', factory, delay: 60, cursor: 10, pageSize: 25, initializer: 'initializeV3', salt: id('u'),
      });

      const call = upgradeCalls.parseTransaction({ data: operation.data });
      expect(call?.name).to.equal('upgradeSpendersPage');
      expect(call?.args.map(String)).to.deep.equal(['10', '25', initializeV3]);
      expect(buildOperationArtifact(operation).notes.some(note => note.includes('initializeV2/initializeV3')))
        .to.equal(true);
    });

    it('should reject unknown initializers and missing or invalid page bounds', function () {
      expect(() => encodeFactoryOperation({
        kind: 'canary-upgrade', factory, node, delay: 60, initializer: 'initialize',
      })).to.throw('initializer must be one of initializeV2, initializeV3 or none');
      expect(() => encodeFactoryOperation({ kind: 'upgrade-page', factory, delay: 60, pageSize: 5 }))
        .to.throw('cursor must be an integer >= 0');
      expect(() => encodeFactoryOperation({ kind: 'upgrade-page', factory, delay: 60, cursor: 0, pageSize: 0 }))
        .to.throw('pageSize must be an integer >= 1');
      expect(() => encodeFactoryOperation({ kind: 'upgrade-page', factory, delay: 60, cursor: 1.5, pageSize: 5 }))
        .to.throw('cursor must be an integer >= 0');
    });
  });
});

describe('governance operation artifact', function () {
  const factory = '0x3000000000000000000000000000000000000003';
  const node = '0xCafac3dD18aC6c6e92c921884f9E4176737C052c';
  const implementation = '0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9';

  it('should carry the Timelock operationId and round-trip through parseOperation', function () {
    const operation = encodeFactoryOperation({
      kind: 'canary-set', factory, node, implementation, delay: 600, salt: id('artifact'),
    });
    const artifact = buildOperationArtifact(operation);

    expect(artifact.operationId).to.equal(buildTimelockPayloads(operation).operationId);
    expect(hashOperation(parseOperation(JSON.parse(JSON.stringify(artifact)), 600))).to.equal(artifact.operationId);
  });

  it('should add the downgrade note only for upgrade kinds', function () {
    const upgrade = buildOperationArtifact(
      encodeFactoryOperation({ kind: 'batch-upgrade-all', factory, delay: 600, salt: id('a') })
    );
    const config = buildOperationArtifact(
      encodeFactoryOperation({ kind: 'set-template', factory, implementation, delay: 600, salt: id('b') })
    );

    expect(upgrade.notes.some(note => note.includes('ALLOW_DOWNGRADE'))).to.equal(true);
    expect(config.notes.some(note => note.includes('ALLOW_DOWNGRADE'))).to.equal(false);
  });

  it('should describe Factory calldata as name(args)', function () {
    const operation = encodeFactoryOperation({
      kind: 'approve-implementation', factory, implementation, implementationVersion: 3, delay: 600,
    });

    expect(describeFactoryCall(operation.data)).to.equal(`approveImplementation(${getAddress(implementation)}, 3)`);
  });

  it('should reject calldata that is not a Factory call', function () {
    expect(() => describeFactoryCall('0xdeadbeef')).to.throw('Unknown Factory calldata 0xdeadbeef');
  });
});

describe('create-spender operation', function () {
  const factory = '0x3000000000000000000000000000000000000003';
  const owner = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8';
  const expectedSpender = {
    owner,
    address: '0xCafac3dD18aC6c6e92c921884f9E4176737C052c',
    ownerNonce: '1',
    template: '0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9',
  };

  it('should encode createSpender(owner) and require a non-zero owner', function () {
    const operation = encodeFactoryOperation({ kind: 'create-spender', factory, owner, delay: 600, salt: id('c') });

    expect(operation.kind).to.equal('create-spender');
    expect(describeFactoryCall(operation.data)).to.equal(`createSpender(${owner})`);
    expect(FACTORY_OPERATION_KINDS).to.include('create-spender');
    expect(() => encodeFactoryOperation({ kind: 'create-spender', factory, delay: 600 }))
      .to.throw('owner must be a valid address');
    expect(() => encodeFactoryOperation({ kind: 'create-spender', factory, owner: ZeroAddress, delay: 600 }))
      .to.throw('owner must not be the zero address');
  });

  it('should record expectedSpender without changing the operationId', function () {
    const operation = encodeFactoryOperation({ kind: 'create-spender', factory, owner, delay: 600, salt: id('c') });
    const artifact = buildOperationArtifact(operation, { expectedSpender });
    const roundTripped: unknown = JSON.parse(JSON.stringify(artifact));

    expect(artifact.operationId).to.equal(buildOperationArtifact(operation).operationId);
    expect(hashOperation(parseOperation(roundTripped, 600))).to.equal(artifact.operationId);
    expect(parseExpectedSpender(roundTripped)).to.deep.equal(expectedSpender);
    expect(artifact.notes.some(note => note.includes('CREATE2'))).to.equal(true);
    expect(buildOperationArtifact(operation)).to.not.have.property('expectedSpender');
  });

  it('should return undefined when no expectedSpender is recorded', function () {
    expect(parseExpectedSpender({ data: '0x' })).to.equal(undefined);
    expect(parseExpectedSpender(null)).to.equal(undefined);
  });

  it('should reject a malformed expectedSpender instead of skipping the check', function () {
    expect(() => parseExpectedSpender({ expectedSpender: 'x' }))
      .to.throw('operation.expectedSpender must be an object');
    expect(() => parseExpectedSpender({ expectedSpender: { ...expectedSpender, ownerNonce: 1 } }))
      .to.throw('ownerNonce must be an unsigned decimal integer');
    expect(() => parseExpectedSpender({ expectedSpender: { ...expectedSpender, address: '0x1234' } }))
      .to.throw('operation.expectedSpender.address must be a valid address');
    expect(() => parseExpectedSpender({ expectedSpender: { ...expectedSpender, owner: ZeroAddress } }))
      .to.throw('operation.expectedSpender.owner must not be the zero address');
  });

  it('should checksum addresses read from the artifact', function () {
    const parsed = parseExpectedSpender({
      expectedSpender: { ...expectedSpender, address: expectedSpender.address.toLowerCase() },
    });

    expect(parsed?.address).to.equal(getAddress(expectedSpender.address));
  });
});

describe('timelockOperationState', function () {
  const now = 1_000n;

  it('should report unset when the operation was never scheduled', function () {
    expect(timelockOperationState(0n, now)).to.deep.equal({ state: 'unset' });
  });

  it('should report done when the Timelock marks the operation executed', function () {
    expect(timelockOperationState(1n, now)).to.deep.equal({ state: 'done' });
  });

  it('should report waiting with remaining seconds before minDelay elapses', function () {
    expect(timelockOperationState(1_600n, now)).to.deep.equal({
      state: 'waiting',
      readyAt: 1_600n,
      secondsRemaining: 600n,
    });
  });

  it('should report ready once the block timestamp reaches readyAt', function () {
    expect(timelockOperationState(now, now)).to.deep.equal({ state: 'ready', readyAt: now });
    expect(timelockOperationState(900n, now)).to.deep.equal({ state: 'ready', readyAt: 900n });
  });
});
