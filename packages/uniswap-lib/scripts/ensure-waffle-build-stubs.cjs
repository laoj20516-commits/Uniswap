/**
 * Waffle writes real artifacts to `build/` during `yarn compile` / `pretest`.
 * That directory is gitignored, so editors often see missing JSON modules.
 * Create minimal stubs only when a file is absent so TypeScript can resolve imports;
 * `precompile` removes `build/` before a real compile, so tests still get fresh output.
 */
const fs = require('fs')
const path = require('path')

const buildDir = path.join(__dirname, '..', 'build')
const artifactNames = [
  'AddressStringUtilTest.json',
  'BabylonianTest.json',
  'BitMathTest.json',
  'FixedPointTest.json',
  'FullMathTest.json',
  'SafeERC20NamerTest.json',
  'NamerTestFakeCompliantERC20.json',
  'NamerTestFakeNoncompliantERC20.json',
  'NamerTestFakeOptionalERC20.json',
  'TransferHelperTest.json',
  'TransferHelperTestFakeFallback.json',
  'TransferHelperTestFakeERC20Noncompliant.json',
  'TransferHelperTestFakeERC20Compliant.json',
]

const stubBody = JSON.stringify({ abi: [], bytecode: '0x' }, null, 0)

fs.mkdirSync(buildDir, { recursive: true })
for (const name of artifactNames) {
  const filePath = path.join(buildDir, name)
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, stubBody + '\n', 'utf8')
  }
}
