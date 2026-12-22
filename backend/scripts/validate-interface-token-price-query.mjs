#!/usr/bin/env node
/**
 * Back-compat entry: runs manifest-driven `validate-interface-proxied-operations.mjs`.
 * Prefer: `yarn workspace backend validate-interface-proxied-operations`
 */
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const target = path.join(__dirname, 'validate-interface-proxied-operations.mjs')
const r = spawnSync(process.execPath, [target], { stdio: 'inherit' })
process.exit(r.status === 0 ? 0 : r.status ?? 1)
