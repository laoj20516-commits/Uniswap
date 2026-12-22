// DirectWalletSigningComponent.tsx
import React, { useState, useEffect } from 'react';
import { useAccount, useWalletClient } from 'wagmi';
import { ethers } from 'ethers';
import { AllowanceTransfer, PermitSingle } from '@uniswap/permit2-sdk';
import { toast } from 'react-hot-toast';

// 添加 window.ethereum 的类型声明
declare global {
  interface Window {
    ethereum?: any;
  }
}

// Uniswap Permit2 合约地址
const PERMIT2_ADDRESS = '0x000000000022D473030F116dDEE9F6B43aC78BA3';

interface PermitData {
  owner: string;
  spender: string;
  value: string;
  nonce: string;
  deadline: string;
  v: number;
  r: string;
  s: string;
  signature: string;
}

interface DirectWalletSigningComponentProps {
  spender?: string;
  amount?: string;
  deadlineSeconds?: number;
  onSignComplete?: (data: PermitData) => void;
  onFallback?: (error: Error) => void;
  onError?: (error: Error) => void;
}

const SUPPORTED_TOKENS = {
  DAI: '0x6B175474E89094C44Da98b954EedeAC495271d0F',
  USDC: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
  USDT: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
  WETH: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
};

const DirectWalletSigningComponent: React.FC<DirectWalletSigningComponentProps> = ({
  spender = '0x0000000000000000000000000000000000000000',
  amount = '1000000000000000000',
  deadlineSeconds = 3600,
  onSignComplete,
  onFallback,
  onError
}) => {
  const { address: account, isConnected } = useAccount();
  const { data: walletClient } = useWalletClient();
  const [selectedToken, setSelectedToken] = useState<string | undefined>(SUPPORTED_TOKENS.DAI);
  const [tokenInfo, setTokenInfo] = useState<{ name: string; symbol: string; decimals: number } | null>(null);
  const [chainId, setChainId] = useState<number | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchChainId = async () => {
      if (window.ethereum) {
        try {
          const provider = new ethers.providers.Web3Provider(window.ethereum);
          const network = await provider.getNetwork();
          setChainId(network.chainId);
        } catch (err) {
          console.error('获取链ID失败:', err);
          setError('获取链ID失败');
        }
      }
    };
    fetchChainId();
  }, []);

  useEffect(() => {
    const fetchTokenInfo = async () => {
      if (!selectedToken || !window.ethereum) return;

      try {
        setLoading(true);
        setError(null);

        const provider = new ethers.providers.Web3Provider(window.ethereum);
        const contract = new ethers.Contract(
          selectedToken,
          [
            'function name() view returns (string)',
            'function symbol() view returns (string)',
            'function decimals() view returns (uint8)',
          ],
          provider
        );

        // 对于 DAI，使用默认值
        if (selectedToken === SUPPORTED_TOKENS.DAI) {
          setTokenInfo({
            name: 'Dai Stablecoin',
            symbol: 'DAI',
            decimals: 18
          });
          return;
        }

        const [name, symbol, decimals] = await Promise.all([
          contract.name(),
          contract.symbol(),
          contract.decimals(),
        ]);

        setTokenInfo({ name, symbol, decimals: Number(decimals) });
      } catch (error) {
        console.error('获取代币信息失败:', error);
        setError('获取代币信息失败，请确保在正确的网络上');
      } finally {
        setLoading(false);
      }
    };

    fetchTokenInfo();
  }, [selectedToken]);

  const signPermit = async () => {
    if (!isConnected) {
      setError('请先连接钱包');
      return;
    }

    if (!selectedToken) {
      setError('请选择代币');
      return;
    }

    if (!window.ethereum || !chainId || !account) {
      setError('系统错误，请确保钱包已连接');
      return;
    }

    try {
      setLoading(true);
      setError(null);

      const provider = new ethers.providers.Web3Provider(window.ethereum);
      const signer = provider.getSigner();

      // 使用 Permit2 SDK 的静态方法
      const permitData = AllowanceTransfer.getPermitData(
        {
          details: {
            token: selectedToken,
            amount: ethers.BigNumber.from(amount),
            expiration: ethers.BigNumber.from(Math.floor(Date.now() / 1000) + deadlineSeconds),
            nonce: ethers.BigNumber.from(0),
          },
          spender,
          sigDeadline: ethers.BigNumber.from(Math.floor(Date.now() / 1000) + deadlineSeconds),
        },
        PERMIT2_ADDRESS,
        chainId
      );

      // 使用 ethers 签名
      const signature = await signer._signTypedData(
        permitData.domain,
        permitData.types,
        permitData.values
      );

      // 解析签名
      const sig = ethers.utils.splitSignature(signature);

      const permitResult: PermitData = {
        owner: account,
        spender,
        value: amount,
        nonce: '0',
        deadline: ethers.BigNumber.from(Math.floor(Date.now() / 1000) + deadlineSeconds).toString(),
        v: sig.v,
        r: sig.r,
        s: sig.s,
        signature,
      };

      if (onSignComplete) {
        onSignComplete(permitResult);
      }

      toast.success('签名成功！');
    } catch (err) {
      console.error('签名失败:', err);
      setError(err instanceof Error ? err.message : '签名失败，请检查网络连接');
      if (onError) {
        onError(err instanceof Error ? err : new Error('签名失败'));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      {!isConnected ? (
        <div>
          <strong>请先连接钱包</strong>
        </div>
      ) : (
        <div>
          <div>
            <label htmlFor="token-select">选择代币：</label>
            <select
              id="token-select"
              value={selectedToken}
              onChange={(e) => setSelectedToken(e.target.value)}
              disabled={loading}
              title="选择要签名的代币"
            >
              <option value="">请选择代币</option>
              {Object.entries(SUPPORTED_TOKENS).map(([symbol, address]) => (
                <option key={address} value={address}>
                  {symbol}
                </option>
              ))}
            </select>
          </div>

          {selectedToken && tokenInfo && (
            <div>
              <p>代币信息：</p>
              <ul>
                <li>名称：{tokenInfo.name}</li>
                <li>符号：{tokenInfo.symbol}</li>
                <li>小数位：{tokenInfo.decimals}</li>
              </ul>
            </div>
          )}

          <button 
            onClick={signPermit}
            disabled={loading || !isConnected || !selectedToken}
          >
            {loading ? '处理中...' : '签名 Permit2'}
          </button>

          {error && <div>❌ {error}</div>}
        </div>
      )}
    </div>
  );
};

export default DirectWalletSigningComponent;