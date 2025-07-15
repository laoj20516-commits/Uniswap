/* eslint-env node */
/* eslint-disable @typescript-eslint/no-var-requires */
// 自动生成的 webpack bundle analyzer 配置
const { BundleAnalyzerPlugin } = require('webpack-bundle-analyzer')

module.exports = {
  plugins: [
    new BundleAnalyzerPlugin({
      analyzerMode: 'static',
      openAnalyzer: true,
      reportFilename: 'bundle-report.html',
    }),
  ],
}
