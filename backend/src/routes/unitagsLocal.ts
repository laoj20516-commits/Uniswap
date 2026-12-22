import fs from 'node:fs'
import path from 'node:path'
import express from 'express'
import { getAddress, isAddress, recoverMessageAddress } from 'viem'
import { validateAuthDataTimestamp } from '../types/auth.js'
import { getLogger } from '../utils/logger.js'
import { getBackendRootDir } from '../utils/runtimePaths.js'

type UnitagProfile = {
  username: string
  address: `0x${string}`
  metadata?: {
    avatar?: string
    description?: string
    twitter?: string
  }
}

const router = express.Router()

const profilesByAddress = new Map<string, UnitagProfile>()
const addressByUsername = new Map<string, string>()

/** 启动批量加载 / seed 时跳过写盘，避免每个 upsert 都落盘 */
let persistSuppressed = false

type PersistedFileV1 = {
  version: 1
  profiles: UnitagProfile[]
}

type JsonPrimitive = string | number | boolean | null
type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue }

function getPersistFilePath(): string {
  const override = (process.env.UNITAGS_LOCAL_PERSIST_FILE ?? '').trim()
  if (override) {
    return path.isAbsolute(override) ? override : path.resolve(getBackendRootDir(), override)
  }
  return path.join(getBackendRootDir(), 'data', 'unitags-local.json')
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Object.prototype.toString.call(value) === '[object Object]'
}

function canonicalizeUnknown(value: unknown): JsonValue | undefined {
  if (value == null) {
    return null
  }
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value
  }
  if (Array.isArray(value)) {
    const next: JsonValue[] = []
    for (const item of value) {
      const c = canonicalizeUnknown(item)
      if (typeof c !== 'undefined') {
        next.push(c)
      }
    }
    return next
  }
  if (!isPlainObject(value)) {
    return undefined
  }
  const keys = Object.keys(value).sort()
  const next: Record<string, JsonValue> = {}
  for (const key of keys) {
    const c = canonicalizeUnknown(value[key])
    if (typeof c !== 'undefined') {
      next[key] = c
    }
  }
  return next
}

function canonicalizeMetadata(metadata: unknown): UnitagProfile['metadata'] {
  const c = canonicalizeUnknown(metadata)
  if (!c || Array.isArray(c) || typeof c !== 'object') {
    return {}
  }
  const src = c as Record<string, unknown>
  const out: UnitagProfile['metadata'] = {}
  if (typeof src.avatar === 'string') {
    out.avatar = src.avatar
  }
  if (typeof src.description === 'string') {
    out.description = src.description
  }
  if (typeof src.twitter === 'string') {
    out.twitter = src.twitter
  }
  return out
}

function stableMetadataJson(metadata?: UnitagProfile['metadata']): string {
  return JSON.stringify(canonicalizeMetadata(metadata))
}

function profilesEquivalent(a: UnitagProfile, b: UnitagProfile): boolean {
  return (
    a.address.toLowerCase() === b.address.toLowerCase() &&
    a.username.toLowerCase() === b.username.toLowerCase() &&
    stableMetadataJson(a.metadata) === stableMetadataJson(b.metadata)
  )
}

