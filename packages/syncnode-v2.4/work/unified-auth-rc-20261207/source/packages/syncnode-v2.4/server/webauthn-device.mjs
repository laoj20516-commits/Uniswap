import {createHash,randomBytes} from 'node:crypto';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {deviceApprovalPayload} from '../../sync-node-tron/scripts/unified-workflow/device-approval.mjs';

const require = createRequire(path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../sync-node-tron'), 'package.json'));
const {verifyRegistrationResponse, verifyAuthenticationResponse} = require('@simplewebauthn/server');
const b64url = value => Buffer.from(value).toString('base64url');
const hash = value => createHash('sha256').update(value).digest('hex');

export function deviceIdFromCoseBytes(bytes) {
  const raw = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  return hash(raw);
}

function clientChallenge(clientDataJSON) {
  let parsed;
  try { parsed = JSON.parse(Buffer.from(clientDataJSON, 'base64url').toString('utf8')); }
  catch { throw Object.assign(Error('WebAuthn clientDataJSON is not valid'), {status: 400}); }
  if (!parsed || typeof parsed.challenge !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(parsed.challenge)) {
    throw Object.assign(Error('WebAuthn challenge is missing'), {status: 400});
  }
  return parsed.challenge;
}

export function createWebAuthnDevices({origin, rpId, webauthn = {verifyRegistrationResponse, verifyAuthenticationResponse}}) {
  const page = new URL(origin);
  if (page.protocol !== 'https:' || page.origin !== origin || page.hostname !== rpId) throw Error('WebAuthn origin must be an exact HTTPS origin whose host is the RP ID');
  const registration = async ({credentialId, clientDataJSON, attestationObject, expectedChallenge}) => {
    const challenge = clientChallenge(clientDataJSON);
    if (challenge !== expectedChallenge) throw Object.assign(Error('WebAuthn challenge does not match this enrollment'), {status: 401});
    let verified;
    try {
      verified = await webauthn.verifyRegistrationResponse({
        response: {id: credentialId, rawId: credentialId, type: 'public-key', response: {clientDataJSON, attestationObject}, clientExtensionResults: {}},
        expectedChallenge, expectedOrigin: origin, expectedRPID: rpId, requireUserVerification: true,
      });
    } catch {
      throw Object.assign(Error('WebAuthn registration was rejected'), {status: 401});
    }
    if (verified?.verified !== true || verified.registrationInfo?.userVerified !== true) throw Object.assign(Error('WebAuthn user verification is required'), {status: 401});
    const credential = verified.registrationInfo.credential;
    const cose = Buffer.from(credential.publicKey);
    const deviceId = deviceIdFromCoseBytes(cose);
    if (credential.id !== credentialId) throw Object.assign(Error('WebAuthn credential id does not match'), {status: 401});
    return {deviceId, credentialId, cosePublicKey: b64url(cose), signCount: credential.counter, origin: verified.registrationInfo.origin, rpId: verified.registrationInfo.rpID, userVerified: true};
  };
  const assertion = async ({credential, clientDataJSON, authenticatorData, signature, userHandle, expectedChallenge}) => {
    const challenge = clientChallenge(clientDataJSON);
    if (challenge !== expectedChallenge) throw Object.assign(Error('WebAuthn challenge does not match this approval'), {status: 401});
    const publicKey = Buffer.from(credential.cosePublicKey, 'base64url');
    if (deviceIdFromCoseBytes(publicKey) !== credential.deviceId) throw Object.assign(Error('Stored COSE key does not match the device ID'), {status: 401});
    let verified;
    try {
      verified = await webauthn.verifyAuthenticationResponse({
        response: {id: credential.credentialId, rawId: credential.credentialId, type: 'public-key', response: {clientDataJSON, authenticatorData, signature, ...(userHandle ? {userHandle} : {})}, clientExtensionResults: {}},
        expectedChallenge, expectedOrigin: origin, expectedRPID: rpId,
        credential: {id: credential.credentialId, publicKey, counter: credential.signCount},
        requireUserVerification: true,
      });
    } catch {
      throw Object.assign(Error('WebAuthn assertion was rejected'), {status: 401});
    }
    if (verified?.verified !== true || verified.authenticationInfo?.userVerified !== true) throw Object.assign(Error('WebAuthn user verification is required'), {status: 401});
    return {signCount: verified.authenticationInfo.newCounter, userVerified: true};
  };
  return {origin, rpId, registration, assertion, payloadHash(approval){ return hash(Buffer.from(deviceApprovalPayload(approval), 'utf8')); }};
}
