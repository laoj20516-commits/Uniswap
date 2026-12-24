const isObject = value => typeof value === 'object' && value !== null && !Array.isArray(value);

// Same trust allow-list as isDepositDeviceTrustReady in syncnode-v2.4/server/device-trust-enforcement.mjs.
const TRUSTED_DEVICE_STATUSES = new Set(['BOUND', 'TRUST_VERIFIED']);
const BINDING_BLOCKED_TURNS = new Set(['DEVICE_BINDING_REQUIRED', 'DEVICE_TRUST_INCONSISTENT']);

// Lanes from the V2.5 server's /api/lanes fields (handoffStatusFor in server/v25-workflow.mjs):
// - boundDeviceCount counts only paired + bound devices (orphans excluded) and orphans force INCONSISTENT;
// - vaultConfigured is true only when the configured KeyVault belongs to this Owner. depositReady is not a
//   KeyVault-initialized signal: the server reports it false once the vault is configured.
export function computeLanes(status) {
  const source = isObject(status) ? status : {};
  const trustStatus = typeof source.DEVICE_TRUST_STATUS === 'string' ? source.DEVICE_TRUST_STATUS : null;
  const boundDeviceCount = Number(source.boundDeviceCount);
  return {
    deviceBindingReady: Number.isSafeInteger(boundDeviceCount) && boundDeviceCount > 0
      && TRUSTED_DEVICE_STATUSES.has(trustStatus) && !BINDING_BLOCKED_TURNS.has(source.turn),
    keyVaultInitializeReady: source.vaultConfigured === true,
    // V2.5 publishes no trade-authorization source; shown only, never opens the gate.
    tradeAuthorizationReady: source.tradeAuthorizationReady === true,
    trustStatus,
  };
}

export const GATE_REASONS = {
  OPEN: '设备绑定与密钥库初始化已就绪，门禁放行。',
  CHECKING: '正在读取 SyncNode V2.5 通道状态…',
  R52_DISABLED: 'V2.5 服务端未启用 R5.2，门禁不放行。',
  V25_UNAVAILABLE: '无法读取 SyncNode V2.5 通道状态。',
  OWNER_MISMATCH: 'V2.5 返回的账户与付款账户不一致。',
  DEVICE_BINDING_REQUIRED: '设备绑定通道未就绪（无有效绑定设备，或设备信任状态不是 BOUND / TRUST_VERIFIED）。',
  KEYVAULT_INIT_REQUIRED: '密钥库初始化通道未就绪（本账户 KeyVault 尚未初始化）。',
};

// Two-lane gate: device binding AND key-vault initialization. Trade authorization is reported but not required.
export function gateDecision({address, r52, lanes: status, error}) {
  const lanes = computeLanes(status);
  const closed = reason => ({open: false, reason, message: GATE_REASONS[reason], lanes});
  if (error) return closed('V25_UNAVAILABLE');
  if (!isObject(r52) || r52.enabled !== true) return closed('R52_DISABLED');
  if (!isObject(status) || typeof address !== 'string' || status.owner !== address) return closed(isObject(status) ? 'OWNER_MISMATCH' : 'V25_UNAVAILABLE');
  if (!lanes.deviceBindingReady) return closed('DEVICE_BINDING_REQUIRED');
  if (!lanes.keyVaultInitializeReady) return closed('KEYVAULT_INIT_REQUIRED');
  return {open: true, reason: 'OPEN', message: GATE_REASONS.OPEN, lanes};
}

// Relative "api/..." resolves under <base href="/tron/">; serve.mjs proxies the read-only lane routes to V2.5.
async function fetchV25(path, fetchImpl) {
  const response = await fetchImpl(path, {cache: 'no-store', credentials: 'same-origin', headers: {accept: 'application/json'}});
  if (!response.ok) throw Object.assign(Error('HTTP_' + response.status), {status: response.status});
  return response.json();
}

export async function readGate({address, fetchImpl = fetch}) {
  try {
    const r52 = await fetchV25('api/r52/status', fetchImpl);
    if (!isObject(r52) || r52.enabled !== true) return gateDecision({address, r52});
    const lanes = await fetchV25('api/lanes?owner=' + encodeURIComponent(address), fetchImpl);
    return gateDecision({address, r52, lanes});
  } catch {
    return gateDecision({address, error: 'V25_UNAVAILABLE'});
  }
}
