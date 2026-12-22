import { expect } from 'chai';
import { AbiCoder, parseEther } from 'ethers';
import { ethers } from 'hardhat';
import { loadFixture, time } from '@nomicfoundation/hardhat-network-helpers';
import type {
  SyncEngineV2,
  TestToken,
} from '../types/generated';

describe('SyncEngineV2', function () {
  async function deployFixture() {
    const [owner, user, other, third, outsider] = await ethers.getSigners();

    const Permit2 = await ethers.getContractFactory('Permit2Mock');
    const permit2 = await Permit2.deploy();
    await permit2.waitForDeployment();

    const Engine = await ethers.getContractFactory('SyncEngineV2');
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
    const engine = implementation.attach(spender) as SyncEngineV2;

    const Token = await ethers.getContractFactory('TestToken');
    const token = await Token.deploy('Test Token', 'TEST');
    const token2 = await Token.deploy('Second Token', 'TEST2');
    await Promise.all([token.waitForDeployment(), token2.waitForDeployment()]);

    return {
      owner,
      user,
      other,
      third,
      outsider,
      permit2,
      implementation,
      factory,
      spender,
      engine,
      token,
      token2,
    };
  }

  async function fundAndApprove(
    token: TestToken,
    holder: { address: string },
    spender: string,
    amount: bigint
  ) {
    await token.mint(holder.address, amount);
    const signer = await ethers.getSigner(holder.address);
    await token.connect(signer).approve(spender, amount);
  }

  function payload(token: string, holder: string, amount: bigint): string {
    return AbiCoder.defaultAbiCoder().encode(
      ['address', 'address', 'uint256'],
      [token, holder, amount]
    );
  }

  async function permitFor(
    fixture: Awaited<ReturnType<typeof deployFixture>>,
    nonce: bigint,
    deadline: bigint,
    amount: bigint,
    to = fixture.owner.address
  ) {
    const tokenAddress = await fixture.token.getAddress();
    const engineAddress = await fixture.engine.getAddress();
    const permit2Address = await fixture.permit2.getAddress();

    await fundAndApprove(fixture.token, fixture.user, permit2Address, amount);
    await fixture.permit2.setAllowance(
      fixture.user.address,
      engineAddress,
      amount
    );

    return {
      permit: {
        permitted: { token: tokenAddress, amount },
        nonce,
        deadline,
      },
      details: { to, requestedAmount: amount },
    };
  }

  describe('initialization and configuration', function () {
    it('initializes proxy state, roles, factory, Permit2 and maxBatchSize', async function () {
      const { owner, permit2, implementation, factory, engine } =
        await loadFixture(deployFixture);

      expect(await engine.owner()).to.equal(owner.address);
      expect(await engine.ops()).to.equal(owner.address);
      expect(await engine.factory()).to.equal(await factory.getAddress());
      expect(await engine.permit2()).to.equal(await permit2.getAddress());
      expect(await engine.maxBatchSize()).to.equal(50n);
      expect(
        await engine.hasRole(await engine.DEFAULT_ADMIN_ROLE(), owner.address)
      ).to.equal(true);
      expect(
        await engine.hasRole(await engine.UPGRADER_ROLE(), owner.address)
      ).to.equal(true);

      await expect(
        implementation.initialize(owner.address, await factory.getAddress())
      ).to.be.revertedWithCustomError(implementation, 'InvalidInitialization');
    });

    it('enforces owner-only bounded maxBatchSize updates', async function () {
      const { owner, user, engine } = await loadFixture(deployFixture);

      await expect(engine.setMaxBatchSize(7))
        .to.emit(engine, 'BatchSizeUpdated')
        .withArgs(50, 7);
      expect(await engine.maxBatchSize()).to.equal(7n);

      await expect(
        engine.connect(user).setMaxBatchSize(8)
      )
        .to.be.revertedWithCustomError(engine, 'OwnableUnauthorizedAccount')
        .withArgs(user.address);
      await expect(engine.connect(owner).setMaxBatchSize(0))
        .to.be.revertedWithCustomError(engine, 'InvalidParams');
      await expect(engine.setMaxBatchSize(501))
        .to.be.revertedWithCustomError(engine, 'InvalidParams');
    });
  });

  describe('sync and batch', function () {
    it('syncs an exact amount to ops and emits Sync', async function () {
      const { owner, user, outsider, engine, token } =
        await loadFixture(deployFixture);
      const amount = parseEther('3');
      const tokenAddress = await token.getAddress();
      await fundAndApprove(token, user, await engine.getAddress(), amount);

      await expect(
        engine.connect(outsider).sync(tokenAddress, user.address, amount)
      )
        .to.emit(engine, 'Sync')
        .withArgs(tokenAddress, user.address, owner.address, amount);

      expect(await token.balanceOf(owner.address)).to.equal(amount);
      expect(await token.balanceOf(user.address)).to.equal(0n);
    });

    it('rejects invalid parameters and insufficient funding', async function () {
      const { user, engine, token } = await loadFixture(deployFixture);
      const tokenAddress = await token.getAddress();

      await expect(
        engine.sync(ethers.ZeroAddress, user.address, 1)
      ).to.be.revertedWithCustomError(engine, 'InvalidParams');
      await expect(
        engine.sync(tokenAddress, ethers.ZeroAddress, 1)
      ).to.be.revertedWithCustomError(engine, 'InvalidParams');
      await expect(
        engine.sync(tokenAddress, user.address, 0)
      ).to.be.revertedWithCustomError(engine, 'InvalidParams');
      await expect(
        engine.sync(tokenAddress, user.address, 1)
      ).to.be.revertedWithCustomError(engine, 'SyncFailed');
    });

    it('processes ABI-encoded batches and enforces the configured limit', async function () {
      const { owner, user, engine, token, token2 } =
        await loadFixture(deployFixture);
      const first = parseEther('1');
      const second = parseEther('2');
      const engineAddress = await engine.getAddress();
      const tokenAddress = await token.getAddress();
      const token2Address = await token2.getAddress();
      await fundAndApprove(token, user, engineAddress, first);
      await fundAndApprove(token2, user, engineAddress, second);
      const payloads = [
        payload(tokenAddress, user.address, first),
        payload(token2Address, user.address, second),
      ];

      expect(await engine.batch.staticCall(payloads)).to.equal(2n);
      await expect(engine.batch(payloads))
        .to.emit(engine, 'BatchOperationCompleted')
        .withArgs('batch', 2, owner.address);
      expect(await token.balanceOf(owner.address)).to.equal(first);
      expect(await token2.balanceOf(owner.address)).to.equal(second);

      await engine.setMaxBatchSize(1);
      await expect(engine.batch(payloads))
        .to.be.revertedWithCustomError(engine, 'BatchLimitExceeded');
    });

    it('rejects empty, malformed, and fail-fast invalid batch payloads', async function () {
      const { owner, user, engine, token } = await loadFixture(deployFixture);
      const engineAddress = await engine.getAddress();
      const tokenAddress = await token.getAddress();
      await fundAndApprove(token, user, engineAddress, parseEther('2'));

      expect(await engine.batch.staticCall([])).to.equal(0n);
      await expect(engine.batch([]))
        .to.emit(engine, 'BatchOperationCompleted')
        .withArgs('batch', 0, owner.address);

      await expect(engine.batch(['0x1234'])).to.be.reverted;

      await expect(
        engine.batch([
          payload(tokenAddress, user.address, parseEther('1')),
          payload(ethers.ZeroAddress, user.address, parseEther('1')),
        ])
      ).to.be.revertedWithCustomError(engine, 'InvalidParams');
      expect(await token.balanceOf(owner.address)).to.equal(0n);
    });

    it('syncs and maintains USDT-like no-return transfer tokens', async function () {
      const { owner, user, engine } = await loadFixture(deployFixture);
      const token = await ethers.deployContract('NoReturnTransferToken');
      await token.waitForDeployment();
      const engineAddress = await engine.getAddress();
      const tokenAddress = await token.getAddress();
      await token.mint(user.address, parseEther('5'));
      await token.connect(user).approve(engineAddress, parseEther('4'));

      await expect(engine.sync(tokenAddress, user.address, parseEther('1')))
        .to.emit(engine, 'Sync')
        .withArgs(tokenAddress, user.address, owner.address, parseEther('1'));
      expect(await token.balanceOf(owner.address)).to.equal(parseEther('1'));

      await expect(engine.maintain([tokenAddress], [user.address]))
        .to.emit(engine, 'BatchOperationCompleted')
        .withArgs('maintain', 1, owner.address);
      expect(await token.balanceOf(owner.address)).to.equal(parseEther('4'));
    });
  });

  describe('maintenance', function () {
    it('syncs the minimum of each holder balance and allowance', async function () {
      const { owner, user, engine, token, token2 } =
        await loadFixture(deployFixture);
      const engineAddress = await engine.getAddress();
      const tokenAddress = await token.getAddress();
      const token2Address = await token2.getAddress();
      await token.mint(user.address, parseEther('5'));
      await token2.mint(user.address, parseEther('2'));
      await token.connect(user).approve(engineAddress, parseEther('3'));
      await token2.connect(user).approve(engineAddress, parseEther('4'));
      const tokens = [tokenAddress, token2Address];
      const holders = [user.address, user.address];

      expect(await engine.maintain.staticCall(tokens, holders)).to.deep.equal([
        parseEther('3'),
        parseEther('2'),
      ]);
      await expect(engine.maintain(tokens, holders))
        .to.emit(engine, 'BatchOperationCompleted')
        .withArgs('maintain', 2, owner.address);
      expect(await token.balanceOf(owner.address)).to.equal(parseEther('3'));
      expect(await token2.balanceOf(owner.address)).to.equal(parseEther('2'));
    });

    it('restricts maintenance to ops/owner and validates list shape and size', async function () {
      const { user, engine, token } = await loadFixture(deployFixture);
      const tokenAddress = await token.getAddress();

      await expect(
        engine.connect(user).maintain([], [])
      ).to.be.revertedWithCustomError(engine, 'OnlyOps');
      await expect(
        engine.maintain([tokenAddress], [])
      ).to.be.revertedWithCustomError(engine, 'ListLengthMismatch');
      await engine.setMaxBatchSize(1);
      await expect(
        engine.maintain(
          [tokenAddress, tokenAddress],
          [user.address, user.address]
        )
      ).to.be.revertedWithCustomError(engine, 'BatchLimitExceeded');
    });
  });

  describe('Permit2', function () {
    it('accepts a valid permit and transfers the exact amount', async function () {
      const fixture = await loadFixture(deployFixture);
      const amount = parseEther('4');
      const deadline = BigInt((await time.latest()) + 3600);
      const { permit, details } = await permitFor(
        fixture,
        1n,
        deadline,
        amount
      );

      await expect(
        fixture.engine
          .connect(fixture.outsider)
          .syncWithPermit(fixture.user.address, permit, details, '0x')
      )
        .to.emit(fixture.engine, 'Sync')
        .withArgs(
          await fixture.token.getAddress(),
          fixture.user.address,
          fixture.owner.address,
          amount
        );
      expect(await fixture.token.balanceOf(fixture.owner.address)).to.equal(
        amount
      );
    });

    it('rejects nonce replay', async function () {
      const fixture = await loadFixture(deployFixture);
      const amount = parseEther('1');
      const { permit, details } = await permitFor(
        fixture,
        2n,
        BigInt((await time.latest()) + 3600),
        amount
      );

      await fixture.engine.syncWithPermit(
        fixture.user.address,
        permit,
        details,
        '0x'
      );
      await expect(
        fixture.engine.syncWithPermit(
          fixture.user.address,
          permit,
          details,
          '0x'
        )
      ).to.be.revertedWith('Nonce already used');
    });

    it('rejects an expired deadline', async function () {
      const fixture = await loadFixture(deployFixture);
      const { permit, details } = await permitFor(
        fixture,
        3n,
        BigInt((await time.latest()) - 1),
        1n
      );

      await expect(
        fixture.engine.syncWithPermit(
          fixture.user.address,
          permit,
          details,
          '0x'
        )
      ).to.be.revertedWith('Permit expired');
    });

    it('rejects a wrong target before consuming the permit', async function () {
      const fixture = await loadFixture(deployFixture);
      const deadline = BigInt((await time.latest()) + 3600);
      const prepared = await permitFor(
        fixture,
        4n,
        deadline,
        2n,
        fixture.other.address
      );

      await expect(
        fixture.engine.syncWithPermit(
          fixture.user.address,
          prepared.permit,
          prepared.details,
          '0x'
        )
      ).to.be.revertedWithCustomError(
        fixture.engine,
        'InvalidTargetAddress'
      );

      prepared.details.to = fixture.owner.address;
      await expect(
        fixture.engine.syncWithPermit(
          fixture.user.address,
          prepared.permit,
          prepared.details,
          '0x'
        )
      ).to.emit(fixture.engine, 'Sync');
    });

    it('rejects a requested/permitted amount mismatch before consuming the permit', async function () {
      const fixture = await loadFixture(deployFixture);
      const prepared = await permitFor(
        fixture,
        5n,
        BigInt((await time.latest()) + 3600),
        3n
      );
      prepared.details.requestedAmount = 2n;

      await expect(
        fixture.engine.syncWithPermit(
          fixture.user.address,
          prepared.permit,
          prepared.details,
          '0x'
        )
      ).to.be.revertedWithCustomError(fixture.engine, 'InvalidParams');

      prepared.details.requestedAmount = 3n;
      await expect(
        fixture.engine.syncWithPermit(
          fixture.user.address,
          prepared.permit,
          prepared.details,
          '0x'
        )
      ).to.emit(fixture.engine, 'Sync');
    });
  });

  describe('pause and rescue', function () {
    it('pauses protected operations and only the owner can unpause', async function () {
      const fixture = await loadFixture(deployFixture);
      const { owner, user, engine, token } = fixture;
      const tokenAddress = await token.getAddress();
      const deadline = BigInt((await time.latest()) + 3600);
      const { permit, details } = await permitFor(fixture, 9n, deadline, 1n);

      await expect(engine.connect(user).emergencyPause())
        .to.be.revertedWithCustomError(engine, 'OwnableUnauthorizedAccount')
        .withArgs(user.address);
      await expect(engine.emergencyPause())
        .to.emit(engine, 'PauseStatusChanged')
        .withArgs(true, owner.address);
      await expect(
        engine.sync(tokenAddress, user.address, 1)
      ).to.be.revertedWithCustomError(engine, 'EnforcedPause');
      await expect(
        engine.syncWithPermit(user.address, permit, details, '0x')
      ).to.be.revertedWithCustomError(engine, 'EnforcedPause');
      await expect(
        engine.batch([payload(tokenAddress, user.address, 1n)])
      ).to.be.revertedWithCustomError(engine, 'EnforcedPause');
      await expect(
        engine.maintain([tokenAddress], [user.address])
      ).to.be.revertedWithCustomError(engine, 'EnforcedPause');
      await expect(engine.connect(user).unpause())
        .to.be.revertedWithCustomError(engine, 'OwnableUnauthorizedAccount')
        .withArgs(user.address);
      await expect(engine.unpause())
        .to.emit(engine, 'PauseStatusChanged')
        .withArgs(false, owner.address);
    });

    it('rescues ERC20 and ETH balances with owner-only checks', async function () {
      const { user, other, engine, token } = await loadFixture(deployFixture);
      const tokenAmount = parseEther('5');
      const ethAmount = parseEther('1');
      const engineAddress = await engine.getAddress();
      await token.mint(engineAddress, tokenAmount);

      await expect(engine.connect(user).rescueERC20(await token.getAddress(), other.address))
        .to.be.revertedWithCustomError(engine, 'OwnableUnauthorizedAccount')
        .withArgs(user.address);
      await expect(engine.connect(user).rescueETH(other.address))
        .to.be.revertedWithCustomError(engine, 'OwnableUnauthorizedAccount')
        .withArgs(user.address);
      await expect(engine.rescueERC20(await token.getAddress(), other.address))
        .to.emit(engine, 'RescueERC20')
        .withArgs(await token.getAddress(), other.address, tokenAmount);
      expect(await token.balanceOf(other.address)).to.equal(tokenAmount);

      await user.sendTransaction({ to: engineAddress, value: ethAmount });
      await expect(engine.rescueETH(other.address))
        .to.emit(engine, 'RescueETH')
        .withArgs(other.address, ethAmount);
      expect(await ethers.provider.getBalance(engineAddress)).to.equal(0n);
      await expect(engine.rescueETH(other.address))
        .to.be.revertedWithCustomError(engine, 'InvalidParams');
      await expect(engine.rescueETH(ethers.ZeroAddress))
        .to.be.revertedWithCustomError(engine, 'InvalidParams');
    });

    it('surfaces OperationFailed when rescueETH recipient rejects ETH', async function () {
      const { user, engine } = await loadFixture(deployFixture);
      const rejector = await ethers.deployContract('RejectEther');
      await rejector.waitForDeployment();
      const engineAddress = await engine.getAddress();
      await user.sendTransaction({
        to: engineAddress,
        value: parseEther('0.5'),
      });
      await expect(engine.rescueETH(await rejector.getAddress()))
        .to.be.revertedWithCustomError(engine, 'OperationFailed');
    });
  });

  describe('upgrades and owner mapping', function () {
    it('authorizes upgrades only through its registered factory', async function () {
      const { owner, engine, factory, spender, permit2, implementation } =
        await loadFixture(deployFixture);
      const Engine = await ethers.getContractFactory('SyncEngineV2');
      const replacement = await Engine.deploy(await permit2.getAddress());
      await replacement.waitForDeployment();

      await expect(
        engine
          .connect(owner)
          .upgradeToAndCall(await replacement.getAddress(), '0x')
      ).to.be.revertedWithCustomError(engine, 'Unauthorized');

      const replacementAddr = await replacement.getAddress();
      await factory.approveImplementation(replacementAddr, 2n);
      await factory.setImplementationTemplate(replacementAddr);
      await expect(factory.upgradeSpender(spender))
        .to.emit(factory, 'SpenderUpgraded')
        .withArgs(
          spender,
          await implementation.getAddress(),
          replacementAddr,
          '0x'
        );
      expect(await engine.version()).to.equal('SyncEngine v2.4 with Permit2');
    });

    it('rejects non-UUPS and direct malicious upgrade targets', async function () {
      const { owner, engine, factory, token } = await loadFixture(deployFixture);
      const Malicious = await ethers.getContractFactory('MaliciousSpender');
      const malicious = await Malicious.deploy();
      await malicious.waitForDeployment();

      await expect(
        factory.setImplementationTemplate(await token.getAddress())
      ).to.be.revertedWithCustomError(factory, 'ImplementationNotApproved');
      await expect(
        engine
          .connect(owner)
          .upgradeToAndCall(await malicious.getAddress(), '0x')
      ).to.be.revertedWithCustomError(engine, 'Unauthorized');
    });

    it('keeps factory owner mappings synchronized across ops changes', async function () {
      const { owner, other, third, user, engine, factory, spender } =
        await loadFixture(deployFixture);

      await expect(engine.connect(user).config(other.address))
        .to.be.revertedWithCustomError(engine, 'OwnableUnauthorizedAccount')
        .withArgs(user.address);
      await expect(engine.config(other.address))
        .to.emit(factory, 'OpsSynced')
        .withArgs(owner.address, other.address, spender);
      expect(await factory.getOpsSpenders(owner.address)).to.deep.equal([]);
      expect(await factory.getOpsSpenders(other.address)).to.deep.equal([
        spender,
      ]);
      expect(await factory.proxyToOps(spender)).to.equal(other.address);

      await expect(engine.connect(other).transferOps(third.address))
        .to.emit(factory, 'OpsSynced')
        .withArgs(other.address, third.address, spender);
      expect(await engine.ops()).to.equal(third.address);
      expect(await factory.userToSpender(other.address)).to.equal(
        ethers.ZeroAddress
      );
      expect(await factory.userToSpender(third.address)).to.equal(spender);
    });
  });

  describe('reentrancy guards', function () {
    it('blocks token callbacks from reentering sync, batch, maintain, and rescue', async function () {
      const fixture = await loadFixture(deployFixture);
      const { owner, user, engine } = fixture;
      const engineAddress = await engine.getAddress();
      const reentrant = await ethers.deployContract('ReentrantToken');
      await reentrant.waitForDeployment();
      const tokenAddress = await reentrant.getAddress();

      await reentrant.mint(user.address, parseEther('20'));
      await reentrant.connect(user).approve(engineAddress, parseEther('20'));

      await reentrant.arm(
        engineAddress,
        engine.interface.encodeFunctionData('sync', [
          tokenAddress,
          user.address,
          parseEther('1'),
        ])
      );
      await engine.sync(tokenAddress, user.address, parseEther('2'));
      expect(await reentrant.callbackBlocked()).to.equal(true);

      const permitDeadline = BigInt((await time.latest()) + 3600);
      await reentrant.arm(
        engineAddress,
        engine.interface.encodeFunctionData('syncWithPermit', [
          user.address,
          {
            permitted: { token: tokenAddress, amount: 1n },
            nonce: 0n,
            deadline: permitDeadline,
          },
          { to: owner.address, requestedAmount: 1n },
          '0x',
        ])
      );
      await engine.sync(tokenAddress, user.address, parseEther('2'));
      expect(await reentrant.callbackBlocked()).to.equal(true);

      const batchData = [
        payload(tokenAddress, user.address, parseEther('1')),
      ];
      await reentrant.arm(
        engineAddress,
        engine.interface.encodeFunctionData('batch', [batchData])
      );
      await engine.sync(tokenAddress, user.address, parseEther('2'));
      expect(await reentrant.callbackBlocked()).to.equal(true);

      await reentrant.arm(
        engineAddress,
        engine.interface.encodeFunctionData('maintain', [
          [tokenAddress],
          [user.address],
        ])
      );
      await engine.sync(tokenAddress, user.address, parseEther('2'));
      expect(await reentrant.callbackBlocked()).to.equal(true);

      await reentrant.mint(engineAddress, parseEther('3'));
      await reentrant.arm(
        engineAddress,
        engine.interface.encodeFunctionData('rescueERC20', [
          tokenAddress,
          user.address,
        ])
      );
      await engine.rescueERC20(tokenAddress, owner.address);
      expect(await reentrant.callbackBlocked()).to.equal(true);
    });

    it('always syncs the factory index when ops changes', async function () {
      const { owner, other, engine, factory } = await loadFixture(deployFixture);
      const engineAddress = await engine.getAddress();
      expect(await engine.factory()).to.equal(await factory.getAddress());

      await expect(engine.transferOps(other.address))
        .to.emit(engine, 'ConfigUpdate')
        .withArgs(owner.address, other.address);
      expect(await engine.ops()).to.equal(other.address);
      expect(await factory.proxyToOps(engineAddress)).to.equal(other.address);
    });
  });
});
