/**
 * 本地 Embedded Wallet ConnectRPC 桩（不转发 interface.gateway / Evervault）。
 * 使用 @simplewebauthn/server 生成/校验 Passkey；凭据持久化至 `backend/.local/embedded-wallet-local-stub.json`（可用 `EMBEDDED_WALLET_LOCAL_STUB_STORE_PATH` 覆盖）。
 *
 * 开启：`EMBEDDED_WALLET_LOCAL_STUB=true`（见根 `.env.defaults`，本地开发保持 true，勿改 false）。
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
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
  type WebAuthnCredential,
} from '@simplewebauthn/server'
import { getAddress } from 'viem'
import { loadRepoEnvDefaultsOnce } from '../config/loadRepoEnvDefaults.js'
import { getLogger } from '../utils/logger.js'
import {
  buildCreateWalletConnectBody,
  buildExportSeedPhraseConnectBody,
  buildListAuthenticatorsConnectBody,
} from './embeddedWalletConnectJson.js'
import {
  encryptSeedPhraseForStubExport,
  getEmbeddedWalletStubAccount,
  getEmbeddedWalletStubMnemonic,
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
  /** WebAuthn RP the passkey is scoped to; records persisted before this field default to the local loopback RP. */
  rpID?: string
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

/** JSON.stringify turns Uint8Array into a plain object; revive before verifyAuthenticationResponse. */
function reviveWebAuthnCredentialPublicKey(credential: WebAuthnCredential): WebAuthnCredential {
  const pk = credential.publicKey as unknown
  if (pk instanceof Uint8Array) {
    return credential
  }
  if (Array.isArray(pk) && pk.every((b) => typeof b === 'number')) {
    return { ...credential, publicKey: Uint8Array.from(pk) }
  }
  if (pk && typeof pk === 'object') {
    const values = Object.keys(pk as Record<string, unknown>)
      .filter((k) => /^\d+$/.test(k))
      .sort((a, b) => Number(a) - Number(b))
      .map((k) => (pk as Record<string, number>)[k])
    if (values.length > 0 && values.every((b) => typeof b === 'number')) {
      return { ...credential, publicKey: Uint8Array.from(values) }
    }
  }
  return credential
}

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
      credentialByCredentialId.set(k, {
        ...v,
        credential: reviveWebAuthnCredentialPublicKey(v.credential),
      })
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

/**
 * WebAuthn rpID for local-stub Challenges / verifications.
 *
 * Production Embedded Wallet: Challenge always uses the **web** relying-party id (where
 * `navigator.credentials.create` / `get` runs on app.uniswap.org), not the HTTP `Origin` of
 * whoever called Challenge. Extension Passkey import fetches Challenge from
 * `chrome-extension://…` but the ceremony runs in the web popup (`/auth/passkey/extension`).
 *
 * Public HTTPS origins (e.g. a Tailscale Funnel host) use their own hostname, exactly like production
 * uses app.uniswap.org — browsers only accept an rpId that is a registrable suffix of the page host.
 *
 * Loopback / chrome-extension origins use `EMBEDDED_WALLET_LOCAL_RP_ID` (`.env.defaults` → `localhost`).
 * Never use a chrome-extension hostname as rpID — Chromium will reject / hang the popup ceremony, and
 * Chromium rejects IP-literal rpIds, so 127.0.0.1 / ::1 map to the loopback RP as well.
 */
function getLocalLoopbackRpId(): string {
  return trimEnv('EMBEDDED_WALLET_LOCAL_RP_ID') || 'localhost'
}

function isLoopbackHostname(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname === '::1'
}

function getChallengeRpId(originStr: string): string {
  try {
    const url = new URL(originStr)
    if (url.protocol === 'chrome-extension:' || isLoopbackHostname(url.hostname)) {
      return getLocalLoopbackRpId()
    }
    return url.hostname
  } catch {
    return getLocalLoopbackRpId()
  }
}

