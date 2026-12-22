/**
 * Browser-side Nile WalletConnect gates (mirrors automation/r566/walletconnect-session.mjs).
 * Kept under web/v25 so the static V2.5 origin can import it without leaving the served root.
 */
export const NILE_CHAIN_ID_HEX = '0xcd8690dc';
export const NILE_CHAIN_ID_DEC = 3448148188;
export const NILE_NETWORK = 'Nile';
export const WALLETCONNECT_PROVIDER = 'WALLETCONNECT_NILE';

const BASE58_RE = /^T[1-9A-HJ-NP-Za-km-z]{33}$/;
const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

function decodeBase58(str) {
  if (typeof str !== 'string' || !str.length) return null;
  let num = 0n;
  for (const ch of str) {
    const i = ALPHABET.indexOf(ch);
    if (i < 0) return null;
    num = num * 58n + BigInt(i);
  }
  const hex = num.toString(16);
  const padded = hex.length % 2 ? `0${hex}` : hex;
  const bytes = new Uint8Array(padded.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(padded.slice(i * 2, i * 2 + 2), 16);
  let zeros = 0;
  for (const ch of str) {
    if (ch !== '1') break;
    zeros += 1;
  }
  const out = new Uint8Array(zeros + bytes.length);
  out.set(bytes, zeros);
  return out;
}

async function sha256(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return new Uint8Array(digest);
}

export async function isBase58CheckAddress(address) {
  if (!BASE58_RE.test(address)) return false;
  const decoded = decodeBase58(address);
  if (!decoded || decoded.length !== 25 || decoded[0] !== 0x41) return false;
  const payload = decoded.subarray(0, 21);
  const checksum = decoded.subarray(21);
  const hash1 = await sha256(payload);
  const hash2 = await sha256(hash1);
  return checksum[0] === hash2[0] && checksum[1] === hash2[1] && checksum[2] === hash2[2] && checksum[3] === hash2[3];
}

export function normalizeNileChainId(value) {
  if (value == null) return null;
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value === NILE_CHAIN_ID_DEC ? NILE_CHAIN_ID_HEX : null;
  }
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  if (lower === 'nile' || lower === 'tron:0xcd8690dc' || lower === NILE_CHAIN_ID_HEX) return NILE_CHAIN_ID_HEX;
  if (lower === String(NILE_CHAIN_ID_DEC)) return NILE_CHAIN_ID_HEX;
  if (/^0x[0-9a-f]+$/i.test(raw)) return lower === NILE_CHAIN_ID_HEX ? NILE_CHAIN_ID_HEX : null;
  return null;
}

export async function assertNileWalletConnectSession(input = {}) {
  const address = typeof input.address === 'string' ? input.address.trim() : '';
  if (!(await isBase58CheckAddress(address))) {
    throw Error('WalletConnect 未返回合法 TRON Nile Owner 地址');
  }
  const network = typeof input.network === 'string' ? input.network.trim() : NILE_NETWORK;
  if (network && network.toLowerCase() !== 'nile') {
    throw Error('WalletConnect 必须固定 Nile 测试网');
  }
  const chainId = normalizeNileChainId(input.chainId ?? NILE_CHAIN_ID_HEX);
  if (!chainId) throw Error('WalletConnect 链 ID 不是 Nile (0xcd8690dc)');
  return {
    address,
    chainId,
    network: NILE_NETWORK,
    provider: WALLETCONNECT_PROVIDER,
  };
}
