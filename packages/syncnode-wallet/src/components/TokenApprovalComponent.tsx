import React, { useState } from 'react';
import {
  useAccount,
  useWriteContract,
  useWaitForTransactionReceipt
} from 'wagmi';
import { parseUnits } from 'viem';
import { erc20Abi } from '../generated';

interface ApprovalResult {
  hash: string;
  receipt: {
    status: 'success' | 'reverted';
    transactionHash: string;
    blockNumber: number;
    gasUsed: bigint;
    effectiveGasPrice: bigint;
  };
}

interface TokenApprovalComponentProps {
  onApprovalComplete: (result: ApprovalResult | null, error: Error | null) => void;
  onLoadingChange?: (isLoading: boolean) => void;
}

const TokenApprovalComponent: React.FC<TokenApprovalComponentProps> = ({ 
  onApprovalComplete, 
  onLoadingChange 
}) => {
  const { address, isConnected } = useAccount();
  const { writeContract } = useWriteContract();
  const [approveHash, setApproveHash] = useState<`0x${string}` | undefined>(undefined);
  const { data: approveReceipt } = useWaitForTransactionReceipt({
    hash: approveHash,
  });

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const approveToken = async () => {
    try {
      setIsLoading(true);
      if (onLoadingChange) onLoadingChange(true);
      setError(null);

      if (!isConnected || !address) {
        throw new Error('请先连接钱包');
      }

      const tokenAddress = '0x6B175474E89094C44Da98b954EedeAC495271d0F'; // DAI token address
      const spenderAddress = '0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D'; // Uniswap Router address
      const amount = parseUnits('1', 18); // 1 DAI

      if (!tokenAddress || !spenderAddress) {
        throw new Error('代币地址或授权地址无效');
      }

      const result = await writeContract({
        address: tokenAddress,
        abi: erc20Abi,
        functionName: 'approve',
        args: [spenderAddress, amount],
      });

      if (result === undefined) {
        throw new Error('授权交易发送失败');
      }

      setApproveHash(result);
      console.log('授权交易已发送，交易哈希:', result);

    } catch (error) {
      console.error('授权过程中出错:', error);
      const errorMessage = error instanceof Error ? error.message : '未知错误';
      setError(errorMessage);
      
      // 处理用户拒绝交易的情况
      if (errorMessage.includes('User denied') || errorMessage.includes('4001')) {
        setError('您已取消授权请求');
      } else {
        setError(`发生错误: ${errorMessage}`);
      }
      
      if (typeof onApprovalComplete === 'function') {
        onApprovalComplete(null, error instanceof Error ? error : new Error(errorMessage));
      }
    } finally {
      setIsLoading(false);
      if (onLoadingChange) onLoadingChange(false);
    }
  };

  // 当交易确认时调用回调
  React.useEffect(() => {
    if (approveReceipt && typeof onApprovalComplete === 'function' && approveHash) {
      onApprovalComplete({ 
        hash: approveHash, 
        receipt: {
          status: approveReceipt.status,
          transactionHash: approveReceipt.transactionHash,
          blockNumber: Number(approveReceipt.blockNumber),
          gasUsed: approveReceipt.gasUsed,
          effectiveGasPrice: approveReceipt.effectiveGasPrice
        }
      }, null);
    }
  }, [approveReceipt, approveHash, onApprovalComplete]);

  return (
    <div>
      {error && (
        <div style={{ 
          color: 'red', 
          padding: '10px', 
          marginBottom: '10px',
          backgroundColor: '#ffebee',
          borderRadius: '4px'
        }}>
          {error}
        </div>
      )}
      <button
        onClick={approveToken}
        disabled={isLoading || !isConnected}
        style={{
          padding: '10px 20px',
          backgroundColor: isLoading ? '#ccc' : '#4CAF50',
          color: 'white',
          border: 'none',
          borderRadius: '4px',
          cursor: isLoading || !isConnected ? 'not-allowed' : 'pointer'
        }}
      >
        {isLoading ? '处理中...' : '授权代币'}
      </button>
      {approveHash && (
        <div style={{ marginTop: '10px' }}>
          <p>交易哈希: {approveHash}</p>
          {approveReceipt && (
            <p>交易状态: {approveReceipt.status === 'success' ? '成功' : '失败'}</p>
          )}
        </div>
      )}
    </div>
  );
};

export default TokenApprovalComponent; 