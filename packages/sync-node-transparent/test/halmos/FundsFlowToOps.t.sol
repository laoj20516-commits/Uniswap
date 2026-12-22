// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {SyncEngineV3} from "../../contracts/logic/SyncEngineV3.sol";
import {TestERC20} from "../../contracts/mocks/TestERC20.sol";
import {NodeHalmosBase} from "./NodeHalmosBase.sol";

/// @notice Halmos property: on a SyncEngineV3 node (which inherits every V2 entry point), whoever
///         calls it with whatever function and arguments, tokens leave a user who approved the
///         node (directly or through Permit2) only towards `ops`, only when the caller is the
///         user, ops, or the node owner; tokens held by the node itself leave only towards `ops`
///         and only when the caller is the owner (rescueERC20); no third party ever gains or
///         loses tokens. Run with `npm run security:halmos`.
// forge-lint: disable-start(mixed-case-function)
contract FundsFlowToOpsHalmos is NodeHalmosBase {
    address internal constant USER = address(0xB0B);

    address internal node;
    SyncEngineV3 internal engine;
    TestERC20 internal token;

    function setUp() public {
        _deployLine();
        node = _createNode(OWNER);
        _upgradeThroughV3(node, OPS);
        engine = SyncEngineV3(payable(node));
        token = new TestERC20("Test", "TEST");
    }

    function _fundUserAndNode() internal {
        uint256 userBalance = svm.createUint256("userBalance");
        uint256 nodeBalance = svm.createUint256("nodeBalance");
        vm.assume(userBalance <= type(uint128).max && nodeBalance <= type(uint128).max);
        token.mint(USER, userBalance);
        token.mint(node, nodeBalance);

        vm.startPrank(USER);
        token.approve(node, svm.createUint256("nodeAllowance"));
        token.approve(address(permit2), type(uint256).max);
        permit2.approve(
            address(token),
            node,
            uint160(svm.createUint(160, "permit2Allowance")),
            uint48(svm.createUint(48, "permit2Expiration"))
        );
        vm.stopPrank();
    }

    function check_anyCallMovesUserFundsOnlyToOps(address caller, address other) public {
        _fundUserAndNode();
        // The ProxyAdmin can only reach upgradeToAndCall (covered by OnlyProxyAdminHalmos).
        vm.assume(caller != address(_proxyAdmin(node)));
        vm.assume(other != USER && other != OPS && other != node);

        uint256 userBefore = token.balanceOf(USER);
        uint256 opsBefore = token.balanceOf(OPS);
        uint256 otherBefore = token.balanceOf(other);
        uint256 nodeBefore = token.balanceOf(node);

        vm.prank(caller);
        (bool ok, ) = node.call(svm.createCalldata("SyncEngineV3"));
        vm.assume(ok);

        uint256 userAfter = token.balanceOf(USER);
        uint256 nodeAfter = token.balanceOf(node);
        assertLe(userAfter, userBefore, "user gained tokens");
        assertLe(nodeAfter, nodeBefore, "node gained tokens");
        if (userAfter < userBefore) {
            assertTrue(caller == USER || caller == OPS || caller == OWNER, "unauthorized caller moved user funds");
            assertEq(engine.ops(), OPS, "ops changed in a call that moved user funds");
        }
        if (nodeAfter < nodeBefore) {
            assertEq(caller, OWNER, "non-owner moved node-held funds");
            assertEq(engine.ops(), OPS, "ops changed in a call that moved node-held funds");
        }
        assertEq(
            token.balanceOf(OPS) - opsBefore,
            (userBefore - userAfter) + (nodeBefore - nodeAfter),
            "moved funds not fully delivered to ops"
        );
        assertEq(token.balanceOf(other), otherBefore, "third party balance changed");
    }

    /// Non-vacuity: the owner really can move node-held tokens, and only to ops.
    function check_rescueERC20DeliversNodeBalanceToOps(uint256 amount) public {
        _fundUserAndNode();
        uint256 nodeBefore = token.balanceOf(node);
        uint256 opsBefore = token.balanceOf(OPS);

        vm.prank(OWNER);
        engine.rescueERC20(address(token), amount);

        assertEq(token.balanceOf(node), nodeBefore - amount);
        assertEq(token.balanceOf(OPS), opsBefore + amount);
    }

    /// Non-vacuity: the direct-approval path really moves funds to ops.
    function check_syncDeliversExactAmountToOps(uint256 amount) public {
        _fundUserAndNode();
        uint256 userBefore = token.balanceOf(USER);
        uint256 opsBefore = token.balanceOf(OPS);

        vm.prank(USER);
        engine.sync(address(token), amount);

        assertEq(token.balanceOf(USER), userBefore - amount);
        assertEq(token.balanceOf(OPS), opsBefore + amount);
    }

    /// Non-vacuity: the Permit2 allowance path really moves funds to ops.
    function check_pullWithAllowanceDeliversExactAmountToOps(uint160 amount) public {
        _fundUserAndNode();
        uint256 userBefore = token.balanceOf(USER);
        uint256 opsBefore = token.balanceOf(OPS);

        vm.prank(OPS);
        engine.pullWithAllowance(USER, address(token), amount);

        assertEq(token.balanceOf(USER), userBefore - amount);
        assertEq(token.balanceOf(OPS), opsBefore + amount);
    }
}
