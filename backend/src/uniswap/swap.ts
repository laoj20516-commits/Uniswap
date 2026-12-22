import {
  ChainId,
  Percent,
  Token,
  TradeType,
  WETH9
} from '@laotl5342/sdk-core';
import {
  AlphaRouter} from '@laotl5342/router-sdk';
import { computePoolAddress } from '@laotl5342/v3-sdk';
import { ethers } from 'ethers';
import apolloClient from '../graphql/client.js';
import { gql } from '@apollo/client/core/index.js';
import { getCurrentTimestamp } from '../services/time-helpers/index.js';
import { NATIVE_ADDRESS_FOR_TRADING_API } from '../constants/chainAddresses.js';
import { getChainFromChainId } from '../constants/chainAddresses.js';

/** USDC token by chainId for estimatedGasUsedUSD (6 decimals) */
const USDC_BY_CHAIN_ID: Partial<Record<number, Token>> = {
  [ChainId.MAINNET]: new Token(1, '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', 6, 'USDC', 'USD Coin'),
  [ChainId.ARBITRUM_ONE]: new Token(42161, '0xaf88d065e77c8cC2239327C5EDb3A432268e5831', 6, 'USDC', 'USD Coin'),
  [ChainId.BASE]: new Token(8453, '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', 6, 'USDC', 'USD Coin'),
  [ChainId.OPTIMISM]: new Token(10, '0x0b2C639c533813f4A9e7837CAf62653d097Ff85', 6, 'USDC', 'USD Coin'),
  [ChainId.POLYGON]: new Token(137, '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359', 6, 'USDC', 'USD Coin'),
  [ChainId.AVALANCHE]: new Token(43114, '0xB97EF9Ef8734C71904D8002F8B6Bc66Dd9c48a6E', 6, 'USDC', 'USD Coin'),
  [ChainId.BNB]: new Token(56, '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d', 18, 'USDC', 'USD Coin'),
  [ChainId.CELO]: new Token(42220, '0xef4229c8c3250c675f21bcefa42f58efbff6002a', 6, 'USDC', 'USD Coin'),
};

/** v3PoolsForTokenPair(chain, token0, token1) */
const GET_POOLS_FOR_SWAP_QUERY = gql`
  query GetPoolsForSwap($chain: Chain!, $token0: String!, $token1: String!) {
    v3PoolsForTokenPair(chain: $chain, token0: $token0, token1: $token1) {
      id
      address
      feeTier
      totalLiquidity { value }
      cumulativeVolume(duration: DAY) { value }
      token0 {
        id
        address
        symbol
        name
        decimals
        market(currency: USD) { price { value } }
      }
      token1 {
        id
        address
        symbol
        name
        decimals
        market(currency: USD) { price { value } }
      }
    }
  }
`;

/** token(chain, address) + market(currency: USD) */
const GET_TOKEN_PRICE_QUERY = gql`
  query GetTokenPrice($chain: Chain!, $address: String!) {
    token(chain: $chain, address: $address) {
      id
      symbol
      name
      decimals
      market(currency: USD) {
        price { value }
        totalValueLocked { value }
        volume(duration: DAY) { value }
      }
    }
  }
`;

/** v3Pool(chain, address) */
const GET_POOL_BY_ADDRESS_QUERY = gql`
  query GetPoolByAddress($chain: Chain!, $address: String!) {
    v3Pool(chain: $chain, address: $address) {
      id
      address
      feeTier
      totalLiquidity { value }
      cumulativeVolume(duration: DAY) { value }
      token0 {
        id
        address
        symbol
        name
        decimals
        market(currency: USD) { price { value } }
      }
      token1 {
        id
        address
        symbol
        name
        decimals
        market(currency: USD) { price { value } }
      }
    }
  }
`;

function chainIdToChain(chainId: number): string {
  return getChainFromChainId(chainId) ?? 'ETHEREUM';
}

// 定义 FeeAmount 枚举
enum FeeAmount {
  LOW = 500,
  MEDIUM = 3000,
  HIGH = 10000
}

export interface SwapQuoteRequest {
  tokenIn: string;
  tokenOut: string;
  amount: string;
  chainId: ChainId;
  tradeType: TradeType;
  slippageTolerance?: Percent;
  deadline?: number;
  recipient?: string;
  fee?: FeeAmount;
}

export interface SwapQuoteResponse {
  quote: string;
  gasEstimate: string;
  gasCost: string;
  route: any; // 简化的路由信息
  methodParameters?: {
    calldata: string;
    value: string;
    to: string;
  };
  blockNumber: string;
  priceImpact: string;
  pools: any[];
}

