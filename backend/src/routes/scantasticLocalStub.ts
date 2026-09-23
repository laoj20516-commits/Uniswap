/**
 * Scantastic local stub session store + HTTP handlers.
 *
 * Production semantics (ciphertext escrow + OTP gate; server never decrypts):
 *   POST /uuid → pending
 *   POST /blob → store base64 blob, mint 6-char OTP, state=ready
 *   POST /otp-state/:uuid → pending | ready | redeemed | expired
 *   POST /otp → redeem encryptedSeed (same blob) once; wrong OTP increments OTPFailedAttempts (max 3)
 *
 * Shared across `/v2/scantastic` and `/api/scantastic` mounts.
 * Persist: `backend/.local/scantastic-local-stub.json` (override via SCANTASTIC_LOCAL_STUB_STORE_PATH).
 */
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { Request, Response, Router } from 'express'
import express from 'express'
import rateLimit from 'express-rate-limit'
import { getLogger } from '../utils/logger.js'

export type ScantasticSessionState = 'pending' | 'ready' | 'redeemed' | 'expired'

export type ScantasticSession = {
  state: ScantasticSessionState
  expiresAtInSeconds: number
  blob?: string
  /** HMAC-SHA256(uuid:otp); OTP plaintext is returned once and never persisted. */
  otpHash?: string
  otpFailedAttempts: number
  /** Client IP that created the session (POST /uuid). Used only when IP match is enforced. */
  creatorIp?: string
}

const QR_TTL_SECONDS = 20 * 60
const OTP_TTL_SECONDS = 2 * 60
const MAX_OTP_FAILED_ATTEMPTS = 3
const OTP_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const RATE_LIMIT_WINDOW_MS = 60_000

const sessions = new Map<string, ScantasticSession>()
let hasLoadedPersistedState = false
let hmacSecret: Buffer | undefined

function trimEnv(name: string): string | undefined {
  const v = process.env[name]?.trim()
  return v && v !== '' ? v : undefined
}

export function isScantasticEnforceIpMatchEnabled(): boolean {
  const v = (process.env.SCANTASTIC_ENFORCE_IP_MATCH ?? '').trim().toLowerCase()
  return v === 'true' || v === '1' || v === 'yes'
}

function getLocalStubStorePath(): string {
  const fromEnv = trimEnv('SCANTASTIC_LOCAL_STUB_STORE_PATH')
  if (fromEnv) {
    return fromEnv
  }
  return path.resolve(process.cwd(), '.local', 'scantastic-local-stub.json')
}

function getLocalStubHmacSecretPath(): string {
  const fromEnv = trimEnv('SCANTASTIC_LOCAL_STUB_HMAC_SECRET_PATH')
  if (fromEnv) {
    return fromEnv
  }
  return `${getLocalStubStorePath()}.hmac-key`
}

function getHmacSecret(): Buffer {
  if (hmacSecret) {
    return hmacSecret
  }
  const explicit = trimEnv('SCANTASTIC_LOCAL_STUB_HMAC_SECRET')
  if (explicit) {
    hmacSecret = Buffer.from(explicit, 'utf8')
    return hmacSecret
  }
  const secretPath = getLocalStubHmacSecretPath()
  try {
    if (existsSync(secretPath)) {
      const encoded = readFileSync(secretPath, 'utf8').trim()
      const decoded = Buffer.from(encoded, 'base64')
      if (decoded.length >= 32) {
        hmacSecret = decoded
        return hmacSecret
      }
    }
    const generated = randomBytes(32)
    mkdirSync(path.dirname(secretPath), { recursive: true })
    writeFileSync(secretPath, generated.toString('base64'), { encoding: 'utf8', mode: 0o600 })
    hmacSecret = generated
    return hmacSecret
  } catch (err) {
    // Keep the process usable if the local filesystem is read-only. Sessions then intentionally
    // cannot survive restart because this in-memory key changes.
    getLogger().warn('scantastic local stub: failed to load/persist HMAC secret', {
      error: err instanceof Error ? err.message : String(err),
    })
    hmacSecret = randomBytes(32)
    return hmacSecret
  }
}

function hashOtp(uuid: string, otp: string): string {
  return createHmac('sha256', getHmacSecret()).update(`${uuid}:${otp}`, 'utf8').digest('hex')
}

