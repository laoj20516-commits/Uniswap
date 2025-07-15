/* eslint-env node */
/* eslint-disable @typescript-eslint/no-var-requires */

const { minify } = require('terser')

module.exports = async function terserLoader(source, map, meta) {
  const callback = this.async()
  const options = this.getOptions()
  try {
    const data = await minify(source, options)
    const { code } = data || {}
    callback(null, code, map, meta)
  } catch (e) {
    callback(e)
  }
}
