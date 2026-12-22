#!/usr/bin/env node
import { exportJWK, generateKeyPair, SignJWT, jwtVerify } from 'jose';

const { privateKey, publicKey } = await generateKeyPair('EdDSA');
const jwk = await exportJWK(publicKey);
const token = await new SignJWT({ lab: true, owner: 'A', scope: 'INITIALIZE_ONLY' })
  .setProtectedHeader({ alg: 'EdDSA' })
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
process.stdout.write(JSON.stringify({
  ok: verified.payload.lab === true && forgedOk === false,
  alg: 'EdDSA',
  jwk_kty: jwk.kty,
  owner: verified.payload.owner,
  forgedRejected: !forgedOk,
}));
