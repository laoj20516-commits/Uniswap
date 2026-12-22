import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';
import { deploymentDomainOf } from '../scripts/v33-core.mjs';
import {
  NILE_V33_CANONICAL_TEST_USDT,
  assertTestManifestMatchesExpected,
  classifyTokenReturn,
  encodeTestTokenConstructor,
  encodeVaultConstructor,
  parseExpectedTestToken,
  parseTestTokenConfig,
  parseVaultConfig,
  resolveDeploymentDomain,
  tokenFromTestManifest,
  vaultConstructorProblems,
  vaultDeployChecks,
  V33_NILE_USDT,
} from '../scripts/v33-deploy.mjs';
import { NILE_GENESIS_BLOCK_ID } from '../scripts/v33-network.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');
const { normalizeTronAddress } = require('../scripts/tron-address.cjs');

const show = (value) => JSON.stringify(value, (_, v) => (typeof v === 'bigint' ? `${v}n` : v));

const VIRTUAL = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
const OWNERS = [
  VIRTUAL,
  'TSAxmhf1ZeJR7zWFcUh75fvrRjXAxAfzbj',
  'TFG5z9zM1Ec4pdTs3MY12ZFMkEf8FPCYX8',
];
const OPERATOR = 'TKvQtJNpvf7KbwH6nBqEbQ3i5foXvpKyLD';
const CHECKPOINT = {
  height: 72339934,
  blockId: '00000000044fd1de74d6238501208c69de9fca9cb80414177066430ce2585941',
};

const baseConfig = () => ({
  network: 'nile',
  virtualAddress: VIRTUAL,
  owners: [...OWNERS],
  operator: OPERATOR,
  token: V33_NILE_USDT.base58,
  tokenDecimals: 6,
  maxBatchItems: 10,
  maxBatchTotal: '100000000',
  checkpoint: { ...CHECKPOINT },
});

