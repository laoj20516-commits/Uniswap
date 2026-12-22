import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals'
import { constants, generateKeyPairSync, privateDecrypt } from 'node:crypto'
import type { Request } from 'express'
import { verifyAuthenticationResponse } from '@simplewebauthn/server'
import {
  resetEmbeddedWalletLocalStubStateForTests,
  seedEmbeddedWalletLocalStubCredentialForTests,
  tryEmbeddedWalletLocalStub,
} from './embeddedWalletLocalStub.js'
import {
  ANVIL_DEFAULT_ACCOUNT_0_MNEMONIC,
  getEmbeddedWalletStubMnemonic,
} from './embeddedWalletLocalStubSigning.js'

jest.mock('@simplewebauthn/server', () => {
  const actual = jest.requireActual('@simplewebauthn/server') as typeof import('@simplewebauthn/server')
  return {
    ...actual,
    verifyAuthenticationResponse: jest.fn((...args: Parameters<typeof actual.verifyAuthenticationResponse>) =>
      actual.verifyAuthenticationResponse(...args),
    ),
  }
})

function makeReq(partial: Partial<Request>): Request {
  return partial as Request
}

describe('embeddedWalletLocalStub', () => {
  beforeEach(() => {
    process.env['EMBEDDED_WALLET_LOCAL_STUB'] = 'true'
    resetEmbeddedWalletLocalStubStateForTests()
    jest.mocked(verifyAuthenticationResponse).mockImplementation((...args) => {
      const actual = jest.requireActual('@simplewebauthn/server') as typeof import('@simplewebauthn/server')
      return actual.verifyAuthenticationResponse(...args)
    })
  })

  afterEach(() => {
    jest.mocked(verifyAuthenticationResponse).mockReset()
  })
  it('should return 204 for OPTIONS when stub enabled', async () => {
    process.env['EMBEDDED_WALLET_LOCAL_STUB'] = 'true'
    const req = makeReq({ method: 'OPTIONS', headers: {} })
    const r = await tryEmbeddedWalletLocalStub(req, 'Challenge')
    expect(r).not.toBeNull()
    expect(r?.status).toBe(204)
    expect(r?.headers['access-control-allow-origin']).toBe('*')
  })

  it('should return 400 for POST Challenge when Origin missing', async () => {
    process.env['EMBEDDED_WALLET_LOCAL_STUB'] = 'true'
    const req = makeReq({
      method: 'POST',
      body: { type: 1 },
      headers: {},
    })
    const r = await tryEmbeddedWalletLocalStub(req, 'Challenge')
    expect(r?.status).toBe(400)
    expect(r?.body).toContain('Origin')
  })

  it('should use localhost rpId when Challenge Origin is 127.0.0.1 (WebAuthn rejects IP literal rpIds)', async () => {
    process.env['EMBEDDED_WALLET_LOCAL_STUB'] = 'true'
    delete process.env['EMBEDDED_WALLET_LOCAL_RP_ID']
    const req = makeReq({
      method: 'POST',
      body: { type: 1, action: 'CREATE_WALLET' },
      headers: { origin: 'http://127.0.0.1:3000' },
    })
    const r = await tryEmbeddedWalletLocalStub(req, 'Challenge')
    expect(r?.status).toBe(200)
    const challengeBody = JSON.parse(r?.body ?? '{}') as { challengeOptions: string }
    const options = JSON.parse(challengeBody.challengeOptions) as { rp: { id: string } }
    expect(options.rp.id).toBe('localhost')
  })

  it('should use the public host as rpId when Challenge Origin is a Tailscale Funnel HTTPS page', async () => {
    process.env['EMBEDDED_WALLET_LOCAL_RP_ID'] = 'localhost'
    const req = makeReq({
      method: 'POST',
      body: { type: 1, action: 'CREATE_WALLET' },
      headers: { origin: 'https://syncnode.tail99c1b6.ts.net:10000' },
    })
    const r = await tryEmbeddedWalletLocalStub(req, 'Challenge')
    expect(r?.status).toBe(200)
    const challengeBody = JSON.parse(r?.body ?? '{}') as { challengeOptions: string }
    const options = JSON.parse(challengeBody.challengeOptions) as { rp: { id: string } }
    expect(options.rp.id).toBe('syncnode.tail99c1b6.ts.net')
  })

  it('should only allow credentials registered for the Challenge rpId', async () => {
    process.env['EMBEDDED_WALLET_LOCAL_RP_ID'] = 'localhost'
    seedEmbeddedWalletLocalStubCredentialForTests({ credentialId: 'legacy-localhost-cred' })
    seedEmbeddedWalletLocalStubCredentialForTests({
      credentialId: 'funnel-cred',
      rpID: 'syncnode.tail99c1b6.ts.net',
    })

    const challengeFor = async (origin: string): Promise<string[]> => {
      const r = await tryEmbeddedWalletLocalStub(
        makeReq({ method: 'POST', body: { type: 2, action: 'WALLET_SIGNIN' }, headers: { origin } }),
        'Challenge',
      )
      expect(r?.status).toBe(200)
      const challengeBody = JSON.parse(r?.body ?? '{}') as { challengeOptions: string }
      const options = JSON.parse(challengeBody.challengeOptions) as { allowCredentials?: Array<{ id: string }> }
      return (options.allowCredentials ?? []).map((c) => c.id)
    }

    expect(await challengeFor('https://syncnode.tail99c1b6.ts.net:10000')).toEqual(['funnel-cred'])
    expect(await challengeFor('http://localhost:3000')).toEqual(['legacy-localhost-cred'])
  })

  it('should advertise ES256/RS256 only so Windows Hello can save platform passkeys', async () => {
    process.env['EMBEDDED_WALLET_LOCAL_STUB'] = 'true'
    const req = makeReq({
      method: 'POST',
      body: { type: 1, action: 'CREATE_WALLET', options: { username: 'winhello' } },
      headers: { origin: 'http://localhost:3000' },
    })
    const r = await tryEmbeddedWalletLocalStub(req, 'Challenge')
    expect(r?.status).toBe(200)
    const challengeBody = JSON.parse(r?.body ?? '{}') as { challengeOptions: string }
    const options = JSON.parse(challengeBody.challengeOptions) as {
      user: { name: string; displayName: string }
      pubKeyCredParams: Array<{ alg: number; type: string }>
    }
    expect(options.user.name).toBe('winhello')
    expect(options.user.displayName).toBe('winhello')
    expect(options.pubKeyCredParams.map((p) => p.alg)).toEqual([-7, -257])
    expect(options.pubKeyCredParams.every((p) => p.type === 'public-key')).toBe(true)
  })

  it('should return structured handler error with dev hint for invalid CreateWallet credential', async () => {
    process.env['EMBEDDED_WALLET_LOCAL_STUB'] = 'true'
    const req = makeReq({
      method: 'POST',
      body: { credential: 'not-valid-json' },
      headers: { origin: 'http://localhost:3000' },
    })
    const r = await tryEmbeddedWalletLocalStub(req, 'CreateWallet')
    expect(r?.status).toBe(400)
    const parsed = JSON.parse(r?.body ?? '{}') as {
      code: string
      message: string
      hint?: string
      stubErrorCode?: string
    }
    expect(parsed.code).toBe('INVALID_ARGUMENT')
    expect(parsed.message).toContain('invalid credential payload')
    expect(parsed.stubErrorCode).toBe('INVALID_CREDENTIAL_PAYLOAD')
    expect(parsed.hint).toContain('credential')
  })

  it('should return NOT_FOUND with dev guidance when WalletSignin credential is absent from stub store', async () => {
    process.env['EMBEDDED_WALLET_LOCAL_STUB'] = 'true'
    const challengeReq = makeReq({
      method: 'POST',
      body: { type: 2, action: 'WALLET_SIGNIN' },
      headers: { origin: 'http://localhost:3000' },
    })
    const challengeRes = await tryEmbeddedWalletLocalStub(challengeReq, 'Challenge')
    const challengeBody = JSON.parse(challengeRes?.body ?? '{}') as { challengeOptions: string }
    const challengeOptions = JSON.parse(challengeBody.challengeOptions) as { challenge: string }

    const signInReq = makeReq({
      method: 'POST',
      body: {
        credential: JSON.stringify({
          id: 'credential-id-not-in-stub',
          rawId: 'credential-id-not-in-stub',
          type: 'public-key',
          response: {
            clientDataJSON: Buffer.from(
              JSON.stringify({
                type: 'webauthn.get',
                challenge: challengeOptions.challenge,
                origin: 'http://localhost:3000',
              }),
            ).toString('base64url'),
            authenticatorData: Buffer.from('auth-data').toString('base64url'),
            signature: Buffer.from('sig').toString('base64url'),
          },
        }),
      },
      headers: { origin: 'http://localhost:3000' },
    })

    const r = await tryEmbeddedWalletLocalStub(signInReq, 'WalletSignin')
    expect(r?.status).toBe(400)
    const parsed = JSON.parse(r?.body ?? '{}') as { code: string; message: string }
    expect(parsed.code).toBe('NOT_FOUND')
    expect(parsed.message).toContain('CreateWallet')
  })

  it('should return structured AUTH_CREDENTIAL_ON_CREATE_WALLET when login passkey is sent to CreateWallet', async () => {
    process.env['EMBEDDED_WALLET_LOCAL_STUB'] = 'true'
    const challengeReq = makeReq({
      method: 'POST',
      body: { type: 1, action: 'CREATE_WALLET', options: { username: 'stub-test' } },
      headers: { origin: 'http://localhost:3000' },
    })
    const challengeRes = await tryEmbeddedWalletLocalStub(challengeReq, 'Challenge')
    const challengeBody = JSON.parse(challengeRes?.body ?? '{}') as { challengeOptions: string }
    const challengeOptions = JSON.parse(challengeBody.challengeOptions) as { challenge: string }

    const createReq = makeReq({
      method: 'POST',
      body: {
        credential: JSON.stringify({
          id: 'existing-passkey',
          rawId: 'existing-passkey',
          type: 'public-key',
          response: {
            clientDataJSON: Buffer.from(
              JSON.stringify({
                type: 'webauthn.get',
                challenge: challengeOptions.challenge,
                origin: 'http://localhost:3000',
              }),
            ).toString('base64url'),
            authenticatorData: Buffer.from('auth-data').toString('base64url'),
            signature: Buffer.from('sig').toString('base64url'),
          },
        }),
      },
      headers: { origin: 'http://localhost:3000' },
    })

    const r = await tryEmbeddedWalletLocalStub(createReq, 'CreateWallet')
    expect(r?.status).toBe(400)
    const parsed = JSON.parse(r?.body ?? '{}') as {
      code: string
      message: string
      stubErrorCode?: string
      hint?: string
    }
    expect(parsed.code).toBe('INVALID_ARGUMENT')
    expect(parsed.stubErrorCode).toBe('AUTH_CREDENTIAL_ON_CREATE_WALLET')
    expect(parsed.hint).toContain('Create a new passkey')
    expect(parsed.message).toContain('existing passkey')
  })

  it('should return 400 for ExportSeedPhrase when credential is missing', async () => {
    process.env['EMBEDDED_WALLET_LOCAL_STUB'] = 'true'
    const req = makeReq({
      method: 'POST',
      body: { b64EncryptionPublicKey: Buffer.from('not-a-key').toString('base64') },
      headers: { origin: 'http://localhost:3000' },
    })
    const r = await tryEmbeddedWalletLocalStub(req, 'ExportSeedPhrase')
    expect(r?.status).toBe(400)
    const parsed = JSON.parse(r?.body ?? '{}') as { message: string }
    expect(parsed.message).toContain('credential')
  })

  it('should return 400 for ExportSeedPhrase when b64EncryptionPublicKey is missing', async () => {
    process.env['EMBEDDED_WALLET_LOCAL_STUB'] = 'true'
    const req = makeReq({
      method: 'POST',
      body: { credential: '{}' },
      headers: { origin: 'http://localhost:3000' },
    })
    const r = await tryEmbeddedWalletLocalStub(req, 'ExportSeedPhrase')
    expect(r?.status).toBe(400)
    const parsed = JSON.parse(r?.body ?? '{}') as { message: string; code?: string }
    expect(parsed.code).toBe('INVALID_ARGUMENT')
    expect(parsed.message).toContain('b64EncryptionPublicKey')
  })

  it('should use configured web RP ID for Challenge when Origin is chrome-extension', async () => {
    process.env['EMBEDDED_WALLET_LOCAL_STUB'] = 'true'
    process.env['EMBEDDED_WALLET_LOCAL_RP_ID'] = 'localhost'
    const credentialId = 'ext-challenge-rp-cred'
    seedEmbeddedWalletLocalStubCredentialForTests({ credentialId })

    const challengeReq = makeReq({
      method: 'POST',
      body: { type: 2, action: 'EXPORT_SEED_PHRASE' },
      headers: { origin: 'chrome-extension://lnhiogbceogcbhoddelbpliknnbajkln' },
    })
    const challengeRes = await tryEmbeddedWalletLocalStub(challengeReq, 'Challenge')
    expect(challengeRes?.status).toBe(200)
    const challengeBody = JSON.parse(challengeRes?.body ?? '{}') as { challengeOptions: string }
    const challengeOptions = JSON.parse(challengeBody.challengeOptions) as { rpId: string; challenge: string }
    // Production parity: Challenge rpID is the web RP (ceremony on /auth/passkey/extension), not extension id.
    expect(challengeOptions.rpId).toBe('localhost')
    expect(challengeOptions.challenge).toBeTruthy()
  })

  it('should fall back to localhost rpID for chrome-extension Origin when EMBEDDED_WALLET_LOCAL_RP_ID is unset', async () => {
    process.env['EMBEDDED_WALLET_LOCAL_STUB'] = 'true'
    delete process.env['EMBEDDED_WALLET_LOCAL_RP_ID']
    const credentialId = 'ext-challenge-rp-fallback'
    seedEmbeddedWalletLocalStubCredentialForTests({ credentialId })

    const challengeReq = makeReq({
      method: 'POST',
      body: { type: 2, action: 'EXPORT_SEED_PHRASE' },
      headers: { origin: 'chrome-extension://lnhiogbceogcbhoddelbpliknnbajkln' },
    })
    const challengeRes = await tryEmbeddedWalletLocalStub(challengeReq, 'Challenge')
    expect(challengeRes?.status).toBe(200)
    const challengeBody = JSON.parse(challengeRes?.body ?? '{}') as { challengeOptions: string }
    const challengeOptions = JSON.parse(challengeBody.challengeOptions) as { rpId: string }
    expect(challengeOptions.rpId).toBe('localhost')
  })

  it('should Challenge EXPORT_SEED_PHRASE then ExportSeedPhrase with Anvil #0 mnemonic (RSA-OAEP)', async () => {
    const credentialId = 'export-seed-cred-id'
    seedEmbeddedWalletLocalStubCredentialForTests({ credentialId })

    const challengeReq = makeReq({
      method: 'POST',
      body: { type: 2, action: 'EXPORT_SEED_PHRASE' },
      headers: { origin: 'http://localhost:3000' },
    })
    const challengeRes = await tryEmbeddedWalletLocalStub(challengeReq, 'Challenge')
    expect(challengeRes?.status).toBe(200)
    const challengeBody = JSON.parse(challengeRes?.body ?? '{}') as { challengeOptions: string }
    const challengeOptions = JSON.parse(challengeBody.challengeOptions) as { challenge: string }
    expect(challengeOptions.challenge).toBeTruthy()

    jest.mocked(verifyAuthenticationResponse).mockResolvedValueOnce({
      verified: true,
      authenticationInfo: {
        newCounter: 1,
        credentialID: 'AQ',
        credentialDeviceType: 'singleDevice',
        credentialBackedUp: false,
        origin: 'http://localhost:3000',
        rpID: 'localhost',
        userVerified: true,
      },
    })

    const { publicKey, privateKey } = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicExponent: 0x10001,
    })
    const b64EncryptionPublicKey = publicKey.export({ type: 'spki', format: 'der' }).toString('base64')

    const exportReq = makeReq({
      method: 'POST',
      body: {
        b64EncryptionPublicKey,
        credential: JSON.stringify({
          id: credentialId,
          rawId: credentialId,
          type: 'public-key',
          response: {
            clientDataJSON: Buffer.from(
              JSON.stringify({
                type: 'webauthn.get',
                challenge: challengeOptions.challenge,
                origin: 'http://localhost:3000',
              }),
            ).toString('base64url'),
            authenticatorData: Buffer.from('auth-data').toString('base64url'),
            signature: Buffer.from('sig').toString('base64url'),
          },
        }),
      },
      headers: { origin: 'http://localhost:3000' },
    })

    const exportRes = await tryEmbeddedWalletLocalStub(exportReq, 'ExportSeedPhrase')
    expect(exportRes?.status).toBe(200)
    const exportBody = JSON.parse(exportRes?.body ?? '{}') as { encryptedSeedPhrase: string }
    expect(exportBody.encryptedSeedPhrase).toBeTruthy()

    const decrypted = privateDecrypt(
      {
        key: privateKey,
        padding: constants.RSA_PKCS1_OAEP_PADDING,
        oaepHash: 'sha256',
      },
      Buffer.from(exportBody.encryptedSeedPhrase, 'base64'),
    )
    expect(decrypted.toString('utf8')).toBe(getEmbeddedWalletStubMnemonic())
    expect(decrypted.toString('utf8')).toBe(ANVIL_DEFAULT_ACCOUNT_0_MNEMONIC)
  })
})

