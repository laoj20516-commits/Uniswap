// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

import {Test} from "forge-std/Test.sol";
import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";
import {Errors} from "@openzeppelin/contracts/utils/Errors.sol";
import {EmptyLogic} from "../contracts/logic/EmptyLogic.sol";
import {SyncEngineV2} from "../contracts/logic/SyncEngineV2.sol";
import {SyncNodeFactory} from "../contracts/factory/SyncNodeFactory.sol";
import {UpgradeBehaviorMock} from "../contracts/mocks/UpgradeBehaviorMock.sol";
import {SpenderRegistryProbe} from "../contracts/mocks/SpenderRegistryProbe.sol";
import {
    BadProxiableUUIDShortReturn,
    BadProxiableUUIDRevert,
    BadProxiableUUIDWrongValue
} from "../contracts/mocks/BadProxiableUUID.sol";

contract SyncNodeFactoryTest is Test {
    address internal constant OWNER = address(0xA11CE);
    address internal constant OWNER2 = address(0xB0B);
    address internal constant NEW_OPS = address(0xD0D);
    address internal constant ATTACKER = address(0xBAD);

    EmptyLogic internal emptyLogic;
    SyncEngineV2 internal engineImpl;
    UpgradeBehaviorMock internal behavior;
    SyncNodeFactory internal factory;

    function setUp() public {
        emptyLogic = new EmptyLogic();
        engineImpl = new SyncEngineV2(address(0));
        behavior = new UpgradeBehaviorMock();
        factory = new SyncNodeFactory(address(emptyLogic), address(this), address(this));
    }

    // ------------------------------------------------------------------
    // constructor and implementation registry
    // ------------------------------------------------------------------

    function testConstructorApprovesTemplateAndAssignsRoles() public view {
        (bool approved, uint64 version, bytes32 codeHash) = factory.getImplementationInfo(address(emptyLogic));
        assertTrue(approved);
        assertEq(version, 1);
        assertEq(codeHash, address(emptyLogic).codehash);
        assertEq(factory.implementationTemplate(), address(emptyLogic));
        assertEq(factory.batchUpgradeLimit(), 20);
        assertTrue(factory.hasRole(factory.DEFAULT_ADMIN_ROLE(), address(this)));
        assertTrue(factory.hasRole(factory.ADMIN_ROLE(), address(this)));
        assertTrue(factory.hasRole(factory.UPGRADER_ROLE(), address(this)));
    }

    function testConstructorRejectsZeroTemplateAndDefaultsAdmin() public {
        vm.expectRevert("Invalid implementation address");
        new SyncNodeFactory(address(0), address(this), address(this));

        SyncNodeFactory bare = new SyncNodeFactory(address(emptyLogic), address(0), address(0));
        assertTrue(bare.hasRole(bare.ADMIN_ROLE(), address(this)));
        assertFalse(bare.hasRole(bare.UPGRADER_ROLE(), address(this)));
    }

    function testApproveImplementationValidatesInputAndUuid() public {
        vm.expectRevert("Invalid version");
        factory.approveImplementation(address(engineImpl), 0);

        vm.expectRevert("Invalid implementation");
        factory.approveImplementation(address(0), 2);

        vm.expectRevert("Implementation has no code");
        factory.approveImplementation(address(0xDEAD), 2);

        address shortReturn = address(new BadProxiableUUIDShortReturn());
        address reverting = address(new BadProxiableUUIDRevert());
        address wrongValue = address(new BadProxiableUUIDWrongValue());
        vm.expectRevert("Implementation is not UUPS compatible");
        factory.approveImplementation(shortReturn, 2);
        vm.expectRevert("Implementation is not UUPS compatible");
        factory.approveImplementation(reverting, 2);
        vm.expectRevert("Implementation is not UUPS compatible");
        factory.approveImplementation(wrongValue, 2);
    }

    function testApproveImplementationEnforcesMonotonicVersionAndAdminRole() public {
        vm.expectEmit(address(factory));
        emit SyncNodeFactory.ImplementationApproved(address(engineImpl), 2, address(engineImpl).codehash);
        factory.approveImplementation(address(engineImpl), 2);

        vm.expectRevert("Version must increase");
        factory.approveImplementation(address(engineImpl), 2);

        factory.approveImplementation(address(engineImpl), 3);
        (, uint64 version,) = factory.getImplementationInfo(address(engineImpl));
        assertEq(version, 3);

        bytes32 adminRole = factory.ADMIN_ROLE();
        vm.prank(ATTACKER);
        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, ATTACKER, adminRole)
        );
        factory.approveImplementation(address(engineImpl), 4);
    }

    function testRevokeImplementationBlocksCreateAndTemplate() public {
        vm.expectRevert("Invalid implementation");
        factory.revokeImplementation(address(0));

        vm.expectEmit(address(factory));
        emit SyncNodeFactory.ImplementationRevoked(address(emptyLogic));
        factory.revokeImplementation(address(emptyLogic));

        vm.expectRevert(
            abi.encodeWithSelector(SyncNodeFactory.ImplementationNotApproved.selector, address(emptyLogic))
        );
        factory.createSpender(OWNER);
    }

    function testSetImplementationTemplateRequiresApprovedUnchangedCode() public {
        vm.expectRevert("Invalid implementation");
        factory.setImplementationTemplate(address(0));

        vm.expectRevert(
            abi.encodeWithSelector(SyncNodeFactory.ImplementationNotApproved.selector, address(engineImpl))
        );
        factory.setImplementationTemplate(address(engineImpl));

        factory.approveImplementation(address(engineImpl), 2);
        vm.expectEmit(address(factory));
        emit SyncNodeFactory.ImplementationTemplateChanged(address(emptyLogic), address(engineImpl));
        factory.setImplementationTemplate(address(engineImpl));
        assertEq(factory.implementationTemplate(), address(engineImpl));

        vm.etch(address(engineImpl), address(behavior).code);
        vm.expectRevert("Implementation code hash changed");
        factory.setImplementationTemplate(address(engineImpl));

        vm.etch(address(engineImpl), "");
        vm.expectRevert("Implementation has no code");
        factory.setImplementationTemplate(address(engineImpl));
    }

    // ------------------------------------------------------------------
    // createSpender / batch limit
    // ------------------------------------------------------------------

    function testCreateSpenderRegistersAndIndexesNode() public {
        address proxy = factory.createSpender(OWNER);

        assertTrue(factory.isRegistered(proxy));
        assertTrue(factory.isSpenderRegistered(proxy));
        assertEq(factory.getSpenderCount(), 1);
        assertEq(factory.getAllSpenders()[0], proxy);
        assertEq(factory.getOpsSpenders(OWNER)[0], proxy);
        assertEq(factory.getProxyOps(proxy), OWNER);
        assertEq(factory.latestSpenderByOps(OWNER), proxy);
        assertTrue(factory.isOpsOfProxy(OWNER, proxy));
        assertFalse(factory.isOpsOfProxy(ATTACKER, proxy));
        assertEq(factory.getProxyImplementation(proxy), address(emptyLogic));
    }

    function testCreateSpenderRejectsZeroOwnerAndNonAdmin() public {
        vm.expectRevert("Invalid owner address");
        factory.createSpender(address(0));

        bytes32 adminRole = factory.ADMIN_ROLE();
        vm.prank(ATTACKER);
        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, ATTACKER, adminRole)
        );
        factory.createSpender(OWNER);
    }

    function testCreateSpenderForSameOwnerEmitsOverwrite() public {
        address first = factory.createSpender(OWNER);
        address predicted = factory.predictSpenderAddress(OWNER);

        vm.expectEmit(address(factory));
        emit SyncNodeFactory.OpsMappingOverwritten(OWNER, first, predicted);
        address second = factory.createSpender(OWNER);

        assertEq(second, predicted);
        assertEq(factory.userToSpender(OWNER), second);
        assertEq(factory.getOpsSpenders(OWNER).length, 2);
    }

    // ------------------------------------------------------------------
    // CREATE2 address prediction
    // ------------------------------------------------------------------

    function testPredictSpenderAddressMatchesDeploymentAndAdvancesPerOwner() public {
        address predictedFirst = factory.predictSpenderAddress(OWNER);
        assertEq(predictedFirst.code.length, 0);

        address first = factory.createSpender(OWNER);
        assertEq(first, predictedFirst);
        assertGt(first.code.length, 0);
        assertEq(EmptyLogic(payable(first)).owner(), OWNER);
        assertEq(factory.spenderNonces(OWNER), 1);

        address predictedSecond = factory.predictSpenderAddress(OWNER);
        assertTrue(predictedSecond != first);
        assertEq(factory.createSpender(OWNER), predictedSecond);
        assertEq(factory.spenderNonces(OWNER), 2);
    }

    function testPredictionForOneOwnerIsUnaffectedByOtherOwners() public {
        address predictedForOwner2 = factory.predictSpenderAddress(OWNER2);

        factory.createSpender(OWNER);
        factory.createSpender(OWNER);

        assertEq(factory.predictSpenderAddress(OWNER2), predictedForOwner2);
        assertEq(factory.createSpender(OWNER2), predictedForOwner2);
        assertEq(factory.spenderNonces(OWNER2), 1);
    }

    function testPredictionFollowsImplementationTemplate() public {
        address predictedWithEmptyLogic = factory.predictSpenderAddress(OWNER);

        factory.approveImplementation(address(engineImpl), 2);
        factory.setImplementationTemplate(address(engineImpl));

        address predictedWithEngine = factory.predictSpenderAddress(OWNER);
        assertTrue(predictedWithEngine != predictedWithEmptyLogic);
        assertEq(factory.createSpender(OWNER), predictedWithEngine);
    }

    function testPredictSpenderAddressRejectsZeroOwner() public {
        vm.expectRevert("Invalid owner address");
        factory.predictSpenderAddress(address(0));
    }

    function testRegistryIsWrittenBeforeTheInitializerRuns() public {
        SpenderRegistryProbe probe = new SpenderRegistryProbe(false);
        SyncNodeFactory probeFactory = new SyncNodeFactory(address(probe), address(this), address(this));

        address spender = probeFactory.createSpender(OWNER);

        assertTrue(SpenderRegistryProbe(spender).registeredDuringInit());
        assertEq(SpenderRegistryProbe(spender).opsDuringInit(), OWNER);
    }

    function testRevertingInitializerRollsBackRegistrationAndNonce() public {
        SpenderRegistryProbe failing = new SpenderRegistryProbe(true);
        SyncNodeFactory probeFactory = new SyncNodeFactory(address(failing), address(this), address(this));
        address predicted = probeFactory.predictSpenderAddress(OWNER);

        vm.expectRevert("Probe init failed");
        probeFactory.createSpender(OWNER);

        assertEq(probeFactory.getOpsSpenders(OWNER).length, 0);
        assertEq(probeFactory.spenderNonces(OWNER), 0);
        assertFalse(probeFactory.isRegistered(predicted));
        assertEq(probeFactory.userToSpender(OWNER), address(0));
        assertEq(probeFactory.predictSpenderAddress(OWNER), predicted);
        assertEq(predicted.code.length, 0);
        vm.expectRevert();
        probeFactory.spenders(0);
    }

    function testGetProxyImplementationRejectsUnregistered() public {
        vm.expectRevert("Proxy not registered");
        factory.getProxyImplementation(ATTACKER);
    }

    function testUpdateBatchLimitBounds() public {
        factory.updateBatchLimit(100);
        assertEq(factory.batchUpgradeLimit(), 100);

        vm.expectRevert("Invalid batch size");
        factory.updateBatchLimit(0);
        vm.expectRevert("Invalid batch size");
        factory.updateBatchLimit(101);
    }

    // ------------------------------------------------------------------
    // per-proxy upgrade target
    // ------------------------------------------------------------------

    function testSetProxyUpgradeTargetSetReplaceClear() public {
        address proxy = factory.createSpender(OWNER);

        vm.expectRevert("Proxy not registered");
        factory.setProxyUpgradeTarget(ATTACKER, address(engineImpl));

        vm.expectRevert(
            abi.encodeWithSelector(SyncNodeFactory.ImplementationNotApproved.selector, address(engineImpl))
        );
        factory.setProxyUpgradeTarget(proxy, address(engineImpl));

        factory.approveImplementation(address(engineImpl), 2);
        factory.approveImplementation(address(behavior), 3);

        vm.expectEmit(address(factory));
        emit SyncNodeFactory.ProxyUpgradeTargetSet(proxy, address(0), address(engineImpl));
        factory.setProxyUpgradeTarget(proxy, address(engineImpl));

        vm.expectEmit(address(factory));
        emit SyncNodeFactory.ProxyUpgradeTargetSet(proxy, address(engineImpl), address(behavior));
        factory.setProxyUpgradeTarget(proxy, address(behavior));

        vm.expectEmit(address(factory));
        emit SyncNodeFactory.ProxyUpgradeTargetSet(proxy, address(behavior), address(0));
        factory.setProxyUpgradeTarget(proxy, address(0));
        assertEq(factory.proxyUpgradeTarget(proxy), address(0));
    }

    // ------------------------------------------------------------------
    // single / page / batch upgrades
    // ------------------------------------------------------------------

    function testUpgradeSpenderUsesTemplateAndRejectsUnregistered() public {
        address proxy = factory.createSpender(OWNER);
        factory.approveImplementation(address(engineImpl), 2);
        factory.setImplementationTemplate(address(engineImpl));

        vm.expectRevert("Proxy not registered");
        factory.upgradeSpender(ATTACKER);
        vm.expectRevert("Proxy not registered");
        factory.upgradeSpenderWithData(ATTACKER, "");

        vm.expectEmit(address(factory));
        emit SyncNodeFactory.SpenderUpgraded(proxy, address(emptyLogic), address(engineImpl), "");
        factory.upgradeSpender(proxy);
        assertEq(SyncEngineV2(payable(proxy)).version(), "SyncEngine v2.4 with Permit2");
    }

    function testUpgradeSpenderRevertsWhenUpgraderRoleMissing() public {
        address proxy = factory.createSpender(OWNER);
        bytes32 upgraderRole = factory.UPGRADER_ROLE();

        vm.prank(ATTACKER);
        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, ATTACKER, upgraderRole)
        );
        factory.upgradeSpender(proxy);
    }

    function testUpgradeSpendersPageWalksCursorAtomically() public {
        address a = factory.createSpender(OWNER);
        address b = factory.createSpender(OWNER2);
        address c = factory.createSpender(NEW_OPS);
        factory.approveImplementation(address(engineImpl), 2);
        factory.setImplementationTemplate(address(engineImpl));

        (uint256 next, uint256 processed) = factory.upgradeSpendersPage(0, 2, "");
        assertEq(next, 2);
        assertEq(processed, 2);
        assertEq(factory.getProxyImplementation(a), address(engineImpl));
        assertEq(factory.getProxyImplementation(b), address(engineImpl));
        assertEq(factory.getProxyImplementation(c), address(emptyLogic));

        vm.expectEmit(address(factory));
        emit SyncNodeFactory.UpgradePageProcessed(2, 3, 3, 1);
        (next, processed) = factory.upgradeSpendersPage(2, 2, "");
        assertEq(next, 3);
        assertEq(processed, 1);
        assertEq(factory.getProxyImplementation(c), address(engineImpl));
    }

    function testUpgradeSpendersPageRejectsBadCursorAndPageSize() public {
        factory.createSpender(OWNER);

        vm.expectRevert(abi.encodeWithSelector(SyncNodeFactory.InvalidUpgradeCursor.selector, 2, 1));
        factory.upgradeSpendersPage(2, 1, "");
        vm.expectRevert(abi.encodeWithSelector(SyncNodeFactory.InvalidUpgradePageSize.selector, 0, 20));
        factory.upgradeSpendersPage(0, 0, "");
        vm.expectRevert(abi.encodeWithSelector(SyncNodeFactory.InvalidUpgradePageSize.selector, 21, 20));
        factory.upgradeSpendersPage(0, 21, "");
    }

    function testBatchUpgradeAllSpendersHandlesEmptyAndMultiChunk() public {
        vm.recordLogs();
        factory.batchUpgradeAllSpenders();
        assertEq(vm.getRecordedLogs().length, 0);

        factory.createSpender(OWNER);
        factory.createSpender(OWNER2);
        factory.createSpender(NEW_OPS);
        factory.updateBatchLimit(2);
        factory.approveImplementation(address(engineImpl), 2);
        factory.setImplementationTemplate(address(engineImpl));

        vm.expectEmit(address(factory));
        emit SyncNodeFactory.BatchOperationCompleted(3, 3, 0);
        factory.batchUpgradeAllSpenders();

        address[] memory all = factory.getAllSpenders();
        for (uint256 i; i < all.length; ++i) {
            assertEq(factory.getProxyImplementation(all[i]), address(engineImpl));
        }
    }

    function testBatchUpgradeSpendersReportsUnregisteredAndUnapproved() public {
        address proxy = factory.createSpender(OWNER);

        address[] memory tooMany = new address[](21);
        vm.expectRevert("Batch too large");
        factory.batchUpgradeSpenders(tooMany, "");

        address[] memory targets = new address[](2);
        targets[0] = ATTACKER;
        targets[1] = proxy;
        factory.revokeImplementation(address(emptyLogic));

        vm.expectEmit(address(factory));
        emit SyncNodeFactory.UpgradeFailed(ATTACKER, address(0), "Proxy not registered");
        vm.expectEmit(address(factory));
        emit SyncNodeFactory.UpgradeFailed(proxy, address(emptyLogic), "Implementation not approved");
        vm.expectEmit(address(factory));
        emit SyncNodeFactory.BatchOperationCompleted(2, 0, 2);
        factory.batchUpgradeSpenders(targets, "");
    }

    function testBatchUpgradeSpendersReportsChangedAndMissingCode() public {
        address proxy = factory.createSpender(OWNER);
        factory.approveImplementation(address(engineImpl), 2);
        factory.setProxyUpgradeTarget(proxy, address(engineImpl));
        address[] memory targets = _single(proxy);

        vm.etch(address(engineImpl), address(behavior).code);
        vm.expectEmit(address(factory));
        emit SyncNodeFactory.UpgradeFailed(proxy, address(engineImpl), "Implementation code hash changed");
        factory.batchUpgradeSpenders(targets, "");

        vm.etch(address(engineImpl), "");
        vm.expectEmit(address(factory));
        emit SyncNodeFactory.UpgradeFailed(proxy, address(engineImpl), "Implementation has no code");
        factory.batchUpgradeSpenders(targets, "");
    }

    function testBatchUpgradeSpendersDecodesEveryRevertShape() public {
        address proxy = factory.createSpender(OWNER);
        factory.approveImplementation(address(behavior), 2);
        factory.setProxyUpgradeTarget(proxy, address(behavior));

        _expectBatchFailure(proxy, UpgradeBehaviorMock.revertWithReason.selector, "expected reason");
        _expectBatchFailure(proxy, UpgradeBehaviorMock.revertWithPanic.selector, "Panic: 1");
        _expectBatchFailure(proxy, UpgradeBehaviorMock.revertWithPanicZero.selector, "Panic: 0");
        _expectBatchFailure(
            proxy,
            UpgradeBehaviorMock.revertWithCustomError.selector,
            string.concat(
                "Custom error: ",
                vm.toString(abi.encodePacked(UpgradeBehaviorMock.ExpectedCustomError.selector))
            )
        );
        // OZ Address wraps an empty delegatecall revert in Errors.FailedCall().
        _expectBatchFailure(
            proxy,
            UpgradeBehaviorMock.revertWithoutData.selector,
            string.concat("Custom error: ", vm.toString(abi.encodePacked(Errors.FailedCall.selector)))
        );
        _expectBatchFailure(proxy, UpgradeBehaviorMock.revertWithShortData.selector, "Unknown low-level error");
        _expectBatchFailure(proxy, UpgradeBehaviorMock.revertWithMalformedError.selector, "Error (undecodable)");
        _expectBatchFailure(
            proxy, UpgradeBehaviorMock.revertWithOversizedErrorLength.selector, "Error (undecodable)"
        );

        assertEq(factory.getProxyImplementation(proxy), address(emptyLogic));
    }

    function testBatchUpgradeSpendersSucceedsWithData() public {
        address proxy = factory.createSpender(OWNER);
        factory.approveImplementation(address(behavior), 2);
        factory.setProxyUpgradeTarget(proxy, address(behavior));
        bytes memory data = abi.encodeWithSelector(UpgradeBehaviorMock.succeed.selector);

        vm.expectEmit(address(factory));
        emit SyncNodeFactory.SpenderUpgraded(proxy, address(emptyLogic), address(behavior), data);
        vm.expectEmit(address(factory));
        emit SyncNodeFactory.BatchOperationCompleted(1, 1, 0);
        factory.batchUpgradeSpenders(_single(proxy), data);
        assertEq(factory.getProxyImplementation(proxy), address(behavior));
    }

    // ------------------------------------------------------------------
    // syncOps
    // ------------------------------------------------------------------

    function testSyncOpsRejectsUnregisteredZeroAndStaleOldOps() public {
        address proxy = factory.createSpender(OWNER);

        vm.expectRevert("Caller not registered proxy");
        factory.syncOps(OWNER, NEW_OPS);

        vm.prank(proxy);
        vm.expectRevert("Invalid new ops");
        factory.syncOps(OWNER, address(0));

        vm.prank(proxy);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeFactory.InvalidOpsUpdate.selector, proxy, OWNER, ATTACKER));
        factory.syncOps(ATTACKER, NEW_OPS);
    }

    function testSyncOpsSameOpsEmitsWithoutMoving() public {
        address proxy = factory.createSpender(OWNER);

        vm.prank(proxy);
        vm.expectEmit(address(factory));
        emit SyncNodeFactory.OpsSynced(OWNER, OWNER, proxy);
        assertTrue(factory.syncOps(OWNER, OWNER));
        assertEq(factory.getOpsSpenders(OWNER).length, 1);
    }

    function testSyncOpsMovesIndexAndEmitsOverwrite() public {
        address first = factory.createSpender(OWNER);
        address second = factory.createSpender(OWNER2);

        vm.prank(first);
        vm.expectEmit(address(factory));
        emit SyncNodeFactory.OpsMappingOverwritten(OWNER2, second, first);
        factory.syncOps(OWNER, OWNER2);

        assertEq(factory.getOpsSpenders(OWNER).length, 0);
        assertEq(factory.userToSpender(OWNER), address(0));
        assertEq(factory.getOpsSpenders(OWNER2).length, 2);
        assertEq(factory.userToSpender(OWNER2), first);
        assertEq(factory.proxyToOps(first), OWNER2);
    }

    function testSyncOpsSwapsNonLastEntryIntoPlace() public {
        address first = factory.createSpender(OWNER);
        address second = factory.createSpender(OWNER);

        vm.prank(first);
        factory.syncOps(OWNER, NEW_OPS);

        address[] memory remaining = factory.getOpsSpenders(OWNER);
        assertEq(remaining.length, 1);
        assertEq(remaining[0], second);
        assertTrue(factory.isOpsOfProxy(OWNER, second));
        assertEq(factory.userToSpender(OWNER), second);
    }

    function testSyncOpsRejectsClearedProxyIndex() public {
        address proxy = factory.createSpender(OWNER);
        _overwriteProxyIndex(proxy, 1, 0);

        vm.prank(proxy);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeFactory.OpsIndexCorrupted.selector, proxy, OWNER));
        factory.syncOps(OWNER, NEW_OPS);
    }

    function testSyncOpsRejectsProxyIndexPastOwnerArray() public {
        address proxy = factory.createSpender(OWNER);
        _overwriteProxyIndex(proxy, 1, 2);

        vm.prank(proxy);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeFactory.OpsIndexCorrupted.selector, proxy, OWNER));
        factory.syncOps(OWNER, NEW_OPS);
    }

    function testSyncOpsRejectsProxyIndexPointingAtAnotherProxy() public {
        address first = factory.createSpender(OWNER);
        factory.createSpender(OWNER);
        _overwriteProxyIndex(first, 1, 2);

        vm.prank(first);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeFactory.OpsIndexCorrupted.selector, first, OWNER));
        factory.syncOps(OWNER, NEW_OPS);
    }

    // ------------------------------------------------------------------
    // helpers
    // ------------------------------------------------------------------

    /// @dev proxyIndex is private; slot 4 is locked by `yarn storage:check`
    ///      (OZ 5.6 ReentrancyGuard keeps its flag in an ERC-7201 slot, not slot 1).
    uint256 internal constant PROXY_INDEX_SLOT = 4;

    function _overwriteProxyIndex(address proxy, uint256 expected, uint256 corrupted) internal {
        bytes32 slot = keccak256(abi.encode(proxy, PROXY_INDEX_SLOT));
        assertEq(uint256(vm.load(address(factory), slot)), expected, "proxyIndex slot moved");
        vm.store(address(factory), slot, bytes32(corrupted));
    }

    function _single(address proxy) internal pure returns (address[] memory list) {
        list = new address[](1);
        list[0] = proxy;
    }

    function _expectBatchFailure(address proxy, bytes4 selector, string memory reason) internal {
        vm.expectEmit(address(factory));
        emit SyncNodeFactory.UpgradeFailed(proxy, address(behavior), reason);
        factory.batchUpgradeSpenders(_single(proxy), abi.encodeWithSelector(selector));
    }
}
