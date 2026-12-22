import { expect } from 'chai';
import { Wallet, getAddress, id } from 'ethers';
import { ethers } from 'hardhat';
import { loadFixture } from '@nomicfoundation/hardhat-network-helpers';
import {
  PREDICT_SPENDER_ADDRESS_SELECTOR,
  assertCreateSpenderReceipt,
  assertCreatedSpenderMatchesPrediction,
  checkCreateSpenderOperation,
  createSpenderOwnerOfCall,
  createdSpendersFromLogs,
  factorySupportsSpenderPrediction,
  predictNextSpenderAddress,
  readCreateSpenderPrediction,
} from '../scripts/ops/spender-address-prediction';
import { encodeFactoryOperation, type ScheduledSpender } from '../utils/governance-operations';

async function expectRejectedWith(action: () => Promise<unknown>, message: string): Promise<void> {
  try {
    await action();
    expect.fail(`expected rejection including: ${message}`);
  } catch (error: unknown) {
    expect(error instanceof Error ? error.message : String(error)).to.include(message);
  }
}

describe('spender address prediction (createNode pre-flight)', function () {
  async function fixture() {
    const [admin, owner] = await ethers.getSigners();
    const empty = await ethers.deployContract('EmptyLogic');
    const factory = await ethers.deployContract('SyncNodeFactory', [
      await empty.getAddress(),
      admin.address,
      admin.address,
    ]);
    return { admin, owner, empty, factory, factoryAddress: await factory.getAddress() };
  }

  const getCode = (address: string): Promise<string> => ethers.provider.getCode(address);

  it('should match the selector solc dispatches with PUSH4', function () {
    expect(PREDICT_SPENDER_ADDRESS_SELECTOR).to.equal('0xfe4f5964');
    expect(factorySupportsSpenderPrediction('0x60806040')).to.equal(false);
    expect(factorySupportsSpenderPrediction(undefined)).to.equal(false);
    expect(factorySupportsSpenderPrediction('0x')).to.equal(false);
  });

  it('should predict before createSpender and match the deployed node', async function () {
    const { owner, factory, factoryAddress } = await loadFixture(fixture);

    const prediction = await predictNextSpenderAddress({
      factory: factoryAddress,
      getCode,
      predict: () => factory.predictSpenderAddress(owner.address),
    });
    if (!prediction.supported) expect.fail(prediction.reason);
    expect(await getCode(prediction.address)).to.equal('0x');

    await (await factory.createSpender(owner.address)).wait();
    const created = (await factory.userToSpender(owner.address)) as string;
    expect(() => assertCreatedSpenderMatchesPrediction(prediction, created)).to.not.throw();
  });

  it('should report a pre-CREATE2 factory as unsupported without calling it', async function () {
    const { empty } = await loadFixture(fixture);
    let called = false;

    const prediction = await predictNextSpenderAddress({
      factory: await empty.getAddress(),
      getCode,
      predict: async () => {
        called = true;
        return Wallet.createRandom().address;
      },
    });
    if (prediction.supported) expect.fail('EmptyLogic must not be detected as a CREATE2 factory');
    expect(prediction.reason).to.include('pre-CREATE2');
    expect(called).to.equal(false);
    expect(() => assertCreatedSpenderMatchesPrediction(prediction, Wallet.createRandom().address))
      .to.not.throw();
  });

  it('should refuse an address with no code and surface prediction call failures', async function () {
    const { factory, factoryAddress } = await loadFixture(fixture);
    const missing = Wallet.createRandom().address;

    await expectRejectedWith(
      () => predictNextSpenderAddress({ factory: missing, getCode, predict: async () => missing }),
      `No contract code at factory ${getAddress(missing)}`
    );
    await expectRejectedWith(
      () => predictNextSpenderAddress({
        factory: factoryAddress,
        getCode,
        predict: () => factory.predictSpenderAddress(ethers.ZeroAddress),
      }),
      'Invalid owner address'
    );
  });

  it('should refuse a created node that differs from the prediction', function () {
    const predicted = Wallet.createRandom().address;
    const created = Wallet.createRandom().address;

    expect(() => assertCreatedSpenderMatchesPrediction(
      { supported: true, address: getAddress(predicted) },
      created
    )).to.throw(`Created node ${getAddress(created)} differs from predicted address ${getAddress(predicted)}`);
  });
});

