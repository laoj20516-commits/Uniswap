import { getLogger } from './logger.js';
import { ChainId } from '../types/tradingApi.js';
import { MAINNET_CHAIN_ID } from '../constants/chainAddresses.js';
import { getTrimmedSorStyleJsonRpcProviderUrl } from './sorJsonRpcProviderEnv.js';

/**
 * RPC 配置：QuickNode 与 Fallback URL 表
 *
 * 类型与前端一致（packages/uniswap types.ts ChainRPCUrls.http、apps/web wagmiConfig orderedTransportUrls 返回 string[]）：
 * - 有序 RPC 列表为 string[]，绝不返回 undefined；getOrderedRpcUrls(chainId): string[] 为唯一有序列表出口，可能为空数组。
 *
 * ✅ 与 packages/uniswap/src/features/chains/chainInfo.ts 对齐：
 * - getQuicknodeChainId / getQuicknodeChainIdPathSuffix / getQuicknodeEndpointUrl：与前端同名函数及 URL 构建逻辑一致
 * - FALLBACK_RPC_URLS：与 chainInfo rpcUrls[RPCType.Default].http[0] 一致
 * - FALLBACK_RPC_URLS_EXTRA：与 rpcUrls[RPCType.Fallback].http 一致
 * - 链集合与 chainAddresses ALL_CHAIN_IDS 一致
 */

/** 仅在 VERBOSE_LOGS 下按 chainId 去重打印一次，避免刷屏 */
function logRpcOnce(globalKey: string, chainId: ChainId | number, message: string): void {
  if (process.env.NODE_ENV !== 'development' || process.env.VERBOSE_LOGS !== 'true') {return;}
  const set = ((global as any)[globalKey] ?? new Set<number>()) as Set<number>;
  const id = Number(chainId);
  if (set.has(id)) {return;}
  getLogger().debug(message);
  set.add(id);
  (global as any)[globalKey] = set;
}

/**
 * 检查 QuickNode 配置状态（启动时调用）
 *
 * @returns QuickNode 配置状态信息
 */
export function checkQuickNodeConfig(): {
  configured: boolean;
  endpointName: string | null;
  endpointToken: string | null;
  message: string;
} {
  const endpointName =
    process.env.QUICKNODE_ENDPOINT_NAME || process.env.REACT_APP_QUICKNODE_ENDPOINT_NAME || null;
  const endpointToken =
    process.env.QUICKNODE_ENDPOINT_TOKEN || process.env.REACT_APP_QUICKNODE_ENDPOINT_TOKEN || null;

  const configured = !!(endpointName && endpointToken);

  let message = '';
  if (configured) {
    message = `QuickNode configured: ${endpointName} (token: ${endpointToken.substring(0, 8)}...)`;
  } else {
    const missing = [];
    if (!endpointName) {missing.push('QUICKNODE_ENDPOINT_NAME or REACT_APP_QUICKNODE_ENDPOINT_NAME');}
    if (!endpointToken) {missing.push('QUICKNODE_ENDPOINT_TOKEN or REACT_APP_QUICKNODE_ENDPOINT_TOKEN');}
    message = `QuickNode not configured. Missing: ${missing.join(', ')}. Will use fallback RPC URLs.`;
  }

  return {
    configured,
    endpointName,
    endpointToken,
    message,
  };
}

/**
 * QuickNode Chain ID —— 仅用于 QuickNode RPC URL 构建
 *
 * ✅ 与前端 chainInfo.ts getQuicknodeChainId(chainId) 一一对应；仅列出前端 switch 中存在的链，其余链与前端一致抛错。
 *
 * @see getQuicknodeEndpointUrl
 * @see https://marketplace.quicknode.com/chains_and_networks
 */
