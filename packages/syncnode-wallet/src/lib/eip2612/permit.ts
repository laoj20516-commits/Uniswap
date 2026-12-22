/**
 * EIP-2612 Permit 实现
 * 
 * 此代码提供了符合 EIP-2612 标准的 permit 签名和提交功能
 * 支持多种代币标准（包括 DAI 的特殊实现和标准 EIP-2612）
 * 
 * @license MIT
 */

import { useCallback, useState } from 'react';
import { useAccount, usePublicClient, useWalletClient } from 'wagmi';
import { 
  parseAbi, 
  getAddress, 
  encodeFunctionData, 
  hexToSignature,
  Address,
  parseUnits,
  formatUnits,
  zeroAddress,
  maxUint256,
  isAddress
} from 'viem';

// 签名参数类型
interface PermitParams {
  tokenAddress: Address;    // 代币合约地址
  spender: Address;         // 授权使用者地址
  value: bigint;           // 授权数量（以wei为单位的字符串）
  deadline: number;        // 过期时间戳（秒）
}

// 签名结果类型
interface PermitData {
  owner: Address;           // 所有者地址
  spender: Address;         // 被授权者地址
  value: bigint;           // 授权金额
  nonce: number;           // 当前nonce
  deadline: number;        // 截止时间
  tokenAddress: Address;    // 代币地址
  tokenName: string;       // 代币名称
  tokenSymbol: string;     // 代币符号
  v: number;              // 签名的v
  r: `0x${string}`;      // 签名的r
  s: `0x${string}`;      // 签名的s
}

// 代币许可类型
export enum PermitType {
  EIP2612 = 'EIP2612',
  DAI = 'DAI',
  UNKNOWN = 'UNKNOWN'
}

// ERC20 基本 ABI
const ERC20_BASIC_ABI = parseAbi([
  'function nonces(address owner) view returns (uint256)',
  'function name() view returns (string)',
  'function symbol() view returns (string)',
  'function decimals() view returns (uint8)',
  'function version() view returns (string)',
  'function permit(address owner, address spender, uint256 value, uint256 deadline, uint8 v, bytes32 r, bytes32 s)',
  'function balanceOf(address account) view returns (uint256)',
  'function allowance(address owner, address spender) view returns (uint256)',
  'function DOMAIN_SEPARATOR() view returns (bytes32)'
]);

// DAI 特殊 permit 的 ABI
const DAI_PERMIT_ABI = [
  'function permit(address holder, address spender, uint256 nonce, uint256 expiry, bool allowed, uint8 v, bytes32 r, bytes32 s)',
];

