// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Test} from "forge-std/Test.sol";
import {E2EPermitToken} from "./mocks/E2EPermitToken.sol";

contract E2EPermitTokenTest is Test {
    address internal constant PERMIT2 = 0x000000000022D473030F116dDEE9F6B43aC78BA3;
    uint256 internal constant SECP256K1_N = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141;

    E2EPermitToken internal token;
    uint256 internal ownerKey = 0xA11CE;
    address internal owner;

    function setUp() public {
        vm.chainId(11155111);
        owner = vm.addr(ownerKey);
        token = new E2EPermitToken(address(this));
        token.mint(owner, 10_000_000);
    }

    function _sign(uint256 key, address spender, uint256 value, uint256 nonce, uint256 deadline)
        internal
        view
        returns (uint8 v, bytes32 r, bytes32 s)
    {
        bytes32 structHash = keccak256(abi.encode(token.PERMIT_TYPEHASH(), owner, spender, value, nonce, deadline));
        return vm.sign(key, keccak256(abi.encodePacked("\x19\x01", token.DOMAIN_SEPARATOR(), structHash)));
    }

    function test_domainSeparatorMatchesNameAndVersionOne() public view {
        bytes32 expected = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256("SyncNode E2E USD"),
                keccak256("1"),
                uint256(11155111),
                address(token)
            )
        );
        assertEq(token.DOMAIN_SEPARATOR(), expected);
        assertEq(token.decimals(), 6);
    }

    function test_permitSetsAllowanceAndBumpsNonce() public {
        uint256 deadline = block.timestamp + 30 minutes;
        (uint8 v, bytes32 r, bytes32 s) = _sign(ownerKey, PERMIT2, 5_000_000, 0, deadline);
        address relayer = makeAddr("relayer");
        vm.prank(relayer);
        token.permit(owner, PERMIT2, 5_000_000, deadline, v, r, s);
        assertEq(token.allowance(owner, PERMIT2), 5_000_000);
        assertEq(token.nonces(owner), 1);
    }

    function test_permitRejectsReplayExpiryWrongSignerAndHighS() public {
        uint256 deadline = block.timestamp + 30 minutes;
        (uint8 v, bytes32 r, bytes32 s) = _sign(ownerKey, PERMIT2, 1, 0, deadline);
        token.permit(owner, PERMIT2, 1, deadline, v, r, s);
        vm.expectRevert(E2EPermitToken.InvalidSignature.selector);
        token.permit(owner, PERMIT2, 1, deadline, v, r, s);

        (v, r, s) = _sign(ownerKey, PERMIT2, 1, 1, deadline);
        vm.warp(deadline + 1);
        vm.expectRevert(E2EPermitToken.PermitExpired.selector);
        token.permit(owner, PERMIT2, 1, deadline, v, r, s);

        deadline = block.timestamp + 30 minutes;
        (v, r, s) = _sign(0xB0B, PERMIT2, 1, 1, deadline);
        vm.expectRevert(E2EPermitToken.InvalidSignature.selector);
        token.permit(owner, PERMIT2, 1, deadline, v, r, s);

        (v, r, s) = _sign(ownerKey, PERMIT2, 1, 1, deadline);
        vm.expectRevert(E2EPermitToken.InvalidSignature.selector);
        token.permit(owner, PERMIT2, 1, deadline, v == 27 ? 28 : 27, r, bytes32(SECP256K1_N - uint256(s)));
    }

    function test_onlyMinterMints() public {
        vm.prank(makeAddr("stranger"));
        vm.expectRevert(E2EPermitToken.OnlyMinter.selector);
        token.mint(owner, 1);
    }

    function test_transferFromSpendsAllowance() public {
        vm.prank(owner);
        token.approve(address(this), 3);
        assertTrue(token.transferFrom(owner, address(1), 2));
        assertEq(token.allowance(owner, address(this)), 1);
        assertEq(token.balanceOf(address(1)), 2);
        vm.expectRevert(E2EPermitToken.InsufficientAllowance.selector);
        assertFalse(token.transferFrom(owner, address(1), 2));
    }
}
