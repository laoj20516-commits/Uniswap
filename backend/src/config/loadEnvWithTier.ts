/**
 * 必须在 backend 入口最先 import：先加载根目录 .env.defaults（与 loadRepoEnvDefaultsOnce 同路径、幂等），再应用 LOCAL_DATA_TIER。
 * 见 backend/docs/LOCAL_DATA_TIERS.md
 */
import { loadRepoEnvDefaultsOnce } from './loadRepoEnvDefaults.js'
import { applyLocalDataTierFromEnv } from './applyLocalDataTier.js'

loadRepoEnvDefaultsOnce()
applyLocalDataTierFromEnv()
