import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)
const rootDir = join(__dirname, '..')

// Read both files
const frontendPath = join(rootDir, 'packages/uniswap/src/features/gating/flags.ts')
const backendPath = join(rootDir, 'backend/src/routes/gatingFlags.ts')

console.log('🔍 Comparing feature flag definitions...\n')

try {
  const frontendContent = readFileSync(frontendPath, 'utf-8')
  const backendContent = readFileSync(backendPath, 'utf-8')

  // Extract enum values - more robust parsing
  const extractEnumValues = (content) => {
    const enumMatch = content.match(/export enum FeatureFlags \{([\s\S]*?)\}/)
    if (!enumMatch) return []

    const enumBody = enumMatch[1]
    const values = []
    const lines = enumBody.split('\n')

    for (const line of lines) {
      const trimmed = line.trim()
      // Skip comments and empty lines
      if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')) {
        continue
      }
      // Extract enum value name (before comma or end of line)
      const match = trimmed.match(/^(\w+)(?:,|\s*$)/)
      if (match) {
        values.push(match[1])
      }
    }

    return values
  }

  // Extract map entries - improved regex
  const extractMapEntries = (content, mapName) => {
    // Match the entire map definition
    const mapRegex = new RegExp(
      `export const ${mapName}\\s*=\\s*new Map<FeatureFlags,\\s*string>\\s*\\(\\s*\\[([\\s\\S]*?)\\]\\s*\\)`,
      'm'
    )
    const mapMatch = content.match(mapRegex)
    if (!mapMatch) {
      console.log(`   ⚠️  Could not find ${mapName} in content`)
      return []
    }

    const mapBody = mapMatch[1]
    const entries = []

    // Match [FeatureFlags.FlagName, 'string_value'] patterns
    const entryRegex = /\[FeatureFlags\.(\w+),\s*['"]([^'"]+)['"]\]/g
    let match
    while ((match = entryRegex.exec(mapBody)) !== null) {
      entries.push({ flag: match[1], name: match[2] })
    }

    return entries
  }

  // Compare enums
  const frontendEnum = extractEnumValues(frontendContent)
  const backendEnum = extractEnumValues(backendContent)

  console.log('📋 Enum Comparison:')
  console.log(`   Frontend: ${frontendEnum.length} flags`)
  console.log(`   Backend:  ${backendEnum.length} flags`)

  const frontendSet = new Set(frontendEnum)
  const backendSet = new Set(backendEnum)

  const missingInBackend = frontendEnum.filter(f => !backendSet.has(f))
  const extraInBackend = backendEnum.filter(f => !frontendSet.has(f))

  if (missingInBackend.length > 0) {
    console.log(`\n❌ Missing in Backend (${missingInBackend.length}):`)
    missingInBackend.forEach(f => console.log(`   - ${f}`))
  }

  if (extraInBackend.length > 0) {
    console.log(`\n⚠️  Extra in Backend (${extraInBackend.length}):`)
    extraInBackend.forEach(f => console.log(`   - ${f}`))
  }

  if (missingInBackend.length === 0 && extraInBackend.length === 0) {
    console.log('   ✅ Enums match perfectly!')
  }

  // Compare maps
  const maps = ['SHARED_FEATURE_FLAG_NAMES', 'WEB_FEATURE_FLAG_NAMES', 'WALLET_FEATURE_FLAG_NAMES']
  let allMapsMatch = true

  for (const mapName of maps) {
    console.log(`\n📊 ${mapName} Comparison:`)

    const frontendMap = extractMapEntries(frontendContent, mapName)
    const backendMap = extractMapEntries(backendContent, mapName)

    console.log(`   Frontend: ${frontendMap.length} entries`)
    console.log(`   Backend:  ${backendMap.length} entries`)

    if (frontendMap.length === 0 && backendMap.length === 0) {
      console.log('   ⚠️  No entries found in either file')
      continue
    }

    const frontendMapObj = Object.fromEntries(frontendMap.map(e => [e.flag, e.name]))
    const backendMapObj = Object.fromEntries(backendMap.map(e => [e.flag, e.name]))

    const frontendFlags = new Set(frontendMap.map(e => e.flag))
    const backendFlags = new Set(backendMap.map(e => e.flag))

    const missingFlags = [...frontendFlags].filter(f => !backendFlags.has(f))
    const extraFlags = [...backendFlags].filter(f => !frontendFlags.has(f))
    const mismatchedNames = [...frontendFlags]
      .filter(f => backendFlags.has(f) && frontendMapObj[f] !== backendMapObj[f])

    if (missingFlags.length > 0) {
      console.log(`   ❌ Missing flags (${missingFlags.length}):`)
      missingFlags.forEach(f => console.log(`      - ${f} -> "${frontendMapObj[f]}"`))
      allMapsMatch = false
    }

    if (extraFlags.length > 0) {
      console.log(`   ⚠️  Extra flags (${extraFlags.length}):`)
      extraFlags.forEach(f => console.log(`      - ${f} -> "${backendMapObj[f]}"`))
      allMapsMatch = false
    }

    if (mismatchedNames.length > 0) {
      console.log(`   ❌ Mismatched names (${mismatchedNames.length}):`)
      mismatchedNames.forEach(f => {
        console.log(`      - ${f}:`)
        console.log(`        Frontend: "${frontendMapObj[f]}"`)
        console.log(`        Backend:  "${backendMapObj[f]}"`)
      })
      allMapsMatch = false
    }

    if (missingFlags.length === 0 && extraFlags.length === 0 && mismatchedNames.length === 0) {
      console.log('   ✅ Map entries match perfectly!')
    }
  }

  // Check FeatureFlagClient enum
  console.log('\n🔧 FeatureFlagClient Enum:')
  const frontendClientMatch = frontendContent.match(/export enum FeatureFlagClient \{([\s\S]*?)\}/)
  const backendClientMatch = backendContent.match(/export enum FeatureFlagClient \{([\s\S]*?)\}/)

  if (frontendClientMatch && backendClientMatch) {
    const frontendClient = frontendClientMatch[1].trim().replace(/\s+/g, ' ')
    const backendClient = backendClientMatch[1].trim().replace(/\s+/g, ' ')

    if (frontendClient === backendClient) {
      console.log('   ✅ FeatureFlagClient enums match!')
    } else {
      console.log('   ❌ FeatureFlagClient enums differ:')
      console.log(`   Frontend: ${frontendClient}`)
      console.log(`   Backend:  ${backendClient}`)
      allMapsMatch = false
    }
  } else {
    console.log('   ⚠️  Could not find FeatureFlagClient enum in one or both files')
    allMapsMatch = false
  }

  // Final summary
  console.log('\n' + '='.repeat(60))
  if (missingInBackend.length === 0 && extraInBackend.length === 0 && allMapsMatch) {
    console.log('✨ All mappings are perfectly consistent! ✨')
  } else {
    console.log('⚠️  Some inconsistencies found. Please review above.')
  }
  console.log('='.repeat(60))

} catch (error) {
  console.error('❌ Error comparing files:', error.message)
  console.error(error.stack)
  process.exit(1)
}
