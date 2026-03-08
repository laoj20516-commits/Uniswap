#!/usr/bin/env node

/**
 * Compare frontend and backend dynamic configs
 * Ensures consistency between:
 * - packages/uniswap/src/features/gating/configs.ts (frontend)
 * - backend/src/routes/gatingConfigs.ts (backend)
 */

import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)
const rootDir = join(__dirname, '..')

// Read frontend configs.ts
const frontendConfigsPath = join(rootDir, 'packages/uniswap/src/features/gating/configs.ts')
const frontendConfigsContent = readFileSync(frontendConfigsPath, 'utf-8')

// Read backend gatingConfigs.ts
const backendConfigsPath = join(rootDir, 'backend/src/routes/gatingConfigs.ts')
const backendConfigsContent = readFileSync(backendConfigsPath, 'utf-8')

// Extract DynamicConfigs enum from frontend
const frontendEnumMatch = frontendConfigsContent.match(/export enum DynamicConfigs \{([\s\S]*?)\}/)
if (!frontendEnumMatch) {
  console.error('❌ Could not find DynamicConfigs enum in frontend configs.ts')
  process.exit(1)
}

// Extract DynamicConfigs enum from backend
const backendEnumMatch = backendConfigsContent.match(/export enum DynamicConfigs \{([\s\S]*?)\}/)
if (!backendEnumMatch) {
  console.error('❌ Could not find DynamicConfigs enum in backend gatingConfigs.ts')
  process.exit(1)
}

// Parse enum entries
function parseEnumEntries(enumContent) {
  const entries = new Map()
  const lines = enumContent.split('\n')

  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('//')) continue

    // Match: Key = 'value',
    const match = trimmed.match(/(\w+)\s*=\s*['"]([^'"]+)['"]/)
    if (match) {
      const [, key, value] = match
      entries.set(key, value)
    }
  }

  return entries
}

const frontendEntries = parseEnumEntries(frontendEnumMatch[1])
const backendEntries = parseEnumEntries(backendEnumMatch[1])

// Compare
let hasErrors = false
const errors = []

// Check all frontend entries exist in backend
for (const [key, value] of frontendEntries) {
  if (!backendEntries.has(key)) {
    errors.push(`❌ Frontend has ${key} = '${value}' but backend is missing it`)
    hasErrors = true
  } else if (backendEntries.get(key) !== value) {
    errors.push(`❌ Mismatch: Frontend ${key} = '${value}' but backend ${key} = '${backendEntries.get(key)}'`)
    hasErrors = true
  }
}

// Check all backend entries exist in frontend
for (const [key, value] of backendEntries) {
  if (!frontendEntries.has(key)) {
    errors.push(`❌ Backend has ${key} = '${value}' but frontend is missing it`)
    hasErrors = true
  }
}

// Report results
if (hasErrors) {
  console.error('\n❌ Dynamic Configs Mismatch Found!\n')
  for (const error of errors) {
    console.error(error)
  }
  console.error('\n')
  process.exit(1)
} else {
  console.log('✅ Frontend and backend dynamic configs are consistent!')
  console.log(`   Found ${frontendEntries.size} config entries`)
  process.exit(0)
}

