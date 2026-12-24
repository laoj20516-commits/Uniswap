/**
 * V2.5 Owner login after R5.48 Provider connect.
 * Address from eth_requestAccounts is NOT ownership — this challenge signature is.
 */

/**
 * @param {{
 *   owner: string,
 *   signMessage: (message: string) => Promise<string>,
 *   fetchApi?: (path: string, opts?: object) => Promise<any>,
 *   assertCurrent?: () => void,
 * }} opts
 */
export async function openV25OwnerSession({
  owner,
  signMessage,
  fetchApi,
  assertCurrent = () => {},
} = {}) {
  if (typeof owner !== 'string' || !owner.startsWith('T')) {
    throw Object.assign(new Error('OWNER_ADDRESS_REQUIRED'), { code: 'OWNER_ADDRESS_REQUIRED' });
  }
  if (typeof signMessage !== 'function') {
    throw Object.assign(new Error('SIGN_MESSAGE_REQUIRED'), { code: 'SIGN_MESSAGE_REQUIRED' });
  }
  if (typeof fetchApi !== 'function') {
    throw Object.assign(new Error('FETCH_API_REQUIRED'), { code: 'FETCH_API_REQUIRED' });
  }

  assertCurrent();
  // Prefer GET so a phone or script that cannot POST can still obtain the challenge,
  // reusing one the server already holds for this Owner. A poll-only server answers
  // 404 when nothing is pending; then create one with POST. The phone still confirms signMessageV2.
  let challenge = null;
  try {
    challenge = await fetchApi(`/api/session/challenge?owner=${encodeURIComponent(owner)}`);
  } catch (error) {
    if (error?.status !== 404 && error?.code !== 'CHALLENGE_NOT_PENDING' && error?.body?.code !== 'CHALLENGE_NOT_PENDING') {
      throw error;
    }
  }
  if (!challenge?.id || typeof challenge.message !== 'string') {
    challenge = await fetchApi('/api/session/challenge', {
      method: 'POST',
      body: JSON.stringify({ owner }),
    });
  }
  if (!challenge?.id || typeof challenge.message !== 'string') {
    throw Object.assign(new Error('OWNER_CHALLENGE_INVALID'), { code: 'OWNER_CHALLENGE_INVALID' });
  }
  if (!challenge.message.startsWith('SyncNode V2.5 Wallet Session')) {
    throw Object.assign(new Error('OWNER_CHALLENGE_INVALID'), { code: 'OWNER_CHALLENGE_INVALID' });
  }

  assertCurrent();
  const signature = await signMessage(challenge.message);
  if (typeof signature !== 'string' || !signature) {
    throw Object.assign(new Error('OWNER_LOGIN_SIGNATURE_MISSING'), { code: 'OWNER_LOGIN_SIGNATURE_MISSING' });
  }

  assertCurrent();
  const session = await fetchApi('/api/session', {
    method: 'POST',
    body: JSON.stringify({ id: challenge.id, signatures: [signature] }),
  });
  if (!session?.token || typeof session.token !== 'string') {
    throw Object.assign(new Error('OWNER_SESSION_REJECTED'), { code: 'OWNER_SESSION_REJECTED' });
  }
  assertCurrent();

  return {
    token: session.token,
    expiresAt: session.expiresAt,
    owner: session.owner || owner,
    challengeId: challenge.id,
    ownershipVerified: true,
    PRODUCTION_E2E_SUCCESS: false,
  };
}

/**
 * After a verified session: probe R5.2 / migration readiness for DeviceApproval.
 * Does not invent device binding or approve on the user's behalf.
 */
