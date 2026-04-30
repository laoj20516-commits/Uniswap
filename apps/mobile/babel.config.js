const {
  getReactNativeBabelProductionPlugins,
  getReactNativeSharedBabelPluginTail,
} = require('../../config/babel/react-native-shared-babel-plugins.cjs')
const { getTamaguiBabelPluginTuple } = require('../../config/babel/tamagui-babel-options.cjs')

const { NODE_ENV } = process.env

const inProduction = NODE_ENV === 'production'

module.exports = function (api) {
  api.cache.using(() => process.env.NODE_ENV)

  const plugins = [
    ...getReactNativeBabelProductionPlugins({ inProduction }),

    ...(NODE_ENV === 'test' ? [] : [getTamaguiBabelPluginTuple()]),

    [
      'module-resolver',
      {
        alias: {
          src: './src',
        },
      },
    ],

    ...getReactNativeSharedBabelPluginTail(),
  ]

  return {
    ignore: [
      // speeds up compile
      '**/@tamagui/**/dist/**',
    ],
    presets: ['babel-preset-expo'],
    plugins,
  }
}
