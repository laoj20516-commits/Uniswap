#!/usr/bin/env node
/**
 * Dev startup: warn when `apps/web/public/web` token logo mirror is missing canary files.
 * Wired from `prestart` and `scripts/start-full-stack.js` (yarn dev).
 */
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const {
  assessTokenLogoMirrorHealth,
  resolveAppsWebPublicWebDir,
  shouldSkipTokenLogoMirrorCheck,
  warnIfTokenLogoMirrorIncomplete,
} = require('../src/setupProxy.utils.js')

const env = process.env

if (shouldSkipTokenLogoMirrorCheck(env)) {
  process.exit(0)
}

const publicWebRoot = resolveAppsWebPublicWebDir()
const { complete } = assessTokenLogoMirrorHealth(publicWebRoot)

if (complete) {
  console.log(`[check:token-logo-mirror] OK — canary files present under ${publicWebRoot}`)
  process.exit(0)
}

warnIfTokenLogoMirrorIncomplete(env)
process.exit(1)
