// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface ISyncToken {
    function balanceOf(address account) external view returns (uint256);
}

/// @notice Independent implementation of the frozen sync caller semantics.
/// Not recovered original / UUPS SyncEngineV2 source. Must be validated with a TRON toolchain before deployment.
contract SyncEngineV2 {
    address public immutable ops;
    address public immutable token;
    address private immutable SELF;
    // Proxy has no mutable storage; this slot belongs to delegated engine logic.
    bool private entered;

    error InvalidConfiguration();
    error ProxyRequired();
    error InvalidTransfer();
    error ReentrantCall();
    error TokenCallFailed();
    error TokenReturnedFalse();
    error BalanceMismatch();

    event Synced(address indexed source, address indexed token, address indexed ops, uint256 amount);

    constructor(address token_, address ops_) {
        if (token_.code.length == 0 || ops_ == address(0)) revert InvalidConfiguration();
        token = token_;
        ops = ops_;
        SELF = address(this);
    }

    function sync(address token_, uint256 amount) external {
        if (address(this) == SELF) revert ProxyRequired();
        if (entered) revert ReentrantCall();
        if (token_ != token || amount == 0 || msg.sender == ops) revert InvalidTransfer();
        entered = true;
        uint256 beforeSource = ISyncToken(token).balanceOf(msg.sender);
        uint256 beforeOps = ISyncToken(token).balanceOf(ops);
        (bool ok, bytes memory ret) = token.call(
            abi.encodeWithSignature("transferFrom(address,address,uint256)", msg.sender, ops, amount)
        );
        if (!ok) revert TokenCallFailed();
        if (ret.length != 0) {
            if (ret.length != 32) revert TokenReturnedFalse();
            uint256 result;
            assembly { result := mload(add(ret, 32)) }
            if (result != 1) revert TokenReturnedFalse();
        }
        uint256 afterSource = ISyncToken(token).balanceOf(msg.sender);
        uint256 afterOps = ISyncToken(token).balanceOf(ops);
        if (beforeSource < afterSource || beforeSource - afterSource != amount ||
            afterOps < beforeOps || afterOps - beforeOps != amount) revert BalanceMismatch();
        entered = false;
        emit Synced(msg.sender, token, ops, amount);
    }
}
