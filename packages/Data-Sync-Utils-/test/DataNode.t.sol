// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

import {Test} from "forge-std/Test.sol";
import {OwnableUpgradeable} from "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
import {PausableUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";
import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {DataNode} from "../contracts/proxy/DataNode.sol";
import {SyncEngineV2} from "../contracts/logic/SyncEngineV2.sol";
import {SyncNodeFactory} from "../contracts/factory/SyncNodeFactory.sol";
import {Permit2Mock} from "../contracts/mocks/Permit2Mock.sol";

interface IUUPSProxyDN {
    function upgradeToAndCall(address implementation, bytes calldata data) external payable;
}

contract DataNodeTest is Test {
    address internal constant OWNER = address(0xA11CE);
    address internal constant NEW_OPS = address(0xB0B);
    address internal constant ATTACKER = address(0xBAD);
    address internal constant OFFICIAL_PERMIT2 = 0x000000000022D473030F116dDEE9F6B43aC78BA3;

    DataNode internal implementation;
    SyncNodeFactory internal factory;
    DataNode internal node;

    function setUp() public {
        implementation = new DataNode(address(0));
        factory = new SyncNodeFactory(address(implementation), address(this), address(this));
        node = DataNode(payable(factory.createSpender(OWNER)));
    }

    function testConstructorDefaultsToCanonicalPermit2() public view {
        assertEq(implementation.permit2(), OFFICIAL_PERMIT2);
        assertEq(node.permit2(), OFFICIAL_PERMIT2);
    }

    function testConstructorAcceptsContractPermit2Override() public {
        Permit2Mock permit2 = new Permit2Mock();
        DataNode custom = new DataNode(address(permit2));
        assertEq(custom.permit2(), address(permit2));
    }

    function testConstructorRejectsEoaPermit2Override() public {
        vm.expectRevert(DataNode.InvalidContractAddress.selector);
        new DataNode(address(0xDEAD));
    }

    function testInitializeSetsOwnerOpsFactoryRolesAndBatchSize() public view {
        assertEq(node.owner(), OWNER);
        assertEq(node.ops(), OWNER);
        assertEq(node.factory(), address(factory));
        assertEq(node.maxBatchSize(), 50);
        assertTrue(node.hasRole(node.DEFAULT_ADMIN_ROLE(), OWNER));
        assertTrue(node.hasRole(node.UPGRADER_ROLE(), OWNER));
        assertEq(node.version(), "DataNode v1.0-RG-Layout (SyncEngine v2.3 compatible)");
    }

    function testInitializeRejectsZeroFactoryAndZeroOwner() public {
        vm.expectRevert("Factory cannot be zero address");
        new ERC1967Proxy(address(implementation), abi.encodeCall(DataNode.initialize, (OWNER, address(0))));

        vm.expectRevert("Owner cannot be zero address");
        new ERC1967Proxy(address(implementation), abi.encodeCall(DataNode.initialize, (address(0), address(factory))));
    }

    function testInitializeCannotRunTwiceOrOnImplementation() public {
        vm.expectRevert(Initializable.InvalidInitialization.selector);
        node.initialize(ATTACKER, address(factory));

        vm.expectRevert(Initializable.InvalidInitialization.selector);
        implementation.initialize(ATTACKER, address(factory));
    }

    function testPauseAndUnpauseAreOwnerOnly() public {
        vm.prank(ATTACKER);
        vm.expectRevert(abi.encodeWithSelector(OwnableUpgradeable.OwnableUnauthorizedAccount.selector, ATTACKER));
        node.pause();

        vm.prank(OWNER);
        node.pause();
        assertTrue(node.paused());

        vm.prank(OWNER);
        vm.expectRevert(PausableUpgradeable.EnforcedPause.selector);
        node.pause();

        vm.prank(ATTACKER);
        vm.expectRevert(abi.encodeWithSelector(OwnableUpgradeable.OwnableUnauthorizedAccount.selector, ATTACKER));
        node.unpause();

        vm.prank(OWNER);
        node.unpause();
        assertFalse(node.paused());
    }

    function testSetOpsSyncsFactoryIndex() public {
        vm.prank(OWNER);
        node.setOps(NEW_OPS);

        assertEq(node.ops(), NEW_OPS);
        assertEq(factory.proxyToOps(address(node)), NEW_OPS);
        assertEq(factory.userToSpender(NEW_OPS), address(node));
        assertEq(factory.userToSpender(OWNER), address(0));
        assertTrue(factory.isOpsOfProxy(NEW_OPS, address(node)));
    }

    function testSetOpsToCurrentOpsIsNoOp() public {
        vm.recordLogs();
        vm.prank(OWNER);
        node.setOps(OWNER);

        assertEq(vm.getRecordedLogs().length, 0);
        assertEq(node.ops(), OWNER);
        assertEq(factory.proxyToOps(address(node)), OWNER);
    }

    function testSetOpsRejectsZeroAndNonOwner() public {
        vm.prank(OWNER);
        vm.expectRevert("Operations address cannot be zero");
        node.setOps(address(0));

        vm.prank(ATTACKER);
        vm.expectRevert(abi.encodeWithSelector(OwnableUpgradeable.OwnableUnauthorizedAccount.selector, ATTACKER));
        node.setOps(NEW_OPS);
    }

    function testSetMaxBatchSizeUpdatesAndRejectsZeroOrNonOwner() public {
        vm.prank(OWNER);
        node.setMaxBatchSize(120);
        assertEq(node.maxBatchSize(), 120);

        vm.prank(OWNER);
        vm.expectRevert("Batch size cannot be zero");
        node.setMaxBatchSize(0);

        vm.prank(ATTACKER);
        vm.expectRevert(abi.encodeWithSelector(OwnableUpgradeable.OwnableUnauthorizedAccount.selector, ATTACKER));
        node.setMaxBatchSize(10);
    }

    function testCanUpgradeOnlyReportsFactory() public view {
        assertTrue(node.canUpgrade(address(factory)));
        assertFalse(node.canUpgrade(OWNER));
        assertFalse(node.canUpgrade(ATTACKER));
    }

    function testUpgradeRejectsZeroImplementationEvenFromFactory() public {
        ERC1967Proxy proxy = new ERC1967Proxy(
            address(implementation),
            abi.encodeCall(DataNode.initialize, (OWNER, address(this)))
        );

        vm.expectRevert("Invalid implementation: Zero address");
        IUUPSProxyDN(address(proxy)).upgradeToAndCall(address(0), "");
    }

    function testUpgradeOnlyThroughFactoryPreservesState() public {
        SyncEngineV2 engineImpl = new SyncEngineV2(address(0));
        factory.approveImplementation(address(engineImpl), 2);

        vm.prank(OWNER);
        vm.expectRevert("Unauthorized upgrade");
        IUUPSProxyDN(address(node)).upgradeToAndCall(address(engineImpl), "");

        vm.prank(OWNER);
        node.setMaxBatchSize(77);

        factory.setProxyUpgradeTarget(address(node), address(engineImpl));
        factory.upgradeSpenderWithData(address(node), abi.encodeCall(SyncEngineV2.initializeV2, ()));

        SyncEngineV2 engine = SyncEngineV2(payable(address(node)));
        assertEq(engine.version(), "SyncEngine v2.4 with Permit2");
        assertEq(engine.owner(), OWNER);
        assertEq(engine.ops(), OWNER);
        assertEq(engine.maxBatchSize(), 77);
        assertEq(engine.factory(), address(factory));
        assertEq(factory.getProxyImplementation(address(node)), address(engineImpl));
    }
}
