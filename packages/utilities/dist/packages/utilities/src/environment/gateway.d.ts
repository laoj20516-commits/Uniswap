/**
 * Uniswap Gateway / Routing API 基地址。
 * 来源：根目录 .env.defaults 中的 REACT_APP_UNISWAP_GATEWAY_DNS。
 * 开发与集成测试可设为 http://127.0.0.1:4000/api 直连本地后端。
 *
 * 通过 {@link readReactAppEnvVar} 读取，与 `utilities/src/environment/env` 统一（动态 key，兼容 Babel inline env）。
 */
export declare function getUniswapGatewayDnsUrl(): string;
/**
 * 是否为「路由集成测试」模式：Gateway 指向本地后端（localhost:4000 或 127.0.0.1:4000）。
 * 用于 setupTests 与集成测试中决定是否 mock routing slice、是否允许访问网络。
 */
export declare function isRoutingIntegration(): boolean;
//# sourceMappingURL=gateway.d.ts.map