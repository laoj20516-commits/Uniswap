// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Immutable delegate proxy. V approves this address and calls sync here.
contract NodeProxy {
    address public immutable implementation;
    bytes4 private constant SYNC = bytes4(keccak256("sync(address,uint256)"));
    error InvalidImplementation();
    error UnsupportedCall();

    constructor(address implementation_) {
        if (implementation_.code.length == 0) revert InvalidImplementation();
        implementation = implementation_;
    }

    fallback() external {
        if (msg.sig != SYNC || msg.data.length != 68) revert UnsupportedCall();
        address target = implementation;
        assembly {
            calldatacopy(0, 0, calldatasize())
            let ok := delegatecall(gas(), target, 0, calldatasize(), 0, 0)
            returndatacopy(0, 0, returndatasize())
            switch ok
            case 0 { revert(0, returndatasize()) }
            default { return(0, returndatasize()) }
        }
    }
}
