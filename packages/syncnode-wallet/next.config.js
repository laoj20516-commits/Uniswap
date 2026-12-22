const webpack = require('webpack');

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: false,
  output: 'export',
  webpack: (config, { isServer }) => {
    config.resolve.alias = {
      ...config.resolve.alias,
      '@': require('path').resolve(__dirname, 'src'),
    };
    
    // 添加Web3相关的配置
    config.resolve.fallback = {
      ...config.resolve.fallback,
      fs: false,
      net: false,
      tls: false,
      crypto: require.resolve('crypto-browserify'),
      stream: require.resolve('stream-browserify'),
      path: require.resolve('path-browserify'),
      os: require.resolve('os-browserify'),
      http: require.resolve('stream-http'),
      https: require.resolve('https-browserify'),
      zlib: require.resolve('browserify-zlib'),
      assert: require.resolve('assert'),
      util: require.resolve('util'),
    };

    // 添加全局变量
    config.plugins.push(
      new webpack.ProvidePlugin({
        process: 'process/browser',
        Buffer: ['buffer', 'Buffer'],
      })
    );

    // 忽略警告
    config.ignoreWarnings = [
      { module: /node_modules\/@walletconnect/ },
      { module: /node_modules\/@web3-react/ },
    ];

    // 添加额外的配置
    config.experiments = {
      asyncWebAssembly: true,
      layers: true,
    };

    // 添加额外的解析配置
    config.resolve.extensions = ['.js', '.jsx', '.ts', '.tsx', '.json'];

    // 添加额外的配置
    if (!isServer) {
      config.resolve.fallback = {
        ...config.resolve.fallback,
        'fs': false,
        'net': false,
        'tls': false,
        'child_process': false,
        'worker_threads': false,
      };
    }

    // 添加额外的配置
    config.module = {
      ...config.module,
      rules: [
        ...config.module.rules,
        {
          test: /\.m?js/,
          resolve: {
            fullySpecified: false,
          },
        },
      ],
    };

    // 添加对 .jsx 文件的支持
    config.resolve.extensions.push('.jsx');
    
    // 配置 webpack 的 watchOptions
    config.watchOptions = {
      poll: 1000,
      aggregateTimeout: 300,
    };

    return config;
  },
  // 添加环境变量
  env: {
    NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID: process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID,
  },
  // 添加额外的配置
  experimental: {
    esmExternals: true,
  },
  // 添加额外的配置
  transpilePackages: ['@walletconnect/sign-client', '@walletconnect/types'],
  // 添加额外的配置
  typescript: {
    ignoreBuildErrors: true,
  },
  // 添加额外的配置
  eslint: {
    ignoreDuringBuilds: true,
  },
  productionBrowserSourceMaps: false,
  swcMinify: true,
};

module.exports = nextConfig; 