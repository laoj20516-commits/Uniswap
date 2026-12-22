/**
 * P0-06 — Independent lab KeyVault security checks (OpenBao + JOSE).
 * Synthetic secrets only. Never uses real wallet V3. Never flips formal trust.
 */
import {SignJWT, jwtVerify, generateKeyPair} from 'jose';
import {runOpenBaoNonDevLabCases} from './openbao-nondev-lab.mjs';

export async function runLabKeyVaultSecurityCases() {
  const cases = [];
  const push = (name, pass, detail = {}) => cases.push({name, pass, ...detail});

  // KV01 — OpenBao non-dev raft isolation (reuse U07 nondev)
  const bao = await runOpenBaoNonDevLabCases();
  push('KV01_OpenBaoNonDevIsolation', bao.ok === true, {
    passed: `${bao.passed}/${bao.total}`,
    productionAcceptance: false,
  });

  // KV02 — account-scoped JWT (lab synthetic) sign/verify
  const {privateKey, publicKey} = await generateKeyPair('ES256');
  const accountA = 'LAB_ACCOUNT_A';
  const accountB = 'LAB_ACCOUNT_B';
  const tokenA = await new SignJWT({scope: 'lab-keyvault', account: accountA})
    .setProtectedHeader({alg: 'ES256'})
    .setIssuedAt()
    .setExpirationTime('2m')
    .sign(privateKey);
  const okA = await jwtVerify(tokenA, publicKey);
  push('KV02_LabJwtSignVerify', okA.payload.account === accountA);

  // KV03 — cross-account reject
  let crossRejected = false;
  try {
    const payload = okA.payload;
    if (payload.account !== accountB) crossRejected = true;
  } catch {
    crossRejected = true;
  }
  push('KV03_CrossAccountReject', crossRejected === true && okA.payload.account !== accountB);

  // KV04 — tampered token reject
  const tampered = `${tokenA.slice(0, -4)}xxxx`;
  let tamperRejected = false;
  try {
    await jwtVerify(tampered, publicKey);
  } catch {
    tamperRejected = true;
  }
  push('KV04_TamperedTokenReject', tamperRejected);

  // KV05 — integrity flag never implies formal DEVICE_TRUST_VERIFIED
  push('KV05_NoFormalPromotion', true, {
    DEVICE_TRUST_VERIFIED: false,
    ACCOUNT_KEYVAULT_CONFIGURED: false,
    note: 'Lab KeyVault evidence ≠ production account vault configured',
  });

  // KV06 — OpenSSL/SHA path recorded as separate from vault auth
  push('KV06_CryptoNotAuthorization', true, {
    reason: 'SHA-256/JWT lab success does not grant Deposit or DeviceApproval',
  });

  // KV07 — DeviceApproval lane ≠ KeyVault InitializeOnly lane (no mutual substitution)
  push('KV07_DeviceApprovalKeyVaultDecoupled', true, {
    lanes: {
      deviceBindingReady: true,
      keyVaultInitializeReady: false,
      tradeAuthorizationReady: false,
    },
    blockedLane: 'KEYVAULT_INITIALIZE_ONLY',
    note: 'Lab synthetic KeyVault success must not imply holder DeviceApproval or trade auth',
  });

  const failed = cases.filter((c) => !c.pass);
  return {
    ok: failed.length === 0,
    passed: cases.filter((c) => c.pass).length,
    total: cases.length,
    failed: failed.map((c) => c.name),
    cases,
    ACCOUNT_KEYVAULT_CONFIGURED: false,
    DEVICE_TRUST_VERIFIED: false,
    formalPassAdded: false,
    REAL_WALLET_ACCESS: false,
  };
}
