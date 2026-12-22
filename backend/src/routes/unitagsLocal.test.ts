import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import type { Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { ANVIL_DEFAULT_ACCOUNT_0_PRIVATE_KEY } from '../services/embeddedWalletLocalStubSigning.js'
import { getPackagesDir } from '../utils/runtimePaths.js'

type ObjectToQueryStringParityCase = {
  name: string
  input: Record<string, string | number | boolean>
  expected: string
}

/** Same vectors as `packages/uniswap/src/data/objectToQueryString.parity.json` (avoid TS rootDir import). */
const OBJECT_TO_QUERY_STRING_PARITY_CASES = JSON.parse(
  fs.readFileSync(
    path.join(getPackagesDir(), 'uniswap', 'src', 'data', 'objectToQueryString.parity.json'),
    'utf8',
  ),
) as ObjectToQueryStringParityCase[]

jest.mock('../utils/logger.js', () => ({
  getLogger: () => ({
    debug: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    http: jest.fn(),
  }),
}))

const TEST_ADDRESS = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266'
const TEST_ADDRESS_1 = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8'
const ANVIL_ACCOUNT_1_PRIVATE_KEY =
  '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d' as Hex

function createTempPersistFilePath(): { dir: string; file: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unitags-local-test-'))
  return { dir, file: path.join(dir, 'unitags-local.json') }
}

async function loadUnitagsApp(persistFile: string): Promise<express.Express> {
  process.env.UNITAGS_USE_LOCAL = 'true'
  process.env.UNITAGS_LOCAL_PERSIST_FILE = persistFile
  const mod = await import('./unitagsLocal.js')
  const app = express()
  app.use(express.json())
  app.use('/api/unitags', mod.default)
  return app
}

async function signUnitagBody(
  data: Record<string, unknown>,
  privateKey: Hex = ANVIL_DEFAULT_ACCOUNT_0_PRIVATE_KEY,
): Promise<{ body: Record<string, unknown>; signature: string }> {
  const account = privateKeyToAccount(privateKey)
  const body = {
    ...data,
    'x-uni-address': account.address,
    'x-uni-timestamp': Date.now(),
  }
  const signature = await account.signMessage({ message: JSON.stringify(body) })
  return { body, signature }
}

/** Mirror packages/uniswap `objectToQueryString` for signed GET parity. */
function objectToQueryString(obj: Record<string, string | number | boolean>): string {
  return Object.entries(obj)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&')
}

async function signUnitagQuery(
  data: Record<string, string | number | boolean>,
  privateKey: Hex = ANVIL_DEFAULT_ACCOUNT_0_PRIVATE_KEY,
): Promise<{ params: Record<string, string | number | boolean>; signature: string }> {
  const account = privateKeyToAccount(privateKey)
  const params = {
    ...data,
    'x-uni-address': account.address,
    'x-uni-timestamp': Date.now(),
  }
  const signature = await account.signMessage({ message: objectToQueryString(params) })
  return { params, signature }
}

describe('objectToQueryString mirror matches Uniswap production vectors', () => {
  it.each([...OBJECT_TO_QUERY_STRING_PARITY_CASES])(
    'should match parity vector: $name',
    ({ input, expected }) => {
      expect(objectToQueryString(input)).toBe(expected)
    },
  )
})

describe('unitagsLocal persistence and canonicalization', () => {
  const createdTempDirs: string[] = []

  beforeEach(() => {
    jest.resetModules()
    delete process.env.UNITAGS_LOCAL_SEED_JSON
    delete process.env.UNITAGS_LOCAL_PERSIST_FILE
    process.env.UNITAGS_USE_LOCAL = 'true'
  })

  afterEach(() => {
    for (const dir of createdTempDirs.splice(0, createdTempDirs.length)) {
      fs.rmSync(dir, { recursive: true, force: true })
    }
    delete process.env.UNITAGS_LOCAL_SEED_JSON
    delete process.env.UNITAGS_LOCAL_PERSIST_FILE
    delete process.env.UNITAGS_USE_LOCAL
  })

  it('should not create persist file on startup when store is empty and seed is absent', async () => {
    const temp = createTempPersistFilePath()
    createdTempDirs.push(temp.dir)

    await loadUnitagsApp(temp.file)

    expect(fs.existsSync(temp.file)).toBe(false)
  })

  it('should persist profile and keep metadata fields after restart', async () => {
    const temp = createTempPersistFilePath()
    createdTempDirs.push(temp.dir)
    const app1 = await loadUnitagsApp(temp.file)

    const { body, signature } = await signUnitagBody({
      username: 'localdev',
      deviceId: 'dev-1',
      metadata: {
        twitter: '@localdev',
        description: 'dev account',
        avatar: 'https://example.com/a.png',
      },
    })
    await request(app1).post('/api/unitags/username').set('x-uni-sig', signature).send(body)

    expect(fs.existsSync(temp.file)).toBe(true)

    jest.resetModules()
    const app2 = await loadUnitagsApp(temp.file)
    const res = await request(app2).get('/api/unitags/address').query({ address: TEST_ADDRESS }).expect(200)

    expect(res.body).toEqual({
      username: 'localdev',
      address: TEST_ADDRESS,
      metadata: {
        avatar: 'https://example.com/a.png',
        description: 'dev account',
        twitter: '@localdev',
      },
    })
  })

  it('should skip startup rewrite when seed equals persisted content', async () => {
    const temp = createTempPersistFilePath()
    createdTempDirs.push(temp.dir)

    const persisted = {
      version: 1,
      profiles: [{ username: 'localdev', address: TEST_ADDRESS, metadata: {} }],
    }
    fs.writeFileSync(temp.file, `${JSON.stringify(persisted, null, 2)}\n`, 'utf8')
    const oldTime = new Date('2020-01-01T00:00:00.000Z')
    fs.utimesSync(temp.file, oldTime, oldTime)
    const before = fs.statSync(temp.file).mtimeMs

    process.env.UNITAGS_LOCAL_SEED_JSON = JSON.stringify({ [TEST_ADDRESS]: 'localdev' })
    await loadUnitagsApp(temp.file)
    const after = fs.statSync(temp.file).mtimeMs

    expect(after).toBe(before)
  })

  it('should delete persist file when last profile is removed', async () => {
    const temp = createTempPersistFilePath()
    createdTempDirs.push(temp.dir)
    const app = await loadUnitagsApp(temp.file)

    const claim = await signUnitagBody({
      username: 'localdev',
      deviceId: 'dev-1',
      metadata: {
        avatar: 'https://example.com/a.png',
        extra: { nested: 'ignored' },
      },
    })
    await request(app).post('/api/unitags/username').set('x-uni-sig', claim.signature).send(claim.body)
    expect(fs.existsSync(temp.file)).toBe(true)

    const del = await signUnitagBody({})
    await request(app).delete('/api/unitags/username').set('x-uni-sig', del.signature).send(del.body).expect(200)
    expect(fs.existsSync(temp.file)).toBe(false)
  })

  it('should sanitize invalid metadata root types (number/array/object) into safe structure', async () => {
    const temp = createTempPersistFilePath()
    createdTempDirs.push(temp.dir)
    const app = await loadUnitagsApp(temp.file)

    const claim0 = await signUnitagBody({
      username: 'metanumber',
      deviceId: 'dev-1',
      metadata: 12345,
    })
    await request(app).post('/api/unitags/username').set('x-uni-sig', claim0.signature).send(claim0.body)

    const claim1 = await signUnitagBody(
      {
        username: 'metaarray',
        deviceId: 'dev-2',
        metadata: ['x', { avatar: 'https://bad.example' }],
      },
      ANVIL_ACCOUNT_1_PRIVATE_KEY,
    )
    await request(app).post('/api/unitags/username').set('x-uni-sig', claim1.signature).send(claim1.body)

    const resNumber = await request(app).get('/api/unitags/address').query({ address: TEST_ADDRESS }).expect(200)
    const resArray = await request(app).get('/api/unitags/address').query({ address: TEST_ADDRESS_1 }).expect(200)

    expect(resNumber.body.metadata).toEqual({})
    expect(resArray.body.metadata).toEqual({})
  })

  it('should keep only safe string fields when metadata contains mixed invalid values', async () => {
    const temp = createTempPersistFilePath()
    createdTempDirs.push(temp.dir)
    const app = await loadUnitagsApp(temp.file)

    const claim = await signUnitagBody({
      username: 'mixedmeta',
      deviceId: 'dev-1',
      metadata: {
        avatar: { nested: 'bad' },
        description: ['array-is-invalid'],
        twitter: '@ok',
        unknown: 'drop-me',
      },
    })
    await request(app).post('/api/unitags/username').set('x-uni-sig', claim.signature).send(claim.body)

    const res1 = await request(app).get('/api/unitags/address').query({ address: TEST_ADDRESS }).expect(200)
    expect(res1.body.metadata).toEqual({ twitter: '@ok' })

    const meta = await signUnitagBody({
      metadata: {
        avatar: 'https://example.com/avatar.png',
        description: 42,
        twitter: ['nope'],
        extra: { deep: true },
      },
    })
    await request(app)
      .put('/api/unitags/username/mixedmeta/metadata')
      .set('x-uni-sig', meta.signature)
      .send(meta.body)

    const res2 = await request(app).get('/api/unitags/address').query({ address: TEST_ADDRESS }).expect(200)
    expect(res2.body.metadata).toEqual({ avatar: 'https://example.com/avatar.png' })
  })

  it('should claim username when wallet is sent as x-uni-address with valid x-uni-sig', async () => {
    const temp = createTempPersistFilePath()
    createdTempDirs.push(temp.dir)
    const app = await loadUnitagsApp(temp.file)

    const { body, signature } = await signUnitagBody({
      username: 'signedclaim',
      deviceId: 'device-1',
      metadata: {},
    })
    const res = await request(app).post('/api/unitags/username').set('x-uni-sig', signature).send(body).expect(200)

    expect(res.body).toEqual({ success: true })

    const lookup = await request(app).get('/api/unitags/address').query({ address: TEST_ADDRESS }).expect(200)
    expect(lookup.body.username).toBe('signedclaim')
  })

  it('should reject unsigned claim (production requires x-uni-sig)', async () => {
    const temp = createTempPersistFilePath()
    createdTempDirs.push(temp.dir)
    const app = await loadUnitagsApp(temp.file)

    const res = await request(app)
      .post('/api/unitags/username')
      .send({
        username: 'nosig',
        deviceId: 'device-1',
        metadata: {},
        'x-uni-address': TEST_ADDRESS,
        'x-uni-timestamp': Date.now(),
      })
      .expect(200)

    expect(res.body).toEqual({ success: false, errorCode: 'unitags-1' })
  })

  it('should reject second claim for same address with unitags-4', async () => {
    const temp = createTempPersistFilePath()
    createdTempDirs.push(temp.dir)
    const app = await loadUnitagsApp(temp.file)

    const first = await signUnitagBody({ username: 'firsttag', deviceId: 'd1', metadata: {} })
    await request(app).post('/api/unitags/username').set('x-uni-sig', first.signature).send(first.body).expect(200)

    const second = await signUnitagBody({ username: 'secondtag', deviceId: 'd1', metadata: {} })
    const res = await request(app)
      .post('/api/unitags/username')
      .set('x-uni-sig', second.signature)
      .send(second.body)
      .expect(200)
    expect(res.body).toEqual({ success: false, errorCode: 'unitags-4' })
  })

  it('should return canClaim false when address already has a unitag', async () => {
    const temp = createTempPersistFilePath()
    createdTempDirs.push(temp.dir)
    const app = await loadUnitagsApp(temp.file)

    const claim = await signUnitagBody({ username: 'takenaddr', deviceId: 'd1', metadata: {} })
    await request(app).post('/api/unitags/username').set('x-uni-sig', claim.signature).send(claim.body)

    const res = await request(app).get('/api/unitags/claim/eligibility').query({ address: TEST_ADDRESS }).expect(200)
    expect(res.body).toEqual({ canClaim: false, errorCode: 'unitags-4' })
  })

  it('should return avatar-upload-url when query AuthData has valid x-uni-sig', async () => {
    const temp = createTempPersistFilePath()
    createdTempDirs.push(temp.dir)
    const app = await loadUnitagsApp(temp.file)

    const { params, signature } = await signUnitagQuery({ username: 'localdev' })
    const res = await request(app)
      .get('/api/unitags/username/avatar-upload-url')
      .query(params)
      .set('x-uni-sig', signature)
      .expect(200)

    expect(res.body.success).toBe(true)
    expect(res.body.avatarUrl).toBe(
      '/web/raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2/logo.png',
    )
    expect(res.body.avatarUrl).not.toContain('/web/token-logos/logo.png')
  })

  it('should reject unsigned avatar-upload-url (production requires x-uni-sig)', async () => {
    const temp = createTempPersistFilePath()
    createdTempDirs.push(temp.dir)
    const app = await loadUnitagsApp(temp.file)

    const res = await request(app)
      .get('/api/unitags/username/avatar-upload-url')
      .query({
        username: 'localdev',
        'x-uni-address': TEST_ADDRESS,
        'x-uni-timestamp': Date.now(),
      })
      .expect(200)

    expect(res.body).toEqual({ success: false, errorCode: 'unitags-1' })
  })

  it('should prefer x-uni-address over conflicting body.address for claim', async () => {
    const temp = createTempPersistFilePath()
    createdTempDirs.push(temp.dir)
    const app = await loadUnitagsApp(temp.file)

    const account = privateKeyToAccount(ANVIL_DEFAULT_ACCOUNT_0_PRIVATE_KEY)
    const body = {
      username: 'addrprefer',
      deviceId: 'd1',
      metadata: {},
      // Misleading legacy field — must not win over AuthData
      address: TEST_ADDRESS_1,
      'x-uni-address': account.address,
      'x-uni-timestamp': Date.now(),
    }
    const signature = await account.signMessage({ message: JSON.stringify(body) })
    const res = await request(app).post('/api/unitags/username').set('x-uni-sig', signature).send(body).expect(200)
    expect(res.body).toEqual({ success: true })

    const owner = await request(app).get('/api/unitags/address').query({ address: TEST_ADDRESS }).expect(200)
    expect(owner.body.username).toBe('addrprefer')
    const other = await request(app).get('/api/unitags/address').query({ address: TEST_ADDRESS_1 }).expect(200)
    expect(other.body).toEqual({})
  })

  it('should not unwrap legacy axios { data: JSON.stringify(body) } claim shape', async () => {
    const temp = createTempPersistFilePath()
    createdTempDirs.push(temp.dir)
    const app = await loadUnitagsApp(temp.file)

    const { body, signature } = await signUnitagBody({
      username: 'wrapfail',
      deviceId: 'd1',
      metadata: {},
    })
    const res = await request(app)
      .post('/api/unitags/username')
      .set('x-uni-sig', signature)
      .send({ data: JSON.stringify(body), headers: { 'x-uni-sig': signature } })
      .expect(200)

    expect(res.body.success).toBe(false)
  })
})
