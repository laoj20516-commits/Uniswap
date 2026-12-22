/** 与 `.env.defaults` / `localAnvilRpc.ts` 默认主网 fork 端口一致。 */
export const DEFAULT_ANVIL_MAINNET_RPC_HTTP = 'http://127.0.0.1:8545'

/** Playwright / bootstrap / fixture 共用的主网 Anvil JSON-RPC URL。 */
export function resolveAnvilMainnetRpcHttpUrl(): string {
  const fromEnv =
    (typeof process !== 'undefined' ? process.env.REACT_APP_LOCAL_ANVIL_RPC_1 : undefined)?.trim() ||
    (typeof process !== 'undefined' ? process.env.ANVIL_RPC_URL : undefined)?.trim() ||
    ''
  return fromEnv || DEFAULT_ANVIL_MAINNET_RPC_HTTP
}