describe('create-spender governance operation (CREATE2 address across the Timelock delay)', function () {
  async function fixture() {
    const [admin, owner, other] = await ethers.getSigners();
    const empty = await ethers.deployContract('EmptyLogic');
    const factory = await ethers.deployContract('SyncNodeFactory', [
      await empty.getAddress(),
      admin.address,
      admin.address,
    ]);
    const factoryAddress = await factory.getAddress();
    const operation = encodeFactoryOperation({
      kind: 'create-spender',
      factory: factoryAddress,
      owner: owner.address,
      delay: 60,
      salt: id('create-spender-test'),
    });
    const prediction = await readCreateSpenderPrediction(factoryAddress, owner.address, ethers.provider);
    if (!prediction.supported) expect.fail(prediction.reason);
    const expected: ScheduledSpender = {
      owner: prediction.owner,
      address: prediction.address,
      ownerNonce: prediction.ownerNonce,
      template: prediction.template,
    };
    return { admin, owner, other, empty, factory, factoryAddress, operation, expected };
  }

  it('should recognise only createSpender calldata', async function () {
    const { owner, operation } = await loadFixture(fixture);

    expect(createSpenderOwnerOfCall(operation.data)).to.equal(owner.address);
    expect(createSpenderOwnerOfCall('0xdeadbeef')).to.equal(undefined);
    expect(createSpenderOwnerOfCall(encodeFactoryOperation({
      kind: 'batch-upgrade-all', factory: Wallet.createRandom().address, delay: 60,
    }).data)).to.equal(undefined);
  });

  it('should read address, owner nonce and template together', async function () {
    const { owner, empty, factory, expected } = await loadFixture(fixture);

    expect(expected.address).to.equal(await factory.predictSpenderAddress(owner.address));
    expect(expected.ownerNonce).to.equal('0');
    expect(expected.template).to.equal(await empty.getAddress());
  });

  it('should pass unchanged state and match SpenderCreated after execution', async function () {
    const { owner, factory, factoryAddress, operation, expected } = await loadFixture(fixture);

    const check = await checkCreateSpenderOperation({
      factory: factoryAddress, data: operation.data, expected, provider: ethers.provider,
    });
    if (!check) expect.fail('createSpender calldata must be checked');
    const receipt = await (await factory.createSpender(owner.address)).wait();
    if (!receipt) expect.fail('missing receipt');

    expect(assertCreateSpenderReceipt(check, factoryAddress, receipt.logs)).to.equal(expected.address);
    expect(await factory.userToSpender(owner.address)).to.equal(expected.address);
  });

  it('should refuse execution once another node for the owner moved the nonce', async function () {
    const { owner, factory, factoryAddress, operation, expected } = await loadFixture(fixture);
    await (await factory.createSpender(owner.address)).wait();

    await expectRejectedWith(
      () => checkCreateSpenderOperation({
        factory: factoryAddress, data: operation.data, expected, provider: ethers.provider,
      }),
      `拒绝执行：createSpender(${owner.address}) 排期时预测地址是 ${expected.address}（owner 序号 0`
    );
  });

  it('should refuse execution once the template changed', async function () {
    const { factory, factoryAddress, operation, expected } = await loadFixture(fixture);
    const engine = await ethers.deployContract('SyncEngineV2', [ethers.ZeroAddress]);
    await (await factory.approveImplementation(await engine.getAddress(), 2)).wait();
    await (await factory.setImplementationTemplate(await engine.getAddress())).wait();

    await expectRejectedWith(
      () => checkCreateSpenderOperation({
        factory: factoryAddress, data: operation.data, expected, provider: ethers.provider,
      }),
      `模板 ${await engine.getAddress()}`
    );
  });

  it('should only print the prediction when no expectedSpender was recorded', async function () {
    const { owner, factory, factoryAddress, operation, expected } = await loadFixture(fixture);
    await (await factory.createSpender(owner.address)).wait();

    const check = await checkCreateSpenderOperation({
      factory: factoryAddress, data: operation.data, provider: ethers.provider,
    });

    if (!check?.prediction.supported) expect.fail('expected a supported prediction');
    expect(check.prediction.ownerNonce).to.equal('1');
    expect(check.prediction.address).to.not.equal(expected.address);
    expect(check).to.not.have.property('expected');
  });

  it('should reject an expectedSpender for a different owner or a non-create call', async function () {
    const { other, factoryAddress, operation, expected } = await loadFixture(fixture);

    await expectRejectedWith(
      () => checkCreateSpenderOperation({
        factory: factoryAddress,
        data: operation.data,
        expected: { ...expected, owner: other.address },
        provider: ethers.provider,
      }),
      `operation.expectedSpender.owner ${other.address} does not match`
    );
    await expectRejectedWith(
      () => checkCreateSpenderOperation({
        factory: factoryAddress, data: '0xdeadbeef', expected, provider: ethers.provider,
      }),
      'only valid on a createSpender operation'
    );
    expect(await checkCreateSpenderOperation({
      factory: factoryAddress, data: '0xdeadbeef', provider: ethers.provider,
    })).to.equal(undefined);
  });

  it('should refuse a receipt with no SpenderCreated or one for another owner', async function () {
    const { owner, other, factory, factoryAddress, operation } = await loadFixture(fixture);
    const check = await checkCreateSpenderOperation({
      factory: factoryAddress, data: operation.data, provider: ethers.provider,
    });
    if (!check) expect.fail('createSpender calldata must be checked');
    const receipt = await (await factory.createSpender(other.address)).wait();
    if (!receipt) expect.fail('missing receipt');

    expect(() => assertCreateSpenderReceipt(check, factoryAddress, receipt.logs))
      .to.throw(`Expected one SpenderCreated(${owner.address})`);
    expect(() => assertCreateSpenderReceipt(check, factoryAddress, []))
      .to.throw('got []');
    expect(createdSpendersFromLogs(Wallet.createRandom().address, receipt.logs)).to.deep.equal([]);
  });

  it('should report a pre-CREATE2 factory as unsupported and still accept its node', async function () {
    const { owner, empty } = await loadFixture(fixture);
    const legacyFactory = await empty.getAddress();
    const data = encodeFactoryOperation({
      kind: 'create-spender', factory: legacyFactory, owner: owner.address, delay: 60,
    }).data;

    const check = await checkCreateSpenderOperation({ factory: legacyFactory, data, provider: ethers.provider });

    if (!check || check.prediction.supported) expect.fail('EmptyLogic must not predict');
    expect(check.prediction.reason).to.include('pre-CREATE2');
    expect(() => assertCreatedSpenderMatchesPrediction(check.prediction, Wallet.createRandom().address))
      .to.not.throw();
  });
});
