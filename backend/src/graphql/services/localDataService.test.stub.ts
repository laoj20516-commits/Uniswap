// Jest 测试环境下使用的 localDataService stub，避免执行真实的文件系统与 import.meta 逻辑
// 只提供在 quoteService.blockchain.ts 中用到的最小导出集合

import type { LocalPoolDataSource } from '../../types/dataSource.types.js'

// 返回空数组即可，表示本地 pools 数据不可用，逻辑会走正常的 RPC 或默认回退路径
export function getLocalPoolsByChainId(_chainId: number): LocalPoolDataSource[] {
  return []
}

// 其他导出按需可以继续在这里补充占位实现


