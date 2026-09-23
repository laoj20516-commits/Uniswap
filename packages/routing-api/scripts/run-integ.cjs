'use strict'

/**
 * Production local closed loop for routing-api integ:
 * 1) loadTestEnv (GQL → local backend when monorepo defaults say so)
 * 2) ensure Java on PATH (DynamoDB Local spawn)
 * 3) auto-start monorepo backend when GQL_URL / UNISWAP_ROUTING_API is localhost
 * 4) mocha integ (DynamoDB Local fixture + GraphQL / RPC / cache tests)
 * 5) tear down backend if we started it
 */
const path = require('path')
const { spawnSync } = require('child_process')

const pkgRoot = path.join(__dirname, '..')
require(path.join(pkgRoot, 'test', 'mocha', 'loadTestEnv.cjs'))
require(path.join(pkgRoot, 'test', 'mocha', 'ensureJavaOnPath.cjs'))

const { startBackendForE2eAsync, killBackendProcess } = require('./e2eBackendProcess.cjs')
const runMochaWithTsx = path.join(__dirname, 'run-mocha-with-tsx.cjs')

function isLocalUrl(raw) {
  const s = String(raw || '').trim()
  if (!s) return false
  try {
    const { URL } = require('url')
    const u = new URL(s.includes('://') ? s : `http://${s}`)
    const h = (u.hostname || '').toLowerCase()
    return h === 'localhost' || h === '127.0.0.1' || h === '::1'
  } catch {
    return false
  }
}

function shouldAutoStartBackendForInteg() {
  if (process.env.SKIP_INTEG_BACKEND_START === '1' || process.env.SKIP_INTEG_BACKEND_START === 'true') {
    return false
  }
  // GraphQL integ + any handler that hits local API need backend when GQL/ROUTING point local.
  return isLocalUrl(process.env.GQL_URL) || isLocalUrl(process.env.UNISWAP_ROUTING_API)
}

;(async function main() {
  let started = false
  let runEnv = { ...process.env }

  try {
    if (shouldAutoStartBackendForInteg()) {
      const r = await startBackendForE2eAsync(runEnv)
      runEnv = { ...r.resolvedEnv }
      started = r.started
      if (started) {
        runEnv.INTEG_BACKEND_AUTO_STARTED = '1'
        runEnv.E2E_BACKEND_AUTO_STARTED = '1'
        // Keep GraphQL integ on the same port we just bound.
        const port = String(runEnv.BACKEND_PORT || '4000')
        if (isLocalUrl(runEnv.GQL_URL) || !runEnv.GQL_URL) {
          runEnv.GQL_URL = `http://127.0.0.1:${port}/v1/graphql`
        }
        if (!runEnv.GQL_H_ORGN || isLocalUrl(runEnv.GQL_H_ORGN)) {
          runEnv.GQL_H_ORGN = `http://127.0.0.1:${port}`
        }
        process.stderr.write(`[integ] backend ready GQL_URL=${runEnv.GQL_URL}\n`)
      }
    } else {
      process.stderr.write('[integ] skip backend auto-start (remote GQL/ROUTING or SKIP_INTEG_BACKEND_START)\n')
    }

    const mochaArgs = [
      runMochaWithTsx,
      '-r',
      './test/mocha/mochaStdoutFlush.cjs',
      '-r',
      './test/mocha/loadTestEnv.cjs',
      '-r',
      './test/mocha/ensureJavaOnPath.cjs',
      '-r',
      './test/mocha/ensureDynamoDbLocal.cjs',
      '-r',
      './test/mocha/dynamoDBLocalFixture.ts',
      '-r',
      './test/mocha/integSinonHooks.ts',
      'test/mocha/integ',
      '--recursive',
      '--extension',
      '.test.ts',
      '--timeout',
      '120000',
    ]

    const result = spawnSync(process.execPath, mochaArgs, {
      cwd: pkgRoot,
      env: runEnv,
      stdio: 'inherit',
    })

    if (started) {
      killBackendProcess()
    }

    if (result.error) {
      process.stderr.write(`${result.error.message}\n`)
      process.exit(1)
    }
    process.exit(result.status === null ? 1 : result.status)
  } catch (e) {
    if (started) {
      killBackendProcess()
    }
    process.stderr.write(`[integ] ${e && e.message ? e.message : e}\n`)
    process.exit(1)
  }
})()
