#!/usr/bin/env node
/**
 * F03: standard WebAuthn assertion verification through upstream
 * @simplewebauthn/server `verifyAuthenticationResponse`.
 *
 * A software P-256 lab authenticator (synthetic key generated per run, never a
 * real passkey) produces genuine authenticatorData / clientDataJSON / ECDSA
 * signatures. Each negative case mutates exactly one property and must be
 * rejected by the upstream verifier. Prints one JSON object; exit 0 only when
 * every case matches its expectation.
 */
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { verifyAuthenticationResponse } from '@simplewebauthn/server';
import { isoCBOR, isoBase64URL } from '@simplewebauthn/server/helpers';

const RP_ID = 'lab.syncnode.invalid';
const ORIGIN = `https://${RP_ID}`;
const sha256 = (data) => createHash('sha256').update(data).digest();

function labAuthenticator() {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = publicKey.export({ format: 'jwk' });
  // COSE_Key EC2: kty=2, alg=-7 (ES256), crv=1 (P-256), x, y
  const cose = new Map([
    [1, 2],
    [3, -7],
    [-1, 1],
    [-2, Buffer.from(jwk.x, 'base64url')],
    [-3, Buffer.from(jwk.y, 'base64url')],
  ]);
  const id = randomBytes(16);
  return {
    privateKey,
    credential: { id: isoBase64URL.fromBuffer(id), publicKey: isoCBOR.encode(cose), counter: 0 },
  };
}

function assertion(auth, { challenge, origin = ORIGIN, rpId = RP_ID, counter, flags = 0x05, type = 'webauthn.get', credentialId }) {
  const counterBytes = Buffer.alloc(4);
  counterBytes.writeUInt32BE(counter);
  const authenticatorData = Buffer.concat([sha256(rpId), Buffer.from([flags]), counterBytes]);
  const clientDataJSON = Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  const signature = sign('sha256', Buffer.concat([authenticatorData, sha256(clientDataJSON)]), auth.privateKey);
  const id = credentialId ?? auth.credential.id;
  return {
    id,
    rawId: id,
    type: 'public-key',
    clientExtensionResults: {},
    response: {
      authenticatorData: isoBase64URL.fromBuffer(authenticatorData),
      clientDataJSON: isoBase64URL.fromBuffer(clientDataJSON),
      signature: isoBase64URL.fromBuffer(signature),
    },
  };
}

async function verify(auth, response, challenge, credential = auth.credential) {
  try {
    const out = await verifyAuthenticationResponse({
      response,
      expectedChallenge: challenge,
      expectedOrigin: ORIGIN,
      expectedRPID: RP_ID,
      credential,
      requireUserVerification: true,
    });
    return { verified: out.verified === true, newCounter: out.authenticationInfo?.newCounter ?? null };
  } catch (error) {
    return { verified: false, error: String(error?.message ?? error).slice(0, 160) };
  }
}

const auth = labAuthenticator();
const other = labAuthenticator();
const challenge = isoBase64URL.fromBuffer(randomBytes(32));
const cases = [];

async function check(name, expectVerified, run) {
  const result = await run();
  cases.push({ name, expectVerified, ...result, pass: result.verified === expectVerified });
  return result;
}

const valid = await check('valid_assertion', true, () => verify(auth, assertion(auth, { challenge, counter: 1 }), challenge));
if (valid.verified) auth.credential.counter = valid.newCounter;

await check('wrong_challenge', false, () =>
  verify(auth, assertion(auth, { challenge: isoBase64URL.fromBuffer(randomBytes(32)), counter: 2 }), challenge));
await check('wrong_origin', false, () =>
  verify(auth, assertion(auth, { challenge, origin: 'https://evil.invalid', counter: 2 }), challenge));
await check('wrong_rp_id', false, () =>
  verify(auth, assertion(auth, { challenge, rpId: 'evil.invalid', counter: 2 }), challenge));
await check('wrong_type', false, () =>
  verify(auth, assertion(auth, { challenge, type: 'webauthn.create', counter: 2 }), challenge));
await check('user_verification_missing', false, () =>
  verify(auth, assertion(auth, { challenge, counter: 2, flags: 0x01 }), challenge));
await check('counter_replay', false, () =>
  verify(auth, assertion(auth, { challenge, counter: 1 }), challenge));
await check('tampered_signature', false, () => {
  const response = assertion(auth, { challenge, counter: 2 });
  const sig = Buffer.from(response.response.signature, 'base64url');
  sig[sig.length - 1] ^= 0x01;
  response.response.signature = isoBase64URL.fromBuffer(sig);
  return verify(auth, response, challenge);
});
await check('signed_by_other_key', false, () =>
  verify(auth, assertion(other, { challenge, counter: 2, credentialId: auth.credential.id }), challenge));

const ok = cases.every((c) => c.pass);
process.stdout.write(JSON.stringify({
  ok,
  engine: '@simplewebauthn/server verifyAuthenticationResponse',
  authenticator: 'software P-256 lab key (per-run, synthetic)',
  rpId: RP_ID,
  cases,
}));
process.exit(ok ? 0 : 1);
