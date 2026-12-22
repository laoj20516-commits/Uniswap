import React, { useState, useCallback, useEffect } from 'react';
import { useConnect, useAccount, useSignTypedData, useReadContract, useWriteContract, useChainId } from 'wagmi';
import { parseEther, formatEther } from 'viem';
import { toast } from 'react-hot-toast';
import { erc20ExtendedAbi } from '../erc20ExtendedAbi';
import { AuthorizationPreview } from './AuthorizationPreview';
import { ConnectButton } from '@rainbow-me/rainbowkit';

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

interface SignaturePreview {
  tokenName: string;
  tokenSymbol: string;
  spenderAddress: string;
  amount: string;
  deadline: string;
  method: 'permit' | 'approve';
}

interface WalletConnectWithSmartAuthorizeProps {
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
  onAuthorize?: () => void;
}

export function WalletConnectWithSmartAuthorize({
  tokenAddress,
  spenderAddress,
  value,
  deadlineDays = 7,
  maxAllowance = false,
  onSuccess,
  onError,
  buttonText = '连接钱包',
  className = '',
  fallbackToApprove = true,
  showMethod = false,
  showPreview = true,
  onAuthorize
}: WalletConnectWithSmartAuthorizeProps) {
  const { isConnected, address } = useAccount();
  const { connect, connectors } = useConnect();
  const { signTypedData } = useSignTypedData();
  const { writeContract } = useWriteContract();
  const chainId = useChainId();
  
  const [isConnecting, setIsConnecting] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [supportsPermit, setSupportsPermit] = useState(false);
  const [nonce, setNonce] = useState<bigint | null>(null);
  const [showSignaturePreview, setShowSignaturePreview] = useState(false);
  const [deadline, setDeadline] = useState<number | undefined>();
  const [signaturePreview, setSignaturePreview] = useState<SignaturePreview | null>(null);
  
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
    } else {
      setSupportsPermit(false);
    }
  }, [currentNonce]);

  const handleConnect = useCallback(async () => {
    try {
      setIsConnecting(true);
      // 尝试连接所有可用的钱包
      for (const connector of connectors) {
        try {
          await connect({ connector });
          toast.success('钱包连接成功！');
          return; // 如果连接成功，直接返回
        } catch (error) {
          console.error(`连接 ${connector.name} 失败:`, error);
          // 继续尝试下一个钱包
        }
      }
      // 如果所有钱包都连接失败
      toast.error('无法连接到任何钱包，请确保已安装钱包插件');
    } catch (error) {
      console.error('钱包连接失败:', error);
      toast.error('钱包连接失败: ' + (error instanceof Error ? error.message : '未知错误'));
    } finally {
      setIsConnecting(false);
    }
  }, [connect, connectors]);

  const handleAuthorize = useCallback(async () => {
    try {
      setIsLoading(true);
      const amount = maxAllowance 
        ? BigInt('115792089237316195423570985008687907853269984665640564039457584007913129639935')
        : value 
          ? parseEther(value.toString())
          : BigInt('115792089237316195423570985008687907853269984665640564039457584007913129639935');

      const deadlineTimestamp = Math.floor(Date.now() / 1000) + deadlineDays * 24 * 60 * 60;
      setDeadline(deadlineTimestamp);

      console.log('supportsPermit:', supportsPermit);
      console.log('nonce:', nonce);

      if (supportsPermit && nonce !== null) {
        console.log('进入签名逻辑');
        // 设置签名预览数据
        setSignaturePreview({
          tokenName: tokenName as string,
          tokenSymbol: tokenSymbol as string,
          spenderAddress,
          amount: formatEther(amount),
          deadline: new Date(deadlineTimestamp * 1000).toLocaleString(),
          method: 'permit'
        });
        setShowSignaturePreview(true);
      } else {
        // 如果不支持 EIP-2612，直接使用传统 approve
        const result = await writeContract({
          address: tokenAddress,
          abi: erc20ExtendedAbi,
          functionName: 'approve',
          args: [spenderAddress, amount]
        });
        
        setIsLoading(false);
        onSuccess?.(result);
      }
    } catch (error) {
      console.error('授权失败:', error);
      setIsLoading(false);
      onError?.(error as Error);
      toast.error('授权失败: ' + (error instanceof Error ? error.message : '未知错误'));
    }
  }, [
    value,
    maxAllowance,
    spenderAddress,
    onError,
    tokenAddress,
    onSuccess,
    supportsPermit,
    nonce,
    deadlineDays,
    writeContract,
    tokenName,
    tokenSymbol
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
        }) as unknown as `0x${string}`;

        // 从签名中提取 v, r, s
        const v = Number('0x' + signature.slice(130, 132));
        const r = signature.slice(0, 66) as `0x${string}`;
        const s = ('0x' + signature.slice(66, 130)) as `0x${string}`;

        const result = await writeContract({
          address: tokenAddress,
          abi: erc20ExtendedAbi,
          functionName: 'permit',
          args: [
            address || '0x0000000000000000000000000000000000000000',
            spenderAddress,
            amount,
            deadline,
            v,
            r,
            s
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

  if (!isConnected) {
    return (
      <div className={className}>
        <button
          onClick={handleConnect}
          disabled={isConnecting}
          className="w-full sm:w-auto px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 disabled:opacity-50 text-sm sm:text-base"
        >
          {isConnecting ? '连接中...' : buttonText}
        </button>
      </div>
    );
  }

  return (
    <div className={className}>
      {!isConnected ? (
        <ConnectButton />
      ) : (
        <div className="space-y-4">
          <button
            onClick={handleAuthorize}
            disabled={isLoading}
            className="w-full bg-blue-500 text-white py-2 px-4 rounded hover:bg-blue-600 disabled:opacity-50"
          >
            {isLoading ? '处理中...' : buttonText}
          </button>

          {showSignaturePreview && signaturePreview && (
            <AuthorizationPreview
              tokenAddress={tokenAddress}
              spenderAddress={spenderAddress}
              value={signaturePreview.amount}
              deadline={deadline}
              method={signaturePreview.method}
              onClose={() => setShowSignaturePreview(false)}
              onConfirm={handleConfirmSignature}
              supportsPermit={supportsPermit}
              accountAddress={address}
            />
          )}
        </div>
      )}
    </div>
  );
}

export default WalletConnectWithSmartAuthorize; 