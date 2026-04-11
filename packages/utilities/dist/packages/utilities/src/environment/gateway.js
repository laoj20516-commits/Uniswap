import { readReactAppEnvVar } from 'utilities/src/environment/env';
const UNISWAP_GATEWAY_DNS_KEY = 'REACT_APP_UNISWAP_GATEWAY_DNS';
/**
 * Uniswap Gateway / Routing API 基地址。
 * 来源：根目录 .env.defaults 中的 REACT_APP_UNISWAP_GATEWAY_DNS。
 * 开发与集成测试可设为 http://127.0.0.1:4000/api 直连本地后端。
 *
 * 通过 {@link readReactAppEnvVar} 读取，与 `utilities/src/environment/env` 统一（动态 key，兼容 Babel inline env）。
 */
export function getUniswapGatewayDnsUrl() {
    const url = readReactAppEnvVar(UNISWAP_GATEWAY_DNS_KEY);
    if (url === undefined || url === '') {
        throw new Error('REACT_APP_UNISWAP_GATEWAY_DNS must be defined in environment');
    }
    return url;
}
/**
 * 是否为「路由集成测试」模式：Gateway 指向本地后端（localhost:4000 或 127.0.0.1:4000）。
 * 用于 setupTests 与集成测试中决定是否 mock routing slice、是否允许访问网络。
 */
export function isRoutingIntegration() {
    const url = readReactAppEnvVar(UNISWAP_GATEWAY_DNS_KEY);
    return (typeof url === 'string' &&
        (url.includes('localhost:4000') || url.includes('127.0.0.1:4000')));
}
//# sourceMappingURL=gateway.js.map