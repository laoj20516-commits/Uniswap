// Soft WebAuthn for node --test: pretends to be a platform authenticator. Production verification still runs
// through createLocalWalletAuth's injected `webauthn` hooks; these stubs return shapes verify* would accept
// when the same stubs are wired as verifyRegistrationResponse / verifyAuthenticationResponse.
import { createHash, createHmac, randomBytes } from 'node:crypto';

const b64 = (buf) => Buffer.from(buf).toString('base64url');

/**
 * In-memory authenticator: one P-256-looking credential id + opaque publicKey bytes (never verified by the stub).
 * With `{ prf: true }` it also stands in for the PRF extension (hmac-secret style): each credential gets a random
 * synthetic secret and `authenticate({ prfInput })` returns HMAC-SHA256(secret, prfInput) as prf.results.first.
 */
export function createSoftAuthenticator({ prf = false } = {}) {
  const keys = new Map(); // credentialId -> { publicKey, counter, userHandle, prfSecret }
  const prfOf = (credentialId, input) => new Uint8Array(createHmac('sha256', keys.get(credentialId).prfSecret).update(input).digest());

  function clientData(type, challengeB64, origin) {
    return b64(Buffer.from(JSON.stringify({ type, challenge: challengeB64, origin, crossOrigin: false }), 'utf8'));
  }

  return {
    async register({ optionsJSON, origin }) {
      const credentialId = b64(randomBytes(16));
      const publicKey = randomBytes(65);
      keys.set(credentialId, { publicKey, counter: 0, userHandle: optionsJSON.user.id, prfSecret: randomBytes(32) });
      return {
        id: credentialId,
        rawId: credentialId,
        type: 'public-key',
        response: {
          clientDataJSON: clientData('webauthn.create', optionsJSON.challenge, origin),
          attestationObject: b64(randomBytes(8)),
          transports: ['internal'],
        },
        clientExtensionResults: prf ? { prf: { enabled: true } } : {},
        authenticatorAttachment: 'platform',
      };
    },
    async authenticate({ optionsJSON, origin, credentialId, prfInput = null }) {
      const id = credentialId ?? optionsJSON.allowCredentials?.[0]?.id;
      const row = keys.get(id);
      if (!row) throw Error('soft authenticator: unknown credential');
      row.counter += 1;
      const extensions = prf && prfInput ? { prf: { results: { first: prfOf(id, prfInput) } } } : {};
      return {
        id,
        rawId: id,
        type: 'public-key',
        response: {
          clientDataJSON: clientData('webauthn.get', optionsJSON.challenge, origin),
          authenticatorData: b64(randomBytes(37)),
          signature: b64(randomBytes(64)),
          userHandle: row.userHandle,
        },
        clientExtensionResults: extensions,
        authenticatorAttachment: 'platform',
      };
    },
    prfOf,
    keys,
  };
}

/** WebAuthn dependency bag that trusts the soft authenticator's responses (no crypto). */
export function softWebAuthnHooks(authenticator, { origin, rpID }) {
  return {
    async generateRegistrationOptions(opts) {
      const challenge = typeof opts.challenge === 'string' ? opts.challenge : b64(opts.challenge ?? randomBytes(32));
      return {
        rp: { name: opts.rpName, id: opts.rpID },
        user: {
          id: opts.userID ? b64(opts.userID) : b64(randomBytes(16)),
          name: opts.userName,
          displayName: opts.userDisplayName ?? opts.userName,
        },
        challenge,
        pubKeyCredParams: [{ alg: -7, type: 'public-key' }],
        timeout: opts.timeout ?? 60_000,
        excludeCredentials: opts.excludeCredentials ?? [],
        authenticatorSelection: opts.authenticatorSelection,
        attestation: opts.attestationType ?? 'none',
      };
    },
    async generateAuthenticationOptions(opts) {
      const challenge = typeof opts.challenge === 'string' ? opts.challenge : b64(opts.challenge ?? randomBytes(32));
      return {
        challenge,
        timeout: opts.timeout ?? 60_000,
        rpId: opts.rpID,
        allowCredentials: opts.allowCredentials ?? [],
        userVerification: opts.userVerification ?? 'required',
      };
    },
    async verifyRegistrationResponse({ response, expectedChallenge, expectedOrigin, expectedRPID }) {
      const client = JSON.parse(Buffer.from(response.response.clientDataJSON, 'base64url').toString());
      if (client.challenge !== expectedChallenge) return { verified: false };
      if (client.origin !== expectedOrigin && client.origin !== origin) return { verified: false };
      if (expectedRPID !== rpID) return { verified: false };
      const publicKey = authenticator.keys.get(response.id)?.publicKey ?? randomBytes(65);
      if (!authenticator.keys.has(response.id)) {
        authenticator.keys.set(response.id, { publicKey, counter: 0, userHandle: null });
      }
      return {
        verified: true,
        registrationInfo: {
          credential: { id: response.id, publicKey, counter: 0, transports: response.response.transports },
          credentialDeviceType: 'singleDevice',
          credentialBackedUp: false,
          origin,
          rpID,
        },
      };
    },
    async verifyAuthenticationResponse({ response, expectedChallenge, credential }) {
      const client = JSON.parse(Buffer.from(response.response.clientDataJSON, 'base64url').toString());
      if (client.challenge !== expectedChallenge) return { verified: false };
      if (credential.id !== response.id) return { verified: false };
      const row = authenticator.keys.get(response.id);
      return {
        verified: true,
        authenticationInfo: {
          credentialID: response.id,
          newCounter: (row?.counter ?? credential.counter) + 1,
          userVerified: true,
          credentialDeviceType: 'singleDevice',
          credentialBackedUp: false,
          origin,
          rpID,
        },
      };
    },
  };
}

export const sha256Hex = (s) => createHash('sha256').update(s).digest('hex');
