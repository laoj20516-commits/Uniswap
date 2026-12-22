// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

/// @dev Minimal contract owner (stand-in for an ERC-4337 account or EIP-7702 delegate): it
///      executes calls for its signer and validates the signer's ECDSA signatures via ERC-1271.
contract Erc1271Wallet {
    bytes4 internal constant ERC1271_MAGIC = 0x1626ba7e;

    address public immutable SIGNER;

    constructor(address signer) {
        SIGNER = signer;
    }

    function execute(address target, bytes calldata data) external returns (bytes memory result) {
        require(msg.sender == SIGNER, "not signer");
        bool ok;
        (ok, result) = target.call(data);
        require(ok, "call failed");
    }

    /// @dev All-or-nothing, like an ERC-4337 account's `executeBatch`.
    function executeBatch(address[] calldata targets, bytes[] calldata data) external {
        require(msg.sender == SIGNER, "not signer");
        require(targets.length == data.length, "length mismatch");
        for (uint256 i; i < targets.length; ++i) {
            (bool ok, bytes memory result) = targets[i].call(data[i]);
            if (!ok) {
                assembly ("memory-safe") {
                    revert(add(result, 32), mload(result))
                }
            }
        }
    }

    function isValidSignature(bytes32 hash, bytes calldata signature) external view returns (bytes4) {
        if (signature.length != 65) return 0xffffffff;
        bytes32 r = bytes32(signature[0:32]);
        bytes32 s = bytes32(signature[32:64]);
        uint8 v = uint8(signature[64]);
        return ecrecover(hash, v, r, s) == SIGNER ? ERC1271_MAGIC : bytes4(0xffffffff);
    }
}
