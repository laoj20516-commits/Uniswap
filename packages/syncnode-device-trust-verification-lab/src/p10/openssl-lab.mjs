/**
 * U08 / P10 — OpenSSL crypto verification lab (node:crypto + optional openssl CLI).
 * Does not flip DEVICE_TRUST_VERIFIED.
 */
import {createHash, createHmac, createPrivateKey, createPublicKey, generateKeyPairSync, privateDecrypt, publicEncrypt, randomBytes, sign, verify, createCipheriv, createDecipheriv} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function resolveCli(explicit) {
  if (explicit && fs.existsSync(explicit)) return explicit;
  const pointer = path.join(root, 'upstream', 'openssl-bin', 'OPENSSL_CLI_PATH.txt');
  if (fs.existsSync(pointer)) {
    const p = fs.readFileSync(pointer, 'utf8').trim();
    if (p && fs.existsSync(p)) return p;
  }
  const candidates = [
    'C:\\Program Files\\Git\\usr\\bin\\openssl.exe',
    'C:\\Program Files\\Git\\mingw64\\bin\\openssl.exe',
  ];
  return candidates.find((c) => fs.existsSync(c)) || null;
}

export function opensslDoesNotFlipFormal({cryptoOk}) {
  return {
    cryptoOk: cryptoOk === true,
    DEVICE_TRUST_VERIFIED: false,
    note: 'OpenSSL lab crypto ≠ formal device trust / approval',
  };
}

export function runOpenSslLabCases({cli} = {}) {
  const cliPath = resolveCli(cli);
  const cases = [];
  function push(name, pass, detail = {}) {
    cases.push({name, pass, ...detail});
  }

  const nodeOpenSsl = process.versions.openssl || '';
  push('OS01_NodeOpenSslPresent', Boolean(nodeOpenSsl), {nodeOpenSsl});

  // digest
  const msg = Buffer.from('device-trust-lab-u08', 'utf8');
  const dig = createHash('sha256').update(msg).digest('hex');
  push('OS02_Sha256Digest', dig.length === 64, {sha256: dig});

  // HMAC
  const mac = createHmac('sha256', 'lab-hmac-key').update(msg).digest('hex');
  const macBad = createHmac('sha256', 'wrong-key').update(msg).digest('hex');
  push('OS03_HmacSha256', mac.length === 64 && mac !== macBad, {hmac: mac.slice(0, 16) + '…'});

  // ECDSA P-256
  const {privateKey, publicKey} = generateKeyPairSync('ec', {namedCurve: 'P-256'});
  const sig = sign('SHA256', msg, privateKey);
  const okSig = verify('SHA256', msg, publicKey, sig);
  const badSig = verify('SHA256', Buffer.from('tampered'), publicKey, sig);
  push('OS04_EcdsaP256SignVerify', okSig === true && badSig === false);

  // AES-256-GCM
  const key = randomBytes(32);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(msg), cipher.final()]);
  const tag = cipher.getAuthTag();
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const dec = Buffer.concat([decipher.update(enc), decipher.final()]);
  push('OS05_Aes256GcmRoundtrip', dec.equals(msg));

  // RSA-OAEP
  const rsa = generateKeyPairSync('rsa', {modulusLength: 2048});
  const ct = publicEncrypt(
    {key: rsa.publicKey, oaepHash: 'sha256'},
    Buffer.from('lab-secret-u08'),
  );
  const pt = privateDecrypt({key: rsa.privateKey, oaepHash: 'sha256'}, ct);
  push('OS06_RsaOaepRoundtrip', pt.toString('utf8') === 'lab-secret-u08');

  // PEM export/import
  const privPem = privateKey.export({type: 'pkcs8', format: 'pem'});
  const pubPem = publicKey.export({type: 'spki', format: 'pem'});
  const imported = createPrivateKey(privPem);
  const pub2 = createPublicKey(pubPem);
  const sig2 = sign('SHA256', msg, imported);
  push('OS07_PemImportVerify', verify('SHA256', msg, pub2, sig2) === true);

  // CLI openssl dgst if available (Git OpenSSL in-place for DLL deps)
  if (cliPath) {
    const r = spawnSync(cliPath, ['dgst', '-sha256'], {input: msg, encoding: 'buffer'});
    const out = Buffer.concat([r.stdout || Buffer.alloc(0), r.stderr || Buffer.alloc(0)]).toString('utf8');
    const hex = out.match(/[a-f0-9]{64}/i)?.[0]?.toLowerCase();
    push('OS08_CliSha256MatchesNode', hex === dig, {
      cliPath,
      cliVersion: spawnSync(cliPath, ['version'], {encoding: 'utf8'}).stdout?.trim(),
      cliHex: hex,
    });
  } else {
    push('OS08_CliSha256MatchesNode', false, {error: 'openssl CLI missing'});
  }

  // version skew recorded (not a failure)
  push('OS09_VersionSkewRecorded', true, {
    nodeOpenSsl,
    SOURCE_RUNTIME_MATCH: false,
    note: 'Source archive ≠ Node/OpenSSL CLI runtime; do not conflate.',
  });

  const formal = opensslDoesNotFlipFormal({cryptoOk: true});
  push('OS10_FormalFlagUnchanged', formal.DEVICE_TRUST_VERIFIED === false, formal);

  const failed = cases.filter((c) => !c.pass);
  return {
    ok: failed.length === 0,
    passed: cases.filter((c) => c.pass).length,
    total: cases.length,
    failed: failed.map((c) => c.name),
    cases,
    formalPassAdded: false,
    DEVICE_TRUST_VERIFIED: false,
  };
}
