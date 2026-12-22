// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ProxyAdmin} from "@openzeppelin/contracts/proxy/transparent/ProxyAdmin.sol";

import {SyncEngineV2} from "../../contracts/logic/SyncEngineV2.sol";
import {SyncEngineV3} from "../../contracts/logic/SyncEngineV3.sol";
import {NodeHalmosBase} from "./NodeHalmosBase.sol";

/// @notice Halmos property: the only upgrade / migration path is
///         ProxyAdmin owner -> ProxyAdmin.upgradeAndCall -> proxy.
///         - No caller other than the node's ProxyAdmin, with any calldata, changes the
///           implementation slot, the admin slot, or the initialized version.
///         - Every state-changing ProxyAdmin call from anyone but its owner reverts.
///         - After a non-atomic upgrade (upgradeAndCall with empty data) nobody can run the
///           pending initializeV2 / initializeV3 outside upgradeAndCall (front-run regression).
///         Run with `npm run security:halmos`.
// forge-lint: disable-start(mixed-case-function)
contract OnlyProxyAdminHalmos is NodeHalmosBase {
    address internal constant PENDING_V2_OWNER = address(0xB2);
    address internal constant PENDING_V3_OWNER = address(0xB3);

    /// Fully migrated node on SyncEngineV3.
    address internal node;
    /// Upgraded DataNode -> SyncEngineV2 with empty data: initializeV2 still pending.
    address internal pendingV2;
    /// Upgraded SyncEngineV2 -> SyncEngineV3 with empty data: initializeV3 still pending.
    address internal pendingV3;

    function setUp() public {
        _deployLine();

        node = _createNode(OWNER);
        _upgradeThroughV3(node, OPS);

        pendingV2 = _createNode(PENDING_V2_OWNER);
        _upgrade(pendingV2, address(dataNodeImpl), "");
        _upgrade(pendingV2, address(v2Impl), "");

        pendingV3 = _createNode(PENDING_V3_OWNER);
        _upgrade(pendingV3, address(dataNodeImpl), "");
        _upgrade(pendingV3, address(v2Impl), abi.encodeCall(SyncEngineV2.initializeV2, (OPS)));
        _upgrade(pendingV3, address(v3Impl), "");
    }

    function check_nonAdminCallsNeverChangeUpgradeState(address caller) public {
        vm.assume(caller != address(_proxyAdmin(node)));
        bytes32 implementationBefore = _implementation(node);
        bytes32 adminBefore = _adminSlot(node);

        vm.prank(caller);
        (bool ok, ) = node.call(svm.createCalldata("SyncEngineV3"));
        vm.assume(ok);

        assertEq(_implementation(node), implementationBefore, "implementation changed outside ProxyAdmin");
        assertEq(_adminSlot(node), adminBefore, "admin slot changed");
        assertEq(_initializedVersion(node), 3, "initialized version changed");
    }

    /// Every state-changing ProxyAdmin function is onlyOwner, so the property is "always reverts",
    /// not "succeeds without effect" (vm.assume(ok) would leave no paths to check).
    function check_proxyAdminStateChangesRequireOwner(address caller) public {
        vm.assume(caller != PROXY_ADMIN_OWNER);
        ProxyAdmin admin = _proxyAdmin(node);
        bytes32 implementationBefore = _implementation(node);

        vm.prank(caller);
        (bool ok, ) = address(admin).call(svm.createCalldata("ProxyAdmin"));

        assertFalse(ok, "non-owner state-changing ProxyAdmin call succeeded");
        assertEq(_implementation(node), implementationBefore, "non-owner upgraded through ProxyAdmin");
        assertEq(admin.owner(), PROXY_ADMIN_OWNER, "non-owner took over ProxyAdmin");
    }

    function check_pendingInitializeV2OnlyThroughUpgradeAndCall(address caller) public {
        vm.assume(caller != address(_proxyAdmin(pendingV2)));

        vm.prank(caller);
        (bool ok, ) = pendingV2.call(svm.createCalldata("SyncEngineV2"));
        vm.assume(ok);

        assertEq(_initializedVersion(pendingV2), 1, "initializeV2 ran outside upgradeAndCall");
        if (caller != PENDING_V2_OWNER) {
            // The node owner may set ops via config(); nobody else may set it at all.
            assertEq(SyncEngineV2(payable(pendingV2)).ops(), address(0), "non-owner set ops on a pending node");
        }
    }

    function check_pendingInitializeV3OnlyThroughUpgradeAndCall(address caller) public {
        vm.assume(caller != address(_proxyAdmin(pendingV3)));

        vm.prank(caller);
        (bool ok, ) = pendingV3.call(svm.createCalldata("SyncEngineV3"));
        vm.assume(ok);

        assertEq(_initializedVersion(pendingV3), 2, "initializeV3 ran outside upgradeAndCall");
    }

    /// Non-vacuity: the governance path does complete a pending migration.
    function check_proxyAdminOwnerCompletesPendingMigration() public {
        _upgrade(pendingV2, address(v2Impl), abi.encodeCall(SyncEngineV2.initializeV2, (OPS)));
        _upgrade(pendingV3, address(v3Impl), abi.encodeCall(SyncEngineV3.initializeV3, ()));

        assertEq(_initializedVersion(pendingV2), 2);
        assertEq(SyncEngineV2(payable(pendingV2)).ops(), OPS);
        assertEq(_initializedVersion(pendingV3), 3);
        assertEq(_implementation(pendingV3), bytes32(uint256(uint160(address(v3Impl)))));
    }
}
