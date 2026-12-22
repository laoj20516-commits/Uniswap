// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

library Permit2Amount {
    error Permit2AmountOverflow(uint256 amount, uint256 maximum);
    error Permit2ZeroAmount();

    function toUint160(uint256 amount) internal pure returns (uint160) {
        if (amount > type(uint160).max) {
            revert Permit2AmountOverflow(amount, type(uint160).max);
        }
        return uint160(amount);
    }

    function toPositiveUint160(uint256 amount) internal pure returns (uint160) {
        if (amount == 0) revert Permit2ZeroAmount();
        return toUint160(amount);
    }
}