function persistToDisk(): void {
  if (persistSuppressed || !isLocalUnitagsEnabled()) {
    return
  }
  const file = getPersistFilePath()
  try {
    if (profilesByAddress.size === 0) {
      if (fs.existsSync(file)) {
        fs.unlinkSync(file)
      }
      return
    }
    const dir = path.dirname(file)
    fs.mkdirSync(dir, { recursive: true })
    const payload: PersistedFileV1 = {
      version: 1,
      profiles: Array.from(profilesByAddress.values()),
    }
    const tmp = `${file}.${process.pid}.tmp`
    fs.writeFileSync(tmp, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
    fs.renameSync(tmp, file)
  } catch (e) {
    getLogger().warn('unitagsLocal.ts', 'persistToDisk', 'failed to write unitags local store', {
      file,
      error: e instanceof Error ? e.message : String(e),
    })
  }
}

function loadPersisted(): void {
  if (!isLocalUnitagsEnabled()) {
    return
  }
  const file = getPersistFilePath()
  if (!fs.existsSync(file)) {
    return
  }
  let rawText: string
  try {
    rawText = fs.readFileSync(file, 'utf8')
  } catch (e) {
    getLogger().warn('unitagsLocal.ts', 'loadPersisted', 'failed to read unitags local store', {
      file,
      error: e instanceof Error ? e.message : String(e),
    })
    return
  }
  let doc: unknown
  try {
    doc = JSON.parse(rawText) as unknown
  } catch (e) {
    getLogger().warn('unitagsLocal.ts', 'loadPersisted', 'invalid JSON in unitags local store', {
      file,
      error: e instanceof Error ? e.message : String(e),
    })
    return
  }
  if (!doc || typeof doc !== 'object') {
    return
  }
  const o = doc as Record<string, unknown>
  const profilesRaw = o.profiles
  if (!Array.isArray(profilesRaw)) {
    return
  }
  for (const row of profilesRaw) {
    if (!row || typeof row !== 'object') {
      continue
    }
    const r = row as Record<string, unknown>
    const address = normAddress(r.address)
    const username = normUsername(r.username)
    if (!address || !username) {
      continue
    }
    const metadata = canonicalizeMetadata(r.metadata)
    upsertProfile({ username, address, metadata })
  }
}

function isLocalUnitagsEnabled(): boolean {
  const v = (process.env.UNITAGS_USE_LOCAL ?? '').trim().toLowerCase()
  return v === 'true' || v === '1' || v === 'yes'
}

function normAddress(input: unknown): `0x${string}` | null {
  if (typeof input !== 'string' || !isAddress(input)) {
    return null
  }
  return getAddress(input)
}

/** Mirror packages/uniswap `UNITAG_VALID_REGEX` + 3–20 length (useCanClaimUnitagName). */
const UNITAG_MIN_LENGTH = 3
const UNITAG_MAX_LENGTH = 20
const UNITAG_VALID_REGEX = /^[a-z0-9]+$/

function normUsername(input: unknown): string | null {
  if (typeof input !== 'string') {
    return null
  }
  const u = input.trim().toLowerCase()
  if (!u || u.length < UNITAG_MIN_LENGTH || u.length > UNITAG_MAX_LENGTH || !UNITAG_VALID_REGEX.test(u)) {
    return null
  }
  return u
}

function profileToAddressResponse(p?: UnitagProfile): Record<string, unknown> {
  if (!p) {
    return {}
  }
  return {
    username: p.username,
    address: p.address,
    metadata: p.metadata ?? {},
  }
}

/**
 * Production client sends a plain JSON object (`createSignedRequestBody`).
 * Do not unwrap `{ data: "<json string>" }` — that was the broken axios arg shape and must fail closed.
 */
function readBodyData(req: express.Request): Record<string, unknown> {
  const b = req.body as Record<string, unknown> | string | undefined
  if (typeof b === 'string') {
    try {
      const parsed = JSON.parse(b) as unknown
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {}
    } catch {
      return {}
    }
  }
  if (!b || typeof b !== 'object' || Array.isArray(b)) {
    return {}
  }
  return b
}

/**
 * Production client puts the wallet on `x-uni-address` (AuthData). Prefer that over legacy `address`.
 */
function resolveClaimAddress(payload: Record<string, unknown>, req: express.Request): `0x${string}` | null {
  return normAddress(
    payload['x-uni-address'] ??
      (typeof req.headers['x-uni-address'] === 'string' ? req.headers['x-uni-address'] : undefined) ??
      payload.address ??
      req.query.address,
  )
}

/** Mirror `uniswap/src/data/objectToQueryString` — must stay byte-identical (parity tests). */
function objectToQueryString(obj: Record<string, string | number | boolean>): string {
  return Object.entries(obj)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&')
}

function readQueryScalar(value: unknown): string | undefined {
  if (typeof value === 'string') {
    return value
  }
  if (Array.isArray(value) && typeof value[0] === 'string') {
    return value[0]
  }
  return undefined
}

function readSignedQueryParams(req: express.Request): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {}
  for (const [key, raw] of Object.entries(req.query)) {
    const scalar = readQueryScalar(raw)
    if (typeof scalar === 'undefined') {
      continue
    }
    if (key === 'x-uni-timestamp') {
      const n = Number(scalar)
      if (Number.isFinite(n)) {
        out[key] = n
      }
      continue
    }
    out[key] = scalar
  }
  return out
}