function getStoredCredentialRpId(stored: StoredCredential): string {
  return stored.rpID ?? getLocalLoopbackRpId()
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

/**
 * Proto `uniswap.embeddedwallet.v1.Action` — Connect JSON may send name or number.
 * @see @uniswap/client-embeddedwallet service_pb Action
 */
const STUB_ACTION = {
  CREATE_WALLET: 'CREATE_WALLET',
  SIGN_MESSAGES: 'SIGN_MESSAGES',
  SIGN_TRANSACTIONS: 'SIGN_TRANSACTIONS',
  SIGN_TYPED_DATA_BATCH: 'SIGN_TYPED_DATA_BATCH',
  WALLET_SIGNIN: 'WALLET_SIGNIN',
  EXPORT_SEED_PHRASE: 'EXPORT_SEED_PHRASE',
  DELETE_RECORD: 'DELETE_RECORD',
  REGISTER_NEW_AUTHENTICATION_TYPES: 'REGISTER_NEW_AUTHENTICATION_TYPES',
  LIST_AUTHENTICATORS: 'LIST_AUTHENTICATORS',
} as const

const STUB_ACTION_BY_NUMBER: Record<number, string> = {
  1: STUB_ACTION.CREATE_WALLET,
  2: STUB_ACTION.SIGN_MESSAGES,
  3: STUB_ACTION.SIGN_TRANSACTIONS,
  4: STUB_ACTION.SIGN_TYPED_DATA_BATCH,
  5: STUB_ACTION.WALLET_SIGNIN,
  6: STUB_ACTION.EXPORT_SEED_PHRASE,
  7: STUB_ACTION.DELETE_RECORD,
  8: STUB_ACTION.REGISTER_NEW_AUTHENTICATION_TYPES,
  9: STUB_ACTION.LIST_AUTHENTICATORS,
}

function normalizeChallengeAction(raw: unknown): string | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return STUB_ACTION_BY_NUMBER[raw] ?? String(raw)
  }
  if (typeof raw === 'string' && raw.trim().length > 0) {
    const trimmed = raw.trim()
    if (/^\d+$/.test(trimmed)) {
      return STUB_ACTION_BY_NUMBER[Number(trimmed)] ?? trimmed
    }
    return trimmed.toUpperCase()
  }
  return undefined
}

const METHOD_ALLOWED_ACTIONS: Record<string, readonly string[]> = {
  CreateWallet: [STUB_ACTION.CREATE_WALLET],
  WalletSignin: [STUB_ACTION.WALLET_SIGNIN],
  SignMessages: [STUB_ACTION.SIGN_MESSAGES],
  SignTransactions: [STUB_ACTION.SIGN_TRANSACTIONS],
  SignTypedDataBatch: [STUB_ACTION.SIGN_TYPED_DATA_BATCH],
  ExportSeedPhrase: [STUB_ACTION.EXPORT_SEED_PHRASE],
  ListAuthenticators: [STUB_ACTION.LIST_AUTHENTICATORS],
  // Verify-before-add uses REGISTER_NEW… for the assertion; delete verify uses DELETE_RECORD.
  RegisterNewAuthenticator: [STUB_ACTION.REGISTER_NEW_AUTHENTICATION_TYPES],
  DeleteAuthenticator: [STUB_ACTION.DELETE_RECORD],
}

function assertPendingActionForMethod(pending: PendingReg, methodName: string): void {
  const allowed = METHOD_ALLOWED_ACTIONS[methodName]
  if (!allowed) {
    return
  }
  const action = pending.action ? normalizeChallengeAction(pending.action) : undefined
  if (!action) {
    throw new Error(`Missing challenge action for ${methodName}`)
  }
  if (!allowed.includes(action)) {
    throw new Error(`Challenge action ${action} is not valid for ${methodName}`)
  }
}

