// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {IAllowanceTransfer} from "../../contracts/interfaces/IAllowanceTransfer.sol";
import {MockERC20} from "./MockERC20.sol";

/// @dev Minimal Permit2 stub for unit tests — accepts any signature and tracks allowance.
contract MockPermit2 is IAllowanceTransfer {
    mapping(address => mapping(address => mapping(address => Allowance))) internal _allowance;

    struct Allowance {
        uint160 amount;
        uint48 expiration;
        uint48 nonce;
    }

    function allowance(address user, address token, address spender)
        external
        view
        returns (uint160 amount, uint48 expiration, uint48 nonce)
    {
        Allowance memory a = _allowance[user][token][spender];
        return (a.amount, a.expiration, a.nonce);
    }

    function permit(address owner, PermitSingle memory permitSingle, bytes calldata) external {
        Allowance storage a = _allowance[owner][permitSingle.details.token][permitSingle.spender];
        require(a.nonce == permitSingle.details.nonce, "NONCE");
        a.amount = permitSingle.details.amount;
        a.expiration = permitSingle.details.expiration;
        a.nonce = uint48(uint256(a.nonce) + 1);
    }

    function permit(address owner, PermitBatch memory permitBatch, bytes calldata) external {
        for (uint256 i; i < permitBatch.details.length; ++i) {
            PermitDetails memory d = permitBatch.details[i];
            Allowance storage a = _allowance[owner][d.token][permitBatch.spender];
            require(a.nonce == d.nonce, "NONCE");
            a.amount = d.amount;
            a.expiration = d.expiration;
            a.nonce = uint48(uint256(a.nonce) + 1);
        }
    }

    function transferFrom(address from, address to, uint160 amount, address token) external {
        Allowance storage a = _allowance[from][token][msg.sender];
        require(a.amount >= amount, "AMT");
        require(a.expiration == 0 || a.expiration >= block.timestamp, "EXP");
        a.amount -= amount;
        require(MockERC20(token).transferFrom(from, to, amount), "TRANSFER_FAILED");
    }

    function lockdown(TokenSpenderPair[] calldata approvals) external {
        for (uint256 i; i < approvals.length; ++i) {
            Allowance storage a = _allowance[msg.sender][approvals[i].token][approvals[i].spender];
            a.amount = 0;
            a.expiration = 0;
        }
    }

    /// @dev Mirrors Permit2 AllowanceTransfer.approve for Level 3 activation tests.
    function approve(address token, address spender, uint160 amount, uint48 expiration) external {
        Allowance storage a = _allowance[msg.sender][token][spender];
        a.amount = amount;
        a.expiration = expiration;
    }
}
