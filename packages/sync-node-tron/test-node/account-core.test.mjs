import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { NILE } from '../scripts/gov-core.mjs';
import {
  tip712ChainId,
  accountDomainSeparator,
  executeTypedData,
  hashExecute,
  hashMessage,
  tronSignedMessageDigest,
  tronExecuteTypedData,
  predictAccountAddress,
  webAuthnClientDataJSON,
  encodeSignatures,
  ACCOUNT_NAME,
  ACCOUNT_VERSION,
  P256_N,
  p256LowS,
  k1SignerIdOf,
  p256SignerIdOf,
  sortSignatures,
  webAuthnAuthenticatorData,
  webAuthnSignedBytes,
  encodeWebAuthnAuth,
  accountInitData,
  webAuthnOriginHash,
  webAuthnOriginProblem,
  webAuthnPolicyInit,
  webAuthnRpIdHash,
  EXECUTED_EVENT_ABI,
  executedEventProblem,
} from '../scripts/account-core.mjs';
import { generateKeyPairSync, sign as cryptoSign, verify as cryptoVerify } from 'node:crypto';
import { currentBuildId, loadArtifacts, root } from '../scripts/chain.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');
const { EVM_CREATE2_PREFIX, normalizeTronAddress } = require('../scripts/tron-address.cjs');

const account = '41' + '11'.repeat(20);
const token = '41' + '22'.repeat(20);
const permit2 = '41' + '33'.repeat(20);

test('tip712ChainId masks to uint32 the same way TIP712Upgradeable does', () => {
  assert.equal(tip712ChainId(NILE.chainId), Number(BigInt(NILE.chainId) & 0xffffffffn));
  assert.equal(tip712ChainId(1), 1);
  assert.throws(() => tip712ChainId(-1), /non-negative/);
});

test('hashExecute matches the Solidity struct + TIP-712 domain formula', () => {
  const calls = [{ targetHex41: token, value: 0, data: '0x095ea7b3' }];
  const checks = [{ targetHex41: token, data: '0x70a08231', resultHash: ethers.id('ok') }];
  const nonce = 0;
  const deadline = 1_700_000_000;
  const typed = executeTypedData({ chainId: NILE.chainId, accountHex41: account, calls, checks, nonce, deadline });
  const digest = hashExecute(ethers, { chainId: NILE.chainId, accountHex41: account, calls, checks, nonce, deadline });

  const callHash = ethers.keccak256(
    ethers.AbiCoder.defaultAbiCoder().encode(
      ['bytes32', 'address', 'uint256', 'bytes32'],
      [ethers.id('Call(address target,uint256 value,bytes data)'), typed.message.calls[0].target, 0, ethers.keccak256('0x095ea7b3')],
    ),
  );
  const checkHash = ethers.keccak256(
    ethers.AbiCoder.defaultAbiCoder().encode(
      ['bytes32', 'address', 'bytes32', 'bytes32'],
      [
        ethers.id('Check(address target,bytes data,bytes32 resultHash)'),
        typed.message.checks[0].target,
        ethers.keccak256('0x70a08231'),
        ethers.id('ok'),
      ],
    ),
  );
  const structHash = ethers.keccak256(
    ethers.AbiCoder.defaultAbiCoder().encode(
      ['bytes32', 'bytes32', 'bytes32', 'uint256', 'uint256'],
      [
        ethers.id(
          'Execute(Call[] calls,Check[] checks,uint256 nonce,uint256 deadline)Call(address target,uint256 value,bytes data)Check(address target,bytes data,bytes32 resultHash)',
        ),
        ethers.keccak256(ethers.concat([callHash])),
        ethers.keccak256(ethers.concat([checkHash])),
        nonce,
        deadline,
      ],
    ),
  );
  const domain = accountDomainSeparator(ethers, { chainId: NILE.chainId, accountHex41: account });
  assert.equal(digest, ethers.keccak256(ethers.concat([ethers.toUtf8Bytes('\x19\x01'), domain, structHash])));
  assert.equal(typed.domain.name, ACCOUNT_NAME);
  assert.equal(typed.domain.version, ACCOUNT_VERSION);
  assert.equal(typed.domain.chainId, tip712ChainId(NILE.chainId));
});

