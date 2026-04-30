/**
 * 本地 Embedded Wallet ConnectRPC 桩（不转发 interface.gateway / Evervault）。
 * 使用 @simplewebauthn/server 生成/校验 Passkey；凭据与计数器仅存进程内存（重启丢失）。
 *
 * 开启：`EMBEDDED_WALLET_LOCAL_STUB=true`（见根 `.env.defaults`）。
 * `packages/wallet` / `uniswap` 等为客户端 SDK，不提供可替代的 HTTP 网关；本模块在后端补齐同路径 Unary。
 * 链上签名：`EMBEDDED_WALLET_LOCAL_ANVIL_PRIVATE_KEY`（默认 Anvil 账户 #0）+ viem；Sign* 前校验 Passkey 断言。
 */
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { Request } from 'express'
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server'
import type { AuthenticationResponseJSON, RegistrationResponseJSON, WebAuthnCredential } from '@simplewebauthn/types'
import { getAddress } from 'viem'
import { loadRepoEnvDefaultsOnce } from '../config/loadRepoEnvDefaults.js'
import { getLogger } from '../utils/logger.js'
import {
  getEmbeddedWalletStubAccount,
  normalizeTransactionJsonForStub,
  parseSignableMessageForStub,
  parseTypedDataJsonForStub,
  resolveEmbeddedWalletStubWalletAddress,
} from './embeddedWalletLocalStubSigning.js'

export function isEmbeddedWalletLocalStubEnabled(): boolean {
  loadRepoEnvDefaultsOnce()
  const v = (process.env['EMBEDDED_WALLET_LOCAL_STUB'] ?? '').trim().toLowerCase()
  return v === 'true' || v === '1' || v === 'yes'
}

type PendingReg = {
  rpID: string
  origin: string
  action?: string
  expiresAtMs: number
}

type StoredCredential = {
  credential: WebAuthnCredential
  walletAddress: string
  authenticator: {
    id: string
    type: string
    providerName: string
    creationTimeIso: string
  }
}

const pendingRegistrationByChallenge = new Map<string, PendingReg>()
const pendingAuthByChallenge = new Map<string, PendingReg>()
const credentialByCredentialId = new Map<string, StoredCredential>()
const CHALLENGE_TTL_MS = 5 * 60 * 1000

type PersistedLocalStubState = {
  pendingRegistrationByChallenge: Array<[string, PendingReg]>
  pendingAuthByChallenge: Array<[string, PendingReg]>
  credentialByCredentialId: Array<[string, StoredCredential]>
}

function getLocalStubStorePath(): string {
  const fromEnv = trimEnv('EMBEDDED_WALLET_LOCAL_STUB_STORE_PATH')
  if (fromEnv) {
    return fromEnv
  }
  return path.resolve(process.cwd(), '.local', 'embedded-wallet-local-stub.json')
}

let hasLoadedPersistedState = false

function loadPersistedStateOnce(): void {
  if (hasLoadedPersistedState) {
    return
  }
  hasLoadedPersistedState = true
  const storePath = getLocalStubStorePath()
  try {
    if (!existsSync(storePath)) {
      return
    }
    const raw = readFileSync(storePath, 'utf8')
    const parsed = JSON.parse(raw) as PersistedLocalStubState
    for (const [k, v] of parsed.pendingRegistrationByChallenge ?? []) {
      pendingRegistrationByChallenge.set(k, v)
    }
    for (const [k, v] of parsed.pendingAuthByChallenge ?? []) {
      pendingAuthByChallenge.set(k, v)
    }
    for (const [k, v] of parsed.credentialByCredentialId ?? []) {
      credentialByCredentialId.set(k, v)
    }
  } catch (e) {
    getLogger().warn('embeddedWalletLocalStub: failed to load persisted store', {
      error: e instanceof Error ? e.message : String(e),
      storePath,
    })
  }
}

