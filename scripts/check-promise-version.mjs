#!/usr/bin/env node
/**
 * Cross-platform replacement for check-promise-version.sh.
 * Ensures workspace `promise` matches React Native's dependency (Datadog polyfill parity).
 *
 * Run from the package dir that declares `promise` (e.g. packages/utilities):
 *   node ../../scripts/check-promise-version.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const callerDir = process.cwd()

function readPackageJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'))
}

function getPromiseVersion(pkg) {
  return pkg.dependencies?.promise ?? pkg.devDependencies?.promise ?? null
}

/** Strip yarn patch:/npm: prefixes to the semver React Native lists (e.g. "8.3.0"). */
function normalizePromiseVersion(raw) {
  if (typeof raw !== 'string' || raw.length === 0) {
    return null
  }
  const match = raw.match(/(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/)
  return match?.[1] ?? null
}

const projectPkgPath = path.join(callerDir, 'package.json')
if (!fs.existsSync(projectPkgPath)) {
  console.error(`Error: package.json not found in ${callerDir}`)
  process.exit(1)
}

const projectPromiseRaw = getPromiseVersion(readPackageJson(projectPkgPath))
const projectPromiseVersion = normalizePromiseVersion(projectPromiseRaw)
if (!projectPromiseVersion) {
  console.error("Error: 'promise' is not listed in your package's dependencies or devDependencies.")
  process.exit(1)
}

let reactNativePkgPath
try {
  reactNativePkgPath = require.resolve('react-native/package.json', {
    paths: [callerDir, path.join(scriptDir, '..')],
  })
} catch {
  console.error("Error: react-native package not found. Make sure it's installed.")
  process.exit(1)
}

const rnPromiseRaw = getPromiseVersion(readPackageJson(reactNativePkgPath))
const reactNativePromiseVersion = normalizePromiseVersion(rnPromiseRaw)
if (!reactNativePromiseVersion) {
  console.error("Error: 'promise' is not listed in react-native's dependencies.")
  process.exit(1)
}

if (projectPromiseVersion !== reactNativePromiseVersion) {
  console.error(
    `Error: your package uses promise@${projectPromiseVersion}, but React Native uses promise@${reactNativePromiseVersion}. Set 'promise' version to '${reactNativePromiseVersion}' in package.json to fix this error.`,
  )
  process.exit(1)
}

process.exit(0)
