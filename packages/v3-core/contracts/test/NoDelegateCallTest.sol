// SPDX-License-Identifier: UNLICENSED
pragma solidity =0.7.6;

import '../NoDelegateCall.sol';

contract NoDelegateCallTest is NoDelegateCall {
    function canBeDelegateCalled() public view returns (uint256) {
        return block.timestamp / 5;
    }

    function cannotBeDelegateCalled() public view noDelegateCall returns (uint256) {
        return block.timestamp / 5;
    }

    function getGasCostOfCanBeDelegateCalled() external view returns (uint256) {
        uint256 gasBefore = gasleft();
        canBeDelegateCalled();
        return gasBefore - gasleft();
    }

    function getGasCostOfCannotBeDelegateCalled() external view returns (uint256) {
        uint256 gasBefore = gasleft();
        cannotBeDelegateCalled();
        return gasBefore - gasleft();
    }

    function callsIntoNoDelegateCallFunction() public view noDelegateCall returns (uint256) {
        return valueAfterNoDelegateGuard();
    }

    /// @dev Non-empty body: an empty `private view` helper used alone with `noDelegateCall` can be
    /// optimized such that the modifier is not enforced under delegatecall (solc 0.7.6 + istanbul).
    function valueAfterNoDelegateGuard() private view returns (uint256) {
        return block.timestamp / 5;
    }
}
