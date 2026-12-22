/**
 * 传统 approve 备选方案
 * 
 * 提供给不支持 EIP-2612 的代币使用的传统 approve 方法
 */

import { useCallback } from 'react';
import { useAccount, usePublicClient, useWalletClient } from 'wagmi';
import { parseAbi } from 'viem';

// ERC20 基本 ABI
const ERC20_BASIC_ABI = parseAbi([
  'function approve(address spender, uint256 amount) returns (bool)',
  'function allowance(address owner, address spender) view returns (uint256)',
  'function balanceOf(address account) view returns (uint256)',
  'function symbol() view returns (string)',
  'function name() view returns (string)',
  'function decimals() view returns (uint8)'
]);

/**
 * 使用传统 approve 授权
 */
export function useTraditionalApprove() {
  const { address } = useAccount();
  const publicClient = usePublicClient();
  const { data: walletClient } = useWalletClient();
  
  const approve = useCallback(async (
    tokenAddress: `0x${string}`, 
    spender: `0x${string}`, 
    amount: string
  ) => {
    if (!address || !walletClient || !publicClient) {
      throw new Error('钱包未连接');
    }
    
    try {
      const hash = await walletClient.writeContract({
        address: tokenAddress,
        abi: ERC20_BASIC_ABI,
        functionName: 'approve',
        args: [spender, BigInt(amount)]
      });
      
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      
      return {
        transactionHash: receipt.transactionHash,
        tokenAddress,
        spender,
        owner: address,
        value: amount
      };
    } catch (error: any) {
      console.error('Approve failed:', error);
      throw new Error(error.message || '授权失败');
    }
  }, [address, walletClient, publicClient]);
  
  const checkAllowance = useCallback(async (
    tokenAddress: `0x${string}`,
    spender: `0x${string}`
  ) => {
    if (!address || !publicClient) {
      throw new Error('钱包未连接');
    }
    
    try {
      const allowance = await publicClient.readContract({
        address: tokenAddress,
        abi: ERC20_BASIC_ABI,
        functionName: 'allowance',
        args: [address, spender]
      });
      return allowance.toString();
    } catch (error) {
      console.error('Error checking allowance:', error);
      return '0';
    }
  }, [address, publicClient]);
  
  const getTokenInfo = useCallback(async (tokenAddress: `0x${string}`) => {
    if (!publicClient) {
      throw new Error('Provider not available');
    }

    try {
      const [name, symbol, decimals, balance] = await Promise.all([
        publicClient.readContract({
          address: tokenAddress,
          abi: ERC20_BASIC_ABI,
          functionName: 'name'
        }).catch(() => 'Unknown Token'),
        publicClient.readContract({
          address: tokenAddress,
          abi: ERC20_BASIC_ABI,
          functionName: 'symbol'
        }).catch(() => 'UNKNOWN'),
        publicClient.readContract({
          address: tokenAddress,
          abi: ERC20_BASIC_ABI,
          functionName: 'decimals'
        }).catch(() => 18),
        address ? publicClient.readContract({
          address: tokenAddress,
          abi: ERC20_BASIC_ABI,
          functionName: 'balanceOf',
          args: [address]
        }).catch(() => 0n) : 0n
      ]);
      
      return {
        name,
        symbol,
        decimals: Number(decimals),
        balance: balance.toString()
      };
    } catch (error) {
      console.error('Error getting token info:', error);
      return {
        name: 'Unknown Token',
        symbol: 'UNKNOWN',
        decimals: 18,
        balance: '0'
      };
    }
  }, [publicClient, address]);
  
  return {
    approve,
    checkAllowance,
    getTokenInfo
  };
}

export default useTraditionalApprove;