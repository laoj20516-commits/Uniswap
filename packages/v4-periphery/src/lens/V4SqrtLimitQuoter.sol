// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {BalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {QuoterRevert} from "../libraries/QuoterRevert.sol";
import {BaseV4Quoter} from "../base/BaseV4Quoter.sol";
import {Locker} from "../libraries/Locker.sol";
import {IMsgSender} from "../interfaces/IMsgSender.sol";
import {IV4SqrtLimitQuoter} from "../interfaces/IV4SqrtLimitQuoter.sol";

/// @title V4SqrtLimitQuoter
/// @notice Quotes single-hop exact-input swaps with a caller-supplied sqrt price limit (partial fills allowed).
/// @dev Deploy with the same PoolManager as canonical V4Quoter. Interface apps set per-chain address in sdk-core / env.
contract V4SqrtLimitQuoter is IV4SqrtLimitQuoter, BaseV4Quoter, IMsgSender {
    using QuoterRevert for *;

    error NoOutput();

    constructor(IPoolManager _poolManager) BaseV4Quoter(_poolManager) {}

    modifier setMsgSender() {
        Locker.set(msg.sender);
        _;
        Locker.set(address(0));
    }

    /// @inheritdoc IV4SqrtLimitQuoter
    function quoteExactInputSingleToSqrtLimit(QuoteExactInputSingleToSqrtLimitParams memory params)
        external
        setMsgSender
        returns (uint256 amountOut, uint256 gasEstimate)
    {
        uint256 gasBefore = gasleft();
        try poolManager.unlock(abi.encodeCall(this._quoteExactInputSingleToSqrtLimit, (params))) {}
        catch (bytes memory reason) {
            gasEstimate = gasBefore - gasleft();
            amountOut = reason.parseQuoteAmount();
        }
    }

    /// @dev Runs inside unlock; reverts with QuoteSwap(amountOut) like V4Quoter
    function _quoteExactInputSingleToSqrtLimit(QuoteExactInputSingleToSqrtLimitParams calldata params)
        external
        selfOnly
        returns (bytes memory)
    {
        BalanceDelta swapDelta = _swapWithSqrtLimit(
            params.poolKey,
            params.zeroForOne,
            -int256(int128(params.exactAmountInMax)),
            params.sqrtPriceLimitX96,
            params.hookData,
            false
        );

        int128 out0 = swapDelta.amount0();
        int128 out1 = swapDelta.amount1();
        uint256 amountOut;
        if (params.zeroForOne) {
            if (out1 <= 0) revert NoOutput();
            amountOut = uint256(uint128(out1));
        } else {
            if (out0 <= 0) revert NoOutput();
            amountOut = uint256(uint128(out0));
        }
        amountOut.revertQuote();
    }

    /// @inheritdoc IMsgSender
    function msgSender() external view returns (address) {
        return Locker.get();
    }
}