function otpMatches(uuid: string, otp: string, expectedHash: string): boolean {
  const actual = Buffer.from(hashOtp(uuid, otp), 'hex')
  const expected = Buffer.from(expectedHash, 'hex')
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

function nowSeconds(): number {
  return Math.floor(Date.now() / 1000)
}

function mintOtp(length = 6): string {
  const bytes = randomBytes(length)
  let out = ''
  for (let i = 0; i < length; i++) {
    out += OTP_ALPHABET[bytes[i]! % OTP_ALPHABET.length]
  }
  return out
}

function clientIp(req: Request): string | undefined {
  const forwarded = req.headers['x-forwarded-for']
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0]?.trim()
  }
  if (Array.isArray(forwarded) && forwarded[0]) {
    return String(forwarded[0]).split(',')[0]?.trim()
  }
  return req.socket.remoteAddress ?? undefined
}

function expireIfNeeded(session: ScantasticSession): ScantasticSession {
  if (session.state === 'expired' || session.state === 'redeemed') {
    return session
  }
  if (session.expiresAtInSeconds <= nowSeconds()) {
    session.state = 'expired'
  }
  return session
}

function persistSessions(): void {
  try {
    const storePath = getLocalStubStorePath()
    mkdirSync(path.dirname(storePath), { recursive: true })
    const payload = {
      sessions: Array.from(sessions.entries()),
    }
    writeFileSync(storePath, JSON.stringify(payload, null, 2), 'utf8')
  } catch (err) {
    getLogger().warn('scantastic local stub: failed to persist sessions', {
      error: err instanceof Error ? err.message : String(err),
    })
  }
}

export function loadScantasticPersistedStateOnce(): void {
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
    const parsed = JSON.parse(raw) as { sessions?: Array<[string, ScantasticSession]> }
    for (const [uuid, session] of parsed.sessions ?? []) {
      if (uuid && session && typeof session === 'object') {
        sessions.set(uuid, {
          state: session.state ?? 'pending',
          expiresAtInSeconds: Number(session.expiresAtInSeconds) || nowSeconds() + QR_TTL_SECONDS,
          blob: session.blob,
          otpHash: session.otpHash,
          otpFailedAttempts: Number(session.otpFailedAttempts) || 0,
          creatorIp: session.creatorIp,
        })
      }
    }
  } catch (err) {
    getLogger().warn('scantastic local stub: failed to load persisted sessions', {
      error: err instanceof Error ? err.message : String(err),
    })
  }
}

/** Test helper: wipe in-memory + mark unload so next load can re-read disk. */
export function resetScantasticLocalSessionsForTests(): void {
  sessions.clear()
  hasLoadedPersistedState = false
  hmacSecret = undefined
}

export function getScantasticSessionForTests(uuid: string): ScantasticSession | undefined {
  return sessions.get(uuid)
}

function createScantasticLimiter(max: number, endpoint: string) {
  return rateLimit({
    windowMs: RATE_LIMIT_WINDOW_MS,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    // Local/LAN development may use X-Forwarded-For without Express trust proxy. The default
    // IP key is still correct for direct requests; disable only express-rate-limit's startup
    // validation noise, not the limiter itself.
    validate: false,
    handler: (_req, res) => {
      res.status(429).json({
        errorCode: 'RATE_LIMITED',
        message: `Too many Scantastic ${endpoint} requests`,
        retryAfter: Math.ceil(RATE_LIMIT_WINDOW_MS / 1000),
      })
    },
  })
}

