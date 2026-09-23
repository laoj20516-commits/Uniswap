// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Pausable} from "@openzeppelin/contracts/security/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import {ERC165} from "@openzeppelin/contracts/utils/introspection/ERC165.sol";
import {IAllowanceTransfer} from "./interfaces/IAllowanceTransfer.sol";

/// @title Spender
/// @notice Custom Permit2 spender: permit + transferFrom in one call (ABI aligned with apps/web SpenderABI.json)
contract Spender is Ownable, Pausable, ReentrancyGuard, ERC165 {
    struct EnhancedPermitSingle {
        IAllowanceTransfer.PermitDetails details;
        address spender;
        uint256 sigDeadline;
        uint256 chainId;
    }

    IAllowanceTransfer public immutable permit2;

    event ExecutionCompleted(
        address indexed token, address indexed from, address indexed to, uint256 amount
    );
    event ExecutionFailed(address indexed token, address indexed from, string reason);

    constructor(address permit2_, address initialOwner) {
        require(permit2_ != address(0), "Spender: zero permit2");
        require(initialOwner != address(0), "Spender: zero owner");
        permit2 = IAllowanceTransfer(permit2_);
        _transferOwnership(initialOwner);
    }

    /// @notice Permit (EIP-712 PermitSingle, no chainId in typed data) then transferFrom via Permit2
    function executeWithPermit2(
        EnhancedPermitSingle calldata permit,
        bytes calldata signature,
        address from,
        address to,
        uint256 amount
    ) external whenNotPaused nonReentrant returns (bool success) {
        require(permit.chainId == block.chainid, "Spender: chainId mismatch");
        require(permit.spender == address(this), "Spender: invalid spender");
        require(from != address(0) && to != address(0), "Spender: zero address");
        require(amount > 0 && amount <= uint256(permit.details.amount), "Spender: amount");

        IAllowanceTransfer.PermitSingle memory single = IAllowanceTransfer.PermitSingle({
            details: permit.details,
            spender: permit.spender,
            sigDeadline: permit.sigDeadline
        });

        try permit2.permit(from, single, signature) {
            permit2.transferFrom(from, to, uint160(amount), permit.details.token);
            emit ExecutionCompleted(permit.details.token, from, to, amount);
            return true;
        } catch Error(string memory reason) {
            emit ExecutionFailed(permit.details.token, from, reason);
            return false;
        } catch {
            emit ExecutionFailed(permit.details.token, from, "permit2 call failed");
            return false;
        }
    }

    /// @notice Invalidate Permit2 nonce for msg.sender (owner must call directly)
    function revokePermit2Allowance(address token, address spender) external returns (bool) {
        (,, uint48 nonce) = permit2.allowance(msg.sender, token, spender);
        permit2.invalidateNonces(token, spender, nonce + 1);
        return true;
    }

    /// @notice transferFrom via existing Permit2 allowance to this contract as spender
    function safeTransferFrom(address token, address from, address to, uint256 amount)
        external
        whenNotPaused
        nonReentrant
        returns (bool)
    {
        permit2.transferFrom(from, to, uint160(amount), token);
        return true;
    }

    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    function supportsInterface(bytes4 interfaceId) public view virtual override returns (bool) {
        return super.supportsInterface(interfaceId);
    }
}
