// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

import {TestBase, EvmCreate2SyncNodeFactory} from "./utils/TestBase.sol";
import {SyncNodeFactory} from "../contracts/factory/SyncNodeFactory.sol";
import {DataNode} from "../contracts/proxy/DataNode.sol";
import {SyncEngineV2} from "../contracts/logic/SyncEngineV2.sol";
import {TimelockController} from "@openzeppelin/tron-contracts/governance/TimelockController.sol";

/// @dev The governance account stands in for the TRON native 2/3 permission account: on chain it is a
///      single address whose transactions need two of three signatures before they are accepted.
contract GovernanceTimelockTest is TestBase {
    uint256 constant DELAY = 2 days;
    bytes32 constant IMPLEMENTATION_SLOT = 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;

    address constant governance = address(0x6060);
    address constant owner = address(0xA11CE);
    address constant stranger = address(0x5157);

    TimelockController timelock;
    EvmCreate2SyncNodeFactory factory;
    SyncEngineV2 v2Impl;

    function setUp() public {
        vm.warp(10 days);
        address permit2 = deployPermit2();
        DataNode dataNodeImpl = new DataNode(permit2);
        v2Impl = new SyncEngineV2(permit2);

        address[] memory members = new address[](1);
        members[0] = governance;
        timelock = new TimelockController(DELAY, members, members, address(0));
        factory = new EvmCreate2SyncNodeFactory(address(dataNodeImpl), address(timelock), address(timelock));
        factory.grantRole(factory.DEFAULT_ADMIN_ROLE(), address(timelock));
        factory.renounceRole(factory.DEFAULT_ADMIN_ROLE(), address(this));
    }

    function schedule(bytes memory data, bytes32 salt) internal returns (bytes32 id) {
        vm.prank(governance);
        timelock.schedule(address(factory), 0, data, bytes32(0), salt, DELAY);
        id = timelock.hashOperation(address(factory), 0, data, bytes32(0), salt);
    }

    function execute(bytes memory data, bytes32 salt) internal {
        vm.prank(governance);
        timelock.execute(address(factory), 0, data, bytes32(0), salt);
    }

    function governed(bytes memory data, bytes32 salt) internal {
        schedule(data, salt);
        vm.warp(block.timestamp + DELAY);
        execute(data, salt);
    }

    function test_deployerKeepsNoFactoryRole() public {
        assertTrue(!factory.hasRole(factory.DEFAULT_ADMIN_ROLE(), address(this)), "deployer admin renounced");
        vm.expectRevert(
            abi.encodeWithSignature(
                "AccessControlUnauthorizedAccount(address,bytes32)", address(this), factory.ADMIN_ROLE()
            )
        );
        factory.createSpender(owner);
    }

    function test_upgradeThroughTimelock_waitsForDelay() public {
        address predicted = factory.predictSpenderAddress(owner);
        governed(abi.encodeCall(SyncNodeFactory.createSpender, (owner)), bytes32("create"));
        assertTrue(factory.isRegistered(predicted), "created via timelock");

        governed(abi.encodeCall(SyncNodeFactory.approveImplementation, (address(v2Impl), 2)), bytes32("approve"));
        governed(abi.encodeCall(SyncNodeFactory.setImplementationTemplate, (address(v2Impl))), bytes32("template"));

        bytes memory upgrade = abi.encodeCall(
            SyncNodeFactory.upgradeSpenderWithData, (predicted, abi.encodeCall(SyncEngineV2.initializeV2, ()))
        );
        bytes32 id = schedule(upgrade, bytes32("upgrade"));

        vm.prank(governance);
        vm.expectRevert(
            abi.encodeWithSelector(
                TimelockController.TimelockUnexpectedOperationState.selector, id, bytes32(uint256(1) << 2)
            )
        );
        timelock.execute(address(factory), 0, upgrade, bytes32(0), bytes32("upgrade"));

        vm.warp(block.timestamp + DELAY);
        execute(upgrade, bytes32("upgrade"));
        assertEq(
            address(uint160(uint256(vm.load(predicted, IMPLEMENTATION_SLOT)))), address(v2Impl), "upgraded after delay"
        );
        assertEq(SyncEngineV2(payable(predicted)).ops(), owner, "state kept");
    }

    function test_onlyProposerCanSchedule() public {
        bytes memory data = abi.encodeCall(SyncNodeFactory.createSpender, (owner));
        bytes32 proposerRole = timelock.PROPOSER_ROLE();
        vm.prank(stranger);
        vm.expectRevert(
            abi.encodeWithSignature("AccessControlUnauthorizedAccount(address,bytes32)", stranger, proposerRole)
        );
        timelock.schedule(address(factory), 0, data, bytes32(0), bytes32(0), DELAY);
    }

    function test_scheduleRejectsDelayBelowMinimum() public {
        bytes memory data = abi.encodeCall(SyncNodeFactory.createSpender, (owner));
        vm.prank(governance);
        vm.expectRevert(abi.encodeWithSelector(TimelockController.TimelockInsufficientDelay.selector, DELAY - 1, DELAY));
        timelock.schedule(address(factory), 0, data, bytes32(0), bytes32(0), DELAY - 1);
    }
}