function getQuicknodeChainId(chainId: ChainId | number): string {
  const chainIdEnum = chainId as ChainId;
  switch (chainIdEnum) {
    case ChainId._1:
      return '';
    case ChainId._42161:
      return 'arbitrum-mainnet';
    case ChainId._43114:
      return 'avalanche-mainnet';
    case ChainId._8453:
      return 'base-mainnet';
    case ChainId._81457:
      return 'blast-mainnet';
    case ChainId._56:
      return 'bsc';
    case ChainId._42220:
      return 'celo-mainnet';
    case ChainId._1301:
      return 'unichain-sepolia';
    case ChainId._10143:
      return 'monad-testnet';
    case ChainId._10:
      return 'optimism';
    case ChainId._137:
      return 'matic';
    case ChainId._1868:
      return 'soneium-mainnet';
    case ChainId._11155111:
      return 'ethereum-sepolia';
    case ChainId._130:
      return 'unichain-mainnet';
    case ChainId._196:
      return 'xlayer-mainnet';
    case ChainId._480:
      return 'worldchain-mainnet';
    case ChainId._324:
      return 'zksync-mainnet';
    case ChainId._7777777:
      return 'zora-mainnet';
    case ChainId._101:
      return 'solana-mainnet';
    default:
      throw new Error(`Chain ${chainId} does not have a corresponding QuickNode chain ID`);
  }
}

/**
 * QuickNode Chain ID Path Suffix
 *
 * ✅ 与前端 `packages/uniswap/src/features/chains/chainInfo.ts` 中的 `getQuicknodeChainIdPathSuffix` 保持一致
 */
function getQuicknodeChainIdPathSuffix(chainId: ChainId | number): string {
  const chainIdEnum = chainId as ChainId;
  switch (chainIdEnum) {
    case ChainId._43114:
      return '/ext/bc/C/rpc'; // 与 chainInfo getQuicknodeChainIdPathSuffix(Avalanche) 一致
    default:
      return '';
  }
}

/**
 * 构建 QuickNode Endpoint URL
 *
 * ✅ 与前端 chainInfo.ts getQuicknodeEndpointUrl(chainId) 一致：格式为
 * https://${endpointName}${quicknodeChainId ? `.${quicknodeChainId}` : ''}.quiknode.pro/${token}${pathSuffix}
 */
function getQuicknodeEndpointUrl(chainId: ChainId | number): string | null {
  const quicknodeEndpointName = (
    process.env.QUICKNODE_ENDPOINT_NAME ||
    process.env.REACT_APP_QUICKNODE_ENDPOINT_NAME ||
    ''
  ).trim();
  const quicknodeEndpointToken = (
    process.env.QUICKNODE_ENDPOINT_TOKEN ||
    process.env.REACT_APP_QUICKNODE_ENDPOINT_TOKEN ||
    ''
  ).trim();

  if (!quicknodeEndpointName || !quicknodeEndpointToken) {
    return null;
  }

  const quicknodeChainId = getQuicknodeChainId(chainId);
  const pathSuffix = getQuicknodeChainIdPathSuffix(chainId);

  const url = `https://${quicknodeEndpointName}${quicknodeChainId ? `.${quicknodeChainId}` : ''}.quiknode.pro/${quicknodeEndpointToken}${pathSuffix}`;

  logRpcOnce('__quicknodeUrlLoggedChains', chainId, `[rpc] QuickNode endpoint URL for chainId ${chainId}: ${url}`);
  return url;
}

/**
 * 公共 RPC URLs 映射表（QuickNode 未配置时的 fallback）
 *
 * ✅ 与 chainInfo.ts UNIVERSE_CHAIN_INFO[id].rpcUrls[RPCType.Default].http[0] 一致；
 * Mainnet 取 Fallback 首项（前端 Default 为 QuickNode）。
 *
 * | chainId | 前端 RPCType.Default | 本表 |
 * |---------|----------------------|------|
 * | 1       | QuickNode / Fallback 首项 | https://rpc.ankr.com/eth |
 * | 10      | mainnet.optimism.io/  | ✓ |
 * | 56      | bsc-dataseed1.bnbchain.org | ✓ |
 * | 130     | mainnet.unichain.org | ✓ |
 * | 137     | polygon-rpc.com/     | ✓ |
 * | 196     | QuickNode（前端无公共 Default）| sepolia-1320.unichain.org 作 fallback |
 * | 324     | mainnet.era.zksync.io/ | ✓ |
 * | 480     | worldchain-mainnet.g.alchemy.com/public | ✓ |
 * | 1868    | rpc.soneium.org      | ✓ |
 * | 42161   | arb1.arbitrum.io/rpc | ✓ |
 * | 43114   | api.avax.network/ext/bc/C/rpc | ✓ |
 * | 42220   | forno.celo.org       | ✓ |
 * | 8453    | base-rpc.publicnode.com | ✓ |
 * | 81457   | rpc.blast.io/        | ✓ |
 * | 7777777 | rpc.zora.energy/     | ✓ |
 * | 11155111| rpc.sepolia.org/     | ✓ |
 * | 101     | api.mainnet-beta.solana.com | ✓ |
 * | 1301    | Unichain Sepolia 公共 RPC | sepolia-1320.unichain.org |
 * | 10143   | Monad Testnet | testnet-rpc.monad.xyz |
 */
