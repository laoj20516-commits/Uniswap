// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

import {Test} from "forge-std/Test.sol";
import {SymTest} from "halmos-cheatcodes/SymTest.sol";
import {SyncEngineV2} from "../../contracts/logic/SyncEngineV2.sol";
import {SyncNodeFactory} from "../../contracts/factory/SyncNodeFactory.sol";
import {Permit2Mock} from "../../contracts/mocks/Permit2Mock.sol";
import {TestToken} from "../../contracts/mocks/TestToken.sol";

/// @notice Halmos property: whoever calls a SyncEngineV2 node, with whatever function and
///         arguments, tokens taken from a user who approved the node (directly or through
///         Permit2) arrive only at `ops`. Run with `yarn security:halmos`.
// forge-lint: disable-start(mixed-case-function)
contract FundsFlowToOpsHalmos is SymTest, Test {
    address internal constant OWNER = address(0xA11CE);
    address internal constant OPS = address(0x0B5);
    address internal constant USER = address(0xB0B);

    Permit2Mock internal permit2;
    SyncNodeFactory internal factory;
    SyncEngineV2 internal engine;
    TestToken internal token;

    function setUp() public {
        permit2 = new Permit2Mock();
        SyncEngineV2 implementation = new SyncEngineV2(address(permit2));
        factory = new SyncNodeFactory(address(implementation), address(this), address(this));
        engine = SyncEngineV2(payable(factory.createSpender(OWNER)));
        vm.prank(OWNER);
        engine.config(OPS);
        token = new TestToken("Test", "TEST");
    }

    function _fundUserAndNode() internal {
        uint256 userBalance = svm.createUint256("userBalance");
        uint256 nodeBalance = svm.createUint256("nodeBalance");
        vm.assume(userBalance <= type(uint128).max && nodeBalance <= type(uint128).max);
        token.mint(USER, userBalance);
        token.mint(address(engine), nodeBalance);

        vm.startPrank(USER);
        token.approve(address(engine), svm.createUint256("engineAllowance"));
        token.approve(address(permit2), type(uint256).max);
        vm.stopPrank();
        permit2.setAllowance(USER, address(engine), svm.createUint256("permit2Allowance"));
    }

    function check_anyCallSendsUserFundsOnlyToOps(address caller, address other) public {
        _fundUserAndNode();
        // The factory reaches nodes only through its role-gated upgrade path (OnlyFactoryUpgrades).
        vm.assume(caller != address(factory));
        vm.assume(other != USER && other != OPS && other != address(engine));

        uint256 userBefore = token.balanceOf(USER);
        uint256 opsBefore = token.balanceOf(OPS);
        uint256 otherBefore = token.balanceOf(other);
        uint256 nodeBefore = token.balanceOf(address(engine));

        vm.prank(caller);
        (bool ok,) = address(engine).call(svm.createCalldata("SyncEngineV2"));
        vm.assume(ok);

        uint256 userAfter = token.balanceOf(USER);
        uint256 nodeAfter = token.balanceOf(address(engine));
        if (userAfter < userBefore) {
            assertEq(engine.ops(), OPS, "ops changed in a call that moved user funds");
            assertEq(token.balanceOf(OPS) - opsBefore, userBefore - userAfter, "user funds not fully delivered to ops");
        }

        uint256 otherAfter = token.balanceOf(other);
        if (otherAfter > otherBefore) {
            // Only the owner's rescue path may pay a third party, and only out of the node's own balance.
            assertEq(caller, OWNER, "non-owner paid a third party");
            assertEq(otherAfter - otherBefore, nodeBefore - nodeAfter, "third party paid from user funds");
        }
        if (caller != OWNER) {
            assertGe(nodeAfter, nodeBefore, "non-owner drained the node balance");
        }
    }

    function check_syncByAnyCallerDeliversExactAmountToOps(address caller, uint256 amount) public {
        _fundUserAndNode();
        uint256 userBefore = token.balanceOf(USER);
        uint256 opsBefore = token.balanceOf(OPS);

        vm.prank(caller);
        engine.sync(address(token), USER, amount);

        assertEq(token.balanceOf(USER), userBefore - amount);
        assertEq(token.balanceOf(OPS), opsBefore + amount);
    }
}
