#!/usr/bin/env node
/**
 * Prints Tamagui vs legacy styling footprint under apps/web/src.
 * Pure Node (fs walk + scan); no `rg` on PATH required.
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const srcRoot = path.join(__dirname, '..', 'src')

/** @param {string} dir */
function* walkTsFiles(dir) {
  let entries
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const e of entries) {
    const full = path.join(dir, e.name)
    if (e.isDirectory()) {
      yield* walkTsFiles(full)
    } else if (/\.(ts|tsx)$/.test(e.name)) {
      yield full
    }
  }
}

/** Matches typical import lines for ui barrel / tamagui package. */
const RE_UI_OR_TAMAGUI_IMPORT = /from\s+['"]ui\/src|from\s+['"]tamagui/

/**
 * @param {string} content
 */
function fileMatchesTamaguiSurface(content) {
  return RE_UI_OR_TAMAGUI_IMPORT.test(content)
}

/**
 * @param {string} content
 */
function fileMatchesLegacyStyled(content) {
  return content.includes('lib/styled-components')
}

let totalSrc = 0
let legacyStyled = 0
let tamaguiSurface = 0
/** Mutually exclusive buckets (each file counted once). */
let onlyLegacy = 0
let onlyTamagui = 0
let bothStacks = 0
let neither = 0

for (const file of walkTsFiles(srcRoot)) {
  totalSrc++
  const content = fs.readFileSync(file, 'utf8')
  const legacy = fileMatchesLegacyStyled(content)
  const tamagui = fileMatchesTamaguiSurface(content)
  if (legacy) {
    legacyStyled++
  }
  if (tamagui) {
    tamaguiSurface++
  }
  if (legacy && tamagui) {
    bothStacks++
  } else if (legacy) {
    onlyLegacy++
  } else if (tamagui) {
    onlyTamagui++
  } else {
    neither++
  }
}

console.log('apps/web/src Tamagui migration')
console.log('')
console.log('Overlap counts (a file can appear in both rows)')
console.log(`  lib/styled-components files: ${legacyStyled}`)
console.log(`  ui/src | tamagui files:       ${tamaguiSurface}`)
console.log(`  total .ts/.tsx files:         ${totalSrc}`)
console.log('')
console.log('Breakdown (mutually exclusive)')
console.log(`  only lib/styled-components:  ${onlyLegacy}`)
console.log(`  only ui/src | tamagui:        ${onlyTamagui}`)
console.log(`  both in same file:            ${bothStacks}`)
console.log(`  neither:                      ${neither}`)
console.log(
  `  (checksum ${onlyLegacy + onlyTamagui + bothStacks + neither} === total ${totalSrc} ${onlyLegacy + onlyTamagui + bothStacks + neither === totalSrc ? 'ok' : 'MISMATCH'})`,
)
