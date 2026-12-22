import { describe, it, expect } from '@jest/globals'
import {
  buildCreateWalletConnectBody,
  buildExportSeedPhraseConnectBody,
  buildListAuthenticatorsConnectBody,
  parseListAuthenticatorsConnectBody,
} from './embeddedWalletConnectJson.js'

describe('embeddedWalletConnectJson', () => {
  it('should round-trip ListAuthenticators through client-embeddedwallet fromJson', () => {
    const body = buildListAuthenticatorsConnectBody([
      {
        id: 'cred-id-1',
        type: 'PASSKEY',
        creationTimeIso: '2024-06-01T12:00:00.000Z',
      },
    ])
    const parsed = parseListAuthenticatorsConnectBody(body)
    expect(parsed.authenticators).toHaveLength(1)
    expect(parsed.authenticators[0]?.id).toBe('cred-id-1')
    expect(parsed.authenticators[0]?.creationTime?.toDate().toISOString()).toBe('2024-06-01T12:00:00.000Z')
  })

  it('should round-trip ListAuthenticators with PASSKEY type from local stub store', () => {
    const body = buildListAuthenticatorsConnectBody([
      {
        id: 'cred-id-1',
        type: 'PASSKEY',
        providerName: 'AUTHENTICATOR_NAME_TYPE_UNSPECIFIED',
        creationTimeIso: '2024-06-01T12:00:00.000Z',
      },
    ])
    const parsed = parseListAuthenticatorsConnectBody(body)
    expect(parsed.authenticators[0]?.type).toBe('PASSKEY')
    expect(JSON.parse(body)).toMatchObject({
      authenticators: [{ id: 'cred-id-1', type: 'PASSKEY', creationTime: '2024-06-01T12:00:00Z' }],
    })
  })

  it('should round-trip ListAuthenticators when stub store uses providerName enum strings', () => {
    const body = buildListAuthenticatorsConnectBody([
      {
        id: 'cred-id-1',
        type: 'PASSKEY',
        providerName: 'AUTHENTICATOR_NAME_TYPE_UNSPECIFIED',
        creationTimeIso: '2024-06-01T12:00:00.000Z',
      },
    ])
    const parsed = parseListAuthenticatorsConnectBody(body)
    expect(parsed.authenticators).toHaveLength(1)
    expect(parsed.authenticators[0]?.creationTime?.toDate().toISOString()).toBe('2024-06-01T12:00:00.000Z')
  })

  it('should emit encryptedSeedPhrase for ExportSeedPhrase', () => {
    const body = buildExportSeedPhraseConnectBody('encrypted-b64')
    expect(JSON.parse(body)).toEqual({ encryptedSeedPhrase: 'encrypted-b64' })
  })

  it('should emit walletAddress for CreateWallet', () => {
    const body = buildCreateWalletConnectBody('0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266')
    expect(JSON.parse(body)).toEqual({ walletAddress: '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266' })
  })
})
