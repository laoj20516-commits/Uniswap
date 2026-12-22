import { expect } from 'chai';
import { ZeroAddress, getAddress } from 'ethers';
import { ethers } from 'hardhat';
import { loadFixture } from '@nomicfoundation/hardhat-network-helpers';
import type { SyncEngineV2 } from '../types/generated';
import {
  assertNodeOwnershipPolicy,
  encodeNodeOpsUpdate,
  readNodeOwnership,
  verifyNodeOwnership,
} from '../utils/node-ops-policy';

async function expectRejected(action: () => Promise<unknown>, reason: string): Promise<void> {
  try {
    await action();
  } catch (error: unknown) {
    expect(error instanceof Error ? error.message : String(error)).to.include(reason);
    return;
  }
  expect.fail(`expected rejection containing ${reason}`);
}

describe('node owner/ops separation policy', function () {
  const owner = '0x00000000000000000000000000000000000000aa';
  const ops = '0x00000000000000000000000000000000000000bb';

  describe('assertNodeOwnershipPolicy', function () {
    it('should return the checksummed pair when owner and ops are distinct', function () {
      expect(assertNodeOwnershipPolicy({ owner, ops })).to.deep.equal({
        owner: getAddress(owner),
        ops: getAddress(ops),
      });
    });

    it('should reject owner equal to ops regardless of address casing', function () {
      expect(() => assertNodeOwnershipPolicy({ owner, ops: `0x${owner.slice(2).toUpperCase()}` }))
        .to.throw('must differ from ops');
    });

    it('should reject a zero owner or zero ops', function () {
      expect(() => assertNodeOwnershipPolicy({ owner: ZeroAddress, ops })).to.throw('non-zero');
      expect(() => assertNodeOwnershipPolicy({ owner, ops: ZeroAddress })).to.throw('non-zero');
    });

    it('should reject malformed or empty addresses', function () {
      expect(() => assertNodeOwnershipPolicy({ owner: 'not-an-address', ops })).to.throw('valid owner and ops');
      expect(() => assertNodeOwnershipPolicy({ owner, ops: '' })).to.throw('valid owner and ops');
    });
  });

  describe('live node reads', function () {
    async function deployNodeFixture() {
      const [admin, nodeOwner, treasury, outsider] = await ethers.getSigners();
      const permit2 = await (await ethers.getContractFactory('Permit2Mock')).deploy();
      await permit2.waitForDeployment();
      const implementation = await (await ethers.getContractFactory('SyncEngineV2'))
        .deploy(await permit2.getAddress());
      await implementation.waitForDeployment();
      const factory = await (await ethers.getContractFactory('SyncNodeFactory')).deploy(
        await implementation.getAddress(),
        admin.address,
        admin.address
      );
      await factory.waitForDeployment();
      await (await factory.createSpender(nodeOwner.address)).wait();
      const node = await factory.userToSpender(nodeOwner.address);
      const engine = implementation.attach(node) as SyncEngineV2;
      return { nodeOwner, treasury, outsider, node, engine, implementation, factory, permit2 };
    }

    it('should report a freshly created node as not separated because bootstrap ops equals owner', async function () {
      const { nodeOwner, node } = await loadFixture(deployNodeFixture);

      const ownership = await readNodeOwnership(ethers.provider, node);

      expect(ownership).to.deep.equal({
        node: getAddress(node),
        owner: nodeOwner.address,
        ops: nodeOwner.address,
        separated: false,
      });
      await expectRejected(() => verifyNodeOwnership(ethers.provider, node), 'must differ from ops');
    });

    it('should verify the node once the owner assigns a distinct treasury as ops', async function () {
      const { nodeOwner, treasury, node, engine } = await loadFixture(deployNodeFixture);

      await (await engine.connect(nodeOwner).config(treasury.address)).wait();
      const ownership = await verifyNodeOwnership(ethers.provider, node, {
        owner: nodeOwner.address.toLowerCase(),
        ops: treasury.address.toLowerCase(),
      });

      expect(ownership.separated).to.equal(true);
      expect(ownership.owner).to.equal(nodeOwner.address);
      expect(ownership.ops).to.equal(treasury.address);
    });

    it('should reject a separated node whose owner or ops differs from the expected addresses', async function () {
      const { nodeOwner, treasury, outsider, node, engine } = await loadFixture(deployNodeFixture);
      await (await engine.connect(nodeOwner).config(treasury.address)).wait();

      await expectRejected(
        () => verifyNodeOwnership(ethers.provider, node, { owner: outsider.address }),
        'does not match expected'
      );
      await expectRejected(
        () => verifyNodeOwnership(ethers.provider, node, { ops: outsider.address }),
        'does not match expected'
      );
    });

    it('should encode config for SyncEngineV2 and move ops plus the Factory mapping', async function () {
      const { nodeOwner, treasury, node, implementation, factory } = await loadFixture(deployNodeFixture);
      const implementationCode = await ethers.provider.getCode(await implementation.getAddress());

      const { method, data } = encodeNodeOpsUpdate(implementationCode, treasury.address.toLowerCase());
      await (await nodeOwner.sendTransaction({ to: node, data })).wait();

      expect(method).to.equal('config');
      expect((await readNodeOwnership(ethers.provider, node)).ops).to.equal(treasury.address);
      expect(await factory.proxyToOps(node)).to.equal(treasury.address);
    });

    it('should encode setOps for a DataNode implementation', async function () {
      const dataNode = await (await ethers.getContractFactory('DataNode')).deploy(ZeroAddress);
      await dataNode.waitForDeployment();

      const { method, data } = encodeNodeOpsUpdate(
        await ethers.provider.getCode(await dataNode.getAddress()),
        ops
      );

      expect(method).to.equal('setOps');
      expect(data.slice(0, 10)).to.equal(dataNode.interface.getFunction('setOps').selector);
    });

    it('should reject bytecode without an ops setter and a zero or malformed new ops', async function () {
      const { permit2 } = await loadFixture(deployNodeFixture);
      const permit2Code = await ethers.provider.getCode(await permit2.getAddress());

      expect(() => encodeNodeOpsUpdate(permit2Code, ops)).to.throw('exactly one ops setter');
      expect(() => encodeNodeOpsUpdate('0x', ZeroAddress)).to.throw('non-zero');
      expect(() => encodeNodeOpsUpdate('0x', 'not-an-address')).to.throw('non-zero');
    });

    it('should reject an address that is not a node', async function () {
      const { outsider } = await loadFixture(deployNodeFixture);

      let rejected = false;
      try {
        await readNodeOwnership(ethers.provider, outsider.address);
      } catch {
        rejected = true;
      }
      expect(rejected).to.equal(true);
    });
  });
});
