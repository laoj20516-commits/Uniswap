require('../loadTestEnv.cjs')

const e2eReady =
  Boolean(process.env.UNISWAP_ROUTING_API && process.env.ARCHIVE_NODE_RPC && process.env.UNICORN_SECRET)

if (e2eReady) {
  require('./quote.full')
} else {
  describe('E2E quote (quote.full.test)', function () {
    it('skipped — set UNISWAP_ROUTING_API, ARCHIVE_NODE_RPC, UNICORN_SECRET in repo root .env.defaults', function () {
      this.skip()
    })
  })
}