function requireNonEmptyStringArray(raw: unknown, fieldName: string): string[] {
  if (!Array.isArray(raw)) {
    throw new Error(`${fieldName} must be a non-empty string array`)
  }
  const out = raw.map((x) => (typeof x === 'string' ? x : JSON.stringify(x)))
  if (out.length === 0) {
    throw new Error(`${fieldName} must be a non-empty string array`)
  }
  return out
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
type ClientDataSummary = {
  type?: string
  challengePrefix?: string
  origin?: string
}

type CredentialLogSummary = {
  credentialIdPrefix?: string
  clientData?: ClientDataSummary
  hasAttestationObject: boolean
  hasAuthenticatorData: boolean
  parseError?: string
}

type StubStoreSnapshot = {
  pendingRegistrationCount: number
  pendingAuthenticationCount: number
  storedCredentialCount: number
  storePath: string
}

type StubRequestLogContext = {
  methodName: string
  resolvedOrigin: string
  rpID: string
  requestOriginHeader: string | null
  referer: string | null
  store: StubStoreSnapshot
}

function prefixForLog(value: string, maxLen = 12): string {
  if (value.length <= maxLen) {
    return value
  }
  return `${value.slice(0, maxLen)}…`
}

function summarizeClientDataJson(clientDataJSON: string | undefined): ClientDataSummary | undefined {
  if (typeof clientDataJSON !== 'string' || clientDataJSON.length === 0) {
    return undefined
  }
  try {
    const parsed = JSON.parse(Buffer.from(clientDataJSON, 'base64url').toString('utf8')) as {
      type?: string
      challenge?: string
      origin?: string
    }
    return {
      type: typeof parsed.type === 'string' ? parsed.type : undefined,
      challengePrefix:
        typeof parsed.challenge === 'string' ? prefixForLog(parsed.challenge, 16) : undefined,
      origin: typeof parsed.origin === 'string' ? parsed.origin : undefined,
    }
  } catch {
    return undefined
  }
}

function summarizeCredentialForLog(raw: unknown): CredentialLogSummary {
  try {
    const cred = parseCredentialUnknown(raw)
    const response = cred['response']
    const responseObj =
      response && typeof response === 'object' ? (response as Record<string, unknown>) : undefined
    const clientDataJSON =
      typeof responseObj?.['clientDataJSON'] === 'string' ? responseObj['clientDataJSON'] : undefined
    const id = typeof cred['id'] === 'string' ? cred['id'] : undefined
    return {
      credentialIdPrefix: id ? prefixForLog(id, 16) : undefined,
      clientData: summarizeClientDataJson(clientDataJSON),
      hasAttestationObject: typeof responseObj?.['attestationObject'] === 'string',
      hasAuthenticatorData: typeof responseObj?.['authenticatorData'] === 'string',
    }
  } catch (e) {
    return {
      hasAttestationObject: false,
      hasAuthenticatorData: false,
      parseError: e instanceof Error ? e.message : String(e),
    }
  }
}

function getStubStoreSnapshot(): StubStoreSnapshot {
  return {
    pendingRegistrationCount: pendingRegistrationByChallenge.size,
    pendingAuthenticationCount: pendingAuthByChallenge.size,
    storedCredentialCount: credentialByCredentialId.size,
    storePath: getLocalStubStorePath(),
  }
}

function buildStubRequestLogContext(
  req: Request,
  methodName: string,
  origin: string,
  rpID: string,
): StubRequestLogContext {
  const requestOriginHeader = getExpectedOrigin(req)
  const referer = req.headers.referer
  return {
    methodName,
    resolvedOrigin: origin,
    rpID,
    requestOriginHeader,
    referer: typeof referer === 'string' ? referer : null,
    store: getStubStoreSnapshot(),
  }
}

function loopbackOriginAliases(origin: string): string[] {
  try {
    const url = new URL(origin)
    const portSuffix = url.port ? `:${url.port}` : ''
    const aliases = new Set<string>([origin])
    if (url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]') {
      aliases.add(`${url.protocol}//localhost${portSuffix}`)
      aliases.add(`${url.protocol}//127.0.0.1${portSuffix}`)
    }
    return [...aliases]
  } catch {
    return [origin]
  }
}

function buildExpectedOriginsForStubVerify(pendingOrigin: string, decodedOrigin: string): string[] {
  return [...new Set([...loopbackOriginAliases(pendingOrigin), ...loopbackOriginAliases(decodedOrigin)])]
}

function isAuthCredentialOnRegistration(credentialSummary: CredentialLogSummary): boolean {
  return (
    credentialSummary.clientData?.type === 'webauthn.get' ||
    (!credentialSummary.hasAttestationObject && credentialSummary.hasAuthenticatorData)
  )
}

const CREATE_WALLET_EXISTING_PASSKEY_HINT =
  'CreateWallet expects a new passkey (webauthn.create). You selected an existing passkey (webauthn.get). Clear localhost passkeys in Chrome (chrome://settings/passkeys), then choose "Create a new passkey" in the Get-the-app signup flow.'

function createWalletExistingPasskeyResponse(): {
  status: number
  headers: Record<string, string>
  body: string
} {
  return {
    status: 400,
    headers: stubHeaders(),
    body: JSON.stringify({
      code: 'INVALID_ARGUMENT',
      message: 'Passkey registration verification failed: existing passkey used instead of creating a new one',
      stubErrorCode: 'AUTH_CREDENTIAL_ON_CREATE_WALLET',
      hint: CREATE_WALLET_EXISTING_PASSKEY_HINT,
    }),
  }
}

