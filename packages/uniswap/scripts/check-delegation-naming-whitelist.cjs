'use strict'

const fs = require('fs')
const path = require('path')

const repoRoot = path.resolve(__dirname, '../../..')
const whitelistPath = path.resolve(
  __dirname,
  '../src/features/smartWallet/delegation/namingWhitelist.ts',
)

function fail(message) {
  process.stderr.write(`[delegation-naming-whitelist] ${message}\n`)
  process.exit(1)
}

function parseDoNotRenameRules(content) {
  const blockMatch = content.match(
    /export const DELEGATION_DO_NOT_RENAME_FIELDS:[\s\S]*?=\s*\[([\s\S]*?)\]\s*as const/,
  )
  if (!blockMatch) {
    fail('Cannot find DELEGATION_DO_NOT_RENAME_FIELDS in namingWhitelist.ts')
  }

  const block = blockMatch[1]
  const objectMatches = [...block.matchAll(/\{([\s\S]*?)\}/g)]
  return objectMatches
    .map((match) => {
      const body = match[1]
      const fieldMatch = body.match(/field:\s*'([^']+)'/)
      const ruleMatch = body.match(/rule:\s*'([^']+)'/)
      const sourceMatch = body.match(/sourceOfTruth:\s*'([^']+)'/)
      return {
        field: fieldMatch?.[1],
        rule: ruleMatch?.[1],
        sourceOfTruth: sourceMatch?.[1],
      }
    })
    .filter((rule) => rule.field && rule.rule === 'do-not-rename')
}

function parseSourcePath(sourceOfTruth) {
  if (!sourceOfTruth) {
    return null
  }
  const [sourcePath] = sourceOfTruth.split('::').map((part) => part.trim())
  return sourcePath || null
}

function main() {
  if (!fs.existsSync(whitelistPath)) {
    fail(`Whitelist file not found: ${whitelistPath}`)
  }
  const whitelistContent = fs.readFileSync(whitelistPath, 'utf8')
  const doNotRenameRules = parseDoNotRenameRules(whitelistContent)

  if (doNotRenameRules.length === 0) {
    fail('No do-not-rename rules found; cannot enforce whitelist')
  }

  const violations = []

  for (const rule of doNotRenameRules) {
    const sourcePath = parseSourcePath(rule.sourceOfTruth)
    if (!sourcePath) {
      violations.push(
        `Rule "${rule.field}" is missing sourceOfTruth path. Add sourceOfTruth to enforce checks.`,
      )
      continue
    }

    const absolutePath = path.resolve(repoRoot, sourcePath)
    if (!fs.existsSync(absolutePath)) {
      violations.push(`sourceOfTruth file missing for "${rule.field}": ${sourcePath}`)
      continue
    }

    const fileContent = fs.readFileSync(absolutePath, 'utf8')
    if (!fileContent.includes(rule.field)) {
      violations.push(
        `Protected field "${rule.field}" not found in ${sourcePath}. This likely renamed an external-contract field.`,
      )
    }
  }

  if (violations.length > 0) {
    fail(`Validation failed:\n- ${violations.join('\n- ')}`)
  }

  process.stdout.write(
    `[delegation-naming-whitelist] OK (${doNotRenameRules.length} do-not-rename rules validated)\n`,
  )
}

main()

