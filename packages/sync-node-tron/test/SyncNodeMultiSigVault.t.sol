// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

import {TestBase, MockTRC20, TronUsdtLike, FalseToken} from "./utils/TestBase.sol";
import {SyncNodeMultiSigVault} from "../contracts/vault/SyncNodeMultiSigVault.sol";

/// @dev Burns 1 unit on every transferFrom (fee-on-transfer); the vault must refuse it.
contract FeeOnTransferToken is MockTRC20 {
    function transferFrom(address from, address to, uint256 amount) external override returns (bool) {
        require(allowance[from][msg.sender] >= amount, "allowance");
        allowance[from][msg.sender] -= amount;
        _move(from, to, amount);
        balanceOf[to] -= 1;
        return true;
    }
}

/// @dev Reverts transfers to blocked recipients (blacklist stand-in).
contract BlockingToken is MockTRC20 {
    mapping(address => bool) public blocked;

    function setBlocked(address account, bool value) external {
        blocked[account] = value;
    }

    function transfer(address to, uint256 amount) external override returns (bool) {
        require(!blocked[to], "blocked");
        _move(msg.sender, to, amount);
        return true;
    }
}

/// @dev Token whose transfer / transferFrom return nothing.
contract NoReturnToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function approve(address spender, uint256 amount) external {
        allowance[msg.sender][spender] = amount;
    }

    function transfer(address to, uint256 amount) external {
        require(balanceOf[msg.sender] >= amount, "balance");
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
    }

    function transferFrom(address from, address to, uint256 amount) external {
        require(allowance[from][msg.sender] >= amount && balanceOf[from] >= amount, "allowance");
        allowance[from][msg.sender] -= amount;
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
    }
}

/// @dev Re-enters executeBatch from inside transfer.
contract ReentrantToken is MockTRC20 {
    SyncNodeMultiSigVault public vault;
    bytes32 public batchId;

    function arm(SyncNodeMultiSigVault vault_, bytes32 batchId_) external {
        (vault, batchId) = (vault_, batchId_);
    }

    function transfer(address to, uint256 amount) external override returns (bool) {
        if (address(vault) != address(0)) vault.executeBatch(batchId);
        _move(msg.sender, to, amount);
        return true;
    }
}