// 已知支持EIP-2612的代币列表
const KNOWN_PERMIT_TOKENS: Record<string, PermitType> = {
  // === DAI 代币（使用特殊 permit 格式） ===
  '0x6b175474e89094c44da98b954eedeac495271d0f': PermitType.DAI, // DAI on Ethereum Mainnet
  '0x4f96fe3b7a6cf9725f59d353f723c1bdb64ca6aa': PermitType.DAI, // DAI on Kovan
  '0xdc31ee1784292379fbb2964b3b9c4124d8f89c60': PermitType.DAI, // DAI on Goerli
  '0x8f3cf7ad23cd3cadbd9735aff958023239c6a063': PermitType.DAI, // DAI on Polygon
  '0xda10009cbd5d07dd0cecc66161fc93d7c9000da1': PermitType.DAI, // DAI on Arbitrum
  '0x7e7bd76f7c2c3c5df8b9d13bc2f13893f26e63e4': PermitType.DAI, // DAI on Optimism
  
  // === USDC 稳定币 ===
  '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48': PermitType.EIP2612, // USDC on Ethereum Mainnet
  '0x2791bca1f2de4661ed88a30c99a7a9449aa84174': PermitType.EIP2612, // USDC on Polygon
  '0xff970a61a04b1ca14834a43f5de4533ebddb5cc8': PermitType.EIP2612, // USDC on Arbitrum
  '0x7f5c764cbc14f9669b88837ca1490cca17c31607': PermitType.EIP2612, // USDC on Optimism
  '0x04068da6c83afcfa0e13ba15a6696662335d5b75': PermitType.EIP2612, // USDC on Fantom
  '0x3355df6d4c9c3035724fd0e3914de96a5a83aaf4': PermitType.EIP2612, // USDC on Optimism Goerli
  
  // === USDT 稳定币 ===
  '0xdac17f958d2ee523a2206206994597c13d831ec7': PermitType.EIP2612, // USDT on Ethereum Mainnet
  '0xc2132d05d31c914a87c6611c10748aeb04b58e8f': PermitType.EIP2612, // USDT on Polygon
  '0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9': PermitType.EIP2612, // USDT on Arbitrum
  
  // === 其他稳定币 ===
  '0x4fabb145d64652a948d72533023f6e7a623c7c53': PermitType.EIP2612, // BUSD on Ethereum Mainnet
  '0x8e870d67f660d95d5be530380d0ec0bd388289e1': PermitType.EIP2612, // PAX on Ethereum Mainnet
  '0x956f47f50a910163d8bf957cf5846d573e7f87ca': PermitType.EIP2612, // FEI on Ethereum Mainnet
  '0x853d955acef822db058eb8505911ed77f175b99e': PermitType.EIP2612, // FRAX on Ethereum Mainnet
  
  // === DeFi 代币 ===
  '0x1f9840a85d5af5bf1d1762f925bdaddc4201f984': PermitType.EIP2612, // UNI on Ethereum Mainnet
  '0x7fc66500c84a76ad7e9c93437bfc5ac33e2ddae9': PermitType.EIP2612, // AAVE on Ethereum Mainnet
  '0xc00e94cb662c3520282e6f5717214004a7f26888': PermitType.EIP2612, // COMP on Ethereum Mainnet
  '0x0bc529c00c6401aef6d220be8c6ea1667f6ad93e': PermitType.EIP2612, // YFI on Ethereum Mainnet
  '0x9f8f72aa9304c8b593d555f12ef6589cc3a579a2': PermitType.EIP2612, // MKR on Ethereum Mainnet
  '0xba100000625a3754423978a60c9317c58a424e3d': PermitType.EIP2612, // BAL on Ethereum Mainnet
  '0x6b3595068778dd592e39a122f4f5a5cf09c90fe2': PermitType.EIP2612, // SUSHI on Ethereum Mainnet
  
  // === 跨链包装代币 ===
  '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599': PermitType.EIP2612, // WBTC on Ethereum Mainnet
  '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2': PermitType.EIP2612, // WETH on Ethereum Mainnet
  '0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270': PermitType.EIP2612, // WMATIC on Polygon
  
  // === Chainlink 预言机代币 ===
  '0x514910771af9ca656af840dff83e8264ecf986ca': PermitType.EIP2612, // LINK on Ethereum Mainnet
  '0xb0897686c545045afc77cf20ec7a532e3120e0f1': PermitType.EIP2612, // LINK on Polygon
  
  // === 交易所代币 ===
  '0xd9fcd98c322942075a5c3860693e9f4f03aae07b': PermitType.EIP2612, // EULER on Ethereum Mainnet
  '0x50d1c9771902476076ecfc8b2a83ad6b9355a4c9': PermitType.EIP2612, // FTT on Ethereum Mainnet
  '0x3432b6a60d23ca0dfca7761b7ab56459d9c964d0': PermitType.EIP2612, // FXS on Ethereum Mainnet
};

/**
 * 验证代币是否支持 EIP-2612
 * @param tokenAddress 代币合约地址
 * @param publicClient ethers提供者
 * @returns 是否支持 permit 功能
 */
export async function supportsPermit(
  tokenAddress: Address,
  publicClient: any
): Promise<boolean> {
  if (!tokenAddress || !isAddress(tokenAddress)) return false;
  
  try {
    // 检查是否是已知的支持 permit 的代币
    const normalizedAddress = getAddress(tokenAddress).toLowerCase();
    if (KNOWN_PERMIT_TOKENS[normalizedAddress]) return true;

    // 尝试调用 nonces 函数
    const hasNonces = await publicClient.readContract({
      address: tokenAddress,
      abi: ERC20_BASIC_ABI,
      functionName: 'nonces',
      args: [zeroAddress]
    }).then(() => true).catch(() => false);

    if (!hasNonces) return false;

    // 尝试调用 DOMAIN_SEPARATOR 函数
    const hasDomainSeparator = await publicClient.readContract({
      address: tokenAddress,
      abi: ERC20_BASIC_ABI,
      functionName: 'DOMAIN_SEPARATOR'
    }).then(() => true).catch(() => false);

    return hasNonces && hasDomainSeparator;
  } catch (error) {
    console.error('Error checking permit support:', error);
    return false;
  }
}