export const FALLBACK_RPC_URLS: Partial<Record<ChainId, string>> = {
  [MAINNET_CHAIN_ID]: 'https://rpc.ankr.com/eth',           // chainInfo Mainnet Fallback[0]
  [ChainId._42161]: 'https://arb1.arbitrum.io/rpc',         // chainInfo ArbitrumOne Default
  [ChainId._43114]: 'https://api.avax.network/ext/bc/C/rpc', // chainInfo Avalanche Default
  [ChainId._8453]: 'https://base-rpc.publicnode.com/',       // chainInfo Base Default
  [ChainId._81457]: 'https://rpc.blast.io/',                // chainInfo Blast Default
  [ChainId._56]: 'https://bsc-dataseed1.bnbchain.org',     // chainInfo Bnb Default
  [ChainId._42220]: 'https://forno.celo.org',               // chainInfo Celo Default
  [ChainId._10]: 'https://mainnet.optimism.io/',            // chainInfo Optimism Default
  [ChainId._137]: 'https://polygon-rpc.com/',               // chainInfo Polygon Default
  [ChainId._1868]: 'https://rpc.soneium.org',               // chainInfo Soneium Default
  [ChainId._130]: 'https://mainnet.unichain.org',           // chainInfo Unichain Default
  [ChainId._480]: 'https://worldchain-mainnet.g.alchemy.com/public', // chainInfo WorldChain Default
  [ChainId._324]: 'https://mainnet.era.zksync.io/',         // chainInfo Zksync Default
  [ChainId._7777777]: 'https://rpc.zora.energy/',          // chainInfo Zora Default
  [ChainId._11155111]: 'https://rpc.sepolia.org/',          // chainInfo Sepolia Default
  [ChainId._196]: 'https://rpc.xlayer.tech',              // X Layer 主网（与 ChainId.XLAYER 一致）
  [ChainId._101]: 'https://api.mainnet-beta.solana.com',  // chainInfo Solana Default
  [ChainId._10143]: 'https://testnet-rpc.monad.xyz',       // Monad Testnet（MONAD_TESTNET）
  [ChainId._1301]: 'https://sepolia-1320.unichain.org',    // Unichain Sepolia（UNICHAIN_SEPOLIA）
};

/**
 * 与前端 chainInfo rpcUrls[RPCType.Fallback].http 对齐：Default 已在 FALLBACK_RPC_URLS，此处为 Fallback 的其余项（或整条 Fallback 列表中的后续项）。
 * 顺序与 chainInfo 一致，供 getOrderedRpcUrls 拼成 interface → default → public → fallback 的去重列表。
 *
 * 少数链在前端无 RPCType.Fallback（如 Avalanche），此处追加经核验的公共 endpoint，避免单点故障导致 /api/rpc 全失败。
 */
