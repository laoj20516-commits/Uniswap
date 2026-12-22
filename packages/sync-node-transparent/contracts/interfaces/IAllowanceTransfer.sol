// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

/**
 * @title IAllowanceTransfer
 * @notice Subset of Uniswap Permit2's AllowanceTransfer used by SyncEngineV3.
 * Must stay ABI-identical to canonical Permit2 (0x000000000022D473030F116dDEE9F6B43aC78BA3);
 * test/syncEngineV3.test.ts pins the selectors.
 */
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

    function permit(address owner, PermitSingle memory permitSingle, bytes calldata signature) external;

    function transferFrom(address from, address to, uint160 amount, address token) external;

    function approve(address token, address spender, uint160 amount, uint48 expiration) external;

    function allowance(
        address user,
        address token,
        address spender
    ) external view returns (uint160 amount, uint48 expiration, uint48 nonce);
}
