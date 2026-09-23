import { isUnitTestRuntime } from 'utilities/src/environment/unitTestRuntime.js';

/**
 * 模块加载时是否应调度 CacheCleanupManager 等后台 setInterval。
 * Jest/Vitest 内跳过，避免 teardown 后 deferred import 触发 open-handle / import-after-teardown。
 */
export function shouldScheduleModuleCleanup(): boolean {
  if (typeof setInterval === 'undefined') {
    return false;
  }
  if (isUnitTestRuntime()) {
    return false;
  }
  if (process.env.DISABLE_CACHE === 'true') {
    return false;
  }
  const disableGraphqlCleanup = process.env.DISABLE_GRAPHQL_CACHE_CLEANUP_ON_LOAD;
  if (disableGraphqlCleanup === '1' || disableGraphqlCleanup === 'true') {
    return false;
  }
  return true;
}
