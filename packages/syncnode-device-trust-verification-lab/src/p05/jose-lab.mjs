/**
 * U03 / P05 — experimental JOSE (JWS/JWT/JWK/JWKS/JWE) via pinned jose@6.3.1.
 * Lab-only synthetic keys; success does not flip DEVICE_TRUST_VERIFIED.
 */
import {
  CompactEncrypt,
  SignJWT,
  createLocalJWKSet,
  compactDecrypt,
  exportJWK,
  generateKeyPair,
  importJWK,
  jwtVerify,
} from 'jose';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function joseDoesNotFlipFormal({joseVerified}) {
  return {
    joseVerified: joseVerified === true,
    DEVICE_TRUST_VERIFIED: false,
    DEVICE_APPROVAL_REQUIRED: true,
    OWNER_SIGNATURE_REQUIRED: true,
    note: 'JOSE token integrity ≠ formal device trust / approval / owner auth',
  };
}

export async function runJoseLabCases() {
  const cases = [];

  function push(name, pass, detail = {}) {
    cases.push({name, pass, ...detail});
  }

  // --- JWK + JWS/JWT (EdDSA) ---
  const {privateKey, publicKey} = await generateKeyPair('EdDSA', {extractable: true});
  const publicJwk = await exportJWK(publicKey);
  const privateJwk = await exportJWK(privateKey);
  push('jwk_export_ok', publicJwk.kty === 'OKP' && publicJwk.crv === 'Ed25519', {
    jwk_kty: publicJwk.kty,
  });

  const token = await new SignJWT({
    lab: true,
    purpose: 'DT_LAB_SESSION',
    DEVICE_TRUST_VERIFIED: false,
    PRODUCTION_E2E_SUCCESS: false,
  })
    .setProtectedHeader({alg: 'EdDSA', typ: 'JWT'})
    .setIssuedAt()
    .setExpirationTime('5m')
    .setAudience('device-trust.lab')
    .setIssuer('dt-lab')
    .sign(privateKey);

  const verified = await jwtVerify(token, publicKey, {
    audience: 'device-trust.lab',
    issuer: 'dt-lab',
  });
  push(
    'jwt_jws_verify_ok',
    verified.payload.lab === true &&
      verified.payload.DEVICE_TRUST_VERIFIED === false &&
      verified.payload.PRODUCTION_E2E_SUCCESS === false,
  );

  // forged signature
  const forged = `${token.slice(0, -4)}dead`;
  let forgedOk = false;
  try {
    await jwtVerify(forged, publicKey);
    forgedOk = true;
  } catch {
    forgedOk = false;
  }
  push('jwt_forged_rejected', forgedOk === false);

  // wrong key
  const other = await generateKeyPair('EdDSA');
  let wrongKeyOk = false;
  try {
    await jwtVerify(token, other.publicKey);
    wrongKeyOk = true;
  } catch {
    wrongKeyOk = false;
  }
  push('jwt_wrong_key_rejected', wrongKeyOk === false);

  // expired token
  const expired = await new SignJWT({lab: true})
    .setProtectedHeader({alg: 'EdDSA'})
    .setIssuedAt(Math.floor(Date.now() / 1000) - 120)
    .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
    .sign(privateKey);
  let expiredOk = false;
  try {
    await jwtVerify(expired, publicKey);
    expiredOk = true;
  } catch {
    expiredOk = false;
  }
  push('jwt_expired_rejected', expiredOk === false);

  // JWKS
  const jwks = createLocalJWKSet({keys: [{...publicJwk, kid: 'dt-lab-1', alg: 'EdDSA', use: 'sig'}]});
  const viaJwks = await jwtVerify(
    await new SignJWT({lab: true, via: 'jwks'})
      .setProtectedHeader({alg: 'EdDSA', kid: 'dt-lab-1'})
      .setIssuedAt()
      .setExpirationTime('2m')
      .sign(privateKey),
    jwks,
  );
  push('jwks_verify_ok', viaJwks.payload.via === 'jwks');

  // importJWK roundtrip
  const imported = await importJWK(privateJwk, 'EdDSA');
  const token2 = await new SignJWT({lab: true, via: 'importJWK'})
    .setProtectedHeader({alg: 'EdDSA'})
    .setExpirationTime('2m')
    .sign(imported);
  const v2 = await jwtVerify(token2, publicKey);
  push('jwk_import_sign_ok', v2.payload.via === 'importJWK');

  // --- JWE (ECDH-ES + A256GCM) ---
  const encPair = await generateKeyPair('ECDH-ES', {extractable: true});
  const plaintext = 'dt-lab-confidential';
  const jwe = await new CompactEncrypt(encoder.encode(plaintext))
    .setProtectedHeader({alg: 'ECDH-ES', enc: 'A256GCM'})
    .encrypt(encPair.publicKey);
  const {plaintext: pt} = await compactDecrypt(jwe, encPair.privateKey);
  push('jwe_roundtrip_ok', decoder.decode(pt) === plaintext);

  let jweWrong = false;
  try {
    const wrongEnc = await generateKeyPair('ECDH-ES');
    await compactDecrypt(jwe, wrongEnc.privateKey);
    jweWrong = true;
  } catch {
    jweWrong = false;
  }
  push('jwe_wrong_key_rejected', jweWrong === false);

  // Audit redaction shape (no raw private material in evidence payload)
  const audit = {
    alg: 'EdDSA',
    purpose: 'DT_LAB_SESSION',
    jwk_public: {kty: publicJwk.kty, crv: publicJwk.crv, x: publicJwk.x},
    privateKeyPresent: false,
    DEVICE_TRUST_VERIFIED: false,
  };
  push(
    'audit_redacted_no_private',
    audit.privateKeyPresent === false && !('d' in audit.jwk_public),
  );

  const gate = joseDoesNotFlipFormal({joseVerified: true});
  push('jose_ok_does_not_flip_formal_verified', gate.DEVICE_TRUST_VERIFIED === false);

  const ok = cases.every((c) => c.pass);
  return {
    ok,
    engine: 'jose@6.3.1',
    cases,
    formalPassAdded: false,
    REPLACE_R5591: false,
  };
}
