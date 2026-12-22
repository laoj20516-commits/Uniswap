import React, { useEffect, useState } from 'react';
import { mainnetClient } from '../lib/viemClient';
import { formatEther } from 'viem';

interface NetworkInfo {
  blockNumber: bigint | null;
  gasPrice: bigint | null;
  networkName: string;
  error: string | null;
}

export function BlockchainInfo() {
  const [info, setInfo] = useState<NetworkInfo>({
    blockNumber: null,
    gasPrice: null,
    networkName: 'Ethereum Mainnet',
    error: null
  });

  useEffect(() => {
    async function fetchBlockchainInfo() {
      try {
        // 获取区块号
        const blockNumber = await mainnetClient.getBlockNumber();
        
        // 获取当前 gas 价格
        const gasPrice = await mainnetClient.getGasPrice();

        setInfo(prev => ({
          ...prev,
          blockNumber,
          gasPrice,
          error: null
        }));
      } catch (err) {
        setInfo(prev => ({
          ...prev,
          error: err instanceof Error ? err.message : '获取区块链信息失败'
        }));
      }
    }

    fetchBlockchainInfo();
    // 每 15 秒更新一次数据
    const interval = setInterval(fetchBlockchainInfo, 15000);
    return () => clearInterval(interval);
  }, []);

  if (info.error) {
    return (
      <div className="p-4 bg-red-50 rounded-lg">
        <div className="text-red-500">错误: {info.error}</div>
      </div>
    );
  }

  return (
    <div className="p-4 bg-white rounded-lg shadow-md">
      <h2 className="text-lg font-semibold mb-4">区块链信息</h2>
      <div className="space-y-2">
        <div className="flex justify-between">
          <span className="text-gray-600">网络:</span>
          <span className="font-medium">{info.networkName}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-gray-600">当前区块:</span>
          <span className="font-medium">
            {info.blockNumber ? info.blockNumber.toString() : '加载中...'}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-gray-600">Gas 价格:</span>
          <span className="font-medium">
            {info.gasPrice 
              ? `${parseFloat(formatEther(info.gasPrice)).toFixed(9)} ETH` 
              : '加载中...'}
          </span>
        </div>
      </div>
    </div>
  );
} 