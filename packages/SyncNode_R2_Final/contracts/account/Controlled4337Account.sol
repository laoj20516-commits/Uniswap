// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {IAccount} from "account-abstraction/interfaces/IAccount.sol";
import {IEntryPoint} from "account-abstraction/interfaces/IEntryPoint.sol";
import {PackedUserOperation} from "account-abstraction/interfaces/PackedUserOperation.sol";
import {UserOperationLib} from "account-abstraction/core/UserOperationLib.sol";
import {SIG_VALIDATION_FAILED, SIG_VALIDATION_SUCCESS} from "account-abstraction/core/Helpers.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IAllowanceTransfer} from "../interfaces/IAllowanceTransfer.sol";

/**
 * @title Controlled4337Account
 * @notice ERC-4337 (EntryPoint v0.7) execution account controlled by one EOA (e.g. a MetaMask key).
 *         Level 2 policy, enforced in `validateUserOp` before anything executes:
 *         - only the pinned EntryPoint may validate or execute;
 *         - every UserOperation must name `expectedPaymaster` in `paymasterAndData`: a missing
 *           paymaster (user-paid) or any other paymaster fails validation, and the account never
 *           pays a prefund;
 *         - the controller's EIP-712 signature over the `userOpHash` must recover to `controller`.
 *
 *         Execution is `execute` / `executeBatch` only (plain CALL, revert on any failure; no
 *         delegatecall, no modes, no calls to itself). The one path outside the EntryPoint is
 *         `emergencyExit`: the controller, paying its own gas, can lock down Permit2 allowances,
 *         zero ERC-20 approvals to Permit2 and move token balances to itself — never call anything
 *         else — so funds stay recoverable if the project paymaster or backend goes away.
 *
 * @dev Deployed as an EIP-1167 clone by `Controlled4337AccountFactory`; `entryPoint`,
 *      `expectedPaymaster`, `permit2` and `factory` are immutables of the implementation, so every
 *      clone of one implementation has the same runtime code hash. There is no upgrade path:
 *      a new paymaster or EntryPoint is a new account generation.
 */
