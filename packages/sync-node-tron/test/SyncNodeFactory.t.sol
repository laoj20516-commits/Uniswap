// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

import {TestBase, EvmCreate2SyncNodeFactory, MockTRC20} from "./utils/TestBase.sol";
import {SyncNodeFactory} from "../contracts/factory/SyncNodeFactory.sol";
import {DataNode} from "../contracts/proxy/DataNode.sol";
import {SyncEngineV2} from "../contracts/logic/SyncEngineV2.sol";
import {SyncEngineV3} from "../contracts/logic/SyncEngineV3.sol";
import {TRC1967Proxy} from "@openzeppelin/tron-contracts/proxy/TRC1967/TRC1967Proxy.sol";
import {Initializable} from "@openzeppelin/tron-contracts/proxy/utils/Initializable.sol";

contract SyncNodeFactoryTest is TestBase {
    bytes32 constant IMPLEMENTATION_SLOT = 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;
    bytes32 constant INITIALIZABLE_STORAGE = 0xf0c57e16840df040f15088dc2f81fe391c3923bec73e23a9662efc9c229c6a00;

    address permit2;
    DataNode dataNodeImpl;
    SyncEngineV2 v2Impl;
    SyncEngineV3 v3Impl;
    EvmCreate2SyncNodeFactory factory;
    address constant owner = address(0xA11CE);
    address constant newOps = address(0x0B5);

    function setUp() public {
        permit2 = deployPermit2();
        dataNodeImpl = new DataNode(permit2);
        v2Impl = new SyncEngineV2(permit2);
        v3Impl = new SyncEngineV3(permit2);
        factory = new EvmCreate2SyncNodeFactory(address(dataNodeImpl), address(this), address(this));
    }

    function implementationOf(address proxy) internal view returns (address) {
        return address(uint160(uint256(vm.load(proxy, IMPLEMENTATION_SLOT))));
    }

    function initializedVersion(address proxy) internal view returns (uint64) {
        return uint64(uint256(vm.load(proxy, INITIALIZABLE_STORAGE)));
    }

    function tvmCreate2(address deployer, bytes32 salt, bytes memory initCode) internal pure returns (address) {
        return address(uint160(uint256(keccak256(abi.encodePacked(bytes1(0x41), deployer, salt, keccak256(initCode))))));
    }

    function evmCreate2(address deployer, bytes32 salt, bytes memory initCode) internal pure returns (address) {
        return address(uint160(uint256(keccak256(abi.encodePacked(bytes1(0xff), deployer, salt, keccak256(initCode))))));
    }

    function proxyInitCode(address impl, address nodeOwner, address deployer) internal pure returns (bytes memory) {
        bytes memory initData = abi.encodeWithSignature("initialize(address,address)", nodeOwner, deployer);
        return bytes.concat(type(TRC1967Proxy).creationCode, abi.encode(impl, initData));
    }

    function upgradeToV2(address spender) internal {
        factory.approveImplementation(address(v2Impl), 2);
        factory.setImplementationTemplate(address(v2Impl));
        factory.upgradeSpenderWithData(spender, abi.encodeCall(SyncEngineV2.initializeV2, ()));
    }

    function test_createSpender_deploysAtPredictedAddressAndInitializes() public {
        address predicted = factory.predictSpenderAddress(owner);
        address spender = factory.createSpender(owner);

        assertEq(spender, predicted, "predicted");
        assertTrue(factory.isRegistered(spender), "registered");
        assertEq(factory.getProxyOps(spender), owner, "ops index");
        assertEq(implementationOf(spender), address(dataNodeImpl), "impl slot");
        DataNode node = DataNode(spender);
        assertEq(node.owner(), owner, "owner");
        assertEq(node.ops(), owner, "ops");
        assertEq(node.factory(), address(factory), "factory");
        assertEq(node.permit2(), permit2, "permit2");
        assertEq(node.maxBatchSize(), 50, "batch");
        assertEq(node.version(), "DataNode v1.0-RG-Layout-TRON (SyncEngine v2.3 compatible)", "version");
        assertTrue(factory.predictSpenderAddress(owner) != spender, "nonce advances");
    }

    function test_tronFactory_predictsWithTip26Prefix() public {
        SyncNodeFactory tron = new SyncNodeFactory(address(dataNodeImpl), address(this), address(this));
        bytes32 salt = keccak256(abi.encode(owner, uint256(0)));
        bytes memory initCode = proxyInitCode(address(dataNodeImpl), owner, address(tron));

        address predicted = tron.predictSpenderAddress(owner);
        assertEq(predicted, tvmCreate2(address(tron), salt, initCode), "0x41 formula");
        assertTrue(predicted != evmCreate2(address(tron), salt, initCode), "differs from 0xff");
    }

    function test_tronFactory_revertsWhenDeployedAddressDiffersFromPrediction() public {
        SyncNodeFactory tron = new SyncNodeFactory(address(dataNodeImpl), address(this), address(this));
        bytes32 salt = keccak256(abi.encode(owner, uint256(0)));
        bytes memory initCode = proxyInitCode(address(dataNodeImpl), owner, address(tron));

        vm.expectRevert(
            abi.encodeWithSelector(
                SyncNodeFactory.SpenderAddressMismatch.selector,
                tvmCreate2(address(tron), salt, initCode),
                evmCreate2(address(tron), salt, initCode)
            )
        );
        tron.createSpender(owner);
        assertEq(tron.getSpenderCount(), 0, "nothing registered");
        assertEq(tron.spenderNonces(owner), 0, "nonce unchanged");
    }

    function test_upgrade_DataNodeToV2ToV3_preservesStateAndAdvancesInitializer() public {
        address spender = factory.createSpender(owner);
        vm.startPrank(owner);
        DataNode(spender).setOps(newOps);
        DataNode(spender).setMaxBatchSize(77);
        vm.stopPrank();
        assertEq(initializedVersion(spender), 1, "v1 initialized");

        upgradeToV2(spender);
        SyncEngineV2 v2 = SyncEngineV2(payable(spender));
        assertEq(implementationOf(spender), address(v2Impl), "impl v2");
        assertEq(v2.version(), "SyncEngine v2.4-TRON with Permit2", "v2 version");
        assertEq(initializedVersion(spender), 2, "v2 initialized");

        factory.approveImplementation(address(v3Impl), 3);
        factory.setImplementationTemplate(address(v3Impl));
        factory.upgradeSpenderWithData(spender, abi.encodeCall(SyncEngineV3.initializeV3, ()));
        SyncEngineV3 v3 = SyncEngineV3(payable(spender));
        assertEq(implementationOf(spender), address(v3Impl), "impl v3");
        assertEq(initializedVersion(spender), 3, "v3 initialized");
        assertEq(v3.ops(), newOps, "ops kept");
        assertEq(v3.maxBatchSize(), 77, "batch kept");
        assertEq(v3.owner(), owner, "owner kept");
        assertEq(v3.factory(), address(factory), "factory kept");
        assertEq(factory.getProxyImplementation(spender), address(v3Impl), "factory record");
    }

    function test_upgrade_rejectsDirectUpgradeByNodeOwner() public {
        address spender = factory.createSpender(owner);
        factory.approveImplementation(address(v2Impl), 2);
        vm.prank(owner);
        vm.expectRevert(err("Unauthorized upgrade"));
        DataNode(spender).upgradeToAndCall(address(v2Impl), "");
    }

    function test_upgrade_rejectsRevokedOrUnapprovedImplementation() public {
        address spender = factory.createSpender(owner);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeFactory.ImplementationNotApproved.selector, address(v2Impl)));
        factory.setProxyUpgradeTarget(spender, address(v2Impl));

        factory.revokeImplementation(address(dataNodeImpl));
        vm.expectRevert(abi.encodeWithSelector(SyncNodeFactory.ImplementationNotApproved.selector, address(dataNodeImpl)));
        factory.upgradeSpender(spender);
    }

    function test_approveImplementation_rejectsNonUupsAndVersionRollback() public {
        MockTRC20 notUups = new MockTRC20();
        vm.expectRevert(err("Implementation is not UUPS compatible"));
        factory.approveImplementation(address(notUups), 2);

        factory.approveImplementation(address(v2Impl), 2);
        vm.expectRevert(err("Version must increase"));
        factory.approveImplementation(address(v2Impl), 2);
    }

    function test_initializeV2_canOnlyBeAdvancedByFactory() public {
        address spender = factory.createSpender(owner);
        factory.approveImplementation(address(v2Impl), 2);
        factory.setImplementationTemplate(address(v2Impl));
        factory.upgradeSpender(spender);
        assertEq(initializedVersion(spender), 1, "empty data keeps v1");

        vm.prank(owner);
        vm.expectRevert(SyncEngineV2.Unauthorized.selector);
        SyncEngineV2(payable(spender)).initializeV2();

        factory.upgradeSpenderWithData(spender, abi.encodeCall(SyncEngineV2.initializeV2, ()));
        assertEq(initializedVersion(spender), 2, "factory completes");
    }

    function test_upgradeSpendersPage_walksAllNodesAndRejectsBadCursor() public {
        address a = factory.createSpender(owner);
        address b = factory.createSpender(owner);
        address c = factory.createSpender(newOps);
        factory.approveImplementation(address(v2Impl), 2);
        factory.setImplementationTemplate(address(v2Impl));
        bytes memory data = abi.encodeCall(SyncEngineV2.initializeV2, ());

        (uint256 next, uint256 processed) = factory.upgradeSpendersPage(0, 2, data);
        assertEq(next, 2, "next");
        assertEq(processed, 2, "processed");
        (next, processed) = factory.upgradeSpendersPage(2, 2, data);
        assertEq(next, 3, "end");
        assertEq(processed, 1, "last");
        assertEq(implementationOf(a), address(v2Impl), "a");
        assertEq(implementationOf(b), address(v2Impl), "b");
        assertEq(implementationOf(c), address(v2Impl), "c");

        vm.expectRevert(abi.encodeWithSelector(SyncNodeFactory.InvalidUpgradeCursor.selector, 4, 3));
        factory.upgradeSpendersPage(4, 1, data);
    }

    function test_syncOps_tracksOpsAndRejectsUnregisteredCaller() public {
        address spender = factory.createSpender(owner);
        vm.prank(owner);
        DataNode(spender).setOps(newOps);
        assertEq(factory.getProxyOps(spender), newOps, "ops moved");
        assertTrue(factory.isOpsOfProxy(newOps, spender), "index");
        assertEq(factory.latestSpenderByOps(owner), address(0), "old ops cleared");

        vm.expectRevert(err("Caller not registered proxy"));
        factory.syncOps(newOps, owner);
    }

    function test_implementations_cannotBeInitializedDirectly() public {
        vm.expectRevert(Initializable.InvalidInitialization.selector);
        dataNodeImpl.initialize(owner, address(factory));
        vm.expectRevert(Initializable.InvalidInitialization.selector);
        v3Impl.initialize(owner, address(factory));
    }

    function test_createSpender_requiresAdminRole() public {
        bytes32 adminRole = factory.ADMIN_ROLE();
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSignature("AccessControlUnauthorizedAccount(address,bytes32)", owner, adminRole));
        factory.createSpender(owner);
    }
}
