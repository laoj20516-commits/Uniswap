// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {BasePaymaster} from "account-abstraction/core/BasePaymaster.sol";
import {IEntryPoint} from "account-abstraction/interfaces/IEntryPoint.sol";
import {PackedUserOperation} from "account-abstraction/interfaces/PackedUserOperation.sol";
import {UserOperationLib} from "account-abstraction/core/UserOperationLib.sol";
import {_packValidationData} from "account-abstraction/core/Helpers.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {MessageHashUtils} from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";

/**
 * @title SponsoredPlanPaymaster
 * @notice The project paymaster (EntryPoint v0.7). It pays only for UserOperations the backend
 *         sponsor service signed after checking them against a Canonical Approval Plan V2; the
 *         policy lives off-chain in that service, this contract only proves the signature.
 *
 *         `paymasterAndData` layout (same as eth-infinitism v0.7 VerifyingPaymaster):
 *         [0:20]   this paymaster
 *         [20:36]  paymasterVerificationGasLimit
 *         [36:52]  paymasterPostOpGasLimit
 *         [52:116] abi.encode(uint48 validUntil, uint48 validAfter)
 *         [116:181] 65-byte signature by `verifyingSigner` over EIP-191(getHash(userOp, validUntil, validAfter))
 *
 *         Stricter than the sample: the data must be exactly 181 bytes, the signature exactly 65
 *         bytes and recoverable (a malformed one fails validation instead of reverting in ECDSA),
 *         and `validUntil` must be set so no sponsorship is valid forever.
 *
 * @dev The owner can rotate the signer (`setVerifyingSigner`) without a new account generation,
 *      which Controlled4337Account would need because it pins the paymaster address. Validation
 *      therefore reads this contract's storage, which ERC-7562 (STO-031) allows only for a staked
 *      paymaster: bundlers refuse its operations until the owner has called `addStake`.
 */
contract SponsoredPlanPaymaster is BasePaymaster {
    using UserOperationLib for PackedUserOperation;

    uint256 private constant VALID_TIMESTAMP_OFFSET = PAYMASTER_DATA_OFFSET;
    uint256 private constant SIGNATURE_OFFSET = VALID_TIMESTAMP_OFFSET + 64;
    uint256 private constant SIGNATURE_LENGTH = 65;
    uint256 public constant PAYMASTER_AND_DATA_LENGTH = SIGNATURE_OFFSET + SIGNATURE_LENGTH;

    address public verifyingSigner;

    event VerifyingSignerChanged(address indexed previousSigner, address indexed newSigner);

    error ZeroSigner();
    error InvalidPaymasterDataLength(uint256 length);
    error ValidUntilRequired();

    constructor(IEntryPoint entryPoint_, address verifyingSigner_, address owner_) BasePaymaster(entryPoint_) {
        _setVerifyingSigner(verifyingSigner_);
        if (owner_ != msg.sender) _transferOwnership(owner_);
    }

    /**
     * @notice Replaces the sponsor service key. Takes effect for every operation validated after this
     *         transaction, including ones the old key already signed but that are not yet included.
     */
    function setVerifyingSigner(address newSigner) external onlyOwner {
        _setVerifyingSigner(newSigner);
    }

    function _setVerifyingSigner(address newSigner) private {
        if (newSigner == address(0)) revert ZeroSigner();
        emit VerifyingSignerChanged(verifyingSigner, newSigner);
        verifyingSigner = newSigner;
    }

    /**
     * @notice What the sponsor service signs (after EIP-191 prefixing). Covers every UserOperation
     *         field except the signature and the paymaster data itself, plus chain, paymaster and the
     *         validity window. The account's own signature covers the whole `paymasterAndData`.
     */
    function getHash(PackedUserOperation calldata userOp, uint48 validUntil, uint48 validAfter)
        public
        view
        returns (bytes32)
    {
        return keccak256(
            abi.encode(
                userOp.getSender(),
                userOp.nonce,
                keccak256(userOp.initCode),
                keccak256(userOp.callData),
                userOp.accountGasLimits,
                uint256(bytes32(userOp.paymasterAndData[PAYMASTER_VALIDATION_GAS_OFFSET:PAYMASTER_DATA_OFFSET])),
                userOp.preVerificationGas,
                userOp.gasFees,
                block.chainid,
                address(this),
                validUntil,
                validAfter
            )
        );
    }

    function parsePaymasterAndData(bytes calldata paymasterAndData)
        public
        pure
        returns (uint48 validUntil, uint48 validAfter, bytes calldata signature)
    {
        if (paymasterAndData.length != PAYMASTER_AND_DATA_LENGTH) {
            revert InvalidPaymasterDataLength(paymasterAndData.length);
        }
        (validUntil, validAfter) = abi.decode(paymasterAndData[VALID_TIMESTAMP_OFFSET:SIGNATURE_OFFSET], (uint48, uint48));
        signature = paymasterAndData[SIGNATURE_OFFSET:];
    }

    function _validatePaymasterUserOp(PackedUserOperation calldata userOp, bytes32, uint256)
        internal
        view
        override
        returns (bytes memory context, uint256 validationData)
    {
        (uint48 validUntil, uint48 validAfter, bytes calldata signature) = parsePaymasterAndData(userOp.paymasterAndData);
        if (validUntil == 0) revert ValidUntilRequired();

        bytes32 hash = MessageHashUtils.toEthSignedMessageHash(getHash(userOp, validUntil, validAfter));
        (address signer, ECDSA.RecoverError error,) = ECDSA.tryRecover(hash, signature);
        bool sigFailed = error != ECDSA.RecoverError.NoError || signer != verifyingSigner;
        return ("", _packValidationData(sigFailed, validUntil, validAfter));
    }
}
