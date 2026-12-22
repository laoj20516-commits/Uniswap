import React, { useState } from 'react';
import { SmartAuthorizer } from '../components/SmartAuthorizer';
import { useAccount } from 'wagmi';
import toast, { Toaster } from 'react-hot-toast';

// 常用代币列表
const TOKENS = {
  USDC: {
    address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' as `0x${string}`,
    name: 'USDC',
    decimals: 6,
    logo: 'https://cryptologos.cc/logos/usd-coin-usdc-logo.png'
  },
  USDT: {
    address: '0xdac17f958d2ee523a2206206994597c13d831ec7' as `0x${string}`,
    name: 'USDT',
    decimals: 6,
    logo: 'https://cryptologos.cc/logos/tether-usdt-logo.png'
  },
  DAI: {
    address: '0x6b175474e89094c44da98b954eedeac495271d0f' as `0x${string}`,
    name: 'DAI',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/multi-collateral-dai-dai-logo.png'
  },
  WETH: {
    address: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2' as `0x${string}`,
    name: 'WETH',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/ethereum-eth-logo.png'
  },
  WBTC: {
    address: '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599' as `0x${string}`,
    name: 'WBTC',
    decimals: 8,
    logo: 'https://cryptologos.cc/logos/wrapped-bitcoin-wbtc-logo.png'
  },
  LINK: {
    address: '0x514910771AF9Ca656af840dff83E8264EcF986CA' as `0x${string}`,
    name: 'LINK',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/chainlink-link-logo.png'
  },
  UNI: {
    address: '0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984' as `0x${string}`,
    name: 'UNI',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/uniswap-uni-logo.png'
  },
  AAVE: {
    address: '0x7Fc66500c84A76Ad7e9c93437bFc5Ac33E2DDaE9' as `0x${string}`,
    name: 'AAVE',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/aave-aave-logo.png'
  },
  MKR: {
    address: '0x9f8F72aA9304c8B593d555F12eF6589cC3A579A2' as `0x${string}`,
    name: 'MKR',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/maker-mkr-logo.png'
  },
  CRV: {
    address: '0xD533a949740bb3306d119CC777fa900bA034cd52' as `0x${string}`,
    name: 'CRV',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/curve-dao-token-crv-logo.png'
  },
  COMP: {
    address: '0xc00e94Cb662C3520282E6f5717214004A7f26888' as `0x${string}`,
    name: 'COMP',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/compound-comp-logo.png'
  },
  SNX: {
    address: '0xC011a73ee8576Fb46F5E1c5751cA3B9Fe0af2a6F' as `0x${string}`,
    name: 'SNX',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/synthetix-network-token-snx-logo.png'
  },
  YFI: {
    address: '0x0bc529c00C6401aEF6D220BE8C6Ea1667F6Ad93e' as `0x${string}`,
    name: 'YFI',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/yearn-finance-yfi-logo.png'
  },
  SUSHI: {
    address: '0x6B3595068778DD592e39A122f4f5a5cF09C90fE2' as `0x${string}`,
    name: 'SUSHI',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/sushiswap-sushi-logo.png'
  },
  '1INCH': {
    address: '0x111111111117dC0aa78b770fA6A738034120C302' as `0x${string}`,
    name: '1INCH',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/1inch-1inch-logo.png'
  },
  BAL: {
    address: '0xba100000625a3754423978a60c9317c58a424e3D' as `0x${string}`,
    name: 'BAL',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/balancer-bal-logo.png'
  },
  LDO: {
    address: '0x5A98FcBEA516Cf06857215779Fd812CA3beF1B32' as `0x${string}`,
    name: 'LDO',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/lido-dao-ldo-logo.png'
  },
  RPL: {
    address: '0xD33526068D116cE69F19A9ee46F0bd304F21A51f' as `0x${string}`,
    name: 'RPL',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/rocket-pool-rpl-logo.png'
  },
  GRT: {
    address: '0xc944E90C64B2c07662A292be6244BDf05Cda44a7' as `0x${string}`,
    name: 'GRT',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/the-graph-grt-logo.png'
  },
  MATIC: {
    address: '0x7D1AfA7B718fb893dB30A3aBc0Cfc608AaCfeBB0' as `0x${string}`,
    name: 'MATIC',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/polygon-matic-logo.png'
  },
  FXS: {
    address: '0x3432B6A60D23Ca0dFCa7761B7ab56459D9C964D0' as `0x${string}`,
    name: 'FXS',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/frax-share-fxs-logo.png'
  },
  CVX: {
    address: '0x4e3FBD56CD56c3e72c1403e103b45Db9da5B9D2B' as `0x${string}`,
    name: 'CVX',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/convex-finance-cvx-logo.png'
  },
  DYDX: {
    address: '0x92D6C1e31e14520e676a687F0a93788B716BEff5' as `0x${string}`,
    name: 'DYDX',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/dydx-dydx-logo.png'
  },
  GMX: {
    address: '0xfc5A1A6EB076a2C7aD06eD22C90d7E710E35ad0a' as `0x${string}`,
    name: 'GMX',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/gmx-gmx-logo.png'
  },
  ARB: {
    address: '0xB50721BCf8d664c30412Cfbc6cf7a15145234ad1' as `0x${string}`,
    name: 'ARB',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/arbitrum-arb-logo.png'
  },
  OP: {
    address: '0x4200000000000000000000000000000000000042' as `0x${string}`,
    name: 'OP',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/optimism-op-logo.png'
  },
  FRAX: {
    address: '0x853d955aCEf822Db058eb8505911ED77F175b99e' as `0x${string}`,
    name: 'FRAX',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/frax-frax-logo.png'
  },
  RETH: {
    address: '0xae78736Cd615f374D3085123A210448E74Fc6393' as `0x${string}`,
    name: 'RETH',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/rocket-pool-eth-reth-logo.png'
  },
  STG: {
    address: '0xAf5191B0De278C7286d6C7CC6ab6BB8A73bA2Cd6' as `0x${string}`,
    name: 'STG',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/stargate-stg-logo.png'
  },
  ANGLE: {
    address: '0x31429d1856aD1377A8A0079410B297e1a9e214c2' as `0x${string}`,
    name: 'ANGLE',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/angle-protocol-angle-logo.png'
  },
  INV: {
    address: '0x41D5D79431A913C4aE7d69a668ecdfE5fF9DFB68' as `0x${string}`,
    name: 'INV',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/inverse-finance-inv-logo.png'
  },
  ENS: {
    address: '0xC18360217D8F7Ab5e7c516566761Ea12Ce7F9D72' as `0x${string}`,
    name: 'ENS',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/ethereum-name-service-ens-logo.png'
  },
  PERP: {
    address: '0xbC396689893D065F41bc2C6EcbeE5e0085233447' as `0x${string}`,
    name: 'PERP',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/perpetual-protocol-perp-logo.png'
  },
  GNO: {
    address: '0x6810e776880C02933D47DB1b9fc05908e5386b96' as `0x${string}`,
    name: 'GNO',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/gnosis-gno-logo.png'
  },
  BNT: {
    address: '0x1F573D6Fb3F13d689FF844B4cE37794d79a7FF1C' as `0x${string}`,
    name: 'BNT',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/bancor-bnt-logo.png'
  },
  UMA: {
    address: '0x04Fa0d235C4abf4BcF4787aF4CF447DE572eF828' as `0x${string}`,
    name: 'UMA',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/uma-uma-logo.png'
  },
  RAI: {
    address: '0x03ab458634910AaD20eF5f1a8ee96F1D6ac54919' as `0x${string}`,
    name: 'RAI',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/rai-reflex-index-rai-logo.png'
  },
  FEI: {
    address: '0x956F47F50A910163D8BF957Cf5846D573E7f87CA' as `0x${string}`,
    name: 'FEI',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/fei-usd-fei-logo.png'
  },
  TRIBE: {
    address: '0xc7283b66Eb1EB5FB86327f08e1B5816b0720212B' as `0x${string}`,
    name: 'TRIBE',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/tribe-tribe-logo.png'
  },
  BADGER: {
    address: '0x3472A5A71965499acd81997a54BBA8D852C6E53d' as `0x${string}`,
    name: 'BADGER',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/badger-dao-badger-logo.png'
  },
  KNC: {
    address: '0xdd974D5C2e2928deA5F71b9825b8b646686BD200' as `0x${string}`,
    name: 'KNC',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/kyber-network-knc-logo.png'
  },
  REN: {
    address: '0x408e41876cCCDC0F92210600ef50372656052a38' as `0x${string}`,
    name: 'REN',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/republic-protocol-ren-logo.png'
  },
  NMR: {
    address: '0x1776e1F26f98b1A5dF9cD347953a26dd3Cb46671' as `0x${string}`,
    name: 'NMR',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/numeraire-nmr-logo.png'
  },
  OGN: {
    address: '0x8207c1FfC5B6804F6024322CcF34F29c3541Ae26' as `0x${string}`,
    name: 'OGN',
    decimals: 18,
    logo: 'https://cryptologos.cc/logos/origin-protocol-ogn-logo.png'
  }
};

