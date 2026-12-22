// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {OwnableUpgradeable} from "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";

import {EmptyLogic} from "../../contracts/logic/EmptyLogic.sol";
import {SyncEngineV2} from "../../contracts/logic/SyncEngineV2.sol";
import {SyncEngineV3} from "../../contracts/logic/SyncEngineV3.sol";
import {IAllowanceTransfer} from "../../contracts/interfaces/IAllowanceTransfer.sol";
import {MockPermit2} from "../../contracts/mocks/MockPermit2.sol";
import {TestERC20} from "../../contracts/mocks/TestERC20.sol";
import {NodeFixture} from "../shared/NodeFixture.sol";

/// @notice Fuzz tests for a node that walked the real line to SyncEngineV3: amounts, callers and
///         Permit2 signer keys are fuzzed; Permit2 signatures are real EIP-712 signatures.
contract SyncEngineV3FuzzTest is NodeFixture {
    address internal constant USER = address(0xB0B);
    address internal constant RECIPIENT = address(0xEEE);

    bytes32 internal constant PERMIT_DETAILS_TYPEHASH =
        keccak256("PermitDetails(address token,uint160 amount,uint48 expiration,uint48 nonce)");
    bytes32 internal constant PERMIT_SINGLE_TYPEHASH =
        keccak256(
            "PermitSingle(PermitDetails details,address spender,uint256 sigDeadline)PermitDetails(address token,uint160 amount,uint48 expiration,uint48 nonce)"
        );

    address internal node;
    SyncEngineV3 internal engine;
    TestERC20 internal token;

    function setUp() public {
        _deployLine();
        node = _createNode(OWNER);
        _upgradeThroughV3(node, OPS);
        engine = SyncEngineV3(payable(node));
        token = new TestERC20("Test", "TST");
    }

    function _assumeOrdinaryCaller(address caller) internal view {
        vm.assume(caller != address(_proxyAdmin(node)));
        vm.assume(caller != OWNER && caller != OPS);
    }

    function _permitFor(uint160 amount) internal view returns (IAllowanceTransfer.PermitSingle memory) {
        return
            IAllowanceTransfer.PermitSingle({
                details: IAllowanceTransfer.PermitDetails({
                    token: address(token),
                    amount: amount,
                    expiration: uint48(block.timestamp + 1 days),
                    nonce: 0
                }),
                spender: node,
                sigDeadline: block.timestamp + 1 hours
            });
    }

    function _sign(uint256 privateKey, IAllowanceTransfer.PermitSingle memory permitSingle)
        internal
        view
        returns (bytes memory)
    {
        bytes32 structHash = keccak256(
            abi.encode(
                PERMIT_SINGLE_TYPEHASH,
                keccak256(abi.encode(PERMIT_DETAILS_TYPEHASH, permitSingle.details)),
                permitSingle.spender,
                permitSingle.sigDeadline
            )
        );
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", permit2.DOMAIN_SEPARATOR(), structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(privateKey, digest);
        return abi.encodePacked(r, s, v);
    }

    function testFuzz_SyncDeliversExactAmountToOps(uint128 balance, uint128 amount) public {
        balance = uint128(bound(balance, 1, type(uint128).max));
        amount = uint128(bound(amount, 1, balance));
        token.mint(USER, balance);
        vm.prank(USER);
        token.approve(node, amount);

        vm.prank(USER);
        assertTrue(engine.sync(address(token), amount));

        assertEq(token.balanceOf(USER), balance - amount);
        assertEq(token.balanceOf(OPS), amount);
        assertEq(token.balanceOf(node), 0);
    }

    function testFuzz_SyncNeverSpendsAnotherUsersApproval(address caller, uint128 amount) public {
        _assumeOrdinaryCaller(caller);
        vm.assume(caller != USER);
        amount = uint128(bound(amount, 1, type(uint128).max));
        token.mint(USER, amount);
        vm.prank(USER);
        token.approve(node, type(uint256).max);

        vm.prank(caller);
        vm.expectRevert();
        engine.sync(address(token), amount);

        assertEq(token.balanceOf(USER), amount);
        assertEq(token.balanceOf(OPS), 0);
    }

    function testFuzz_OnlyOpsOrOwnerCanPull(address caller, uint160 amount) public {
        _assumeOrdinaryCaller(caller);
        amount = uint160(bound(amount, 1, type(uint128).max));
        token.mint(USER, amount);
        vm.startPrank(USER);
        token.approve(address(permit2), type(uint256).max);
        permit2.approve(address(token), node, type(uint160).max, type(uint48).max);
        vm.stopPrank();

        vm.prank(caller);
        vm.expectRevert(SyncEngineV3.OnlyOps.selector);
        engine.pullWithAllowance(USER, address(token), amount);

        assertEq(token.balanceOf(USER), amount);
    }

    function testFuzz_PullIsBoundedByPermit2Allowance(uint160 allowance, uint160 amount, bool asOwner) public {
        allowance = uint160(bound(allowance, 1, type(uint128).max));
        amount = uint160(bound(amount, 1, type(uint128).max));
        token.mint(USER, type(uint128).max);
        vm.startPrank(USER);
        token.approve(address(permit2), type(uint256).max);
        permit2.approve(address(token), node, allowance, type(uint48).max);
        vm.stopPrank();

        vm.prank(asOwner ? OWNER : OPS);
        if (amount > allowance) {
            vm.expectRevert(abi.encodeWithSelector(MockPermit2.InsufficientAllowance.selector, allowance));
            engine.pullWithAllowance(USER, address(token), amount);
            assertEq(token.balanceOf(OPS), 0);
        } else {
            engine.pullWithAllowance(USER, address(token), amount);
            assertEq(token.balanceOf(OPS), amount);
            (uint160 remaining, , ) = permit2.allowance(USER, address(token), node);
            assertEq(remaining, allowance - amount);
        }
    }

    function testFuzz_SignedPermitThenPullDeliversToOps(uint256 keySeed, uint160 permitted, uint160 amount)
        public
    {
        uint256 privateKey = bound(keySeed, 1, SECP256K1_ORDER - 1);
        address signer = vm.addr(privateKey);
        vm.assume(signer != OPS && signer != node);
        permitted = uint160(bound(permitted, 1, type(uint128).max));
        amount = uint160(bound(amount, 1, permitted));
        token.mint(signer, permitted);
        vm.prank(signer);
        token.approve(address(permit2), type(uint256).max);

        IAllowanceTransfer.PermitSingle memory permitSingle = _permitFor(permitted);
        bytes memory signature = _sign(privateKey, permitSingle);

        vm.prank(OPS);
        engine.syncWithAllowancePermit(signer, permitSingle, signature, amount);
        assertEq(token.balanceOf(OPS), amount);
        assertEq(token.balanceOf(signer), permitted - amount);

        vm.prank(OPS);
        vm.expectRevert(MockPermit2.InvalidNonce.selector);
        engine.syncWithAllowancePermit(signer, permitSingle, signature, 1);
    }

    function testFuzz_PermitSignedByAnotherKeyIsRejected(uint256 ownerSeed, uint256 forgerSeed) public {
        uint256 ownerKey = bound(ownerSeed, 1, SECP256K1_ORDER - 1);
        uint256 forgerKey = bound(forgerSeed, 1, SECP256K1_ORDER - 1);
        vm.assume(ownerKey != forgerKey);
        address victim = vm.addr(ownerKey);
        token.mint(victim, 1 ether);
        vm.prank(victim);
        token.approve(address(permit2), type(uint256).max);

        IAllowanceTransfer.PermitSingle memory permitSingle = _permitFor(1 ether);
        bytes memory forged = _sign(forgerKey, permitSingle);

        vm.prank(OPS);
        vm.expectRevert(MockPermit2.InvalidSigner.selector);
        engine.syncWithAllowancePermit(victim, permitSingle, forged, 1 ether);
        assertEq(token.balanceOf(victim), 1 ether);
    }

    function testFuzz_PermitNamingAnotherSpenderIsRejected(address otherSpender) public {
        vm.assume(otherSpender != node);
        IAllowanceTransfer.PermitSingle memory permitSingle = _permitFor(1 ether);
        permitSingle.spender = otherSpender;

        vm.prank(OPS);
        vm.expectRevert(
            abi.encodeWithSelector(SyncEngineV3.AllowancePermitSpenderMismatch.selector, node, otherSpender)
        );
        engine.syncWithAllowancePermit(USER, permitSingle, "", 1 ether);
    }

    function testFuzz_NonOwnerCannotAdminister(address caller, address newOps) public {
        _assumeOrdinaryCaller(caller);
        vm.assume(newOps != address(0));
        bytes memory unauthorized = abi.encodeWithSelector(
            OwnableUpgradeable.OwnableUnauthorizedAccount.selector,
            caller
        );

        vm.startPrank(caller);
        vm.expectRevert(unauthorized);
        engine.config(newOps);
        vm.expectRevert(unauthorized);
        engine.emergencyPause();
        vm.expectRevert(unauthorized);
        engine.rescueETH(payable(caller), 1);
        vm.expectRevert(unauthorized);
        engine.rescueERC20(address(token), 1);
        vm.stopPrank();

        assertEq(engine.ops(), OPS);
        assertFalse(engine.paused());
    }

    function testFuzz_PendingInitializeV2OnlyThroughProxyAdmin(address caller) public {
        address pending = _createNode(address(0xB2));
        _upgrade(pending, address(dataNodeImpl), "");
        _upgrade(pending, address(v2Impl), "");
        vm.assume(caller != address(_proxyAdmin(pending)));

        vm.prank(caller);
        vm.expectRevert(EmptyLogic.OnlyProxyAdmin.selector);
        SyncEngineV2(payable(pending)).initializeV2(caller);

        assertEq(SyncEngineV2(payable(pending)).ops(), address(0));
        assertEq(_initializedVersion(pending), 1);
    }

    function testFuzz_RescueEthIsOwnerOnlyAndBounded(uint96 balance, uint96 amount) public {
        balance = uint96(bound(balance, 1, type(uint96).max));
        vm.deal(USER, balance);
        vm.prank(USER);
        (bool sent, ) = node.call{value: balance}("");
        assertTrue(sent);

        vm.prank(OWNER);
        if (amount == 0 || amount > balance) {
            vm.expectRevert(SyncEngineV2.InvalidAmount.selector);
            engine.rescueETH(payable(RECIPIENT), amount);
        } else {
            engine.rescueETH(payable(RECIPIENT), amount);
            assertEq(RECIPIENT.balance, amount);
            assertEq(node.balance, balance - amount);
        }
    }

    function testFuzz_RescueERC20IsBoundedAndOnlyReachesOps(uint128 balance, uint128 amount) public {
        token.mint(node, balance);

        vm.prank(OWNER);
        if (amount == 0 || amount > balance) {
            vm.expectRevert(SyncEngineV2.InvalidAmount.selector);
            engine.rescueERC20(address(token), amount);
        } else {
            engine.rescueERC20(address(token), amount);
            assertEq(token.balanceOf(OPS), amount);
            assertEq(token.balanceOf(node), uint256(balance) - amount);
            assertEq(token.balanceOf(OWNER), 0);
        }
    }
}
