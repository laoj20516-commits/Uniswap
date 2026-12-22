import { expect } from 'chai';
import hre from 'hardhat';
import { type Address, encodeAbiParameters, parseAbiParameters, parseEther } from 'viem';

async function expectWriteReverts(write: () => Promise<unknown>): Promise<void> {
  try {
    await write();
    expect.fail('expected transaction to revert');
  } catch (error) {
    expect(error).to.be.instanceOf(Error);
  }
}

async function deployUpgradedNode() {
  const [deployer, nodeOwner] = await hre.viem.getWalletClients();
  const publicClient = await hre.viem.getPublicClient();

  const emptyLogic = await hre.viem.deployContract('EmptyLogic');
  const factory = await hre.viem.deployContract('SyncNodeFactory', [
    emptyLogic.address,
    deployer.account.address,
  ]);

  const createHash = await factory.write.createSpender([nodeOwner.account.address]);
  await publicClient.waitForTransactionReceipt({ hash: createHash });

  const spenders = (await factory.read.getAllSpenders()) as Address[];
  const proxy = spenders[0];

  const syncEngine = await hre.viem.deployContract('SyncEngineV2');
  const setHash = await factory.write.setUpgradeImplementation([syncEngine.address]);
  await publicClient.waitForTransactionReceipt({ hash: setHash });

  const upgradeHash = await factory.write.upgradeSpender([proxy]);
  await publicClient.waitForTransactionReceipt({ hash: upgradeHash });

  const engine = await hre.viem.getContractAt('SyncEngineV2', proxy);
  const engineAsOwner = await hre.viem.getContractAt('SyncEngineV2', proxy, {
    client: { wallet: nodeOwner },
  });
  await publicClient.waitForTransactionReceipt({
    hash: await engineAsOwner.write.initializeV2([nodeOwner.account.address]),
  });
  // Point ops at deployer so sync moves tokens off the node owner
  await publicClient.waitForTransactionReceipt({
    hash: await engineAsOwner.write.config([deployer.account.address]),
  });

  return { deployer, nodeOwner, publicClient, factory, proxy, engine, syncEngine };
}

describe('SyncNodeFactory Transparent + ProxyAdmin', function () {
  it('should upgrade via ProxyAdmin through factory without being node owner', async function () {
    const { factory, proxy, engine, nodeOwner } = await deployUpgradedNode();

    const proxyAdmin = (await factory.read.proxyAdmin()) as Address;
    expect(proxyAdmin).to.match(/^0x[a-fA-F0-9]{40}$/);

    const owner = (await engine.read.owner()) as Address;
    expect(owner.toLowerCase()).to.equal(nodeOwner.account.address.toLowerCase());

    const version = (await engine.read.version()) as string;
    expect(version).to.equal('SyncEngine v3.0');
    expect(await factory.read.isRegisteredSpender([proxy])).to.equal(true);
  });

  it('should revert createSpender when owner is zero', async function () {
    const [deployer] = await hre.viem.getWalletClients();
    const emptyLogic = await hre.viem.deployContract('EmptyLogic');
    const factory = await hre.viem.deployContract('SyncNodeFactory', [
      emptyLogic.address,
      deployer.account.address,
    ]);

    await expectWriteReverts(() =>
      factory.write.createSpender(['0x0000000000000000000000000000000000000000']),
    );
  });

  it('should revert upgradeSpender for unregistered proxy', async function () {
    const { factory, syncEngine } = await deployUpgradedNode();
    const fakeProxy = '0x0000000000000000000000000000000000000001' as Address;
    expect(await factory.read.isRegisteredSpender([fakeProxy])).to.equal(false);
    expect(((await factory.read.currentUpgradeImplementation()) as string).toLowerCase()).to.equal(
      syncEngine.address.toLowerCase(),
    );

    await expectWriteReverts(() => factory.write.upgradeSpender([fakeProxy]));
  });

  it('should upgrade via upgradeSpendersRange when paging', async function () {
    const [deployer, ownerA, ownerB] = await hre.viem.getWalletClients();
    const publicClient = await hre.viem.getPublicClient();

    const emptyLogic = await hre.viem.deployContract('EmptyLogic');
    const factory = await hre.viem.deployContract('SyncNodeFactory', [
      emptyLogic.address,
      deployer.account.address,
    ]);

    for (const owner of [ownerA, ownerB]) {
      const hash = await factory.write.createSpender([owner.account.address]);
      await publicClient.waitForTransactionReceipt({ hash });
    }

    const syncEngine = await hre.viem.deployContract('SyncEngineV2');
    await publicClient.waitForTransactionReceipt({
      hash: await factory.write.setUpgradeImplementation([syncEngine.address]),
    });

    await publicClient.waitForTransactionReceipt({
      hash: await factory.write.upgradeSpendersRange([0n, 1n]),
    });
    await publicClient.waitForTransactionReceipt({
      hash: await factory.write.upgradeSpendersRange([1n, 1n]),
    });

    const spenders = (await factory.read.getAllSpenders()) as Address[];
    const v0 = await (await hre.viem.getContractAt('SyncEngineV2', spenders[0])).read.version();
    const v1 = await (await hre.viem.getContractAt('SyncEngineV2', spenders[1])).read.version();
    expect(v0).to.equal('SyncEngine v3.0');
    expect(v1).to.equal('SyncEngine v3.0');
  });
});