/**
 * 检测代币的 permit 类型
 * @param tokenAddress 代币合约地址
 * @param publicClient ethers提供者
 * @returns permit 类型
 */
export async function detectPermitType(
  tokenAddress: Address,
  publicClient: any
): Promise<PermitType> {
  if (!tokenAddress || !isAddress(tokenAddress)) return PermitType.UNKNOWN;

  try {
    const normalizedAddress = getAddress(tokenAddress).toLowerCase();
    
    // 检查是否是已知的支持 permit 的代币
    if (KNOWN_PERMIT_TOKENS[normalizedAddress]) {
      return KNOWN_PERMIT_TOKENS[normalizedAddress];
    }

    // 检查是否支持 permit
    const isSupported = await supportsPermit(tokenAddress, publicClient);
    if (!isSupported) return PermitType.UNKNOWN;

    // 尝试调用 version 函数
    const hasVersion = await publicClient.readContract({
      address: tokenAddress,
      abi: ERC20_BASIC_ABI,
      functionName: 'version'
    }).then(() => true).catch(() => false);

    return hasVersion ? PermitType.DAI : PermitType.EIP2612;
  } catch (error) {
    console.error('Error detecting permit type:', error);
    return PermitType.UNKNOWN;
  }
}

/**
 * 自定义Hook: 处理EIP-2612许可
 */