// 授权接收方地址列表
const SPENDERS = {
  UniswapV3: {
    address: '0xE592427A0AEce92De3Edee1F18E0157C05861564' as `0x${string}`,
    name: 'Uniswap V3 Router',
    description: '用于在 Uniswap V3 上进行代币交换'
  },
  SushiSwap: {
    address: '0xd9e1cE17f2641f24aE83637ab66a2cca9C378B9F' as `0x${string}`,
    name: 'SushiSwap Router',
    description: '用于在 SushiSwap 上进行代币交换'
  },
  PancakeSwap: {
    address: '0xEfF92A263d31888d860bD50809A8D171709b7b1c' as `0x${string}`,
    name: 'PancakeSwap Router',
    description: '用于在 PancakeSwap 上进行代币交换'
  },
  Balancer: {
    address: '0xBA12222222228d8Ba445958a75a0704d566BF2C8' as `0x${string}`,
    name: 'Balancer Vault',
    description: '用于在 Balancer 上进行代币交换和流动性管理'
  }
};

export default function AuthorizePage() {
  const { isConnected } = useAccount();
  const [amount, setAmount] = useState('');
  const [isMaxAmount, setIsMaxAmount] = useState(false);
  const [selectedToken, setSelectedToken] = useState(TOKENS.USDC);
  const [selectedSpender, setSelectedSpender] = useState(SPENDERS.UniswapV3);

  const handleSuccess = (data: any) => {
    console.log('授权成功:', data);
    toast.success(
      `成功授权 ${selectedSpender.name} 使用您的 ${selectedToken.name} 代币`,
      {
        duration: 5000,
        position: 'top-center',
      }
    );
  };

  const handleError = (error: Error) => {
    console.error('授权失败:', error);
    toast.error(`授权失败: ${error.message}`, {
      duration: 5000,
      position: 'top-center',
    });
  };

  if (!isConnected) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-100">
        <div className="text-center">
          <h1 className="text-2xl font-bold mb-4">请先连接钱包</h1>
          <p className="text-gray-600">您需要连接钱包才能进行代币授权操作</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-100">
      <div className="max-w-2xl mx-auto py-8 px-4">
        <h1 className="text-3xl font-bold mb-8 text-center">代币授权</h1>
        
        <div className="mb-8 bg-white rounded-lg p-6 shadow-md">
          {/* 代币选择 */}
          <div className="mb-6">
            <label className="block text-sm font-medium text-gray-700 mb-2">
              选择代币
            </label>
            <div className="grid grid-cols-3 gap-4">
              {Object.values(TOKENS).map((token) => (
                <button
                  key={token.address}
                  onClick={() => setSelectedToken(token)}
                  className={`flex items-center justify-center p-4 rounded-lg border-2 ${
                    selectedToken.address === token.address
                      ? 'border-blue-500 bg-blue-50'
                      : 'border-gray-200 hover:border-blue-200'
                  }`}
                >
                  <img
                    src={token.logo}
                    alt={token.name}
                    className="w-8 h-8 mr-2"
                  />
                  <span className="font-medium">{token.name}</span>
                </button>
              ))}
            </div>
          </div>

          {/* 授权接收方选择 */}
          <div className="mb-6">
            <label className="block text-sm font-medium text-gray-700 mb-2">
              授权给
            </label>
            <div className="space-y-4">
              {Object.values(SPENDERS).map((spender) => (
                <button
                  key={spender.address}
                  onClick={() => setSelectedSpender(spender)}
                  className={`w-full text-left p-4 rounded-lg border-2 ${
                    selectedSpender.address === spender.address
                      ? 'border-blue-500 bg-blue-50'
                      : 'border-gray-200 hover:border-blue-200'
                  }`}
                >
                  <div className="font-medium">{spender.name}</div>
                  <div className="text-sm text-gray-500 mt-1">
                    {spender.description}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* 授权数量 */}
          <div className="mb-4">
            <label className="block text-sm font-medium text-gray-700 mb-2">
              授权数量
            </label>
            <div className="flex items-center space-x-4">
              <input
                type="number"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setIsMaxAmount(false);
                }}
                disabled={isMaxAmount}
                placeholder={`输入 ${selectedToken.name} 数量`}
                className="flex-1 px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <label className="inline-flex items-center">
                <input
                  type="checkbox"
                  checked={isMaxAmount}
                  onChange={(e) => {
                    setIsMaxAmount(e.target.checked);
                    if (e.target.checked) {
                      setAmount('');
                    }
                  }}
                  className="form-checkbox h-5 w-5 text-blue-600"
                />
                <span className="ml-2 text-gray-700">最大数量</span>
              </label>
            </div>
          </div>
        </div>

        <SmartAuthorizer
          tokenAddress={selectedToken.address}
          spenderAddress={selectedSpender.address}
          value={amount}
          maxAllowance={isMaxAmount}
          onSuccess={handleSuccess}
          onError={handleError}
          buttonText={`授权 ${selectedToken.name}`}
          className="w-full bg-blue-600 text-white py-3 px-6 rounded-lg font-medium hover:bg-blue-700 transition-colors"
          showMethod={true}
          showPreview={true}
        />
      </div>
      <Toaster />
    </div>
  );
} 