test('tronExecuteTypedData keeps the same digest as the EVM-address form when hashed by tronweb rules', () => {
  const { utils: tronUtils } = require('tronweb');
  const calls = [{ targetHex41: token, value: 0n, data: '0x01' }];
  const typed = executeTypedData({
    chainId: NILE.chainId,
    accountHex41: account,
    calls,
    checks: [],
    nonce: 3,
    deadline: 1_800_000_000,
  });
  const evmDigest = ethers.TypedDataEncoder.hash(typed.domain, typed.types, typed.message);
  const tron = tronExecuteTypedData(typed, (hex41) => normalizeTronAddress(hex41).base58);
  // tronweb hashes Base58 verifyingContract / targets as their 20-byte bodies — same digest as EVM form.
  assert.equal(tronUtils.typedData.hashTypedData(tron.domain, tron.types, tron.message), evmDigest);
});

test('hashMessage and tronSignedMessageDigest are stable and distinct', () => {
  const h = ethers.id('permit');
  const msg = hashMessage(ethers, { chainId: NILE.chainId, accountHex41: account, hash: h });
  const personal = tronSignedMessageDigest(ethers, msg);
  assert.match(msg, /^0x[0-9a-f]{64}$/);
  assert.notEqual(msg, personal);
  assert.equal(tronSignedMessageDigest(ethers, msg), personal);
});

test('predictAccountAddress uses TIP-26 0x41 and the factory build\'s TRC1967Proxy', (t) => {
  if (!fs.existsSync(path.join(root, 'build-tvm/TRC1967Proxy.json'))) return t.skip('run compile:tvm first');
  const artifacts = loadArtifacts();
  assert.equal(artifacts.buildId, currentBuildId());
  const factory = '41' + 'aa'.repeat(20);
  const impl = '41' + 'bb'.repeat(20);
  const owner = '0x' + 'cc'.repeat(20);
  const signers = [[1, owner, ethers.ZeroHash, ethers.ZeroHash, 1n]];
  const salt = ethers.id('account-salt');
  const a = predictAccountAddress({
    factoryHex41: factory,
    implementationHex41: impl,
    signers,
    threshold: 1n,
    salt,
    proxyBytecode: '0x' + artifacts.TRC1967Proxy.bytecode,
    ethers,
  });
  assert.match(a.base58, /^T/);
  const frozen = loadArtifacts('0.8.25-paris');
  const b = predictAccountAddress({
    factoryHex41: factory,
    implementationHex41: impl,
    signers,
    threshold: 1n,
    salt,
    proxyBytecode: '0x' + frozen.TRC1967Proxy.bytecode,
    ethers,
  });
  assert.notEqual(a.evm, b.evm);
});

test('predictAccountAddress matches EvmCreate2SyncAccountFactory.predictAccount* on the shared vectors', (t) => {
  const outFile = path.join(root, 'out/TRC1967Proxy.sol/TRC1967Proxy.json');
  if (!fs.existsSync(outFile)) return t.skip('run forge build first');
  const v = JSON.parse(fs.readFileSync(path.join(root, 'test/fixtures/account-prediction-vectors.json'), 'utf8'));
  const proxyBytecode = JSON.parse(fs.readFileSync(outFile, 'utf8')).bytecode.object;
  // Foundry checks the same hash against type(TRC1967Proxy).creationCode, so both sides hash the same initcode prefix.
  assert.equal(ethers.keccak256(proxyBytecode), v.proxyCreationCodeHash);
  const signers = [[2, ethers.ZeroAddress, v.qx, v.qy, 1n]];
  assert.equal(p256SignerIdOf(ethers, { qx: v.qx, qy: v.qy }), v.signerId);
  const predict = (webAuthnPolicies) =>
    predictAccountAddress({
      factoryHex41: '41' + v.factory.slice(2),
      implementationHex41: '41' + v.implementation.slice(2),
      signers,
      threshold: 1n,
      webAuthnPolicies,
      salt: v.salt,
      proxyBytecode,
      create2Prefix: EVM_CREATE2_PREFIX,
      ethers,
    }).evm;
  const policy = (originHashes) => [{ signerId: v.signerId, rpIdHash: v.rpIdHash, originHashes }];
  assert.equal(predict(undefined), v.predictedNoPolicy.toLowerCase());
  assert.equal(predict([]), v.predictedEmptyPolicies.toLowerCase());
  assert.equal(predict(policy(v.originHashesA)), v.predictedPolicyA.toLowerCase());
  assert.equal(predict(policy(v.originHashesB)), v.predictedPolicyB.toLowerCase());
  assert.equal(new Set([v.predictedNoPolicy, v.predictedEmptyPolicies, v.predictedPolicyA, v.predictedPolicyB]).size, 4);
  const otherRp = [{ signerId: v.signerId, rpIdHash: webAuthnRpIdHash(ethers, 'example.org'), originHashes: v.originHashesA }];
  assert.notEqual(predict(otherRp), v.predictedPolicyA.toLowerCase());
});

