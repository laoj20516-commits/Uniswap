type ExtensionValue = string | number | boolean | null | undefined;

/**
 * 仅 tokenAddress：Uniswap / chainify 等使用的桥接条目（单字段）。
 * Uniswap token list, token-list-bridge-utils chainify output.
 */
export interface BridgeInfoEntryMinimal {
  readonly tokenAddress: string;
}

/**
 * 带桥/网关地址的桥接条目（三字段）：tokenAddress + originBridgeAddress + destBridgeAddress。
 * 适用于任意链的 token list 需要暴露桥合约地址时（如 Arbitrum Gateway、Optimism 等）。
 */
export interface BridgeInfoEntryBridgeAddresses {
  readonly tokenAddress: string;
  readonly originBridgeAddress: string;
  readonly destBridgeAddress: string;
}

/** 桥接条目：严格区分「仅 tokenAddress」与「带桥/网关地址三字段」两种形态，适用于所有网络。 */
export type BridgeInfoEntry = BridgeInfoEntryMinimal | BridgeInfoEntryBridgeAddresses;

/** L1→L2 bridge info by chainId. Key = destinationChainId (string). Value = BridgeInfoEntry. */
export interface BridgeInfoExtension {
  readonly [destinationChainId: string]: BridgeInfoEntry;
}

/** 类型守卫：判断桥接条目是否包含 originBridgeAddress / destBridgeAddress（三字段形态）。 */
export function isBridgeInfoEntryBridgeAddresses(
  entry: BridgeInfoEntry
): entry is BridgeInfoEntryBridgeAddresses {
  return (
    'originBridgeAddress' in entry &&
    'destBridgeAddress' in entry &&
    typeof (entry as BridgeInfoEntryBridgeAddresses).originBridgeAddress === 'string' &&
    typeof (entry as BridgeInfoEntryBridgeAddresses).destBridgeAddress === 'string'
  )
}

export interface TokenInfo {
  readonly chainId: number;
  readonly address: string;
  readonly name: string;
  readonly decimals: number;
  readonly symbol: string;
  readonly logoURI?: string;
  readonly tags?: string[];
  /** Extensions allowed up to 2 levels deep (e.g. bridgeInfo by chainId). Schema: tokenlist.schema.json */
  readonly extensions?: {
    readonly bridgeInfo?: BridgeInfoExtension;
    readonly [key: string]:
      | BridgeInfoExtension
      | {
          [key: string]:
            | {
                [key: string]: ExtensionValue;
              }
            | ExtensionValue;
        }
      | ExtensionValue;
  };
}

export interface Version {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
}

/** Runtime guard aligned with {@link Version} / versionComparator inputs. */
export function isVersion(value: unknown): value is Version {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false
  }
  const record = value as Record<string, unknown>
  return (
    typeof record.major === 'number' &&
    typeof record.minor === 'number' &&
    typeof record.patch === 'number'
  )
}

export interface Tags {
  readonly [tagId: string]: {
    readonly name: string;
    readonly description: string;
  };
}

export interface TokenList {
  readonly name: string;
  readonly timestamp: string;
  readonly version: Version;
  readonly tokens: TokenInfo[];
  readonly tokenMap?: {
    readonly [key: string]: TokenInfo;
  };
  readonly keywords?: string[];
  readonly tags?: Tags;
  readonly logoURI?: string;
}

/** Minimal TokenList fields served by backend listsStore / GET /api/lists/default. */
export type TokenListCore = Pick<TokenList, 'name' | 'timestamp' | 'version' | 'tokens'>;

/**
 * Structural guard for parsed token list JSON (name, timestamp, version, tokens[]).
 * Token entries are not schema-validated here; callers treat invalid rows at use boundaries.
 */
export function isTokenListCore(value: unknown): value is TokenListCore {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false
  }
  const record = value as Record<string, unknown>
  return (
    typeof record.name === 'string' &&
    typeof record.timestamp === 'string' &&
    isVersion(record.version) &&
    Array.isArray(record.tokens)
  )
}
