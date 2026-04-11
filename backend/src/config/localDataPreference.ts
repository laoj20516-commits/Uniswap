import { parseServiceEnvBool } from '../services/config/parseServiceEnvBool.js'
import { ensureLocalDataTierEnvApplied } from './applyLocalDataTier.js'

/**
 * 本地数据源优先策略（与根目录 .env.defaults 中 USE_LOCAL_ONLY 一致）
 *
 * 为 true 时：凡能从 unifiedDataSource / local JSON 满足的功能，默认不访问 Subgraph、
 * 不「子图优先」报价等；仍可通过各服务的显式环境变量（如 GET_PAIR_USE_SUBGRAPH=true）打开外部源。
 *
 * 布尔解析与 `parseServiceEnvBool` 一致（true/1/yes/on）。
 */
export function isLocalDataOnlyMode(): boolean {
  ensureLocalDataTierEnvApplied()
  return parseServiceEnvBool('USE_LOCAL_ONLY', false)
}
