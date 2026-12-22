import React, { useState, useCallback, useEffect } from 'react';
import { useAccount, useSignTypedData, useReadContract, useWriteContract, useChainId } from 'wagmi';
import { parseEther, formatEther } from 'viem';
import { TokenBalance } from './TokenBalance';
import { erc20ExtendedAbi } from '../erc20ExtendedAbi';

// EIP-2612 类型定义
const EIP712Domain = [
  { name: 'name', type: 'string' },
  { name: 'version', type: 'string' },
  { name: 'chainId', type: 'uint256' },
  { name: 'verifyingContract', type: 'address' }
] as const;

const Permit = [
  { name: 'owner', type: 'address' },
  { name: 'spender', type: 'address' },
  { name: 'value', type: 'uint256' },
  { name: 'nonce', type: 'uint256' },
  { name: 'deadline', type: 'uint256' }
] as const;

// 签名类型定义
interface EIP712Signature {
  v: number;
  r: `0x${string}`;
  s: `0x${string}`;
}

interface SignaturePreview {
  tokenName: string;
  tokenSymbol: string;
  spenderAddress: string;
  amount: string;
  deadline: string;
  method: 'permit' | 'approve';
}

interface SmartAuthorizerProps {
  tokenAddress: `0x${string}`;
  spenderAddress: `0x${string}`;
  value?: string | number;
  deadlineDays?: number;
  maxAllowance?: boolean;
  onSuccess?: (data: any) => void;
  onError?: (error: Error) => void;
  buttonText?: string;
  className?: string;
  fallbackToApprove?: boolean;
  showMethod?: boolean;
  showPreview?: boolean;
}

/**
 * 智能授权组件 - 自动选择最佳授权方式，显示对应的授权预览
 * 
 * 这个组件会自动检测代币是否支持EIP-2612，如果支持则使用Permit，
 * 否则回退到传统的approve方法（可配置关闭）
 */