export interface SwapExecutionRequest {
  tokenIn: string;
  tokenOut: string;
  amount: string;
  chainId: ChainId;
  tradeType: TradeType;
  slippageTolerance: Percent;
  deadline: number;
  recipient: string;
  fee?: FeeAmount;
  signature?: string;
}

export interface SwapExecutionResponse {
  hash: string;
  from: string;
  to: string;
  gasUsed: string;
  gasPrice: string;
  nonce: number;
  blockNumber: number;
}

export interface PoolInfo {
  address: string;
  token0: string;
  token1: string;
  fee: FeeAmount;
  liquidity: string;
  sqrtPriceX96: string;
  tick: number;
  totalValueLockedUSD: string;
  volumeUSD: string;
  feesUSD: string;
}

export class SwapService {
  private routers: Map<ChainId, AlphaRouter> = new Map();
  private providers: Map<ChainId, ethers.JsonRpcProvider> = new Map();

  constructor() {
    this.initializeProviders();
  }

  /**
   * 初始化 RPC 提供者
   */
  private initializeProviders(): void {
    const rpcUrls: Record<number, string> = {
      [ChainId.MAINNET]: process.env.ETHEREUM_RPC_URL || 'https://eth-mainnet.alchemyapi.io/v2/your-api-key',
      [ChainId.POLYGON]: process.env.POLYGON_RPC_URL || 'https://polygon-rpc.com',
      [ChainId.ARBITRUM_ONE]: process.env.ARBITRUM_RPC_URL || 'https://arb1.arbitrum.io/rpc',
      [ChainId.OPTIMISM]: process.env.OPTIMISM_RPC_URL || 'https://mainnet.optimism.io',
      [ChainId.AVALANCHE]: process.env.AVALANCHE_RPC_URL || 'https://api.avax.network/ext/bc/C/rpc',
      [ChainId.CELO]: process.env.CELO_RPC_URL || 'https://forno.celo.org',
      [ChainId.BASE]: process.env.BASE_RPC_URL || 'https://base-rpc.publicnode.com',
    };

    Object.entries(rpcUrls).forEach(([chainIdStr, url]) => {
      const chainId = Number(chainIdStr);
      const provider = new ethers.JsonRpcProvider(url);
      this.providers.set(chainId, provider);

      const router = new AlphaRouter({
        chainId,
        provider,
        getNativeTokenPriceUsd: async (cid) => this.fetchNativeTokenPriceUsd(cid),
        usdToken: USDC_BY_CHAIN_ID[chainId],
      });
      this.routers.set(chainId, router);
    });
  }

  /**
   * 获取交换报价 (使用 GraphQL)
   */
  async getSwapQuote(request: SwapQuoteRequest): Promise<SwapQuoteResponse | null> {
    try {
      const { tokenIn, tokenOut, amount, chainId } = request;

      // 使用 GraphQL 获取池子数据
      const result = await apolloClient.query({
        query: GET_POOLS_FOR_SWAP_QUERY,
        variables: {
          chain: chainIdToChain(chainId),
          token0: tokenIn.toLowerCase(),
          token1: tokenOut.toLowerCase(),
        },
      });

      const pools = (result.data?.v3PoolsForTokenPair ?? []) as Array<{
        id?: string;
        feeTier?: number;
        totalLiquidity?: { value?: number };
        cumulativeVolume?: { value?: number };
        token0?: { id?: string; symbol?: string; name?: string };
        token1?: { id?: string; symbol?: string; name?: string };
      }>;

      if (pools.length === 0) {
        throw new Error('No pools found for the specified token pair');
      }

      // 选择最佳池子（基于流动性）
      const bestPool = pools[0];
      const poolTVL = bestPool.totalLiquidity?.value ?? 0;

      const [tokenInPrice, tokenOutPrice] = await Promise.all([
        this.getTokenPrice(tokenIn, chainId),
        this.getTokenPrice(tokenOut, chainId),
      ]);

      // 计算报价
      const amountIn = parseFloat(amount);
      const amountInUSD = amountIn * tokenInPrice;
      const amountOut = amountInUSD / tokenOutPrice;

      // 计算价格影响
      const priceImpact = this.calculatePriceImpact(amountInUSD, String(poolTVL));

      // 估算 gas 费用
      const gasEstimate = this.estimateGasCost(bestPool.feeTier ?? 3000, chainId);

      // 构建简化的路由信息
      const route = {
        pools: [{
          id: bestPool.id,
          token0: bestPool.token0,
          token1: bestPool.token1,
          feeTier: bestPool.feeTier ?? 3000,
          liquidity: String(bestPool.totalLiquidity?.value ?? 0),
        }],
        path: [tokenIn, tokenOut],
        midPrice: null,
        input: amount,
        output: amountOut.toString()
      };

      return {
        quote: amountOut.toString(),
        gasEstimate: gasEstimate.toString(),
        gasCost: (gasEstimate * tokenInPrice).toString(),
        route,
        methodParameters: {
          calldata: '0x', // 占位符
          value: '0',
          to: NATIVE_ADDRESS_FOR_TRADING_API
        },
        blockNumber: getCurrentTimestamp().toString(),
        priceImpact: priceImpact.toString(),
        pools
      };
    } catch (error) {
      console.error('Failed to get swap quote via GraphQL:', error);
      return null;
    }
  }

