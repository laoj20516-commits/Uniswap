// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {ProxyAdmin} from "@openzeppelin/contracts/proxy/transparent/ProxyAdmin.sol";
import {ITransparentUpgradeableProxy} from "@openzeppelin/contracts/proxy/transparent/TransparentUpgradeableProxy.sol";

import {EmptyLogic} from "../../contracts/logic/EmptyLogic.sol";
import {DataNode} from "../../contracts/proxy/DataNode.sol";
import {SyncEngineV2} from "../../contracts/logic/SyncEngineV2.sol";
import {SyncEngineV3} from "../../contracts/logic/SyncEngineV3.sol";
import {SyncNodeFactory} from "../../contracts/factory/SyncNodeFactory.sol";
import {MockPermit2} from "../../contracts/mocks/MockPermit2.sol";

/// @notice Shared concrete setup for the Foundry tests and Halmos proofs: the real strict upgrade
///         line EmptyLogic -> DataNode -> SyncEngineV2 -> SyncEngineV3 behind factory-created
///         TransparentUpgradeableProxies. PROXY_ADMIN_OWNER stands in for the Timelock.
abstract contract NodeFixture is Test {
    bytes32 internal constant IMPLEMENTATION_SLOT =
        0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;
    bytes32 internal constant ADMIN_SLOT = 0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103;
    bytes32 internal constant INITIALIZABLE_SLOT =
        0xf0c57e16840df040f15088dc2f81fe391c3923bec73e23a9662efc9c229c6a00;

    address internal constant FACTORY_ADMIN = address(0xFAC);
    address internal constant PROXY_ADMIN_OWNER = address(0x7171);
    address internal constant OWNER = address(0xA11CE);
    address internal constant OPS = address(0x0B5);

    MockPermit2 internal permit2;
    EmptyLogic internal emptyLogic;
    DataNode internal dataNodeImpl;
    SyncEngineV2 internal v2Impl;
    SyncEngineV3 internal v3Impl;
    SyncNodeFactory internal factory;

    function _deployLine() internal {
        permit2 = new MockPermit2();
        emptyLogic = new EmptyLogic();
        dataNodeImpl = new DataNode();
        v2Impl = new SyncEngineV2();
        v3Impl = new SyncEngineV3(address(permit2));
        factory = new SyncNodeFactory(address(emptyLogic), FACTORY_ADMIN, PROXY_ADMIN_OWNER);
    }

    function _createNode(address nodeOwner) internal returns (address node) {
        vm.prank(FACTORY_ADMIN);
        node = factory.createSpenderFor(nodeOwner);
    }

    function _proxyAdmin(address node) internal view returns (ProxyAdmin) {
        return ProxyAdmin(address(uint160(uint256(vm.load(node, ADMIN_SLOT)))));
    }

    function _upgrade(address node, address implementation, bytes memory data) internal {
        ProxyAdmin admin = _proxyAdmin(node);
        vm.prank(PROXY_ADMIN_OWNER);
        admin.upgradeAndCall(ITransparentUpgradeableProxy(node), implementation, data);
    }

    function _upgradeThroughV3(address node, address ops) internal {
        _upgrade(node, address(dataNodeImpl), "");
        _upgrade(node, address(v2Impl), abi.encodeCall(SyncEngineV2.initializeV2, (ops)));
        _upgrade(node, address(v3Impl), abi.encodeCall(SyncEngineV3.initializeV3, ()));
    }

    function _implementation(address node) internal view returns (bytes32) {
        return vm.load(node, IMPLEMENTATION_SLOT);
    }

    function _adminSlot(address node) internal view returns (bytes32) {
        return vm.load(node, ADMIN_SLOT);
    }

    /// @dev Lower 8 bytes of OZ's namespaced Initializable struct = `_initialized` (uint64).
    function _initializedVersion(address node) internal view returns (uint64) {
        return uint64(uint256(vm.load(node, INITIALIZABLE_SLOT)));
    }
}