export function SmartAuthorizer({
  tokenAddress,
  spenderAddress,
  value,
  deadlineDays = 7,
  maxAllowance = false,
  onSuccess,
  onError,
  buttonText = '授权',
  className = '',
  fallbackToApprove = true,
  showMethod = false,
  showPreview = true
}: SmartAuthorizerProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [method, setMethod] = useState<'permit' | 'approve'>('approve');
  const [supportsPermit, setSupportsPermit] = useState(false);
  const [nonce, setNonce] = useState<bigint | null>(null);
  const [showSignaturePreview, setShowSignaturePreview] = useState(false);
  const [signaturePreview, setSignaturePreview] = useState<SignaturePreview | null>(null);
  const { address } = useAccount();
  const { signTypedData } = useSignTypedData();
  const { writeContract } = useWriteContract();
  const chainId = useChainId();

  // 检测代币是否支持 EIP-2612
  const { data: tokenName } = useReadContract({
    address: tokenAddress,
    abi: erc20ExtendedAbi,
    functionName: 'name'
  });

  const { data: tokenSymbol } = useReadContract({
    address: tokenAddress,
    abi: erc20ExtendedAbi,
    functionName: 'symbol'
  });

  // 获取 nonce
  const { data: currentNonce } = useReadContract({
    address: tokenAddress,
    abi: erc20ExtendedAbi,
    functionName: 'nonces',
    args: [address || '0x0000000000000000000000000000000000000000']
  });

  useEffect(() => {
    if (currentNonce !== undefined) {
      setNonce(currentNonce);
      setSupportsPermit(true);
      setMethod('permit');
    } else {
      setSupportsPermit(false);
      setMethod('approve');
    }
  }, [currentNonce]);

  // 获取当前授权额度
  const { data: allowance } = useReadContract({
    address: tokenAddress,
    abi: erc20ExtendedAbi,
    functionName: 'allowance',
    args: [address || '0x0000000000000000000000000000000000000000', spenderAddress]
  });

  const handleAuthorize = useCallback(async () => {
    try {
      setIsLoading(true);

      const amount = maxAllowance 
        ? BigInt('115792089237316195423570985008687907853269984665640564039457584007913129639935')
        : value 
          ? parseEther(value.toString())
          : BigInt('115792089237316195423570985008687907853269984665640564039457584007913129639935');

      if (supportsPermit && nonce !== null) {
        const deadline = BigInt(Math.floor(Date.now() / 1000) + deadlineDays * 24 * 60 * 60);
        
        // 设置签名预览内容
        setSignaturePreview({
          tokenName: tokenName as string,
          tokenSymbol: tokenSymbol as string,
          spenderAddress,
          amount: maxAllowance ? '无限' : formatEther(amount),
          deadline: new Date(Number(deadline) * 1000).toLocaleString(),
          method: 'permit'
        });
        
        setShowSignaturePreview(true);
      } else {
        if (!fallbackToApprove) {
          throw new Error('Token does not support permit and fallback to approve is disabled');
        }
        
        // 设置签名预览内容
        setSignaturePreview({
          tokenName: tokenName as string,
          tokenSymbol: tokenSymbol as string,
          spenderAddress,
          amount: maxAllowance ? '无限' : formatEther(amount),
          deadline: '无限制',
          method: 'approve'
        });
        
        setShowSignaturePreview(true);
      }
    } catch (error) {
      setIsLoading(false);
      onError?.(error as Error);
    }
  }, [
    value,
    maxAllowance,
    spenderAddress,
    onError,
    tokenAddress,
    onSuccess,
    supportsPermit,
    fallbackToApprove,
    nonce,
    address,
    tokenName,
    tokenSymbol,
    deadlineDays,
    signTypedData,
    writeContract,
    chainId
  ]);

  const handleConfirmSignature = useCallback(async () => {
    try {
      if (!signaturePreview) return;

      const amount = maxAllowance 
        ? BigInt('115792089237316195423570985008687907853269984665640564039457584007913129639935')
        : value 
          ? parseEther(value.toString())
          : BigInt('115792089237316195423570985008687907853269984665640564039457584007913129639935');

      if (supportsPermit && nonce !== null) {
        const deadline = BigInt(Math.floor(Date.now() / 1000) + deadlineDays * 24 * 60 * 60);

        const signature = await signTypedData({
          domain: {
            name: tokenName as string,
            version: '1',
            chainId: BigInt(chainId || 1),
            verifyingContract: tokenAddress
          },
          types: {
            EIP712Domain,
            Permit
          },
          primaryType: 'Permit',
          message: {
            owner: address || '0x0000000000000000000000000000000000000000',
            spender: spenderAddress,
            value: amount,
            nonce,
            deadline
          }
        }) as unknown as EIP712Signature;

        const result = await writeContract({
          address: tokenAddress,
          abi: erc20ExtendedAbi,
          functionName: 'permit',
          args: [
            address || '0x0000000000000000000000000000000000000000',
            spenderAddress,
            amount,
            deadline,
            signature.v,
            signature.r,
            signature.s
          ]
        });

        setIsLoading(false);
        setShowSignaturePreview(false);
        onSuccess?.(result);
      } else {
        const result = await writeContract({
          address: tokenAddress,
          abi: erc20ExtendedAbi,
          functionName: 'approve',
          args: [spenderAddress, amount]
        });

        setIsLoading(false);
        setShowSignaturePreview(false);
        onSuccess?.(result);
      }
    } catch (error) {
      setIsLoading(false);
      setShowSignaturePreview(false);
      onError?.(error as Error);
    }
  }, [
    signaturePreview,
    maxAllowance,
    value,
    supportsPermit,
    nonce,
    tokenName,
    chainId,
    tokenAddress,
    address,
    spenderAddress,
    deadlineDays,
    signTypedData,
    writeContract,
    onSuccess,
    onError
  ]);

  return (
    <div className="flex flex-col items-center justify-center">
      <button
        onClick={handleAuthorize}
        disabled={isLoading || (!supportsPermit && !fallbackToApprove)}
        className={`${className} ${isLoading ? 'opacity-70 cursor-not-allowed' : ''}`}
      >
        {isLoading ? '授权中...' : showMethod ? `${buttonText} (${method})` : buttonText}
      </button>

      {showSignaturePreview && signaturePreview && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white p-6 rounded-lg shadow-lg max-w-md w-full">
            <h3 className="text-lg font-semibold mb-4">授权内容预览</h3>
            <div className="space-y-2">
              <p>代币名称: {signaturePreview.tokenName}</p>
              <p>代币符号: {signaturePreview.tokenSymbol}</p>
              <p>授权给: {signaturePreview.spenderAddress}</p>
              <p>授权数量: {signaturePreview.amount}</p>
              <p>过期时间: {signaturePreview.deadline}</p>
              <p>授权方式: {signaturePreview.method === 'permit' ? 'EIP-2612' : '传统 approve'}</p>
            </div>
            <div className="mt-6 flex justify-end space-x-4">
              <button
                onClick={() => setShowSignaturePreview(false)}
                className="px-4 py-2 border rounded-md hover:bg-gray-100"
              >
                取消
              </button>
              <button
                onClick={handleConfirmSignature}
                disabled={isLoading}
                className="px-4 py-2 bg-blue-500 text-white rounded-md hover:bg-blue-600 disabled:opacity-50"
              >
                {isLoading ? '处理中...' : '确认授权'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default SmartAuthorizer;