function classifyStubHandlerError(
  methodName: string,
  error: unknown,
  credentialSummary?: CredentialLogSummary,
): { code: string; hint: string } {
  const message = error instanceof Error ? error.message : String(error)
  const clientDataType = credentialSummary?.clientData?.type

  if (message === 'invalid credential payload') {
    return {
      code: 'INVALID_CREDENTIAL_PAYLOAD',
      hint: 'Request body credential is missing or not valid JSON. Ensure ConnectRPC sends the WebAuthn ceremony result.',
    }
  }
  if (message.includes('clientDataJSON')) {
    return {
      code: 'INVALID_CLIENT_DATA',
      hint: 'WebAuthn clientDataJSON is missing or malformed. Retry Challenge and complete the browser ceremony.',
    }
  }
  if (
    methodName === 'CreateWallet' &&
    (clientDataType === 'webauthn.get' ||
      message.includes('Unexpected registration response type') ||
      (credentialSummary && isAuthCredentialOnRegistration(credentialSummary)))
  ) {
    return {
      code: 'AUTH_CREDENTIAL_ON_CREATE_WALLET',
      hint: CREATE_WALLET_EXISTING_PASSKEY_HINT,
    }
  }
  if (methodName === 'WalletSignin' && clientDataType === 'webauthn.create') {
    return {
      code: 'REG_CREDENTIAL_ON_WALLET_SIGNIN',
      hint: 'WalletSignin expects login (webauthn.get). Complete CreateWallet first, then use Log in with passkey.',
    }
  }
  if (message.includes('CreateWallet in this session first') || message.includes('No registered passkey')) {
    return {
      code: 'CREDENTIAL_NOT_IN_LOCAL_STUB',
      hint:
        'This passkey exists in the browser but not in the local stub store. Complete CreateWallet successfully first (terminal should log CreateWallet verified).',
    }
  }
  if (message.includes('Cannot get schema for') && message.includes('ECDSASigValue')) {
    return {
      code: 'WEBAUTHN_ASN1_SCHEMA_MISMATCH',
      hint:
        'Duplicate @peculiar/asn1-schema copies break SimpleWebAuthn assertion verify. Ensure root yarn resolutions pin @peculiar/asn1-schema to a single version, then reinstall and restart the e2e backend.',
    }
  }
  return {
    code: 'STUB_HANDLER_EXCEPTION',
    hint: 'Unexpected stub handler failure. See errorMessage/stack in this log entry and retry after clearing stale localhost passkeys.',
  }
}

function serializeUnknownError(error: unknown): {
  errorMessage: string
  errorName: string
  stack?: string
} {
  if (error instanceof Error) {
    return {
      errorMessage: error.message,
      errorName: error.name,
      stack: error.stack,
    }
  }
  return {
    errorMessage: String(error),
    errorName: 'NonErrorThrown',
  }
}

function logStubClientError(
  message: string,
  context: StubRequestLogContext,
  details: Record<string, unknown>,
): void {
  getLogger().warn(`embeddedWalletLocalStub: ${message}`, {
    ...context,
    ...details,
  })
}

function logStubHandlerError(
  context: StubRequestLogContext,
  error: unknown,
  body: Record<string, unknown>,
): { code: string; message: string; hint: string } {
  const credentialSummary = summarizeCredentialForLog(body['credential'])
  const serialized = serializeUnknownError(error)
  const classification = classifyStubHandlerError(context.methodName, error, credentialSummary)

  getLogger().error('embeddedWalletLocalStub: handler error', {
    ...context,
    ...serialized,
    errorCode: classification.code,
    devHint: classification.hint,
    credential: credentialSummary,
    bodyKeys: Object.keys(body),
  })

  return {
    code: classification.code,
    message: serialized.errorMessage,
    hint: classification.hint,
  }
}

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

