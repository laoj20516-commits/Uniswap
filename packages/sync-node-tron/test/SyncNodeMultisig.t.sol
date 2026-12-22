// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

import {TestBase, EvmCreate2SyncNodeFactory} from "./utils/TestBase.sol";
import {SyncNodeMultisig} from "../contracts/governance/SyncNodeMultisig.sol";
import {SyncNodeFactory} from "../contracts/factory/SyncNodeFactory.sol";
import {DataNode} from "../contracts/proxy/DataNode.sol";
import {SyncEngineV2} from "../contracts/logic/SyncEngineV2.sol";
import {TimelockController} from "@openzeppelin/tron-contracts/governance/TimelockController.sol";

contract Counter {
    uint256 public value;

    function set(uint256 v) external payable {
        require(v != 0, "zero");
        value = v;
    }
}

contract SyncNodeMultisigTest is TestBase {
    uint256 constant DELAY = 600;
    bytes32 constant IMPLEMENTATION_SLOT = 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;

    address constant A = address(0xA001);
    address constant B = address(0xB002);
    address constant C = address(0xC003);
    address constant D = address(0xD004);
    address constant stranger = address(0x5157);
    address constant nodeOwner = address(0xA11CE);
    /// @dev Stands in for the TRON native 2/3 permission account that governs before the migration.
    address constant nativeGovernance = address(0x6060);

    SyncNodeMultisig msig;
    Counter counter;

    function setUp() public {
        vm.warp(10 days);
        msig = new SyncNodeMultisig(owners3(), 2);
        counter = new Counter();
    }

    function owners3() internal pure returns (address[] memory o) {
        o = new address[](3);
        (o[0], o[1], o[2]) = (A, B, C);
    }

    function submitAs(address who, address target, bytes memory data) internal returns (uint256 id) {
        vm.prank(who);
        id = msig.submit(target, 0, data);
    }

    function call(address who, bytes memory data) internal {
        vm.prank(who);
        (bool ok, bytes memory ret) = address(msig).call(data);
        if (!ok) {
            assembly ("memory-safe") {
                revert(add(ret, 0x20), mload(ret))
            }
        }
    }

    /// Runs a self-call through the multisig with A + B.
    function governSelf(bytes memory data) internal {
        uint256 id = submitAs(A, address(msig), data);
        call(B, abi.encodeCall(SyncNodeMultisig.confirm, (id)));
        call(A, abi.encodeCall(SyncNodeMultisig.execute, (id)));
    }

    // ------------------------------------------------------------------ construction

    function test_constructorRejectsBadConfigs() public {
        address[] memory dup = new address[](3);
        (dup[0], dup[1], dup[2]) = (A, B, A);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultisig.DuplicateOwner.selector, A));
        new SyncNodeMultisig(dup, 2);

        address[] memory zero = new address[](2);
        (zero[0], zero[1]) = (A, address(0));
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultisig.InvalidOwner.selector, address(0)));
        new SyncNodeMultisig(zero, 1);

        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultisig.InvalidThreshold.selector, 0, 3));
        new SyncNodeMultisig(owners3(), 0);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultisig.InvalidThreshold.selector, 4, 3));
        new SyncNodeMultisig(owners3(), 4);

        address[] memory many = new address[](11);
        for (uint256 i = 0; i < many.length; ++i) {
            many[i] = address(uint160(0x1000 + i));
        }
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultisig.TooManyOwners.selector, 11));
        new SyncNodeMultisig(many, 2);
    }

    // ------------------------------------------------------------------ proposals

    function test_twoOfThreeExecutes_oneDoesNot() public {
        uint256 id = submitAs(A, address(counter), abi.encodeCall(Counter.set, (7)));
        assertEq(msig.confirmations(id), 1, "submitter confirms");

        vm.prank(A);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultisig.InsufficientConfirmations.selector, id, 1, 2));
        msig.execute(id);

        call(C, abi.encodeCall(SyncNodeMultisig.confirm, (id)));
        call(B, abi.encodeCall(SyncNodeMultisig.execute, (id)));
        assertEq(counter.value(), 7, "executed");

        vm.prank(A);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultisig.AlreadyExecuted.selector, id));
        msig.execute(id);
    }

    function test_strangerCannotSubmitConfirmOrExecute() public {
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultisig.NotOwner.selector, stranger));
        msig.submit(address(counter), 0, abi.encodeCall(Counter.set, (1)));

        uint256 id = submitAs(A, address(counter), abi.encodeCall(Counter.set, (1)));
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultisig.NotOwner.selector, stranger));
        msig.confirm(id);
        call(B, abi.encodeCall(SyncNodeMultisig.confirm, (id)));
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultisig.NotOwner.selector, stranger));
        msig.execute(id);
    }

    function test_doubleConfirmRejected_revokeLowersCount() public {
        uint256 id = submitAs(A, address(counter), abi.encodeCall(Counter.set, (3)));
        vm.prank(A);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultisig.AlreadyConfirmed.selector, id, A));
        msig.confirm(id);

        call(B, abi.encodeCall(SyncNodeMultisig.confirm, (id)));
        call(B, abi.encodeCall(SyncNodeMultisig.revoke, (id)));
        assertEq(msig.confirmations(id), 1, "revoked");
        vm.prank(C);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultisig.NotConfirmed.selector, id, C));
        msig.revoke(id);
        vm.prank(A);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultisig.InsufficientConfirmations.selector, id, 1, 2));
        msig.execute(id);
    }

    function test_failedCallRevertsAndStaysExecutable() public {
        uint256 id = submitAs(A, address(counter), abi.encodeCall(Counter.set, (0)));
        call(B, abi.encodeCall(SyncNodeMultisig.confirm, (id)));
        vm.prank(A);
        vm.expectRevert(bytes("zero"));
        msig.execute(id);
        (,,, bool executed,) = msig.getProposal(id);
        assertTrue(!executed, "not marked executed");
    }

    function test_unknownProposalAndZeroTarget() public {
        vm.prank(A);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultisig.UnknownProposal.selector, 5));
        msig.confirm(5);
        vm.prank(A);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultisig.InvalidTarget.selector, address(0)));
        msig.submit(address(0), 0, "");
    }

    function test_forwardsValue() public {
        vm.deal(address(msig), 5 ether);
        vm.prank(A);
        uint256 id = msig.submit(address(counter), 1 ether, abi.encodeCall(Counter.set, (9)));
        call(B, abi.encodeCall(SyncNodeMultisig.confirm, (id)));
        call(A, abi.encodeCall(SyncNodeMultisig.execute, (id)));
        assertEq(address(counter).balance, 1 ether, "value forwarded");
    }

    // ------------------------------------------------------------------ owner management

    function test_ownerManagementOnlyThroughMultisig() public {
        vm.prank(A);
        vm.expectRevert(SyncNodeMultisig.OnlySelf.selector);
        msig.addOwner(D);

        governSelf(abi.encodeCall(SyncNodeMultisig.addOwner, (D)));
        assertTrue(msig.isOwner(D), "added");
        governSelf(abi.encodeCall(SyncNodeMultisig.replaceOwner, (C, stranger)));
        assertTrue(!msig.isOwner(C) && msig.isOwner(stranger), "replaced");
        governSelf(abi.encodeCall(SyncNodeMultisig.changeThreshold, (3)));
        assertEq(msig.threshold(), 3, "threshold");
        assertEq(msig.getOwners().length, 4, "owner count");
    }

    function test_removeOwnerCannotBreakThreshold() public {
        governSelf(abi.encodeCall(SyncNodeMultisig.changeThreshold, (3)));
        uint256 id = submitAs(A, address(msig), abi.encodeCall(SyncNodeMultisig.removeOwner, (C)));
        call(B, abi.encodeCall(SyncNodeMultisig.confirm, (id)));
        call(C, abi.encodeCall(SyncNodeMultisig.confirm, (id)));
        vm.prank(A);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultisig.InvalidThreshold.selector, 3, 2));
        msig.execute(id);
    }

    function test_configChangeInvalidatesPendingConfirmations() public {
        uint256 pendingId = submitAs(A, address(counter), abi.encodeCall(Counter.set, (5)));
        call(B, abi.encodeCall(SyncNodeMultisig.confirm, (pendingId)));
        assertEq(msig.confirmations(pendingId), 2, "ready before change");

        governSelf(abi.encodeCall(SyncNodeMultisig.replaceOwner, (C, D)));
        assertEq(msig.confirmations(pendingId), 0, "stale after epoch change");
        vm.prank(A);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultisig.InsufficientConfirmations.selector, pendingId, 0, 2));
        msig.execute(pendingId);

        call(A, abi.encodeCall(SyncNodeMultisig.confirm, (pendingId)));
        call(D, abi.encodeCall(SyncNodeMultisig.confirm, (pendingId)));
        call(D, abi.encodeCall(SyncNodeMultisig.execute, (pendingId)));
        assertEq(counter.value(), 5, "re-confirmed by current owners");

        vm.prank(C);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeMultisig.NotOwner.selector, C));
        msig.submit(address(counter), 0, abi.encodeCall(Counter.set, (1)));
    }

    // ------------------------------------------------------------------ Timelock integration and migration

    function test_migrateTimelockFromNativeAccountToMultisig_thenUpgrade() public {
        address permit2 = deployPermit2();
        DataNode dataNodeImpl = new DataNode(permit2);
        SyncEngineV2 v2Impl = new SyncEngineV2(permit2);
        address[] memory members = new address[](1);
        members[0] = nativeGovernance;
        TimelockController timelock = new TimelockController(DELAY, members, members, address(0));
        EvmCreate2SyncNodeFactory factory =
            new EvmCreate2SyncNodeFactory(address(dataNodeImpl), address(timelock), address(timelock));
        factory.grantRole(factory.DEFAULT_ADMIN_ROLE(), address(timelock));
        factory.renounceRole(factory.DEFAULT_ADMIN_ROLE(), address(this));

        // Native governance hands every Timelock role to the multisig and gives up its own, in one batch.
        bytes32[3] memory roles = [timelock.PROPOSER_ROLE(), timelock.EXECUTOR_ROLE(), timelock.CANCELLER_ROLE()];
        address[] memory targets = new address[](6);
        uint256[] memory values = new uint256[](6);
        bytes[] memory payloads = new bytes[](6);
        for (uint256 i = 0; i < 3; ++i) {
            (targets[i], targets[i + 3]) = (address(timelock), address(timelock));
            payloads[i] = abi.encodeCall(timelock.grantRole, (roles[i], address(msig)));
            payloads[i + 3] = abi.encodeCall(timelock.revokeRole, (roles[i], nativeGovernance));
        }
        vm.prank(nativeGovernance);
        timelock.scheduleBatch(targets, values, payloads, bytes32(0), bytes32("migrate"), DELAY);
        vm.warp(block.timestamp + DELAY);
        vm.prank(nativeGovernance);
        timelock.executeBatch(targets, values, payloads, bytes32(0), bytes32("migrate"));

        for (uint256 i = 0; i < 3; ++i) {
            assertTrue(timelock.hasRole(roles[i], address(msig)), "multisig holds role");
            assertTrue(!timelock.hasRole(roles[i], nativeGovernance), "native account revoked");
        }

        bytes memory create = abi.encodeCall(SyncNodeFactory.createSpender, (nodeOwner));
        vm.prank(nativeGovernance);
        vm.expectRevert(
            abi.encodeWithSignature("AccessControlUnauthorizedAccount(address,bytes32)", nativeGovernance, roles[0])
        );
        timelock.schedule(address(factory), 0, create, bytes32(0), bytes32("create"), DELAY);

        address spender = factory.predictSpenderAddress(nodeOwner);
        multisigGoverned(timelock, address(factory), create, bytes32("create"));
        assertTrue(factory.isRegistered(spender), "created by multisig governance");

        multisigGoverned(
            timelock, address(factory), abi.encodeCall(SyncNodeFactory.approveImplementation, (address(v2Impl), 2)), "a"
        );
        multisigGoverned(
            timelock, address(factory), abi.encodeCall(SyncNodeFactory.setImplementationTemplate, (address(v2Impl))), "t"
        );
        multisigGoverned(
            timelock,
            address(factory),
            abi.encodeCall(
                SyncNodeFactory.upgradeSpenderWithData, (spender, abi.encodeCall(SyncEngineV2.initializeV2, ()))
            ),
            "u"
        );
        assertEq(address(uint160(uint256(vm.load(spender, IMPLEMENTATION_SLOT)))), address(v2Impl), "upgraded");
        assertEq(SyncEngineV2(payable(spender)).ops(), nodeOwner, "state kept");
    }

    /// schedule (A + B) → execute before ETA fails and stays executable → after the delay (C + A) succeeds.
    function multisigGoverned(TimelockController timelock, address target, bytes memory data, bytes32 salt) internal {
        bytes memory sched = abi.encodeCall(timelock.schedule, (target, 0, data, bytes32(0), salt, DELAY));
        uint256 s = submitAs(A, address(timelock), sched);
        call(B, abi.encodeCall(SyncNodeMultisig.confirm, (s)));
        call(B, abi.encodeCall(SyncNodeMultisig.execute, (s)));

        bytes memory exec = abi.encodeCall(timelock.execute, (target, 0, data, bytes32(0), salt));
        uint256 e = submitAs(C, address(timelock), exec);
        call(A, abi.encodeCall(SyncNodeMultisig.confirm, (e)));
        vm.prank(C);
        vm.expectRevert();
        msig.execute(e);

        vm.warp(block.timestamp + DELAY);
        call(C, abi.encodeCall(SyncNodeMultisig.execute, (e)));
    }
}