contract SyncNodeMultiSigVaultTest is TestBase {
    address constant A = address(0xA001);
    address constant B = address(0xB002);
    address constant C = address(0xC003);
    address constant D = address(0xD004);
    address constant OP = address(0x0BE7);
    address constant V = address(0x7777);
    address constant R1 = address(0x1001);
    address constant R2 = address(0x1002);
    address constant R3 = address(0x1003);
    address constant stranger = address(0x5157);
    bytes32 constant DOMAIN = keccak256("nile:test-fingerprint");
    uint256 constant MAX_ITEMS = 5;
    uint256 constant MAX_TOTAL = 1_000_000;
    uint256 constant T0 = 10 days;

    MockTRC20 token;
    SyncNodeMultiSigVault vault;
    uint256 nonce;

    function setUp() public {
        vm.warp(T0);
        token = new MockTRC20();
        vault = newVault(address(token));
    }

    // ------------------------------------------------------------------ helpers

    function owners3() internal pure returns (address[3] memory o) {
        o = [A, B, C];
    }

    function newVault(address tok) internal returns (SyncNodeMultiSigVault) {
        return new SyncNodeMultiSigVault(tok, owners3(), V, DOMAIN, MAX_ITEMS, MAX_TOTAL);
    }

    function approveGov(SyncNodeMultiSigVault v, bytes32 h, address first, address second) internal {
        vm.prank(first);
        v.approveGovernance(h);
        vm.prank(second);
        v.approveGovernance(h);
    }

    function policyArgs(address source, uint256 maxPer, uint256 cap, uint256 validUntil) internal pure returns (bytes memory) {
        return abi.encode(source, OP, maxPer, cap, validUntil, true);
    }

    function setPolicy(SyncNodeMultiSigVault v, address source, uint256 maxPer, uint256 cap, uint256 validUntil) internal {
        uint256 n = ++nonce;
        uint256 deadline = block.timestamp + 1 days;
        bytes32 h = v.governanceActionHash(v.ACTION_SET_COLLECTION_POLICY(), policyArgs(source, maxPer, cap, validUntil), n, deadline);
        approveGov(v, h, A, B);
        vm.prank(A);
        v.setCollectionPolicy(source, OP, maxPer, cap, validUntil, true, n, deadline);
    }

    function fundSource(MockTRC20 tok, SyncNodeMultiSigVault v, uint256 amount) internal {
        tok.mint(V, amount);
        vm.prank(V);
        tok.approve(address(v), amount);
    }

    function collectAs(SyncNodeMultiSigVault v, bytes32 id, uint256 amount) internal {
        vm.prank(OP);
        v.collect(id, V, amount);
    }

    function three(address x, address y, address z) internal pure returns (address[] memory r) {
        r = new address[](3);
        (r[0], r[1], r[2]) = (x, y, z);
    }

    function amounts3(uint256 x, uint256 y, uint256 z) internal pure returns (uint256[] memory a) {
        a = new uint256[](3);
        (a[0], a[1], a[2]) = (x, y, z);
    }

    function propose(SyncNodeMultiSigVault v, bytes32 id, address[] memory r, uint256[] memory a) internal returns (bytes32 h) {
        uint256 validUntil = block.timestamp + 1 days;
        vm.prank(A);
        h = v.proposeBatch(id, r, a, validUntil);
    }

    function approveBatchBy(SyncNodeMultiSigVault v, bytes32 id, address who) internal {
        vm.prank(who);
        v.approveBatch(id);
    }

    function standardBatch(SyncNodeMultiSigVault v, bytes32 id) internal {
        propose(v, id, three(R1, R2, R3), amounts3(100, 200, 300));
        approveBatchBy(v, id, B);
        approveBatchBy(v, id, C);
    }

    function approvalsOf(bytes32 id) internal view returns (uint256 approvals) {
        (,,,, approvals,,,,) = vault.getBatch(id);
    }

    function executedOf(SyncNodeMultiSigVault v, bytes32 id) internal view returns (bool executed, bool cancelled) {
        (,,,,, executed, cancelled,,) = v.getBatch(id);
    }

    // ------------------------------------------------------------------ construction

    function test_constructorRejectsBadConfigs() public {
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.InvalidToken.selector, stranger));
        new SyncNodeMultiSigVault(stranger, owners3(), V, DOMAIN, MAX_ITEMS, MAX_TOTAL);

        vm.expectRevert(SyncNodeMultiSigVault.InvalidDomain.selector);
        new SyncNodeMultiSigVault(address(token), owners3(), V, bytes32(0), MAX_ITEMS, MAX_TOTAL);

        vm.expectRevert(SyncNodeMultiSigVault.InvalidLimits.selector);
        new SyncNodeMultiSigVault(address(token), owners3(), V, DOMAIN, 0, MAX_TOTAL);

        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.InvalidVirtualAddress.selector, address(0)));
        new SyncNodeMultiSigVault(address(token), owners3(), address(0), DOMAIN, MAX_ITEMS, MAX_TOTAL);

        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.InvalidVirtualAddress.selector, address(token)));
        new SyncNodeMultiSigVault(address(token), owners3(), address(token), DOMAIN, MAX_ITEMS, MAX_TOTAL);

        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.InvalidOwner.selector, A));
        new SyncNodeMultiSigVault(address(token), [A, B, A], V, DOMAIN, MAX_ITEMS, MAX_TOTAL);

        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.InvalidOwner.selector, address(0)));
        new SyncNodeMultiSigVault(address(token), [A, address(0), C], V, DOMAIN, MAX_ITEMS, MAX_TOTAL);

        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.InvalidOwner.selector, address(token)));
        new SyncNodeMultiSigVault(address(token), [A, B, address(token)], V, DOMAIN, MAX_ITEMS, MAX_TOTAL);
    }

    function test_virtualAddressPinnedAndEventEmitted() public {
        // Topic1 (virtualAddress) must match; topic2 (vault) is the CREATE address — checked via view after deploy.
        vm.expectEmit(true, false, false, false);
        emit SyncNodeMultiSigVault.VirtualAddressRegistered(V, address(0));
        SyncNodeMultiSigVault v = newVault(address(token));
        assertEq(v.virtualAddress(), V, "pinned virtual address");
        assertTrue(!v.isVirtualMultisigMember(), "V is reference only unless also an owner");
    }

    function test_virtualAddressMayAlsoBeAnOwnerSeat() public {
        SyncNodeMultiSigVault v = new SyncNodeMultiSigVault(address(token), [V, A, B], V, DOMAIN, MAX_ITEMS, MAX_TOTAL);
        assertEq(v.virtualAddress(), V, "same pin");
        assertTrue(v.isVirtualMultisigMember(), "optional owner seat");
        assertTrue(v.isOwner(V), "V is owner[0]");
        // Without V's key, A+B still reach threshold 2.
        token.mint(address(v), 600);
        vm.prank(A);
        v.proposeBatch("b1", three(R1, R2, R3), amounts3(100, 200, 300), block.timestamp + 1 days);
        approveBatchBy(v, "b1", A);
        approveBatchBy(v, "b1", B);
        v.executeBatch("b1");
        assertEq(token.balanceOf(R1), 100, "A+B settle without V signature");
    }

    // ------------------------------------------------------------------ route A collection

    function test_collectPullsWithinPolicyAndRecordsUsage() public {
        setPolicy(vault, V, 100, 250, T0 + 30 days);
        fundSource(token, vault, 1_000);

        collectAs(vault, "c1", 100);

        assertEq(token.balanceOf(address(vault)), 100, "vault");
        assertEq(token.balanceOf(V), 900, "source");
        (,,, uint256 used,,) = vault.collectionPolicy(V);
        assertEq(used, 100, "used");
        assertTrue(vault.usedCollectionIds("c1"), "id consumed");
    }

    function test_collectRejectsDuplicateCollectionId() public {
        setPolicy(vault, V, 100, 250, T0 + 30 days);
        fundSource(token, vault, 1_000);
        collectAs(vault, "c1", 10);

        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.CollectionIdUsed.selector, bytes32("c1")));
        collectAs(vault, "c1", 10);

        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.CollectionIdUsed.selector, bytes32(0)));
        collectAs(vault, bytes32(0), 10);
    }

    function test_collectStopsExactlyAtCumulativeCap() public {
        setPolicy(vault, V, 100, 250, T0 + 30 days);
        fundSource(token, vault, 1_000);
        collectAs(vault, "c1", 100);
        collectAs(vault, "c2", 100);
        collectAs(vault, "c3", 50);

        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.CumulativeCapExceeded.selector, 250, 1, 250));
        collectAs(vault, "c4", 1);
    }

    function test_collectRejectsCallsOutsidePolicy() public {
        setPolicy(vault, V, 100, 250, T0 + 30 days);
        fundSource(token, vault, 1_000);

        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.NotCollectionOperator.selector, V, stranger));
        vault.collect("c1", V, 10);

        vm.prank(OP);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.NotCollectionOperator.selector, R1, OP));
        vault.collect("c1", R1, 10);

        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.AmountOutOfPolicy.selector, 0, 100));
        collectAs(vault, "c1", 0);

        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.AmountOutOfPolicy.selector, 101, 100));
        collectAs(vault, "c1", 101);

        vm.warp(T0 + 30 days + 1);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.PolicyExpired.selector, V, T0 + 30 days));
        collectAs(vault, "c1", 10);
    }

    function test_collectFailsWithoutOrAfterRevokedAllowance() public {
        setPolicy(vault, V, 100, 250, T0 + 30 days);
        token.mint(V, 1_000);

        vm.expectRevert(SyncNodeMultiSigVault.TokenCallFailed.selector);
        collectAs(vault, "c1", 10);

        vm.prank(V);
        token.approve(address(vault), 1_000);
        collectAs(vault, "c1", 10);
        vm.prank(V);
        token.approve(address(vault), 0);

        vm.expectRevert(SyncNodeMultiSigVault.TokenCallFailed.selector);
        collectAs(vault, "c2", 10);
        assertTrue(!vault.usedCollectionIds("c2"), "failed collect leaves id unused");
    }

    function test_singleOwnerDisableStopsCollectionImmediately() public {
        setPolicy(vault, V, 100, 250, T0 + 30 days);
        fundSource(token, vault, 1_000);

        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.NotOwner.selector, stranger));
        vault.disableCollectionPolicy(V);

        vm.prank(C);
        vault.disableCollectionPolicy(V);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.NotCollectionOperator.selector, V, OP));
        collectAs(vault, "c1", 10);
    }

    function test_policyChangeKeepsCumulativeUsage() public {
        setPolicy(vault, V, 200, 250, T0 + 30 days);
        fundSource(token, vault, 1_000);
        collectAs(vault, "c1", 200);

        setPolicy(vault, V, 200, 300, T0 + 30 days);
        (,,, uint256 used,,) = vault.collectionPolicy(V);
        assertEq(used, 200, "usage survives the policy change");
        collectAs(vault, "c2", 100);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.CumulativeCapExceeded.selector, 300, 1, 300));
        collectAs(vault, "c3", 1);
    }

    function test_pauseBlocksCollect() public {
        setPolicy(vault, V, 100, 250, T0 + 30 days);
        fundSource(token, vault, 1_000);
        vm.prank(B);
        vault.pause();
        vm.expectRevert(SyncNodeMultiSigVault.IsPaused.selector);
        collectAs(vault, "c1", 10);
    }

    function test_collectRejectsFeeOnTransferToken() public {
        FeeOnTransferToken fee = new FeeOnTransferToken();
        SyncNodeMultiSigVault v = newVault(address(fee));
        setPolicy(v, V, 100, 250, T0 + 30 days);
        fundSource(fee, v, 1_000);
        vm.expectRevert(SyncNodeMultiSigVault.BalanceMismatch.selector);
        collectAs(v, "c1", 10);
    }

    function test_collectRejectsFalseReturningTokenThatDoesNotMoveFunds() public {
        // Returns false AND moves nothing → balance gate rejects (not the ABI return word).
        FalseToken f = new FalseToken();
        SyncNodeMultiSigVault v = newVault(address(f));
        setPolicy(v, V, 100, 250, T0 + 30 days);
        fundSource(f, v, 1_000);
        vm.expectRevert(SyncNodeMultiSigVault.BalanceMismatch.selector);
        collectAs(v, "c1", 10);
    }

    // ------------------------------------------------------------------ governance

    function test_governanceNeedsTwoDistinctOwnersOnTheExactAction() public {
        uint256 deadline = T0 + 1 days;
        bytes memory args = policyArgs(V, 100, 250, T0 + 30 days);
        bytes32 h = vault.governanceActionHash(1, args, 1, deadline);

        vm.prank(A);
        vault.approveGovernance(h);
        vm.prank(A);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.AlreadyApproved.selector, h, A));
        vault.approveGovernance(h);
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.NotOwner.selector, stranger));
        vault.approveGovernance(h);

        vm.prank(A);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.GovernanceNotApproved.selector, h, 1));
        vault.setCollectionPolicy(V, OP, 100, 250, T0 + 30 days, true, 1, deadline);

        vm.prank(C);
        vault.approveGovernance(h);

        // Approvals bind the full arguments: a different cap is a different, unapproved action.
        bytes32 widened = vault.governanceActionHash(1, policyArgs(V, 100, 251, T0 + 30 days), 1, deadline);
        vm.prank(A);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.GovernanceNotApproved.selector, widened, 0));
        vault.setCollectionPolicy(V, OP, 100, 251, T0 + 30 days, true, 1, deadline);

        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.NotOwner.selector, stranger));
        vault.setCollectionPolicy(V, OP, 100, 250, T0 + 30 days, true, 1, deadline);

        vm.prank(B);
        vault.setCollectionPolicy(V, OP, 100, 250, T0 + 30 days, true, 1, deadline);
        assertTrue(vault.usedActionNonces(1), "nonce consumed");

        vm.prank(B);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.ActionNonceUsed.selector, 1));
        vault.setCollectionPolicy(V, OP, 100, 250, T0 + 30 days, true, 1, deadline);
    }

    function test_governanceRejectsExpiredActionsAndBadPolicies() public {
        uint256 deadline = T0 + 1 hours;
        bytes32 h = vault.governanceActionHash(1, policyArgs(V, 100, 250, T0 + 30 days), 7, deadline);
        approveGov(vault, h, A, B);
        vm.warp(deadline + 1);
        vm.prank(A);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.ActionExpired.selector, deadline));
        vault.setCollectionPolicy(V, OP, 100, 250, T0 + 30 days, true, 7, deadline);

        vm.prank(A);
        vm.expectRevert(SyncNodeMultiSigVault.InvalidPolicy.selector);
        vault.setCollectionPolicy(V, address(0), 100, 250, T0 + 30 days, true, 8, deadline + 1 days);

        vm.prank(A);
        vm.expectRevert(SyncNodeMultiSigVault.InvalidPolicy.selector);
        vault.setCollectionPolicy(V, OP, 0, 250, T0 + 30 days, true, 8, deadline + 1 days);
    }

    // ------------------------------------------------------------------ settlement batches

    function test_anyTwoDistinctOwnersSettleTheStoredBatchAtomically() public {
        token.mint(address(vault), 1_000);
        bytes32 h = propose(vault, "b1", three(R1, R2, R3), amounts3(100, 200, 300));
        assertEq(approvalsOf("b1"), 0, "proposing is not approving");
        approveBatchBy(vault, "b1", B);
        approveBatchBy(vault, "b1", C);

        (bytes32 stored,,, uint256 total,,,,,) = vault.getBatch("b1");
        assertEq(stored, h, "payload hash stored");
        assertEq(total, 600, "total");

        vm.prank(stranger);
        vault.executeBatch("b1");

        assertEq(token.balanceOf(R1), 100, "r1");
        assertEq(token.balanceOf(R2), 200, "r2");
        assertEq(token.balanceOf(R3), 300, "r3");
        assertEq(token.balanceOf(address(vault)), 400, "vault");
        assertTrue(vault.usedBatchIds("b1"), "batch id consumed");

        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.BatchClosed.selector, bytes32("b1")));
        vault.executeBatch("b1");
    }

    function test_zeroOrOneApprovalCannotExecute() public {
        token.mint(address(vault), 1_000);
        propose(vault, "b1", three(R1, R2, R3), amounts3(1, 2, 3));

        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.BatchNotApproved.selector, bytes32("b1"), 0));
        vault.executeBatch("b1");

        approveBatchBy(vault, "b1", A);
        vm.prank(A);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.AlreadyApproved.selector, bytes32("b1"), A));
        vault.approveBatch("b1");
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.NotOwner.selector, stranger));
        vault.approveBatch("b1");

        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.BatchNotApproved.selector, bytes32("b1"), 1));
        vault.executeBatch("b1");
        assertEq(token.balanceOf(R1), 0, "nothing paid");
    }

    function test_proposalRejectsMalformedBatches() public {
        uint256 until = T0 + 1 days;
        address[] memory none = new address[](0);
        uint256[] memory noAmounts = new uint256[](0);
        address[] memory six = new address[](6);
        uint256[] memory sixAmounts = new uint256[](6);
        for (uint256 i = 0; i < 6; ++i) {
            six[i] = address(uint160(0x2000 + i));
            sixAmounts[i] = 1;
        }

        vm.startPrank(A);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.InvalidBatchShape.selector, 0, 0));
        vault.proposeBatch("b1", none, noAmounts, until);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.InvalidBatchShape.selector, 3, 0));
        vault.proposeBatch("b1", three(R1, R2, R3), noAmounts, until);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.InvalidBatchShape.selector, 6, 6));
        vault.proposeBatch("b1", six, sixAmounts, until);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.InvalidRecipient.selector, 1, address(0)));
        vault.proposeBatch("b1", three(R1, address(0), R3), amounts3(1, 1, 1), until);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.InvalidRecipient.selector, 2, address(vault)));
        vault.proposeBatch("b1", three(R1, R2, address(vault)), amounts3(1, 1, 1), until);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.InvalidRecipient.selector, 0, address(token)));
        vault.proposeBatch("b1", three(address(token), R2, R3), amounts3(1, 1, 1), until);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.ZeroAmount.selector, 1));
        vault.proposeBatch("b1", three(R1, R2, R3), amounts3(1, 0, 1), until);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.BatchTotalTooLarge.selector, MAX_TOTAL + 1, MAX_TOTAL));
        vault.proposeBatch("b1", three(R1, R2, R3), amounts3(MAX_TOTAL - 1, 1, 1), until);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.BatchExpired.selector, bytes32("b1"), T0 - 1));
        vault.proposeBatch("b1", three(R1, R2, R3), amounts3(1, 1, 1), T0 - 1);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.BatchIdUsed.selector, bytes32(0)));
        vault.proposeBatch(bytes32(0), three(R1, R2, R3), amounts3(1, 1, 1), until);
        vault.proposeBatch("b1", three(R1, R2, R3), amounts3(1, 1, 1), until);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.BatchIdUsed.selector, bytes32("b1")));
        vault.proposeBatch("b1", three(R1, R2, R3), amounts3(1, 1, 1), until);
        vm.stopPrank();

        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.NotOwner.selector, stranger));
        vault.proposeBatch("b2", three(R1, R2, R3), amounts3(1, 1, 1), until);
    }

    function rollbackCase(uint256 failingIndex) internal {
        BlockingToken bt = new BlockingToken();
        SyncNodeMultiSigVault v = newVault(address(bt));
        bt.mint(address(v), 600);
        address[] memory recipients = three(R1, R2, R3);
        standardBatch(v, "b1");
        bt.setBlocked(recipients[failingIndex], true);

        vm.expectRevert(SyncNodeMultiSigVault.TokenCallFailed.selector);
        v.executeBatch("b1");
        assertEq(bt.balanceOf(R1) + bt.balanceOf(R2) + bt.balanceOf(R3), 0, "no recipient paid");
        assertEq(bt.balanceOf(address(v)), 600, "vault untouched");
        (bool executed,) = executedOf(v, "b1");
        assertTrue(!executed && !v.usedBatchIds("b1"), "batch still open");

        bt.setBlocked(recipients[failingIndex], false);
        v.executeBatch("b1");
        assertEq(bt.balanceOf(address(v)), 0, "settled after the block is lifted");
    }

    function test_failingFirstItemRollsBackWholeBatch() public {
        rollbackCase(0);
    }

    function test_failingMiddleItemRollsBackWholeBatch() public {
        rollbackCase(1);
    }

    function test_failingLastItemRollsBackWholeBatch() public {
        rollbackCase(2);
    }

    function test_executeRejectsInsufficientVaultBalance() public {
        token.mint(address(vault), 599);
        standardBatch(vault, "b1");
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.InsufficientVaultBalance.selector, 599, 600));
        vault.executeBatch("b1");
    }

    function test_duplicateRecipientIsPaidPerItem() public {
        token.mint(address(vault), 100);
        address[] memory r = new address[](2);
        (r[0], r[1]) = (R1, R1);
        uint256[] memory a = new uint256[](2);
        (a[0], a[1]) = (10, 20);
        propose(vault, "b1", r, a);
        approveBatchBy(vault, "b1", A);
        approveBatchBy(vault, "b1", B);
        vault.executeBatch("b1");
        assertEq(token.balanceOf(R1), 30, "both items paid");
    }

    function test_expiredBatchCannotBeApprovedOrExecuted() public {
        token.mint(address(vault), 600);
        propose(vault, "b1", three(R1, R2, R3), amounts3(100, 200, 300));
        approveBatchBy(vault, "b1", A);
        vm.warp(T0 + 1 days + 1);
        vm.prank(B);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.BatchExpired.selector, bytes32("b1"), T0 + 1 days));
        vault.approveBatch("b1");
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.BatchExpired.selector, bytes32("b1"), T0 + 1 days));
        vault.executeBatch("b1");
    }

    function test_tronUsdtLikeFalseReturnSettlesWhenBalancesMove() public {
        // TRON mainnet USDT transfer moves funds but returns false. Success is judged by exact balance deltas.
        TronUsdtLike usdt = new TronUsdtLike();
        SyncNodeMultiSigVault v = newVault(address(usdt));
        usdt.mint(address(v), 600);
        standardBatch(v, "b1");
        v.executeBatch("b1");
        assertEq(usdt.balanceOf(address(v)), 0, "settled despite false return");
        assertEq(usdt.balanceOf(R1), 100, "R1 paid");
        assertEq(usdt.balanceOf(R2), 200, "R2 paid");
        assertEq(usdt.balanceOf(R3), 300, "R3 paid");

        setPolicy(v, V, 100, 250, T0 + 30 days);
        fundSource(usdt, v, 100);
        collectAs(v, "c1", 100);
        assertEq(usdt.balanceOf(V), 0, "collect ok when transferFrom returns true");
    }

    function test_tokenWithoutReturnDataIsJudgedByBalances() public {
        NoReturnToken nr = new NoReturnToken();
        SyncNodeMultiSigVault v = newVault(address(nr));
        nr.mint(address(v), 600);
        standardBatch(v, "b1");
        v.executeBatch("b1");
        assertEq(nr.balanceOf(address(v)), 0, "settled");
    }

    function test_reentrantTokenCannotDoubleExecute() public {
        ReentrantToken rt = new ReentrantToken();
        SyncNodeMultiSigVault v = newVault(address(rt));
        rt.mint(address(v), 1_200);
        standardBatch(v, "b1");
        rt.arm(v, "b1");
        vm.expectRevert(SyncNodeMultiSigVault.TokenCallFailed.selector);
        v.executeBatch("b1");
        assertEq(rt.balanceOf(address(v)), 1_200, "nothing moved");
    }

    // ------------------------------------------------------------------ pause / cancel / rotation

    function test_pauseStopsExecutionButNotApprovalsAndNeedsTwoOwnersToLift() public {
        token.mint(address(vault), 600);
        propose(vault, "b1", three(R1, R2, R3), amounts3(100, 200, 300));
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.NotOwner.selector, stranger));
        vault.pause();
        vm.prank(C);
        vault.pause();
        vm.prank(A);
        vm.expectRevert(SyncNodeMultiSigVault.IsPaused.selector);
        vault.pause();

        approveBatchBy(vault, "b1", A);
        approveBatchBy(vault, "b1", B);
        vm.expectRevert(SyncNodeMultiSigVault.IsPaused.selector);
        vault.executeBatch("b1");

        uint256 deadline = T0 + 1 days;
        bytes32 h = vault.governanceActionHash(vault.ACTION_UNPAUSE(), "", 42, deadline);
        vm.prank(A);
        vault.approveGovernance(h);
        vm.prank(A);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.GovernanceNotApproved.selector, h, 1));
        vault.unpause(42, deadline);
        vm.prank(C);
        vault.approveGovernance(h);
        vm.prank(C);
        vault.unpause(42, deadline);

        vm.prank(C);
        vm.expectRevert(SyncNodeMultiSigVault.NotPaused.selector);
        vault.unpause(43, deadline);
        vault.executeBatch("b1");
        assertEq(token.balanceOf(R3), 300, "settled after unpause");
    }

    function test_cancelNeedsTwoOwnersAndNeverCountsAsPaymentApproval() public {
        token.mint(address(vault), 600);
        propose(vault, "b1", three(R1, R2, R3), amounts3(100, 200, 300));
        bytes32 h = vault.cancelActionHash("b1");

        vm.prank(A);
        vault.approveGovernance(h);
        vm.prank(A);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.GovernanceNotApproved.selector, h, 1));
        vault.cancelBatch("b1");
        vm.prank(B);
        vault.approveGovernance(h);

        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.BatchNotApproved.selector, bytes32("b1"), 0));
        vault.executeBatch("b1");

        vm.prank(B);
        vault.pause();
        vm.warp(T0 + 2 days);
        vm.prank(B);
        vault.cancelBatch("b1");
        (, bool cancelled) = executedOf(vault, "b1");
        assertTrue(cancelled, "cancelled while paused and after expiry");

        uint256 deadline = block.timestamp + 1 days;
        bytes32 lift = vault.governanceActionHash(vault.ACTION_UNPAUSE(), "", 1, deadline);
        approveGov(vault, lift, A, C);
        vm.prank(A);
        vault.unpause(1, deadline);

        vm.prank(A);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.BatchClosed.selector, bytes32("b1")));
        vault.approveBatch("b1");
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.BatchClosed.selector, bytes32("b1")));
        vault.executeBatch("b1");
        uint256 until = block.timestamp + 1 days;
        vm.prank(A);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.BatchIdUsed.selector, bytes32("b1")));
        vault.proposeBatch("b1", three(R1, R2, R3), amounts3(1, 1, 1), until);
    }

    function test_ownerRotationInvalidatesEveryEarlierApproval() public {
        token.mint(address(vault), 1_200);
        standardBatch(vault, "b1");
        bytes32 pendingPolicy = vault.governanceActionHash(1, policyArgs(V, 100, 250, T0 + 30 days), 9, T0 + 1 days);
        approveGov(vault, pendingPolicy, A, B);

        uint256 deadline = T0 + 1 days;
        bytes32 rotate = vault.governanceActionHash(vault.ACTION_ROTATE_OWNER(), abi.encode(uint8(2), D), 1, deadline);
        approveGov(vault, rotate, A, B);
        vm.startPrank(A);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.InvalidOwner.selector, B));
        vault.rotateOwner(2, B, 1, deadline);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.InvalidOwner.selector, address(0)));
        vault.rotateOwner(2, address(0), 1, deadline);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.InvalidOwner.selector, address(token)));
        vault.rotateOwner(2, address(token), 1, deadline);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.InvalidOwner.selector, D));
        vault.rotateOwner(3, D, 1, deadline);
        vault.rotateOwner(2, D, 1, deadline);
        vm.stopPrank();

        assertEq(vault.owners(2), D, "rotated");
        assertEq(vault.governanceEpoch(), 1, "epoch bumped");
        assertTrue(!vault.isOwner(C), "old owner removed");

        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.StaleEpoch.selector, 0, 1));
        vault.executeBatch("b1");
        vm.prank(D);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.StaleEpoch.selector, 0, 1));
        vault.approveBatch("b1");

        bytes32 repriced = vault.governanceActionHash(1, policyArgs(V, 100, 250, T0 + 30 days), 9, T0 + 1 days);
        assertTrue(repriced != pendingPolicy, "epoch is part of the action hash");
        vm.prank(A);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.GovernanceNotApproved.selector, repriced, 0));
        vault.setCollectionPolicy(V, OP, 100, 250, T0 + 30 days, true, 9, T0 + 1 days);

        vm.prank(C);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultiSigVault.NotOwner.selector, C));
        vault.approveBatch("b1");

        bytes32 h2 = propose(vault, "b2", three(R1, R2, R3), amounts3(100, 200, 300));
        (, uint256 epoch,,,,,,,) = vault.getBatch("b2");
        assertEq(epoch, 1, "new batch under the new epoch");
        assertTrue(h2 != bytes32(0), "hash");
        approveBatchBy(vault, "b2", D);
        approveBatchBy(vault, "b2", B);
        vault.executeBatch("b2");
        assertEq(token.balanceOf(R3), 300, "new owners settle");
    }

    // ------------------------------------------------------------------ golden vectors (scripts/v33-vault-hash.mjs)

    address constant GOLDEN_TOKEN = address(0xAA);
    address constant GOLDEN_VAULT = address(0xCC);

    function test_hashesMatchOffChainGoldenVectors() public {
        vm.etch(GOLDEN_TOKEN, address(token).code);
        SyncNodeMultiSigVault built = new SyncNodeMultiSigVault(GOLDEN_TOKEN, owners3(), V, DOMAIN, MAX_ITEMS, MAX_TOTAL);
        vm.etch(GOLDEN_VAULT, address(built).code);
        SyncNodeMultiSigVault g = SyncNodeMultiSigVault(GOLDEN_VAULT);

        bytes32 batch = g.batchPayloadHash(3, keccak256("batch-1"), three(R1, R2, R1), amounts3(1, 2, 3), 1_900_000_000);
        bytes32 policy = g.governanceActionHash(1, abi.encode(V, OP, uint256(100), uint256(250), uint256(1_900_000_000), true), 5, 1_800_000_000);
        bytes32 rotate = g.governanceActionHash(2, abi.encode(uint8(2), D), 6, 1_800_000_000);
        bytes32 unpause = g.governanceActionHash(3, "", 7, 1_800_000_000);

        assertEq(batch, GOLDEN_BATCH, "batch payload hash");
        assertEq(policy, GOLDEN_POLICY, "policy action hash");
        assertEq(rotate, GOLDEN_ROTATE, "rotate action hash");
        assertEq(unpause, GOLDEN_UNPAUSE, "unpause action hash");
    }

    bytes32 constant GOLDEN_BATCH = 0x3ad02ba9e8396998ce7930048d6a9244b136b117bf12111d0c67b1a9681a592c;
    bytes32 constant GOLDEN_POLICY = 0x8d92f698222d09b6166d69460496346814be88862aac02900f2cbd009971b91c;
    bytes32 constant GOLDEN_ROTATE = 0x3fb0486e5ff9d1090850bd94e2feb90947d378a17467c63dd25de83c19cf9d15;
    bytes32 constant GOLDEN_UNPAUSE = 0x1706a2a66f85b5c83a5d89c202613c00e2698781e765e5e4b0f77e23980fc47e;
}
