import { expect } from 'chai';
import type { BaseContract, Contract, Signer } from 'ethers';
import { ethers } from 'hardhat';
import { loadFixture } from '@nomicfoundation/hardhat-network-helpers';
import type { SyncEngineV2, SyncNodeFactory } from '../types/generated';

const IMPLEMENTATION_SLOT = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';

type NodeName = 'EmptyLogic' | 'DataNode' | 'SyncEngineV2' | 'SyncEngineV3';

interface NodeImplementation {
  name: NodeName;
  deploy: () => Promise<BaseContract>;
  expectUnauthorized: (call: Promise<unknown>, node: Contract, target: string, caller: string) => Promise<void>;
}

const NODE_IMPLEMENTATIONS: NodeImplementation[] = [
  {
    name: 'EmptyLogic',
    deploy: () => ethers.deployContract('EmptyLogic'),
    expectUnauthorized: (call, node, target, caller) =>
      expect(call).to.be.revertedWithCustomError(node, 'InvalidImplementation').withArgs(target, caller),
  },
  {
    name: 'DataNode',
    deploy: () => ethers.deployContract('DataNode', [ethers.ZeroAddress]),
    expectUnauthorized: (call) => expect(call).to.be.revertedWith('Unauthorized upgrade'),
  },
  {
    name: 'SyncEngineV2',
    deploy: () => ethers.deployContract('SyncEngineV2', [ethers.ZeroAddress]),
    expectUnauthorized: (call, node) => expect(call).to.be.revertedWithCustomError(node, 'Unauthorized'),
  },
  {
    name: 'SyncEngineV3',
    deploy: () => ethers.deployContract('SyncEngineV3', [ethers.ZeroAddress]),
    expectUnauthorized: (call, node) => expect(call).to.be.revertedWithCustomError(node, 'Unauthorized'),
  },
];

async function implementationOf(proxy: string): Promise<string> {
  return ethers.getAddress(`0x${(await ethers.provider.getStorage(proxy, IMPLEMENTATION_SLOT)).slice(26)}`);
}

async function nodeAs(name: NodeName, address: string, signer?: Signer): Promise<Contract> {
  return ethers.getContractAt(name as string, address, signer);
}

describe('UUPS upgrade authorization: only SyncNodeFactory can move a node', function () {
  for (const implementation of NODE_IMPLEMENTATIONS) {
    describe(implementation.name, function () {
      async function nodeFixture() {
        const [deployer, admin, upgrader, owner, ops, outsider] = await ethers.getSigners();
        const template = await implementation.deploy();
        await template.waitForDeployment();
        const factory: SyncNodeFactory = await ethers.deployContract('SyncNodeFactory', [
          await template.getAddress(),
          admin.address,
          upgrader.address,
        ]);
        await factory.waitForDeployment();
        const target = await ethers.deployContract('SyncEngineV3', [ethers.ZeroAddress]);
        await target.waitForDeployment();

        await (await factory.connect(admin).createSpender(owner.address)).wait();
        const proxy = await factory.userToSpender(owner.address);
        if (implementation.name === 'SyncEngineV2' || implementation.name === 'SyncEngineV3') {
          const configurable: SyncEngineV2 = await ethers.getContractAt('SyncEngineV2', proxy);
          await (await configurable.connect(owner).config(ops.address)).wait();
        }
        const callers: Signer[] = [
          deployer, // Factory DEFAULT_ADMIN_ROLE
          admin, // Factory ADMIN_ROLE
          upgrader, // Factory UPGRADER_ROLE
          owner, // node owner; on DataNode/SyncEngine also node DEFAULT_ADMIN_ROLE + UPGRADER_ROLE
          ops,
          outsider,
        ];
        return {
          admin,
          upgrader,
          factory,
          templateAddress: await template.getAddress(),
          targetAddress: await target.getAddress(),
          proxy,
          callers,
        };
      }

      it('should reject a direct upgradeToAndCall from every non-Factory caller', async function () {
        const { proxy, callers, targetAddress } = await loadFixture(nodeFixture);
        const before = await implementationOf(proxy);

        for (const signer of callers) {
          const node = await nodeAs(implementation.name, proxy, signer);
          const call = node.getFunction('upgradeToAndCall')(targetAddress, '0x');
          await implementation.expectUnauthorized(call, node, targetAddress, await signer.getAddress());
        }
        expect(await implementationOf(proxy)).to.equal(before);
      });

      it('should reject upgradeToAndCall sent to the implementation itself', async function () {
        const { templateAddress, targetAddress } = await loadFixture(nodeFixture);
        const direct = await nodeAs(implementation.name, templateAddress);

        await expect(direct.getFunction('upgradeToAndCall')(targetAddress, '0x'))
          .to.be.revertedWithCustomError(direct, 'UUPSUnauthorizedCallContext');
      });

      it('should upgrade when the same move comes from the Factory', async function () {
        const { admin, upgrader, factory, proxy, targetAddress } = await loadFixture(nodeFixture);
        await (await factory.connect(admin).approveImplementation(targetAddress, 3n)).wait();
        await (await factory.connect(admin).setProxyUpgradeTarget(proxy, targetAddress)).wait();

        await expect(factory.connect(upgrader).upgradeSpender(proxy)).to.emit(factory, 'SpenderUpgraded');
        expect(await implementationOf(proxy)).to.equal(targetAddress);
      });
    });
  }
});
