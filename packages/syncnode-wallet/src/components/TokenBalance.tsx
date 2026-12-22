import React from 'react';
import { useReadErc20BalanceOf } from '../generated';
import { formatUnits } from 'viem';

interface TokenBalanceProps {
  tokenAddress: `0x${string}`;  // 代币合约地址
  accountAddress: `0x${string}`;  // 要查询的账户地址
  decimals?: number;  // 代币小数位，默认 18
  className?: string;  // 自定义样式类
}

export function TokenBalance({
  tokenAddress,
  accountAddress,
  decimals = 18,
  className = '',
}: TokenBalanceProps) {
  const { data: balance, isLoading, error } = useReadErc20BalanceOf({
    address: tokenAddress,
    args: [accountAddress],
  });

  if (isLoading) return <div className={className}>加载中...</div>;
  if (error) return <div className={className}>错误：{error.message}</div>;
  
  const formattedBalance = formatUnits(balance || BigInt(0), decimals);
  
  return <div className={className}>{formattedBalance}</div>;
} 