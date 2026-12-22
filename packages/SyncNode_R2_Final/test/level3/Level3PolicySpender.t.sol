// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Test} from "forge-std/Test.sol";
import {Level3PolicyFactory} from "../../contracts/level3/Level3PolicyFactory.sol";
import {Level3PolicySpender} from "../../contracts/level3/Level3PolicySpender.sol";
import {Level3PolicyTypes} from "../../contracts/level3/Level3PolicyTypes.sol";
import {Erc1271Wallet} from "../mocks/Erc1271Wallet.sol";
import {MockERC20} from "../mocks/MockERC20.sol";
import {MockPermit2} from "../mocks/MockPermit2.sol";

contract Level3PolicySpenderTest is Test {
    MockPermit2 permit2;
    MockERC20 token;
    Level3PolicyFactory factory;
    Level3PolicySpender standing;
    Level3PolicySpender perOp;

    uint256 ownerKey = 0xA11CE;
    address owner;
    address operator = address(0x0B07);
    address treasury = address(0x7ea5);
    address guardian = address(0x61A4);

    uint256 constant MAX_OP = 1_000_000;
    uint256 constant MAX_DAY = 2_000_000;
    uint256 constant LIFETIME = 5_000_000;

    function setUp() public {
        owner = vm.addr(ownerKey);
        permit2 = new MockPermit2();
        token = new MockERC20();
        factory = new Level3PolicyFactory();

        token.mint(owner, 10_000_000);
        vm.prank(owner);
        token.approve(address(permit2), type(uint256).max);

        standing = _deploy(Level3PolicyTypes.AuthorizationMode.STANDING, bytes32(0));
        perOp = _deploy(Level3PolicyTypes.AuthorizationMode.PER_OPERATION, keccak256("PULL"));
    }

    function _policy(Level3PolicyTypes.AuthorizationMode mode, bytes32 permitted)
        internal
        view
        returns (Level3PolicyTypes.Policy memory)
    {
        return Level3PolicyTypes.Policy({
            owner: owner,
            token: address(token),
            permit2: address(permit2),
            treasury: treasury,
            operator: operator,
            guardian: guardian,
            maxPerOperation: MAX_OP,
            maxPerDay: MAX_DAY,
            lifetimeBudget: LIFETIME,
            expiration: uint48(block.timestamp + 30 days),
            mode: mode,
            permittedOperations: permitted,
            version: 1
        });
    }

    function _deploy(Level3PolicyTypes.AuthorizationMode mode, bytes32 permitted)
        internal
        returns (Level3PolicySpender)
    {
        Level3PolicyTypes.Policy memory p = _policy(mode, permitted);
        address predicted = factory.predictAddress(p, bytes32(uint256(mode) + 1));
        address deployed = factory.deploy(p, bytes32(uint256(mode) + 1));
        assertEq(deployed, predicted);
        return Level3PolicySpender(deployed);
    }

    function _grantPermit2(address spenderAddr, uint160 amount, uint48 expiration) internal {
        vm.prank(owner);
        permit2.approve(address(token), spenderAddr, amount, expiration);
    }

    function _activateStanding() internal {
        _grantPermit2(address(standing), uint160(LIFETIME), uint48(block.timestamp + 30 days));
        bytes32 policyHash = standing.POLICY_HASH();
        vm.prank(owner);
        standing.activateByOwner(policyHash);
    }

    function _activatePerOp() internal {
        _grantPermit2(address(perOp), uint160(LIFETIME), uint48(block.timestamp + 30 days));
        bytes32 policyHash = perOp.POLICY_HASH();
        vm.prank(owner);
        perOp.activateByOwner(policyHash);
    }

    function _op(uint256 nonce) internal view returns (Level3PolicyTypes.Operation memory) {
        return Level3PolicyTypes.Operation({
            policyHash: perOp.POLICY_HASH(),
            owner: owner,
            token: address(token),
            recipient: treasury,
            amount: MAX_OP,
            operationType: keccak256("PULL"),
            nonce: nonce,
            deadline: uint48(block.timestamp + 1 hours)
        });
    }

    function _sign(uint256 key, bytes32 digest) internal pure returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, digest);
        return abi.encodePacked(r, s, v);
    }

    function test_activateByOwner_requiresOwner() public {
        _grantPermit2(address(standing), uint160(LIFETIME), uint48(block.timestamp + 30 days));
        bytes32 policyHash = standing.POLICY_HASH();
        vm.prank(operator);
        vm.expectRevert(Level3PolicySpender.Unauthorized.selector);
        standing.activateByOwner(policyHash);
    }

    function test_activateByOwner_requiresAllowances() public {
        bytes32 policyHash = standing.POLICY_HASH();
        vm.prank(owner);
        vm.expectRevert(Level3PolicySpender.AllowanceInsufficient.selector);
        standing.activateByOwner(policyHash);
    }

    function test_activateByOwner_rejectsWrongPolicyHash() public {
        _grantPermit2(address(standing), uint160(LIFETIME), uint48(block.timestamp + 30 days));
        bytes32 otherPolicyHash = perOp.POLICY_HASH();
        vm.prank(owner);
        vm.expectRevert(Level3PolicySpender.PolicyHashMismatch.selector);
        standing.activateByOwner(otherPolicyHash);
        assertFalse(standing.activated());
    }

    function test_activateByOwner_doesNotTransfer() public {
        uint256 beforeBal = token.balanceOf(owner);
        _activateStanding();
        assertTrue(standing.activated());
        assertEq(token.balanceOf(owner), beforeBal);
        assertEq(token.balanceOf(treasury), 0);
    }

    function test_activateTwice_reverts() public {
        _activateStanding();
        bytes32 policyHash = standing.POLICY_HASH();
        vm.prank(owner);
        vm.expectRevert(Level3PolicySpender.AlreadyActivated.selector);
        standing.activateByOwner(policyHash);
    }

    function test_standingPull_operatorOnly() public {
        _activateStanding();
        vm.prank(owner);
        vm.expectRevert(Level3PolicySpender.Unauthorized.selector);
        standing.pull(uint160(MAX_OP));

        vm.prank(operator);
        standing.pull(uint160(MAX_OP));
        assertEq(token.balanceOf(treasury), MAX_OP);
        assertEq(standing.spentLifetime(), MAX_OP);
    }

    function test_standingPull_rejectsPerOpMode() public {
        _activatePerOp();
        vm.prank(operator);
        vm.expectRevert(Level3PolicySpender.WrongMode.selector);
        perOp.pull(uint160(MAX_OP));
    }

    function test_exceedsMaxPerOperation() public {
        _activateStanding();
        vm.prank(operator);
        vm.expectRevert(Level3PolicySpender.ExceedsMaxPerOperation.selector);
        standing.pull(uint160(MAX_OP + 1));
    }

    function test_exceedsDailyBudget() public {
        _activateStanding();
        vm.prank(operator);
        standing.pull(uint160(MAX_OP));
        vm.prank(operator);
        standing.pull(uint160(MAX_OP));
        vm.prank(operator);
        vm.expectRevert(Level3PolicySpender.ExceedsDailyBudget.selector);
        standing.pull(uint160(1));
    }

    function test_revokeIsPermanent() public {
        _activateStanding();
        vm.prank(owner);
        standing.revoke();
        assertTrue(standing.revoked());
        vm.prank(operator);
        vm.expectRevert(Level3PolicySpender.PolicyRevoked.selector);
        standing.pull(uint160(1));
        // cannot un-revoke via activate
        bytes32 policyHash = standing.POLICY_HASH();
        vm.prank(owner);
        vm.expectRevert(Level3PolicySpender.PolicyRevoked.selector);
        standing.activateByOwner(policyHash);
    }

    function test_pauseBlocksPull_guardianCanPause() public {
        _activateStanding();
        vm.prank(guardian);
        standing.pause();
        vm.prank(operator);
        vm.expectRevert(Level3PolicySpender.PolicyPaused.selector);
        standing.pull(uint160(1));
        vm.prank(owner);
        standing.unpause();
        vm.prank(operator);
        standing.pull(uint160(1));
    }

    function test_expiredRejectsPull() public {
        _activateStanding();
        vm.warp(block.timestamp + 31 days);
        vm.prank(operator);
        vm.expectRevert(Level3PolicySpender.PolicyExpired.selector);
        standing.pull(uint160(1));
    }

    function test_perOperation_requiresSignature() public {
        _activatePerOp();

        Level3PolicyTypes.Operation memory op = _op(1);
        bytes memory sig = _sign(ownerKey, _opDigest(perOp, op));

        vm.prank(operator);
        perOp.executeAuthorized(op, sig);
        assertEq(token.balanceOf(treasury), MAX_OP);

        // replay
        vm.prank(operator);
        vm.expectRevert(Level3PolicySpender.OperationNonceUsed.selector);
        perOp.executeAuthorized(op, sig);
    }

    function test_perOperation_rejectsBadSignature() public {
        _activatePerOp();

        Level3PolicyTypes.Operation memory op = _op(2);
        bytes memory sig = _sign(0xB0B, _opDigest(perOp, op));
        vm.prank(operator);
        vm.expectRevert(Level3PolicySpender.InvalidSignature.selector);
        perOp.executeAuthorized(op, sig);
    }

    // ---------- M-2: owner can cancel a signed, unexecuted instruction ----------

    function test_invalidateNonce_blocksSignedOperation() public {
        _activatePerOp();
        Level3PolicyTypes.Operation memory op = _op(3);
        bytes memory sig = _sign(ownerKey, _opDigest(perOp, op));

        vm.expectEmit(true, true, false, false, address(perOp));
        emit Level3PolicySpender.OperationNonceInvalidated(owner, 3);
        vm.prank(owner);
        perOp.invalidateNonce(3);
        assertTrue(perOp.operationNonceUsed(3));

        // a third party already holding the signature can no longer execute it
        vm.prank(address(0xBEEF));
        vm.expectRevert(Level3PolicySpender.OperationNonceUsed.selector);
        perOp.executeAuthorized(op, sig);
        assertEq(token.balanceOf(treasury), 0);
    }

    function test_invalidateNonce_ownerOnly() public {
        vm.prank(operator);
        vm.expectRevert(Level3PolicySpender.Unauthorized.selector);
        perOp.invalidateNonce(4);

        vm.prank(guardian);
        vm.expectRevert(Level3PolicySpender.Unauthorized.selector);
        perOp.invalidateNonce(4);
        assertFalse(perOp.operationNonceUsed(4));
    }

    function test_invalidateNonce_rejectsAlreadyExecuted() public {
        _activatePerOp();
        Level3PolicyTypes.Operation memory op = _op(5);
        bytes memory sig = _sign(ownerKey, _opDigest(perOp, op));
        perOp.executeAuthorized(op, sig);

        vm.prank(owner);
        vm.expectRevert(Level3PolicySpender.OperationNonceUsed.selector);
        perOp.invalidateNonce(5);
    }

    // ---------- L-2: domain separator follows the chain id ----------

    function test_domainSeparator_recomputedOnChainIdChange() public {
        bytes32 original = perOp.DOMAIN_SEPARATOR();
        assertEq(original, _expectedDomainSeparator(address(perOp), block.chainid));

        vm.chainId(block.chainid + 1000);
        bytes32 forked = perOp.DOMAIN_SEPARATOR();
        assertTrue(forked != original);
        assertEq(forked, _expectedDomainSeparator(address(perOp), block.chainid));
    }

    function test_domainSeparator_forkReplayRejected() public {
        _activatePerOp();
        Level3PolicyTypes.Operation memory op = _op(6);
        bytes memory sigOriginalChain = _sign(ownerKey, _opDigest(perOp, op));

        vm.chainId(block.chainid + 1000);
        vm.expectRevert(Level3PolicySpender.InvalidSignature.selector);
        perOp.executeAuthorized(op, sigOriginalChain);

        bytes memory sigForkChain = _sign(ownerKey, _opDigest(perOp, op));
        perOp.executeAuthorized(op, sigForkChain);
        assertEq(token.balanceOf(treasury), MAX_OP);
    }

    // ---------- I-1: permissionless submission cannot change the outcome ----------

    function test_executeAuthorized_anySubmitterSameOutcome() public {
        _activatePerOp();
        Level3PolicyTypes.Operation memory op = _op(7);
        bytes memory sig = _sign(ownerKey, _opDigest(perOp, op));
        address stranger = address(0xBEEF);
        uint256 ownerBefore = token.balanceOf(owner);

        vm.prank(stranger);
        perOp.executeAuthorized(op, sig);

        assertEq(token.balanceOf(treasury), MAX_OP);
        assertEq(token.balanceOf(stranger), 0);
        assertEq(token.balanceOf(owner), ownerBefore - MAX_OP);
        assertEq(perOp.spentLifetime(), MAX_OP);
    }

    // ---------- I-2: daily budget resets on UTC day boundaries ----------

    function test_dailyBudget_resetsAtUtcMidnight_lifetimeStillCaps() public {
        _activateStanding();
        uint256 nextMidnight = (block.timestamp / 1 days + 1) * 1 days;
        vm.warp(nextMidnight - 1);

        vm.startPrank(operator);
        standing.pull(uint160(MAX_OP));
        standing.pull(uint160(MAX_OP));
        vm.expectRevert(Level3PolicySpender.ExceedsDailyBudget.selector);
        standing.pull(uint160(1));

        vm.warp(nextMidnight);
        assertEq(standing.remainingDailyBudget(), MAX_DAY);
        standing.pull(uint160(MAX_OP));
        standing.pull(uint160(MAX_OP));
        assertEq(token.balanceOf(treasury), 2 * MAX_DAY);

        vm.warp(nextMidnight + 1 days);
        standing.pull(uint160(MAX_OP));
        vm.expectRevert(Level3PolicySpender.ExceedsLifetimeBudget.selector);
        standing.pull(uint160(1));
        vm.stopPrank();
        assertEq(standing.spentLifetime(), LIFETIME);
    }

    // ---------- I-3: contract / 7702-delegated owner goes through ERC-1271 ----------

    function test_erc1271Owner_acceptsDelegatedSignerAndRejectsOthers() public {
        uint256 signerKey = 0x5161;
        Erc1271Wallet wallet = new Erc1271Wallet(vm.addr(signerKey));
        token.mint(address(wallet), LIFETIME);

        Level3PolicyTypes.Policy memory p =
            _policy(Level3PolicyTypes.AuthorizationMode.PER_OPERATION, keccak256("PULL"));
        p.owner = address(wallet);
        Level3PolicySpender walletSpender = Level3PolicySpender(factory.deploy(p, bytes32(uint256(99))));

        vm.startPrank(wallet.SIGNER());
        wallet.execute(address(token), abi.encodeCall(MockERC20.approve, (address(permit2), type(uint256).max)));
        wallet.execute(
            address(permit2),
            abi.encodeCall(
                MockPermit2.approve,
                (address(token), address(walletSpender), uint160(LIFETIME), uint48(block.timestamp + 30 days))
            )
        );
        wallet.execute(
            address(walletSpender), abi.encodeCall(Level3PolicySpender.activateByOwner, (walletSpender.POLICY_HASH()))
        );
        vm.stopPrank();
        assertTrue(walletSpender.activated());

        Level3PolicyTypes.Operation memory op = Level3PolicyTypes.Operation({
            policyHash: walletSpender.POLICY_HASH(),
            owner: address(wallet),
            token: address(token),
            recipient: treasury,
            amount: MAX_OP,
            operationType: keccak256("PULL"),
            nonce: 1,
            deadline: uint48(block.timestamp + 1 hours)
        });
        bytes32 digest = _opDigest(walletSpender, op);

        vm.expectRevert(Level3PolicySpender.InvalidSignature.selector);
        walletSpender.executeAuthorized(op, _sign(0xB0B, digest));

        walletSpender.executeAuthorized(op, _sign(signerKey, digest));
        assertEq(token.balanceOf(treasury), MAX_OP);
    }

    function _expectedDomainSeparator(address verifyingContract, uint256 chainId) internal pure returns (bytes32) {
        return keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256("Level3PolicySpender"),
                keccak256("1"),
                chainId,
                verifyingContract
            )
        );
    }

    function _opDigest(Level3PolicySpender spender, Level3PolicyTypes.Operation memory op)
        internal
        view
        returns (bytes32)
    {
        bytes32 structHash = keccak256(
            abi.encode(
                Level3PolicyTypes.OPERATION_TYPEHASH,
                op.policyHash,
                op.owner,
                op.token,
                op.recipient,
                op.amount,
                op.operationType,
                op.nonce,
                op.deadline
            )
        );
        return keccak256(abi.encodePacked("\x19\x01", spender.DOMAIN_SEPARATOR(), structHash));
    }

    function test_activationRejectsPermit2AmountAboveLifetimeBudget() public {
        _grantPermit2(address(standing), uint160(LIFETIME + 1), uint48(block.timestamp + 30 days));
        bytes32 hash = standing.POLICY_HASH();
        vm.expectRevert(Level3PolicySpender.AllowanceInsufficient.selector);
        vm.prank(owner);
        standing.activateByOwner(hash);
        assertFalse(standing.activated());
    }
}