function persistState(): void {
  const storePath = getLocalStubStorePath()
  const parent = path.dirname(storePath)
  mkdirSync(parent, { recursive: true })
  const data: PersistedLocalStubState = {
    pendingRegistrationByChallenge: [...pendingRegistrationByChallenge.entries()],
    pendingAuthByChallenge: [...pendingAuthByChallenge.entries()],
    credentialByCredentialId: [...credentialByCredentialId.entries()],
  }
  try {
    writeFileSync(storePath, JSON.stringify(data), 'utf8')
  } catch (e) {
    getLogger().warn('embeddedWalletLocalStub: failed to persist store', {
      error: e instanceof Error ? e.message : String(e),
      storePath,
    })
  }
}

function pruneExpiredChallenges(nowMs: number): void {
  let changed = false
  for (const [challenge, pending] of pendingRegistrationByChallenge.entries()) {
    if (pending.expiresAtMs <= nowMs) {
      pendingRegistrationByChallenge.delete(challenge)
      changed = true
    }
  }
  for (const [challenge, pending] of pendingAuthByChallenge.entries()) {
    if (pending.expiresAtMs <= nowMs) {
      pendingAuthByChallenge.delete(challenge)
      changed = true
    }
  }
  if (changed) {
    persistState()
  }
}

function trimEnv(key: string): string {
  return (process.env[key] ?? '').trim()
}

function getRpIdFromResolvedOrigin(originStr: string): string {
  const override = trimEnv('EMBEDDED_WALLET_LOCAL_RP_ID')
  if (override) {
    return override
  }
  try {
    return new URL(originStr).hostname
  } catch {
    return 'localhost'
  }
}

function getExpectedOrigin(req: Request): string | null {
  const o = req.headers.origin
  if (typeof o === 'string' && o.length > 0) {
    return o
  }
  return null
}

/**
 * Connect/fetch 可能不带 `Origin`；从 Referer 或 credential 内 WebAuthn clientData 推断（与浏览器一致）。
 */
function resolveStubRequestOrigin(req: Request, body: Record<string, unknown>): string | null {
  const fromHeader = getExpectedOrigin(req)
  if (fromHeader) {
    return fromHeader
  }
  const ref = req.headers.referer
  if (typeof ref === 'string' && ref.length > 0) {
    try {
      return new URL(ref).origin
    } catch {
      /* fall through */
    }
  }
  const credRaw = body['credential']
  if (credRaw !== undefined && credRaw !== null && credRaw !== '') {
    try {
      const cred = JSON.parse(coerceCredentialString(credRaw)) as {
        response?: { clientDataJSON?: string }
      }
      const cdj = cred.response?.clientDataJSON
      if (typeof cdj === 'string' && cdj.length > 0) {
        return decodeClientDataJson(cdj).origin
      }
    } catch {
      /* fall through */
    }
  }
  return null
}

function parseJsonRecord(req: Request): Record<string, unknown> {
  const b = req.body
  if (b == null) {
    return {}
  }
  if (typeof b === 'string') {
    try {
      return JSON.parse(b) as Record<string, unknown>
    } catch {
      return {}
    }
  }
  if (Buffer.isBuffer(b)) {
    try {
      return JSON.parse(b.toString('utf8')) as Record<string, unknown>
    } catch {
      return {}
    }
  }
  if (typeof b === 'object') {
    return b as Record<string, unknown>
  }
  return {}
}

function isPasskeyRegistrationType(t: unknown): boolean {
  return t === 1 || t === '1' || t === 'PASSKEY_REGISTRATION'
}

function isPasskeyAuthenticationType(t: unknown): boolean {
  return t === 2 || t === '2' || t === 'PASSKEY_AUTHENTICATION'
}

/** Connect JSON（camelCase），与 `@uniswap/client-embeddedwallet` 的 `Message.toJson()` 对齐，避免 Jest/Node 直接加载其 ESM 产物。 */
function connectJsonBody(payload: Record<string, unknown>): string {
  return JSON.stringify(payload)
}

function stubHeaders(): Record<string, string> {
  return {
    'content-type': 'application/json',
    'access-control-allow-origin': '*',
  }
}

