// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title DevPermit2Forwarder
 * @notice Local-development-only delegatecall forwarder.
 * @dev This contract is deliberately undeployable on public networks and does
 *      not implement any fallback allowance or signature-bypass mechanism.
 *      Production integrations must use the canonical Permit2 deployment.
 */
contract DevPermit2Forwarder {
    error LocalDevelopmentOnly(uint256 chainId);
    error InvalidTargetImplementation();

    uint256 private constant _HARDHAT_CHAIN_ID = 31337;

    /// forge-lint: disable-next-item(screaming-snake-case-immutable)
    address public immutable targetImplementation;

    constructor(address targetImplementation_) {
        if (block.chainid != _HARDHAT_CHAIN_ID) {
            revert LocalDevelopmentOnly(block.chainid);
        }
        if (
            targetImplementation_ == address(0) ||
            targetImplementation_.code.length == 0
        ) {
            revert InvalidTargetImplementation();
        }
        targetImplementation = targetImplementation_;
    }

    fallback() external payable {
        _forward();
    }

    receive() external payable {}

    function _forward() private {
        address target = targetImplementation;
        assembly {
            calldatacopy(0, 0, calldatasize())
            let success := delegatecall(
                gas(),
                target,
                0,
                calldatasize(),
                0,
                0
            )
            returndatacopy(0, 0, returndatasize())
            switch success
            case 0 { revert(0, returndatasize()) }
            default { return(0, returndatasize()) }
        }
    }
}
