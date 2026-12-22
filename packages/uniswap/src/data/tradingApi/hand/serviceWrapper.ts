/**
 * Service 包装器
 * 用于将配置好的 axios 实例注入到生成的 Service 类中
 *
 * 注意：这个文件不会被自动生成覆盖，可以安全地手动编辑
 */
import { request as __request } from './core/request'
import { OpenAPI } from './core/OpenAPI'
import { configuredAxiosClient } from './initOpenAPI'
import type { ApiRequestOptions } from './core/ApiRequestOptions'
import type { CancelablePromise } from './core/CancelablePromise'

/**
 * 包装 __request 函数，使用配置好的 axios 实例
 */
export function requestWithConfiguredClient<T>(
  options: ApiRequestOptions
): CancelablePromise<T> {
  return __request(OpenAPI, options, configuredAxiosClient)
}

