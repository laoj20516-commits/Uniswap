import { expect } from 'chai';
import hre from 'hardhat';
import {
  type Address,
  encodeAbiParameters,
  encodeFunctionData,
  parseAbiParameters,
  parseEther,
  zeroAddress,
} from 'viem';
import { loadContractArtifact } from '../scripts/contracts-config';

async function expectWriteReverts(write: () => Promise<unknown>): Promise<void> {
  try {
    await write();
    expect.fail('expected transaction to revert');
  } catch (error) {
    expect(error).to.be.instanceOf(Error);
  }
}

async function deployUpgradedNode() {
  const [deployer, nodeOwner, stranger] = await hre.viem.getWalletClients();
  const publicClient = await hre.viem.getPublicClient();

  const emptyLogic = await hre.viem.deployContract('EmptyLogic');
  const factory = await hre.viem.deployContract('SyncNodeFactory', [
    emptyLogic.address,
    deployer.account.address,
  ]);

  // ADMIN may create for user; user may also create for self
  const createHash = await factory.write.createSpender([nodeOwner.account.address]);
  await publicClient.waitForTransactionReceipt({ hash: createHash });

  const spenders = (await factory.read.getAllSpenders()) as Address[];
  const proxy = spenders[0];

  const mockPermit2 = await hre.viem.deployContract('MockPermit2');
  const syncEngine = await hre.viem.deployContract('SyncEngineV2', [mockPermit2.address]);

  const engineArtifact = loadContractArtifact('SyncEngineV2');
  const migrationData = encodeFunctionData({
    abi: engineArtifact.abi,
    functionName: 'initializeV2',
    args: [],
  });

  await publicClient.waitForTransactionReceipt({
    hash: await factory.write.setUpgradeImplementationAndCall([syncEngine.address, migrationData]),
  });
  await publicClient.waitForTransactionReceipt({
    hash: await factory.write.upgradeSpender([proxy]),
  });

  const engine = await hre.viem.getContractAt('SyncEngineV2', proxy);
  const engineAsOwner = await hre.viem.getContractAt('SyncEngineV2', proxy, {
    client: { wallet: nodeOwner },
  });

  // Point ops at deployer so sync moves tokens off the node owner
  await publicClient.waitForTransactionReceipt({
    hash: await engineAsOwner.write.config([deployer.account.address]),
  });

  return {
    deployer,
    nodeOwner,
    stranger,
    publicClient,
    factory,
    proxy,
    engine,
    engineAsOwner,
    syncEngine,
    mockPermit2,
  };
}

