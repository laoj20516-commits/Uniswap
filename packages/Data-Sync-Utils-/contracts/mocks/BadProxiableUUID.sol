// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @dev Returns fewer than 32 bytes from proxiableUUID for Factory UUID check coverage.
contract BadProxiableUUIDShortReturn {
    fallback() external {
        /* solhint-disable no-inline-assembly */
        assembly {
            mstore(0x00, 0x12345678)
            return(0x00, 0x04)
        }
        /* solhint-enable no-inline-assembly */
    }
}

/// @dev Reverts on any call so staticcall success=false.
contract BadProxiableUUIDRevert {
    fallback() external {
        revert("no uuid");
    }
}

/// @dev Returns 32 bytes that are not the ERC-1967 implementation slot.
contract BadProxiableUUIDWrongValue {
    /// forge-lint: disable-next-item(mixed-case-function)
    function proxiableUUID() external pure returns (bytes32) {
        // Intentionally not ERC-1967 impl slot; constant avoids forge asm-keccak256 note.
        return bytes32(uint256(1));
    }
}
