import { JsonRpcProvider } from '@ethersproject/providers';
/**
 * 根据 chainId 返回对应的 JsonRpcProvider。
 * 自动支持多链，优先级：RPC_URL_{chainId} > RPC_URL > MAINNET_RPC_URL。
 */
export function getRpcProviderByChainId(chainId) {
    // 1. 优先查找 RPC_URL_{chainId}
    const envKey = `RPC_URL_${chainId}`;
    const rpcUrl = process.env[envKey]
        || process.env.RPC_URL
        || process.env.MAINNET_RPC_URL;
    if (!rpcUrl)
        throw new Error(`Missing RPC URL for chainId ${chainId} (tried ${envKey}, RPC_URL, MAINNET_RPC_URL)`);
    return new JsonRpcProvider(rpcUrl);
}
//# sourceMappingURL=rpc.js.map