export function createScantasticLocalStubRouter(): Router {
  loadScantasticPersistedStateOnce()
  const router = express.Router()
  // State is polled by both clients every second; mutation endpoints are deliberately tighter.
  const uuidLimiter = createScantasticLimiter(20, 'session creation')
  const stateLimiter = createScantasticLimiter(240, 'state polling')
  const blobLimiter = createScantasticLimiter(20, 'blob upload')
  const otpLimiter = createScantasticLimiter(30, 'OTP redemption')

  router.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-API-Key, Accept, Origin')
    if (req.method === 'OPTIONS') {
      res.status(204).end()
      return
    }
    next()
  })

  router.post('/uuid', uuidLimiter, (req: Request, res: Response) => {
    const uuid = randomUUID()
    const expiresAtInSeconds = nowSeconds() + QR_TTL_SECONDS
    const session: ScantasticSession = {
      state: 'pending',
      expiresAtInSeconds,
      otpFailedAttempts: 0,
      creatorIp: clientIp(req),
    }
    sessions.set(uuid, session)
    persistSessions()
    res.json({ uuid, expiresAtInSeconds })
  })

  router.post('/otp-state/:uuid', stateLimiter, (req: Request, res: Response) => {
    const uuid = String(req.params.uuid ?? '')
    const session = sessions.get(uuid)
    if (!session) {
      res.status(404).json({ errorCode: 'SESSION_NOT_FOUND', message: 'Unknown scantastic session' })
      return
    }
    expireIfNeeded(session)
    if (session.state === 'expired') {
      persistSessions()
    }
    res.json({
      otp: session.state,
      expiresAtInSeconds: session.expiresAtInSeconds,
    })
  })

  router.post('/blob', blobLimiter, (req: Request, res: Response) => {
    const body = (req.body ?? {}) as { uuid?: unknown; blob?: unknown }
    const uuid = typeof body.uuid === 'string' ? body.uuid : ''
    const blob = typeof body.blob === 'string' ? body.blob : ''
    if (!uuid || !blob) {
      res.status(400).json({ errorCode: 'INVALID_REQUEST', message: 'uuid and blob are required' })
      return
    }
    const session = sessions.get(uuid)
    if (!session) {
      res.status(404).json({ errorCode: 'SESSION_NOT_FOUND', message: 'Unknown scantastic session' })
      return
    }
    expireIfNeeded(session)
    if (session.state === 'expired') {
      persistSessions()
      res.status(410).json({ errorCode: 'SESSION_EXPIRED', message: 'Scantastic session expired' })
      return
    }
    if (session.state === 'redeemed') {
      res.status(409).json({ errorCode: 'ALREADY_REDEEMED', message: 'Scantastic session already redeemed' })
      return
    }
    if (isScantasticEnforceIpMatchEnabled()) {
      const ip = clientIp(req)
      if (session.creatorIp && ip && session.creatorIp !== ip) {
        res.status(401).json({ errorCode: 'IP_MISMATCH', message: 'Client IP does not match session creator' })
        return
      }
    }

    const otp = mintOtp(6)
    session.blob = blob
    session.otpHash = hashOtp(uuid, otp)
    session.state = 'ready'
    session.expiresAtInSeconds = nowSeconds() + OTP_TTL_SECONDS
    session.otpFailedAttempts = 0
    persistSessions()
    res.json({ otp })
  })

  router.post('/otp', otpLimiter, (req: Request, res: Response) => {
    const body = (req.body ?? {}) as { uuid?: unknown; otp?: unknown }
    const uuid = typeof body.uuid === 'string' ? body.uuid : ''
    const otp = typeof body.otp === 'string' ? body.otp : ''
    if (!uuid || !otp) {
      res.status(400).json({ errorCode: 'INVALID_REQUEST', message: 'uuid and otp are required' })
      return
    }
    const session = sessions.get(uuid)
    if (!session) {
      res.status(404).json({ errorCode: 'SESSION_NOT_FOUND', message: 'Unknown scantastic session' })
      return
    }
    expireIfNeeded(session)
    if (session.state === 'expired') {
      persistSessions()
      res.status(410).json({ errorCode: 'SESSION_EXPIRED', message: 'Scantastic session expired' })
      return
    }
    if (session.state === 'redeemed') {
      res.status(409).json({ errorCode: 'ALREADY_REDEEMED', message: 'Scantastic session already redeemed' })
      return
    }
    if (session.state !== 'ready' || !session.blob || !session.otpHash) {
      res.status(409).json({ errorCode: 'NOT_READY', message: 'Scantastic session is not ready for OTP redeem' })
      return
    }

    if (!otpMatches(uuid, otp, session.otpHash)) {
      session.otpFailedAttempts += 1
      if (session.otpFailedAttempts >= MAX_OTP_FAILED_ATTEMPTS) {
        session.state = 'expired'
      }
      persistSessions()
      res.status(200).json({ OTPFailedAttempts: session.otpFailedAttempts })
      return
    }

    session.state = 'redeemed'
    session.otpHash = undefined
    persistSessions()
    res.json({ encryptedSeed: session.blob })
  })

  router.all('*', (req: Request, res: Response) => {
    res.status(501).json({
      errorCode: 'SCANTASTIC_LOCAL_STUB_UNIMPLEMENTED',
      message: `Local scantastic stub does not implement ${req.method} ${req.path}`,
    })
  })

  return router
}