export async function probeDeviceApprovalHandoff({
  token,
  fetchApi,
  deviceId = null,
  assertCurrent = () => {},
} = {}) {
  if (!token || typeof fetchApi !== 'function') {
    return {
      r52Enabled: false,
      readyForDeviceApproval: false,
      next: 'OWNER_SESSION_REQUIRED',
      PRODUCTION_E2E_SUCCESS: false,
    };
  }
  const authHeaders = { authorization: `Bearer ${token}` };
  assertCurrent();
  let r52 = { enabled: false };
  try {
    r52 = await fetchApi('/api/r52/status');
  } catch {
    r52 = { enabled: false };
  }

  if (!r52?.enabled) {
    return {
      r52Enabled: false,
      readyForDeviceApproval: false,
      next: 'R52_NOT_ENABLED_CONTINUE_ACTIVE3_OPTIONAL',
      PRODUCTION_E2E_SUCCESS: false,
    };
  }

  assertCurrent();
  let handoff = null;
  try {
    handoff = await fetchApi('/api/owner-migration/handoff-status', {
      method: 'GET',
      headers: authHeaders,
    });
  } catch (e) {
    return {
      r52Enabled: true,
      readyForDeviceApproval: false,
      handoffError: e?.code || e?.message || 'HANDOFF_UNAVAILABLE',
      next: 'AWAIT_WINDOWS_OR_DEVICE_BINDING',
      PRODUCTION_E2E_SUCCESS: false,
    };
  }

  // An older server can still answer turn=DONE for an Owner with no bound device; the device count decides.
  if (handoff?.turn === 'DEVICE_BINDING_REQUIRED' || handoff?.boundDeviceCount === 0) {
    return {
      r52Enabled: true,
      readyForDeviceApproval: false,
      status: 'DEVICE_APPROVAL_BLOCKED',
      blockedReason: 'DEVICE_BINDING_REQUIRED',
      suggestedDeviceId: null,
      handoff,
      deviceRequestId: null,
      deviceRequest: null,
      next: 'DEVICE_BINDING_REQUIRED',
      PRODUCTION_E2E_SUCCESS: false,
    };
  }
  const suggested = handoff?.suggestedDeviceId || deviceId || null;
  const vaultScope = handoff?.vaultScope || null;
  const useAccountVault = vaultScope === 'account'
    || vaultScope === 'account-required'
    || handoff?.turn === 'ACCOUNT_KEYVAULT_REQUIRED'
    || handoff?.unifiedUsesAccountVault === true;
  const trustStatus = handoff?.DEVICE_TRUST_STATUS || handoff?.deviceTrust?.DEVICE_TRUST_STATUS || null;
  const accountBoundReady = (Number(handoff?.boundDeviceCount) || 0) > 0
    && trustStatus !== 'INCONSISTENT'
    && trustStatus !== 'REVOKED';
  /** Lanes stay independent: binding/holder approval ≠ KeyVault InitializeOnly ≠ trade auth. */
  const lanes = {
    deviceBindingReady: accountBoundReady,
    keyVaultInitializeReady: handoff?.vaultConfigured === true && handoff?.depositReady === true,
    tradeAuthorizationReady: false,
    DEVICE_TRUST_VERIFIED: false,
  };

  // No V3 deposit yet — do not hit global/account migration options (wrong vault).
  // This blocks KeyVault InitializeOnly DeviceApproval only — not device-binding authority itself.
  if (
    (handoff?.turn === 'ACCOUNT_KEYVAULT_REQUIRED' || vaultScope === 'account' || vaultScope === 'account-required')
    && handoff?.vaultConfigured !== true
    && handoff?.depositReady !== true
  ) {
    return {
      r52Enabled: true,
      readyForDeviceApproval: false,
      status: 'KEYVAULT_INIT_BLOCKED',
      blockedReason: 'ACCOUNT_V3_DEPOSIT_REQUIRED',
      blockedLane: 'KEYVAULT_INITIALIZE_ONLY',
      lanes,
      note: '账户级 KeyVault 未配置：阻断 InitializeOnly/DeviceApproval 签发，不否定已完成的设备绑定；勿用真实 V3 喂未验收服务器——用实验密钥/Lab KeyVault',
      suggestedDeviceId: suggested,
      handoff,
      deviceRequestId: null,
      deviceRequest: null,
      next: 'ACCOUNT_V3_DEPOSIT_REQUIRED',
      PRODUCTION_E2E_SUCCESS: false,
    };
  }

  let deviceRequest = null;
  if (suggested && /^[0-9a-f]{64}$/i.test(suggested) && handoff?.depositReady === true) {
    try {
      assertCurrent();
      const backupHash = handoff?.backupHash || handoff?.sha256;
      const route = useAccountVault
        ? '/api/account-vault/migration/options'
        : '/api/owner-migration/options';
      deviceRequest = await fetchApi(route, {
        method: 'POST',
        headers: { ...authHeaders, 'content-type': 'application/json' },
        body: JSON.stringify({
          deviceId: suggested,
          ...(backupHash ? { backupHash } : {}),
        }),
      });
    } catch (e) {
      deviceRequest = { error: e?.code || e?.message || 'DEVICE_APPROVAL_REQUEST_FAILED' };
    }
  }

  const deviceRequestId = deviceRequest?.deviceRequestId || null;
  return {
    r52Enabled: true,
    readyForDeviceApproval: Boolean(deviceRequestId) || handoff?.turn === 'PHONE_APPROVE',
    suggestedDeviceId: suggested,
    handoff,
    deviceRequestId,
    deviceRequest: deviceRequestId ? deviceRequest : (deviceRequest?.error ? deviceRequest : null),
    lanes: {
      ...lanes,
      keyVaultInitializeReady: Boolean(deviceRequestId) || handoff?.turn === 'PHONE_APPROVE'
        || lanes.keyVaultInitializeReady,
    },
    next: deviceRequestId
      ? 'PHONE_APPROVE_DEVICE_APPROVAL'
      : (handoff?.turn || 'AWAIT_DEVICE_APPROVAL'),
    PRODUCTION_E2E_SUCCESS: false,
  };
}
