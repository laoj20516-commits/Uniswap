/**
 * TRON Nile WalletConnect session gates (R5.66).
 * Does not invent a WC relay session — only validates address / chain / URI shape
 * before the same V2.5 Owner challenge path used by TronLink.
 */
import { isBase58CheckAddress } from '../r565/gate.mjs';

export const NILE_CHAIN_ID_HEX = '0xcd8690dc';
export const NILE_CHAIN_ID_DEC = 3448148188;
export const NILE_CAIP2 = 'tron:0xcd8690dc';
export const NILE_NETWORK = 'Nile';
export const WALLETCONNECT_PROVIDER = 'WALLETCONNECT_NILE';

export class WalletConnectSessionError extends Error {
  constructor(code, message = code) {
    super(message);
    this.code = code;
  }
}

/** Accept hex, decimal, CAIP-2, or network name for Nile only. */
export function normalizeNileChainId(value) {
  if (value == null) return null;
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value === NILE_CHAIN_ID_DEC ? NILE_CHAIN_ID_HEX : null;
  }
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  if (lower === 'nile' || lower === NILE_CAIP2 || lower === NILE_CHAIN_ID_HEX) return NILE_CHAIN_ID_HEX;
  if (lower === String(NILE_CHAIN_ID_DEC) || lower === `tron:${NILE_CHAIN_ID_DEC}`) return NILE_CHAIN_ID_HEX;
  if (/^0x[0-9a-f]+$/i.test(raw)) return lower === NILE_CHAIN_ID_HEX ? NILE_CHAIN_ID_HEX : null;
  return null;
}

export function isWalletConnectUri(uri) {
  return typeof uri === 'string'
    && uri.length >= 8
    && uri.length <= 2048
    && /^wc:[0-9A-Za-z._\-]+@[0-9]+(\?[A-Za-z0-9._~\-+=&%:/]*)?$/.test(uri);
}

/**
 * @param {{
 *   address?: string,
 *   chainId?: string|number,
 *   network?: string,
 *   uri?: string|null,
 * }} input
 */
export function assertNileWalletConnectSession(input = {}) {
  const address = typeof input.address === 'string' ? input.address.trim() : '';
  if (!isBase58CheckAddress(address)) {
    throw new WalletConnectSessionError('WC_ADDRESS_INVALID', 'WalletConnect 未返回合法 TRON Nile Owner 地址');
  }
  const network = typeof input.network === 'string' ? input.network.trim() : NILE_NETWORK;
  if (network && network.toLowerCase() !== 'nile') {
    throw new WalletConnectSessionError('WC_NETWORK_NOT_NILE', 'WalletConnect 必须固定 Nile 测试网');
  }
  const chainId = normalizeNileChainId(input.chainId ?? NILE_CHAIN_ID_HEX);
  if (!chainId) {
    throw new WalletConnectSessionError('WC_CHAIN_NOT_NILE', 'WalletConnect 链 ID 不是 Nile (0xcd8690dc)');
  }
  if (input.uri != null && input.uri !== '' && !isWalletConnectUri(input.uri)) {
    throw new WalletConnectSessionError('WC_URI_INVALID', 'WalletConnect URI 无效');
  }
  return {
    address,
    chainId,
    network: NILE_NETWORK,
    caip2: NILE_CAIP2,
    provider: WALLETCONNECT_PROVIDER,
    ownershipVerified: false,
    PRODUCTION_E2E_SUCCESS: false,
  };
}

/**
 * Same public Cloud projectId as monorepo `.env.defaults` / `packages/syncnode-wallet`
 * (`WALLETCONNECT_PROJECT_ID` = `398a2bac5ff40183817ea231d03b79ca`).
 */
export const MONOREPO_WALLETCONNECT_PROJECT_ID = '398a2bac5ff40183817ea231d03b79ca';

const PROJECT_ID_ENV_KEYS = [
  'SYNCNODE_WALLETCONNECT_PROJECT_ID',
  'WALLETCONNECT_PROJECT_ID',
  'REACT_APP_WALLET_CONNECT_PROJECT_ID',
  'NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID',
];

function readProjectId(env = process.env) {
  for (const key of PROJECT_ID_ENV_KEYS) {
    const raw = env[key];
    if (typeof raw === 'string' && raw.trim()) return raw.trim();
  }
  return '';
}

/**
 * Public client config for the V2.5 page (projectId is a public WalletConnect Cloud id).
 * Prefer SyncNode / monorepo env; optionally fall back to the checked-in monorepo projectId.
 */
export function resolveWalletConnectPublicConfig({
  env = process.env,
  origin = null,
  allowMonorepoDefault = true,
} = {}) {
  let projectId = readProjectId(env);
  if (!projectId && allowMonorepoDefault) projectId = MONOREPO_WALLETCONNECT_PROJECT_ID;
  const enabled = Boolean(projectId) && /^[0-9a-f]{32}$/i.test(projectId);
  return {
    enabled,
    projectId: enabled ? projectId : null,
    network: NILE_NETWORK,
    chainId: NILE_CHAIN_ID_HEX,
    chainIdDec: NILE_CHAIN_ID_DEC,
    caip2: NILE_CAIP2,
    // Align with apps/web: SDK JWT aud expects relay.walletconnect.org (not .com).
    relayUrl: typeof env.SYNCNODE_WALLETCONNECT_RELAY_URL === 'string' && env.SYNCNODE_WALLETCONNECT_RELAY_URL.trim()
      ? env.SYNCNODE_WALLETCONNECT_RELAY_URL.trim().replace(/\/+$/, '')
      : 'wss://relay.walletconnect.org',
    origin: typeof origin === 'string' ? origin : null,
    provider: WALLETCONNECT_PROVIDER,
    metadata: {
      name: 'SyncNode V2.5',
      description: 'TRON Nile Owner session via WalletConnect',
      url: typeof origin === 'string' ? origin : 'https://localhost',
      icons: typeof origin === 'string' ? [`${origin}/pwa/apple-touch-icon.png`] : [],
    },
  };
}
