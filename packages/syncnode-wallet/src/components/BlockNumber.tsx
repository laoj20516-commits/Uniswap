import React, { useEffect, useState } from 'react';
import { mainnetClient } from '../lib/viemClient';

export function BlockNumber() {
  const [blockNumber, setBlockNumber] = useState<bigint | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchBlockNumber() {
      try {
        const number = await mainnetClient.getBlockNumber();
        setBlockNumber(number);
      } catch (err) {
        setError(err instanceof Error ? err.message : '获取区块号失败');
      }
    }

    fetchBlockNumber();
  }, []);

  if (error) {
    return <div className="text-red-500">错误: {error}</div>;
  }

  if (!blockNumber) {
    return <div className="text-gray-500">加载中...</div>;
  }

  return (
    <div className="text-sm text-gray-600">
      当前区块号: {blockNumber.toString()}
    </div>
  );
} 