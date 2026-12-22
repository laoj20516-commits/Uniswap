import fs from 'node:fs'
import path from 'node:path'

const STORAGE_UTIL_PATH = path.join(
  __dirname,
  '../../../../node_modules/@reown/appkit-controllers/dist/esm/src/utils/StorageUtil.js',
)

/**
 * Locks the Yarn patch on `@reown/appkit-controllers` StorageUtil — replaces devConsoleNoiseFilters console.info filtering.
 */
describe('@reown/appkit-controllers StorageUtil patch', () => {
  it('should treat missing preferred account types as unset without console.info', () => {
    const source = fs.readFileSync(STORAGE_UTIL_PATH, 'utf8')

    expect(source).toContain("if (result == null || result === '')")
    expect(source).not.toContain("console.info('Unable to get preferred account types')")
    expect(source).not.toContain("console.info('Unable to set preferred account types'")
  })
})
