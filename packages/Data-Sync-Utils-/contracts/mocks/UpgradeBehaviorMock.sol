// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";

/// @dev Test-only UUPS target used to exercise factory upgrade error handling.
contract UpgradeBehaviorMock is UUPSUpgradeable {
    error ExpectedCustomError();

    address private _ops;
    uint256 private _maxBatchSize;
    address private _factory;

    function succeed() external {}

    function revertWithReason() external pure {
        revert("expected reason");
    }

    function revertWithPanic() external pure {
        assert(false);
    }

    /// @dev Panic(0) so factory _uintToString covers the zero branch.
    function revertWithPanicZero() external pure {
        assembly {
            mstore(0x00, 0x4e487b7100000000000000000000000000000000000000000000000000000000)
            mstore(0x04, 0)
            revert(0x00, 0x24)
        }
    }

    function revertWithCustomError() external pure {
        revert ExpectedCustomError();
    }

    function revertWithoutData() external pure {
        assembly {
            revert(0, 0)
        }
    }

    function revertWithShortData() external pure {
        assembly {
            mstore(0, 0x01)
            revert(31, 1)
        }
    }

    function revertWithMalformedError() external pure {
        assembly {
            mstore(0, shl(224, 0x08c379a0))
            mstore(4, 0x20)
            mstore(36, 0x1000)
            revert(0, 68)
        }
    }

    /// @dev Error(string) with ABI length field too large for the payload.
    function revertWithOversizedErrorLength() external pure {
        assembly {
            mstore(0, shl(224, 0x08c379a0))
            mstore(4, 0x20)
            mstore(36, 64)
            mstore(68, 0)
            revert(0, 100)
        }
    }

    function _authorizeUpgrade(address) internal view override {
        require(msg.sender == _factory, "not factory");
    }
}
