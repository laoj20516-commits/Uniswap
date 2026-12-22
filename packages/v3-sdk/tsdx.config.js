import terser from '@rollup/plugin-terser'

export default {
  rollup(config) {
    config.plugins.push(
      terser({
        ecma: 2017,
        compress: true,
        output: { comments: false },
      })
    )
    return config
  },
}
