import { ZeroAddress, formatEther, parseEther, type Provider } from 'ethers';
import { requireAddressArg } from './node-set-ops';

export interface EthTransferTransaction {
  to: string;
  value: bigint;
  safeBalance: bigint;
  recipientIsContract: boolean;
}

function requireEthAmount(value: unknown): bigint {
  if (typeof value !== 'string' || !/^\d+(\.\d{1,18})?$/.test(value.trim())) {
    throw new Error('--amount must be a positive ETH amount such as 0.01');
  }
  const amount = parseEther(value.trim());
  if (amount === 0n) {
    throw new Error('--amount must be a positive ETH amount such as 0.01');
  }
  return amount;
}

/**
 * Safe → recipient plain ETH transfer. Checks the Safe balance covers the amount and,
 * for a recipient with code, simulates the transfer from the Safe so a contract that
 * rejects ETH fails here instead of after the owners sign.
 */
export async function buildEthTransferTransaction(
  safe: string,
  provider: Provider,
  toArg: unknown,
  amountArg: unknown
): Promise<EthTransferTransaction> {
  const to = requireAddressArg('to', toArg);
  if (to === ZeroAddress) {
    throw new Error('--to must not be the zero address');
  }
  if (to === safe) {
    throw new Error('--to is the Safe itself');
  }
  const value = requireEthAmount(amountArg);
  const safeBalance = await provider.getBalance(safe);
  if (safeBalance < value) {
    throw new Error(`Safe balance ${formatEther(safeBalance)} ETH is below ${formatEther(value)} ETH`);
  }
  const recipientIsContract = (await provider.getCode(to)) !== '0x';
  if (recipientIsContract) {
    try {
      await provider.call({ from: safe, to, value, data: '0x' });
    } catch {
      throw new Error(`Recipient contract ${to} rejects a plain ETH transfer`);
    }
  }
  return { to, value, safeBalance, recipientIsContract };
}
