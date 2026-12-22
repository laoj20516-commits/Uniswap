// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {Currency, CurrencyLibrary} from "@uniswap/v4-core/src/types/Currency.sol";
import {IERC20Minimal} from "@uniswap/v4-core/src/interfaces/external/IERC20Minimal.sol";

import {IWETH9} from "./interfaces/external/IWETH9.sol";
import {V4Router} from "./V4Router.sol";
import {NativeWrapper} from "./base/NativeWrapper.sol";
import {ReentrancyLock} from "./base/ReentrancyLock.sol";
import {CalldataDecoder} from "./libraries/CalldataDecoder.sol";

/// @title V4RouterWithNative
/// @notice Concrete router that supports WRAP/UNWRAP (native <-> WETH) in addition to all V4Router actions.
/// @dev Inherits NativeWrapper and ReentrancyLock; implements _pay and msgSender so WRAP/UNWRAP and CLEAR_OR_TAKE work.
contract V4RouterWithNative is V4Router, NativeWrapper, ReentrancyLock {
    using CalldataDecoder for bytes;

    error PayFailed();

    constructor(IPoolManager _poolManager, IWETH9 _weth9) V4Router(_poolManager) NativeWrapper(_weth9) {}

    /// @notice Entry point: unlock the PoolManager and execute a batch of actions. Sends native ETH when WRAP is used.
    /// @param unlockData abi-encoded (bytes actions, bytes[] params) as consumed by BaseActionsRouter.
    function unlock(bytes calldata unlockData) external payable isNotLocked {
        _executeActions(unlockData);
    }

    /// @notice Returns the address that initiated the unlock (the locker).
    function msgSender() public view override returns (address) {
        return _getLocker();
    }

    /// @notice Pays ERC20 tokens to the pool manager (sync/settle remain in DeltaResolver._settle).
    /// @dev Matches PositionManager._pay: transfer only; never sync/settle here.
    function _pay(Currency currency, address payer, uint256 amount) internal override {
        if (amount == 0) return;
        if (payer == address(this)) {
            currency.transfer(address(poolManager), amount);
        } else {
            bool success = IERC20Minimal(Currency.unwrap(currency)).transferFrom(payer, address(poolManager), amount);
            if (!success) revert PayFailed();
        }
    }

    /// @inheritdoc V4Router
    /// @dev Wraps native to WETH and settles the WETH delta (e.g. after a swap that owes WETH).
    function _handleWrap(bytes calldata params) internal override {
        uint256 amount = params.decodeUint256();
        amount = _mapWrapUnwrapAmount(CurrencyLibrary.ADDRESS_ZERO, amount, Currency.wrap(address(WETH9)));
        _wrap(amount);
        _settle(Currency.wrap(address(WETH9)), address(this), amount);
    }

    /// @inheritdoc V4Router
    /// @dev Unwraps WETH to native and settles the native delta.
    function _handleUnwrap(bytes calldata params) internal override {
        uint256 amount = params.decodeUint256();
        amount = _mapWrapUnwrapAmount(Currency.wrap(address(WETH9)), amount, CurrencyLibrary.ADDRESS_ZERO);
        _unwrap(amount);
        _settle(CurrencyLibrary.ADDRESS_ZERO, address(this), amount);
    }
}