/**
 * 与 @simplewebauthn/server 的 `decodeClientDataJSON` 一致：校验时必须让 expectedOrigin / expectedChallenge / expectedRPID
 * 与 authenticator 写入 clientData 的值一致；仅用 `req.headers.origin` 易与 `localhost`/`127.0.0.1` 或代理丢头不一致。
 */
function decodeClientDataJson(clientDataJSON: string): { challenge: string; origin: string } {
  const parsed = JSON.parse(Buffer.from(clientDataJSON, 'base64url').toString('utf8')) as {
    challenge?: string
    origin?: string
  }
  if (!parsed.challenge || typeof parsed.challenge !== 'string') {
    throw new Error('missing challenge in clientDataJSON')
  }
  if (!parsed.origin || typeof parsed.origin !== 'string') {
    throw new Error('missing origin in clientDataJSON')
  }
  try {
    new URL(parsed.origin)
  } catch {
    throw new Error('invalid origin in clientDataJSON')
  }
  return { challenge: parsed.challenge, origin: parsed.origin }
}

async function verifyPasskeyAssertionForSignOps(credentialRaw: unknown): Promise<StoredCredential> {
  if (credentialRaw === undefined || credentialRaw === null || credentialRaw === '') {
    throw new Error('credential required for sign operations')
  }
  const response = parseAuthenticationCredential(credentialRaw)
  const decoded = decodeClientDataJson(response.response.clientDataJSON)
  const stored = credentialByCredentialId.get(response.id)
  if (!stored) {
    throw new Error('No registered passkey for this credential (CreateWallet in this session first)')
  }
  const verification = await verifyAuthenticationResponse({
    response,
    expectedChallenge: decoded.challenge,
    expectedOrigin: decoded.origin,
    /** 与 Challenge 一致：支持 `EMBEDDED_WALLET_LOCAL_RP_ID` 覆盖，不能仅用 hostname。 */
    expectedRPID: getRpIdFromResolvedOrigin(decoded.origin),
    credential: stored.credential,
  })
  if (!verification.verified) {
    throw new Error('Passkey assertion verification failed')
  }
  const credMut = stored.credential as WebAuthnCredential & { counter: number }
  credMut.counter = verification.authenticationInfo.newCounter
  persistState()

  const signerAddr = getEmbeddedWalletStubAccount().address
  if (getAddress(stored.walletAddress) !== signerAddr) {
    getLogger().warn('embeddedWalletLocalStub: stored wallet address differs from stub signer (unexpected)', {
      stored: stored.walletAddress,
      signer: signerAddr,
    })
  }
  return stored
}

/**
 * 若启用本地桩且可处理该 Unary，返回响应三元组；否则返回 null（走网关转发）。
 */
