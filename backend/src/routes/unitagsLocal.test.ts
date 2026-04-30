import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'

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

    await request(app1).post('/api/unitags/username').send({
      username: 'localdev',
      address: TEST_ADDRESS,
      metadata: {
        twitter: '@localdev',
        description: 'dev account',
        avatar: 'https://example.com/a.png',
      },
    })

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

    await request(app).post('/api/unitags/username').send({
      username: 'localdev',
      address: TEST_ADDRESS,
      metadata: {
        avatar: 'https://example.com/a.png',
        extra: { nested: 'ignored' },
      },
    })
    expect(fs.existsSync(temp.file)).toBe(true)

    await request(app).delete('/api/unitags/username').send({ address: TEST_ADDRESS }).expect(200)
    expect(fs.existsSync(temp.file)).toBe(false)
  })

  it('should sanitize invalid metadata root types (number/array/object) into safe structure', async () => {
    const temp = createTempPersistFilePath()
    createdTempDirs.push(temp.dir)
    const app = await loadUnitagsApp(temp.file)

    await request(app).post('/api/unitags/username').send({
      username: 'meta-number',
      address: TEST_ADDRESS,
      metadata: 12345,
    })

    const address2 = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8'
    await request(app).post('/api/unitags/username').send({
      username: 'meta-array',
      address: address2,
      metadata: ['x', { avatar: 'https://bad.example' }],
    })

    const resNumber = await request(app).get('/api/unitags/address').query({ address: TEST_ADDRESS }).expect(200)
    const resArray = await request(app).get('/api/unitags/address').query({ address: address2 }).expect(200)

    expect(resNumber.body.metadata).toEqual({})
    expect(resArray.body.metadata).toEqual({})
  })

  it('should keep only safe string fields when metadata contains mixed invalid values', async () => {
    const temp = createTempPersistFilePath()
    createdTempDirs.push(temp.dir)
    const app = await loadUnitagsApp(temp.file)

    await request(app).post('/api/unitags/username').send({
      username: 'mixed-meta',
      address: TEST_ADDRESS,
      metadata: {
        avatar: { nested: 'bad' },
        description: ['array-is-invalid'],
        twitter: '@ok',
        unknown: 'drop-me',
      },
    })

    const res1 = await request(app).get('/api/unitags/address').query({ address: TEST_ADDRESS }).expect(200)
    expect(res1.body.metadata).toEqual({ twitter: '@ok' })

    await request(app).put('/api/unitags/username/mixed-meta/metadata').send({
      metadata: {
        avatar: 'https://example.com/avatar.png',
        description: 42,
        twitter: ['nope'],
        extra: { deep: true },
      },
    })

    const res2 = await request(app).get('/api/unitags/address').query({ address: TEST_ADDRESS }).expect(200)
    expect(res2.body.metadata).toEqual({ avatar: 'https://example.com/avatar.png' })
  })

  it('should return avatar-upload-url without legacy /web/token-logos/logo.png fallback', async () => {
    const temp = createTempPersistFilePath()
    createdTempDirs.push(temp.dir)
    const app = await loadUnitagsApp(temp.file)

    const res = await request(app)
      .get('/api/unitags/username/avatar-upload-url')
      .query({ username: 'localdev' })
      .expect(200)

    expect(res.body.success).toBe(true)
    expect(res.body.avatarUrl).toBe(
      '/web/raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2/logo.png',
    )
    expect(res.body.avatarUrl).not.toContain('/web/token-logos/logo.png')
  })
})

