/** Minimal stub for `react-native-dotenv` when Cloud Functions Jest loads `uniswap/src/config`. */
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