export const FALLBACK_RPC_URLS_EXTRA: Partial<Record<ChainId, string[]>> = {
  [ChainId._1]: ['https://eth-mainnet.public.blastapi.io'],                 // chainInfo Mainnet Fallback[1]
  [ChainId._42161]: ['https://arbitrum.public-rpc.com'],                    // chainInfo ArbitrumOne Fallback
  [ChainId._43114]: [
    'https://avalanche-c-chain-rpc.publicnode.com',
    'https://rpc.ankr.com/avalanche',
  ], // 后端冗余；chainInfo 仅 Default api.avax.network
  [ChainId._10]: ['https://rpc.ankr.com/optimism'],                          // chainInfo Optimism Fallback
  [ChainId._8453]: ['https://mainnet.base.org/', 'https://1rpc.io/base', 'https://base.meowrpc.com'], // chainInfo Base Fallback
  [ChainId._11155111]: [
    'https://rpc2.sepolia.org/',
    'https://rpc.sepolia.online/',
    'https://www.sepoliarpc.space/',
    'https://rpc-sepolia.rockx.com/',
    'https://rpc.bordel.wtf/sepolia',
  ], // chainInfo Sepolia Fallback（首项 rpc.sepolia.org 已在 FALLBACK_RPC_URLS）
};

/**
 * 本地 / 内网节点（Anvil、Hardhat fork、归档节点）：
 * - RPC_LOCAL_NODE_URL：非 exclusive 时**插到列表最前**，与 RPC_URL_* 并存时优先打本地。
 * - RPC_LOCAL_NODE_EXCLUSIVE=true：列表**仅**含 RPC_LOCAL_NODE_URL、RPC_URL_${chainId}、RPC_URL、MAINNET_RPC_URL（仅 chain 1），
 *   不再拼接 QuickNode 与 FALLBACK_*；适合整站只连一条 fork。若上述皆空则回退到完整默认列表并打 warn。
 */
function isRpcLocalNodeExclusive(): boolean {
  const v = process.env.RPC_LOCAL_NODE_EXCLUSIVE
  return v === 'true' || v === '1'
}

function trimEnv(key: string): string {
  return (process.env[key] ?? '').trim()
}

/**
 * 是否允许在「服务端 `RPC_*` / `MAINNET_*` / `ETH_RPC_*` 均未命中」时回退读取 **遗留 env**：
 * 1) CRA：`REACT_APP_RPC_URL_*`
 * 2) smart-order-router：`JSON_RPC_PROVIDER*`（与 `packages/smart-order-router/src/util/chains.ts` `ID_TO_PROVIDER` 同源，见 `sorJsonRpcProviderEnv.ts`）
 *
 * 默认关闭。`routing-api` 的 `INFURA_137` / `QUICKNODE_*` **令牌 + `generateProviderUrl`** 模式见文档，本后端不自动拼接。
 *
 * 环境变量：**`RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK`**（`true` / `1` 开启）。  
 * 已废弃别名：**`RPC_ALLOW_REACT_APP_FALLBACK`**（仅当新变量**未设置**时读取，便于旧 `.env` 迁移）。
 */
function isLegacyCraSorFallbackGloballyAllowed(): boolean {
  const primary = trimEnv('RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK')
  if (primary !== '') {
    return primary === 'true' || primary === '1'
  }
  const deprecated = trimEnv('RPC_ALLOW_REACT_APP_FALLBACK')
  return deprecated === 'true' || deprecated === '1'
}

/**
 * 与 `apps/web/src/constants/rpcProxy.ts` 一致：本机 Anvil fork 时共用 `REACT_APP_LOCAL_ANVIL_FORK` /
 * `REACT_APP_LOCAL_ANVIL_RPC_<chainId>`，前后端同一套开关。
 */
function getLocalAnvilForkRpcUrl(chainId: ChainId | number): string | null {
  if (trimEnv('REACT_APP_LOCAL_ANVIL_FORK') !== 'true') {
    return null
  }
  const id = Number(chainId)
  const perChain = trimEnv(`REACT_APP_LOCAL_ANVIL_RPC_${id}`)
  if (perChain) {
    return perChain
  }
  if (id === 1) {
    return 'http://127.0.0.1:8545'
  }
  if (id === 8453) {
    return 'http://127.0.0.1:8546'
  }
  return null
}

