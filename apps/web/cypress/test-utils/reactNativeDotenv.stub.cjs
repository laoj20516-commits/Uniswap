/** Minimal stub for `react-native-dotenv` in Cypress webpack (mirrors `functions/test-utils/reactNativeDotenv.stub.cjs`). */
module.exports = new Proxy(
  {},
  {
    get: (_target, key) => {
      if (typeof key === 'string' && key in process.env) {
        return process.env[key]
      }
      return ''
    },
  },
)