async function verifyPasskeyAssertionForSignOps(
  credentialRaw: unknown,
  methodName: string,
): Promise<StoredCredential> {
  if (credentialRaw === undefined || credentialRaw === null || credentialRaw === '') {
    throw new Error('credential required for sign operations')
  }
  const response = parseAuthenticationCredential(credentialRaw)
  const decoded = decodeClientDataJson(response.response.clientDataJSON)
  const pending = pendingAuthByChallenge.get(decoded.challenge)
  pendingAuthByChallenge.delete(decoded.challenge)
  persistState()
  if (!pending) {
    throw new Error('Unknown or expired authentication challenge')
  }
  assertPendingActionForMethod(pending, methodName)
  const stored = credentialByCredentialId.get(response.id)
  if (!stored) {
    throw new Error('No registered passkey for this credential (CreateWallet in this session first)')
  }
  // Match WalletSignin / CreateWallet: allow pending Origin + clientDataJSON origin (127.0.0.1 vs localhost).
  const verification = await verifyAuthenticationResponse({
    response,
    expectedChallenge: decoded.challenge,
    expectedOrigin: buildExpectedOriginsForStubVerify(pending.origin, decoded.origin),
    expectedRPID: pending.rpID,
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

  const rpID = getChallengeRpId(origin)
  const requestContext = buildStubRequestLogContext(req, methodName, origin, rpID)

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
          // Do not set excludeCredentials: "Add passkey → This device" registers another
          // credential on the same platform authenticator. Excluding the existing id makes
          // Chromium's virtual authenticator return InvalidStateError and never reach
          // RegisterNewAuthenticator (each Challenge still uses a fresh userID).
          //
          // Algorithms: SimpleWebAuthn defaults put Ed25519 (-8) first. Windows Hello /
          // Chrome platform authenticators only support ES256 (-7) and RS256 (-257); leading
          // -8 commonly surfaces as Windows “problem saving your passkey” + NotAllowedError.
          // Match Chromium’s recommended pair (and Playwright E2E challenge fixtures).
          const options = await generateRegistrationOptions({
            rpName: 'Uniswap Local Stub',
            rpID,
            userName,
            userDisplayName: userName,
            userID: randomBytes(16),
            attestationType: 'none',
            supportedAlgorithmIDs: [-7, -257],
            authenticatorSelection: { residentKey: 'preferred', userVerification: 'preferred' },
          })
          const action = normalizeChallengeAction(body['action'])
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
          // Prefer allowCredentials so ListAuthenticators / verify pick a known stub credential
          // when multiple resident keys exist after RegisterNewAuthenticator.
          // Passkeys are RP-scoped: only offer credentials registered for this RP (localhost vs public host).
          const allowCredentials = [...credentialByCredentialId.values()]
            .filter((stored) => getStoredCredentialRpId(stored) === rpID)
            .map((stored) => ({
            id: stored.credential.id,
            type: 'public-key' as const,
            transports: stored.credential.transports,
          }))
          const options = await generateAuthenticationOptions({
            rpID,
            userVerification: 'preferred',
            allowCredentials: allowCredentials.length > 0 ? allowCredentials : undefined,
          })
          const action = normalizeChallengeAction(body['action'])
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
        const credentialSummary = summarizeCredentialForLog(credentialRaw)
        if (isAuthCredentialOnRegistration(credentialSummary)) {
          logStubClientError(
            'CreateWallet rejected: existing passkey used instead of new registration',
            requestContext,
            {
              responseCode: 'INVALID_ARGUMENT',
              stubErrorCode: 'AUTH_CREDENTIAL_ON_CREATE_WALLET',
              credential: credentialSummary,
              devHint: CREATE_WALLET_EXISTING_PASSKEY_HINT,
            },
          )
          return createWalletExistingPasskeyResponse()
        }
        const response = parseRegistrationCredential(credentialRaw)
        const clientDataJSON = response.response?.clientDataJSON
        if (typeof clientDataJSON !== 'string' || clientDataJSON.length === 0) {
          logStubClientError('CreateWallet rejected: missing clientDataJSON', requestContext, {
            responseCode: 'INVALID_ARGUMENT',
            credential: credentialSummary,
            devHint: 'WebAuthn ceremony did not return clientDataJSON. Retry Challenge and complete passkey creation.',
          })
          return {
            status: 400,
            headers: stubHeaders(),
            body: JSON.stringify({
              code: 'INVALID_ARGUMENT',
              message: 'missing clientDataJSON in registration credential',
              stubErrorCode: 'INVALID_CLIENT_DATA',
              hint: 'WebAuthn ceremony did not return clientDataJSON. Retry Challenge and complete passkey creation.',
            }),
          }
        }
        const decoded = decodeClientDataJson(clientDataJSON)
        const pending = pendingRegistrationByChallenge.get(decoded.challenge)
        if (!pending) {
          logStubClientError('CreateWallet rejected: unknown or expired registration challenge', requestContext, {
            responseCode: 'FAILED_PRECONDITION',
            challengePrefix: prefixForLog(decoded.challenge, 16),
            clientDataOrigin: decoded.origin,
            devHint:
              'Challenge expired (5 min TTL), was already consumed, or dev server restarted before CreateWallet. Re-run Get-the-app signup from Challenge.',
          })
          return {
            status: 400,
            headers: stubHeaders(),
            body: JSON.stringify({
              code: 'FAILED_PRECONDITION',
              message:
                'Unknown or expired registration challenge (local stub persists pending challenges; ensure CreateWallet follows Challenge within 5 minutes)',
            }),
          }
        }
        try {
          assertPendingActionForMethod(pending, 'CreateWallet')
        } catch (actionError) {
          const msg = actionError instanceof Error ? actionError.message : String(actionError)
          return {
            status: 400,
            headers: stubHeaders(),
            body: JSON.stringify({ code: 'FAILED_PRECONDITION', message: msg }),
          }
        }
        let verification: Awaited<ReturnType<typeof verifyRegistrationResponse>>
        try {
          verification = await verifyRegistrationResponse({
            response,
            expectedChallenge: decoded.challenge,
            expectedOrigin: buildExpectedOriginsForStubVerify(pending.origin, decoded.origin),
            expectedRPID: pending.rpID,
          })
        } catch (verifyError) {
          const verifyMessage = verifyError instanceof Error ? verifyError.message : String(verifyError)
          if (
            verifyMessage.includes('Unexpected registration response type') ||
            verifyMessage.includes('webauthn.get')
          ) {
            logStubClientError(
              'CreateWallet rejected: existing passkey used instead of new registration',
              requestContext,
              {
                responseCode: 'INVALID_ARGUMENT',
                stubErrorCode: 'AUTH_CREDENTIAL_ON_CREATE_WALLET',
                credential: credentialSummary,
                devHint: CREATE_WALLET_EXISTING_PASSKEY_HINT,
              },
            )
            return createWalletExistingPasskeyResponse()
          }
          throw verifyError
        }
        if (!verification.verified || !verification.registrationInfo) {
          logStubClientError('CreateWallet rejected: passkey registration verification failed', requestContext, {
            responseCode: 'INVALID_ARGUMENT',
            credential: credentialSummary,
            devHint:
              credentialSummary.clientData?.type === 'webauthn.get'
                ? 'Browser returned login (webauthn.get) instead of create (webauthn.create). Clear localhost passkeys and choose "Create a new passkey".'
                : 'Registration attestation did not verify. Retry signup; do not pick an existing saved passkey.',
          })
          return {
            status: 400,
            headers: stubHeaders(),
            body: JSON.stringify({ code: 'INVALID_ARGUMENT', message: 'Passkey registration verification failed' }),
          }
        }
        pendingRegistrationByChallenge.delete(decoded.challenge)
        persistState()
        const cred = verification.registrationInfo.credential
        const idKey = cred.id
        const walletAddress = resolveEmbeddedWalletStubWalletAddress()
        credentialByCredentialId.set(idKey, {
          credential: cred,
          rpID: pending.rpID,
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
        return { status: 200, headers: stubHeaders(), body: buildCreateWalletConnectBody(walletAddress) }
      }

      case 'WalletSignin': {
        const credentialRaw = body['credential']
        const response = parseAuthenticationCredential(credentialRaw)
        const decoded = decodeClientDataJson(response.response.clientDataJSON)
        const pending = pendingAuthByChallenge.get(decoded.challenge)
        pendingAuthByChallenge.delete(decoded.challenge)
        persistState()
        if (!pending) {
          logStubClientError('WalletSignin rejected: unknown or expired authentication challenge', requestContext, {
            responseCode: 'FAILED_PRECONDITION',
            challengePrefix: prefixForLog(decoded.challenge, 16),
            clientDataOrigin: decoded.origin,
            devHint: 'Authentication challenge expired or already consumed. Click Log in with passkey again.',
          })
          return {
            status: 400,
            headers: stubHeaders(),
            body: JSON.stringify({
              code: 'FAILED_PRECONDITION',
              message: 'Unknown or expired authentication challenge',
            }),
          }
        }
        try {
          assertPendingActionForMethod(pending, 'WalletSignin')
        } catch (actionError) {
          const msg = actionError instanceof Error ? actionError.message : String(actionError)
          return {
            status: 400,
            headers: stubHeaders(),
            body: JSON.stringify({ code: 'FAILED_PRECONDITION', message: msg }),
          }
        }
        const stored = credentialByCredentialId.get(response.id)
        if (!stored) {
          logStubClientError('WalletSignin rejected: passkey not in local stub store', requestContext, {
            responseCode: 'NOT_FOUND',
            credentialIdPrefix: prefixForLog(response.id, 16),
            credential: summarizeCredentialForLog(credentialRaw),
            devHint:
              'Browser has a localhost passkey but stub credentialByCredentialId is empty. Complete Get-the-app → CreateWallet first (look for CreateWallet verified in logs), then log in.',
          })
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
          expectedOrigin: buildExpectedOriginsForStubVerify(pending.origin, decoded.origin),
          expectedRPID: pending.rpID,
          credential: stored.credential,
        })
        if (!verification.verified) {
          logStubClientError('WalletSignin rejected: passkey authentication verification failed', requestContext, {
            responseCode: 'INVALID_ARGUMENT',
            credentialIdPrefix: prefixForLog(response.id, 16),
            devHint: 'Assertion did not verify against stored credential. Re-register via CreateWallet if store was reset.',
          })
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
        await verifyPasskeyAssertionForSignOps(body['credential'], 'SignMessages')
        const account = getEmbeddedWalletStubAccount()
        const messages = requireNonEmptyStringArray(body['messages'], 'messages')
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
        await verifyPasskeyAssertionForSignOps(body['credential'], 'SignTransactions')
        const account = getEmbeddedWalletStubAccount()
        const txs = requireNonEmptyStringArray(body['transactions'], 'transactions')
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
        await verifyPasskeyAssertionForSignOps(body['credential'], 'SignTypedDataBatch')
        const account = getEmbeddedWalletStubAccount()
        const batch = requireNonEmptyStringArray(
          body['typedDataBatch'] ?? body['typed_data_batch'],
          'typedDataBatch',
        )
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
        const stored = await verifyPasskeyAssertionForSignOps(body['credential'], 'ListAuthenticators')
        const authenticators = [...credentialByCredentialId.values()]
          .filter((entry) => entry.walletAddress === stored.walletAddress)
          .map((entry) => ({
            id: entry.authenticator.id,
            type: entry.authenticator.type,
            providerName: entry.authenticator.providerName,
            creationTimeIso: entry.authenticator.creationTimeIso,
          }))
        return {
          status: 200,
          headers: stubHeaders(),
          body: buildListAuthenticatorsConnectBody(authenticators),
        }
      }

      case 'RegisterNewAuthenticator': {
        const existingCredentialRaw = body['existingCredential']
        const existing = await verifyPasskeyAssertionForSignOps(existingCredentialRaw, 'RegisterNewAuthenticator')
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
        try {
          assertPendingActionForMethod(pending, 'RegisterNewAuthenticator')
        } catch (actionError) {
          const msg = actionError instanceof Error ? actionError.message : String(actionError)
          return {
            status: 400,
            headers: stubHeaders(),
            body: JSON.stringify({ code: 'FAILED_PRECONDITION', message: msg }),
          }
        }
        let registerVerification: Awaited<ReturnType<typeof verifyRegistrationResponse>>
        try {
          registerVerification = await verifyRegistrationResponse({
            response,
            expectedChallenge: decoded.challenge,
            expectedOrigin: buildExpectedOriginsForStubVerify(pending.origin, decoded.origin),
            expectedRPID: pending.rpID,
          })
        } catch (verifyError) {
          const verifyMessage = verifyError instanceof Error ? verifyError.message : String(verifyError)
          if (
            verifyMessage.includes('Unexpected registration response type') ||
            verifyMessage.includes('webauthn.get')
          ) {
            return {
              status: 400,
              headers: stubHeaders(),
              body: JSON.stringify({
                code: 'INVALID_ARGUMENT',
                message: 'Passkey registration verification failed: existing passkey used instead of creating a new one',
                stubErrorCode: 'AUTH_CREDENTIAL_ON_REGISTER_AUTHENTICATOR',
                hint: 'Clear stale localhost passkeys and choose Create a new passkey for This device.',
              }),
            }
          }
          throw verifyError
        }
        if (!registerVerification.verified || !registerVerification.registrationInfo) {
          return {
            status: 400,
            headers: stubHeaders(),
            body: JSON.stringify({ code: 'INVALID_ARGUMENT', message: 'Passkey registration verification failed' }),
          }
        }
        const cred = registerVerification.registrationInfo.credential
        const idKey = cred.id
        credentialByCredentialId.set(idKey, {
          credential: cred,
          rpID: pending.rpID,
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
        const stored = await verifyPasskeyAssertionForSignOps(body['credential'], 'DeleteAuthenticator')
        const authenticatorId = body['authenticatorId']
        if (typeof authenticatorId !== 'string' || authenticatorId.length === 0) {
          return {
            status: 400,
            headers: stubHeaders(),
            body: JSON.stringify({ code: 'INVALID_ARGUMENT', message: 'authenticatorId is required' }),
          }
        }
        const target = credentialByCredentialId.get(authenticatorId)
        if (!target) {
          return {
            status: 400,
            headers: stubHeaders(),
            body: JSON.stringify({ code: 'NOT_FOUND', message: 'Authenticator not found' }),
          }
        }
        if (getAddress(target.walletAddress) !== getAddress(stored.walletAddress)) {
          return {
            status: 400,
            headers: stubHeaders(),
            body: JSON.stringify({
              code: 'PERMISSION_DENIED',
              message: 'Authenticator does not belong to this wallet',
            }),
          }
        }
        credentialByCredentialId.delete(authenticatorId)
        persistState()
        return { status: 200, headers: stubHeaders(), body: connectJsonBody({}) }
      }

      case 'ExportSeedPhrase': {
        const b64EncryptionPublicKey = body['b64EncryptionPublicKey']
        if (typeof b64EncryptionPublicKey !== 'string' || b64EncryptionPublicKey.trim() === '') {
          return {
            status: 400,
            headers: stubHeaders(),
            body: JSON.stringify({
              code: 'INVALID_ARGUMENT',
              message: 'b64EncryptionPublicKey is required',
            }),
          }
        }
        await verifyPasskeyAssertionForSignOps(body['credential'], 'ExportSeedPhrase')
        const mnemonic = getEmbeddedWalletStubMnemonic()
        const encryptedSeedPhrase = encryptSeedPhraseForStubExport(mnemonic, b64EncryptionPublicKey.trim())
        return {
          status: 200,
          headers: stubHeaders(),
          body: buildExportSeedPhraseConnectBody(encryptedSeedPhrase),
        }
      }

      default:
        return null
    }
  } catch (e) {
    const failure = logStubHandlerError(requestContext, e, body)
    return {
      status: 400,
      headers: stubHeaders(),
      body: JSON.stringify({
        code: 'INVALID_ARGUMENT',
        message: failure.message,
        hint: failure.hint,
        stubErrorCode: failure.code,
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
  let first: unknown
  try {
    first = JSON.parse(coerceCredentialString(raw)) as unknown
  } catch {
    throw new Error('invalid credential payload')
  }
  if (typeof first === 'string') {
    let second: unknown
    try {
      second = JSON.parse(first) as unknown
    } catch {
      throw new Error('invalid credential payload')
    }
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

/**
 * Test-only: clear in-memory stub maps and skip disk hydrate (use with an isolated STORE_PATH).
 * @internal
 */
export function resetEmbeddedWalletLocalStubStateForTests(): void {
  pendingRegistrationByChallenge.clear()
  pendingAuthByChallenge.clear()
  credentialByCredentialId.clear()
  hasLoadedPersistedState = true
}

/**
 * Test-only: seed a stored credential so ExportSeedPhrase / Sign* can run with a mocked verifier.
 * @internal
 */
export function seedEmbeddedWalletLocalStubCredentialForTests(input: {
  credentialId: string
  publicKey?: Uint8Array
  walletAddress?: string
  rpID?: string
}): void {
  const id = input.credentialId
  credentialByCredentialId.set(id, {
    credential: {
      id,
      publicKey: input.publicKey ?? new Uint8Array([1, 2, 3]),
      counter: 0,
    },
    rpID: input.rpID,
    walletAddress: input.walletAddress ?? getEmbeddedWalletStubAccount().address,
    authenticator: {
      id,
      type: 'PASSKEY',
      providerName: 'AUTHENTICATOR_NAME_TYPE_UNSPECIFIED',
      creationTimeIso: new Date().toISOString(),
    },
  })
}
