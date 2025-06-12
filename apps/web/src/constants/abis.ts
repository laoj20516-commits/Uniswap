/**
 * constants/abis.ts
 * 智能合约ABI定义集合
 */

// ERC20标准接口ABI
export const ERC20_ABI = [
    // 读取函数
    {
      "constant": true,
      "inputs": [],
      "name": "name",
      "outputs": [{"name": "", "type": "string"}],
      "payable": false,
      "stateMutability": "view",
      "type": "function" as const
    },
    {
      "constant": true,
      "inputs": [],
      "name": "symbol",
      "outputs": [{"name": "", "type": "string"}],
      "payable": false,
      "stateMutability": "view",
      "type": "function" as const
    },
    {
      "constant": true,
      "inputs": [],
      "name": "decimals",
      "outputs": [{"name": "", "type": "uint8"}],
      "payable": false,
      "stateMutability": "view",
      "type": "function" as const
    },
    {
      "constant": true,
      "inputs": [],
      "name": "totalSupply",
      "outputs": [{"name": "", "type": "uint256"}],
      "payable": false,
      "stateMutability": "view",
      "type": "function" as const
    },
    {
      "constant": true,
      "inputs": [{"name": "owner", "type": "address"}],
      "name": "balanceOf",
      "outputs": [{"name": "", "type": "uint256"}],
      "payable": false,
      "stateMutability": "view",
      "type": "function" as const
    },
    {
      "constant": true,
      "inputs": [{"name": "owner", "type": "address"}, {"name": "spender", "type": "address"}],
      "name": "allowance",
      "outputs": [{"name": "", "type": "uint256"}],
      "payable": false,
      "stateMutability": "view",
      "type": "function" as const
    },
    // 写入函数
    {
      "constant": false,
      "inputs": [{"name": "to", "type": "address"}, {"name": "value", "type": "uint256"}],
      "name": "transfer",
      "outputs": [{"name": "", "type": "bool"}],
      "payable": false,
      "stateMutability": "nonpayable",
      "type": "function" as const
    },
    {
      "constant": false,
      "inputs": [{"name": "spender", "type": "address"}, {"name": "value", "type": "uint256"}],
      "name": "approve",
      "outputs": [{"name": "", "type": "bool"}],
      "payable": false,
      "stateMutability": "nonpayable",
      "type": "function" as const
    },
    {
      "constant": false,
      "inputs": [{"name": "from", "type": "address"}, {"name": "to", "type": "address"}, {"name": "value", "type": "uint256"}],
      "name": "transferFrom",
      "outputs": [{"name": "", "type": "bool"}],
      "payable": false,
      "stateMutability": "nonpayable",
      "type": "function" as const
    },
    // 事件
    {
      "anonymous": false,
      "inputs": [
        {"indexed": true, "name": "from", "type": "address"},
        {"indexed": true, "name": "to", "type": "address"},
        {"indexed": false, "name": "value", "type": "uint256"}
      ],
      "name": "Transfer",
      "type": "event" as const
    },
    {
      "anonymous": false,
      "inputs": [
        {"indexed": true, "name": "owner", "type": "address"},
        {"indexed": true, "name": "spender", "type": "address"},
        {"indexed": false, "name": "value", "type": "uint256"}
      ],
      "name": "Approval",
      "type": "event" as const
    }
  ] as const;
  
  // Permit2合约ABI (Uniswap Permit2标准)
  export const PERMIT2_ABI = [
    // 核心签名转账方法
    {
      "inputs": [
        {
          "components": [
            {
              "components": [
                {"internalType": "address", "name": "token", "type": "address"},
                {"internalType": "uint160", "name": "amount", "type": "uint160"},
                {"internalType": "uint48", "name": "expiration", "type": "uint48"},
                {"internalType": "uint48", "name": "nonce", "type": "uint48"}
              ],
              "internalType": "struct IPermit2.PermitDetails",
              "name": "details",
              "type": "tuple"
            },
            {"internalType": "address", "name": "spender", "type": "address"},
            {"internalType": "uint256", "name": "sigDeadline", "type": "uint256"}
          ],
          "internalType": "struct IPermit2.PermitSingle",
          "name": "permit",
          "type": "tuple"
        },
        {"internalType": "bytes", "name": "signature", "type": "bytes"}
      ],
      "name": "permitTransferFrom",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function" as const
    },
    // 批量签名转账
    {
      "inputs": [
        {
          "components": [
            {
              "components": [
                {"internalType": "address", "name": "token", "type": "address"},
                {"internalType": "uint160", "name": "amount", "type": "uint160"},
                {"internalType": "uint48", "name": "expiration", "type": "uint48"},
                {"internalType": "uint48", "name": "nonce", "type": "uint48"}
              ],
              "internalType": "struct IPermit2.PermitDetails",
              "name": "details",
              "type": "tuple"
            },
            {"internalType": "address", "name": "spender", "type": "address"},
            {"internalType": "uint256", "name": "sigDeadline", "type": "uint256"}
          ],
          "internalType": "struct IPermit2.PermitSingle",
          "name": "permit",
          "type": "tuple"
        },
        {"internalType": "bytes", "name": "signature", "type": "bytes"},
        {"internalType": "address", "name": "from", "type": "address"},
        {"internalType": "address", "name": "to", "type": "address"}
      ],
      "name": "permitTransferFrom",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function" as const
    },
    // 查询nonce
    /*
    {
      "inputs": [
        { "internalType": "address", "name": "owner", "type": "address" }
      ],
      "name": "nonces",
      "outputs": [{ "internalType": "uint256", "name": "", "type": "uint256" }],
      "stateMutability": "view",
      "type": "function" as const
    },
    {
      "inputs": [
        { "internalType": "address", "name": "owner", "type": "address" },
        { "internalType": "address", "name": "token", "type": "address" },
        { "internalType": "address", "name": "spender", "type": "address" }
      ],
      "name": "nonces",
      "outputs": [{ "internalType": "uint48", "name": "", "type": "uint48" }],
      "stateMutability": "view",
      "type": "function" as const
    },
    */
    // 允许事件
    {
      "anonymous": false,
      "inputs": [
        {"indexed": true, "internalType": "address", "name": "owner", "type": "address"},
        {"indexed": true, "internalType": "address", "name": "token", "type": "address"},
        {"indexed": true, "internalType": "address", "name": "spender", "type": "address"},
        {"indexed": false, "internalType": "uint160", "name": "amount", "type": "uint160"},
        {"indexed": false, "internalType": "uint48", "name": "expiration", "type": "uint48"}
      ],
      "name": "Permit",
      "type": "event" as const
    },
    // 领域分隔符
    {
      "inputs": [],
      "name": "DOMAIN_SEPARATOR",
      "outputs": [{"internalType": "bytes32", "name": "", "type": "bytes32"}],
      "stateMutability": "view",
      "type": "function" as const
    },
    {
      "inputs": [
        {"internalType": "address", "name": "owner", "type": "address"},
        {"internalType": "address", "name": "token", "type": "address"},
        {"internalType": "address", "name": "spender", "type": "address"}
      ],
      "name": "allowance",
      "outputs": [
        {
          "components": [
            {"internalType": "uint160", "name": "amount", "type": "uint160"},
            {"internalType": "uint48", "name": "expiration", "type": "uint48"},
            {"internalType": "uint48", "name": "nonce", "type": "uint48"}
          ],
          "internalType": "struct IAllowanceTransfer.PackedAllowance",
          "name": "",
          "type": "tuple"
        }
      ],
      "stateMutability": "view",
      "type": "function" as const
    },
    {
      "inputs": [
        {"internalType": "address", "name": "token", "type": "address"},
        {"internalType": "address", "name": "spender", "type": "address"},
        {"internalType": "uint48", "name": "newNonce", "type": "uint48"}
      ],
      "name": "invalidateNonces",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function" as const
    }
  ] as const;
  
  // 自定义Spender合约ABI (基于您的项目上下文)
  export const SPENDER_ABI = [
    // 使用Permit2执行转账的方法
    {
      "inputs": [
        {
          "components": [
            {
              "components": [
                {"internalType": "address", "name": "token", "type": "address"},
                {"internalType": "uint160", "name": "amount", "type": "uint160"},
                {"internalType": "uint48", "name": "expiration", "type": "uint48"},
                {"internalType": "uint48", "name": "nonce", "type": "uint48"}
              ],
              "internalType": "struct IPermit2.PermitDetails",
              "name": "details",
              "type": "tuple"
            },
            {"internalType": "address", "name": "spender", "type": "address"},
            {"internalType": "uint256", "name": "sigDeadline", "type": "uint256"},
            {"internalType": "uint256", "name": "chainId", "type": "uint256"}
          ],
          "internalType": "struct ISpender.EnhancedPermitSingle",
          "name": "permit",
          "type": "tuple"
        },
        {"internalType": "bytes", "name": "signature", "type": "bytes"},
        {"internalType": "address", "name": "from", "type": "address"},
        {"internalType": "address", "name": "to", "type": "address"},
        {"internalType": "uint256", "name": "amount", "type": "uint256"}
      ],
      "name": "executeWithPermit2",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function" as const
    },
    // 撤销授权方法
    {
      "inputs": [
        {"internalType": "address", "name": "token", "type": "address"},
        {"internalType": "address", "name": "spender", "type": "address"}
      ],
      "name": "revokePermit2Allowance",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function" as const
    },
    // 执行成功事件
    {
      "anonymous": false,
      "inputs": [
        {"indexed": true, "internalType": "address", "name": "token", "type": "address"},
        {"indexed": true, "internalType": "address", "name": "from", "type": "address"},
        {"indexed": true, "internalType": "address", "name": "to", "type": "address"},
        {"indexed": false, "internalType": "uint256", "name": "amount", "type": "uint256"}
      ],
      "name": "ExecutionCompleted",
      "type": "event" as const
    },
    // 执行失败事件
    {
      "anonymous": false,
      "inputs": [
        {"indexed": true, "internalType": "address", "name": "token", "type": "address"},
        {"indexed": true, "internalType": "address", "name": "from", "type": "address"},
        {"indexed": false, "internalType": "string", "name": "reason", "type": "string"}
      ],
      "name": "ExecutionFailed",
      "type": "event" as const
    }
  ] as const;
  
  // 声明ABI集合对象
  const abis = {
    ERC20_ABI,
    PERMIT2_ABI,
    SPENDER_ABI
  };

  export default abis;