function readUniSigHeader(req: express.Request): string | null {
  const raw = req.headers['x-uni-sig']
  if (typeof raw === 'string' && raw.length > 0) {
    return raw
  }
  if (Array.isArray(raw) && typeof raw[0] === 'string' && raw[0].length > 0) {
    return raw[0]
  }
  return null
}

/**
 * Production Unitags gateway verifies EIP-191 over `JSON.stringify(requestBody)` and
 * `x-uni-sig` (see packages/uniswap `createSignedRequestBody`). Local closed-loop must match.
 */
async function verifyUnitagSignedPayload(
  req: express.Request,
  payload: Record<string, unknown>,
  expectedAddress: `0x${string}`,
  message: string = JSON.stringify(payload),
): Promise<{ ok: true } | { ok: false; errorCode: string }> {
  const signature = readUniSigHeader(req)
  if (!signature) {
    return { ok: false, errorCode: 'unitags-1' }
  }
  const timestamp = payload['x-uni-timestamp']
  if (typeof timestamp !== 'number' || !Number.isFinite(timestamp)) {
    return { ok: false, errorCode: 'unitags-1' }
  }
  if (
    !validateAuthDataTimestamp({
      'x-uni-address': expectedAddress,
      'x-uni-timestamp': timestamp,
    })
  ) {
    return { ok: false, errorCode: 'unitags-1' }
  }
  try {
    const recovered = await recoverMessageAddress({
      message,
      signature: signature as `0x${string}`,
    })
    if (getAddress(recovered) !== getAddress(expectedAddress)) {
      return { ok: false, errorCode: 'unitags-1' }
    }
  } catch {
    return { ok: false, errorCode: 'unitags-1' }
  }
  return { ok: true }
}

/**
 * Signed GET parity with `createSignedRequestParams` — message is sorted query string, not JSON body.
 */
async function verifyUnitagSignedQuery(
  req: express.Request,
  queryParams: Record<string, string | number | boolean>,
  expectedAddress: `0x${string}`,
): Promise<{ ok: true } | { ok: false; errorCode: string }> {
  return verifyUnitagSignedPayload(req, queryParams as Record<string, unknown>, expectedAddress, objectToQueryString(queryParams))
}

function upsertProfile(profile: UnitagProfile): void {
  const addrKey = profile.address.toLowerCase()
  const old = profilesByAddress.get(addrKey)
  if (old) {
    addressByUsername.delete(old.username.toLowerCase())
  }
  profilesByAddress.set(addrKey, profile)
  addressByUsername.set(profile.username.toLowerCase(), addrKey)
  persistToDisk()
}

function removeByAddress(addr: `0x${string}`): void {
  const key = addr.toLowerCase()
  const old = profilesByAddress.get(key)
  if (old) {
    addressByUsername.delete(old.username.toLowerCase())
  }
  profilesByAddress.delete(key)
  persistToDisk()
}

/** @returns 是否相对「已加载的磁盘数据」有变更（用于启动末尾是否写盘） */
function seedFromEnv(): boolean {
  const raw = (process.env.UNITAGS_LOCAL_SEED_JSON ?? '').trim()
  if (!raw) {
    return false
  }
  let changed = false
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    for (const [addrRaw, value] of Object.entries(parsed)) {
      const addr = normAddress(addrRaw)
      if (!addr) {continue}
      const username = normUsername(value)
      if (!username) {continue}
      const next: UnitagProfile = { username, address: addr }
      const cur = profilesByAddress.get(addr.toLowerCase())
      if (!cur || !profilesEquivalent(cur, next)) {
        upsertProfile(next)
        changed = true
      }
    }
  } catch (e) {
    getLogger().warn('unitagsLocal.ts', 'seedFromEnv', 'failed to parse UNITAGS_LOCAL_SEED_JSON', {
      error: e instanceof Error ? e.message : String(e),
    })
  }
  return changed
}

