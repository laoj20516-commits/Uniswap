import fs from 'node:fs'
import path from 'node:path'
import express from 'express'
import { getAddress, isAddress } from 'viem'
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

function normUsername(input: unknown): string | null {
  if (typeof input !== 'string') {
    return null
  }
  const u = input.trim().toLowerCase()
  if (!u) {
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

function readBodyData(req: express.Request): Record<string, unknown> {
  const b = req.body as Record<string, unknown> | undefined
  if (!b || typeof b !== 'object') {
    return {}
  }
  const wrapped = b['data']
  if (typeof wrapped === 'string') {
    try {
      const parsed = JSON.parse(wrapped) as Record<string, unknown>
      return parsed && typeof parsed === 'object' ? parsed : {}
    } catch {
      return {}
    }
  }
  return b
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

router.get('/claim/eligibility', (_req, res) => {
  if (!isLocalUnitagsEnabled()) {
    return res.status(503).json({ message: 'UNITAGS_USE_LOCAL disabled' })
  }
  return res.status(200).json({ canClaim: true })
})

router.post('/username', (req, res) => {
  if (!isLocalUnitagsEnabled()) {
    return res.status(503).json({ message: 'UNITAGS_USE_LOCAL disabled' })
  }
  const payload = readBodyData(req)
  const username = normUsername(payload.username)
  const address = normAddress((payload as Record<string, unknown>).address ?? req.query.address)
  if (!username || !address) {
    return res.status(200).json({ success: false, errorCode: 'unitags-1' })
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

router.post('/username/change', (req, res) => {
  if (!isLocalUnitagsEnabled()) {
    return res.status(503).json({ message: 'UNITAGS_USE_LOCAL disabled' })
  }
  const payload = readBodyData(req)
  const username = normUsername(payload.username)
  const address = normAddress((payload as Record<string, unknown>).address ?? req.query.address)
  if (!username || !address) {
    return res.status(200).json({ success: false, errorCode: 'unitags-1' })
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

router.delete('/username', (req, res) => {
  if (!isLocalUnitagsEnabled()) {
    return res.status(503).json({ message: 'UNITAGS_USE_LOCAL disabled' })
  }
  const payload = readBodyData(req)
  const address = normAddress((payload as Record<string, unknown>).address ?? req.query.address)
  if (!address) {
    return res.status(200).json({ success: false, errorCode: 'unitags-8' })
  }
  removeByAddress(address)
  return res.status(200).json({ success: true })
})

router.put('/username/:username/metadata', (req, res) => {
  if (!isLocalUnitagsEnabled()) {
    return res.status(503).json({ message: 'UNITAGS_USE_LOCAL disabled' })
  }
  const username = normUsername(req.params.username)
  if (!username) {
    return res.status(200).json({ success: false })
  }
  const addr = addressByUsername.get(username)
  if (!addr) {
    return res.status(200).json({ success: false, errorCode: 'unitags-8' })
  }
  const profile = profilesByAddress.get(addr)
  if (!profile) {
    return res.status(200).json({ success: false, errorCode: 'unitags-8' })
  }
  const payload = readBodyData(req)
  const metadata = canonicalizeMetadata(payload.metadata)
  const next: UnitagProfile = { ...profile, metadata }
  upsertProfile(next)
  return res.status(200).json({ success: true, metadata })
})

router.get('/username/avatar-upload-url', (req, res) => {
  if (!isLocalUnitagsEnabled()) {
    return res.status(503).json({ message: 'UNITAGS_USE_LOCAL disabled' })
  }
  const username = normUsername(req.query.username)
  if (!username) {
    return res.status(200).json({ success: false })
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