describe('v33-deploy', () => {
  it('should parse the Nile vault config and require a stable checkpoint', () => {
    const cfg = parseVaultConfig(baseConfig());
    assert.equal(cfg.owners.length, 3);
    assert.equal(cfg.virtualAddress.base58, VIRTUAL);
    assert.equal(cfg.virtualIsOwner, true);
    assert.equal(cfg.operator.base58, OPERATOR);
    assert.equal(cfg.token.hex41, V33_NILE_USDT.hex41);
    assert.equal(cfg.maxBatchItems, 10);
    assert.equal(cfg.maxBatchTotal, 100_000_000n);
    assert.deepEqual(cfg.checkpoint, CHECKPOINT);

    assert.throws(() => parseVaultConfig({ ...baseConfig(), owners: [OWNERS[0], OWNERS[1]] }), /exactly 3/);
    assert.throws(() => parseVaultConfig({ ...baseConfig(), owners: [OWNERS[0], OWNERS[0], OWNERS[1]] }), /distinct/);
    assert.throws(() => parseVaultConfig({ ...baseConfig(), operator: OWNERS[0] }), /must not be an owner/);
    assert.throws(() => parseVaultConfig({ ...baseConfig(), virtualAddress: undefined }), /virtualAddress/);
    assert.throws(() => parseVaultConfig({ ...baseConfig(), virtualAddress: V33_NILE_USDT.base58 }), /must not be the token/);
    assert.throws(() => parseVaultConfig({ ...baseConfig(), maxBatchTotal: '0' }), /positive/);
    assert.throws(() => parseVaultConfig({ ...baseConfig(), maxBatchTotal: 100000000 }), /positive decimal string|decimal/);
    assert.throws(() => parseVaultConfig({ ...baseConfig(), maxBatchItems: 0 }), /positive integer/);
    const noCp = { ...baseConfig() };
    delete noCp.checkpoint;
    assert.throws(() => parseVaultConfig(noCp), /checkpoint is required/);
    assert.throws(() => parseVaultConfig({ ...baseConfig(), checkpoint: { height: 1, blockId: 'aa' } }), /32-byte/);
  });

  it('should take the vault token from a TEST-USDT manifest and refuse anything not marked as a test token', () => {
    // Must not collide with owners / virtualAddress (TCbZ is now owners[0] + virtualAddress).
    const TEST_TOKEN = 'TLrEEZf1qREkHEBptrHrneb7RMRDGNzUFU';
    const deployTx = 'aa'.repeat(32);
    const manifest = {
      network: 'nile',
      contract: 'SyncNodeNileTestUSDT',
      symbol: 'TEST-USDT',
      decimals: 6,
      testToken: true,
      notRealUsdt: true,
      hex41: { token: normalizeTronAddress(TEST_TOKEN).hex41 },
      base58: { token: TEST_TOKEN },
      runtimeHashes: { token: '0x' + '11'.repeat(32) },
      fingerprint: { genesisBlockId: NILE_GENESIS_BLOCK_ID, ...CHECKPOINT },
      deployment: { txID: deployTx },
      solidReceipt: { txID: deployTx, blockNumber: 72340000 },
    };
    const testToken = tokenFromTestManifest(manifest);
    assert.equal(testToken.base58, TEST_TOKEN);
    assert.equal(testToken.isTestToken, true);
    assert.equal(testToken.deploymentTxID, deployTx);
    assert.equal(testToken.runtimeHash, '0x' + '11'.repeat(32));

    const raw = { ...baseConfig(), tokenManifest: 'nile-v33-test-usdt-manifest.local.json' };
    delete raw.token;
    delete raw.tokenDecimals;
    const cfg = parseVaultConfig(raw, { testToken });
    assert.equal(cfg.token.base58, TEST_TOKEN);
    assert.equal(cfg.token.isTestToken, true);
    assert.equal(cfg.token.decimals, 6);
    assert.equal(parseVaultConfig(baseConfig()).token.isTestToken, false);

    assert.throws(() => parseVaultConfig(raw), /not resolved/);
    assert.throws(() => parseVaultConfig({ ...baseConfig(), tokenManifest: 'x.json' }, { testToken }), /exactly one/);
    const neither = { ...baseConfig() };
    delete neither.token;
    assert.throws(() => parseVaultConfig(neither), /exactly one/);
    assert.throws(() => parseVaultConfig(baseConfig(), { testToken }), /raw token address/);
    assert.throws(() => parseVaultConfig({ ...baseConfig(), tokenDecimals: '6' }), /tokenDecimals/);

    for (const [field, value, reason] of [
      ['testToken', false, /TEST token/],
      ['notRealUsdt', undefined, /TEST token/],
      ['symbol', 'USDT', /SyncNodeNileTestUSDT/],
      ['contract', 'TetherToken', /SyncNodeNileTestUSDT/],
      ['decimals', 18, /decimals/],
      ['network', 'mainnet', /nile/],
      ['hex41', { token: '41' + '0'.repeat(40) }, /no token address/],
      ['fingerprint', { genesisBlockId: '00'.repeat(32) }, /pinned Nile genesis/],
      ['fingerprint', undefined, /pinned Nile genesis/],
      ['solidReceipt', undefined, /solidified deployment receipt/],
      ['solidReceipt', { txID: 'bb'.repeat(32), blockNumber: 1 }, /solidified deployment receipt/],
      ['runtimeHashes', undefined, /runtimeHashes\.token/],
    ]) {
      assert.throws(() => tokenFromTestManifest({ ...manifest, [field]: value }), reason, field);
    }
  });

  it('should bind the vault to the expected TEST token address and deployment txID', () => {
    const pin = NILE_V33_CANONICAL_TEST_USDT;
    assert.equal(parseExpectedTestToken({ base58: pin.base58, deploymentTxID: pin.deploymentTxID }).hex41, pin.hex41);

    const manifest = {
      network: 'nile',
      contract: 'SyncNodeNileTestUSDT',
      symbol: 'TEST-USDT',
      decimals: 6,
      testToken: true,
      notRealUsdt: true,
      hex41: { token: pin.hex41 },
      base58: { token: pin.base58 },
      runtimeHashes: { token: '0x' + '22'.repeat(32) },
      fingerprint: { genesisBlockId: NILE_GENESIS_BLOCK_ID, ...CHECKPOINT },
      deployment: { txID: pin.deploymentTxID },
      solidReceipt: { txID: pin.deploymentTxID, blockNumber: 72340515 },
    };
    assert.equal(assertTestManifestMatchesExpected(manifest, pin).base58, pin.base58);

    assert.throws(
      () => assertTestManifestMatchesExpected(manifest, { ...pin, base58: 'TNCfZEz45wCo5gFxXi6rxGrJWesb7SFwUD' }),
      /≠ expectedTestToken/,
    );
    assert.throws(
      () => assertTestManifestMatchesExpected(manifest, { ...pin, deploymentTxID: 'bc'.repeat(32) }),
      /deployment txID/,
    );
    assert.throws(() => parseExpectedTestToken(undefined), /required/);
    assert.throws(() => parseExpectedTestToken({ base58: pin.base58 }), /deploymentTxID/);
  });

  it('should parse the TEST token config and encode its constructor', () => {
    const good = { network: 'nile', initialHolder: OPERATOR, initialSupply: '1000000000', checkpoint: { ...CHECKPOINT } };
    const cfg = parseTestTokenConfig(good);
    assert.equal(cfg.initialHolder.base58, OPERATOR);
    assert.equal(cfg.initialSupply, 1_000_000_000n);
    assert.deepEqual(cfg.checkpoint, CHECKPOINT);
    for (const bad of [
      { ...good, network: 'mainnet' },
      { ...good, initialHolder: 'nope' },
      { ...good, initialSupply: '0' },
      { ...good, initialSupply: 1000 },
      { ...good, initialSupply: '1e9' },
      { ...good, checkpoint: undefined },
      { ...good, checkpoint: { height: '72339934', blockId: CHECKPOINT.blockId } },
    ]) {
      assert.throws(() => parseTestTokenConfig(bad), undefined, show(bad));
    }
    const [holder, supply] = ethers.AbiCoder.defaultAbiCoder().decode(
      ['address', 'uint256'],
      '0x' + encodeTestTokenConstructor({ initialHolderHex41: cfg.initialHolder.hex41, initialSupply: cfg.initialSupply }),
    );
    assert.equal(holder.toLowerCase(), '0x' + cfg.initialHolder.hex41.slice(2));
    assert.equal(supply, 1_000_000_000n);
  });

  it('should report every constructor field that does not decode back to the config', () => {
    const cfg = parseVaultConfig(baseConfig());
    const domain = ethers.id('domain');
    const args = {
      tokenHex41: cfg.token.hex41,
      ownersHex41: cfg.owners.map((o) => o.hex41),
      virtualAddressHex41: cfg.virtualAddress.hex41,
      deploymentDomain: domain,
      maxBatchItems: cfg.maxBatchItems,
      maxBatchTotal: cfg.maxBatchTotal,
    };
    assert.deepEqual(vaultConstructorProblems(encodeVaultConstructor(args), { config: cfg, deploymentDomain: domain }), []);
    const swapped = encodeVaultConstructor({ ...args, ownersHex41: [args.ownersHex41[1], args.ownersHex41[0], args.ownersHex41[2]], maxBatchTotal: 1n });
    assert.deepEqual(vaultConstructorProblems(swapped, { config: cfg, deploymentDomain: domain }), ['owners[0]', 'owners[1]', 'maxBatchTotal']);
    assert.deepEqual(vaultConstructorProblems(encodeVaultConstructor(args), { config: cfg, deploymentDomain: ethers.id('other') }), ['deploymentDomain']);
    assert.deepEqual(vaultConstructorProblems('zz', { config: cfg, deploymentDomain: domain }), ['parameter does not decode as the vault constructor']);
  });

  it('should encode constructor args including virtualAddress (no ignoreTransferReturn flag)', () => {
    const cfg = parseVaultConfig(baseConfig());
    const domain = deploymentDomainOf({
      network: 'nile',
      genesisBlockId: '11'.repeat(32),
      checkpointHeight: 42,
      checkpointBlockId: '22'.repeat(32),
    });
    const parameter = encodeVaultConstructor({
      tokenHex41: cfg.token.hex41,
      ownersHex41: cfg.owners.map((o) => o.hex41),
      virtualAddressHex41: cfg.virtualAddress.hex41,
      deploymentDomain: domain,
      maxBatchItems: cfg.maxBatchItems,
      maxBatchTotal: cfg.maxBatchTotal,
    });
    const decoded = ethers.AbiCoder.defaultAbiCoder().decode(
      ['address', 'address[3]', 'address', 'bytes32', 'uint256', 'uint256'],
      '0x' + parameter,
    );
    assert.equal(decoded.length, 6);
    assert.equal(decoded[0].toLowerCase(), '0x' + cfg.token.hex41.slice(2));
    assert.equal(decoded[2].toLowerCase(), '0x' + cfg.virtualAddress.hex41.slice(2));
    assert.equal(decoded[4], 10n);
    assert.equal(decoded[5], 100_000_000n);
  });

  it('should pin the config checkpoint into the domain and ignore solid head for identity', () => {
    const pinned = resolveDeploymentDomain({
      network: 'nile',
      genesisBlockId: 'aa'.repeat(32),
      checkpoint: { height: 7, blockId: 'cc'.repeat(32) },
      solidHead: { height: 100, blockId: 'bb'.repeat(32) },
    });
    assert.equal(pinned.checkpointHeight, 7);
    assert.equal(pinned.checkpointBlockId, 'cc'.repeat(32));
    assert.equal(
      pinned.deploymentDomain,
      deploymentDomainOf({
        network: 'nile',
        genesisBlockId: 'aa'.repeat(32),
        checkpointHeight: 7,
        checkpointBlockId: 'cc'.repeat(32),
      }),
    );
  });

  it('should classify token returndata for preflight (empty/true/false/malformed/revert)', () => {
    assert.equal(classifyTokenReturn('', true), 'empty');
    assert.equal(classifyTokenReturn('0x' + '0'.repeat(63) + '1', true), 'ok');
    assert.equal(classifyTokenReturn('0'.repeat(64), true), 'false');
    assert.equal(classifyTokenReturn('abcd', true), 'malformed');
    assert.equal(classifyTokenReturn('0'.repeat(64), false), 'revert');
  });

  it('should fail vault deploy checks when any on-chain field drifts from the config or fingerprint', () => {
    const cfg = parseVaultConfig(baseConfig());
    const fingerprint = resolveDeploymentDomain({
      network: 'nile',
      genesisBlockId: '11'.repeat(32),
      checkpoint: { height: 1, blockId: '22'.repeat(32) },
      solidHead: null,
    });
    const ownerEvms = cfg.owners.map((o) => '0x' + o.hex41.slice(2));
    const good = {
      token: '0x' + cfg.token.hex41.slice(2),
      virtualAddress: '0x' + cfg.virtualAddress.hex41.slice(2),
      isVirtualMultisigMember: true,
      deploymentDomain: fingerprint.deploymentDomain,
      maxBatchItems: 10n,
      maxBatchTotal: 100_000_000n,
      governanceEpoch: 0n,
      paused: false,
      owners: ownerEvms,
      ownerFlags: { deployer: false, operator: false, owner0: true, owner1: true, owner2: true },
    };
    const ok = vaultDeployChecks({
      config: cfg,
      fingerprint,
      onChain: good,
      deployerHex41: normalizeTronAddress(OPERATOR).hex41,
    });
    assert.equal(ok.every((c) => c.pass), true, show(ok.filter((c) => !c.pass)));

    const badDomain = vaultDeployChecks({
      config: cfg,
      fingerprint,
      onChain: { ...good, deploymentDomain: ethers.id('wrong') },
      deployerHex41: cfg.operator.hex41,
    });
    assert.equal(badDomain.some((c) => c.name.includes('deploymentDomain') && !c.pass), true);
  });
});