export function usePermit() {
  const { address } = useAccount();
  const publicClient = usePublicClient();
  const { data: walletClient } = useWalletClient();
  const [permitCache, setPermitCache] = useState<Record<string, PermitType>>({});
  
  const checkSupport = useCallback(async (tokenAddress: Address): Promise<boolean> => {
    if (!publicClient) throw new Error('Provider not available');
    return supportsPermit(tokenAddress, publicClient);
  }, [publicClient]);
  
  const getPermitType = useCallback(async (tokenAddress: Address): Promise<PermitType> => {
    if (!publicClient) throw new Error('Provider not available');
    
    // 检查缓存
    const normalizedAddress = getAddress(tokenAddress).toLowerCase();
    if (permitCache[normalizedAddress]) {
      return permitCache[normalizedAddress];
    }
    
    // 检测类型
    const type = await detectPermitType(tokenAddress, publicClient);
    
    // 保存到缓存
    setPermitCache(prev => ({ ...prev, [normalizedAddress]: type }));
    
    return type;
  }, [publicClient, permitCache]);
  
  const signPermit = useCallback(async (params: PermitParams): Promise<PermitData> => {
    if (!address || !walletClient || !publicClient) {
      throw new Error('钱包未连接');
    }

    const { tokenAddress, spender, value, deadline } = params;

    try {
      // 获取代币信息
      const decimalsResult = await publicClient.readContract({
        address: tokenAddress,
        abi: ERC20_BASIC_ABI,
        functionName: 'decimals'
      });

      const decimals = decimalsResult !== undefined ? Number(decimalsResult) : 18;

      const [name, symbol, nonceResult, chainId] = await Promise.all([
        publicClient.readContract({
          address: tokenAddress,
          abi: ERC20_BASIC_ABI,
          functionName: 'name'
        }),
        publicClient.readContract({
          address: tokenAddress,
          abi: ERC20_BASIC_ABI,
          functionName: 'symbol'
        }),
        publicClient.readContract({
          address: tokenAddress,
          abi: ERC20_BASIC_ABI,
          functionName: 'nonces',
          args: [address]
        }).then(result => Number(result)).catch(() => 0),
        publicClient.getChainId()
      ]);
      
      const nonce = Number(nonceResult);
      
      // 检查代币余额
      const balance = await publicClient.readContract({
        address: tokenAddress,
        abi: ERC20_BASIC_ABI,
        functionName: 'balanceOf',
        args: [address]
      });
      
      if (value > 0n && value !== maxUint256 && value > balance) {
        throw new Error('余额不足');
      }
      
      // 检查现有授权
      const allowance = await publicClient.readContract({
        address: tokenAddress,
        abi: ERC20_BASIC_ABI,
        functionName: 'allowance',
        args: [address, spender]
      });
      
      if (allowance > 0n) {
        console.warn('Warning: Existing allowance detected', allowance.toString());
      }
      
      // 检测permit类型
      const permitType = await getPermitType(tokenAddress);
      if (permitType === PermitType.UNKNOWN) {
        throw new Error('此代币不支持permit功能');
      }
      
      // 获取版本
      let version = '1';
      try {
        version = await publicClient.readContract({
          address: tokenAddress,
          abi: ERC20_BASIC_ABI,
          functionName: 'version'
        });
      } catch (error) {
        console.log('No version method, using default "1"');
      }
      
      // 准备域数据
      const domain = {
        name,
        version,
        chainId,
        verifyingContract: tokenAddress
      };
      
      let signature;
      if (permitType === PermitType.DAI) {
        // DAI 使用不同的类型结构
        const types = {
          Permit: [
            { name: 'holder', type: 'address' },
            { name: 'spender', type: 'address' },
            { name: 'nonce', type: 'uint256' },
            { name: 'expiry', type: 'uint256' },
            { name: 'allowed', type: 'bool' }
          ]
        };
        
        const message = {
          holder: address,
          spender,
          nonce: BigInt(nonce),
          expiry: BigInt(deadline),
          allowed: true
        };
        
        // 获取签名
        signature = await walletClient.signTypedData({
          domain,
          types,
          primaryType: 'Permit',
          message
        });
      } else {
        // 标准 EIP-2612
        const types = {
          Permit: [
            { name: 'owner', type: 'address' },
            { name: 'spender', type: 'address' },
            { name: 'value', type: 'uint256' },
            { name: 'nonce', type: 'uint256' },
            { name: 'deadline', type: 'uint256' }
          ]
        };
        
        const message = {
          owner: address,
          spender,
          value,
          nonce: BigInt(nonce),
          deadline: BigInt(deadline)
        };
        
        // 获取签名
        signature = await walletClient.signTypedData({
          domain,
          types,
          primaryType: 'Permit',
          message
        });
      }
      
      // 分解签名
      const sig = hexToSignature(signature);
      
      return {
        owner: address,
        spender,
        value,
        nonce,
        deadline,
        tokenAddress,
        tokenName: name,
        tokenSymbol: symbol,
        v: Number(sig.v ?? 0),
        r: sig.r,
        s: sig.s
      };
    } catch (error: any) {
      console.error('Error signing permit:', error);
      throw new Error(error.message || '签名失败');
    }
  }, [address, walletClient, publicClient, getPermitType]);
  
  const submitPermit = useCallback(async (data: PermitData) => {
    if (!address || !walletClient) {
      throw new Error('钱包未连接');
    }
    
    try {
      const { tokenAddress, owner, spender, value, deadline, v, r, s, nonce } = data;
      
      // 检测permit类型
      const permitType = await getPermitType(tokenAddress);
      
      if (permitType === PermitType.UNKNOWN) {
        throw new Error('此代币不支持permit功能');
      }
      
      if (permitType === PermitType.DAI) {
        // DAI 风格的 permit
        return await walletClient.writeContract({
          address: tokenAddress,
          abi: [...ERC20_BASIC_ABI, ...DAI_PERMIT_ABI],
          functionName: 'permit',
          args: [owner, spender, BigInt(nonce), BigInt(deadline), true, v, r, s]
        });
      } else {
        // 标准 EIP-2612 permit
        return await walletClient.writeContract({
          address: tokenAddress,
          abi: ERC20_BASIC_ABI,
          functionName: 'permit',
          args: [owner, spender, value, BigInt(deadline), v, r, s]
        });
      }
    } catch (error: any) {
      console.error('Error submitting permit:', error);
      throw new Error(error.message || '交易提交失败');
    }
  }, [address, walletClient, getPermitType]);
  
  return {
    signPermit,
    submitPermit,
    checkSupport,
    getPermitType,
    supportsPermit: checkSupport,
    detectPermitType: getPermitType,
  };
}

// 导出所有必要内容
export { ERC20_BASIC_ABI, DAI_PERMIT_ABI, KNOWN_PERMIT_TOKENS };