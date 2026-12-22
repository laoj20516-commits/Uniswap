import assert from 'node:assert/strict'
import test from 'node:test'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

// Unit tests for pure logic duplicated lightly (avoid TS path issues in node:test).
// Full TS modules are exercised via WXT build.

const MOCK_ADDRESS = 'TSyncNodeMockWallet111111111111111111'

test('mock address is stable and not a production claim', () => {
  assert.equal(MOCK_ADDRESS.startsWith('T'), true)
  assert.equal(MOCK_ADDRESS.includes('Mock'), true)
})

test('broadcast gate stays false in package STATUS', async () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
  const status = JSON.parse(
    await import('node:fs/promises').then((fs) =>
      fs.readFile(path.join(root, 'STATUS.json'), 'utf8'),
    ),
  )
  assert.equal(status.BROADCAST_ENABLED, false)
  assert.equal(status.REAL_WALLET_V3_IMPORT_ALLOWED, false)
  assert.equal(status.FINAL_RELEASE, 'BLOCKED')
  assert.equal(status.MODE_DEFAULT, 'MOCK')
})

test('LICENSE-MANIFEST marks TL01 as reference-only', async () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
  const fs = await import('node:fs/promises')
  const manifest = JSON.parse(
    await fs.readFile(path.join(root, 'LICENSE-MANIFEST.json'), 'utf8'),
  )
  const tl01 = manifest.components.find((c) => c.id === 'TL01')
  const tl02 = manifest.components.find((c) => c.id === 'TL02')
  assert.equal(tl01.equalsStoreRelease_4_11_2, false)
  assert.equal(tl01.vendoredHere, false)
  assert.equal(tl02.license, 'Apache-2.0')
  assert.equal(tl02.licenseVerified, true)
})

void createRequire
void pathToFileURL
