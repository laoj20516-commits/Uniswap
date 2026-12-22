import React, { useEffect, useState } from 'react';
import { getDefaultWalletClient } from '../lib/walletClient';
import { formatEther } from 'viem';
import { mainnetClient } from '../lib/viemClient';

interface WalletInfo {
  addresses: string[] | null;
  balance: bigint | null;
  error: string | null;
}

export function WalletInfo() {
  const [info, setInfo] = useState<WalletInfo>({
    addresses: null,
    balance: null,
    error: null
  });

  useEffect(() => {
    async function fetchWalletInfo() {
      try {
        const walletClient = getDefaultWalletClient();
        if (!walletClient) {
          setInfo({
            addresses: [],
            balance: null,
            error: '未连接钱包'
          });
          return;
        }
        
        // 获取账户地址
        const addresses = await walletClient.getAddresses();
        
        if (addresses.length > 0) {
          // 使用 publicClient 获取账户余额
          const balance = await mainnetClient.getBalance({
            address: addresses[0]
          });

          setInfo({
            addresses,
            balance,
            error: null
          });
        } else {
          setInfo({
            addresses: [],
            balance: null,
            error: '未连接钱包'
          });
        }
      } catch (err) {
        setInfo({
          addresses: null,
          balance: null,
          error: err instanceof Error ? err.message : '获取钱包信息失败'
        });
      }
    }

    fetchWalletInfo();
    // 每 15 秒更新一次数据
    const interval = setInterval(fetchWalletInfo, 15000);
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
      <h2 className="text-lg font-semibold mb-4">钱包信息</h2>
      <div className="space-y-2">
        <div className="flex justify-between">
          <span className="text-gray-600">账户地址:</span>
          <span className="font-medium">
            {info.addresses && info.addresses.length > 0 
              ? `${info.addresses[0].slice(0, 6)}...${info.addresses[0].slice(-4)}`
              : '未连接'}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-gray-600">ETH 余额:</span>
          <span className="font-medium">
            {info.balance 
              ? `${parseFloat(formatEther(info.balance)).toFixed(4)} ETH` 
              : '加载中...'}
          </span>
        </div>
      </div>
    </div>
  );
} 