/**
 * 从环境变量解析「第一跳」RPC（已 trim；空串视为未设置）。
 *
 * **服务端键优先**（与 `REACT_APP_*` 分列，避免生产误用浏览器专用前缀）：
 *
 * - **主网**：若 `MAINNET_RPC_URL` 与 `RPC_URL_1` **同时非空且不同**，优先 `MAINNET_RPC_URL`。
 *   否则顺序：`ETH_RPC_URL` → `RPC_URL_1` → `MAINNET_RPC_URL` → `RPC_URL`。
 * - **非主网**：`RPC_URL_${chainId}` → `RPC_URL`。
 *
 * 当上述服务端键均未给出有效 URL 时，**且** **`RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK=true`**（或 `1`）时，按序回退：
 *
 * - **CRA**：`REACT_APP_RPC_URL_*`（主网另有 `REACT_APP_MAINNET_RPC_URL` 等与 `getEnvOverrideRpcUrl` 主网段一致）。
 * - **SOR 同源**：`JSON_RPC_PROVIDER` / `JSON_RPC_PROVIDER_POLYGON` 等（与 `smart-order-router` `ID_TO_PROVIDER` 一致，完整 URL）。
 *
 * 生产建议关闭并显式配置 `RPC_URL_*`。
 *
 * @param options.allowReactAppFallback — 默认 `true`。`RPC_LOCAL_NODE_EXCLUSIVE` 等场景传 `false`，仅保留 `RPC_*` / `MAINNET_*` / `ETH_RPC_*`，避免 REACT 默认值把「仅本地节点」撑成多 URL。
 */
export type EnvOverrideRpcUrlOptions = {
  allowReactAppFallback?: boolean
}

export function getEnvOverrideRpcUrl(
  chainId: ChainId | number,
  options?: EnvOverrideRpcUrlOptions,
): string | null {
  const allowReact =
    options?.allowReactAppFallback !== false && isLegacyCraSorFallbackGloballyAllowed()
  const chainIdEnum = chainId as ChainId
  const generic = trimEnv('RPC_URL')
  if (chainIdEnum !== MAINNET_CHAIN_ID) {
    const per = trimEnv(`RPC_URL_${chainIdEnum}`)
    if (per) {return per}
    if (generic) {return generic}
    if (allowReact) {
      const reactPer = trimEnv(`REACT_APP_RPC_URL_${chainIdEnum}`)
      if (reactPer) {return reactPer}
      return getTrimmedSorStyleJsonRpcProviderUrl(chainIdEnum)
    }
    return null
  }

  const ethRpc = trimEnv('ETH_RPC_URL')
  const mainnet = trimEnv('MAINNET_RPC_URL')
  const r1 = trimEnv('RPC_URL_1')
  if (mainnet && r1 && mainnet !== r1) {
    return mainnet
  }
  const server = ethRpc || r1 || mainnet || generic
  if (server) {return server}
  if (!allowReact) {
    return null
  }

  const reactR1 = trimEnv('REACT_APP_RPC_URL_1')
  const reactMainnet = trimEnv('REACT_APP_MAINNET_RPC_URL')
  if (reactMainnet && reactR1 && reactMainnet !== reactR1) {
    return reactMainnet
  }
  const reactPublic = trimEnv('REACT_APP_PUBLIC_RPC_URL')
  const reactGeneric = trimEnv('REACT_APP_RPC_URL')
  const fromReact = reactR1 || reactMainnet || reactPublic || reactGeneric
  if (fromReact) {return fromReact}
  return getTrimmedSorStyleJsonRpcProviderUrl(chainIdEnum)
}

/**
 * 按前端 orderedTransportUrls 顺序返回 RPC URL 列表：interface → default → public → fallback，去重。
 * 顺序（默认）：
 *   getLocalAnvilForkRpcUrl（REACT_APP_LOCAL_ANVIL_FORK=true 时）→ RPC_LOCAL_NODE_URL（若设）→
 *   getEnvOverrideRpcUrl（主网见函数注释）→ QuickNode → Default → Extra。
 * RPC_LOCAL_NODE_EXCLUSIVE=true 时：上述前两项 + getEnvOverrideRpcUrl，无 QuickNode 与公共 Fallback（除非回退）。
 *
 * 与前端类型一致：返回 string[]（ChainRPCUrls.http / orderedTransportUrls），可能为空数组，绝不返回 undefined。
 *
 * @param chainId - 链 ID
 * @returns URL 数组（可能为空），顺序与前端一致
 */
