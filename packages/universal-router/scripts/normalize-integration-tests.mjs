/**
 * Align integration tests with Uniswap universal-router + monorepo Hardhat conventions:
 * - No `.ts` import extensions
 * - `import { ethers } from 'hardhat'` (v3-periphery / ESM-safe; UR official uses `const { ethers } = hre` under CJS)
 * - `SignerWithAddress` from `@nomiclabs/hardhat-ethers/signers`
 */
import fs from 'fs'
import path from 'path'

const packageRoot = path.join(import.meta.dirname, '..')
const testRoot = path.join(packageRoot, 'test')

function walk(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name)
    if (fs.statSync(p).isDirectory()) walk(p, out)
    else if (p.endsWith('.ts')) out.push(p)
  }
  return out
}

function stripTsExtensions(source) {
  return source.replace(/(from\s+['"])([^'"]+)\.ts(['"])/g, '$1$2$3')
}

function ensureSignerImport(source) {
  if (!source.includes('SignerWithAddress')) return source
  if (source.includes('@nomiclabs/hardhat-ethers/signers')) return source
  const importLine =
    "import type { SignerWithAddress } from '@nomiclabs/hardhat-ethers/signers'\n"
  const ethersFromHardhat = source.indexOf("import { ethers } from 'hardhat'")
  if (ethersFromHardhat >= 0) {
    const lineEnd = source.indexOf('\n', ethersFromHardhat) + 1
    return source.slice(0, lineEnd) + importLine + source.slice(lineEnd)
  }
  return importLine + source
}

function ensureEthersFromHardhat(source) {
  if (source.includes("from 'ethers'") || source.includes('from "ethers"')) return source
  if (!/\bethers\b/.test(source)) return source
  if (source.includes("import { ethers } from 'hardhat'")) {
    return source
      .replace(/import hre from 'hardhat'\r?\nconst \{ ethers \} = hre\r?\n/g, "import hre from 'hardhat'\nimport { ethers } from 'hardhat'\n")
      .replace(/const \{ ethers \} = hre\r?\n/g, '')
  }

  let next = source.replace(/import hre from 'hardhat'\r?\nconst \{ ethers \} = hre\r?\n/g, '')
  next = next.replace(/const \{ ethers \} = hre\r?\n/g, '')

  if (next.includes("import { ethers } from 'hardhat'")) return next

  if (next.includes("import hre from 'hardhat'")) {
    const lineEnd = next.indexOf('\n', next.indexOf("import hre from 'hardhat'")) + 1
    return (
      next.slice(0, lineEnd) +
      "import { ethers } from 'hardhat'\n" +
      next.slice(lineEnd)
    )
  }
  return "import { ethers } from 'hardhat'\n" + next
}

function transformFile(source) {
  let next = stripTsExtensions(source)
  next = next.replace(/\bHardhatSigner\b/g, 'SignerWithAddress')
  next = next.replace(
    /import\s*\{[^}]*\}\s*from\s*['"][^'"]*hardhatContext['"]\s*\n/g,
    '',
  )
  next = next.replace(/export\s+type\s*\{\s*HardhatSigner\s*\}\s*\n/g, '')
  next = ensureEthersFromHardhat(next)
  next = ensureSignerImport(next)
  return next
}

const files = walk(testRoot)
let changed = 0
for (const file of files) {
  const before = fs.readFileSync(file, 'utf8')
  const after = transformFile(before)
  if (after !== before) {
    fs.writeFileSync(file, after.replace(/^\uFEFF/, ''), 'utf8')
    changed++
  }
}

console.log(`normalized ${changed} test file(s)`)
