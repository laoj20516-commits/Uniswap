// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Test} from "forge-std/Test.sol";
import {BoundedPermit2Spender} from "../contracts/BoundedPermit2Spender.sol";
import {IAllowanceTransfer} from "../contracts/interfaces/IAllowanceTransfer.sol";
import {MockERC20} from "./mocks/MockERC20.sol";

/// @dev Permit2 surface not exposed by the spender's minimal IAllowanceTransfer.
interface IPermit2Surface {
    error SignatureExpired(uint256 signatureDeadline);
    error InvalidNonce();
    error InvalidSigner();
    error AllowanceExpired(uint256 deadline);
    error InsufficientAllowance(uint256 amount);

    // forge-lint: disable-next-line(mixed-case-function)
    function DOMAIN_SEPARATOR() external view returns (bytes32);
    function approve(address token, address spender, uint160 amount, uint48 expiration) external;
}

/**
 * @notice Runs BoundedPermit2Spender against the Permit2 runtime bytecode deployed on Sepolia
 *         (test/fixtures/permit2.sepolia.runtime.hex, pulled at block 11885229), so EIP-712
 *         verification, nonces, expirations and allowance bookkeeping are the real ones.
 *
 *         The vector signature is produced by viem in tests/permit2Vector.test.ts; both
 *         suites must change together.
 */
