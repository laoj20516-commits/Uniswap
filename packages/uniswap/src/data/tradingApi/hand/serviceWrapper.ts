/**
 * Service 包装器
 * 用于将配置好的 axios 实例注入到生成的 Service 类中
 *
 * 注意：这个文件不会被自动生成覆盖，可以安全地手动编辑
 *
 * core/ 只存在于 __generated__/；hand 与 restore 后均用绝对路径指向它。
 */
import { request as __request } from 'uniswap/src/data/tradingApi/__generated__/core/request'
import { OpenAPI } from 'uniswap/src/data/tradingApi/__generated__/core/OpenAPI'
import { configuredAxiosClient } from 'uniswap/src/data/tradingApi/hand/initOpenAPI'
import type { ApiRequestOptions } from 'uniswap/src/data/tradingApi/__generated__/core/ApiRequestOptions'
import type { CancelablePromise } from 'uniswap/src/data/tradingApi/__generated__/core/CancelablePromise'

/**
 * 包装 __request 函数，使用配置好的 axios 实例
 */
export function requestWithConfiguredClient<T>(options: ApiRequestOptions): CancelablePromise<T> {
  return __request(OpenAPI, options, configuredAxiosClient)
}
