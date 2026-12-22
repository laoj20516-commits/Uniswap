'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')

test('E2E_OFFICIAL_FRONTEND_READY_LINE matches reporter format', async () => {
  const flow = await import('./e2e-official-stack-flow.mjs')
  assert.equal(flow.E2E_OFFICIAL_FRONTEND_READY_LINE, '[Frontend] stack readiness OK')
})

test('printOfficialWarmStackNotReady includes official Terminal 1/2 commands', async () => {
  const flow = await import('./e2e-official-stack-flow.mjs')
  /** @type {string[]} */
  const lines = []
  flow.printOfficialWarmStackNotReady('http://localhost:3000/__dev/e2e-ready', {
    stream: { error: (line) => lines.push(String(line)) },
  })
  const text = lines.join('\n')
  assert.match(text, /playwright:e2e:stack/)
  assert.match(text, /playwright:preflight:stack/)
  assert.match(text, /\[Frontend\] stack readiness OK/)
  assert.match(text, /10 min/)
  assert.doesNotMatch(text, /PLAYWRIGHT_WEBSERVER_FRONTEND_TIMEOUT/)
})

test('printOfficialWaitReadyTimeout does not suggest inflating default timeout', async () => {
  const flow = await import('./e2e-official-stack-flow.mjs')
  /** @type {string[]} */
  const lines = []
  flow.printOfficialWaitReadyTimeout('http://localhost:3000/__dev/e2e-ready', 600_000, {
    stream: { error: (line) => lines.push(String(line)) },
    showOverrideHint: true,
  })
  const text = lines.join('\n')
  assert.match(text, /do not inflate/)
  assert.match(text, /PLAYWRIGHT_E2E_STACK_WAIT_READY_MS/)
})

test('E2E_OFFICIAL_PREFLIGHT_PROBE_MS covers e2e-ready handler worst case', async () => {
  const flow = await import('./e2e-official-stack-flow.mjs')
  const urls = await import('./resolve-e2e-urls.mjs')
  const { DEV_E2E_READY_UPSTREAM_FETCH_TIMEOUT_MS } = require('../src/setupProxy.utils.js')
  const handlerWorstCaseMs = 3 * DEV_E2E_READY_UPSTREAM_FETCH_TIMEOUT_MS
  assert.ok(
    urls.E2E_PROBE_HTTP_ATTEMPT_TIMEOUT_MS > handlerWorstCaseMs,
    `attempt timeout ${urls.E2E_PROBE_HTTP_ATTEMPT_TIMEOUT_MS} must exceed handler worst case ${handlerWorstCaseMs}`,
  )
  assert.ok(
    flow.E2E_OFFICIAL_PREFLIGHT_PROBE_MS >= urls.E2E_PROBE_HTTP_ATTEMPT_TIMEOUT_MS,
    'preflight budget must allow at least one full e2e-ready attempt',
  )
  assert.equal(flow.E2E_OFFICIAL_PREFLIGHT_PROBE_MS, 30_000)
})

test('buildOfficialFailureDiagnoseCommands includes stack closed loop', async () => {
  const flow = await import('./e2e-official-stack-flow.mjs')
  const commands = flow.buildOfficialFailureDiagnoseCommands('/tmp/trace.zip')
  assert.ok(commands.some((c) => c.includes('diagnose:trace-failure')))
  assert.ok(commands.some((c) => c.includes('preflight:stack')))
  assert.ok(commands.some((c) => c.includes('playwright:e2e:stack')))
  assert.ok(commands.some((c) => c.includes('diagnose:stack')))
})
