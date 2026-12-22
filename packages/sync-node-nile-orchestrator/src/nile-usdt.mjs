import { createHash } from 'node:crypto';
import { address, check } from './policy.mjs';

export const NILE_USDT = 'TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf';
export const NILE_USDT_HEX = address(NILE_USDT);
// Pinned deployment bytecode (getcontract.bytecode), not runtimecode; full archives are in contracts/nile/.
// User attachment independently matched to the Nile node on 2026-11-03.
export const NILE_USDT_CODE_SHA256 = '2866816060782939f36b0f42dd695c197b72d4ea133f433a08575c9a528a93b5';
export const TRANSFER_TOPIC = 'ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
export const addressWord = a => address(a).slice(2).padStart(64,'0');
export const transferData = (to, amount) => 'a9059cbb'+addressWord(to)+BigInt(amount).toString(16).padStart(64,'0');
export const bytecodeHash = hex => {
  check(typeof hex==='string'&&/^(?:[0-9a-fA-F]{2})+$/.test(hex),'Missing token bytecode');
  return createHash('sha256').update(Buffer.from(hex,'hex')).digest('hex');
};
export function requireTokenTransfer(logs, {owner,to,amount}) {
  const matches = (logs??[]).filter(l => {
    const h=String(l.address??'').replace(/^0x/,'').toLowerCase();
    return (h===NILE_USDT_HEX||h===NILE_USDT_HEX.slice(2)) && l.topics?.[0]?.toLowerCase()===TRANSFER_TOPIC;
  });
  check(matches.length===1,'Expected exactly one pinned USDT Transfer event');
  const l=matches[0];
  check(l.topics.length===3&&l.topics[1].toLowerCase()===addressWord(owner)&&l.topics[2].toLowerCase()===addressWord(to)&&typeof l.data==='string'&&/^[0-9a-fA-F]{64}$/.test(l.data)&&BigInt('0x'+l.data)===BigInt(amount),'USDT Transfer event differs from proposal');
}
