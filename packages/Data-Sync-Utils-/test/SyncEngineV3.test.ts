import { expect } from 'chai';
import { parseEther } from 'ethers';
import { ethers } from 'hardhat';
import { loadFixture, time } from '@nomicfoundation/hardhat-network-helpers';
import type { Permit2Mock, SyncEngineV3, TestToken } from '../types/generated';

const UINT160_MAX = (1n << 160n) - 1n;

describe('SyncEngineV3 (Permit2 AllowanceTransfer)', function () {
  async function deployFixture() {
    const [owner, user, other, outsider] = await ethers.getSigners();

    const Permit2 = await ethers.getContractFactory('Permit2Mock');
    const permit2 = (await Permit2.deploy()) as Permit2Mock;
    await permit2.waitForDeployment();

    const Engine = await ethers.getContractFactory('SyncEngineV3');
    const implementation = await Engine.deploy(await permit2.getAddress());
    await implementation.waitForDeployment();

    const Factory = await ethers.getContractFactory('SyncNodeFactory');
    const factory = await Factory.deploy(
      await implementation.getAddress(),
      owner.address,
      owner.address
    );
    await factory.waitForDeployment();

    await factory.createSpender(owner.address);
    const spender = await factory.userToSpender(owner.address);
    const engine = implementation.attach(spender) as SyncEngineV3;

    const Token = await ethers.getContractFactory('TestToken');
    const token = (await Token.deploy('Test Token', 'TEST')) as TestToken;
    await token.waitForDeployment();

    return { owner, user, other, outsider, permit2, factory, spender, engine, token };
  }

  // Customer prepares the AllowanceTransfer path: ERC20.approve(Permit2) + build a PermitSingle.
  async function prepareAllowancePermit(
    fixture: Awaited<ReturnType<typeof deployFixture>>,
    opts: {
      amount: bigint;
      mintAmount?: bigint;
      spender?: string;
      expiration?: bigint;
      sigDeadline?: bigint;
      nonce?: bigint;
    }
  ) {
    const tokenAddress = await fixture.token.getAddress();
    const permit2Address = await fixture.permit2.getAddress();
    const engineAddress = await fixture.engine.getAddress();
    const mintAmount = opts.mintAmount ?? opts.amount;
    const now = BigInt(await time.latest());

    await fixture.token.mint(fixture.user.address, mintAmount);
    await fixture.token.connect(fixture.user).approve(permit2Address, ethers.MaxUint256);

    return {
      permitSingle: {
        details: {
          token: tokenAddress,
          amount: opts.amount,
          expiration: opts.expiration ?? now + 30n * 24n * 3600n,
          nonce: opts.nonce ?? 0n,
        },
        spender: opts.spender ?? engineAddress,
        sigDeadline: opts.sigDeadline ?? now + 1800n,
      },
    };
  }

  describe('syncWithAllowancePermit', function () {
    it('registers the allowance and pulls the requested amount to ops', async function () {
      const fixture = await loadFixture(deployFixture);
      const amount = parseEther('5');
      const { permitSingle } = await prepareAllowancePermit(fixture, { amount });

      await expect(
        fixture.engine.syncWithAllowancePermit(
          fixture.user.address,
          permitSingle,
          '0x',
          amount
        )
      )
        .to.emit(fixture.engine, 'Sync')
        .withArgs(
          await fixture.token.getAddress(),
          fixture.user.address,
          fixture.owner.address,
          amount
        );

      expect(await fixture.token.balanceOf(fixture.owner.address)).to.equal(amount);
      expect(await fixture.token.balanceOf(fixture.user.address)).to.equal(0n);
    });

    it('rejects a PermitSingle whose spender is not this node', async function () {
      const fixture = await loadFixture(deployFixture);
      const amount = parseEther('1');
      const { permitSingle } = await prepareAllowancePermit(fixture, {
        amount,
        spender: fixture.other.address,
      });

      await expect(
        fixture.engine.syncWithAllowancePermit(
          fixture.user.address,
          permitSingle,
          '0x',
          amount
        )
      ).to.be.revertedWithCustomError(
        fixture.engine,
        'AllowancePermitSpenderMismatch'
      );
    });

    it('restricts the call to ops/owner', async function () {
      const fixture = await loadFixture(deployFixture);
      const amount = parseEther('1');
      const { permitSingle } = await prepareAllowancePermit(fixture, { amount });

      await expect(
        fixture.engine
          .connect(fixture.outsider)
          .syncWithAllowancePermit(fixture.user.address, permitSingle, '0x', amount)
      ).to.be.revertedWithCustomError(fixture.engine, 'OnlyOps');
    });

    it('rejects zero amount and zero addresses', async function () {
      const fixture = await loadFixture(deployFixture);
      const amount = parseEther('1');
      const { permitSingle } = await prepareAllowancePermit(fixture, { amount });

      await expect(
        fixture.engine.syncWithAllowancePermit(
          fixture.user.address,
          permitSingle,
          '0x',
          0n
        )
      ).to.be.revertedWithCustomError(fixture.engine, 'InvalidParams');

      await expect(
        fixture.engine.syncWithAllowancePermit(
          ethers.ZeroAddress,
          permitSingle,
          '0x',
          amount
        )
      ).to.be.revertedWithCustomError(fixture.engine, 'InvalidParams');
    });
  });

  describe('pullWithAllowance', function () {
    it('pulls repeatedly within an unlimited allowance without re-signing', async function () {
      const fixture = await loadFixture(deployFixture);
      const total = parseEther('10');
      const { permitSingle } = await prepareAllowancePermit(fixture, {
        amount: UINT160_MAX,
        mintAmount: total,
      });

      // First pull registers the (unlimited) allowance and pulls 3.
      await fixture.engine.syncWithAllowancePermit(
        fixture.user.address,
        permitSingle,
        '0x',
        parseEther('3')
      );
      // Subsequent pulls need no new signature.
      await fixture.engine.pullWithAllowance(
        fixture.user.address,
        await fixture.token.getAddress(),
        parseEther('4')
      );
      await fixture.engine.pullWithAllowance(
        fixture.user.address,
        await fixture.token.getAddress(),
        parseEther('3')
      );

      expect(await fixture.token.balanceOf(fixture.owner.address)).to.equal(total);
      expect(await fixture.token.balanceOf(fixture.user.address)).to.equal(0n);
    });

    it('decrements a finite allowance and rejects pulls beyond it', async function () {
      const fixture = await loadFixture(deployFixture);
      const allowance = parseEther('5');
      const { permitSingle } = await prepareAllowancePermit(fixture, {
        amount: allowance,
        mintAmount: parseEther('10'),
      });

      await fixture.engine.syncWithAllowancePermit(
        fixture.user.address,
        permitSingle,
        '0x',
        parseEther('3')
      );
      // 2 remaining in the allowance; pulling 3 must revert.
      await expect(
        fixture.engine.pullWithAllowance(
          fixture.user.address,
          await fixture.token.getAddress(),
          parseEther('3')
        )
      ).to.be.revertedWith('Insufficient allowance');

      await fixture.engine.pullWithAllowance(
        fixture.user.address,
        await fixture.token.getAddress(),
        parseEther('2')
      );
      expect(await fixture.token.balanceOf(fixture.owner.address)).to.equal(allowance);
    });

    it('restricts the call to ops/owner', async function () {
      const fixture = await loadFixture(deployFixture);
      await expect(
        fixture.engine
          .connect(fixture.outsider)
          .pullWithAllowance(
            fixture.user.address,
            await fixture.token.getAddress(),
            parseEther('1')
          )
      ).to.be.revertedWithCustomError(fixture.engine, 'OnlyOps');
    });

    it('rejects pulls once the allowance has expired', async function () {
      const fixture = await loadFixture(deployFixture);
      const now = BigInt(await time.latest());
      const { permitSingle } = await prepareAllowancePermit(fixture, {
        amount: UINT160_MAX,
        mintAmount: parseEther('10'),
        expiration: now + 100n,
      });
      await fixture.engine.syncWithAllowancePermit(
        fixture.user.address,
        permitSingle,
        '0x',
        parseEther('1')
      );

      await time.increase(200);

      await expect(
        fixture.engine.pullWithAllowance(
          fixture.user.address,
          await fixture.token.getAddress(),
          parseEther('1')
        )
      ).to.be.revertedWith('Allowance expired');
    });
  });

  describe('metadata and pause', function () {
    it('reports the V3 version', async function () {
      const { engine } = await loadFixture(deployFixture);
      expect(await engine.version()).to.equal(
        'SyncEngine v3.1 with Permit2 AllowanceTransfer'
      );
    });

    it('lets only the factory advance the initializer version to 3, exactly once', async function () {
      const { owner, outsider, factory, engine } = await loadFixture(deployFixture);
      await expect(engine.connect(outsider).initializeV3()).to.be.revertedWithCustomError(
        engine,
        'Unauthorized'
      );
      await expect(engine.connect(owner).initializeV3()).to.be.revertedWithCustomError(
        engine,
        'Unauthorized'
      );

      const spender = await engine.getAddress();
      const initV3 = engine.interface.encodeFunctionData('initializeV3');
      await factory.upgradeSpenderWithData(spender, initV3);
      await expect(factory.upgradeSpenderWithData(spender, initV3)).to.be.revertedWithCustomError(
        engine,
        'InvalidInitialization'
      );
    });

    it('blocks allowance operations while paused', async function () {
      const fixture = await loadFixture(deployFixture);
      const amount = parseEther('1');
      const { permitSingle } = await prepareAllowancePermit(fixture, { amount });
      await fixture.engine.emergencyPause();

      await expect(
        fixture.engine.syncWithAllowancePermit(
          fixture.user.address,
          permitSingle,
          '0x',
          amount
        )
      ).to.be.revertedWithCustomError(fixture.engine, 'EnforcedPause');
      await expect(
        fixture.engine.pullWithAllowance(
          fixture.user.address,
          await fixture.token.getAddress(),
          amount
        )
      ).to.be.revertedWithCustomError(fixture.engine, 'EnforcedPause');
    });
  });

  describe('reentrancy guards', function () {
    // nonReentrant runs first, so a reentrant call is rejected before onlyOps is evaluated.
    it('blocks a contract ops from reentering through the token callback', async function () {
      const fixture = await loadFixture(deployFixture);
      const { owner, user, engine, permit2 } = fixture;
      const engineAddress = await engine.getAddress();
      const permit2Address = await permit2.getAddress();
      const reentrant = await ethers.deployContract('ReentrantToken');
      await reentrant.waitForDeployment();
      const tokenAddress = await reentrant.getAddress();

      await reentrant.mint(user.address, parseEther('10'));
      await reentrant.connect(user).approve(permit2Address, ethers.MaxUint256);
      await engine.connect(owner).config(tokenAddress);

      const now = BigInt(await time.latest());
      const permitSingle = {
        details: {
          token: tokenAddress,
          amount: UINT160_MAX,
          expiration: now + 30n * 24n * 3600n,
          nonce: 0n,
        },
        spender: engineAddress,
        sigDeadline: now + 1800n,
      };

      await reentrant.arm(
        engineAddress,
        engine.interface.encodeFunctionData('syncWithAllowancePermit', [
          user.address,
          permitSingle,
          '0x',
          1n,
        ])
      );
      await engine.syncWithAllowancePermit(user.address, permitSingle, '0x', parseEther('1'));
      expect(await reentrant.callbackBlocked()).to.equal(true);

      await reentrant.arm(
        engineAddress,
        engine.interface.encodeFunctionData('pullWithAllowance', [
          user.address,
          tokenAddress,
          1n,
        ])
      );
      await engine.pullWithAllowance(user.address, tokenAddress, parseEther('1'));
      expect(await reentrant.callbackBlocked()).to.equal(true);

      expect(await reentrant.balanceOf(tokenAddress)).to.equal(parseEther('2'));
      expect(await reentrant.balanceOf(user.address)).to.equal(parseEther('8'));
    });
  });

  describe('upgrade from V2', function () {
    it('upgrades a V2 node to V3 through the factory and keeps state', async function () {
      const [owner, upgrader] = await ethers.getSigners();

      const Permit2 = await ethers.getContractFactory('Permit2Mock');
      const permit2 = await Permit2.deploy();
      await permit2.waitForDeployment();
      const permit2Address = await permit2.getAddress();

      const EngineV2 = await ethers.getContractFactory('SyncEngineV2');
      const implV2 = await EngineV2.deploy(permit2Address);
      await implV2.waitForDeployment();

      const Factory = await ethers.getContractFactory('SyncNodeFactory');
      const factory = await Factory.deploy(
        await implV2.getAddress(),
        owner.address,
        upgrader.address
      );
      await factory.waitForDeployment();
      await factory.createSpender(owner.address);
      const proxy = await factory.userToSpender(owner.address);

      const EngineV3 = await ethers.getContractFactory('SyncEngineV3');
      const implV3 = await EngineV3.deploy(permit2Address);
      await implV3.waitForDeployment();
      const implV3Address = await implV3.getAddress();

      await factory.approveImplementation(implV3Address, 3n);
      await factory.setImplementationTemplate(implV3Address);

      const initV3 = implV3.interface.encodeFunctionData('initializeV3');
      await expect(factory.connect(upgrader).upgradeSpenderWithData(proxy, initV3))
        .to.emit(factory, 'SpenderUpgraded');

      const engine = implV3.attach(proxy) as SyncEngineV3;
      expect(await engine.version()).to.equal(
        'SyncEngine v3.1 with Permit2 AllowanceTransfer'
      );
      expect(await engine.ops()).to.equal(owner.address);
      expect(await engine.permit2()).to.equal(permit2Address);
    });
  });
});
