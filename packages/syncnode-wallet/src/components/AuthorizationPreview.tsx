import React, { useState, useEffect } from 'react';
import { formatUnits, parseUnits } from 'viem';
import { usePermit, PermitType } from '../lib/eip2612/permit';
import useTraditionalApprove from '../lib/eip2612/fallback-approve';
import { TokenBalance } from './TokenBalance';

interface TokenInfo {
  name: string;
  symbol: string;
  decimals: number;
}

interface AuthorizationPreviewProps {
  tokenAddress: `0x${string}`;
  spenderAddress: `0x${string}`;
  value?: string | number;
  deadline?: number;
  method: 'permit' | 'approve';
  permitType?: PermitType;
  onClose: () => void;
  onConfirm: () => void;
  supportsPermit: boolean;
  accountAddress?: `0x${string}`;
}

export function AuthorizationPreview({
  tokenAddress,
  spenderAddress,
  value,
  deadline,
  method,
  permitType,
  onClose,
  onConfirm,
  supportsPermit,
  accountAddress
}: AuthorizationPreviewProps) {
  const { getTokenInfo } = useTraditionalApprove();
  const [gasEstimate, setGasEstimate] = useState<string>('0');
  const [tokenInfo, setTokenInfo] = useState<TokenInfo | null>(null);

  useEffect(() => {
    const estimateGas = async () => {
      try {
        const gasPrice = parseUnits('50', 9); // 50 gwei (9位小数)
        const gasLimit = BigInt(60000); // approve方法的典型gas限制
        const gasFee = gasPrice * gasLimit;
        
        const feeInEth = formatUnits(gasFee, 18); // ETH是18位小数
        setGasEstimate(feeInEth);
      } catch (error) {
        console.error('估算gas费用失败:', error);
        setGasEstimate('0');
      }
    };

    estimateGas();
  }, []);

  useEffect(() => {
    const fetchTokenInfo = async () => {
      try {
        const info = await getTokenInfo(tokenAddress);
        setTokenInfo(info);
      } catch (error) {
        console.error('获取代币信息失败:', error);
      }
    };

    fetchTokenInfo();
  }, [tokenAddress, getTokenInfo]);

  const formatValue = (value: string | number | undefined, tokenInfo: TokenInfo | null) => {
    if (!value || !tokenInfo) return '0';
    
    try {
      // 使用代币的实际小数位数进行格式化
      const formatted = formatUnits(BigInt(value.toString()), tokenInfo.decimals);
      return `${formatted} ${tokenInfo.symbol}`;
    } catch (error) {
      console.error('格式化代币数量失败:', error);
      return '0';
    }
  };

  return (
    <div className="mb-4">
      <h3 className="text-lg font-semibold mb-4">授权内容预览</h3>
      <div className="space-y-3">
        <div className="bg-gray-50 p-3 sm:p-4 rounded-lg">
          <h4 className="font-medium mb-2 text-sm sm:text-base">代币信息</h4>
          <p className="text-xs sm:text-sm">名称: {tokenInfo?.name || '加载中...'}</p>
          <p className="text-xs sm:text-sm">符号: {tokenInfo?.symbol || '加载中...'}</p>
        </div>

        <div className="bg-gray-50 p-3 sm:p-4 rounded-lg">
          <h4 className="font-medium mb-2 text-sm sm:text-base">授权详情</h4>
          <p className="text-xs sm:text-sm break-all">授权给: {spenderAddress}</p>
          <p className="text-xs sm:text-sm">授权数量: {value ? formatValue(value, tokenInfo) : '无限'}</p>
          <p className="text-xs sm:text-sm">授权方式: {method === 'permit' ? 'EIP-2612 标准' : '传统 approve'}</p>
          {deadline && (
            <p className="text-xs sm:text-sm">过期时间: {new Date(deadline * 1000).toLocaleString()}</p>
          )}
        </div>

        <div className="bg-gray-50 p-3 sm:p-4 rounded-lg">
          <h4 className="font-medium mb-2 text-sm sm:text-base">费用估算</h4>
          <p className="text-xs sm:text-sm">预估 Gas 费用: {gasEstimate} ETH</p>
        </div>

        {supportsPermit && accountAddress && (
          <div className="bg-gray-50 p-3 sm:p-4 rounded-lg">
            <h4 className="font-medium mb-2 text-sm sm:text-base">您的代币余额</h4>
            <TokenBalance 
              tokenAddress={tokenAddress}
              accountAddress={accountAddress}
              className="text-blue-600 text-xs sm:text-sm"
            />
          </div>
        )}

        <div className="flex justify-end space-x-3 sm:space-x-4 mt-6">
          <button
            onClick={onClose}
            className="px-3 sm:px-4 py-2 bg-gray-200 text-gray-700 rounded hover:bg-gray-300 text-sm sm:text-base"
          >
            取消
          </button>
          <button
            onClick={onConfirm}
            className="px-3 sm:px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600 text-sm sm:text-base"
          >
            确认授权
          </button>
        </div>
      </div>
    </div>
  );
}