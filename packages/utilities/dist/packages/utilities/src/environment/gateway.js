import { readReactAppEnvVar, readReactAppEnvVarRequired, } from 'utilities/src/environment/reactAppRuntimeEnv';
import { coerceLoopbackBackendUrlToSameOriginPath } from 'utilities/src/format/backendAffixedPath';
const UNISWAP_GATEWAY_DNS_KEY = 'REACT_APP_UNISWAP_GATEWAY_DNS';
/**
 * Uniswap Gateway / Routing API 基地址。
 * 来源：根目录 .env.defaults 中的 REACT_APP_UNISWAP_GATEWAY_DNS。
 * 开发与集成测试可设为 http://127.0.0.1:4000/api 直连本地后端。
 *
 * 浏览器在 `localhost`/`127.0.0.1` 上运行时，loopback 绝对 URL 会收敛为同源路径
 *（如 `/api`），由 CRA setupProxy 转发，避免 CSP `connect-src 'self'` 拦掉跨端口报价请求。
 *
 * 通过 {@link readReactAppEnvVarRequired} 读取，与 `utilities/src/environment/reactAppRuntimeEnv` 统一。
 */
export function getUniswapGatewayDnsUrl() {
    const raw = readReactAppEnvVarRequired(UNISWAP_GATEWAY_DNS_KEY, 'REACT_APP_UNISWAP_GATEWAY_DNS must be defined in environment');
    return coerceLoopbackBackendUrlToSameOriginPath(raw);
}
/**
 * 是否为「路由集成测试」模式：Gateway 指向本地后端（localhost:4000 或 127.0.0.1:4000）。
 * 用于 setupTests 与集成测试中决定是否 mock routing slice、是否允许访问网络。
 */
export function isRoutingIntegration() {
    const url = readReactAppEnvVar(UNISWAP_GATEWAY_DNS_KEY);
    return (typeof url === 'string' && (url.includes('localhost:4000') || url.includes('127.0.0.1:4000')));
}
//# sourceMappingURL=gateway.js.map