contract Controlled4337Account is IAccount {
    using SafeERC20 for IERC20;

    struct Call {
        address target;
        uint256 value;
        bytes data;
    }

    bytes32 private constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 private constant NAME_HASH = keccak256("Controlled4337Account");
    bytes32 private constant VERSION_HASH = keccak256("1");
    /// @notice The EIP-712 struct the controller signs; `userOpHash` is EntryPoint v0.7's hash.
    bytes32 public constant USER_OPERATION_TYPEHASH = keccak256("ControlledUserOperation(bytes32 userOpHash)");

    IEntryPoint public immutable entryPoint;
    address public immutable expectedPaymaster;
    address public immutable permit2;
    address public immutable factory;

    address public controller;

    event ControllerInitialized(address indexed controller);
    event EmergencyExit(address indexed controller, address[] tokens, address[] spenders);

    error NotEntryPoint();
    error NotFactory();
    error NotController();
    error AlreadyInitialized();
    error ZeroAddress();
    error SenderMismatch();
    error MissingRequiredPaymaster();
    error WrongPaymaster(address paymaster);
    error PrefundNotAllowed(uint256 missingAccountFunds);
    error SelfCallNotAllowed();
    error EmptyBatch();
    error ERC20ApprovalFailed();
    error EthTransferFailed();

    constructor(IEntryPoint entryPoint_, address expectedPaymaster_, address permit2_) {
        if (address(entryPoint_) == address(0) || expectedPaymaster_ == address(0) || permit2_ == address(0)) {
            revert ZeroAddress();
        }
        entryPoint = entryPoint_;
        expectedPaymaster = expectedPaymaster_;
        permit2 = permit2_;
        factory = msg.sender;
    }

    /// @notice Binds the clone to its controller; only the factory, once, in the deploying call.
    function initialize(address controller_) external {
        if (msg.sender != factory) revert NotFactory();
        if (controller != address(0)) revert AlreadyInitialized();
        if (controller_ == address(0)) revert ZeroAddress();
        controller = controller_;
        emit ControllerInitialized(controller_);
    }

    /// @inheritdoc IAccount
    function validateUserOp(PackedUserOperation calldata userOp, bytes32 userOpHash, uint256 missingAccountFunds)
        external
        returns (uint256 validationData)
    {
        if (msg.sender != address(entryPoint)) revert NotEntryPoint();
        if (userOp.sender != address(this)) revert SenderMismatch();
        if (userOp.paymasterAndData.length < UserOperationLib.PAYMASTER_DATA_OFFSET) {
            revert MissingRequiredPaymaster();
        }
        (address paymaster,,) = UserOperationLib.unpackPaymasterStaticFields(userOp.paymasterAndData);
        if (paymaster != expectedPaymaster) revert WrongPaymaster(paymaster);
        // With a paymaster the EntryPoint never asks the account for funds.
        if (missingAccountFunds != 0) revert PrefundNotAllowed(missingAccountFunds);

        (address signer, ECDSA.RecoverError error,) = ECDSA.tryRecover(controllerDigest(userOpHash), userOp.signature);
        if (error != ECDSA.RecoverError.NoError || userOp.signature.length != 65 || signer != controller) {
            return SIG_VALIDATION_FAILED;
        }
        return SIG_VALIDATION_SUCCESS;
    }

    /// @notice The EIP-712 digest the controller signs (`eth_signTypedData_v4`) for `userOpHash`.
    function controllerDigest(bytes32 userOpHash) public view returns (bytes32) {
        bytes32 domainSeparator =
            keccak256(abi.encode(DOMAIN_TYPEHASH, NAME_HASH, VERSION_HASH, block.chainid, address(this)));
        bytes32 structHash = keccak256(abi.encode(USER_OPERATION_TYPEHASH, userOpHash));
        return keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
    }

    function execute(address target, uint256 value, bytes calldata data) external {
        if (msg.sender != address(entryPoint)) revert NotEntryPoint();
        _call(target, value, data);
    }

    function executeBatch(Call[] calldata calls) external {
        if (msg.sender != address(entryPoint)) revert NotEntryPoint();
        if (calls.length == 0) revert EmptyBatch();
        for (uint256 i = 0; i < calls.length; i++) {
            _call(calls[i].target, calls[i].value, calls[i].data);
        }
    }

    /**
     * @notice Controller-only exit that needs neither the EntryPoint nor the project paymaster:
     *         `Permit2.lockdown` for every (token, spender) pair, `token.approve(permit2, 0)` and the
     *         whole token balance (and any ETH) to the controller. Nothing else can be called.
     */
    function emergencyExit(address[] calldata tokens, address[] calldata spenders) external {
        address controller_ = controller;
        if (msg.sender != controller_ || controller_ == address(0)) revert NotController();

        if (spenders.length != 0) {
            IAllowanceTransfer.TokenSpenderPair[] memory pairs =
                new IAllowanceTransfer.TokenSpenderPair[](tokens.length * spenders.length);
            uint256 k = 0;
            for (uint256 i = 0; i < tokens.length; i++) {
                for (uint256 j = 0; j < spenders.length; j++) {
                    pairs[k++] = IAllowanceTransfer.TokenSpenderPair({token: tokens[i], spender: spenders[j]});
                }
            }
            IAllowanceTransfer(permit2).lockdown(pairs);
        }
        for (uint256 i = 0; i < tokens.length; i++) {
            IERC20 token = IERC20(tokens[i]);
            token.forceApprove(permit2, 0);
            uint256 balance = token.balanceOf(address(this));
            if (balance != 0) token.safeTransfer(controller_, balance);
        }
        if (address(this).balance != 0) {
            (bool ok,) = controller_.call{value: address(this).balance}("");
            if (!ok) revert EthTransferFailed();
        }
        emit EmergencyExit(controller_, tokens, spenders);
    }

    function _call(address target, uint256 value, bytes calldata data) private {
        if (target == address(this)) revert SelfCallNotAllowed();
        (bool ok, bytes memory result) = target.call{value: value}(data);
        if (!ok) {
            assembly ("memory-safe") {
                revert(add(result, 0x20), mload(result))
            }
        }
        // ERC-20 permits false-returning and no-return tokens. A successful CALL alone
        // does not establish approval; fail before executing the rest of the batch.
        if (data.length >= 4 && bytes4(data[:4]) == IERC20.approve.selector) {
            if (target.code.length == 0 || (result.length != 0 && (result.length != 32 || !abi.decode(result, (bool)))))
            {
                revert ERC20ApprovalFailed();
            }
        }
    }
}
