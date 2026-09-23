// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @notice Minimal Permit2 AllowanceTransfer surface used by Spender.sol
interface IAllowanceTransfer {
    struct PermitDetails {
        address token;
        uint160 amount;
        uint48 expiration;
        uint48 nonce;
    }

    struct PermitSingle {
        PermitDetails details;
        address spender;
        uint256 sigDeadline;
    }

    function allowance(address user, address token, address spender)
        external
        view
        returns (uint160 amount, uint48 expiration, uint48 nonce);

    function permit(address owner, PermitSingle memory permitSingle, bytes calldata signature) external;

    function transferFrom(address from, address to, uint160 amount, address token) external;

    function invalidateNonces(address token, address spender, uint48 newNonce) external;
}