test('accountInitData refuses the policies SyncAccount._setWebAuthnPolicies would revert on', () => {
  const qx = ethers.id('x');
  const qy = ethers.id('y');
  const signerId = p256SignerIdOf(ethers, { qx, qy });
  const signers = [[1, '0x' + 'cc'.repeat(20), ethers.ZeroHash, ethers.ZeroHash, 1n], [2, ethers.ZeroAddress, qx, qy, 1n]];
  const rpIdHash = webAuthnRpIdHash(ethers, 'example.com');
  const o = (s) => webAuthnOriginHash(ethers, s);
  const bad = (policies, re) => assert.throws(() => accountInitData(ethers, { signers, threshold: 1n, webAuthnPolicies: policies }), re);
  bad([{ signerId: k1SignerIdOf('41' + 'cc'.repeat(20)), rpIdHash, originHashes: [o('https://a.example.com')] }], /not a P256 signer/);
  bad([{ signerId, rpIdHash: ethers.ZeroHash, originHashes: [o('https://a.example.com')] }], /rpIdHash/);
  bad([{ signerId, rpIdHash, originHashes: [] }], /1\.\.4/);
  bad([{ signerId, rpIdHash, originHashes: [1, 2, 3, 4, 5].map((i) => o(`https://a${i}.example.com`)) }], /1\.\.4/);
  bad([{ signerId, rpIdHash, originHashes: [ethers.keccak256('0x')] }], /keccak256/);
  bad([{ signerId, rpIdHash, originHashes: [o('https://a.example.com'), o('https://a.example.com')] }], /duplicate/);
  bad(
    [
      { signerId, rpIdHash, originHashes: [o('https://a.example.com')] },
      { signerId, rpIdHash, originHashes: [o('https://b.example.com')] },
    ],
    /twice/,
  );
  const good = accountInitData(ethers, { signers, threshold: 1n, webAuthnPolicies: [{ signerId, rpIdHash, originHashes: [o('https://a.example.com')] }] });
  assert.equal(good.slice(0, 10), ethers.id('initializeWithWebAuthn((uint8,address,bytes32,bytes32,uint64)[],uint64,(bytes32,bytes32,bytes32[])[])').slice(0, 10));
  assert.equal(accountInitData(ethers, { signers, threshold: 1n }).slice(0, 10), ethers.id('initialize((uint8,address,bytes32,bytes32,uint64)[],uint64)').slice(0, 10));
});