  /**
   * 获取原生代币（ETH/WETH 等）的 USD 价格，用于 AlphaRouter estimatedGasUsedUSD
   */
  async fetchNativeTokenPriceUsd(chainId: number): Promise<number> {
    const weth = WETH9[chainId];
    if (!weth) {return 0;}
    return this.getTokenPrice(weth.address, chainId as ChainId);
  }

  /**
   * 获取代币价格
   */
  private async getTokenPrice(tokenAddress: string, chainId: ChainId): Promise<number> {
    try {
      const chain = chainIdToChain(chainId);
      const result = await apolloClient.query({
        query: GET_TOKEN_PRICE_QUERY,
        variables: {
          chain,
          address: tokenAddress.toLowerCase(),
        },
      });

      const token = result.data?.token as { market?: { price?: { value?: number } } } | null;
      if (!token) {
        throw new Error(`Token not found: ${tokenAddress}`);
      }
      return token.market?.price?.value ?? 0;
    } catch (error) {
      console.error('Error getting token price:', error);
      return 0;
    }
  }

  /**
   * 计算价格影响
   */
  private calculatePriceImpact(amountInUSD: number, poolTVL: string): number {
    const tvl = parseFloat(poolTVL || '0');
    if (tvl === 0) {return 100;}

    const impact = (amountInUSD / tvl) * 100;
    return Math.min(impact, 100);
  }

  /**
   * 估算 gas 费用
   */
  private estimateGasCost(feeTier: number, chainId: ChainId): number {
    // 基础 gas 估算
    let baseGas = 150000; // 基础 swap gas

    // 根据费率调整
    if (feeTier === 100) {baseGas += 20000;} // 0.01%
    if (feeTier === 500) {baseGas += 10000;} // 0.05%
    if (feeTier === 3000) {baseGas += 5000;} // 0.3%
    if (feeTier === 10000) {baseGas += 0;} // 1%

    // 根据链调整
    if (chainId === ChainId.MAINNET) {return baseGas;}
    if (chainId === ChainId.POLYGON) {return baseGas * 0.8;}
    if (chainId === ChainId.ARBITRUM_ONE) {return baseGas * 0.6;}
    if (chainId === ChainId.OPTIMISM) {return baseGas * 0.7;}

    return baseGas;
  }

  /**
   * 执行交换交易
   */
  async executeSwap(request: SwapExecutionRequest): Promise<SwapExecutionResponse | null> {
    try {
      const { tokenIn, tokenOut, amount, chainId, tradeType, slippageTolerance, deadline, recipient, signature } = request;

      const router = this.routers.get(chainId);
      const provider = this.providers.get(chainId);

      if (!router || !provider) {
        throw new Error(`Router or provider not found for chain ${chainId}`);
      }

      // 获取报价
      const quote = await this.getSwapQuote({
        tokenIn,
        tokenOut,
        amount,
        chainId,
        tradeType,
        slippageTolerance,
        deadline,
        recipient,
      });

      if (!quote || !quote.methodParameters) {
        throw new Error('Failed to get swap quote');
      }

      // 这里应该执行实际的交易
      // 由于这是示例，我们返回模拟的交易结果
      const mockResponse: SwapExecutionResponse = {
        hash: `0x${Math.random().toString(16).substr(2, 64)}`,
        from: recipient,
        to: quote.methodParameters.to,
        gasUsed: quote.gasEstimate,
        gasPrice: '20000000000', // 20 gwei
        nonce: Math.floor(Math.random() * 1000),
        blockNumber: Math.floor(Math.random() * 1000000)
      };

      return mockResponse;
    } catch (error) {
      console.error('Failed to execute swap:', error);
      return null;
    }
  }

