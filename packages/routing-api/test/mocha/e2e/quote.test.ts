require('../loadTestEnv.cjs')

function missingE2eEnv(): string[] {
  const keys = ['UNISWAP_ROUTING_API', 'ARCHIVE_NODE_RPC', 'UNICORN_SECRET'] as const
  return keys.filter((k) => !process.env[k] || String(process.env[k]).trim() === '')
}

const missing = missingE2eEnv()
const e2eReady = missing.length === 0

if (e2eReady) {
  require('./quote.full')
} else {
  describe('E2E quote (quote.full.test)', function () {
    it('skipped — incomplete env for quote.full (local backend + archive RPC + UNICORN_SECRET)', function () {
      // eslint-disable-next-line no-console
      console.warn(
        `[E2E] Missing or empty: ${missing.join(', ')}. Set in packages/routing-api/.env or monorepo .env.defaults.\n` +
          `  UNISWAP_ROUTING_API — e.g. http://127.0.0.1:4000/api/ (trailing slash; backend must be running)\n` +
          `  ARCHIVE_NODE_RPC — mainnet archive JSON-RPC for fork/simulation\n` +
          `  UNICORN_SECRET — or yarn test:e2e:auto (UNICORN_SYNC_AWS) if you use AWS CLI secrets`
      )
      this.skip()
    })
  })
}
