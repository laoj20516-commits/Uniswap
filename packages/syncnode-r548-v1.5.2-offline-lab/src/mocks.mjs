import { randomBytes } from 'node:crypto';
import { LAB_ORIGIN, LAB_NETWORK } from './guard.mjs';

/** Mock wallet: a synthetic lab account. The address prefix "LAB" is not a valid TRON address. */
export function createMockWallet(label = 'mock-wallet') {
  const id = randomBytes(8).toString('hex');
  return {
    origin: LAB_ORIGIN,
    mock: true,
    network: LAB_NETWORK,
    label,
    id,
    address: `LAB${randomBytes(16).toString('hex')}`,
  };
}

/** Mock device holder: a synthetic paired device that answers lab approval requests. */
export function createMockHolder(label = 'mock-holder') {
  return {
    origin: LAB_ORIGIN,
    mock: true,
    label,
    deviceId: randomBytes(32).toString('hex'),
  };
}
