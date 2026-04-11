// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Vm} from "forge-std/Vm.sol";
import {console2} from "forge-std/console2.sol";
import {ISignatureTransfer} from "../../permit2/src/interfaces/ISignatureTransfer.sol";
import {IAllowanceTransfer} from "../../permit2/src/interfaces/IAllowanceTransfer.sol";
import {PermitHash} from "../../permit2/src/libraries/PermitHash.sol";

/// @title TestEIP712Utils
/// @notice Helpers for EIP-712 signing in Foundry tests.
/// @dev For `PermitHash` signature-transfer helpers, `structHash` must be computed with `msg.sender` equal to the
///      address that will call `permit2.permitTransferFrom` (typically `address(this)` in a test contract). `vm.startPrank`
///      does not change `msg.sender` for internal `permit.hash()` calls, so do not rely on prank for that.
library TestEIP712Utils {
    using PermitHash for IAllowanceTransfer.PermitSingle;
    using PermitHash for IAllowanceTransfer.PermitBatch;

    /// @notice Same as `PermitHash.hash(permit)` but with an explicit `spender` (use `address(this)` in tests).
    function structHashPermitTransferFrom(ISignatureTransfer.PermitTransferFrom memory permit, address spender)
        internal
        pure
        returns (bytes32)
    {
        bytes32 tokenPermissionsHash =
            keccak256(abi.encode(PermitHash._TOKEN_PERMISSIONS_TYPEHASH, permit.permitted));
        return keccak256(
            abi.encode(
                PermitHash._PERMIT_TRANSFER_FROM_TYPEHASH,
                tokenPermissionsHash,
                spender,
                permit.nonce,
                permit.deadline
            )
        );
    }

    /// @notice Same as `PermitHash.hash(permit)` for batch but with explicit `spender`.
    function structHashPermitBatchTransferFrom(
        ISignatureTransfer.PermitBatchTransferFrom memory permit,
        address spender
    ) internal pure returns (bytes32) {
        uint256 n = permit.permitted.length;
        bytes32[] memory tokenPermissionHashes = new bytes32[](n);
        for (uint256 i = 0; i < n; ++i) {
            tokenPermissionHashes[i] =
                keccak256(abi.encode(PermitHash._TOKEN_PERMISSIONS_TYPEHASH, permit.permitted[i]));
        }
        return keccak256(
            abi.encode(
                PermitHash._PERMIT_BATCH_TRANSFER_FROM_TYPEHASH,
                keccak256(abi.encodePacked(tokenPermissionHashes)),
                spender,
                permit.nonce,
                permit.deadline
            )
        );
    }

    /// @notice Same as `PermitHash.hashWithWitness` for single but with explicit `spender`.
    function structHashPermitTransferFromWithWitness(
        ISignatureTransfer.PermitTransferFrom memory permit,
        bytes32 witness,
        string memory witnessTypeString,
        address spender
    ) internal pure returns (bytes32) {
        bytes32 typeHash =
            keccak256(abi.encodePacked(PermitHash._PERMIT_TRANSFER_FROM_WITNESS_TYPEHASH_STUB, witnessTypeString));
        bytes32 tokenPermissionsHash =
            keccak256(abi.encode(PermitHash._TOKEN_PERMISSIONS_TYPEHASH, permit.permitted));
        return keccak256(
            abi.encode(typeHash, tokenPermissionsHash, spender, permit.nonce, permit.deadline, witness)
        );
    }

    function generateEIP712Signature(Vm vm, bytes32 domainSeparator, bytes32 structHash, uint256 signerSk)
        internal
        returns (bytes memory signature)
    {
        bytes32 finalHash = keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(signerSk, finalHash);
        return abi.encodePacked(r, s, v);
    }

    function generateEIP712SignatureWithWitness(
        Vm vm,
        bytes32 domainSeparator,
        ISignatureTransfer.PermitTransferFrom memory permit,
        bytes32 witness,
        string memory witnessTypeString,
        address spender,
        uint256 signerSk
    ) internal returns (bytes memory signature) {
        bytes32 structHash =
            structHashPermitTransferFromWithWitness(permit, witness, witnessTypeString, spender);
        return generateEIP712Signature(vm, domainSeparator, structHash, signerSk);
    }

    function generateEIP712SignatureBatch(
        Vm vm,
        bytes32 domainSeparator,
        ISignatureTransfer.PermitBatchTransferFrom memory permitBatch,
        address spender,
        uint256 signerSk
    ) internal returns (bytes memory signature) {
        bytes32 structHash = structHashPermitBatchTransferFrom(permitBatch, spender);
        return generateEIP712Signature(vm, domainSeparator, structHash, signerSk);
    }

    function generateEIP712SignatureBatchWithWitness(
        Vm vm,
        bytes32 domainSeparator,
        ISignatureTransfer.PermitBatchTransferFrom memory permitBatch,
        bytes32 witness,
        string memory witnessTypeString,
        address spender,
        uint256 signerSk
    ) internal returns (bytes memory signature) {
        bytes32 typeHash =
            keccak256(abi.encodePacked(PermitHash._PERMIT_BATCH_WITNESS_TRANSFER_FROM_TYPEHASH_STUB, witnessTypeString));
        uint256 n = permitBatch.permitted.length;
        bytes32[] memory tokenPermissionHashes = new bytes32[](n);
        for (uint256 i = 0; i < n; ++i) {
            tokenPermissionHashes[i] =
                keccak256(abi.encode(PermitHash._TOKEN_PERMISSIONS_TYPEHASH, permitBatch.permitted[i]));
        }
        bytes32 structHash = keccak256(
            abi.encode(
                typeHash,
                keccak256(abi.encodePacked(tokenPermissionHashes)),
                spender,
                permitBatch.nonce,
                permitBatch.deadline,
                witness
            )
        );
        return generateEIP712Signature(vm, domainSeparator, structHash, signerSk);
    }

    function generateEIP712SignaturePermitSingle(
        Vm vm,
        bytes32 domainSeparator,
        IAllowanceTransfer.PermitSingle memory permitSingle,
        uint256 signerSk
    ) internal returns (bytes memory signature) {
        bytes32 structHash = permitSingle.hash();
        return generateEIP712Signature(vm, domainSeparator, structHash, signerSk);
    }

    function generateEIP712SignaturePermitBatch(
        Vm vm,
        bytes32 domainSeparator,
        IAllowanceTransfer.PermitBatch memory permitBatch,
        uint256 signerSk
    ) internal returns (bytes memory signature) {
        bytes32 structHash = permitBatch.hash();
        return generateEIP712Signature(vm, domainSeparator, structHash, signerSk);
    }

    function verifySignature(bytes32 finalHash, bytes memory signature, address expectedSigner)
        internal
        pure
        returns (bool isValid)
    {
        require(signature.length == 65, "Invalid signature length");

        (bytes32 r, bytes32 s) = abi.decode(signature, (bytes32, bytes32));
        uint8 v = uint8(signature[64]);

        if (v < 27) v += 27;
        require(v == 27 || v == 28, "Invalid signature 'v' value");

        address recoveredSigner = ecrecover(finalHash, v, r, s);
        isValid = recoveredSigner == expectedSigner;

        return isValid;
    }

    function logSignatureVerification(bytes32 finalHash, bytes memory signature, address expectedSigner)
        internal
        view
    {
        (bytes32 r, bytes32 s) = abi.decode(signature, (bytes32, bytes32));
        uint8 v = uint8(signature[64]);
        address recoveredSigner = ecrecover(finalHash, v, r, s);

        console2.log("=== Signature Verification ===");
        console2.log("Final hash:", uint256(finalHash));
        console2.log("Recovered signer:", recoveredSigner);
        console2.log("Expected signer:", expectedSigner);
        console2.log("Signature valid:", recoveredSigner == expectedSigner);
    }

    function logTestEnvironment(
        string memory testName,
        address owner,
        address permitTransferCaller,
        address contractAddress
    ) internal view {
        console2.log("=== Test Environment:", testName, "===");
        console2.log("Owner address:", owner);
        console2.log("PermitTransfer caller (msg.sender):", permitTransferCaller);
        console2.log("Contract address:", contractAddress);
        console2.log("Current msg.sender:", msg.sender);
    }

    function generateEIP712Hash(bytes32 domainSeparator, bytes32 structHash)
        internal
        pure
        returns (bytes32 finalHash)
    {
        return keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
    }
}