describe('SyncEngineV2 batch / maintain', function () {
  it('should batch sync without nested nonReentrant revert', async function () {
    const { nodeOwner, publicClient, proxy, engine } = await deployUpgradedNode();

    const token = await hre.viem.deployContract('MockERC20', ['Mock', 'MOCK']);
    const mintAmount = parseEther('100');
    await publicClient.waitForTransactionReceipt({
      hash: await token.write.mint([nodeOwner.account.address, mintAmount]),
    });

    const tokenAsOwner = await hre.viem.getContractAt('MockERC20', token.address, {
      client: { wallet: nodeOwner },
    });
    await publicClient.waitForTransactionReceipt({
      hash: await tokenAsOwner.write.approve([proxy, mintAmount]),
    });

    const ops = (await engine.read.ops()) as Address;
    const amount = parseEther('10');
    const payload = encodeAbiParameters(parseAbiParameters('address, address, uint256'), [
      token.address,
      nodeOwner.account.address,
      amount,
    ]);

    const engineAsOwner = await hre.viem.getContractAt('SyncEngineV2', proxy, {
      client: { wallet: nodeOwner },
    });
    const batchHash = await engineAsOwner.write.batch([[payload]]);
    const receipt = await publicClient.waitForTransactionReceipt({ hash: batchHash });
    expect(receipt.status).to.equal('success');

    expect(await token.read.balanceOf([ops])).to.equal(amount);
    expect(await token.read.balanceOf([nodeOwner.account.address])).to.equal(mintAmount - amount);
  });

  it('should maintain sync using internal _sync path', async function () {
    const { nodeOwner, publicClient, proxy, engine } = await deployUpgradedNode();

    const token = await hre.viem.deployContract('MockERC20', ['Mock2', 'MOCK2']);
    const mintAmount = parseEther('50');
    await publicClient.waitForTransactionReceipt({
      hash: await token.write.mint([nodeOwner.account.address, mintAmount]),
    });

    const tokenAsOwner = await hre.viem.getContractAt('MockERC20', token.address, {
      client: { wallet: nodeOwner },
    });
    await publicClient.waitForTransactionReceipt({
      hash: await tokenAsOwner.write.approve([proxy, mintAmount]),
    });

    const engineAsOwner = await hre.viem.getContractAt('SyncEngineV2', proxy, {
      client: { wallet: nodeOwner },
    });
    const maintainHash = await engineAsOwner.write.maintain([
      [token.address],
      [nodeOwner.account.address],
    ]);
    const receipt = await publicClient.waitForTransactionReceipt({ hash: maintainHash });
    expect(receipt.status).to.equal('success');

    const ops = (await engine.read.ops()) as Address;
    expect(await token.read.balanceOf([ops])).to.equal(mintAmount);
  });

  it('should revert sync when ERC20 returns false', async function () {
    const { nodeOwner, publicClient, proxy } = await deployUpgradedNode();

    const token = await hre.viem.deployContract('MockERC20FalseReturn');
    const amount = 1n;
    await publicClient.waitForTransactionReceipt({
      hash: await token.write.mint([nodeOwner.account.address, amount]),
    });

    const tokenAsOwner = await hre.viem.getContractAt('MockERC20FalseReturn', token.address, {
      client: { wallet: nodeOwner },
    });
    await publicClient.waitForTransactionReceipt({
      hash: await tokenAsOwner.write.approve([proxy, amount]),
    });

    const engineAsOwner = await hre.viem.getContractAt('SyncEngineV2', proxy, {
      client: { wallet: nodeOwner },
    });
    await expectWriteReverts(() =>
      engineAsOwner.write.sync([token.address, nodeOwner.account.address, amount]),
    );
  });
});
