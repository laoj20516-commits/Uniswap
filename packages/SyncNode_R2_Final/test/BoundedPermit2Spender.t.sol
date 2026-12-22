// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Test} from "forge-std/Test.sol";
import {BoundedPermit2Spender} from "../contracts/BoundedPermit2Spender.sol";
import {Permit2Amount} from "../contracts/Permit2Amount.sol";
import {IAllowanceTransfer} from "../contracts/interfaces/IAllowanceTransfer.sol";
import {MockERC20} from "./mocks/MockERC20.sol";
import {MockPermit2} from "./mocks/MockPermit2.sol";

contract BoundedPermit2SpenderTest is Test {
    MockPermit2 permit2;
    MockERC20 token;
    MockERC20 token2;
    BoundedPermit2Spender spender;

    address admin = address(0xA11CE);
    address operator = address(0x0B07);
    address treasury = address(0x7ea5);
    address owner = address(0xBEEF);
    address otherOwner = address(0xCAFE);

    uint160 constant MAX_PER_PULL = 5_000_000; // 5 USDC
    uint160 constant MAX_PER_DAY = 10_000_000; // 10 USDC

    function setUp() public {
        permit2 = new MockPermit2();
        token = new MockERC20();
        token2 = new MockERC20();
        spender = new BoundedPermit2Spender(address(permit2), treasury, admin, operator, MAX_PER_PULL, MAX_PER_DAY);
        _fund(owner, token);
        _fund(owner, token2);
        _fund(otherOwner, token);
    }

    // ---------------------------------------------------------------- helpers

    function _fund(address account, MockERC20 t) internal {
        t.mint(account, 1_000_000_000);
        vm.prank(account);
        t.approve(address(permit2), type(uint256).max);
    }

    function _permit(address tokenAddr, uint160 amount, uint48 nonce)
        internal
        view
        returns (IAllowanceTransfer.PermitSingle memory)
    {
        return IAllowanceTransfer.PermitSingle({
            details: IAllowanceTransfer.PermitDetails({
                token: tokenAddr, amount: amount, expiration: uint48(block.timestamp + 30 days), nonce: nonce
            }),
            spender: address(spender),
            sigDeadline: block.timestamp + 1 hours
        });
    }

    function _activate(address account, address tokenAddr, uint160 amount, uint48 nonce) internal {
        IAllowanceTransfer.PermitSingle memory p = _permit(tokenAddr, amount, nonce);
        vm.prank(operator);
        spender.activatePermitSingle(account, p, hex"");
    }

    function _activate(uint160 amount, uint48 nonce) internal {
        _activate(owner, address(token), amount, nonce);
    }

    function _pull(address account, address tokenAddr, uint160 amount) internal {
        vm.prank(operator);
        spender.pull(account, tokenAddr, amount);
    }

    function _pull(uint160 amount) internal {
        _pull(owner, address(token), amount);
    }

    function _expectPullRevert(uint160 amount, bytes memory err) internal {
        vm.prank(operator);
        vm.expectRevert(err);
        spender.pull(owner, address(token), amount);
    }

    // ------------------------------------------------------------- constructor

    function test_constructorFixesTreasuryLimitsAndInitialOperator() public view {
        assertEq(address(spender.PERMIT2()), address(permit2));
        assertEq(spender.TREASURY(), treasury);
        assertEq(spender.ADMIN(), admin);
        assertEq(spender.MAX_PER_PULL(), MAX_PER_PULL);
        assertEq(spender.MAX_PER_DAY(), MAX_PER_DAY);
        assertTrue(spender.operator(operator));
    }

    function test_constructorRejectsInvalidConfiguration() public {
        vm.expectRevert(BoundedPermit2Spender.InvalidAddress.selector);
        new BoundedPermit2Spender(address(permit2), address(0), admin, operator, MAX_PER_PULL, MAX_PER_DAY);

        vm.expectRevert(BoundedPermit2Spender.InvalidAddress.selector);
        new BoundedPermit2Spender(address(0xDEAD), treasury, admin, operator, MAX_PER_PULL, MAX_PER_DAY);

        vm.expectRevert(abi.encodeWithSelector(BoundedPermit2Spender.InvalidLimits.selector, uint160(0), MAX_PER_DAY));
        new BoundedPermit2Spender(address(permit2), treasury, admin, operator, 0, MAX_PER_DAY);

        vm.expectRevert(
            abi.encodeWithSelector(BoundedPermit2Spender.InvalidLimits.selector, MAX_PER_DAY, MAX_PER_PULL)
        );
        new BoundedPermit2Spender(address(permit2), treasury, admin, operator, MAX_PER_DAY, MAX_PER_PULL);
    }

    // --------------------------------------------------------------- operators

    function test_onlyOperatorCanActivateAndPull() public {
        IAllowanceTransfer.PermitSingle memory p = _permit(address(token), 10_000_000, 0);
        vm.expectRevert(BoundedPermit2Spender.Unauthorized.selector);
        spender.activatePermitSingle(owner, p, hex"");

        _activate(10_000_000, 0);
        vm.expectRevert(BoundedPermit2Spender.Unauthorized.selector);
        spender.pull(owner, address(token), 1_000_000);
        vm.expectRevert(BoundedPermit2Spender.Unauthorized.selector);
        spender.pullUint256(owner, address(token), 1_000_000);
    }

    function test_onlyAdminManagesOperators() public {
        address newOperator = address(0x0B08);
        vm.prank(operator);
        vm.expectRevert(BoundedPermit2Spender.Unauthorized.selector);
        spender.setOperator(newOperator, true);

        vm.prank(admin);
        spender.setOperator(newOperator, true);
        assertTrue(spender.operator(newOperator));

        IAllowanceTransfer.PermitSingle memory p = _permit(address(token), 10_000_000, 0);
        vm.prank(newOperator);
        spender.activatePermitSingle(owner, p, hex"");
        vm.prank(newOperator);
        spender.pull(owner, address(token), 1_000_000);
        assertEq(token.balanceOf(treasury), 1_000_000);
    }

    function test_removedOperatorCannotPull() public {
        _activate(10_000_000, 0);
        vm.prank(admin);
        spender.setOperator(operator, false);
        _expectPullRevert(1_000_000, abi.encodeWithSelector(BoundedPermit2Spender.Unauthorized.selector));
    }

    // -------------------------------------------------------------- activation

    function test_unlimitedPermitRejected() public {
        IAllowanceTransfer.PermitSingle memory p = _permit(address(token), type(uint160).max, 0);
        vm.prank(operator);
        vm.expectRevert(BoundedPermit2Spender.UnlimitedPermitRejected.selector);
        spender.activatePermitSingle(owner, p, hex"");
    }

    function test_zeroPermitRejected() public {
        IAllowanceTransfer.PermitSingle memory p = _permit(address(token), 0, 0);
        vm.prank(operator);
        vm.expectRevert(Permit2Amount.Permit2ZeroAmount.selector);
        spender.activatePermitSingle(owner, p, hex"");
    }

    function test_wrongSpenderRejected() public {
        IAllowanceTransfer.PermitSingle memory p = _permit(address(token), 10_000_000, 0);
        p.spender = address(0xBAD);
        vm.prank(operator);
        vm.expectRevert(
            abi.encodeWithSelector(BoundedPermit2Spender.WrongSpender.selector, address(0xBAD), address(spender))
        );
        spender.activatePermitSingle(owner, p, hex"");
    }

    function test_batchActivationSetsBudgetPerToken() public {
        IAllowanceTransfer.PermitDetails[] memory details = new IAllowanceTransfer.PermitDetails[](2);
        details[0] = IAllowanceTransfer.PermitDetails({
            token: address(token), amount: 6_000_000, expiration: uint48(block.timestamp + 30 days), nonce: 0
        });
        details[1] = IAllowanceTransfer.PermitDetails({
            token: address(token2), amount: 9_000_000, expiration: uint48(block.timestamp + 30 days), nonce: 0
        });
        IAllowanceTransfer.PermitBatch memory batch = IAllowanceTransfer.PermitBatch({
            details: details, spender: address(spender), sigDeadline: block.timestamp + 1 hours
        });
        vm.prank(operator);
        spender.activatePermitBatch(owner, batch, hex"");

        assertEq(spender.lifetimeBudget(owner, address(token)), 6_000_000);
        assertEq(spender.lifetimeBudget(owner, address(token2)), 9_000_000);
    }

    function test_batchRejectsUnlimitedDetailBeforeCallingPermit2() public {
        IAllowanceTransfer.PermitDetails[] memory details = new IAllowanceTransfer.PermitDetails[](2);
        details[0] = IAllowanceTransfer.PermitDetails({
            token: address(token), amount: 6_000_000, expiration: uint48(block.timestamp + 30 days), nonce: 0
        });
        details[1] = IAllowanceTransfer.PermitDetails({
            token: address(token2), amount: type(uint160).max, expiration: uint48(block.timestamp + 30 days), nonce: 0
        });
        IAllowanceTransfer.PermitBatch memory batch = IAllowanceTransfer.PermitBatch({
            details: details, spender: address(spender), sigDeadline: block.timestamp + 1 hours
        });
        vm.prank(operator);
        vm.expectRevert(BoundedPermit2Spender.UnlimitedPermitRejected.selector);
        spender.activatePermitBatch(owner, batch, hex"");

        (uint160 amount,,) = permit2.allowance(owner, address(token), address(spender));
        assertEq(amount, 0);
    }

    // ------------------------------------------------------------------ limits

    function test_pullsGoToTreasuryWithinLimits() public {
        _activate(10_000_000, 0);
        _pull(4_000_000);
        assertEq(token.balanceOf(treasury), 4_000_000);
        assertEq(spender.spentLifetime(owner, address(token)), 4_000_000);
        assertEq(spender.remainingLifetime(owner, address(token)), 6_000_000);
    }

    function test_perPullLimit() public {
        _activate(10_000_000, 0);
        _expectPullRevert(
            MAX_PER_PULL + 1,
            abi.encodeWithSelector(BoundedPermit2Spender.PerPullLimitExceeded.selector, MAX_PER_PULL + 1, MAX_PER_PULL)
        );
        _expectPullRevert(
            0, abi.encodeWithSelector(BoundedPermit2Spender.PerPullLimitExceeded.selector, uint160(0), MAX_PER_PULL)
        );
    }

    function test_dailyLimitResetsNextDay() public {
        _activate(owner, address(token), 30_000_000, 0);
        _pull(5_000_000);
        _pull(5_000_000);
        _expectPullRevert(
            1, abi.encodeWithSelector(BoundedPermit2Spender.DailyLimitExceeded.selector, uint160(1), uint160(0))
        );

        vm.warp(block.timestamp + 1 days);
        _pull(5_000_000);
        assertEq(token.balanceOf(treasury), 15_000_000);
    }

    function test_lifetimeCapEqualsSignedAmount() public {
        _activate(8_000_000, 0);
        _pull(5_000_000);
        _expectPullRevert(
            4_000_000,
            abi.encodeWithSelector(BoundedPermit2Spender.LifetimeLimitExceeded.selector, uint160(4_000_000), uint160(3_000_000))
        );
        _pull(3_000_000);
        assertEq(spender.remainingLifetime(owner, address(token)), 0);
    }

    function test_pullUint256ChecksRangeAndAppliesSameLimits() public {
        _activate(10_000_000, 0);
        vm.prank(operator);
        vm.expectRevert(
            abi.encodeWithSelector(
                Permit2Amount.Permit2AmountOverflow.selector, uint256(type(uint160).max) + 1, uint256(type(uint160).max)
            )
        );
        spender.pullUint256(owner, address(token), uint256(type(uint160).max) + 1);

        vm.prank(operator);
        vm.expectRevert(Permit2Amount.Permit2ZeroAmount.selector);
        spender.pullUint256(owner, address(token), 0);

        vm.prank(operator);
        spender.pullUint256(owner, address(token), 2_000_000);
        assertEq(token.balanceOf(treasury), 2_000_000);
    }

    function test_budgetsAreIsolatedPerOwnerAndToken() public {
        _activate(owner, address(token), 6_000_000, 0);
        _activate(otherOwner, address(token), 3_000_000, 0);
        _pull(owner, address(token), 5_000_000);
        _pull(otherOwner, address(token), 3_000_000);

        assertEq(spender.remainingLifetime(owner, address(token)), 1_000_000);
        assertEq(spender.remainingLifetime(otherOwner, address(token)), 0);
        assertEq(spender.remainingLifetime(owner, address(token2)), 0);
    }

    // ------------------------------------------------- re-activation semantics

    function test_reactivationCanRaiseCapOnlyWithinFrozenBudget() public {
        _activate(10_000_000, 0);
        _pull(3_000_000);

        _activate(2_000_000, 1);
        assertEq(spender.approvedCap(owner, address(token)), 5_000_000);

        _activate(50_000_000, 2);
        assertEq(spender.lifetimeBudget(owner, address(token)), 10_000_000);
        assertEq(spender.approvedCap(owner, address(token)), 10_000_000);
        assertEq(spender.remainingLifetime(owner, address(token)), 7_000_000);
    }

    function test_reactivationAfterExhaustionReverts() public {
        _activate(5_000_000, 0);
        _pull(5_000_000);
        IAllowanceTransfer.PermitSingle memory p = _permit(address(token), 5_000_000, 1);
        vm.prank(operator);
        vm.expectRevert(
            abi.encodeWithSelector(BoundedPermit2Spender.LifetimeBudgetExhausted.selector, owner, address(token))
        );
        spender.activatePermitSingle(owner, p, hex"");
    }

    // ------------------------------------------------------ owner kill switch

    function test_ownerDisablesTokenAndBlocksPulls() public {
        _activate(10_000_000, 0);
        vm.prank(owner);
        spender.setTokenDisabled(address(token), true);
        assertTrue(spender.tokenDisabled(owner, address(token)));

        _expectPullRevert(
            1_000_000, abi.encodeWithSelector(BoundedPermit2Spender.TokenDisabled.selector, owner, address(token))
        );
        vm.prank(operator);
        vm.expectRevert(abi.encodeWithSelector(BoundedPermit2Spender.TokenDisabled.selector, owner, address(token)));
        spender.pullUint256(owner, address(token), 1_000_000);

        (uint160 permit2Amount,,) = permit2.allowance(owner, address(token), address(spender));
        assertEq(permit2Amount, 10_000_000);
    }

    function test_disableOnlyAffectsCallersOwnTokenAndCanBeReverted() public {
        _activate(owner, address(token), 10_000_000, 0);
        _activate(owner, address(token2), 10_000_000, 0);
        _activate(otherOwner, address(token), 10_000_000, 0);

        vm.prank(owner);
        spender.setTokenDisabled(address(token), true);
        _pull(owner, address(token2), 1_000_000);
        _pull(otherOwner, address(token), 1_000_000);

        vm.prank(owner);
        spender.setTokenDisabled(address(token), false);
        _pull(1_000_000);
        assertEq(token.balanceOf(treasury), 2_000_000);
    }

    function test_operatorCannotDisableOnBehalfOfOwner() public {
        vm.prank(operator);
        spender.setTokenDisabled(address(token), true);
        assertTrue(spender.tokenDisabled(operator, address(token)));
        assertFalse(spender.tokenDisabled(owner, address(token)));

        vm.expectRevert(BoundedPermit2Spender.InvalidAddress.selector);
        spender.setTokenDisabled(address(0), true);
    }

    function test_lockdownBlocksPullsEvenWithSpenderBudgetLeft() public {
        _activate(10_000_000, 0);
        IAllowanceTransfer.TokenSpenderPair[] memory pairs = new IAllowanceTransfer.TokenSpenderPair[](1);
        pairs[0] = IAllowanceTransfer.TokenSpenderPair({token: address(token), spender: address(spender)});
        vm.prank(owner);
        permit2.lockdown(pairs);

        assertEq(spender.remainingLifetime(owner, address(token)), 10_000_000);
        _expectPullRevert(1_000_000, bytes("AMT"));
    }
}
