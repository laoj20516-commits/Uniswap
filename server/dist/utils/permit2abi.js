// Permit2 ABI 片段，仅包含 allowance 方法
export const PERMIT2_ABI = [
    {
        "inputs": [
            { "internalType": "address", "name": "owner", "type": "address" },
            { "internalType": "address", "name": "token", "type": "address" },
            { "internalType": "address", "name": "spender", "type": "address" }
        ],
        "name": "allowance",
        "outputs": [
            { "internalType": "uint160", "name": "amount", "type": "uint160" },
            { "internalType": "uint48", "name": "expiration", "type": "uint48" },
            { "internalType": "uint256", "name": "nonce", "type": "uint256" }
        ],
        "stateMutability": "view",
        "type": "function"
    }
];
//# sourceMappingURL=permit2abi.js.map