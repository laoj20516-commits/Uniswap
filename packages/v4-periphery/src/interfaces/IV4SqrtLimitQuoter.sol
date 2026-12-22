// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";

/// @title IV4SqrtLimitQuoter
/// @notice Lens for quoting exact-input swaps that may stop at an arbitrary sqrt price (e.g. next tick),
/// matching v4-sdk `Pool.getOutputAmount(amountIn, sqrtPriceLimitX96)` without requiring full input consumption.
/// @dev Deploy beside canonical V4Quoter; not a replacement for production routing quotes.
interface IV4SqrtLimitQuoter {
    struct QuoteExactInputSingleToSqrtLimitParams {
        PoolKey poolKey;
        bool zeroForOne;
        uint128 exactAmountInMax;
        uint160 sqrtPriceLimitX96;
        bytes hookData;
    }

    /// @notice Quote exact input swap capped by `sqrtPriceLimitX96` (same semantics as PoolManager.swap).
    /// @return amountOut output of the swap leg that is positive (token1 if zeroForOne, else token0)
    /// @return gasEstimate rough gas spent inside the quote (best-effort)
    function quoteExactInputSingleToSqrtLimit(QuoteExactInputSingleToSqrtLimitParams memory params)
        external
        returns (uint256 amountOut, uint256 gasEstimate);
}
