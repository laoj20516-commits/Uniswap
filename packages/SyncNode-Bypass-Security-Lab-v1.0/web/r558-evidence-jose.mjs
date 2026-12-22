#!/usr/bin/env node
/**
 * R558 lab evidence JWT — patterned after verify-jose.mjs.
 * Signs a LAB_BIND scoped claim; forged token must be rejected.
 * Not a wallet authorization; not PRODUCTION_E2E_SUCCESS.
 */
import {exportJWK, generateKeyPair, SignJWT, jwtVerify} from 'jose';

const {privateKey, publicKey} = await generateKeyPair('EdDSA');
const jwk = await exportJWK(publicKey);
const token = await new SignJWT({
  lab: true,
  purpose: 'R558_LAB_BIND_EVIDENCE',
  scope: 'DEVICE_OWNER_BINDING',
  PRODUCTION_E2E_SUCCESS: false,
})
  .setProtectedHeader({alg: 'EdDSA'})
  .setIssuedAt()
  .setExpirationTime('5m')
  .sign(privateKey);

const verified = await jwtVerify(token, publicKey);
const forged = token.slice(0, -4) + 'dead';
let forgedOk = false;
try {
  await jwtVerify(forged, publicKey);
  forgedOk = true;
} catch {
  forgedOk = false;
}

const ok =
  verified.payload.lab === true
  && verified.payload.purpose === 'R558_LAB_BIND_EVIDENCE'
  && verified.payload.PRODUCTION_E2E_SUCCESS === false
  && forgedOk === false;

process.stdout.write(JSON.stringify({
  ok,
  alg: 'EdDSA',
  jwk_kty: jwk.kty,
  purpose: verified.payload.purpose,
  forgedRejected: !forgedOk,
  PRODUCTION_E2E_SUCCESS: false,
}));
process.exit(ok ? 0 : 1);
