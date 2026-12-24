const MAX_HD_INDEX = 0x7fffffff;
const MNEMONIC_WORD_COUNTS = new Set([12, 15, 18, 21, 24]);

export function parseHdIndex(text) {
  if (typeof text !== 'string' || !/^\d{1,10}$/.test(text.trim())) return null;
  const value = Number(text.trim());
  return value <= MAX_HD_INDEX ? value : null;
}

export function normalizeMnemonic(text) {
  if (typeof text !== 'string') return null;
  const words = text.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return MNEMONIC_WORD_COUNTS.has(words.length) && words.every(word => /^[a-z]+$/.test(word)) ? words.join(' ') : null;
}

export function normalizePrivateKey(text) {
  if (typeof text !== 'string') return null;
  const hex = text.trim().replace(/^0x/i, '');
  return /^[\da-f]{64}$/i.test(hex) && !/^0+$/.test(hex) ? hex.toLowerCase() : null;
}

export function parseJsonObject(text) {
  if (typeof text !== 'string' || !text.trim()) return null;
  try {
    const value = JSON.parse(text);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

export function parseAddressList(text) {
  if (typeof text !== 'string') return [];
  return [...new Set(text.split(/[\s,]+/).map(item => item.trim()).filter(Boolean))];
}

export function parsePermissionId(text) {
  if (typeof text !== 'string' || !/^\d{1,2}$/.test(text.trim())) return null;
  const value = Number(text.trim());
  return value <= 15 ? value : null;
}

export function parseEvmChainId(text) {
  if (typeof text !== 'string') return null;
  const trimmed = text.trim();
  const value = /^0x[\da-f]{1,12}$/i.test(trimmed) ? parseInt(trimmed, 16) : /^\d{1,15}$/.test(trimmed) ? Number(trimmed) : NaN;
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

// TronWeb's v1 message signing only accepts hex; plain text is UTF-8 encoded first.
export function toHexMessage(text) {
  if (typeof text !== 'string' || !text) return '';
  if (/^0x([\da-f]{2})+$/i.test(text)) return text.slice(2).toLowerCase();
  return Array.from(new TextEncoder().encode(text), byte => byte.toString(16).padStart(2, '0')).join('');
}

export function transferCost(info) {
  const receipt = info?.receipt ?? {};
  const count = value => (Number.isSafeInteger(value) && value >= 0 ? value : 0);
  return {energy: count(receipt.energy_usage_total), bandwidth: count(receipt.net_usage), burn: count(info?.fee)};
}

export function maskSecret(secret, revealed) {
  if (typeof secret !== 'string' || !secret) return '';
  if (revealed) return secret;
  return secret.length <= 12 ? '•'.repeat(secret.length) : secret.slice(0, 4) + '•'.repeat(12) + secret.slice(-4);
}

export function describeEngineError(error) {
  const text = typeof error?.message === 'string' ? error.message : typeof error === 'string' ? error : '';
  if (error?.name === 'TransportOpenUserCancelled' || error?.name === 'NotFoundError') return '未选择 Ledger 设备。';
  if (/web bluetooth not supported/i.test(text)) return '当前浏览器不支持 Web Bluetooth。';
  if (error?.name === 'DisconnectedDevice' || /gatt|disconnected/i.test(text)) return 'Ledger 蓝牙连接已断开，请重试。';
  if (/reject|denied|cancel|0x6985/i.test(text)) return '设备上已拒绝操作。';
  if (/0x6a80|0x6511|0x6e00|CLA_NOT_SUPPORTED|app/i.test(text) && /ledger|0x/i.test(text)) return 'Ledger 未打开对应应用或不支持该数据。';
  if (/No device selected|NotFoundError|Access denied/i.test(text)) return '未选择 Ledger 设备。';
  if (/Invalid parameter/i.test(text)) return '参数无效。';
  return text ? text.slice(0, 200) : '操作失败。';
}

export function formatStatisticsReport({xMessage, yMessage, isEncrypt}) {
  return [
    'X（资产沉淀）：' + (xMessage || '无待上报记录'),
    'Y（交易记录）：' + (yMessage || '无待上报记录'),
    '加密上报：' + (isEncrypt ? '是' : '否'),
  ].join('\n');
}
