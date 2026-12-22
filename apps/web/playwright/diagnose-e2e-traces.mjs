#!/usr/bin/env node
/**
 * Read aggregated E2E trace/issue buffers from dev proxy `GET /__dev/e2e-traces`.
 *
 * Requires frontend started with PLAYWRIGHT_E2E=1 (playwright:e2e:frontend).
 */
const FRONTEND = (process.env.REACT_APP_DOMAIN || process.env.DOMAIN || 'http://127.0.0.1:3000').replace(/\/$/, '')

async function main() {
  const url = `${FRONTEND}/__dev/e2e-traces`
  const response = await fetch(url)
  const body = await response.json()
  console.log(`GET ${url} → ${response.status}`)
  console.log(JSON.stringify(body, null, 2))
  if (!response.ok) {
    process.exit(1)
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