export function getOrderedRpcUrls(chainId: ChainId | number): string[] {
  const chainIdEnum = chainId as ChainId;
  const seen = new Set<string>();
  const out: string[] = [];

  const add = (url: string | null | undefined) => {
    if (url && !seen.has(url)) {
      seen.add(url);
      out.push(url);
    }
  };

  add(getLocalAnvilForkRpcUrl(chainIdEnum));

  const localNode = process.env.RPC_LOCAL_NODE_URL?.trim() || null;

  if (isRpcLocalNodeExclusive()) {
    add(localNode);
    add(getEnvOverrideRpcUrl(chainIdEnum, { allowReactAppFallback: false }));
    if (out.length > 0) {
      return out;
    }
    getLogger().warn('[rpc] RPC_LOCAL_NODE_EXCLUSIVE is set but no RPC URLs resolved; falling back to default ordered list', {
      chainId: chainIdEnum,
    });
  } else if (localNode) {
    add(localNode);
  }

  add(getEnvOverrideRpcUrl(chainIdEnum));

  try {
    add(getQuicknodeEndpointUrl(chainId));
  } catch {
    // 该链无 QuickNode 映射
  }
  add(FALLBACK_RPC_URLS[chainIdEnum] ?? null);
  const extra = FALLBACK_RPC_URLS_EXTRA[chainIdEnum];
  if (extra) {
    extra.forEach(add);
  }
  return out;
}

/**
 * 获取默认 RPC URL（优先 QuickNode，否则 FALLBACK_RPC_URLS，与 chainInfo RPCType.Default / Fallback 一致）
 *
 * ✅ 与前端 chainInfo 行为一致：有 QuickNode 时用 getQuicknodeEndpointUrl，否则用公共 Default/Fallback。
 * ✅ 若某链在 QuickNode 中无对应 ID，getQuicknodeChainId 会抛错；此处 catch 后回退到 FALLBACK，避免 RPC config 初始化失败。
 */
export function getDefaultRpcUrl(chainId: ChainId | number): string | null {
  const chainIdEnum = chainId as ChainId;
  try {
    const quicknodeUrl = getQuicknodeEndpointUrl(chainId);
    if (quicknodeUrl) {
      logRpcOnce('__quicknodeUsageLoggedChains', chainIdEnum, `[rpc] Using QuickNode endpoint for chainId ${chainIdEnum}`);
      return quicknodeUrl;
    }
  } catch {
    // 该链 QuickNode 不支持，回退到 fallback
  }

  const fallbackUrl = FALLBACK_RPC_URLS[chainIdEnum] ?? null;
  if (fallbackUrl) {
    logRpcOnce('__fallbackRpcUsageLoggedChains', chainIdEnum, `[rpc] Using fallback RPC URL for chainId ${chainIdEnum}: ${fallbackUrl}`);
  }
  return fallbackUrl;
}

/**
 * 返回与前端 chainInfo 一致的 RPC URL 数组：[QuickNode, fallback].filter(Boolean)，保证无空串。
 * 类型与前端 ChainRPCUrls.http 一致：string[]，绝不返回 undefined。
 *
 * 供 GET /v1/chains 等接口返回的 UniverseChainInfo.rpcUrls 使用。
 *
 * @param chainId - 链 ID
 * @returns http URL 数组（string[]），QuickNode 未配置时仅含 fallback
 */
export function getResolvedRpcUrlList(chainId: ChainId | number): string[] {
  let quicknodeUrl: string | null = null;
  try {
    quicknodeUrl = getQuicknodeEndpointUrl(chainId);
  } catch {
    // 该链 QuickNode 不支持，仅用 fallback
  }
  const fallbackUrl = FALLBACK_RPC_URLS[chainId as ChainId] ?? null;
  return [quicknodeUrl, fallbackUrl].filter((u): u is string => Boolean(u));
}
