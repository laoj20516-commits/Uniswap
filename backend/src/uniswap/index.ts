import { QuoteService } from './quote.js';
import { SlippageService } from './slippage.js';
import { ChartService } from './chart.js';
import { TokenService } from './token.js';
import { SwapService } from './swap.js';

export interface UniswapServicesConfig {
  quote: {
    tradingApiUrl: string;
    tradingApiKey?: string;
    defaultSlippageTolerance: number;
    maxSlippageTolerance: number;
  };
  slippage: {
    defaultSlippageTolerance: number;
    maxSlippageTolerance: number;
    l2SlippageTolerance: number;
    criticalSlippageThreshold: number;
  };
  chart: {
    dataApiUrl: string;
    apiKey?: string;
    defaultTimeframe: string;
    maxDataPoints: number;
    cacheTimeout: number;
  };
  token: {
    cacheTimeout: number;
    maxCacheSize: number;
  };
  swap: {
    defaultSlippageTolerance: number;
    defaultDeadline: number;
    maxGasLimit: number;
  };
}

export interface UniswapServices {
  quote: QuoteService;
  slippage: SlippageService;
  chart: ChartService;
  token: TokenService;
  swap: SwapService;
}

export function createUniswapServices(config: UniswapServicesConfig): UniswapServices {
  return {
    quote: new QuoteService(config.quote),
    slippage: new SlippageService(config.slippage),
    chart: new ChartService(config.chart),
    token: new TokenService(),
    swap: new SwapService(),
  };
}

// 导出所有服务类，以便单独使用
export { QuoteService } from './quote.js';
export { SlippageService } from './slippage.js';
export { ChartService } from './chart.js';
export { TokenService } from './token.js';
export { SwapService } from './swap.js'; 