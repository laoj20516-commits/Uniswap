import type {AccountView} from './schemas'
import type {NetworkId} from './network'
import {BROADCAST_ENABLED} from './modes'

/** Deterministic mock account — no real keys, no broadcast. */
export const MOCK_ADDRESS = 'TSyncNodeMockWallet111111111111111111'

export function createMockAccount(network: NetworkId): AccountView {
  return {
    address: MOCK_ADDRESS,
    label: 'Mock Lab Account',
    network,
    mode: 'MOCK',
    balanceSunDisplay: '0',
  }
}

export function mockSignMessage(message: string): {signature: string; mock: true} {
  if (BROADCAST_ENABLED) {
    throw new Error('Invariant: BROADCAST_ENABLED must stay false in mock wallet')
  }
  const hex = [...new TextEncoder().encode(message)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 32)
  return {signature: `mock-sig:${hex}`, mock: true}
}

export function mockSignTransaction(txPreview: Record<string, unknown>): {
  signed: false
  mock: true
  preview: Record<string, unknown>
  reason: string
} {
  return {
    signed: false,
    mock: true,
    preview: txPreview,
    reason:
      'Mock mode previews only. Does not produce production signatures or broadcast.',
  }
}
