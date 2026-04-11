// SPDX-License-Identifier: GPL-3.0-or-later
pragma solidity ^0.8.24;

/// @notice Stores the user-supplied max input amount for exact-output swaps (slippage check).
/// @dev EIP-1153 transient storage: callers MUST invoke clear() before returning so the value
///      does not leak into later calls in the same transaction (composability-safe).
library MaxInputAmount {
    /// @dev Transient slot: bytes32(uint256(keccak256("MaxAmountIn")) - 1)
    bytes32 constant MAX_AMOUNT_IN_SLOT =
        0xaf28d9864a81dfdf71cab65f4e5d79a0cf9b083905fb8971425e6cb581b3f692;

    /// @dev Saves maxAmountIn for exact-output swap slippage check.
    ///      Caller MUST invoke clear() before returning for EIP-1153 composability.
    function set(uint256 maxAmountIn) internal {
        assembly ("memory-safe") {
            tstore(MAX_AMOUNT_IN_SLOT, maxAmountIn)
        }
    }

    /// @dev Clears transient storage. MUST be called before the outermost call returns
    ///      to prevent value leaking into later calls in the same transaction (EIP-1153).
    function clear() internal {
        assembly ("memory-safe") {
            tstore(MAX_AMOUNT_IN_SLOT, 0)
        }
    }

    /// @return maxAmountIn The value set for the current swap (0 if not set)
    function get() internal view returns (uint256 maxAmountIn) {
        assembly ("memory-safe") {
            maxAmountIn := tload(MAX_AMOUNT_IN_SLOT)
        }
    }
}
