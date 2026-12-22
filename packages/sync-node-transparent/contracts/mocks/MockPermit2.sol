// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {MessageHashUtils} from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";

import {IAllowanceTransfer} from "../interfaces/IAllowanceTransfer.sol";

/**
 * @title MockPermit2
 * @notice TEST ONLY. Reproduces canonical Permit2 AllowanceTransfer semantics:
 * EIP-712 domain ("Permit2", chainId, verifyingContract — no version), PermitSingle hashing,
 * sigDeadline, nonce sequencing, expiration (0 => block.timestamp), uint160.max = unlimited,
 * and the same custom errors. EOA signatures only (no EIP-1271).
 */
contract MockPermit2 is IAllowanceTransfer {
    using SafeERC20 for IERC20;

    struct PackedAllowance {
        uint160 amount;
        uint48 expiration;
        uint48 nonce;
    }

    bytes32 private constant _TYPE_HASH = keccak256("EIP712Domain(string name,uint256 chainId,address verifyingContract)");
    bytes32 private constant _HASHED_NAME = keccak256("Permit2");
    bytes32 private constant _PERMIT_DETAILS_TYPEHASH =
        keccak256("PermitDetails(address token,uint160 amount,uint48 expiration,uint48 nonce)");
    bytes32 private constant _PERMIT_SINGLE_TYPEHASH =
        keccak256(
            "PermitSingle(PermitDetails details,address spender,uint256 sigDeadline)PermitDetails(address token,uint160 amount,uint48 expiration,uint48 nonce)"
        );

    mapping(address user => mapping(address token => mapping(address spender => PackedAllowance))) private _allowances;

    error SignatureExpired(uint256 signatureDeadline);
    error InvalidSigner();
    error InvalidNonce();
    error AllowanceExpired(uint256 deadline);
    error InsufficientAllowance(uint256 amount);

    function DOMAIN_SEPARATOR() public view returns (bytes32) {
        return keccak256(abi.encode(_TYPE_HASH, _HASHED_NAME, block.chainid, address(this)));
    }

    function permit(address owner, PermitSingle memory permitSingle, bytes calldata signature) external {
        if (block.timestamp > permitSingle.sigDeadline) {
            revert SignatureExpired(permitSingle.sigDeadline);
        }

        bytes32 structHash = keccak256(
            abi.encode(
                _PERMIT_SINGLE_TYPEHASH,
                keccak256(abi.encode(_PERMIT_DETAILS_TYPEHASH, permitSingle.details)),
                permitSingle.spender,
                permitSingle.sigDeadline
            )
        );
        (address signer, ECDSA.RecoverError err, ) = ECDSA.tryRecover(
            MessageHashUtils.toTypedDataHash(DOMAIN_SEPARATOR(), structHash),
            signature
        );
        if (err != ECDSA.RecoverError.NoError || signer != owner) {
            revert InvalidSigner();
        }

        PermitDetails memory details = permitSingle.details;
        PackedAllowance storage allowed = _allowances[owner][details.token][permitSingle.spender];
        if (allowed.nonce != details.nonce) {
            revert InvalidNonce();
        }

        allowed.amount = details.amount;
        allowed.expiration = details.expiration == 0 ? uint48(block.timestamp) : details.expiration;
        allowed.nonce = details.nonce + 1;
    }

    function transferFrom(address from, address to, uint160 amount, address token) external {
        PackedAllowance storage allowed = _allowances[from][token][msg.sender];

        if (block.timestamp > allowed.expiration) {
            revert AllowanceExpired(allowed.expiration);
        }

        uint160 maxAmount = allowed.amount;
        if (maxAmount != type(uint160).max) {
            if (amount > maxAmount) {
                revert InsufficientAllowance(maxAmount);
            }
            allowed.amount = maxAmount - amount;
        }

        IERC20(token).safeTransferFrom(from, to, amount);
    }

    function approve(address token, address spender, uint160 amount, uint48 expiration) external {
        PackedAllowance storage allowed = _allowances[msg.sender][token][spender];
        allowed.amount = amount;
        allowed.expiration = expiration == 0 ? uint48(block.timestamp) : expiration;
    }

    function allowance(
        address user,
        address token,
        address spender
    ) external view returns (uint160 amount, uint48 expiration, uint48 nonce) {
        PackedAllowance storage allowed = _allowances[user][token][spender];
        return (allowed.amount, allowed.expiration, allowed.nonce);
    }
}
