/* eslint-env node */
/* eslint-disable @typescript-eslint/no-var-requires */
// 自动生成的 webpack bundle analyzer 配置
import { BundleAnalyzerPlugin } from 'webpack-bundle-analyzer'

export const plugins = [
  new BundleAnalyzerPlugin({
    analyzerMode: 'static',
    openAnalyzer: true,
    reportFilename: 'bundle-report.html',
  }),
]
