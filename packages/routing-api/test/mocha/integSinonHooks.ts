const sinonModule = require('sinon')

/** Mocha root hook plugin (see https://mochajs.org/#root-hook-plugins) */
module.exports = {
  mochaHooks: {
    afterEach() {
      sinonModule.restore()
    },
  },
}