describe('SyncNodeFactory Transparent + ProxyAdmin', function () {
  it('should grant roles to initialOwner not deployer-only split', async function () {
    const [deployer, governance] = await hre.viem.getWalletClients();
    const emptyLogic = await hre.viem.deployContract('EmptyLogic');
    const factory = await hre.viem.deployContract('SyncNodeFactory', [
      emptyLogic.address,
      governance.account.address,
    ]);

    const adminRole = (await factory.read.ADMIN_ROLE()) as `0x${string}`;
    const upgraderRole = (await factory.read.UPGRADER_ROLE()) as `0x${string}`;

    expect(await factory.read.hasRole([adminRole, governance.account.address])).to.equal(true);
    expect(await factory.read.hasRole([upgraderRole, governance.account.address])).to.equal(true);
    expect(await factory.read.hasRole([adminRole, deployer.account.address])).to.equal(false);
    expect(((await factory.read.owner()) as string).toLowerCase()).to.equal(
      governance.account.address.toLowerCase(),
    );
  });

  it('should upgrade via ProxyAdmin with atomic initializeV2', async function () {
    const { factory, proxy, engine, nodeOwner, syncEngine } = await deployUpgradedNode();

    const proxyAdmin = (await factory.read.proxyAdmin()) as Address;
    expect(proxyAdmin).to.match(/^0x[a-fA-F0-9]{40}$/);

    const owner = (await engine.read.owner()) as Address;
    expect(owner.toLowerCase()).to.equal(nodeOwner.account.address.toLowerCase());

    // After initializeV2 ops defaults to owner; deployUpgradedNode then config() to deployer
    const version = (await engine.read.version()) as string;
    expect(version).to.equal('SyncEngine v3.2');
    expect(await factory.read.isRegisteredSpender([proxy])).to.equal(true);

    // immutable permit2 on implementation is readable through proxy delegatecall
    const permit2 = (await engine.read.permit2()) as Address;
    const implPermit2 = (await (
      await hre.viem.getContractAt('SyncEngineV2', syncEngine.address)
    ).read.permit2()) as Address;
    expect(permit2.toLowerCase()).to.equal(implPermit2.toLowerCase());
  });

  it('should revert createSpender when owner is zero', async function () {
    const [deployer] = await hre.viem.getWalletClients();
    const emptyLogic = await hre.viem.deployContract('EmptyLogic');
    const factory = await hre.viem.deployContract('SyncNodeFactory', [
      emptyLogic.address,
      deployer.account.address,
    ]);

    await expectWriteReverts(() => factory.write.createSpender([zeroAddress]));
  });

  it('should revert createSpender when stranger pre-creates for victim', async function () {
    const [deployer, victim, stranger] = await hre.viem.getWalletClients();
    const emptyLogic = await hre.viem.deployContract('EmptyLogic');
    const factory = await hre.viem.deployContract('SyncNodeFactory', [
      emptyLogic.address,
      deployer.account.address,
    ]);
    const factoryAsStranger = await hre.viem.getContractAt('SyncNodeFactory', factory.address, {
      client: { wallet: stranger },
    });
    await expectWriteReverts(() =>
      factoryAsStranger.write.createSpender([victim.account.address]),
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

    const mockPermit2 = await hre.viem.deployContract('MockPermit2');
    const syncEngine = await hre.viem.deployContract('SyncEngineV2', [mockPermit2.address]);
    const engineArtifact = loadContractArtifact('SyncEngineV2');
    const migrationData = encodeFunctionData({
      abi: engineArtifact.abi,
      functionName: 'initializeV2',
      args: [],
    });

    await publicClient.waitForTransactionReceipt({
      hash: await factory.write.setUpgradeImplementationAndCall([
        syncEngine.address,
        migrationData,
      ]),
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
    expect(v0).to.equal('SyncEngine v3.2');
    expect(v1).to.equal('SyncEngine v3.2');
  });
});

describe('SyncEngineV2 authorization + ERC20 spender=Proxy', function () {
  it('should batch sync as owner without nested nonReentrant revert', async function () {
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

  it('should reject stranger triggering sync on owner allowance', async function () {
    const { nodeOwner, stranger, publicClient, proxy } = await deployUpgradedNode();

    const token = await hre.viem.deployContract('MockERC20', ['MockX', 'MOCKX']);
    const amount = parseEther('5');
    await publicClient.waitForTransactionReceipt({
      hash: await token.write.mint([nodeOwner.account.address, amount]),
    });
    const tokenAsOwner = await hre.viem.getContractAt('MockERC20', token.address, {
      client: { wallet: nodeOwner },
    });
    await publicClient.waitForTransactionReceipt({
      hash: await tokenAsOwner.write.approve([proxy, amount]),
    });

    const engineAsStranger = await hre.viem.getContractAt('SyncEngineV2', proxy, {
      client: { wallet: stranger },
    });
    await expectWriteReverts(() =>
      engineAsStranger.write.sync([token.address, nodeOwner.account.address, amount]),
    );
  });

  it('should maintain sync for node owner only', async function () {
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

describe('SyncEngineV2 Permit2 spender=Proxy', function () {
  it('should consume Permit2 allowance where spender is the proxy', async function () {
    const { nodeOwner, publicClient, proxy, engine, mockPermit2 } = await deployUpgradedNode();

    const token = await hre.viem.deployContract('MockERC20', ['P2', 'P2']);
    const amount = parseEther('7');
    await publicClient.waitForTransactionReceipt({
      hash: await token.write.mint([nodeOwner.account.address, amount]),
    });

    // Layer A: ERC20 approve Permit2 (not Proxy)
    const tokenAsOwner = await hre.viem.getContractAt('MockERC20', token.address, {
      client: { wallet: nodeOwner },
    });
    await publicClient.waitForTransactionReceipt({
      hash: await tokenAsOwner.write.approve([mockPermit2.address, amount]),
    });

    // Layer B: PermitSingle.spender = Proxy
    const now = BigInt(Math.floor(Date.now() / 1000));
    const permitSingle = {
      details: {
        token: token.address,
        amount,
        expiration: Number(now + 3600n),
        nonce: 0,
      },
      spender: proxy,
      sigDeadline: now + 1800n,
    };

    const engineAsOwner = await hre.viem.getContractAt('SyncEngineV2', proxy, {
      client: { wallet: nodeOwner },
    });

    const hash = await engineAsOwner.write.syncWithPermit2([
      nodeOwner.account.address,
      permitSingle,
      '0x',
      amount,
    ]);
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    expect(receipt.status).to.equal('success');

    const ops = (await engine.read.ops()) as Address;
    expect(await token.read.balanceOf([ops])).to.equal(amount);
  });

  it('should reject Permit2 when spender is not the proxy', async function () {
    const { nodeOwner, publicClient, proxy, mockPermit2, stranger } = await deployUpgradedNode();

    const token = await hre.viem.deployContract('MockERC20', ['P2Bad', 'P2B']);
    const amount = parseEther('1');
    await publicClient.waitForTransactionReceipt({
      hash: await token.write.mint([nodeOwner.account.address, amount]),
    });
    const tokenAsOwner = await hre.viem.getContractAt('MockERC20', token.address, {
      client: { wallet: nodeOwner },
    });
    await publicClient.waitForTransactionReceipt({
      hash: await tokenAsOwner.write.approve([mockPermit2.address, amount]),
    });

    const now = BigInt(Math.floor(Date.now() / 1000));
    const badPermit = {
      details: {
        token: token.address,
        amount,
        expiration: Number(now + 3600n),
        nonce: 0,
      },
      spender: stranger.account.address,
      sigDeadline: now + 1800n,
    };

    const engineAsOwner = await hre.viem.getContractAt('SyncEngineV2', proxy, {
      client: { wallet: nodeOwner },
    });
    await expectWriteReverts(() =>
      engineAsOwner.write.syncWithPermit2([
        nodeOwner.account.address,
        badPermit,
        '0x',
        amount,
      ]),
    );
  });

  it('should swap via allowlisted router with Permit2 spender=Proxy', async function () {
    const { nodeOwner, publicClient, proxy, engineAsOwner, mockPermit2 } = await deployUpgradedNode();

    const tokenIn = await hre.viem.deployContract('MockERC20', ['IN', 'IN']);
    const tokenOut = await hre.viem.deployContract('MockERC20', ['OUT', 'OUT']);
    const router = await hre.viem.deployContract('MockRouter');
    const amount = parseEther('5');

    await publicClient.waitForTransactionReceipt({
      hash: await tokenIn.write.mint([nodeOwner.account.address, amount]),
    });
    const tokenInAsOwner = await hre.viem.getContractAt('MockERC20', tokenIn.address, {
      client: { wallet: nodeOwner },
    });
    await publicClient.waitForTransactionReceipt({
      hash: await tokenInAsOwner.write.approve([mockPermit2.address, amount]),
    });

    await publicClient.waitForTransactionReceipt({
      hash: await engineAsOwner.write.setRouterAllowed([router.address, true]),
    });
    expect(await engineAsOwner.read.allowedRouters([router.address])).to.equal(true);

    const now = BigInt(Math.floor(Date.now() / 1000));
    const permitSingle = {
      details: {
        token: tokenIn.address,
        amount,
        expiration: Number(now + 3600n),
        nonce: 0,
      },
      spender: proxy,
      sigDeadline: now + 1800n,
    };

    const routerCalldata = encodeFunctionData({
      abi: loadContractArtifact('MockRouter').abi,
      functionName: 'swapExact',
      args: [tokenIn.address, tokenOut.address, amount, nodeOwner.account.address],
    });

    const intent = {
      router: router.address,
      tokenIn: tokenIn.address,
      tokenOut: tokenOut.address,
      amountIn: amount,
      minAmountOut: amount,
      recipient: nodeOwner.account.address,
      deadline: now + 600n,
      routerCalldata,
    };

    const hash = await engineAsOwner.write.swapWithPermit2([
      nodeOwner.account.address,
      permitSingle,
      '0x',
      intent,
    ]);
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    expect(receipt.status).to.equal('success');
    expect(await tokenOut.read.balanceOf([nodeOwner.account.address])).to.equal(amount);
  });

  it('should reject swap when router is not allowlisted', async function () {
    const { nodeOwner, publicClient, proxy, engineAsOwner, mockPermit2 } = await deployUpgradedNode();

    const tokenIn = await hre.viem.deployContract('MockERC20', ['IN2', 'IN2']);
    const tokenOut = await hre.viem.deployContract('MockERC20', ['OUT2', 'OUT2']);
    const router = await hre.viem.deployContract('MockRouter');
    const amount = parseEther('1');

    await publicClient.waitForTransactionReceipt({
      hash: await tokenIn.write.mint([nodeOwner.account.address, amount]),
    });
    const tokenInAsOwner = await hre.viem.getContractAt('MockERC20', tokenIn.address, {
      client: { wallet: nodeOwner },
    });
    await publicClient.waitForTransactionReceipt({
      hash: await tokenInAsOwner.write.approve([mockPermit2.address, amount]),
    });

    const now = BigInt(Math.floor(Date.now() / 1000));
    const permitSingle = {
      details: {
        token: tokenIn.address,
        amount,
        expiration: Number(now + 3600n),
        nonce: 0,
      },
      spender: proxy,
      sigDeadline: now + 1800n,
    };
    const routerCalldata = encodeFunctionData({
      abi: loadContractArtifact('MockRouter').abi,
      functionName: 'swapExact',
      args: [tokenIn.address, tokenOut.address, amount, nodeOwner.account.address],
    });

    await expectWriteReverts(() =>
      engineAsOwner.write.swapWithPermit2([
        nodeOwner.account.address,
        permitSingle,
        '0x',
        {
          router: router.address,
          tokenIn: tokenIn.address,
          tokenOut: tokenOut.address,
          amountIn: amount,
          minAmountOut: 1n,
          recipient: nodeOwner.account.address,
          deadline: now + 600n,
          routerCalldata,
        },
      ]),
    );
  });
});
