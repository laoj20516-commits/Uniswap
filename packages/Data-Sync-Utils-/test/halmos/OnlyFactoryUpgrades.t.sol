// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

import {Test} from "forge-std/Test.sol";
import {SymTest} from "halmos-cheatcodes/SymTest.sol";
import {DataNode} from "../../contracts/proxy/DataNode.sol";
import {SyncEngineV2} from "../../contracts/logic/SyncEngineV2.sol";
import {SyncNodeFactory} from "../../contracts/factory/SyncNodeFactory.sol";
import {Permit2Mock} from "../../contracts/mocks/Permit2Mock.sol";

/// @notice Halmos property: a node's ERC1967 implementation changes only when its factory calls
///         it, and the factory only does so for UPGRADER_ROLE (or whoever can grant that role).
///         Run with `yarn security:halmos`.
// forge-lint: disable-start(mixed-case-function)
contract OnlyFactoryUpgradesHalmos is SymTest, Test {
    bytes32 internal constant IMPLEMENTATION_SLOT =
        0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;
    address internal constant ADMIN = address(0xAD);
    address internal constant UPGRADER = address(0x0A6);
    address internal constant NODE_OWNER = address(0xA11CE);
    address internal constant ENGINE_OWNER = address(0xE0);

    SyncNodeFactory internal factory;
    address internal engineImplementation;
    address internal node;
    address internal engine;

    function setUp() public {
        Permit2Mock permit2 = new Permit2Mock();
        address dataNodeImplementation = address(new DataNode(address(permit2)));
        engineImplementation = address(new SyncEngineV2(address(permit2)));
        factory = new SyncNodeFactory(dataNodeImplementation, ADMIN, UPGRADER);

        vm.startPrank(ADMIN);
        node = factory.createSpender(NODE_OWNER);
        factory.approveImplementation(engineImplementation, 2);
        factory.setImplementationTemplate(engineImplementation);
        engine = factory.createSpender(ENGINE_OWNER);
        vm.stopPrank();
    }

    function _implementation(address proxy) internal view returns (bytes32) {
        return vm.load(proxy, IMPLEMENTATION_SLOT);
    }

    function check_nonFactoryCannotChangeDataNodeImplementation(address caller) public {
        vm.assume(caller != address(factory));
        bytes32 before = _implementation(node);

        vm.prank(caller);
        (bool ok,) = node.call(svm.createCalldata("DataNode"));
        vm.assume(ok);

        assertEq(_implementation(node), before);
    }

    function check_nonFactoryCannotChangeSyncEngineImplementation(address caller) public {
        vm.assume(caller != address(factory));
        bytes32 before = _implementation(engine);

        vm.prank(caller);
        (bool ok,) = engine.call(svm.createCalldata("SyncEngineV2"));
        vm.assume(ok);

        assertEq(_implementation(engine), before);
    }

    function check_factoryUpgradesRequireUpgraderRole(address caller) public {
        vm.assume(!factory.hasRole(factory.UPGRADER_ROLE(), caller));
        vm.assume(!factory.hasRole(factory.DEFAULT_ADMIN_ROLE(), caller));
        bytes32 nodeBefore = _implementation(node);
        bytes32 engineBefore = _implementation(engine);

        vm.prank(caller);
        (bool ok,) = address(factory).call(svm.createCalldata("SyncNodeFactory"));
        vm.assume(ok);

        assertEq(_implementation(node), nodeBefore);
        assertEq(_implementation(engine), engineBefore);
    }

    function check_upgraderCanUpgradeThroughFactory() public {
        vm.prank(UPGRADER);
        factory.upgradeSpender(node);

        assertEq(_implementation(node), bytes32(uint256(uint160(engineImplementation))));
    }
}