export async function tryEmbeddedWalletLocalStub(
  req: Request,
  methodName: string,
): Promise<{ status: number; headers: Record<string, string>; body: string } | null> {
  if (!isEmbeddedWalletLocalStubEnabled()) {
    return null
  }
  loadPersistedStateOnce()
  pruneExpiredChallenges(Date.now())

  const method = req.method.toUpperCase()
  if (method === 'OPTIONS') {
    return {
      status: 204,
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET, POST, OPTIONS',
        'access-control-allow-headers':
          'Content-Type, Authorization, X-API-Key, Connect-Protocol-Version, Connect-Timeout, Connect-Timeout-Ms, Connect-Content-Encoding, X-Reown-Client-Id',
        'access-control-allow-credentials': 'true',
      },
      body: '',
    }
  }

  if (method !== 'POST') {
    return null
  }

  const body = parseJsonRecord(req)
  const origin = resolveStubRequestOrigin(req, body)
  if (!origin) {
    return {
      status: 400,
      headers: stubHeaders(),
      body: JSON.stringify({
        code: 'INVALID_ARGUMENT',
        message:
          'Cannot resolve Origin for EmbeddedWallet stub (send Origin, Referer, or credential with WebAuthn clientDataJSON)',
      }),
    }
  }

  const rpID = getRpIdFromResolvedOrigin(origin)

  try {
    switch (methodName) {
      case 'Challenge':
      case 'SecuredChallenge': {
        if (methodName === 'SecuredChallenge') {
          getLogger().debug('embeddedWalletLocalStub: SecuredChallenge (b64_encryption_public_key ignored in stub)')
        }
        const authType = body['type']
        if (isPasskeyRegistrationType(authType)) {
          const optsReg = body['options'] as Record<string, unknown> | undefined
          const userName =
            typeof optsReg?.['username'] === 'string' && optsReg['username'].length > 0
              ? (optsReg['username'] as string)
              : 'local-dev'
          const options = await generateRegistrationOptions({
            rpName: 'Uniswap Local Stub',
            rpID,
            userName,
            userID: randomBytes(16),
            attestationType: 'none',
            authenticatorSelection: { residentKey: 'preferred', userVerification: 'preferred' },
          })
          const action = typeof body['action'] === 'string' ? body['action'] : undefined
          pendingRegistrationByChallenge.set(options.challenge, {
            rpID,
            origin,
            action,
            expiresAtMs: Date.now() + CHALLENGE_TTL_MS,
          })
          persistState()
          const challengeOptionsJson = JSON.stringify(options)
          return {
            status: 200,
            headers: stubHeaders(),
            body: connectJsonBody({ challengeOptions: challengeOptionsJson }),
          }
        }
        if (isPasskeyAuthenticationType(authType)) {
          const options = await generateAuthenticationOptions({
            rpID,
            userVerification: 'preferred',
          })
          const action = typeof body['action'] === 'string' ? body['action'] : undefined
          pendingAuthByChallenge.set(options.challenge, {
            rpID,
            origin,
            action,
            expiresAtMs: Date.now() + CHALLENGE_TTL_MS,
          })
          persistState()
          const challengeOptionsJson = JSON.stringify(options)
          return {
            status: 200,
            headers: stubHeaders(),
            body: connectJsonBody({ challengeOptions: challengeOptionsJson }),
          }
        }
        return {
          status: 400,
          headers: stubHeaders(),
          body: JSON.stringify({
            code: 'INVALID_ARGUMENT',
            message: `Local stub supports only PASSKEY_REGISTRATION / PASSKEY_AUTHENTICATION Challenge (got type=${String(authType)})`,
          }),
        }
      }

      case 'CreateWallet': {
        const credentialRaw = body['credential']
        const response = parseRegistrationCredential(credentialRaw)
        const decoded = decodeClientDataJson(response.response.clientDataJSON)
        const pending = pendingRegistrationByChallenge.get(decoded.challenge)
        pendingRegistrationByChallenge.delete(decoded.challenge)
        persistState()
        if (!pending) {
          return {
            status: 400,
            headers: stubHeaders(),
            body: JSON.stringify({
              code: 'FAILED_PRECONDITION',
              message: 'Unknown or expired registration challenge (restart dev server clears in-memory store)',
            }),
          }
        }
        const verification = await verifyRegistrationResponse({
          response,
          expectedChallenge: decoded.challenge,
          expectedOrigin: decoded.origin,
          expectedRPID: pending.rpID,
        })
        if (!verification.verified || !verification.registrationInfo) {
          return {
            status: 400,
            headers: stubHeaders(),
            body: JSON.stringify({ code: 'INVALID_ARGUMENT', message: 'Passkey registration verification failed' }),
          }
        }
        const cred = verification.registrationInfo.credential
        const idKey = cred.id
        const walletAddress = resolveEmbeddedWalletStubWalletAddress()
        credentialByCredentialId.set(idKey, {
          credential: cred,
          walletAddress,
          authenticator: {
            id: idKey,
            type: 'PASSKEY',
            providerName: 'AUTHENTICATOR_NAME_TYPE_UNSPECIFIED',
            creationTimeIso: new Date().toISOString(),
          },
        })
        persistState()
        getLogger().info('embeddedWalletLocalStub: CreateWallet verified', { walletAddress, credentialId: idKey })
        return { status: 200, headers: stubHeaders(), body: connectJsonBody({ walletAddress }) }
      }

      case 'WalletSignin': {
        const credentialRaw = body['credential']
        const response = parseAuthenticationCredential(credentialRaw)
        const decoded = decodeClientDataJson(response.response.clientDataJSON)
        const pending = pendingAuthByChallenge.get(decoded.challenge)
        pendingAuthByChallenge.delete(decoded.challenge)
        persistState()
        if (!pending) {
          return {
            status: 400,
            headers: stubHeaders(),
            body: JSON.stringify({
              code: 'FAILED_PRECONDITION',
              message: 'Unknown or expired authentication challenge',
            }),
          }
        }
        const stored = credentialByCredentialId.get(response.id)
        if (!stored) {
          return {
            status: 400,
            headers: stubHeaders(),
            body: JSON.stringify({
              code: 'NOT_FOUND',
              message: 'No locally registered credential for this passkey (CreateWallet in this dev session first)',
            }),
          }
        }
        const verification = await verifyAuthenticationResponse({
          response,
          expectedChallenge: decoded.challenge,
          expectedOrigin: decoded.origin,
          expectedRPID: pending.rpID,
          credential: stored.credential,
        })
        if (!verification.verified) {
          return {
            status: 400,
            headers: stubHeaders(),
            body: JSON.stringify({ code: 'INVALID_ARGUMENT', message: 'Passkey authentication verification failed' }),
          }
        }
        const credMut = stored.credential as WebAuthnCredential & { counter: number }
        credMut.counter = verification.authenticationInfo.newCounter
        persistState()
        return {
          status: 200,
          headers: stubHeaders(),
          body: connectJsonBody({ walletAddress: stored.walletAddress }),
        }
      }

      case 'SignMessages': {
        await verifyPasskeyAssertionForSignOps(body['credential'])
        const account = getEmbeddedWalletStubAccount()
        const messages = coerceStringArray(body['messages'])
        const signedMessages: string[] = []
        for (const m of messages) {
          const sig = await account.signMessage({ message: parseSignableMessageForStub(m) })
          signedMessages.push(sig)
        }
        return {
          status: 200,
          headers: stubHeaders(),
          body: connectJsonBody({ signedMessages }),
        }
      }

      case 'SignTransactions': {
        await verifyPasskeyAssertionForSignOps(body['credential'])
        const account = getEmbeddedWalletStubAccount()
        const txs = coerceStringArray(body['transactions'])
        const signedTransactions: string[] = []
        for (const t of txs) {
          const raw = JSON.parse(t) as Record<string, unknown>
          const txReq = normalizeTransactionJsonForStub(raw)
          const serialized = await account.signTransaction(txReq)
          signedTransactions.push(serialized)
        }
        return {
          status: 200,
          headers: stubHeaders(),
          body: connectJsonBody({ signedTransactions }),
        }
      }

      case 'SignTypedDataBatch': {
        await verifyPasskeyAssertionForSignOps(body['credential'])
        const account = getEmbeddedWalletStubAccount()
        const batch = coerceStringArray(body['typedDataBatch'] ?? body['typed_data_batch'])
        const signature: string[] = []
        for (const item of batch) {
          const td = parseTypedDataJsonForStub(item)
          const sig = await account.signTypedData(td as Parameters<typeof account.signTypedData>[0])
          signature.push(sig)
        }
        return { status: 200, headers: stubHeaders(), body: connectJsonBody({ signature }) }
      }

      case 'DisconnectWallet': {
        return { status: 200, headers: stubHeaders(), body: connectJsonBody({}) }
      }

      case 'ListAuthenticators': {
        const stored = await verifyPasskeyAssertionForSignOps(body['credential'])
        const authenticators = [...credentialByCredentialId.values()]
          .filter((entry) => entry.walletAddress === stored.walletAddress)
          .map((entry) => ({
            id: entry.authenticator.id,
            type: entry.authenticator.type,
            providerName: entry.authenticator.providerName,
            creationTime: entry.authenticator.creationTimeIso,
          }))
        return { status: 200, headers: stubHeaders(), body: connectJsonBody({ authenticators }) }
      }

      case 'RegisterNewAuthenticator': {
        const existingCredentialRaw = body['existingCredential']
        const existing = await verifyPasskeyAssertionForSignOps(existingCredentialRaw)
        const newCredentialRaw = body['newCredential']
        const response = parseRegistrationCredential(newCredentialRaw)
        const decoded = decodeClientDataJson(response.response.clientDataJSON)
        const pending = pendingRegistrationByChallenge.get(decoded.challenge)
        pendingRegistrationByChallenge.delete(decoded.challenge)
        persistState()
        if (!pending) {
          return {
            status: 400,
            headers: stubHeaders(),
            body: JSON.stringify({
              code: 'FAILED_PRECONDITION',
              message: 'Unknown or expired registration challenge for register authenticator',
            }),
          }
        }
        const verification = await verifyRegistrationResponse({
          response,
          expectedChallenge: decoded.challenge,
          expectedOrigin: decoded.origin,
          expectedRPID: pending.rpID,
        })
        if (!verification.verified || !verification.registrationInfo) {
          return {
            status: 400,
            headers: stubHeaders(),
            body: JSON.stringify({ code: 'INVALID_ARGUMENT', message: 'Passkey registration verification failed' }),
          }
        }
        const cred = verification.registrationInfo.credential
        const idKey = cred.id
        credentialByCredentialId.set(idKey, {
          credential: cred,
          walletAddress: existing.walletAddress,
          authenticator: {
            id: idKey,
            type: 'PASSKEY',
            providerName: 'AUTHENTICATOR_NAME_TYPE_UNSPECIFIED',
            creationTimeIso: new Date().toISOString(),
          },
        })
        persistState()
        return { status: 200, headers: stubHeaders(), body: connectJsonBody({}) }
      }

      case 'DeleteAuthenticator': {
        await verifyPasskeyAssertionForSignOps(body['credential'])
        const authenticatorId = body['authenticatorId']
        if (typeof authenticatorId !== 'string' || authenticatorId.length === 0) {
          return {
            status: 400,
            headers: stubHeaders(),
            body: JSON.stringify({ code: 'INVALID_ARGUMENT', message: 'authenticatorId is required' }),
          }
        }
        credentialByCredentialId.delete(authenticatorId)
        persistState()
        return { status: 200, headers: stubHeaders(), body: connectJsonBody({}) }
      }

      case 'ExportSeedPhrase': {
        return {
          status: 200,
          headers: stubHeaders(),
          body: connectJsonBody({ encryptedSeedPhrase: 'local-stub-no-seed' }),
        }
      }

      default:
        return null
    }
  } catch (e) {
    getLogger().error('embeddedWalletLocalStub: handler error', {
      methodName,
      error: e instanceof Error ? e.message : String(e),
    })
    return {
      status: 400,
      headers: stubHeaders(),
      body: JSON.stringify({
        code: 'INVALID_ARGUMENT',
        message: e instanceof Error ? e.message : 'Local EmbeddedWallet stub error',
      }),
    }
  }
}

function coerceCredentialString(raw: unknown): string {
  if (typeof raw === 'string') {
    return raw
  }
  return JSON.stringify(raw)
}

function parseCredentialUnknown(raw: unknown): Record<string, unknown> {
  const first = JSON.parse(coerceCredentialString(raw)) as unknown
  if (typeof first === 'string') {
    const second = JSON.parse(first) as unknown
    if (second && typeof second === 'object') {
      return second as Record<string, unknown>
    }
  }
  if (first && typeof first === 'object') {
    return first as Record<string, unknown>
  }
  throw new Error('invalid credential payload')
}

function parseAuthenticationCredential(raw: unknown): AuthenticationResponseJSON {
  return parseCredentialUnknown(raw) as unknown as AuthenticationResponseJSON
}

function parseRegistrationCredential(raw: unknown): RegistrationResponseJSON {
  return parseCredentialUnknown(raw) as unknown as RegistrationResponseJSON
}

function coerceStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return []
  }
  return raw.map((x) => (typeof x === 'string' ? x : JSON.stringify(x)))
}
