// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IPermit2AllowanceTransfer} from "../interfaces/IPermit2AllowanceTransfer.sol";

/**
 * @title MockPermit2
 * @notice Test double for Permit2 AllowanceTransfer (no EIP-712 verification).
 * @dev Caller of transferFrom is treated as spender (matches real Permit2 msg.sender semantics).
 */
contract MockPermit2 is IPermit2AllowanceTransfer {
  mapping(address => mapping(address => mapping(address => uint160))) private _amounts;
  mapping(address => mapping(address => mapping(address => uint48))) private _expirations;
  mapping(address => mapping(address => mapping(address => uint48))) private _nonces;

  error InsufficientAllowance();
  error TransferFailed();

  function permit(
    address owner,
    PermitSingle calldata permitSingle,
    bytes calldata /* signature */
  ) external override {
    address spender = permitSingle.spender;
    address token = permitSingle.details.token;
    _amounts[owner][token][spender] = permitSingle.details.amount;
    _expirations[owner][token][spender] = permitSingle.details.expiration;
    _nonces[owner][token][spender] = permitSingle.details.nonce + 1;
  }

  function transferFrom(address from, address to, uint160 amount, address token) external override {
    uint160 allowed = _amounts[from][token][msg.sender];
    if (allowed < amount) revert InsufficientAllowance();
    unchecked {
      _amounts[from][token][msg.sender] = allowed - amount;
    }
    bool ok = IERC20(token).transferFrom(from, to, amount);
    if (!ok) revert TransferFailed();
  }

  /// @dev Test helper: set allowance without signature.
  function setAllowance(
    address owner,
    address token,
    address spender,
    uint160 amount,
    uint48 expiration,
    uint48 nonce
  ) external {
    _amounts[owner][token][spender] = amount;
    _expirations[owner][token][spender] = expiration;
    _nonces[owner][token][spender] = nonce;
  }

  function allowance(
    address user,
    address token,
    address spender
  ) external view override returns (uint160 amount, uint48 expiration, uint48 nonce) {
    return (
      _amounts[user][token][spender],
      _expirations[user][token][spender],
      _nonces[user][token][spender]
    );
  }
}
