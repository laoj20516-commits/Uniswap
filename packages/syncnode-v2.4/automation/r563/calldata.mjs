import { createRequire } from 'node:module';
import { hexAddress } from '../../../sync-node-tron/scripts/unified-workflow/policy.mjs';

const require = createRequire(new URL('../../../sync-node-tron/package.json', import.meta.url));
const { ethers } = require('ethers');

const TRC20 = new ethers.Interface([
  'function approve(address spender, uint256 amount) returns (bool)',
  'function allowance(address owner, address spender) view returns (uint256)',
  'function transferFrom(address from, address to, uint256 amount) returns (bool)',
]);

function evm(address) {
  return '0x' + hexAddress(address).slice(2);
}

export function allowanceCalldata({ owner, spender }) {
  return TRC20.encodeFunctionData('allowance', [evm(owner), evm(spender)]);
}

export function transferFromCalldata({ from, to, amount }) {
  const units = BigInt(amount);
  if (units <= 0n) throw Error('PLAN_REJECTED');
  return TRC20.encodeFunctionData('transferFrom', [evm(from), evm(to), units]);
}

export function decodeAllowanceResult(hex) {
  const raw = String(hex || '').replace(/^0x/i, '');
  if (!raw) return 0n;
  const [value] = TRC20.decodeFunctionResult('allowance', '0x' + raw);
  return BigInt(value);
}

export { TRC20 };