  /**
   * 获取池子信息 (使用 GraphQL)
   */
  async getPoolInfo(token0: string, token1: string, fee: FeeAmount, chainId: ChainId): Promise<PoolInfo | null> {
    try {
      // 计算池子地址
      const poolAddress = computePoolAddress({
        factoryAddress: '0x1F98431c8aD98523631AE4a59f267346ea31F984', // Uniswap V3 Factory
        tokenA: new Token(chainId, token0, 18),
        tokenB: new Token(chainId, token1, 18),
        fee
      });

      // 使用 GraphQL 获取池子数据
      const result = await apolloClient.query({
        query: GET_POOL_BY_ADDRESS_QUERY,
        variables: {
          chain: chainIdToChain(chainId),
          address: poolAddress.toLowerCase(),
        },
      });

      const pool = result.data?.v3Pool as {
        id?: string;
        feeTier?: number;
        totalLiquidity?: { value?: number };
        cumulativeVolume?: { value?: number };
        token0?: { id?: string };
        token1?: { id?: string };
      } | null;

      if (!pool) {
        return null;
      }

      const vol = pool.cumulativeVolume;
      const volumeUSD = typeof vol === 'object' && vol !== null && 'value' in vol ? (vol as { value?: number }).value : undefined;

      return {
        address: pool.id ?? '',
        token0: pool.token0?.id ?? '',
        token1: pool.token1?.id ?? '',
        fee: (pool.feeTier ?? 3000) as FeeAmount,
        liquidity: String(pool.totalLiquidity?.value ?? '0'),
        sqrtPriceX96: '',
        tick: 0,
        totalValueLockedUSD: String(pool.totalLiquidity?.value ?? '0'),
        volumeUSD: String(volumeUSD ?? '0'),
        feesUSD: '0',
      };
    } catch (error) {
      console.error('Failed to get pool info via GraphQL:', error);
      return null;
    }
  }

  /**
   * 获取支持的链
   */
  getSupportedChains(): ChainId[] {
    return [
      ChainId.MAINNET,
      ChainId.POLYGON,
      ChainId.ARBITRUM_ONE,
      ChainId.OPTIMISM,
      ChainId.AVALANCHE,
      ChainId.CELO,
      ChainId.BASE,
    ];
  }

  /**
   * 验证交换请求
   */
  validateSwapRequest(request: SwapQuoteRequest): boolean {
    if (!request.tokenIn || !request.tokenOut) {
        return false;
      }

    if (!request.amount || parseFloat(request.amount) <= 0) {
        return false;
      }

    if (!this.getSupportedChains().includes(request.chainId)) {
        return false;
      }

    if (request.tokenIn === request.tokenOut) {
      return false;
    }

    return true;
  }

  /**
   * 计算滑点
   */
  calculateSlippage(amountOut: string, expectedAmountOut: string): Percent {
    const actual = parseFloat(amountOut);
    const expected = parseFloat(expectedAmountOut);

    if (expected === 0) {
      return new Percent(0, 1);
    }

    const slippage = Math.abs((actual - expected) / expected);
    return new Percent(Math.round(slippage * 10000), 10000);
  }

  /**
   * 获取最佳交换路径
   */
  async getBestSwapPath(tokenIn: string, tokenOut: string): Promise<any[]> {
    try {
      const result = await apolloClient.query({
        query: GET_POOLS_FOR_SWAP_QUERY,
        variables: {
          chain: chainIdToChain(ChainId.MAINNET),
          token0: tokenIn.toLowerCase(),
          token1: tokenOut.toLowerCase(),
        },
      });

      const pools = (result.data?.v3PoolsForTokenPair ?? []) as Array<{
        id?: string;
        feeTier?: number;
        totalLiquidity?: { value?: number };
        cumulativeVolume?: { value?: number };
        token0?: unknown;
        token1?: unknown;
      }>;
      return pools.map((pool) => ({
        poolId: pool.id,
        feeTier: pool.feeTier,
        liquidity: pool.totalLiquidity?.value,
        volumeUSD: pool.cumulativeVolume?.value,
        totalValueLockedUSD: pool.totalLiquidity?.value,
        token0: pool.token0,
        token1: pool.token1
      }));
    } catch (error) {
      console.error('Failed to get best swap path:', error);
      return [];
    }
  }
}

// 导出单例实例
export const swapService = new SwapService();
