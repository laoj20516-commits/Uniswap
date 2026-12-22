/** `BoundedSpender.PullSource`: which owner authorization `pull()` spends for (owner, token). */
export type PullSource = "NONE" | "PERMIT2" | "ERC20_ALLOWANCE";

const PULL_SOURCES: readonly PullSource[] = ["NONE", "PERMIT2", "ERC20_ALLOWANCE"];

export function pullSourceFromChain(value: number): PullSource {
  const source = PULL_SOURCES[value];
  if (source === undefined) throw new Error(`Unknown BoundedSpender pull source ${value}`);
  return source;
}

export interface SpenderPullState {
  source: PullSource;
  permit2Amount: bigint;
  permit2Expiration: bigint;
  permit2Nonce: bigint;
  /** ERC-20 `allowance(owner, spender)`: what an EIP-2612 direct authorization can still move. */
  erc20Allowance: bigint;
  /** `erc2612AuthorizationExpiry(owner, token)`: last second a direct authorization can pull. */
  erc20Expiration: bigint;
  remainingLifetime: bigint;
  spentToday: bigint;
  maxPerPull: bigint;
  maxPerDay: bigint;
  tokenDisabled: boolean;
  chainTimestamp: bigint;
}

export type PullLimit =
  | "tokenDisabled"
  | "notActivated"
  | "permit2Expired"
  | "permit2Allowance"
  | "authorizationExpired"
  | "erc20Allowance"
  | "remainingLifetime"
  | "maxPerPull"
  | "dailyRemaining";

export interface PullCapacity {
  /** Largest single `pull()` that would pass every spender and allowance check right now. */
  pullableNow: bigint;
  limitedBy: PullLimit;
}

/**
 * The source allowance alone overstates capacity: re-signing a larger amount raises the
 * allowance while `remainingLifetime` stays bounded by the frozen budget.
 */
export function computePullCapacity(state: SpenderPullState): PullCapacity {
  if (state.tokenDisabled) return { pullableNow: 0n, limitedBy: "tokenDisabled" };

  let limitedBy: PullLimit;
  let pullableNow: bigint;
  switch (state.source) {
    case "NONE":
      return { pullableNow: 0n, limitedBy: "notActivated" };
    case "PERMIT2":
      // Permit2 AllowanceTransfer: `if (block.timestamp > allowed.expiration) revert AllowanceExpired`.
      if (state.chainTimestamp > state.permit2Expiration) return { pullableNow: 0n, limitedBy: "permit2Expired" };
      limitedBy = "permit2Allowance";
      pullableNow = state.permit2Amount;
      break;
    case "ERC20_ALLOWANCE":
      // BoundedSpender: `if (block.timestamp > expiration) revert AuthorizationExpired`.
      if (state.chainTimestamp > state.erc20Expiration) return { pullableNow: 0n, limitedBy: "authorizationExpired" };
      limitedBy = "erc20Allowance";
      pullableNow = state.erc20Allowance;
      break;
  }

  const dailyRemaining = state.spentToday >= state.maxPerDay ? 0n : state.maxPerDay - state.spentToday;
  const others: Array<[PullLimit, bigint]> = [
    ["remainingLifetime", state.remainingLifetime],
    ["maxPerPull", state.maxPerPull],
    ["dailyRemaining", dailyRemaining],
  ];
  for (const [limit, value] of others) {
    if (value < pullableNow) {
      limitedBy = limit;
      pullableNow = value;
    }
  }
  return { pullableNow, limitedBy };
}