test('webAuthnOriginProblem accepts only origins exactly as clients serialize them', () => {
  const ok = [
    'https://wallet.example.com',
    'https://example.com:8443',
    'http://localhost:8792',
    'http://127.0.0.1:5173',
    'https://xn--bcher-kva.example',
    'android:apk-key-hash:' + Buffer.alloc(32, 7).toString('base64url'),
  ];
  for (const origin of ok) assert.equal(webAuthnOriginProblem(origin), null, origin);
  const bad = [
    '',
    'https://Wallet.example.com',
    'https://wallet.example.com/',
    'https://wallet.example.com:443',
    'http://localhost:80',
    'https://wallet.example.com:0',
    'https://wallet.example.com:65536',
    'https://wallet.example.com:08443',
    'http://wallet.example.com',
    'https://bücher.example',
    'https://wallet.example.com?x',
    'https://"evil".com',
    'https://evil\\.com',
    'chrome-extension://abc',
    'android:apk-key-hash:short',
    'https://' + 'a'.repeat(250) + '.com',
  ];
  for (const origin of bad) assert.notEqual(webAuthnOriginProblem(origin), null, origin);
  assert.equal(webAuthnOriginProblem('https://wallet.example.com', { rpId: 'example.com' }), null);
  assert.equal(webAuthnOriginProblem('https://example.com', { rpId: 'example.com' }), null);
  assert.match(webAuthnOriginProblem('https://notexample.com', { rpId: 'example.com' }), /subdomain/);
  assert.throws(() => webAuthnPolicyInit(ethers, { signerId: ethers.ZeroHash, rpId: 'example.com', origins: ['https://evil.com'] }), /subdomain/);
  assert.throws(() => webAuthnRpIdHash(ethers, 'Example.com'), /rpId/);
});

test('webAuthnClientDataJSON builds the L3 prefix form byte for byte', () => {
  const digest = ethers.id('challenge');
  const json = webAuthnClientDataJSON(ethers, { digest, origin: 'https://example.test' });
  const challenge = Buffer.from(digest.slice(2), 'hex').toString('base64url');
  assert.equal(json, `{"type":"webauthn.get","challenge":"${challenge}","origin":"https://example.test","crossOrigin":false}`);
  assert.throws(() => webAuthnClientDataJSON(ethers, { digest, origin: 'https://example.test/' }), /scheme/);
});

test('encodeSignatures round-trips SyncAccount.Signature[]', () => {
  const sigs = [
    { scheme: 1, signerId: ethers.ZeroHash, data: '0xabcd' },
    { scheme: 3, signerId: ethers.id('p256'), data: '0x' + '11'.repeat(64) },
  ];
  const encoded = encodeSignatures(ethers, sigs);
  const [decoded] = ethers.AbiCoder.defaultAbiCoder().decode(['tuple(uint8,bytes32,bytes)[]'], encoded);
  assert.equal(Number(decoded[0][0]), 1);
  assert.equal(decoded[1][1], ethers.id('p256'));
});

test('p256LowS keeps low s, flips high s to n - s, and rejects out-of-range values', () => {
  assert.equal(p256LowS(1n), 1n);
  assert.equal(p256LowS(P256_N - 1n), 1n);
  assert.equal(p256LowS(P256_N >> 1n), P256_N >> 1n);
  assert.equal(p256LowS((P256_N >> 1n) + 1n), P256_N - ((P256_N >> 1n) + 1n));
  assert.throws(() => p256LowS(0n), /out of range/);
  assert.throws(() => p256LowS(P256_N), /out of range/);
});

test('signer ids match SyncAccount.k1SignerId / p256SignerId and signatures sort ascending', () => {
  assert.equal(k1SignerIdOf(account), '0x' + '0'.repeat(24) + '11'.repeat(20));
  const qx = ethers.id('x');
  const qy = ethers.id('y');
  assert.equal(p256SignerIdOf(ethers, { qx, qy }), ethers.keccak256(ethers.concat([qx, qy])));
  const sorted = sortSignatures([{ signerId: ethers.id('b') }, { signerId: k1SignerIdOf(account) }, { signerId: '0x' + 'ff'.repeat(32) }]);
  assert.deepEqual(sorted.map((s) => BigInt(s.signerId) <= BigInt(sorted.at(-1).signerId)), [true, true, true]);
  assert.equal(sorted[0].signerId, k1SignerIdOf(account));
  assert.equal(sorted[2].signerId, '0x' + 'ff'.repeat(32));
});

