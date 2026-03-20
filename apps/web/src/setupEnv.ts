/**
 * Load .env.defaults before any other test setup so Jest tests use the same config as local dev.
 * Must be imported first in setupTests.ts (override: false so CI or env can still override).
 */
import path from 'path'
import dotenv from 'dotenv'

const repoRoot = path.resolve(__dirname, '..', '..', '..')
dotenv.config({ path: path.join(repoRoot, '.env.defaults'), override: false })
