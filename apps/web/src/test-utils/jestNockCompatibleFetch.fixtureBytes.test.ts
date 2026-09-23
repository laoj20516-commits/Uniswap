import fs from 'node:fs'
import path from 'node:path'
import {
  readRiveWasmFixture,
  registerLocalhostRiveWasmNock,
  registerLocalhostVehiclesSampleRiveNock,
} from 'test-utils/riveIntegrationTestEnv'

describe('jestNockCompatibleFetch binary body (vehicles-sample.riv)', () => {
  beforeEach(() => {
    registerLocalhostVehiclesSampleRiveNock(20)
  })

  it('fetch().arrayBuffer() matches fixture bytes on disk', async () => {
    const disk = fs.readFileSync(path.join(__dirname, 'fixtures', 'vehicles-sample.riv'))
    const res = await fetch('http://localhost/__fixture__/vehicles-sample.riv')
    expect(res.ok).toBe(true)
    const ab = await res.arrayBuffer()
    expect(ab.byteLength).toBe(disk.length)
    expect(Buffer.from(new Uint8Array(ab, 0, 4)).toString('ascii')).toBe('RIVE')
    expect(Buffer.compare(Buffer.from(ab), disk)).toBe(0)
  })
})

describe('jestNockCompatibleFetch binary body (rive.wasm)', () => {
  beforeEach(() => {
    registerLocalhostRiveWasmNock(20)
  })

  it('fetch().arrayBuffer() matches fixture bytes on disk', async () => {
    const disk = readRiveWasmFixture()
    const res = await fetch('http://localhost/__fixture__/rive.wasm')
    expect(res.ok).toBe(true)
    const ab = await res.arrayBuffer()
    expect(ab.byteLength).toBe(disk.length)
    // WebAssembly binary magic: \0asm
    expect(Buffer.from(new Uint8Array(ab, 0, 4)).toString('hex')).toBe('0061736d')
    expect(Buffer.compare(Buffer.from(ab), disk)).toBe(0)
  })
})