function bootstrapLocalUnitags(): void {
  if (!isLocalUnitagsEnabled()) {
    return
  }
  persistSuppressed = true
  let seedDirty = false
  try {
    loadPersisted()
    seedDirty = seedFromEnv()
  } finally {
    persistSuppressed = false
  }
  if (seedDirty) {
    persistToDisk()
  }
}

bootstrapLocalUnitags()

router.use((_req, res, next) => {
  if (!isLocalUnitagsEnabled()) {
    return next()
  }
  res.setHeader('Cache-Control', 'no-store')
  return next()
})

router.get('/address', (req, res) => {
  if (!isLocalUnitagsEnabled()) {
    return res.status(503).json({ message: 'UNITAGS_USE_LOCAL disabled' })
  }
  const address = normAddress(req.query.address)
  if (!address) {
    return res.status(200).json({})
  }
  return res.status(200).json(profileToAddressResponse(profilesByAddress.get(address.toLowerCase())))
})

router.get('/addresses', (req, res) => {
  if (!isLocalUnitagsEnabled()) {
    return res.status(503).json({ message: 'UNITAGS_USE_LOCAL disabled' })
  }
  const raw = typeof req.query.addresses === 'string' ? req.query.addresses : ''
  const out: Record<string, unknown> = {}
  if (!raw) {
    return res.status(200).json({ usernames: out })
  }
  for (const item of raw.split(',')) {
    const addr = normAddress(item)
    if (!addr) {continue}
    const profile = profilesByAddress.get(addr.toLowerCase())
    if (profile) {
      out[addr] = profileToAddressResponse(profile)
    }
  }
  return res.status(200).json({ usernames: out })
})

router.get('/username', (req, res) => {
  if (!isLocalUnitagsEnabled()) {
    return res.status(503).json({ message: 'UNITAGS_USE_LOCAL disabled' })
  }
  const username = normUsername(req.query.username)
  if (!username) {
    return res.status(200).json({ available: false, requiresEnsMatch: false })
  }
  const addr = addressByUsername.get(username)
  if (!addr) {
    return res.status(200).json({ available: true, requiresEnsMatch: false })
  }
  const profile = profilesByAddress.get(addr)
  if (!profile) {
    return res.status(200).json({ available: true, requiresEnsMatch: false })
  }
  return res.status(200).json({
    available: false,
    requiresEnsMatch: false,
    username: profile.username,
    metadata: profile.metadata ?? {},
    address: { address: profile.address },
  })
})

router.get('/claim/eligibility', (req, res) => {
  if (!isLocalUnitagsEnabled()) {
    return res.status(503).json({ message: 'UNITAGS_USE_LOCAL disabled' })
  }
  const address = normAddress(req.query.address)
  if (address && profilesByAddress.has(address.toLowerCase())) {
    return res.status(200).json({ canClaim: false, errorCode: 'unitags-4' })
  }
  return res.status(200).json({ canClaim: true })
})

router.post('/username', async (req, res) => {
  if (!isLocalUnitagsEnabled()) {
    return res.status(503).json({ message: 'UNITAGS_USE_LOCAL disabled' })
  }
  const payload = readBodyData(req)
  const username = normUsername(payload.username)
  const address = resolveClaimAddress(payload, req)
  if (!username || !address) {
    return res.status(200).json({ success: false, errorCode: 'unitags-1' })
  }
  const auth = await verifyUnitagSignedPayload(req, payload, address)
  if (!auth.ok) {
    return res.status(200).json({ success: false, errorCode: auth.errorCode })
  }
  if (profilesByAddress.has(address.toLowerCase())) {
    return res.status(200).json({ success: false, errorCode: 'unitags-4' })
  }
  if (addressByUsername.has(username)) {
    return res.status(200).json({ success: false, errorCode: 'unitags-1' })
  }
  upsertProfile({
    username,
    address,
    metadata: canonicalizeMetadata(payload.metadata),
  })
  return res.status(200).json({ success: true })
})

