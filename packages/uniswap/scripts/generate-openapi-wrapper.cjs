const path = require('path')
const fs = require('fs')
const { generate } = require('openapi-typescript-codegen')

const apiJsonPath = path.resolve(__dirname, '../src/data/tradingApi/api.json')
const outputDir = path.resolve(__dirname, '../src/data/tradingApi/__generated__')
const handDir = path.resolve(__dirname, '../src/data/tradingApi/hand')

/** Hand-maintained files that live next to codegen output but must survive openapi rimraf + stay in git. */
const HAND_FILES = ['initOpenAPI.ts', 'serviceWrapper.ts', 'initOpenAPI.smoke.test.ts']

function restoreHandFiles() {
  if (!fs.existsSync(handDir)) {
    console.error('Missing hand-maintained Trading API files at:', handDir)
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
    console.log('Restored hand file →', path.relative(path.resolve(__dirname, '..'), dest))
  }
}

async function run() {
  if (!fs.existsSync(apiJsonPath)) {
    console.error('Trading API schema not found at:', apiJsonPath)
    console.error('Run "yarn tradingapi:schema" first to download the schema.')
    process.exit(1)
  }

  let input
  try {
    const raw = fs.readFileSync(apiJsonPath, 'utf8')
    input = JSON.parse(raw)
  } catch (err) {
    console.error('Failed to read or parse api.json:', err.message)
    process.exit(1)
  }

  try {
    await generate({
      input,
      output: outputDir,
      httpClient: 'axios',
      useOptions: true,
      exportServices: true,
      exportModels: true,
    })
  } catch (err) {
    console.error('OpenAPI codegen failed:', err.message || err)
    if (err.stack) {
      console.error(err.stack)
    }
    process.exit(1)
  }

  // openapi-typescript-codegen clears __generated__; restore committed hand files.
  restoreHandFiles()
}

run()
