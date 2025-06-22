// Permit2 合约地址（多链支持）
export function getPermit2Address(chainId) {
    switch (chainId) {
        case 1: // Ethereum Mainnet
            return '0x000000000022D473030F116dDEE9F6B43aC78BA3';
        case 137: // Polygon
            return '0x000000000022D473030F116dDEE9F6B43aC78BA3';
        case 10: // Optimism
            return '0x000000000022D473030F116dDEE9F6B43aC78BA3';
        case 42161: // Arbitrum One
            return '0x000000000022D473030F116dDEE9F6B43aC78BA3';
        case 8453: // Base
            return '0x000000000022D473030F116dDEE9F6B43aC78BA3';
        case 11155111: // Sepolia
            return '0x000000000022D473030F116dDEE9F6B43aC78BA3';
        case 5: // Goerli（如需保留测试网）
            return '0x111111111122D473030F116dDEE9F6B43aC78BA3';
        default:
            throw new Error(`Unsupported chainId: ${chainId}`);
    }
}
// Permit2 默认 SPENDER 地址（如有特殊需求可扩展）
export const SPENDER_ADDRESS = '0x000000000022D473030F116dDEE9F6B43aC78BA3';
//# sourceMappingURL=permit2address.js.map