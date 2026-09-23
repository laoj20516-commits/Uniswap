/**
 * Opt-in: wall-clock phases for import → unlock → `generateAddressesForMnemonicId` (same stubs as `Keyring.test.ts`).
 * HD path inside `generateAddressesForMnemonic` is **real** (ethers / scure-bip32); encrypt/decrypt use `keyringWebTestCryptoMock`.
 *
 * Run from `packages/wallet`: `yarn test:keyring:profile`
 */
import {
  SAMPLE_PASSWORD,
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
import { ENCRYPTION_KEY_STORAGE_KEY } from 'wallet/src/utils/persistedStorage'

require('./keyringWebTestChromeSession.cjs').installChromeSessionStorageMock()

jest.mock('./crypto', () => require('./keyringWebTestCryptoMock.cjs').createMock())
const { base64EncryptionKey } = require('./keyringWebTestCryptoMock.cjs')

const profile = process.env.WALLET_KEYRING_PROFILE === '1'

;(profile ? describe : describe.skip)('Keyring web flow perf (crypto test stub + real HD)', () => {
  beforeEach(async () => {
    await chrome.storage.local.clear()
  })

  beforeEach(() => {
    jest.spyOn(chrome.storage.session, 'get').mockImplementation(() => {
      return Promise.resolve({ [ENCRYPTION_KEY_STORAGE_KEY]: base64EncryptionKey })
    })
  })

  it('should log import / unlock / generateAddressesForMnemonicId timings', async () => {
    const keyring = new WebKeyring()

    const t0 = performance.now()
    await keyring.importMnemonic(SAMPLE_SEED, SAMPLE_PASSWORD)
    const tImport = performance.now()

    await keyring.unlock(SAMPLE_PASSWORD)
    const tUnlock = performance.now()

    const addresses = await keyring.generateAddressesForMnemonicId(SAMPLE_SEED_ADDRESS_1, 0, 10)
    const tDone = performance.now()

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

    console.info(
      '[Keyring flow profile] ms — importMnemonic:',
      (tImport - t0).toFixed(1),
      'unlock:',
      (tUnlock - tImport).toFixed(1),
      'generateAddressesForMnemonicId(0..10):',
      (tDone - tUnlock).toFixed(1),
      'total:',
      (tDone - t0).toFixed(1),
    )
  })
})
