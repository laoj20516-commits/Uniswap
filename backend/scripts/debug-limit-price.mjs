#!/usr/bin/env node
/**
 * 简单脚本：模拟前端调用 Trading API，检查 ETH→USDC 的价格与 decimals。
 *
 * 前提：
 * - 后端已在 http://localhost:4000 启动（yarn dev）
 * - 前端通常跑在 3000 端口，但本脚本直接打后端，不走前端代理
 *
 * 用法（在仓库根或 backend/ 目录）：
 *   node backend/scripts/debug-limit-price.mjs
 *
 * 说明：
 * - Node 18+ 自带全局 fetch，这里不再额外引入 polyfill。
 */

// 前端 Limit 页实际请求的是 /api/trading/v1/quote；/api/quote 为 Unified Routing API。用 DEBUG_QUOTE_URL 可切换。
const API_URL = process.env.DEBUG_QUOTE_URL || 'http://localhost:4000/api/trading/v1/quote';

async function main() {
  const body = {
    // 与前端默认 Limit 页类似：主网 ETH → USDC，EXACT_INPUT 1 ETH
    tokenIn: '0x0000000000000000000000000000000000000000',
    tokenInChainId: 1,
    tokenOut: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
    tokenOutChainId: 1,
    type: 'EXACT_INPUT',
    amount: '1000000000000000000', // 1 ETH, 18 decimals
    routingPreference: 'CLASSIC',
    configs: [
      {
        enableUniversalRouter: true,
        enableFeeOnTransferFeeFetching: true,
      },
    ],
  };

  console.log('Requesting quote from:', API_URL);
  console.log('Request body:', JSON.stringify(body, null, 2));

  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    console.error('Response is not valid JSON. Status:', res.status, res.statusText);
    console.error(text);
    process.exit(1);
  }

  console.log('\nRaw response JSON:\n', JSON.stringify(json, null, 2));

  // 尝试提取 Classic quote 关键字段
  // /api/quote 返回 { routing, quote: { requestId, route, quote, midPriceFormatted, ... } }
  // /api/trading/v1/quote 返回 { requestId, quote: ClassicQuoteData, routing }，ClassicQuoteData 含 route、quote、midPriceFormatted
  const routing = json?.routing;
  const innerQuote = json?.quote;
  const classic = routing === 'CLASSIC' ? innerQuote : null;

  if (!classic) {
    console.error('\nNot a CLASSIC quote. routing =', routing);
    process.exit(1);
  }

  const route = classic.route;
  const midPriceFormatted = classic.midPriceFormatted;
  const q = classic;

  console.log('\n=== Parsed fields for debugging ===');
  console.log('routing:', routing);
  console.log('amount (raw):', q.amount);
  console.log('quote (raw):', q.quote);
  console.log('midPriceFormatted:', midPriceFormatted);

  if (Array.isArray(route) && route[0] && route[0][0]) {
    const firstHop = route[0][0];
    const tokenIn = firstHop.tokenIn;
    const tokenOut = firstHop.tokenOut;
    console.log('\nFirst hop tokenIn:', {
      address: tokenIn?.address,
      symbol: tokenIn?.symbol,
      decimals: tokenIn?.decimals,
      chainId: tokenIn?.chainId,
    });
    console.log('First hop tokenOut:', {
      address: tokenOut?.address,
      symbol: tokenOut?.symbol,
      decimals: tokenOut?.decimals,
      chainId: tokenOut?.chainId,
    });
  } else {
    console.log('\nNo route[0][0] found in response.route');
  }
}

main().catch((err) => {
  console.error('debug-limit-price.mjs failed:', err);
  process.exit(1);
});

