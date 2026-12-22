import { getAddress, type Address } from "viem";

/**
 * Comma-separated token allowlist. The spender's MAX_PER_PULL / MAX_PER_DAY are raw units shared
 * by every token, so list only tokens with the same decimals.
 */
export function parseTokenAllowlist(raw: string): readonly Address[] {
  const tokens = raw
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0)
    .map((entry) => getAddress(entry));
  if (tokens.length === 0) throw new Error("TOKENS must list at least one token address");
  if (new Set(tokens).size !== tokens.length) throw new Error("TOKENS contains duplicate addresses");
  return tokens;
}

export function isAllowedToken(allowedTokens: readonly Address[], token: string): boolean {
  let normalized: Address;
  try {
    normalized = getAddress(token);
  } catch {
    return false;
  }
  return allowedTokens.includes(normalized);
}
