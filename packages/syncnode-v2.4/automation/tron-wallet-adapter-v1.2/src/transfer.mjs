const SUN_PER_TRX = 1_000_000n;
const MAX_SUN = BigInt(Number.MAX_SAFE_INTEGER);

export class TransferCheckError extends Error {}
const fail = message => { throw new TransferCheckError(message); };

export const explorers = Object.freeze({
  Mainnet: 'https://tronscan.org/#/transaction/',
  Nile: 'https://nile.tronscan.org/#/transaction/',
});

export function parseTrxAmount(text) {
  if (typeof text !== 'string') return null;
  const match = /^(\d{1,10})(?:\.(\d{1,6}))?$/.exec(text.trim());
  if (!match) return null;
  const sun = BigInt(match[1]) * SUN_PER_TRX + BigInt((match[2] ?? '').padEnd(6, '0'));
  return sun > 0n && sun <= MAX_SUN ? sun : null;
}

export function validateTransfer({from, to, amountText, balanceSun, isAddress, toHex}) {
  const recipient = typeof to === 'string' ? to.trim() : '';
  if (!recipient || !isAddress(recipient)) return {ok: false, reason: 'invalid-recipient'};
  if (toHex(recipient).toLowerCase() === toHex(from).toLowerCase()) return {ok: false, reason: 'same-account'};
  const sun = parseTrxAmount(amountText);
  if (sun === null) return {ok: false, reason: 'invalid-amount'};
  if (!/^\d{1,30}$/.test(balanceSun ?? '') || sun > BigInt(balanceSun)) return {ok: false, reason: 'insufficient-balance'};
  return {ok: true, to: recipient, sun};
}

export const transferProblems = Object.freeze({
  'invalid-recipient': '收款地址不是有效的 TRON 地址。',
  'same-account': '收款地址不能是当前账户。',
  'invalid-amount': '金额须大于 0，最多 6 位小数。',
  'insufficient-balance': '金额超过当前可用 TRX 余额。',
});

// Bind the structured fields we check to the bytes the wallet will sign before asking for a signature.
export function verifyUnsignedTransfer(tx, {from, to, sun, toHex, txCheck}) {
  if (!tx || typeof tx !== 'object' || !txCheck(tx)) fail('交易数据与交易哈希不一致');
  const contracts = tx.raw_data?.contract;
  if (!Array.isArray(contracts) || contracts.length !== 1 || contracts[0]?.type !== 'TransferContract') {
    fail('交易类型不是单笔 TRX 转账');
  }
  const value = contracts[0].parameter?.value ?? {};
  const same = (hex, address) => typeof hex === 'string' && hex.toLowerCase() === toHex(address).toLowerCase();
  if (!same(value.owner_address, from)) fail('交易付款账户与已连接钱包不一致');
  if (!same(value.to_address, to)) fail('交易收款地址与输入不一致');
  if (!Number.isSafeInteger(value.amount) || BigInt(value.amount) !== sun) fail('交易金额与输入不一致');
  return tx;
}

// Broadcast exactly the verified transaction; only the signatures come from the wallet.
export function attachVerifiedSignature(unsigned, signed) {
  if (!signed || signed.txID !== unsigned.txID || signed.raw_data_hex !== unsigned.raw_data_hex) {
    fail('钱包返回的交易与待签交易不一致');
  }
  const signature = signed.signature;
  if (!Array.isArray(signature) || signature.length === 0 || !signature.every(item => /^[\da-f]{130}$/i.test(item))) {
    fail('钱包未返回有效签名');
  }
  return {...unsigned, signature: [...signature]};
}

function decodeNodeMessage(message) {
  if (typeof message !== 'string' || !/^([\da-f]{2})+$/i.test(message)) return '';
  const bytes = Uint8Array.from(message.match(/../g), byte => parseInt(byte, 16));
  return new TextDecoder().decode(bytes).replace(/[^\x20-\x7e]/g, '').slice(0, 160);
}

export function broadcastOutcome(result, txID) {
  if (result?.result === true) return {ok: true, txID};
  const code = typeof result?.code === 'string' ? result.code : 'UNKNOWN';
  const detail = decodeNodeMessage(result?.message);
  return {ok: false, message: '节点拒绝广播（' + code + (detail ? '：' + detail : '') + '）。'};
}

export function confirmationState(info) {
  if (!info || typeof info !== 'object' || !Number.isSafeInteger(info.blockNumber)) return {final: false};
  const failed = info.result === 'FAILED' || (info.receipt?.result && info.receipt.result !== 'SUCCESS');
  return {final: true, ok: !failed, blockNumber: info.blockNumber};
}

export function signingMessage(error) {
  const code = Number(error?.code ?? error?.cause?.code ?? error?.error?.code);
  const text = String(error?.message ?? '');
  if (code === 4001 || /reject|cancel|denied|declined/i.test(text)) return '持有人拒绝了签名请求，交易未发送。';
  if (error?.name === 'WalletDisconnectedError' || error?.name === 'WalletNotConnectedError') return '钱包已断开，交易未发送。';
  return '钱包签名未完成，交易未发送。';
}
