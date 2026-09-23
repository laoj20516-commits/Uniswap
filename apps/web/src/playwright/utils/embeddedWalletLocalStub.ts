import type { APIRequestContext, APIResponse } from '@playwright/test'
import { Buffer } from 'node:buffer'
import type { Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'

/** Wallet address from backend `embeddedWalletLocalStubSigning` (Foundry Anvil account #0). */
export const EMBEDDED_WALLET_LOCAL_STUB_WALLET_ADDRESS =
  '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266' as const

/**
 * Foundry Anvil default account #0 private key (public test key — never a production secret).
 * Matches backend `ANVIL_DEFAULT_ACCOUNT_0_PRIVATE_KEY` / ExportSeedPhrase stub.
 */
export const ANVIL_DEFAULT_ACCOUNT_0_PRIVATE_KEY =
  '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80' as Hex

/**
 * Foundry Anvil #0 BIP-39 mnemonic (public test vector — never a production secret).
 * Closed loop: backend `ExportSeedPhrase` RSA-OAEP-encrypts this UTF-8 string → web
 * `utils.web.ts` `exportSeedPhrase()` decrypts → RecoveryPhrase UI shows 12 words.
 * Must stay identical to `backend/.../embeddedWalletLocalStubSigning.ts`.
 */
export const ANVIL_DEFAULT_ACCOUNT_0_MNEMONIC =
  'test test test test test test test test test test test junk' as const

/** ConnectRPC path aligned with `packages/uniswap/src/data/rest/embeddedWallet/requests.ts` + setupProxy `/v2`. */
export const EMBEDDED_WALLET_SERVICE_BASE =
  '/v2/uniswap.embeddedwallet.v1.EmbeddedWalletService' as const

/** Local unitags API (CRA `/api` proxy → backend). */
export const LOCAL_UNITAGS_USERNAME_PATH = '/api/unitags/username' as const

export const EMBEDDED_WALLET_CHALLENGE_PATH = `${EMBEDDED_WALLET_SERVICE_BASE}/Challenge` as const
export const EMBEDDED_WALLET_CREATE_WALLET_PATH = `${EMBEDDED_WALLET_SERVICE_BASE}/CreateWallet` as const
export const EMBEDDED_WALLET_DISCONNECT_PATH = `${EMBEDDED_WALLET_SERVICE_BASE}/DisconnectWallet` as const

const CONNECT_JSON_HEADERS = {
  'Content-Type': 'application/json',
  'Connect-Protocol-Version': '1',
} as const

export type EmbeddedWalletChallengeOptions = {
  rp?: { id?: string; name?: string }
  challenge?: string
  user?: { name?: string }
}

export type EmbeddedWalletChallengeSmokeBody = {
  challengeOptions: string
}

/** POST Challenge — same JSON shape the frontend Connect client sends to the local stub. */
export async function postEmbeddedWalletChallengeSmoke(
  request: APIRequestContext,
  options: {
    type?: number | string
    action?: number | string
    username?: string
    origin?: string
  } = {},
): Promise<APIResponse> {
  const {
    type = 1,
    action = 'CREATE_WALLET',
    username = 'playwright-smoke',
    origin = 'http://localhost:3000',
  } = options

  return request.post(EMBEDDED_WALLET_CHALLENGE_PATH, {
    headers: {
      ...CONNECT_JSON_HEADERS,
      Origin: origin,
    },
    data: {
      type,
      action,
      options: { username },
    },
  })
}

/** POST DisconnectWallet — no passkey; local stub returns `{}`. */
export async function postEmbeddedWalletDisconnectSmoke(
  request: APIRequestContext,
  options: { origin?: string } = {},
): Promise<APIResponse> {
  const { origin = 'http://localhost:3000' } = options

  return request.post(EMBEDDED_WALLET_DISCONNECT_PATH, {
    headers: {
      ...CONNECT_JSON_HEADERS,
      Origin: origin,
    },
    data: {},
  })
}

export function parseEmbeddedWalletChallengeBody(body: EmbeddedWalletChallengeSmokeBody): {
  challengeOptions: EmbeddedWalletChallengeOptions
} {
  const challengeOptions = JSON.parse(body.challengeOptions) as EmbeddedWalletChallengeOptions
  return { challengeOptions }
}

/** Build a webauthn.get credential (login) mistakenly sent to CreateWallet — reproduces dev "existing passkey" failure. */
export function buildWebAuthnGetCredentialForChallenge(
  challenge: string,
  origin = 'http://localhost:3000',
): string {
  return JSON.stringify({
    id: 'smoke-existing-passkey-id',
    rawId: 'smoke-existing-passkey-id',
    type: 'public-key',
    response: {
      clientDataJSON: Buffer.from(
        JSON.stringify({
          type: 'webauthn.get',
          challenge,
          origin,
        }),
      ).toString('base64url'),
      authenticatorData: Buffer.from('smoke-auth-data').toString('base64url'),
      signature: Buffer.from('smoke-signature').toString('base64url'),
    },
  })
}

/** Challenge → CreateWallet smoke: rejects login credential on registration (AUTH_CREDENTIAL_ON_CREATE_WALLET). */
export async function postEmbeddedWalletCreateWalletExistingPasskeySmoke(
  request: APIRequestContext,
  options: { origin?: string } = {},
): Promise<{ challengeResponse: APIResponse; createWalletResponse: APIResponse }> {
  const { origin = 'http://localhost:3000' } = options
  const challengeResponse = await postEmbeddedWalletChallengeSmoke(request, { origin })
  const challengeBody = (await challengeResponse.json()) as EmbeddedWalletChallengeSmokeBody
  const { challengeOptions } = parseEmbeddedWalletChallengeBody(challengeBody)
  const challenge = challengeOptions.challenge
  if (!challenge) {
    throw new Error('Challenge smoke response missing challenge')
  }

  const createWalletResponse = await request.post(EMBEDDED_WALLET_CREATE_WALLET_PATH, {
    headers: {
      ...CONNECT_JSON_HEADERS,
      Origin: origin,
    },
    data: {
      credential: buildWebAuthnGetCredentialForChallenge(challenge, origin),
    },
  })

  return { challengeResponse, createWalletResponse }
}

/**
 * Clears any local unitag claimed by the fixed EW stub address (Anvil #0).
 * Local stub always reconnects to the same address, so prior claims return `unitags-4`
 * on re-runs / second specs in one suite — production parity (one unitag per address).
 */
export async function clearLocalStubUnitagForEmbeddedWallet(
  request: APIRequestContext,
): Promise<void> {
  const account = privateKeyToAccount(ANVIL_DEFAULT_ACCOUNT_0_PRIVATE_KEY)
  const requestBody = {
    'x-uni-address': account.address,
    'x-uni-timestamp': Date.now(),
  }
  const signature = await account.signMessage({ message: JSON.stringify(requestBody) })
  const res = await request.delete(LOCAL_UNITAGS_USERNAME_PATH, {
    data: requestBody,
    headers: {
      'Content-Type': 'application/json',
      'x-uni-sig': signature,
    },
  })
  if (!res.ok()) {
    throw new Error(`clearLocalStubUnitagForEmbeddedWallet HTTP ${res.status()}: ${await res.text()}`)
  }
  const body = (await res.json()) as { success?: boolean; errorCode?: string }
  if (body.success !== true) {
    throw new Error(`clearLocalStubUnitagForEmbeddedWallet failed: ${JSON.stringify(body)}`)
  }
}
