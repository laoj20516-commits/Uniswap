#!/usr/bin/env node
/**
 * Creates `packages/smart-order-router/.env` from `.env.example` if `.env` is missing.
 * Does not overwrite an existing `.env`.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const envPath = path.join(root, '.env')
const examplePath = path.join(root, '.env.example')

if (!fs.existsSync(examplePath)) {
  console.error('[setup-env] Missing .env.example')
  process.exit(1)
}

if (fs.existsSync(envPath)) {
  console.log('[setup-env] .env already exists; not overwriting.')
  process.exit(0)
}

fs.copyFileSync(examplePath, envPath)
console.log('[setup-env] Created .env from .env.example')
