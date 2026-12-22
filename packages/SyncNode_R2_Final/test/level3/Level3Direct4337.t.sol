// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {ResetFirstERC20} from "../mocks/ResetFirstERC20.sol";
import {Controlled4337AccountTest} from "../Controlled4337Account.t.sol";
import {Controlled4337Account} from "../../contracts/account/Controlled4337Account.sol";
import {PackedUserOperation} from "account-abstraction/interfaces/PackedUserOperation.sol";
import {Level3PolicySpender} from "../../contracts/level3/Level3PolicySpender.sol";
import {Level3PolicyTypes} from "../../contracts/level3/Level3PolicyTypes.sol";
import {IAllowanceTransfer} from "../../contracts/interfaces/IAllowanceTransfer.sol";

/**
 * Real EntryPoint 0.7.0 + pinned Permit2 runtime. Inherited validation tests also exercise
 * the same account/paymaster generation. These are local integration tests, not wallet E2E.
 */
contract Level3Direct4337Test is Controlled4337AccountTest {
    function _policySpender() internal returns (Level3PolicySpender) {
        factory.createAccount(controller, 0); // Ready-account path: deployment is a prerequisite.
        return new Level3PolicySpender(
            Level3PolicyTypes.Policy({
                owner: account,
                token: SEPOLIA_USDC,
                permit2: PERMIT2,
                treasury: treasury,
                operator: operator,
                guardian: controller,
                maxPerOperation: AMOUNT / 2,
                maxPerDay: AMOUNT,
                lifetimeBudget: AMOUNT,
                expiration: uint48(block.timestamp + TTL),
                mode: Level3PolicyTypes.AuthorizationMode.STANDING,
                permittedOperations: bytes32(0),
                version: 1
            })
        );
    }

    function _level3Op(Level3PolicySpender target, bytes32 policyHash, uint48 expiration)
        internal
        view
        returns (PackedUserOperation memory op)
    {
        Controlled4337Account.Call[] memory calls = _planCalls(expiration);
        calls[1].data = abi.encodeWithSignature(
            "approve(address,address,uint160,uint48)", SEPOLIA_USDC, address(target), uint160(AMOUNT), expiration
        );
        calls[2] = Controlled4337Account.Call(address(target), 0, abi.encodeCall(target.activateByOwner, (policyHash)));
        op = _userOp();
        op.callData = abi.encodeCall(Controlled4337Account.executeBatch, (calls));
        op = _sign(_sponsor(op, address(paymaster), SIGNER_KEY, uint48(block.timestamp + 10 minutes)), CONTROLLER_KEY);
    }

    function test_level3ReadyAtomicActivationAndRemainingAllowance() public {
        Level3PolicySpender target = _policySpender();
        uint48 expiration = uint48(block.timestamp + TTL);
        PackedUserOperation memory op = _level3Op(target, target.POLICY_HASH(), expiration);
        assertEq(op.initCode.length, 0);
        assertTrue(account != controller);
        _handle(op);
        assertTrue(target.activated());
        assertEq(usdc.allowance(account, PERMIT2), AMOUNT);
        (uint160 remaining, uint48 actualExpiration, uint48 nonce) =
            IAllowanceTransfer(PERMIT2).allowance(account, SEPOLIA_USDC, address(target));
        assertEq(remaining, AMOUNT);
        assertEq(actualExpiration, expiration);
        assertEq(nonce, 0, "AllowanceTransfer.approve does not consume the permit nonce");
        assertEq(usdc.balanceOf(treasury), 0, "activation is not a business transfer");
        vm.prank(operator);
        target.pull(uint160(AMOUNT / 2));
        (remaining,, nonce) = IAllowanceTransfer(PERMIT2).allowance(account, SEPOLIA_USDC, address(target));
        assertEq(remaining, AMOUNT / 2);
        assertEq(nonce, 0);
        assertEq(target.spentLifetime(), AMOUNT / 2);
        assertEq(usdc.balanceOf(treasury), AMOUNT / 2);
        _expectFailedOp("AA25 invalid account nonce");
        _handle(op);
    }

    function test_level3ThirdCallFailureRollsBackBothApprovals() public {
        Level3PolicySpender target = _policySpender();
        _handle(_level3Op(target, bytes32(uint256(42)), uint48(block.timestamp + TTL)));
        assertFalse(target.activated());
        assertEq(usdc.allowance(account, PERMIT2), 0);
        (uint160 amount, uint48 expiration, uint48 nonce) =
            IAllowanceTransfer(PERMIT2).allowance(account, SEPOLIA_USDC, address(target));
        assertEq(amount, 0);
        assertEq(expiration, 0);
        assertEq(nonce, 0);
        assertEq(entryPoint.getNonce(account, 0), 1, "failed execution still consumes EntryPoint nonce");
    }

    function test_level3SecondCallRevertRollsBackErc20() public {
        Level3PolicySpender target = _policySpender();
        vm.mockCallRevert(
            PERMIT2,
            abi.encodeWithSignature(
                "approve(address,address,uint160,uint48)",
                SEPOLIA_USDC,
                address(target),
                uint160(AMOUNT),
                uint48(block.timestamp + TTL)
            ),
            "permit2 failed"
        );
        _handle(_level3Op(target, target.POLICY_HASH(), uint48(block.timestamp + TTL)));
        assertEq(usdc.allowance(account, PERMIT2), 0);
        assertFalse(target.activated());
    }

    function test_level3FalseApprovalCannotBeIgnoredEvenWithExistingAllowance() public {
        Level3PolicySpender target = _policySpender();
        vm.prank(account);
        usdc.approve(PERMIT2, AMOUNT);
        vm.mockCall(SEPOLIA_USDC, abi.encodeCall(usdc.approve, (PERMIT2, AMOUNT)), abi.encode(false));
        _handle(_level3Op(target, target.POLICY_HASH(), uint48(block.timestamp + TTL)));
        assertFalse(target.activated(), "false approve must revert even when activation could otherwise pass");
        (uint160 amount,,) = IAllowanceTransfer(PERMIT2).allowance(account, SEPOLIA_USDC, address(target));
        assertEq(amount, 0);
    }

    function test_level3ZeroExpirationIsNotPermanent() public {
        Level3PolicySpender target = _policySpender();
        _handle(_level3Op(target, target.POLICY_HASH(), 0));
        assertFalse(target.activated());
        assertEq(usdc.allowance(account, PERMIT2), 0);
    }

    function _fourCallOp(Level3PolicySpender target, bytes32 hash)
        internal
        view
        returns (PackedUserOperation memory op)
    {
        uint48 expiration = uint48(block.timestamp + TTL);
        Controlled4337Account.Call[] memory calls = new Controlled4337Account.Call[](4);
        calls[0] =
            Controlled4337Account.Call(SEPOLIA_USDC, 0, abi.encodeWithSignature("approve(address,uint256)", PERMIT2, 0));
        calls[1] = Controlled4337Account.Call(
            SEPOLIA_USDC, 0, abi.encodeWithSignature("approve(address,uint256)", PERMIT2, AMOUNT)
        );
        calls[2] = Controlled4337Account.Call(
            PERMIT2,
            0,
            abi.encodeWithSignature(
                "approve(address,address,uint160,uint48)", SEPOLIA_USDC, address(target), uint160(AMOUNT), expiration
            )
        );
        calls[3] = Controlled4337Account.Call(address(target), 0, abi.encodeCall(target.activateByOwner, (hash)));
        op = _userOp();
        op.callData = abi.encodeCall(Controlled4337Account.executeBatch, (calls));
        return _sign(_sponsor(op, address(paymaster), SIGNER_KEY, uint48(block.timestamp + 10 minutes)), CONTROLLER_KEY);
    }

    function test_fourCallResetFirstNoReturnTokenActivatesAtomically() public {
        Level3PolicySpender target = _policySpender();
        deployCodeTo("test/mocks/ResetFirstERC20.sol:ResetFirstERC20", SEPOLIA_USDC);
        ResetFirstERC20 token = ResetFirstERC20(SEPOLIA_USDC);
        token.mint(account, AMOUNT);
        vm.prank(account);
        token.approve(PERMIT2, 7);
        _handle(_fourCallOp(target, target.POLICY_HASH()));
        assertTrue(target.activated());
        assertEq(token.allowance(account, PERMIT2), AMOUNT);
    }

    function test_fourCallActivationFailureRestoresOriginalNonzeroAllowance() public {
        Level3PolicySpender target = _policySpender();
        deployCodeTo("test/mocks/ResetFirstERC20.sol:ResetFirstERC20", SEPOLIA_USDC);
        ResetFirstERC20 token = ResetFirstERC20(SEPOLIA_USDC);
        vm.prank(account);
        token.approve(PERMIT2, 7);
        _handle(_fourCallOp(target, bytes32(uint256(42))));
        assertFalse(target.activated());
        assertEq(token.allowance(account, PERMIT2), 7);
        (uint160 amount,,) = IAllowanceTransfer(PERMIT2).allowance(account, SEPOLIA_USDC, address(target));
        assertEq(amount, 0);
    }

    function test_approveRevertPreservesOriginalReason() public {
        factory.createAccount(controller, 0);
        bytes memory reason = abi.encodeWithSignature("Error(string)", "TOKEN_DENIED");
        vm.mockCallRevert(SEPOLIA_USDC, abi.encodeCall(usdc.approve, (PERMIT2, AMOUNT)), reason);
        Controlled4337Account.Call[] memory calls = new Controlled4337Account.Call[](1);
        calls[0] = Controlled4337Account.Call(SEPOLIA_USDC, 0, abi.encodeCall(usdc.approve, (PERMIT2, AMOUNT)));
        vm.expectRevert(reason);
        vm.prank(address(entryPoint));
        Controlled4337Account(account).executeBatch(calls);
    }
}