router.post('/username/change', async (req, res) => {
  if (!isLocalUnitagsEnabled()) {
    return res.status(503).json({ message: 'UNITAGS_USE_LOCAL disabled' })
  }
  const payload = readBodyData(req)
  const username = normUsername(payload.username)
  const address = resolveClaimAddress(payload, req)
  if (!username || !address) {
    return res.status(200).json({ success: false, errorCode: 'unitags-1' })
  }
  const auth = await verifyUnitagSignedPayload(req, payload, address)
  if (!auth.ok) {
    return res.status(200).json({ success: false, errorCode: auth.errorCode })
  }
  const existing = profilesByAddress.get(address.toLowerCase())
  if (!existing) {
    return res.status(200).json({ success: false, errorCode: 'unitags-8' })
  }
  if (addressByUsername.has(username) && addressByUsername.get(username) !== address.toLowerCase()) {
    return res.status(200).json({ success: false, errorCode: 'unitags-1' })
  }
  upsertProfile({ ...existing, username })
  return res.status(200).json({ success: true })
})

router.delete('/username', async (req, res) => {
  if (!isLocalUnitagsEnabled()) {
    return res.status(503).json({ message: 'UNITAGS_USE_LOCAL disabled' })
  }
  const payload = readBodyData(req)
  const address = resolveClaimAddress(payload, req)
  if (!address) {
    return res.status(200).json({ success: false, errorCode: 'unitags-8' })
  }
  const auth = await verifyUnitagSignedPayload(req, payload, address)
  if (!auth.ok) {
    return res.status(200).json({ success: false, errorCode: auth.errorCode })
  }
  removeByAddress(address)
  return res.status(200).json({ success: true })
})

router.put('/username/:username/metadata', async (req, res) => {
  if (!isLocalUnitagsEnabled()) {
    return res.status(503).json({ message: 'UNITAGS_USE_LOCAL disabled' })
  }
  const username = normUsername(req.params.username)
  if (!username) {
    return res.status(200).json({ success: false })
  }
  const payload = readBodyData(req)
  const address = resolveClaimAddress(payload, req)
  if (!address) {
    return res.status(200).json({ success: false, errorCode: 'unitags-8' })
  }
  const auth = await verifyUnitagSignedPayload(req, payload, address)
  if (!auth.ok) {
    return res.status(200).json({ success: false, errorCode: auth.errorCode })
  }
  const addr = addressByUsername.get(username)
  if (!addr || addr !== address.toLowerCase()) {
    return res.status(200).json({ success: false, errorCode: 'unitags-8' })
  }
  const profile = profilesByAddress.get(addr)
  if (!profile) {
    return res.status(200).json({ success: false, errorCode: 'unitags-8' })
  }
  const metadata = canonicalizeMetadata(payload.metadata)
  const next: UnitagProfile = { ...profile, metadata }
  upsertProfile(next)
  return res.status(200).json({ success: true, metadata })
})

router.get('/username/avatar-upload-url', async (req, res) => {
  if (!isLocalUnitagsEnabled()) {
    return res.status(503).json({ message: 'UNITAGS_USE_LOCAL disabled' })
  }
  const queryParams = readSignedQueryParams(req)
  const username = normUsername(queryParams.username)
  const address = resolveClaimAddress(queryParams as Record<string, unknown>, req)
  if (!username || !address) {
    return res.status(200).json({ success: false, errorCode: 'unitags-1' })
  }
  const auth = await verifyUnitagSignedQuery(req, queryParams, address)
  if (!auth.ok) {
    return res.status(200).json({ success: false, errorCode: auth.errorCode })
  }
  return res.status(200).json({
    success: true,
    // Use a known existing local mirrored asset path to avoid /web/token-logos/logo.png 404 noise.
    avatarUrl:
      '/web/raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2/logo.png',
    preSignedUrl: '',
    s3UploadFields: {},
  })
})

export default router

