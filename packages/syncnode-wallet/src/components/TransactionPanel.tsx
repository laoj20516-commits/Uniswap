import React, { useState } from 'react';
import { useAccount, useWalletClient } from 'wagmi';
import { parseEther, formatEther, hexToString, stringToHex, keccak256, encodeAbiParameters, parseAbiParameters } from 'viem';
import toast from 'react-hot-toast';

type SignatureType = 'message' | 'typedData' | 'hash' | 'batch' | 'custom';

const EIP712_DOMAIN = {
  name: 'Web3 Wallet',
  version: '1',
  chainId: 1,
} as const;

const TYPED_DATA = {
  domain: EIP712_DOMAIN,
  primaryType: 'Person' as const,
  types: {
    Person: [
      { name: 'name', type: 'string' },
      { name: 'wallet', type: 'address' },
    ],
  },
  message: {
    name: 'Web3 用户',
    wallet: '0x0000000000000000000000000000000000000000',
  },
} as const;

const CUSTOM_TYPED_DATA = {
  domain: EIP712_DOMAIN,
  primaryType: 'Transaction' as const,
  types: {
    Transaction: [
      { name: 'from', type: 'address' },
      { name: 'to', type: 'address' },
      { name: 'value', type: 'uint256' },
      { name: 'nonce', type: 'uint256' },
      { name: 'deadline', type: 'uint256' },
    ],
  },
  message: {
    from: '0x0000000000000000000000000000000000000000' as `0x${string}`,
    to: '0x0000000000000000000000000000000000000000' as `0x${string}`,
    value: BigInt(0),
    nonce: BigInt(0),
    deadline: BigInt(0),
  },
} as const;

export function TransactionPanel() {
  const { address } = useAccount();
  const { data: walletClient } = useWalletClient();
  const [recipient, setRecipient] = useState('');
  const [amount, setAmount] = useState('');
  const [message, setMessage] = useState('Hello, Web3!');
  const [batchMessages, setBatchMessages] = useState<string[]>(['Message 1', 'Message 2', 'Message 3']);
  const [signatureType, setSignatureType] = useState<SignatureType>('message');
  const [isLoading, setIsLoading] = useState(false);

  const handleSendTransaction = async () => {
    if (!walletClient || !address) {
      toast.error('请先连接钱包');
      return;
    }

    if (!recipient || !amount) {
      toast.error('请输入接收地址和金额');
      return;
    }

    try {
      setIsLoading(true);
      const hash = await walletClient.sendTransaction({
        to: recipient as `0x${string}`,
        value: parseEther(amount),
      });
      toast.success(`交易已发送: ${hash}`);
    } catch (error) {
      console.error('发送交易失败:', error);
      toast.error('发送交易失败');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSignMessage = async () => {
    if (!walletClient || !address) {
      toast.error('请先连接钱包');
      return;
    }

    try {
      setIsLoading(true);
      let signature;

      switch (signatureType) {
        case 'message':
          signature = await walletClient.signMessage({
            account: address,
            message,
          });
          toast.success(`消息签名成功: ${signature}`);
          break;

        case 'typedData':
          const typedData = {
            ...TYPED_DATA,
            message: {
              ...TYPED_DATA.message,
              wallet: address,
            },
          };
          signature = await walletClient.signTypedData({
            account: address,
            domain: typedData.domain,
            primaryType: typedData.primaryType,
            types: typedData.types,
            message: typedData.message,
          });
          toast.success(`类型化数据签名成功: ${signature}`);
          break;

        case 'hash':
          // 先计算消息的 keccak256 哈希
          const messageHash = keccak256(stringToHex(message));
          signature = await walletClient.signMessage({
            account: address,
            message: messageHash,
          });
          toast.success(`哈希签名成功: ${signature}`);
          break;

        case 'batch':
          // 批量签名多条消息
          const signatures = await Promise.all(
            batchMessages.map(msg =>
              walletClient.signMessage({
                account: address,
                message: msg,
              })
            )
          );
          toast.success(`批量签名成功: ${signatures.join(', ')}`);
          break;

        case 'custom':
          // 自定义 EIP-712 类型签名
          const now = Math.floor(Date.now() / 1000);
          const customData = {
            ...CUSTOM_TYPED_DATA,
            message: {
              from: address,
              to: (recipient || '0x0000000000000000000000000000000000000000') as `0x${string}`,
              value: BigInt(amount ? parseEther(amount) : 0),
              nonce: BigInt(1),
              deadline: BigInt(now + 3600), // 1小时后过期
            },
          };
          signature = await walletClient.signTypedData({
            account: address,
            domain: customData.domain,
            primaryType: customData.primaryType,
            types: customData.types,
            message: customData.message,
          });
          toast.success(`自定义类型签名成功: ${signature}`);
          break;
      }
    } catch (error) {
      console.error('签名失败:', error);
      toast.error('签名失败');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="p-4 bg-white rounded-lg shadow-md">
      <h2 className="text-lg font-semibold mb-4">交易操作</h2>
      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            接收地址
          </label>
          <input
            type="text"
            value={recipient}
            onChange={(e) => setRecipient(e.target.value)}
            placeholder="0x..."
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            金额 (ETH)
          </label>
          <input
            type="number"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.1"
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1" id="signature-type-label">
            签名类型
          </label>
          <select
            value={signatureType}
            onChange={(e) => setSignatureType(e.target.value as SignatureType)}
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            aria-labelledby="signature-type-label"
          >
            <option value="message">普通消息签名</option>
            <option value="typedData">类型化数据签名 (EIP-712)</option>
            <option value="hash">哈希签名</option>
            <option value="batch">批量签名</option>
            <option value="custom">自定义类型签名</option>
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            签名消息
          </label>
          {signatureType === 'batch' ? (
            <div className="space-y-2">
              {batchMessages.map((msg, index) => (
                <input
                  key={index}
                  type="text"
                  value={msg}
                  onChange={(e) => {
                    const newMessages = [...batchMessages];
                    newMessages[index] = e.target.value;
                    setBatchMessages(newMessages);
                  }}
                  placeholder={`消息 ${index + 1}`}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              ))}
            </div>
          ) : (
            <input
              type="text"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="输入要签名的消息"
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          )}
        </div>
        <div className="flex space-x-4">
          <button
            onClick={handleSendTransaction}
            disabled={isLoading}
            className="flex-1 py-2 px-4 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
          >
            {isLoading ? '发送中...' : '发送交易'}
          </button>
          <button
            onClick={handleSignMessage}
            disabled={isLoading}
            className="flex-1 py-2 px-4 bg-green-600 text-white rounded hover:bg-green-700 disabled:opacity-50"
          >
            {isLoading ? '签名中...' : '签名消息'}
          </button>
        </div>
      </div>
    </div>
  );
} 