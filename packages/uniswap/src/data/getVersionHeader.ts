import { isExtension } from 'utilities/src/platform'

/**
 * `x-app-version` 请求头：与构建/运行时版本对齐，供 `BASE_UNISWAP_HEADERS` / `createApiClient` 使用。
 * - 浏览器（Interface / CRA）：`REACT_APP_VERSION`（构建注入），缺省为 `0.0.0`
 * - 扩展：`VERSION`（扩展构建）
 * - React Native：见 `getVersionHeader.native.ts`（DeviceInfo）
 */
export const getVersionHeader = (): string => {
  if (isExtension) {
    return process.env.VERSION ?? ''
  }
  return process.env.REACT_APP_VERSION || '0.0.0'
}
