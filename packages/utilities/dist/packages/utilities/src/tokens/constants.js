/**
 * Default `decimals` for ERC-20–style display and amount scaling when a token omits decimals.
 *
 * OpenZeppelin’s ERC-20 guide notes that `decimals` is for **display / UX** (wallets divide raw
 * integers by `10 ** decimals`); on-chain balances are still integers. Most tokens use **18**,
 * matching Ether’s wei granularity — see OpenZeppelin Contracts ERC-20 docs (“A Note on `decimals`”).
 *
 * @see https://docs.openzeppelin.com/contracts/5.x/erc20 (ERC-20 overview and decimals)
 */
export const DEFAULT_ERC20_DECIMALS = 18;
/**
 * Canonical **display / routing** address for native currency on most EVM chains (not an ERC-20 contract).
 * Align with `packages/uniswap/src/features/chains/chainInfo.ts` `DEFAULT_NATIVE_ADDRESS`.
 *
 * ERC-20 tokens are **contracts** deployed at non-zero addresses; this value is a UI/API convention
 * for “ETH-like native asset”, same family of sentinels as {@link ZERO_ADDRESS_NATIVE_SENTINEL}.
 */
export const DEFAULT_NATIVE_CURRENCY_ADDRESS = '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
/**
 * **全零地址原生占位**（Trading API 等请求里常用）：表示「当前链的原生币」，不是 `address(0)` 上的 ERC-20 合约。
 *
 * 后端等价常量：`backend/src/constants/chainAddresses.ts` 的 `NATIVE_ADDRESS_FOR_TRADING_API`；
 * 解析逻辑见 `isNativeTokenAddress` / `normalizeNativeAddress` / `mapNativePlaceholderToAddress`。
 */
export const ZERO_ADDRESS_NATIVE_SENTINEL = '0x0000000000000000000000000000000000000000';
/**
 * Backend GraphQL resolvers and cache keys often use an empty string for “native token” on EVM.
 * Resolve with backend `mapNativePlaceholderToAddress` (see `backend/src/constants/chainAddresses.ts`).
 */
export const BACKEND_NATIVE_TOKEN_ADDRESS_SENTINEL = '';
/**
 * Frontend / API requests may send this instead of an address (`packages/uniswap/src/constants/addresses.ts` `NATIVE_TOKEN_PLACEHOLDER`).
 */
export const NATIVE_TOKEN_REQUEST_PLACEHOLDER = 'NATIVE';
/**
 * True when the string should be resolved to the chain’s native token address:
 * 空串、`NATIVE` 占位符，或 **全零地址原生占位** {@link ZERO_ADDRESS_NATIVE_SENTINEL}（hex 大小写不敏感）。
 * 不把 null/undefined 视为原生；由调用方先校验缺省输入。
 */
export function isNativeTokenAddressInput(value) {
    const t = value.trim();
    if (t === BACKEND_NATIVE_TOKEN_ADDRESS_SENTINEL) {
        return true;
    }
    if (t.toLowerCase() === NATIVE_TOKEN_REQUEST_PLACEHOLDER.toLowerCase()) {
        return true;
    }
    return t.toLowerCase() === ZERO_ADDRESS_NATIVE_SENTINEL.toLowerCase();
}
//# sourceMappingURL=constants.js.map