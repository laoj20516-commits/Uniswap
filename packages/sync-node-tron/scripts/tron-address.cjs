// TRON address forms and TVM CREATE2 prediction for SyncNodeFactory, without network access.
// Forms: Base58Check "T…" (34 chars), hex "41" + 20 bytes, and the 20-byte "0x…" form used inside ABI payloads.
const fs = require('node:fs');
const path = require('node:path');
const { ethers } = require('ethers');

const TVM_CREATE2_PREFIX = '0x41';
const EVM_CREATE2_PREFIX = '0xff';
const HEX20 = /^0x[0-9a-fA-F]{40}$/;
const HEX41 = /^(0x)?41[0-9a-fA-F]{40}$/;
const BASE58 = /^T[1-9A-HJ-NP-Za-km-z]{33}$/;

function checksum(payloadHex) {
  return ethers.dataSlice(ethers.sha256(ethers.sha256(payloadHex)), 0, 4);
}

function fromEvm(evm) {
  const body = evm.slice(2).toLowerCase();
  const payload = '0x41' + body;
  return { base58: ethers.encodeBase58(ethers.concat([payload, checksum(payload)])), hex41: '41' + body, evm: '0x' + body };
}

/** Returns { base58, hex41, evm } for any supported form, or null for anything malformed (never throws). */
function normalizeTronAddress(input) {
  if (typeof input !== 'string') return null;
  const value = input.trim();
  if (HEX20.test(value)) return fromEvm(value);
  if (HEX41.test(value)) return fromEvm('0x' + value.replace(/^0x/, '').slice(2));
  if (!BASE58.test(value)) return null;
  let raw;
  try {
    raw = ethers.toBeHex(ethers.decodeBase58(value), 25);
  } catch {
    return null;
  }
  const payload = ethers.dataSlice(raw, 0, 21);
  if (ethers.dataSlice(raw, 21) !== checksum(payload) || !payload.startsWith('0x41')) return null;
  return fromEvm('0x' + payload.slice(4));
}

function requireAddress(input, label) {
  const a = normalizeTronAddress(input);
  if (!a) throw Error('Invalid TRON address for ' + label);
  return a;
}

function create2Address({ prefix, deployer, salt, initCode }) {
  if (prefix !== TVM_CREATE2_PREFIX && prefix !== EVM_CREATE2_PREFIX) throw Error('Unknown CREATE2 prefix');
  const hash = ethers.keccak256(ethers.concat([prefix, requireAddress(deployer, 'deployer').evm, salt, ethers.keccak256(initCode)]));
  return ethers.getAddress(ethers.dataSlice(hash, 12)).toLowerCase();
}

function loadProxyBytecode(buildDir = path.resolve(__dirname, '../build-tvm')) {
  const artifact = JSON.parse(fs.readFileSync(path.join(buildDir, 'TRC1967Proxy.json'), 'utf8'));
  return '0x' + artifact.evm.bytecode.object;
}

/** Mirrors SyncNodeFactory._spenderSalt / _spenderInitCode / _computeSpenderAddress on TVM. */
function predictSpenderAddress({ factory, implementation, owner, nonce, proxyBytecode = loadProxyBytecode() }) {
  const f = requireAddress(factory, 'factory').evm;
  const impl = requireAddress(implementation, 'implementation').evm;
  const o = requireAddress(owner, 'owner').evm;
  if (typeof nonce !== 'bigint' && !(Number.isSafeInteger(nonce) && nonce >= 0)) throw Error('Invalid nonce');
  const coder = ethers.AbiCoder.defaultAbiCoder();
  const salt = ethers.keccak256(coder.encode(['address', 'uint256'], [o, nonce]));
  const initData = new ethers.Interface(['function initialize(address,address)']).encodeFunctionData('initialize', [o, f]);
  const initCode = ethers.concat([proxyBytecode, coder.encode(['address', 'bytes'], [impl, initData])]);
  return normalizeTronAddress(create2Address({ prefix: TVM_CREATE2_PREFIX, deployer: f, salt, initCode }));
}

module.exports = {
  TVM_CREATE2_PREFIX,
  EVM_CREATE2_PREFIX,
  normalizeTronAddress,
  create2Address,
  loadProxyBytecode,
  predictSpenderAddress,
};
