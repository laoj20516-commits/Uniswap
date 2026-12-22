// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Test} from "forge-std/Test.sol";
import {E2EPlainToken} from "./mocks/E2EPlainToken.sol";

contract E2EPlainTokenTest is Test {
    E2EPlainToken internal token;
    address internal owner = makeAddr("owner");

    function setUp() public {
        token = new E2EPlainToken(address(this));
        token.mint(owner, 10_000_000);
    }

    function test_hasNoEip2612Surface() public {
        (bool okDomain,) = address(token).staticcall(abi.encodeWithSignature("DOMAIN_SEPARATOR()"));
        (bool okNonces,) = address(token).staticcall(abi.encodeWithSignature("nonces(address)", owner));
        (bool okPermit,) = address(token).call(
            abi.encodeWithSignature(
                "permit(address,address,uint256,uint256,uint8,bytes32,bytes32)",
                owner,
                address(this),
                1,
                block.timestamp,
                uint8(27),
                bytes32(0),
                bytes32(0)
            )
        );
        assertFalse(okDomain);
        assertFalse(okNonces);
        assertFalse(okPermit);
        assertEq(token.decimals(), 6);
    }

    function test_onlyMinterMints() public {
        vm.prank(makeAddr("stranger"));
        vm.expectRevert(E2EPlainToken.OnlyMinter.selector);
        token.mint(owner, 1);
    }

    function test_approveThenTransferFrom() public {
        vm.prank(owner);
        assertTrue(token.approve(address(this), 3));
        assertTrue(token.transferFrom(owner, address(1), 2));
        assertEq(token.allowance(owner, address(this)), 1);
        assertEq(token.balanceOf(address(1)), 2);
        vm.expectRevert(E2EPlainToken.InsufficientAllowance.selector);
        assertFalse(token.transferFrom(owner, address(1), 2));
    }
}
