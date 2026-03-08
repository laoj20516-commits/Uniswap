// Jest 测试环境下使用的 env 配置 stub，避免执行真实的 env.ts（其中包含 import.meta 等 ESM 特性）
// 只提供测试中实际会用到的最小字段集合

export const config = {
  NODE_ENV: 'test',
  IS_DEVELOPMENT: false,
  IS_PRODUCTION: false,
  security: {
    uniswapDelegationAddress: '0x227380efd3392EC33cf148Ade5e0a89D33121814',
  },
}


