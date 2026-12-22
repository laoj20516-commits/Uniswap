/**
 * U09 / P11 — Web Crypto API (SubtleCrypto) lab on Node.
 * Browser WebKit verification is out of scope here (PENDING).
 */
import {webcrypto} from 'node:crypto';

const crypto = globalThis.crypto?.subtle ? globalThis.crypto : webcrypto;

export function webcryptoDoesNotFlipFormal({webCryptoOk}) {
  return {
    webCryptoOk: webCryptoOk === true,
    DEVICE_TRUST_VERIFIED: false,
    note: 'Web Crypto lab ≠ formal device trust / approval / WebKit FIELD',
  };
}

function b64(buf) {
  return Buffer.from(buf).toString('base64');
}

export async function runWebCryptoLabCases() {
  const cases = [];
  function push(name, pass, detail = {}) {
    cases.push({name, pass, ...detail});
  }

  try {
    const subtle = crypto.subtle;
    push('WC01_SubtleAvailable', Boolean(subtle), {node: process.version});

    const data = new TextEncoder().encode('device-trust-lab-u09');

    // digest
    const dig = new Uint8Array(await subtle.digest('SHA-256', data));
    push('WC02_Sha256Digest', dig.byteLength === 32, {sha256: Buffer.from(dig).toString('hex')});

    // AES-GCM
    const aesKey = await subtle.generateKey({name: 'AES-GCM', length: 256}, true, [
      'encrypt',
      'decrypt',
    ]);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await subtle.encrypt({name: 'AES-GCM', iv}, aesKey, data);
    const pt = new Uint8Array(await subtle.decrypt({name: 'AES-GCM', iv}, aesKey, ct));
    push(
      'WC03_AesGcmRoundtrip',
      Buffer.from(pt).equals(Buffer.from(data)),
      {ctBytes: ct.byteLength},
    );

    // HMAC
    const hmacKey = await subtle.generateKey(
      {name: 'HMAC', hash: 'SHA-256'},
      true,
      ['sign', 'verify'],
    );
    const mac = await subtle.sign('HMAC', hmacKey, data);
    const macOk = await subtle.verify('HMAC', hmacKey, mac, data);
    const macBad = await subtle.verify('HMAC', hmacKey, mac, new TextEncoder().encode('tampered'));
    push('WC04_HmacSignVerify', macOk === true && macBad === false);

    // ECDSA P-256
    const ec = await subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, [
      'sign',
      'verify',
    ]);
    const sig = await subtle.sign({name: 'ECDSA', hash: 'SHA-256'}, ec.privateKey, data);
    const sigOk = await subtle.verify({name: 'ECDSA', hash: 'SHA-256'}, ec.publicKey, sig, data);
    const sigBad = await subtle.verify(
      {name: 'ECDSA', hash: 'SHA-256'},
      ec.publicKey,
      sig,
      new TextEncoder().encode('tampered'),
    );
    push('WC05_EcdsaP256', sigOk === true && sigBad === false, {sigB64: b64(sig).slice(0, 24) + '…'});

    // RSA-OAEP
    const rsa = await subtle.generateKey(
      {
        name: 'RSA-OAEP',
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: 'SHA-256',
      },
      true,
      ['encrypt', 'decrypt'],
    );
    const secret = new TextEncoder().encode('lab-webcrypto-secret');
    const rsaCt = await subtle.encrypt({name: 'RSA-OAEP'}, rsa.publicKey, secret);
    const rsaPt = new Uint8Array(await subtle.decrypt({name: 'RSA-OAEP'}, rsa.privateKey, rsaCt));
    push('WC06_RsaOaep', Buffer.from(rsaPt).equals(Buffer.from(secret)));

    // JWK export/import
    const jwk = await subtle.exportKey('jwk', ec.publicKey);
    const imported = await subtle.importKey(
      'jwk',
      jwk,
      {name: 'ECDSA', namedCurve: 'P-256'},
      true,
      ['verify'],
    );
    const jwkOk = await subtle.verify({name: 'ECDSA', hash: 'SHA-256'}, imported, sig, data);
    push('WC07_JwkExportImport', jwkOk === true && jwk.kty === 'EC', {kty: jwk.kty, crv: jwk.crv});

    // random
    const rnd = crypto.getRandomValues(new Uint8Array(16));
    push('WC08_GetRandomValues', rnd.length === 16 && !rnd.every((b) => b === 0));

    // browser WebKit explicitly not claimed
    push('WC09_WebKitPendingRecorded', true, {
      WEBKIT_BROWSER_CRYPTO: 'PENDING',
      note: 'Node SubtleCrypto PASS ≠ WebKit/Safari FIELD',
    });

    const formal = webcryptoDoesNotFlipFormal({webCryptoOk: true});
    push('WC10_FormalFlagUnchanged', formal.DEVICE_TRUST_VERIFIED === false, formal);
  } catch (err) {
    push('WC_EXCEPTION', false, {error: String(err?.message || err)});
  }

  const failed = cases.filter((c) => !c.pass);
  return {
    ok: failed.length === 0,
    passed: cases.filter((c) => c.pass).length,
    total: cases.length,
    failed: failed.map((c) => c.name),
    cases,
    formalPassAdded: false,
    DEVICE_TRUST_VERIFIED: false,
    WEBKIT_BROWSER_CRYPTO: 'PENDING',
  };
}
