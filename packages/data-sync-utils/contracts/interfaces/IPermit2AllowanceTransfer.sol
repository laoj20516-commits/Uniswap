// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title IPermit2AllowanceTransfer
 * @notice Minimal official Permit2 AllowanceTransfer surface used by SyncEngineV2.
 * @dev PermitSingle has NO chainId field — chainId belongs to the EIP-712 domain.
 */
interface IPermit2AllowanceTransfer {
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

  function permit(
    address owner,
    PermitSingle calldata permitSingle,
    bytes calldata signature
  ) external;

  function transferFrom(address from, address to, uint160 amount, address token) external;

  function allowance(
    address user,
    address token,
    address spender
  ) external view returns (uint160 amount, uint48 expiration, uint48 nonce);
}
