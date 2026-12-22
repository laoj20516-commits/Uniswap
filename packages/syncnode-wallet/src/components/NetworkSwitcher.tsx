import React, { useState } from 'react';
import { useAccount, useSwitchChain } from 'wagmi';
import { 
  mainnet,
  polygon,
  optimism,
  arbitrum,
  base,
  sepolia,
  bsc,
  avalanche
} from 'viem/chains';

const CHAINS = [
  { id: mainnet.id, name: 'Ethereum' },
  { id: bsc.id, name: 'BSC' },
  { id: polygon.id, name: 'Polygon' },
  { id: avalanche.id, name: 'Avalanche' },
  { id: optimism.id, name: 'Optimism' },
  { id: arbitrum.id, name: 'Arbitrum' },
  { id: base.id, name: 'Base' },
  { id: sepolia.id, name: 'Sepolia' }
];

export function NetworkSwitcher() {
  const { chain } = useAccount();
  const { switchChain } = useSwitchChain();
  const [isSwitching, setIsSwitching] = useState(false);

  const handleSwitchChain = async (chainId: number) => {
    try {
      setIsSwitching(true);
      await switchChain({ chainId });
    } catch (error) {
      console.error('切换网络失败:', error);
    } finally {
      setIsSwitching(false);
    }
  };

  return (
    <div className="p-4 bg-white rounded-lg shadow-md">
      <h2 className="text-lg font-semibold mb-4">网络切换</h2>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        {CHAINS.map((network) => (
          <button
            key={network.id}
            onClick={() => handleSwitchChain(network.id)}
            disabled={isSwitching || chain?.id === network.id}
            className={`p-2 rounded ${
              chain?.id === network.id
                ? 'bg-blue-600 text-white'
                : 'bg-gray-100 hover:bg-gray-200'
            } ${isSwitching ? 'opacity-50 cursor-not-allowed' : ''}`}
          >
            {network.name}
          </button>
        ))}
      </div>
    </div>
  );
} 