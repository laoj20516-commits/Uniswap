import { expect } from 'chai';
import {
  Contract,
  ContractFactory,
  Interface,
  JsonRpcProvider,
  Network,
  VoidSigner,
  ZeroAddress,
  getAddress,
  keccak256,
  parseEther,
  type Signer,
} from 'ethers';
import { ethers } from 'hardhat';
import timelockArtifact from '@openzeppelin/contracts/build/contracts/TimelockController.json';
import {
  GOVERNANCE_ROLES,
  buildSafeTransactionBuilder,
  type GovernanceConfig,
} from '../utils/governance';
import {
  SAFE_PROXY_RUNTIME_CODE_HASH,
  SAFE_VERSION,
  SafeOperation,
  buildSafeTransaction,
  canonicalSafeContracts,
  createSafe,
  ensureCanonicalSafeContracts,
  ensureSingletonFactory,
  executeSafeTransaction,
  executeWithOwners,
  packSafeSignatures,
  parseSafeTransactionBuilderFile,
  readSafeState,
  safeTransactionFromBuilder,
  signSafeTransaction,
  type CanonicalSafeContracts,
} from '../utils/governance-safe';
import { validateGovernanceTopology } from '../utils/governance-validation';
import type { SyncNodeFactory } from '../types/generated';

async function expectRejected(action: () => Promise<unknown>, reason: string): Promise<void> {
  try {
    await action();
  } catch (error: unknown) {
    expect(error instanceof Error ? error.message : String(error)).to.include(reason);
    return;
  }
  expect.fail(`expected rejection containing ${reason}`);
}