contract BoundedPermit2SpenderRealPermit2Test is Test {
    address constant PERMIT2 = 0x000000000022D473030F116dDEE9F6B43aC78BA3;
    address constant SEPOLIA_USDC = 0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238;
    address constant VECTOR_SPENDER = address(uint160(0xB0DED5));
    address constant SECOND_TOKEN = address(uint160(0x70CE2));
    uint256 constant SEPOLIA_CHAIN_ID = 11155111;

    bytes32 constant SEPOLIA_PERMIT2_CODEHASH = 0x96d9f5c3f0fb0423426b7f970186235b7347027f4e5c19c40c412b7d97fc3751;
    bytes32 constant SEPOLIA_PERMIT2_DOMAIN_SEPARATOR =
        0x94c1dec87927751697bfc9ebf6fc4ca506bed30308b518f0e9d6c5f74bbafdb8;

    bytes32 constant PERMIT_DETAILS_TYPEHASH =
        keccak256("PermitDetails(address token,uint160 amount,uint48 expiration,uint48 nonce)");
    bytes32 constant PERMIT_SINGLE_TYPEHASH = keccak256(
        "PermitSingle(PermitDetails details,address spender,uint256 sigDeadline)PermitDetails(address token,uint160 amount,uint48 expiration,uint48 nonce)"
    );
    bytes32 constant PERMIT_BATCH_TYPEHASH = keccak256(
        "PermitBatch(PermitDetails[] details,address spender,uint256 sigDeadline)PermitDetails(address token,uint160 amount,uint48 expiration,uint48 nonce)"
    );

    // Anvil account #0 — public test key, never funded on a real network.
    uint256 constant OWNER_KEY = 0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80;
    uint256 constant OTHER_KEY = 0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d;

    uint160 constant VECTOR_AMOUNT = 20_000_000;
    uint48 constant VECTOR_EXPIRATION = 1794155761;
    uint256 constant VECTOR_SIG_DEADLINE = 1791565561;
    bytes32 constant VECTOR_DIGEST = 0x050a693bf0955e9a84b3eae1af0c54f2934c0e947aa7ac274f000db15281b949;
    bytes constant VECTOR_SIGNATURE =
        hex"b09b505661c436b2f768e1346e814b7f989a1c28b3f3e9d5ef1d21514cf7257475d5429ee852a4c58ffa68c78561c61372dfe1a33cce58056cb73350bae13dd31c";

    uint160 constant MAX_PER_PULL = 5_000_000;
    uint160 constant MAX_PER_DAY = 10_000_000;

    address admin = address(0xA11CE);
    address operator = address(0x0B07);
    address treasury = address(0x7ea5);
    address owner;

    MockERC20 token;
    MockERC20 token2;
    BoundedPermit2Spender spender;
    IAllowanceTransfer permit2 = IAllowanceTransfer(PERMIT2);

    function setUp() public {
        vm.chainId(SEPOLIA_CHAIN_ID);
        vm.warp(VECTOR_SIG_DEADLINE - 1 hours);

        vm.etch(PERMIT2, vm.parseBytes(vm.readFile("test/fixtures/permit2.sepolia.runtime.hex")));

        deployCodeTo("test/mocks/MockERC20.sol:MockERC20", SEPOLIA_USDC);
        token = MockERC20(SEPOLIA_USDC);
        deployCodeTo("test/mocks/MockERC20.sol:MockERC20", SECOND_TOKEN);
        token2 = MockERC20(SECOND_TOKEN);

        deployCodeTo(
            "contracts/BoundedPermit2Spender.sol:BoundedPermit2Spender",
            abi.encode(PERMIT2, treasury, admin, operator, MAX_PER_PULL, MAX_PER_DAY),
            VECTOR_SPENDER
        );
        spender = BoundedPermit2Spender(VECTOR_SPENDER);

        owner = vm.addr(OWNER_KEY);
        token.mint(owner, 1_000_000_000);
        vm.prank(owner);
        token.approve(PERMIT2, type(uint256).max);
    }

    // ---------------------------------------------------------------- helpers

    function _permit(address tokenAddr, uint160 amount, uint48 expiration, uint48 nonce)
        internal
        view
        returns (IAllowanceTransfer.PermitSingle memory)
    {
        return IAllowanceTransfer.PermitSingle({
            details: IAllowanceTransfer.PermitDetails({
                token: tokenAddr, amount: amount, expiration: expiration, nonce: nonce
            }),
            spender: address(spender),
            sigDeadline: block.timestamp + 30 minutes
        });
    }

    function _permit(uint160 amount, uint48 nonce) internal view returns (IAllowanceTransfer.PermitSingle memory) {
        return _permit(address(token), amount, uint48(block.timestamp + 30 days), nonce);
    }

    function _vectorPermit() internal view returns (IAllowanceTransfer.PermitSingle memory p) {
        p = _permit(address(token), VECTOR_AMOUNT, VECTOR_EXPIRATION, 0);
        p.sigDeadline = VECTOR_SIG_DEADLINE;
    }

    function _digest(bytes32 structHash) internal view returns (bytes32) {
        return keccak256(abi.encodePacked("\x19\x01", IPermit2Surface(PERMIT2).DOMAIN_SEPARATOR(), structHash));
    }

    function _hashSingle(IAllowanceTransfer.PermitSingle memory p) internal pure returns (bytes32) {
        return keccak256(
            abi.encode(PERMIT_SINGLE_TYPEHASH, keccak256(abi.encode(PERMIT_DETAILS_TYPEHASH, p.details)), p.spender, p.sigDeadline)
        );
    }

    function _hashBatch(IAllowanceTransfer.PermitBatch memory p) internal pure returns (bytes32) {
        bytes32[] memory detailHashes = new bytes32[](p.details.length);
        for (uint256 i; i < p.details.length; ++i) {
            detailHashes[i] = keccak256(abi.encode(PERMIT_DETAILS_TYPEHASH, p.details[i]));
        }
        return keccak256(
            abi.encode(PERMIT_BATCH_TYPEHASH, keccak256(abi.encodePacked(detailHashes)), p.spender, p.sigDeadline)
        );
    }

    function _signDigest(uint256 key, bytes32 digest) internal pure returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, digest);
        return abi.encodePacked(r, s, v);
    }

    function _sign(uint256 key, IAllowanceTransfer.PermitSingle memory p) internal view returns (bytes memory) {
        return _signDigest(key, _digest(_hashSingle(p)));
    }

    function _activate(IAllowanceTransfer.PermitSingle memory p, bytes memory sig) internal {
        vm.prank(operator);
        spender.activatePermitSingle(owner, p, sig);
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

    function _permit2Allowance() internal view returns (uint160 amount, uint48 expiration, uint48 nonce) {
        return permit2.allowance(owner, address(token), address(spender));
    }

    function _lockdown() internal {
        IAllowanceTransfer.TokenSpenderPair[] memory pairs = new IAllowanceTransfer.TokenSpenderPair[](1);
        pairs[0] = IAllowanceTransfer.TokenSpenderPair({token: address(token), spender: address(spender)});
        vm.prank(owner);
        permit2.lockdown(pairs);
    }

    // ------------------------------------------------------- fixture integrity

    function test_fixtureIsTheLiveSepoliaPermit2() public view {
        assertEq(PERMIT2.codehash, SEPOLIA_PERMIT2_CODEHASH);
        assertEq(IPermit2Surface(PERMIT2).DOMAIN_SEPARATOR(), SEPOLIA_PERMIT2_DOMAIN_SEPARATOR);
    }

    // ----------------------------------------------- signing + activation path

    function test_viemSignatureActivatesThroughRealPermit2() public {
        IAllowanceTransfer.PermitSingle memory p = _vectorPermit();
        assertEq(_digest(_hashSingle(p)), VECTOR_DIGEST);

        _activate(p, VECTOR_SIGNATURE);

        (uint160 amount, uint48 expiration, uint48 nonce) = _permit2Allowance();
        assertEq(amount, VECTOR_AMOUNT);
        assertEq(expiration, VECTOR_EXPIRATION);
        assertEq(nonce, 1);
        assertEq(spender.lifetimeBudget(owner, address(token)), VECTOR_AMOUNT);
        assertEq(spender.approvedCap(owner, address(token)), VECTOR_AMOUNT);

        _pull(MAX_PER_PULL);
        assertEq(token.balanceOf(treasury), MAX_PER_PULL);
        (amount,,) = _permit2Allowance();
        assertEq(amount, VECTOR_AMOUNT - MAX_PER_PULL);
        assertEq(spender.spentLifetime(owner, address(token)), MAX_PER_PULL);

        vm.prank(operator);
        spender.pullUint256(owner, address(token), MAX_PER_PULL);
        assertEq(token.balanceOf(treasury), 2 * MAX_PER_PULL);
    }

    function test_replayOfConsumedSignatureRevertsInvalidNonce() public {
        IAllowanceTransfer.PermitSingle memory p = _vectorPermit();
        _activate(p, VECTOR_SIGNATURE);

        vm.prank(operator);
        vm.expectRevert(IPermit2Surface.InvalidNonce.selector);
        spender.activatePermitSingle(owner, p, VECTOR_SIGNATURE);
    }

    function test_expiredSigDeadlineReverts() public {
        vm.warp(VECTOR_SIG_DEADLINE + 1);
        vm.prank(operator);
        vm.expectRevert(abi.encodeWithSelector(IPermit2Surface.SignatureExpired.selector, VECTOR_SIG_DEADLINE));
        spender.activatePermitSingle(owner, _vectorPermit(), VECTOR_SIGNATURE);
    }

    function test_signatureFromAnotherKeyReverts() public {
        IAllowanceTransfer.PermitSingle memory p = _permit(10_000_000, 0);
        bytes memory sig = _sign(OTHER_KEY, p);
        vm.prank(operator);
        vm.expectRevert(IPermit2Surface.InvalidSigner.selector);
        spender.activatePermitSingle(owner, p, sig);
    }

    function test_operatorCannotRaiseTheSignedAmount() public {
        IAllowanceTransfer.PermitSingle memory p = _vectorPermit();
        p.details.amount = VECTOR_AMOUNT + 1;
        vm.prank(operator);
        vm.expectRevert(IPermit2Surface.InvalidSigner.selector);
        spender.activatePermitSingle(owner, p, VECTOR_SIGNATURE);
    }

    function test_validUnlimitedSignatureRejectedBeforePermit2() public {
        IAllowanceTransfer.PermitSingle memory p = _permit(type(uint160).max, 0);
        bytes memory sig = _sign(OWNER_KEY, p);
        vm.prank(operator);
        vm.expectRevert(BoundedPermit2Spender.UnlimitedPermitRejected.selector);
        spender.activatePermitSingle(owner, p, sig);

        (uint160 amount,, uint48 nonce) = _permit2Allowance();
        assertEq(amount, 0);
        assertEq(nonce, 0);
    }

    function test_batchActivationThroughRealPermit2() public {
        token2.mint(owner, 1_000_000_000);
        vm.prank(owner);
        token2.approve(PERMIT2, type(uint256).max);

        IAllowanceTransfer.PermitDetails[] memory details = new IAllowanceTransfer.PermitDetails[](2);
        details[0] = IAllowanceTransfer.PermitDetails({
            token: address(token), amount: 6_000_000, expiration: uint48(block.timestamp + 30 days), nonce: 0
        });
        details[1] = IAllowanceTransfer.PermitDetails({
            token: address(token2), amount: 9_000_000, expiration: uint48(block.timestamp + 30 days), nonce: 0
        });
        IAllowanceTransfer.PermitBatch memory batch = IAllowanceTransfer.PermitBatch({
            details: details, spender: address(spender), sigDeadline: block.timestamp + 30 minutes
        });

        bytes memory sig = _signDigest(OWNER_KEY, _digest(_hashBatch(batch)));
        vm.prank(operator);
        spender.activatePermitBatch(owner, batch, sig);

        assertEq(spender.lifetimeBudget(owner, address(token)), 6_000_000);
        assertEq(spender.lifetimeBudget(owner, address(token2)), 9_000_000);
        (uint160 amount2,, uint48 nonce2) = permit2.allowance(owner, address(token2), address(spender));
        assertEq(amount2, 9_000_000);
        assertEq(nonce2, 1);
    }

    // ---------------------------------------------- owner-side on-chain controls

    function test_pullAfterPermit2ExpirationRevertsAndKeepsSpentUnchanged() public {
        uint48 shortExpiry = uint48(block.timestamp + 1 hours);
        IAllowanceTransfer.PermitSingle memory p = _permit(address(token), 10_000_000, shortExpiry, 0);
        _activate(p, _sign(OWNER_KEY, p));

        vm.warp(shortExpiry + 1);
        _expectPullRevert(1_000_000, abi.encodeWithSelector(IPermit2Surface.AllowanceExpired.selector, uint256(shortExpiry)));
        assertEq(spender.spentLifetime(owner, address(token)), 0);
    }

    function test_ownerLockdownBlocksPullWhileSpenderCapRemains() public {
        IAllowanceTransfer.PermitSingle memory p = _permit(10_000_000, 0);
        _activate(p, _sign(OWNER_KEY, p));
        _lockdown();

        assertEq(spender.remainingLifetime(owner, address(token)), 10_000_000);
        _expectPullRevert(1, abi.encodeWithSelector(IPermit2Surface.InsufficientAllowance.selector, uint256(0)));
    }

    function test_ownerDirectPermit2ApproveShrinksBelowSpenderCap() public {
        IAllowanceTransfer.PermitSingle memory p = _permit(10_000_000, 0);
        _activate(p, _sign(OWNER_KEY, p));

        vm.prank(owner);
        IPermit2Surface(PERMIT2).approve(address(token), address(spender), 1_000_000, uint48(block.timestamp + 1 days));

        _expectPullRevert(
            2_000_000, abi.encodeWithSelector(IPermit2Surface.InsufficientAllowance.selector, uint256(1_000_000))
        );

        _pull(1_000_000);
        assertEq(token.balanceOf(treasury), 1_000_000);
    }

    function test_ownerDisableStopsPullsWhilePermit2AllowanceStays() public {
        IAllowanceTransfer.PermitSingle memory p = _permit(10_000_000, 0);
        _activate(p, _sign(OWNER_KEY, p));

        vm.prank(owner);
        spender.setTokenDisabled(address(token), true);
        _expectPullRevert(
            1_000_000, abi.encodeWithSelector(BoundedPermit2Spender.TokenDisabled.selector, owner, address(token))
        );
        (uint160 amount,,) = _permit2Allowance();
        assertEq(amount, 10_000_000);
    }

    // --------------------------------------------------- re-activation semantics

    /// @dev Locks current behaviour: `lifetimeBudget` never grows and spent quota is never
    ///      restored, but `approvedCap` is not monotonic — a later owner signature (next
    ///      Permit2 nonce) may raise it again up to the frozen budget.
    function test_reactivationOverwritesPermit2AllowanceAndCapStaysWithinBudget() public {
        IAllowanceTransfer.PermitSingle memory p0 = _permit(10_000_000, 0);
        _activate(p0, _sign(OWNER_KEY, p0));
        _pull(3_000_000);

        IAllowanceTransfer.PermitSingle memory p1 = _permit(2_000_000, 1);
        _activate(p1, _sign(OWNER_KEY, p1));
        (uint160 amount,, uint48 nonce) = _permit2Allowance();
        assertEq(amount, 2_000_000);
        assertEq(nonce, 2);
        assertEq(spender.approvedCap(owner, address(token)), 5_000_000);

        IAllowanceTransfer.PermitSingle memory p2 = _permit(9_000_000, 2);
        _activate(p2, _sign(OWNER_KEY, p2));
        assertEq(spender.lifetimeBudget(owner, address(token)), 10_000_000);
        assertEq(spender.approvedCap(owner, address(token)), 10_000_000);
        assertEq(spender.remainingLifetime(owner, address(token)), 7_000_000);
        (amount,,) = _permit2Allowance();
        assertEq(amount, 9_000_000);
    }
}
