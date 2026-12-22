// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Test} from "forge-std/Test.sol";
import {BoundedSpender} from "../contracts/BoundedSpender.sol";
import {Permit2Amount} from "../contracts/Permit2Amount.sol";
import {IAllowanceTransfer} from "../contracts/interfaces/IAllowanceTransfer.sol";
import {E2EPermitToken} from "./mocks/E2EPermitToken.sol";
import {FallbackPermitToken} from "./mocks/FallbackPermitToken.sol";
import {MockPermit2} from "./mocks/MockPermit2.sol";

/// @notice EIP-2612 direct source: real ECDSA permits against E2EPermitToken, plus its interaction
///         with the Permit2 source on the same (owner, token).
contract BoundedSpenderErc2612Test is Test {
    // Anvil accounts #0 / #1 — public test keys, never funded on a real network.
    uint256 constant OWNER_KEY = 0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80;
    uint256 constant OTHER_KEY = 0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d;

    uint160 constant MAX_PER_PULL = 5_000_000;
    uint160 constant MAX_PER_DAY = 10_000_000;
    uint48 constant TTL = 30 days;

    address admin = address(0xA11CE);
    address operator = address(0x0B07);
    address treasury = address(0x7ea5);
    address owner;

    MockPermit2 permit2;
    E2EPermitToken token;
    BoundedSpender spender;

    struct Sig {
        uint8 v;
        bytes32 r;
        bytes32 s;
    }

    function setUp() public {
        permit2 = new MockPermit2();
        token = new E2EPermitToken(address(this));
        spender = new BoundedSpender(address(permit2), treasury, admin, operator, MAX_PER_PULL, MAX_PER_DAY, TTL);
        owner = vm.addr(OWNER_KEY);
        token.mint(owner, 1_000_000_000);
    }

    // ---------------------------------------------------------------- helpers

    function _sign(uint256 key, uint256 value, uint256 nonce, uint256 deadline) internal view returns (Sig memory sig) {
        bytes32 structHash =
            keccak256(abi.encode(token.PERMIT_TYPEHASH(), vm.addr(key), address(spender), value, nonce, deadline));
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", token.DOMAIN_SEPARATOR(), structHash));
        (sig.v, sig.r, sig.s) = vm.sign(key, digest);
    }

    function _sign(uint256 value) internal view returns (Sig memory) {
        return _sign(OWNER_KEY, value, token.nonces(owner), block.timestamp + 30 minutes);
    }

    function _activate(uint256 value, Sig memory sig) internal {
        vm.prank(operator);
        spender.activateErc2612Permit(owner, address(token), value, block.timestamp + 30 minutes, sig.v, sig.r, sig.s);
    }

    function _activate(uint256 value) internal {
        _activate(value, _sign(value));
    }

    function _expectActivateRevert(uint256 value, Sig memory sig, bytes memory err) internal {
        vm.prank(operator);
        vm.expectRevert(err);
        spender.activateErc2612Permit(owner, address(token), value, block.timestamp + 30 minutes, sig.v, sig.r, sig.s);
    }

    function _pull(uint160 amount) internal {
        vm.prank(operator);
        spender.pull(owner, address(token), amount);
    }

    function _expectPullRevert(uint160 amount, bytes memory err) internal {
        vm.prank(operator);
        vm.expectRevert(err);
        spender.pull(owner, address(token), amount);
    }

    function _activatePermit2(uint160 amount) internal {
        IAllowanceTransfer.PermitSingle memory p = IAllowanceTransfer.PermitSingle({
            details: IAllowanceTransfer.PermitDetails({
                token: address(token),
                amount: amount,
                expiration: uint48(block.timestamp + 30 days),
                nonce: _permit2Nonce()
            }),
            spender: address(spender),
            sigDeadline: block.timestamp + 1 hours
        });
        vm.prank(operator);
        spender.activatePermitSingle(owner, p, hex"");
    }

    function _permit2Nonce() internal view returns (uint48 nonce) {
        (,, nonce) = permit2.allowance(owner, address(token), address(spender));
    }

    // ------------------------------------------------------------- constructor

    function test_constructorFixesAuthorizationTtl() public view {
        assertEq(spender.ERC2612_AUTHORIZATION_TTL(), TTL);
    }

    function test_constructorRejectsZeroOrExcessiveTtl() public {
        vm.expectRevert(abi.encodeWithSelector(BoundedSpender.InvalidAuthorizationTtl.selector, uint48(0)));
        new BoundedSpender(address(permit2), treasury, admin, operator, MAX_PER_PULL, MAX_PER_DAY, 0);

        uint48 tooLong = spender.MAX_AUTHORIZATION_TTL() + 1;
        vm.expectRevert(abi.encodeWithSelector(BoundedSpender.InvalidAuthorizationTtl.selector, tooLong));
        new BoundedSpender(address(permit2), treasury, admin, operator, MAX_PER_PULL, MAX_PER_DAY, tooLong);
    }

    // ---------------------------------------------- one signature, many pulls

    function test_oneSignatureAuthorizesRepeatedPullsWithoutPermit2() public {
        _activate(20_000_000);

        assertEq(token.allowance(owner, address(spender)), 20_000_000);
        assertEq(uint8(spender.pullSource(owner, address(token))), uint8(BoundedSpender.PullSource.Erc20Allowance));
        assertEq(spender.erc2612AuthorizationExpiry(owner, address(token)), block.timestamp + TTL);
        assertEq(spender.lifetimeBudget(owner, address(token)), 20_000_000);

        _pull(1_000_000);
        _pull(1_000_000);
        _pull(2_000_000);
        _pull(500_000);

        assertEq(token.balanceOf(treasury), 4_500_000);
        assertEq(token.allowance(owner, address(spender)), 15_500_000);
        assertEq(spender.remainingLifetime(owner, address(token)), 15_500_000);
        assertEq(token.allowance(owner, address(permit2)), 0);
        (uint160 permit2Amount,,) = permit2.allowance(owner, address(token), address(spender));
        assertEq(permit2Amount, 0);
    }

    function test_onlyOperatorCanActivate() public {
        Sig memory sig = _sign(10_000_000);
        vm.expectRevert(BoundedSpender.Unauthorized.selector);
        spender.activateErc2612Permit(owner, address(token), 10_000_000, block.timestamp + 30 minutes, sig.v, sig.r, sig.s);
    }

    function test_rejectsZeroUnlimitedAndOversizedValues() public {
        _expectActivateRevert(0, _sign(0), abi.encodeWithSelector(Permit2Amount.Permit2ZeroAmount.selector));

        uint256 unlimited = type(uint160).max;
        _expectActivateRevert(
            unlimited, _sign(unlimited), abi.encodeWithSelector(BoundedSpender.UnlimitedPermitRejected.selector)
        );

        uint256 oversized = type(uint256).max;
        _expectActivateRevert(
            oversized,
            _sign(oversized),
            abi.encodeWithSelector(Permit2Amount.Permit2AmountOverflow.selector, oversized, uint256(type(uint160).max))
        );
        assertEq(token.allowance(owner, address(spender)), 0);
    }

    // --------------------------------------------- the permit must really run

    function test_rejectsSignatureFromAnotherKey() public {
        Sig memory forged = _sign(OTHER_KEY, 10_000_000, token.nonces(owner), block.timestamp + 30 minutes);
        _expectActivateRevert(10_000_000, forged, abi.encodeWithSelector(E2EPermitToken.InvalidSignature.selector));
        assertEq(uint8(spender.pullSource(owner, address(token))), uint8(BoundedSpender.PullSource.None));
    }

    function test_replayedSignatureCannotRefreshTheAuthorization() public {
        Sig memory sig = _sign(10_000_000);
        _activate(10_000_000, sig);
        uint48 firstExpiry = spender.erc2612AuthorizationExpiry(owner, address(token));

        vm.warp(block.timestamp + 1 days);
        _expectActivateRevert(10_000_000, sig, abi.encodeWithSelector(E2EPermitToken.InvalidSignature.selector));
        assertEq(spender.erc2612AuthorizationExpiry(owner, address(token)), firstExpiry);
    }

    function test_frontRunPermitLeavesNothingActivatedUntilTheOwnerSignsAgain() public {
        Sig memory sig = _sign(10_000_000);
        token.permit(owner, address(spender), 10_000_000, block.timestamp + 30 minutes, sig.v, sig.r, sig.s);
        assertEq(token.allowance(owner, address(spender)), 10_000_000);

        _expectActivateRevert(10_000_000, sig, abi.encodeWithSelector(E2EPermitToken.InvalidSignature.selector));
        _expectPullRevert(
            1_000_000,
            abi.encodeWithSelector(BoundedSpender.LifetimeLimitExceeded.selector, uint160(1_000_000), uint160(0))
        );

        _activate(10_000_000);
        _pull(1_000_000);
        assertEq(token.balanceOf(treasury), 1_000_000);
    }

    function test_fallbackTokenThatSwallowsPermitIsRejected() public {
        FallbackPermitToken weth = new FallbackPermitToken();
        weth.mint(owner, 1_000_000_000);
        // Even an allowance the owner granted by hand does not stand in for the permit.
        vm.prank(owner);
        weth.approve(address(spender), 10_000_000);

        vm.prank(operator);
        vm.expectRevert(abi.encodeWithSelector(BoundedSpender.Erc2612PermitNotApplied.selector, address(weth)));
        spender.activateErc2612Permit(owner, address(weth), 10_000_000, block.timestamp + 30 minutes, 27, bytes32(0), bytes32(0));
        assertEq(spender.lifetimeBudget(owner, address(weth)), 0);
    }

    // ----------------------------------------------------------------- expiry

    function test_directAuthorizationExpiresAfterTtlAndOnlyANewSignatureRenewsIt() public {
        _activate(20_000_000);
        uint48 expiry = spender.erc2612AuthorizationExpiry(owner, address(token));

        vm.warp(expiry);
        _pull(1_000_000);

        vm.warp(uint256(expiry) + 1);
        _expectPullRevert(
            1_000_000, abi.encodeWithSelector(BoundedSpender.AuthorizationExpired.selector, owner, address(token), expiry)
        );

        _activate(20_000_000);
        assertEq(spender.erc2612AuthorizationExpiry(owner, address(token)), block.timestamp + TTL);
        assertEq(spender.lifetimeBudget(owner, address(token)), 20_000_000);
        _pull(1_000_000);
        assertEq(spender.remainingLifetime(owner, address(token)), 18_000_000);
    }

    // ----------------------------------------------------------------- limits

    function test_directPullsObeyPerPullDailyAndLifetimeLimits() public {
        _activate(12_000_000);
        _expectPullRevert(
            MAX_PER_PULL + 1,
            abi.encodeWithSelector(BoundedSpender.PerPullLimitExceeded.selector, MAX_PER_PULL + 1, MAX_PER_PULL)
        );
        _pull(5_000_000);
        _pull(5_000_000);
        _expectPullRevert(1, abi.encodeWithSelector(BoundedSpender.DailyLimitExceeded.selector, uint160(1), uint160(0)));

        vm.warp(block.timestamp + 1 days);
        _expectPullRevert(
            3_000_000,
            abi.encodeWithSelector(BoundedSpender.LifetimeLimitExceeded.selector, uint160(3_000_000), uint160(2_000_000))
        );
        _pull(2_000_000);
        assertEq(token.balanceOf(treasury), 12_000_000);
    }

    function test_pullWithoutAnyActivationReverts() public {
        _expectPullRevert(
            1, abi.encodeWithSelector(BoundedSpender.LifetimeLimitExceeded.selector, uint160(1), uint160(0))
        );
    }

    // ------------------------------------------------- both sources, one budget

    function test_sourcesShareOneFrozenBudgetAndTheLatestActivationWins() public {
        _activate(10_000_000);
        _pull(4_000_000);

        vm.prank(owner);
        token.approve(address(permit2), type(uint256).max);
        _activatePermit2(50_000_000);
        assertEq(uint8(spender.pullSource(owner, address(token))), uint8(BoundedSpender.PullSource.Permit2));
        assertEq(spender.lifetimeBudget(owner, address(token)), 10_000_000);
        assertEq(spender.remainingLifetime(owner, address(token)), 6_000_000);

        _pull(5_000_000);
        (uint160 permit2Left,,) = permit2.allowance(owner, address(token), address(spender));
        assertEq(permit2Left, 45_000_000);
        assertEq(token.allowance(owner, address(spender)), 6_000_000);

        vm.warp(block.timestamp + 1 days);
        _activate(10_000_000);
        assertEq(uint8(spender.pullSource(owner, address(token))), uint8(BoundedSpender.PullSource.Erc20Allowance));
        _pull(1_000_000);
        assertEq(spender.remainingLifetime(owner, address(token)), 0);
        assertEq(token.balanceOf(treasury), 10_000_000);
    }

    function test_permit2ActivationReportsPermit2Source() public {
        vm.prank(owner);
        token.approve(address(permit2), type(uint256).max);
        _activatePermit2(5_000_000);
        assertEq(uint8(spender.pullSource(owner, address(token))), uint8(BoundedSpender.PullSource.Permit2));
        _pull(5_000_000);
        assertEq(token.balanceOf(treasury), 5_000_000);
    }

    // ------------------------------------------------------------- revocation

    function test_ownerRevokesDirectAuthorizationWithApproveZeroOrKillSwitch() public {
        _activate(10_000_000);

        vm.prank(owner);
        spender.setTokenDisabled(address(token), true);
        _expectPullRevert(1_000_000, abi.encodeWithSelector(BoundedSpender.TokenDisabled.selector, owner, address(token)));
        vm.prank(owner);
        spender.setTokenDisabled(address(token), false);

        vm.prank(owner);
        token.approve(address(spender), 0);
        assertEq(spender.remainingLifetime(owner, address(token)), 10_000_000);
        _expectPullRevert(1_000_000, abi.encodeWithSelector(E2EPermitToken.InsufficientAllowance.selector));
    }
}