describe('official Safe v1.5.0 multisig (local canonical deployment)', function () {
  let deployer: Signer;
  let ownerA: Signer;
  let ownerB: Signer;
  let ownerC: Signer;
  let outsider: Signer;
  let recipient: string;
  let contracts: CanonicalSafeContracts;
  let safe: string;
  let chainId: bigint;
  let saltNonce = 1_000n;

  const newSafe = async (threshold = 2): Promise<string> => {
    saltNonce += 1n;
    const address = await createSafe(deployer, contracts, {
      owners: await Promise.all([ownerA, ownerB, ownerC].map(owner => owner.getAddress())),
      threshold,
      saltNonce,
    });
    await (await deployer.sendTransaction({ to: address, value: parseEther('1') })).wait();
    return address;
  };

  const transferTx = async (target: string, amount = 1_000n) =>
    buildSafeTransaction(
      { to: recipient, value: amount, data: '0x', operation: SafeOperation.Call },
      (await readSafeState(ethers.provider, target)).nonce
    );

  before(async function () {
    const signers = await ethers.getSigners();
    [deployer, ownerA, ownerB, ownerC, , outsider] = signers;
    recipient = await signers[6].getAddress();
    chainId = (await ethers.provider.getNetwork()).chainId;
    contracts = await ensureCanonicalSafeContracts(deployer);
    safe = await newSafe();
  });

  it('should deploy every Safe contract at its canonical address with the registry code hash', async function () {
    const expected = canonicalSafeContracts();
    expect(contracts.safeL2.address).to.equal('0xEdd160fEBBD92E350D4D398fb636302fccd67C7e');
    expect(contracts.proxyFactory.address).to.equal('0x14F2982D601c9458F93bd70B218933A6f8165e7b');
    for (const contract of Object.values(expected)) {
      expect(keccak256(await ethers.provider.getCode(contract.address)), contract.name).to.equal(contract.codeHash);
    }
  });

  it('should be idempotent when the canonical contracts already exist', async function () {
    const before = await ethers.provider.getBlockNumber();
    await ensureCanonicalSafeContracts(deployer);
    expect(await ethers.provider.getBlockNumber()).to.equal(before);
  });

  it('should refuse to deploy Safe infrastructure outside the local chain', async function () {
    const sepolia = Network.from(11155111);
    const provider = new JsonRpcProvider('http://127.0.0.1:1', sepolia, { staticNetwork: sepolia });
    try {
      await expectRejected(
        () => ensureSingletonFactory(new VoidSigner(ZeroAddress, provider)),
        'only local chain 31337 is allowed'
      );
    } finally {
      provider.destroy();
    }
  });

  it('should create a SafeL2 proxy with 3 owners, threshold 2 and the fallback handler', async function () {
    const state = await readSafeState(ethers.provider, safe);
    expect(state.version).to.equal(SAFE_VERSION);
    expect(state.owners).to.have.members(
      await Promise.all([ownerA, ownerB, ownerC].map(owner => owner.getAddress()))
    );
    expect(state.threshold).to.equal(2n);
    expect(state.singleton).to.equal(contracts.safeL2.address);
    expect(state.fallbackHandler).to.equal(contracts.fallbackHandler.address);
    expect(state.proxyCodeHash).to.equal(SAFE_PROXY_RUNTIME_CODE_HASH);
  });

  it('should reject invalid owner sets and thresholds before sending a transaction', async function () {
    const owner = await ownerA.getAddress();
    await expectRejected(
      () => createSafe(deployer, contracts, { owners: [owner, owner], threshold: 1, saltNonce: 1n }),
      'distinct non-zero'
    );
    await expectRejected(
      () => createSafe(deployer, contracts, { owners: [owner, ZeroAddress], threshold: 1, saltNonce: 1n }),
      'distinct non-zero'
    );
    await expectRejected(
      () => createSafe(deployer, contracts, { owners: [owner], threshold: 0, saltNonce: 1n }),
      'threshold must be between 1 and 1'
    );
    await expectRejected(
      () => createSafe(deployer, contracts, { owners: [owner], threshold: 2, saltNonce: 1n }),
      'threshold must be between 1 and 1'
    );
  });

  it('should execute a transaction approved by 2 of 3 owners and advance the nonce', async function () {
    const balanceBefore = await ethers.provider.getBalance(recipient);
    const result = await executeWithOwners(
      [ownerC, ownerA],
      ownerC,
      safe,
      { to: recipient, value: 1_000n, data: '0x', operation: SafeOperation.Call }
    );
    expect(await ethers.provider.getBalance(recipient)).to.equal(balanceBefore + 1_000n);
    expect((await readSafeState(ethers.provider, safe)).nonce).to.equal(result.transaction.nonce + 1n);
  });

  it('should reject execution with only 1 of 3 owner signatures (GS020)', async function () {
    const tx = await transferTx(safe);
    const signature = await signSafeTransaction(ownerA, chainId, safe, tx);
    await expectRejected(() => executeSafeTransaction(ownerA, safe, tx, packSafeSignatures([signature])), 'GS020');
  });

  it('should reject a signature from a non-owner (GS026)', async function () {
    const tx = await transferTx(safe);
    const signatures = packSafeSignatures([
      await signSafeTransaction(ownerA, chainId, safe, tx),
      await signSafeTransaction(outsider, chainId, safe, tx),
    ]);
    await expectRejected(() => executeSafeTransaction(outsider, safe, tx, signatures), 'GS026');
  });

  it('should reject owner signatures that are not sorted by owner address (GS026)', async function () {
    const tx = await transferTx(safe);
    const sorted = packSafeSignatures([
      await signSafeTransaction(ownerA, chainId, safe, tx),
      await signSafeTransaction(ownerB, chainId, safe, tx),
    ]);
    const unsorted = `0x${sorted.slice(132)}${sorted.slice(2, 132)}`;
    await expectRejected(() => executeSafeTransaction(ownerA, safe, tx, unsorted), 'GS026');
  });

  it('should reject replaying signatures of an already executed transaction', async function () {
    const tx = await transferTx(safe);
    const signatures = packSafeSignatures([
      await signSafeTransaction(ownerA, chainId, safe, tx),
      await signSafeTransaction(ownerB, chainId, safe, tx),
    ]);
    await executeSafeTransaction(ownerB, safe, tx, signatures);
    await expectRejected(() => executeSafeTransaction(ownerB, safe, tx, signatures), 'GS026');
  });

  it('should bind signatures to the Safe address so they cannot be reused on another Safe', async function () {
    const otherSafe = await newSafe();
    const tx = await transferTx(otherSafe);
    const signatures = packSafeSignatures([
      await signSafeTransaction(ownerA, chainId, safe, tx),
      await signSafeTransaction(ownerB, chainId, safe, tx),
    ]);
    await expectRejected(() => executeSafeTransaction(ownerA, otherSafe, tx, signatures), 'GS026');
  });

  describe('Transaction Builder bundles', function () {
    const configFor = async (target: string): Promise<GovernanceConfig> => ({
      chainId: Number(chainId),
      safe: target,
      timelock: recipient,
      factory: recipient,
      deployer: await deployer.getAddress(),
      timelockAdmin: await deployer.getAddress(),
      minDelay: 1,
      executors: [recipient],
      allowOpenExecutor: false,
    });

    it('should batch several transactions through MultiSendCallOnly with a single 2-of-3 approval', async function () {
      const second = await (await ethers.getSigners())[7].getAddress();
      const bundle = buildSafeTransactionBuilder(await configFor(safe), 'batch', [
        { actor: safe, to: recipient, value: '10', data: '0x' },
        { actor: safe, to: second, value: '20', data: '0x' },
      ]);
      const data = safeTransactionFromBuilder(
        parseSafeTransactionBuilderFile(JSON.parse(JSON.stringify(bundle)) as unknown),
        safe,
        chainId,
        contracts
      );
      expect(data.operation).to.equal(SafeOperation.DelegateCall);
      expect(data.to).to.equal(contracts.multiSendCallOnly.address);
      const [recipientBefore, secondBefore] = await Promise.all([
        ethers.provider.getBalance(recipient),
        ethers.provider.getBalance(second),
      ]);
      await executeWithOwners([ownerB, ownerC], ownerB, safe, data);
      expect(await ethers.provider.getBalance(recipient)).to.equal(recipientBefore + 10n);
      expect(await ethers.provider.getBalance(second)).to.equal(secondBefore + 20n);
    });

    it('should turn a single-transaction bundle into a plain CALL', async function () {
      const bundle = buildSafeTransactionBuilder(await configFor(safe), 'single', [
        { actor: safe, to: recipient, value: '5', data: '0x' },
      ]);
      const data = safeTransactionFromBuilder(bundle, safe, chainId, contracts);
      expect(data).to.deep.equal({ to: recipient, value: 5n, data: '0x', operation: SafeOperation.Call });
    });

    it('should reject bundles built for another chain or another Safe', async function () {
      const bundle = buildSafeTransactionBuilder(await configFor(safe), 'single', [
        { actor: safe, to: recipient, value: '5', data: '0x' },
      ]);
      expect(() => safeTransactionFromBuilder(bundle, safe, 11155111n, contracts)).to.throw('targets chain');
      expect(() => safeTransactionFromBuilder(bundle, recipient, chainId, contracts)).to.throw('was built for Safe');
      expect(() => safeTransactionFromBuilder({ ...bundle, transactions: [] }, safe, chainId, contracts))
        .to.throw('contains no transactions');
    });

    it('should reject malformed Transaction Builder JSON deterministically', function () {
      expect(() => parseSafeTransactionBuilderFile(null)).to.throw('version "1.0"');
      expect(() => parseSafeTransactionBuilderFile({ version: '1.0', chainId: 31337 })).to.throw('decimal chainId');
      expect(() => parseSafeTransactionBuilderFile({
        version: '1.0',
        chainId: '31337',
        meta: { name: 'x', createdFromSafeAddress: safe },
        transactions: [{ to: recipient, value: '-1', data: '0x' }],
      })).to.throw('transactions[0]');
      expect(() => parseSafeTransactionBuilderFile({
        version: '1.0',
        chainId: '31337',
        meta: { name: 'x', createdFromSafeAddress: 'not-an-address' },
        transactions: [],
      })).to.throw('meta must name the Safe');
    });
  });

  describe('governance topology validator', function () {
    let config: GovernanceConfig;

    before(async function () {
      const governedSafe = await newSafe();
      const deployerAddress = await deployer.getAddress();
      const executorAddress = await (await ethers.getSigners())[4].getAddress();
      const emptyLogic = await (await ethers.getContractFactory('EmptyLogic')).deploy();
      await emptyLogic.waitForDeployment();
      const factory = await (await ethers.getContractFactory('SyncNodeFactory')).deploy(
        await emptyLogic.getAddress(),
        deployerAddress,
        deployerAddress
      );
      await factory.waitForDeployment();
      const timelock = (await new ContractFactory(timelockArtifact.abi, timelockArtifact.bytecode, deployer).deploy(
        60,
        [governedSafe],
        [executorAddress],
        deployerAddress
      )) as Contract;
      await timelock.waitForDeployment();
      const timelockAddress = await timelock.getAddress();
      const factoryRoles = [
        GOVERNANCE_ROLES.factoryAdmin,
        GOVERNANCE_ROLES.factoryUpgrader,
        GOVERNANCE_ROLES.defaultAdmin,
      ];
      for (const role of factoryRoles) {
        await (await factory.grantRole(role, timelockAddress)).wait();
      }
      for (const role of factoryRoles) {
        await (await factory.renounceRole(role, deployerAddress)).wait();
      }
      await (await timelock.renounceRole(GOVERNANCE_ROLES.defaultAdmin, deployerAddress)).wait();
      config = {
        chainId: Number(chainId),
        safe: governedSafe,
        timelock: timelockAddress,
        factory: await factory.getAddress(),
        deployer: deployerAddress,
        timelockAdmin: deployerAddress,
        minDelay: 60,
        executors: [executorAddress],
        allowOpenExecutor: false,
        safeOwners: await Promise.all([ownerA, ownerB, ownerC].map(owner => owner.getAddress())),
        safeThreshold: 2,
        safeCodeHash: SAFE_PROXY_RUNTIME_CODE_HASH,
      };
    });

    it('should accept the official Safe → Timelock → Factory topology', async function () {
      const report = await validateGovernanceTopology(ethers.provider, config);
      expect(report.checks.filter(check => !check.ok)).to.deep.equal([]);
      expect(report.topologyReady).to.equal(true);
      expect(report.renunciationComplete).to.equal(true);
      expect(report.observations.safeVersion).to.equal(SAFE_VERSION);
      expect(report.observations.safeSingleton).to.equal(contracts.safeL2.address);
    });

    it('should report a mismatched threshold as not ready', async function () {
      const report = await validateGovernanceTopology(ethers.provider, { ...config, safeThreshold: 3 });
      expect(report.topologyReady).to.equal(false);
      expect(report.checks.find(check => check.name === 'Safe threshold matches config')?.ok).to.equal(false);
    });

    it('should throw when the configured Safe is an EOA', async function () {
      await expectRejected(
        async () => validateGovernanceTopology(ethers.provider, { ...config, safe: await ownerA.getAddress() }),
        'has no code'
      );
    });

    it('should throw an actionable error when the configured Factory has no code', async function () {
      const eoa = await ownerA.getAddress();
      await expectRejected(
        async () => validateGovernanceTopology(ethers.provider, { ...config, factory: eoa }),
        `Factory ${eoa} has no code`
      );
    });

    it('should throw when the configured Safe is a contract that is not an official Safe proxy', async function () {
      await expectRejected(
        () => validateGovernanceTopology(ethers.provider, { ...config, safe: config.factory }),
        `not an official Safe v${SAFE_VERSION} proxy`
      );
    });
  });

  describe('governance topology validator: node owner/ops separation', function () {
    let config: GovernanceConfig;
    let factory: SyncNodeFactory;
    let separatedNode: string;
    let treasury: string;
    let governedSafe: string;

    const setOpsFromSafe = async (node: string, ops: string): Promise<void> => {
      await executeWithOwners([ownerA, ownerB], ownerA, governedSafe, {
        to: node,
        value: 0n,
        data: new Interface(['function config(address _ops)']).encodeFunctionData('config', [ops]),
        operation: SafeOperation.Call,
      });
    };

    before(async function () {
      governedSafe = await newSafe();
      const signers = await ethers.getSigners();
      const deployerAddress = await deployer.getAddress();
      const executorAddress = await signers[4].getAddress();
      treasury = await signers[7].getAddress();
      const permit2 = await (await ethers.getContractFactory('Permit2Mock')).deploy();
      await permit2.waitForDeployment();
      const engine = await (await ethers.getContractFactory('SyncEngineV2')).deploy(await permit2.getAddress());
      await engine.waitForDeployment();
      factory = await (await ethers.getContractFactory('SyncNodeFactory')).deploy(
        await engine.getAddress(),
        deployerAddress,
        deployerAddress
      );
      await factory.waitForDeployment();
      const timelock = (await new ContractFactory(timelockArtifact.abi, timelockArtifact.bytecode, deployer).deploy(
        60,
        [governedSafe],
        [executorAddress],
        deployerAddress
      )) as Contract;
      await timelock.waitForDeployment();
      const timelockAddress = await timelock.getAddress();
      for (const role of [
        GOVERNANCE_ROLES.factoryAdmin,
        GOVERNANCE_ROLES.factoryUpgrader,
        GOVERNANCE_ROLES.defaultAdmin,
      ]) {
        await (await factory.grantRole(role, timelockAddress)).wait();
      }
      await (await timelock.renounceRole(GOVERNANCE_ROLES.defaultAdmin, deployerAddress)).wait();

      await (await factory.createSpender(governedSafe)).wait();
      separatedNode = await factory.userToSpender(governedSafe);
      await setOpsFromSafe(separatedNode, treasury);

      config = {
        chainId: Number(chainId),
        safe: governedSafe,
        timelock: timelockAddress,
        factory: await factory.getAddress(),
        deployer: deployerAddress,
        timelockAdmin: deployerAddress,
        minDelay: 60,
        executors: [executorAddress],
        allowOpenExecutor: false,
        treasury,
      };
    });

    const nodeChecks = (report: Awaited<ReturnType<typeof validateGovernanceTopology>>) =>
      report.checks.filter(check => check.name.startsWith('Node '));

    it('should skip node checks when no treasury is configured', async function () {
      const report = await validateGovernanceTopology(ethers.provider, { ...config, treasury: undefined });

      expect(nodeChecks(report)).to.deep.equal([]);
      expect(report.observations.nodeSeparation).to.deep.equal([]);
    });

    it('should accept a Safe-owned node whose ops is the configured treasury', async function () {
      const report = await validateGovernanceTopology(ethers.provider, config);

      expect(nodeChecks(report)).to.have.length(3);
      expect(nodeChecks(report).every(check => check.ok && check.required)).to.equal(true);
      expect(report.topologyReady).to.equal(true);
      expect(report.observations.nodeSeparation).to.deep.equal([
        { node: getAddress(separatedNode), owner: governedSafe, ops: treasury, separated: true },
      ]);
    });

    it('should mark the topology not ready when node ops is not the configured treasury', async function () {
      const report = await validateGovernanceTopology(ethers.provider, {
        ...config,
        treasury: await outsider.getAddress(),
      });

      expect(report.topologyReady).to.equal(false);
      const failed = nodeChecks(report).filter(check => !check.ok).map(check => check.name);
      expect(failed).to.deep.equal([`Node ${getAddress(separatedNode)} ops is the treasury`]);
    });

    it('should mark the topology not ready when a node is owned by an EOA instead of the Safe', async function () {
      const eoaOwner = await ownerC.getAddress();
      await (await factory.createSpender(eoaOwner)).wait();
      const eoaNode = getAddress(await factory.userToSpender(eoaOwner));

      const report = await validateGovernanceTopology(ethers.provider, config);

      expect(report.topologyReady).to.equal(false);
      const failed = nodeChecks(report).filter(check => !check.ok).map(check => check.name);
      expect(failed).to.deep.equal([
        `Node ${eoaNode} owner is the Safe`,
        `Node ${eoaNode} ops is the treasury`,
        `Node ${eoaNode} separates owner from ops`,
      ]);
    });
  });
});
