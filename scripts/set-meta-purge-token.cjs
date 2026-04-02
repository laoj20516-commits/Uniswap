#!/usr/bin/env node
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

const repoRoot = path.resolve(__dirname, '..')
const envDefaultsPath = path.join(repoRoot, '.env.defaults')

function generateToken() {
  return crypto.randomBytes(32).toString('base64url')
}

function upsertEnvVar(content, key, value) {
  const line = `${key}=${value}`
  const pattern = new RegExp(`^${key}=.*$`, 'm')
  if (pattern.test(content)) {
    return content.replace(pattern, line)
  }
  const suffix = content.endsWith('\n') ? '' : '\n'
  return `${content}${suffix}${line}\n`
}

if (!fs.existsSync(envDefaultsPath)) {
  console.error(`[meta-purge-token] .env.defaults not found: ${envDefaultsPath}`)
  process.exit(1)
}

const token = generateToken()
const original = fs.readFileSync(envDefaultsPath, 'utf8')
const updated = upsertEnvVar(original, 'META_PURGE_TOKEN', token)
fs.writeFileSync(envDefaultsPath, updated, 'utf8')

console.log('[meta-purge-token] META_PURGE_TOKEN updated in .env.defaults')
console.log(`[meta-purge-token] token=${token}`)
