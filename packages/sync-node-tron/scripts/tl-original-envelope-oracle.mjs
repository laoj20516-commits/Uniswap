// Public installed-code oracle. NEVER opens Chrome storage, invokes an authenticator or imports a real wallet.
// Runs only the pinned vendor crypto modules and two extracted controller methods against synthetic in-memory data.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createHash, webcrypto, generateKeyPairSync } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { deriveOwnerHex41, base58FromHex41 } from './local-wallet-keyfile.mjs';
import { deriveOriginalTronlinkWrappingKey, parseOriginalTronlinkEnvelope, unwrapOriginalTronlinkMasterKey,
  unlockOriginalTronlinkOwner, wrapOriginalTronlinkMasterKey } from './local-wallet-tronlink-original-envelope.mjs';
const PINNED = Object.freeze({
  'manifest.json': 'f196b19c5dae8ff42497de14f3b787d764a02dc5b13e5259f7c3442a6644099a',
  'background/background.js': '75435686c47968b653488f2122e1195278666aec833d13d1420b772bc33dd2c0',
  'vendors/73.js': 'ac8c59e3ff05230ba73b4f32f405fdddd62ebb02a28a472a695844e593dc53d4',
  'vendors/77.js': '4a35e9441171ea4626ec1d6366b4a4e534a582f0cabac92c2525778ddfed469a',
});
export async function runOriginalEnvelopeOracle(extensionSourceDir) {
  const sources = {}, hashes = {};
  for (const [relative, expected] of Object.entries(PINNED)) {
    const raw = fs.readFileSync(path.join(extensionSourceDir, relative));
    const hash = createHash('sha256').update(raw).digest('hex');
    if (hash !== expected) throw Error(`Source pin mismatch: ${relative}`);
    sources[relative] = raw.toString('utf8'); hashes[relative] = hash;
  }
  const manifest = JSON.parse(sources['manifest.json']);
  if (manifest.version !== '4.11.2' || manifest.externally_connectable) throw Error('Unexpected extension manifest');
  // Module 29116 is a pure byte/string conversion helper in another vendor chunk.
  const helperBytes = fs.readFileSync(path.join(extensionSourceDir, 'vendors/4423.js'));
  hashes['vendors/4423.js'] = createHash('sha256').update(helperBytes).digest('hex');
  if (hashes['vendors/4423.js'] !== '3de6ddcc9db64bc58ab12111e0d1cbac55e349eb420c672663129cbc80cd3cbe') throw Error('Source pin mismatch: vendors/4423.js');
  const modules = {}, cache = {};
  const sandbox = { crypto: webcrypto, btoa: v => Buffer.from(v, 'binary').toString('base64'), atob: v => Buffer.from(v, 'base64').toString('binary') };
  sandbox.webpackChunkchrome_extension = { push: data => Object.assign(modules, data[1]) };
  const context = vm.createContext(sandbox);
  for (const text of [sources['vendors/77.js'], helperBytes.toString('utf8')]) new vm.Script(text).runInContext(context, { timeout: 2000 });
  function requireCrypto(id) {
    if (![230, 29116].includes(id)) throw Error(`Oracle refuses non-crypto module ${id}`);
    if (cache[id]) return cache[id].exports;
    const m = { exports: {} }; cache[id] = m; modules[id](m, m.exports, requireCrypto); return m.exports;
  }
  const bp = requireCrypto(230);
  const bg = sources['background/background.js'];
  // Locate exact method ends rather than rewriting its expressions.
  const createStart = bg.indexOf('async passkeyCreate(e,t,n){');
  const signStart = bg.indexOf('async passkeySignIn(e){', createStart);
  const create = bg.slice(createStart, signStart);
  const signEnd = bg.indexOf('}}Object.defineProperty', signStart);
  const signIn = bg.slice(signStart, signEnd+1);
  if (!create.startsWith('async passkeyCreate(') || !signIn.endsWith('!0}')) throw Error('Original controller methods not found');
  const handleHex = '03'.repeat(32), saltHex = '04'.repeat(32), privateKeyHex = '11'.repeat(32);
  const k = createHash('sha256').update('synthetic-original-oracle-password<trlk>').digest('hex');
  const { publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const publicKeyHex = publicKey.export({ format: 'der', type: 'spki' }).toString('hex');
  let storedVault, storedSalt, storedCredential, storedPublicKey, usedW;
  const controllerContext = vm.createContext({
    ie: e => /^[0-9a-fA-F]{64}$/.test(e), ce: e => /^[0-9a-fA-F]+$/.test(e),
    _: { A: obj => obj }, le: '_masterKey', N: { createHash }, g: { KA: () => ({ dispatch() {} }) }, m: { O3: () => true },
    M: {
      N6: () => saltHex, ep: async v => { storedSalt=v; },
      _l: async (w,v) => { usedW=w; return bp.encrypt(w,v); },
      fu: async v => { storedVault=v; }, GZ: async v => { storedCredential=v; }, hG: async v => { storedPublicKey=v; },
      s3: async () => storedVault, EE: async () => storedSalt, e9: (w,v) => bp.decrypt(w,v),
    },
  });
  const original = new vm.Script(`({${create},${signIn}})`).runInContext(controllerContext, { timeout: 1000 });
  original._masterKey=k; original.checkDataSet=()=>{}; original.checkDataHash=async v=>v===k;
  await original.passkeyCreate(handleHex, '05'.repeat(32), publicKeyHex);
  const expectedW = deriveOriginalTronlinkWrappingKey(handleHex, storedSalt);
  if (usedW !== expectedW.toString()) throw Error('Original W differs from adapter');
  const ownerHex41 = deriveOwnerHex41(privateKeyHex), ownerBase58 = base58FromHex41(ownerHex41);
  const keyring = await bp.encrypt(k, { synthetic: { addressDetails: { [ownerBase58]: { privateKey: privateKeyHex } } } });
  const values = { keyring, passkey_vault: storedVault, passkey_tronlink_salt: storedSalt,
    passkey_credential_id: storedCredential, passkey_credential_public_key: storedPublicKey };
  const envelope=parseOriginalTronlinkEnvelope(values);
  const actualK=unwrapOriginalTronlinkMasterKey(envelope,handleHex);
  try { if(actualK.toString()!==k) throw Error('Original-to-SyncNode failed'); } finally { actualK.fill(0); }
  const unlocked=unlockOriginalTronlinkOwner(envelope,handleHex,{ownerHex41});
  if(unlocked.privateKeyHex!==privateKeyHex) throw Error('Original account mismatch');
  // Reverse direction: original passkeySignIn + original browser-passworder reads our newly encrypted original format.
  storedVault=wrapOriginalTronlinkMasterKey(Buffer.from(k,'ascii'),handleHex,storedSalt);
  original._masterKey=undefined; await original.passkeySignIn(handleHex);
  if(original._masterKey!==k) throw Error('SyncNode-to-original failed');
  return { fixtureVersion: 1, syntheticOnly: true, extensionVersion: manifest.version, sourceHashes: hashes,
    originalMethods: { createSha256: createHash('sha256').update(create).digest('hex'), signInSha256: createHash('sha256').update(signIn).digest('hex') },
    synthetic: { userHandleHex: handleHex, saltHex, masterKeyHexUtf8: k, privateKeyHex, ownerHex41, ownerBase58 },
    originalValues: values, checks: { originalToSyncNode: true, syncNodeToOriginal: true, sameOriginalAccount: true },
    originalCredentialAuthenticated: false, realWalletRead: false };
}
async function main() {
  const args=process.argv.slice(2);
  if(args.length!==4 || args[0]!=='--extension-source-dir' || args[2]!=='--output') throw Error('Usage: --extension-source-dir <public installed source dir> --output <synthetic fixture file>');
  const result=await runOriginalEnvelopeOracle(path.resolve(args[1]));
  const output=path.resolve(args[3]); if(fs.existsSync(output)) throw Error('Refusing to overwrite fixture');
  fs.writeFileSync(output,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
  console.log(JSON.stringify({ extensionVersion: result.extensionVersion, checks: result.checks, syntheticOnly: true, originalCredentialAuthenticated: false }));
}
if(process.argv[1] && import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href) main().catch(()=>{console.error('Original envelope oracle failed; no real wallet was accessed.');process.exitCode=1;});
