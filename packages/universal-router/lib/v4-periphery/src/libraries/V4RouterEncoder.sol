// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";

/// @title V4RouterEncoder
/// @notice Helper to build unlockData for V4RouterWithNative.unlock(bytes calldata unlockData).
/// @dev unlockData = abi.encode(bytes actions, bytes[] params); params[i] are the ABI-encoded args for actions[i].
library V4RouterEncoder {
    /// @notice Encode the full unlock payload expected by BaseActionsRouter / V4RouterWithNative.
    /// @param actions One byte per action (e.g. bytes(hex"150d") = WRAP then SETTLE_PAIR).
    /// @param params Same length as actions; params[i] = abi-encoded parameters for actions[i].
    function encodeUnlock(bytes memory actions, bytes[] memory params) internal pure returns (bytes memory) {
        return abi.encode(actions, params);
    }

    /// @notice Encode params for WRAP (0x15). Amount can be explicit or ActionConstants.OPEN_DELTA / CONTRACT_BALANCE.
    function encodeWrapParams(uint256 amount) internal pure returns (bytes memory) {
        return abi.encode(amount);
    }

    /// @notice Encode params for UNWRAP (0x16).
    function encodeUnwrapParams(uint256 amount) internal pure returns (bytes memory) {
        return abi.encode(amount);
    }

    /// @notice Encode params for CLEAR_OR_TAKE (0x13): (Currency currency, uint256 amountMax).
    function encodeClearOrTakeParams(Currency currency, uint256 amountMax) internal pure returns (bytes memory) {
        return abi.encode(currency, amountMax);
    }

    /// @notice Build unlockData for a single WRAP action.
    function encodeUnlockWrap(uint256 amount) internal pure returns (bytes memory) {
        bytes memory actions = hex"15";
        bytes[] memory params = new bytes[](1);
        params[0] = encodeWrapParams(amount);
        return encodeUnlock(actions, params);
    }

    /// @notice Build unlockData for a single UNWRAP action.
    function encodeUnlockUnwrap(uint256 amount) internal pure returns (bytes memory) {
        bytes memory actions = hex"16";
        bytes[] memory params = new bytes[](1);
        params[0] = encodeUnwrapParams(amount);
        return encodeUnlock(actions, params);
    }

    /// @notice Build unlockData for a single CLEAR_OR_TAKE action.
    function encodeUnlockClearOrTake(Currency currency, uint256 amountMax) internal pure returns (bytes memory) {
        bytes memory actions = hex"13";
        bytes[] memory params = new bytes[](1);
        params[0] = encodeClearOrTakeParams(currency, amountMax);
        return encodeUnlock(actions, params);
    }
}
