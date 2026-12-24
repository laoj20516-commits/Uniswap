import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {engineDependencies} from '../engine-deps.mjs';

// BIP39 reference vector; addresses cross-checked against TronLink / MetaMask for index 0.
const MNEMONIC = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';

let bridge;
let outdir;

test.before(async () => {
  outdir = await mkdtemp(path.join(tmpdir(), 'engine-bridge-'));
  await build({
    entryPoints: [new URL('../src/engine-bridge.mjs', import.meta.url).pathname.replace(/^\/(\w:)/, '$1')],
    outfile: path.join(outdir, 'bridge.mjs'),
    bundle: true, format: 'esm', platform: 'browser', logLevel: 'error',
    plugins: [engineDependencies],
    inject: [new URL('../src/engine-globals.mjs', import.meta.url).pathname.replace(/^\/(\w:)/, '$1')],
    banner: {js: "import {createRequire as __cr} from 'node:module'; const require = __cr(import.meta.url);"},
  });
  bridge = await import(pathToFileURL(path.join(outdir, 'bridge.mjs')).href);
});

test.after(() => outdir && rm(outdir, {recursive: true, force: true}));

test('should derive TRON and EVM accounts from the reference mnemonic', () => {
  assert.equal(bridge.validateMnemonic(MNEMONIC), true);
  const account = bridge.deriveAccount({mnemonic: MNEMONIC, accountIndex: 0, addressIndex: 0});
  assert.equal(account.tron.path, "m/44'/195'/0'/0/0");
  assert.equal(account.tron.address, 'TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH');
  assert.equal(account.evm.path, "m/44'/60'/0'/0/0");
  assert.equal(account.evm.address, '0x9858EfFD232B4033E47d90003D41EC34EcaEda94');
});

test('should generate valid 12-word mnemonics and reject a corrupted checksum', () => {
  const mnemonic = bridge.generateMnemonic();
  assert.equal(mnemonic.split(' ').length, 12);
  assert.equal(bridge.validateMnemonic(mnemonic), true);
  assert.equal(bridge.validateMnemonic(MNEMONIC.replace(/about$/, 'abandon')), false);
});

test('should round-trip TRON message signatures for v1 and v2', async () => {
  const {tron} = bridge.deriveAccount({mnemonic: MNEMONIC, accountIndex: 0, addressIndex: 0});
  const hexMessage = Buffer.from('syncnode').toString('hex');
  const v1 = await bridge.tronTools.signMessage(tron.privateKey, hexMessage, false);
  assert.equal(await bridge.tronTools.verifyMessage(hexMessage, v1, tron.address, false), true);
  const v2 = await bridge.tronTools.signMessage(tron.privateKey, 'syncnode', true);
  assert.equal(await bridge.tronTools.verifyMessage('syncnode', v2, tron.address, true), tron.address);
});

test('should round-trip EVM personal message signatures', async () => {
  const {evm} = bridge.deriveAccount({mnemonic: MNEMONIC, accountIndex: 0, addressIndex: 0});
  const signature = await bridge.evmTools.signMessage(evm.privateKey, 'syncnode');
  assert.equal(bridge.evmTools.verifyMessage(signature, 'syncnode', evm.address), true);
  assert.equal(bridge.evmTools.verifyMessage(signature, 'other', evm.address), false);
});

test('should sign an EIP-1559 EVM transaction recoverable to the derived sender', async () => {
  const {evm} = bridge.deriveAccount({mnemonic: MNEMONIC, accountIndex: 0, addressIndex: 0});
  const signed = await bridge.evmTools.signTransaction(evm.privateKey, {
    type: 2, nonce: 0, to: '0x000000000000000000000000000000000000dEaD', value: '0x1', gasLimit: '0x5208',
    maxFeePerGas: '0x3b9aca00', maxPriorityFeePerGas: '0x3b9aca00', chainId: 11155111,
  }, 11155111, true);
  assert.match(signed.raw, /^0x02/);
  assert.match(signed.hash, /^0x[\da-f]{64}$/);
  assert.equal(signed.from.toLowerCase(), evm.address.toLowerCase());
});

test('should sign a TRON transaction without mutating the unsigned copy', async () => {
  const {tron} = bridge.deriveAccount({mnemonic: MNEMONIC, accountIndex: 0, addressIndex: 0});
  const {TronWeb} = await import('tronweb');
  const offline = new TronWeb({fullHost: 'http://127.0.0.1:9'});
  const unsigned = {
    visible: false,
    txID: '',
    raw_data: {
      contract: [{
        parameter: {value: {amount: 1, owner_address: TronWeb.address.toHex(tron.address),
          to_address: TronWeb.address.toHex('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t')},
        type_url: 'type.googleapis.com/protocol.TransferContract'},
        type: 'TransferContract',
      }],
      ref_block_bytes: '0000', ref_block_hash: '0000000000000000', expiration: 1_900_000_000_000, timestamp: 1_800_000_000_000,
    },
  };
  const pb = offline.utils.transaction.txJsonToPb(unsigned);
  unsigned.raw_data_hex = offline.utils.bytes.byteArray2hexStr(pb.getRawData().serializeBinary()).toLowerCase();
  unsigned.txID = offline.utils.transaction.txPbToTxID(pb).replace(/^0x/, '');
  const signed = await bridge.tronTools.signTransaction(tron.privateKey, unsigned);
  assert.equal(unsigned.signature, undefined);
  assert.equal(signed.txID, unsigned.txID);
  assert.match(signed.signature[0], /^[\da-f]{130}$/i);
});

test('should report neither Ledger transport when WebHID and Web Bluetooth are unavailable', () => {
  globalThis.window ??= {navigator: {}};
  assert.deepEqual(bridge.ledger.supported(), {hid: false, ble: false});
});

test('should route engine Ledger calls through the selected transport', async () => {
  globalThis.window ??= {navigator: {}};
  const path = bridge.ledger.derivePath('tron', 0, 0);
  bridge.ledger.setTransport('hid');
  await assert.rejects(bridge.ledger.address('tron', path), /navigator\.hid is not supported/);
  bridge.ledger.setTransport('ble');
  await assert.rejects(bridge.ledger.address('tron', path), /web bluetooth not supported/);
  await assert.rejects(bridge.ledger.sign('evm', 'syncnode', "m/44'/60'/0'/0/0"), /web bluetooth not supported/);
  assert.deepEqual(bridge.ledger.bleConnection(), {connected: false});
  assert.throws(() => bridge.ledger.setTransport('usb'), /未知的 Ledger 连接方式/);
  bridge.ledger.setTransport('hid');
});
