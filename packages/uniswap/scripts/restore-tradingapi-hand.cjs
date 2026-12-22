/**
 * Copy committed Trading API hand files into __generated__/ (after openapi or alone).
 * Safe to run when openapi was skipped / cache-restored without hand files.
 */
const path = require('path')
const fs = require('fs')

const outputDir = path.resolve(__dirname, '../src/data/tradingApi/__generated__')
const handDir = path.resolve(__dirname, '../src/data/tradingApi/hand')
const HAND_FILES = ['initOpenAPI.ts', 'serviceWrapper.ts', 'initOpenAPI.smoke.test.ts']

if (!fs.existsSync(handDir)) {
  console.error('Missing', handDir)
  process.exit(1)
}
if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true })
}
for (const name of HAND_FILES) {
  const src = path.join(handDir, name)
  const dest = path.join(outputDir, name)
  if (!fs.existsSync(src)) {
    console.error('Missing hand file:', src)
    process.exit(1)
  }
  fs.copyFileSync(src, dest)
  console.log('Restored', name)
}
