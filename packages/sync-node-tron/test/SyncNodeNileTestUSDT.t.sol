// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

import {TestBase} from "./utils/TestBase.sol";
import {SyncNodeNileTestUSDT} from "../contracts/testnet/SyncNodeNileTestUSDT.sol";
import {SyncNodeMultiSigVault} from "../contracts/vault/SyncNodeMultiSigVault.sol";

contract SyncNodeNileTestUSDTTest is TestBase {
    address constant MINTER = address(0xD00D);
    address constant HOLDER = address(0x0BE7);
    address constant A = address(0xA001);
    address constant B = address(0xB002);
    address constant C = address(0xC003);
    address constant V = address(0x7777);
    address constant R1 = address(0x1001);
    address constant R2 = address(0x1002);
    address constant stranger = address(0x5157);
    bytes32 constant DOMAIN = keccak256("nile:test-fingerprint");
    uint256 constant T0 = 10 days;

    SyncNodeNileTestUSDT token;

    function setUp() public {
        vm.warp(T0);
        vm.prank(MINTER);
        token = new SyncNodeNileTestUSDT(HOLDER, 1_000_000_000);
    }

    function test_isLabelledAsATestTokenWithSixDecimals() public view {
        assertEq(token.name(), "SyncNode Nile TEST USDT (not real USDT)", "name");
        assertEq(token.symbol(), "TEST-USDT", "symbol");
        assertEq(token.decimals(), 6, "decimals");
        assertTrue(token.isTestToken(), "isTestToken");
        assertEq(token.minter(), MINTER, "minter is the deployer");
        assertEq(token.totalSupply(), 1_000_000_000, "initial supply");
        assertEq(token.balanceOf(HOLDER), 1_000_000_000, "initial holder");
    }

    function test_transferAndTransferFromReturnTrueAndMoveExactAmounts() public {
        vm.prank(HOLDER);
        assertTrue(token.transfer(R1, 10), "transfer returns true");
        assertEq(token.balanceOf(R1), 10, "recipient credited");

        vm.prank(HOLDER);
        assertTrue(token.approve(stranger, 25), "approve returns true");
        vm.prank(stranger);
        assertTrue(token.transferFrom(HOLDER, R2, 20), "transferFrom returns true");
        assertEq(token.balanceOf(R2), 20, "pulled");
        assertEq(token.allowance(HOLDER, stranger), 5, "allowance reduced");
    }

    function test_failuresRevertInsteadOfReturningFalse() public {
        vm.prank(R1);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeNileTestUSDT.InsufficientBalance.selector, 0, 1));
        token.transfer(R2, 1);

        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeNileTestUSDT.InsufficientAllowance.selector, 0, 1));
        token.transferFrom(HOLDER, R2, 1);

        vm.prank(HOLDER);
        vm.expectRevert(SyncNodeNileTestUSDT.ZeroAddress.selector);
        token.transfer(address(0), 1);
    }

    function test_onlyTheDeployerCanMint() public {
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(SyncNodeNileTestUSDT.NotMinter.selector, stranger));
        token.mint(stranger, 1);

        vm.prank(MINTER);
        token.mint(V, 500);
        assertEq(token.balanceOf(V), 500, "minted");
        assertEq(token.totalSupply(), 1_000_000_500, "supply grows");
    }

    function test_vaultCollectsAndSettlesWithTheTestToken() public {
        SyncNodeMultiSigVault vault = new SyncNodeMultiSigVault(address(token), [A, B, C], address(0x7777), DOMAIN, 10, 100_000_000);

        uint256 deadline = block.timestamp + 1 days;
        bytes memory args = abi.encode(V, HOLDER, uint256(100), uint256(300), T0 + 30 days, true);
        bytes32 h = vault.governanceActionHash(vault.ACTION_SET_COLLECTION_POLICY(), args, 1, deadline);
        vm.prank(A);
        vault.approveGovernance(h);
        vm.prank(B);
        vault.approveGovernance(h);
        vm.prank(A);
        vault.setCollectionPolicy(V, HOLDER, 100, 300, T0 + 30 days, true, 1, deadline);

        vm.prank(MINTER);
        token.mint(V, 250);
        vm.prank(HOLDER);
        vm.expectRevert(SyncNodeMultiSigVault.TokenCallFailed.selector);
        vault.collect("c0", V, 100);

        vm.prank(V);
        token.approve(address(vault), 250);
        vm.prank(HOLDER);
        vault.collect("c1", V, 100);
        assertEq(token.balanceOf(address(vault)), 100, "collected into C");

        address[] memory r = new address[](2);
        (r[0], r[1]) = (R1, R2);
        uint256[] memory a = new uint256[](2);
        (a[0], a[1]) = (40, 60);
        vm.prank(C);
        vault.proposeBatch("b1", r, a, block.timestamp + 1 days);
        vm.prank(A);
        vault.approveBatch("b1");
        vm.prank(C);
        vault.approveBatch("b1");
        vault.executeBatch("b1");
        assertEq(token.balanceOf(R1), 40, "R1 paid");
        assertEq(token.balanceOf(R2), 60, "R2 paid");
        assertEq(token.balanceOf(address(vault)), 0, "vault drained by the batch");
    }
}