test('WebAuthn assertion encoding: 37-byte authenticatorData, indices into clientDataJSON, verifiable P-256 signature', () => {
  const digest = ethers.id('execute digest');
  const authenticatorData = webAuthnAuthenticatorData(ethers, { rpId: 'localhost', flags: 0x05, signCount: 7 });
  assert.equal(ethers.getBytes(authenticatorData).length, 37);
  assert.equal(ethers.dataSlice(authenticatorData, 0, 32), ethers.sha256(ethers.toUtf8Bytes('localhost')));
  assert.equal(ethers.dataSlice(authenticatorData, 32, 33), '0x05');
  assert.equal(ethers.dataSlice(authenticatorData, 33), '0x00000007');
  assert.throws(() => webAuthnAuthenticatorData(ethers, { rpId: 'localhost', flags: 256 }), /one byte/);

  const clientDataJSON = webAuthnClientDataJSON(ethers, { digest });
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const signed = Buffer.from(ethers.getBytes(webAuthnSignedBytes(ethers, { authenticatorData, clientDataJSON })));
  const raw = cryptoSign('sha256', signed, { key: privateKey, dsaEncoding: 'ieee-p1363' });
  const r = BigInt('0x' + raw.subarray(0, 32).toString('hex'));
  const s = p256LowS(BigInt('0x' + raw.subarray(32).toString('hex')));
  const p1363 = Buffer.from(ethers.concat([ethers.toBeHex(r, 32), ethers.toBeHex(s, 32)]).slice(2), 'hex');
  assert.ok(cryptoVerify('sha256', signed, { key: publicKey, dsaEncoding: 'ieee-p1363' }, p1363), 'low-s form still verifies');

  const encoded = encodeWebAuthnAuth(ethers, { r, s, authenticatorData, clientDataJSON });
  const [auth] = ethers.AbiCoder.defaultAbiCoder().decode(['tuple(bytes32,bytes32,uint256,uint256,bytes,string)'], encoded);
  assert.equal(BigInt(auth[0]), r);
  assert.equal(BigInt(auth[1]), s);
  assert.equal(clientDataJSON.slice(Number(auth[3])).startsWith('"type":"webauthn.get"'), true);
  assert.equal(clientDataJSON.slice(Number(auth[2])).startsWith(`"challenge":"${Buffer.from(digest.slice(2), 'hex').toString('base64url')}"`), true);
  assert.equal(auth[4], authenticatorData);
  assert.throws(() => encodeWebAuthnAuth(ethers, { r, s, authenticatorData, clientDataJSON: '{}' }), /lacks type or challenge/);
});

test('should read the plan nonce from the account Executed log so later plans do not invalidate older evidence', () => {
  const account = '417826e5ed3d8e31ac11a6824e00911b12759c5481';
  const relayer = '41bb00000000000000000000000000000000000002';
  const iface = new ethers.Interface(EXECUTED_EVENT_ABI);
  const encoded = iface.encodeEventLog('Executed', [ethers.id('calls'), ethers.id('checks'), 3n, '0x' + relayer.slice(2), 1n]);
  const info = {
    log: [{
      address: account.slice(2),
      topics: encoded.topics.map((t) => t.slice(2)),
      data: encoded.data.slice(2),
    }],
  };
  assert.equal(executedEventProblem(ethers, info, { accountHex41: account, nonce: 3n, submitterHex41: relayer }), null);
  assert.equal(executedEventProblem(ethers, info, { accountHex41: account, nonce: '3' }), null);
  // A later live nonce of 5 must not be consulted; only the log's nonce 3 matters.
  assert.match(executedEventProblem(ethers, info, { accountHex41: account, nonce: 4n }), /not the plan nonce 4/);
  assert.match(executedEventProblem(ethers, info, { accountHex41: account, nonce: 3n, submitterHex41: account }), /submitter/);
  assert.match(executedEventProblem(ethers, { log: [] }, { accountHex41: account, nonce: 3n }), /found 0/);
  assert.match(executedEventProblem(ethers, { log: [info.log[0], info.log[0]] }, { accountHex41: account, nonce: 3n }), /found 2/);
  assert.match(
    executedEventProblem(ethers, { log: [{ ...info.log[0], address: relayer.slice(2) }] }, { accountHex41: account, nonce: 3n }),
    /found 0/,
  );
});
