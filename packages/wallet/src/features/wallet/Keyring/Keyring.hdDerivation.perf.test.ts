/**
 * Opt-in: pure HD address derivation timing (production `WebKeyring` → `generateAddressesForMnemonic`).
 * Uses real `ethers` HDNode + `@scure/bip32` HDKey — **no** `jest.mock('./crypto')` in this file.
 *
 * Not collected by default `yarn test` — see `jest.config.cjs` `testPathIgnorePatterns` + `WALLET_INCLUDE_PERF_TESTS`.
 * Run: `yarn test:keyring:profile` (from `packages/wallet`).
 */
import {
  SAMPLE_SEED,
  SAMPLE_SEED_ADDRESS_1,
  SAMPLE_SEED_ADDRESS_10,
  SAMPLE_SEED_ADDRESS_2,
  SAMPLE_SEED_ADDRESS_3,
  SAMPLE_SEED_ADDRESS_4,
  SAMPLE_SEED_ADDRESS_5,
  SAMPLE_SEED_ADDRESS_6,
  SAMPLE_SEED_ADDRESS_7,
  SAMPLE_SEED_ADDRESS_8,
  SAMPLE_SEED_ADDRESS_9,
} from 'uniswap/src/test/fixtures'
import { WebKeyring } from 'wallet/src/features/wallet/Keyring/Keyring.web'

describe('Keyring HD derivation perf (real ethers / scure-bip32)', () => {
  type WebKeyringWithPrivate = WebKeyring & {
    generateAddressesForMnemonic: (
      mnemonic: string,
      start: number,
      stop: number,
    ) => Promise<string[]>
  }

  it('should time generateAddressesForMnemonic indices 0..10 (no storage, no crypto mock)', async () => {
    const keyring = new WebKeyring() as WebKeyringWithPrivate
    const t0 = performance.now()
    const addresses = await keyring.generateAddressesForMnemonic(SAMPLE_SEED, 0, 10)
    const ms = performance.now() - t0

    expect(addresses).toEqual([
      SAMPLE_SEED_ADDRESS_1,
      SAMPLE_SEED_ADDRESS_2,
      SAMPLE_SEED_ADDRESS_3,
      SAMPLE_SEED_ADDRESS_4,
      SAMPLE_SEED_ADDRESS_5,
      SAMPLE_SEED_ADDRESS_6,
      SAMPLE_SEED_ADDRESS_7,
      SAMPLE_SEED_ADDRESS_8,
      SAMPLE_SEED_ADDRESS_9,
      SAMPLE_SEED_ADDRESS_10,
    ])
    console.info(`[Keyring HD profile] generateAddressesForMnemonic(0..10): ${ms.toFixed(2)} ms`)
  })
})