describe('simplewebauthn asn1-schema resolution', () => {
  it('should unwrap EC2 DER signatures without ECDSASigValue schema mismatch', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- assert runtime graph used by @simplewebauthn/server
    const path = require('node:path') as typeof import('node:path')
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const serverEntry = require.resolve('@simplewebauthn/server')
    // Entry is `.../script/index.js` (CJS) — helpers live next to it under `script/helpers/...`.
    const scriptDir = path.dirname(serverEntry)
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const unwrap = require(path.join(scriptDir, 'helpers/iso/isoCrypto/unwrapEC2Signature.js')) as {
      unwrapEC2Signature: (signature: Uint8Array, crv: number) => Uint8Array
    }
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { COSECRV } = require(path.join(scriptDir, 'helpers/cose.js')) as {
      COSECRV: { P256: number }
    }
    // Minimal DER ECDSASigValue: SEQUENCE { INTEGER 1, INTEGER 1 }
    const der = Uint8Array.from(Buffer.from('3006020101020101', 'hex'))
    expect(() => unwrap.unwrapEC2Signature(der, COSECRV.P256)).not.toThrow(/Cannot get schema for/)
    const unwrapped = unwrap.unwrapEC2Signature(der, COSECRV.P256)
    expect(unwrapped.byteLength).toBe(64)
  })
})
