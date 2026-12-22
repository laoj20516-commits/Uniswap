// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

import {Test} from "forge-std/Test.sol";
import {ERC20Helper} from "../contracts/utils/ERC20Helper.sol";
import {TestToken} from "../contracts/mocks/TestToken.sol";

contract ERC20HelperHarness {
    function transfer(address token, address to, uint256 amount) external returns (bool) {
        return ERC20Helper.safeTransfer(token, to, amount);
    }

    function transferFrom(address token, address from, address to, uint256 amount) external returns (bool) {
        return ERC20Helper.safeTransferFrom(token, from, to, amount);
    }

    function balanceOf(address token, address account) external view returns (uint256) {
        return ERC20Helper.safeBalanceOf(token, account);
    }

    function allowance(address token, address owner, address spender) external view returns (uint256) {
        return ERC20Helper.safeAllowance(token, owner, spender);
    }

    function maxSync(address token, address holder, address spender) external view returns (uint256) {
        return ERC20Helper.getMaxSyncAmount(token, holder, spender);
    }
}

contract NoReturnToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        return true;
    }

    function transfer(address to, uint256 amount) external {
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
    }

    function transferFrom(address from, address to, uint256 amount) external {
        allowance[from][msg.sender] -= amount;
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
    }
}

contract FalseReturnToken {
    function transfer(address, uint256) external pure returns (bool) {
        return false;
    }

    function transferFrom(address, address, uint256) external pure returns (bool) {
        return false;
    }
}

contract MalformedReturnToken {
    fallback() external {
        assembly {
            mstore(0, 1)
            return(31, 1)
        }
    }
}

contract ERC20HelperTest is Test {
    address internal constant HOLDER = address(0xA11CE);
    address internal constant RECIPIENT = address(0xB0B);

    ERC20HelperHarness internal harness;

    function setUp() public {
        harness = new ERC20HelperHarness();
    }

    function testStandardTokenTransferAndQueries() public {
        TestToken token = new TestToken("Standard", "STD");
        token.mint(address(harness), 7 ether);

        assertTrue(harness.transfer(address(token), RECIPIENT, 2 ether));
        assertEq(token.balanceOf(RECIPIENT), 2 ether);
        assertEq(harness.balanceOf(address(token), RECIPIENT), 2 ether);
    }

    function testNoReturnTokenTransferAndTransferFromSucceed() public {
        NoReturnToken token = new NoReturnToken();
        token.mint(address(harness), 4 ether);
        token.mint(HOLDER, 6 ether);
        vm.prank(HOLDER);
        token.approve(address(harness), 6 ether);

        assertTrue(harness.transfer(address(token), RECIPIENT, 1 ether));
        assertTrue(harness.transferFrom(address(token), HOLDER, RECIPIENT, 2 ether));
        assertEq(token.balanceOf(RECIPIENT), 3 ether);
        assertEq(harness.maxSync(address(token), HOLDER, address(harness)), 4 ether);
    }

    function testFalseReturnTokenTransferReverts() public {
        FalseReturnToken token = new FalseReturnToken();
        vm.expectRevert(
            abi.encodeWithSelector(
                ERC20Helper.ERC20TransferFailed.selector,
                address(token),
                address(0),
                RECIPIENT
            )
        );
        harness.transfer(address(token), RECIPIENT, 1);
    }

    function testFalseReturnTokenTransferFromReverts() public {
        FalseReturnToken token = new FalseReturnToken();
        vm.expectRevert(
            abi.encodeWithSelector(
                ERC20Helper.ERC20TransferFromFailed.selector,
                address(token),
                HOLDER,
                RECIPIENT
            )
        );
        harness.transferFrom(address(token), HOLDER, RECIPIENT, 1);
    }

    function testMalformedTransferReturnReverts() public {
        MalformedReturnToken token = new MalformedReturnToken();
        vm.expectRevert(
            abi.encodeWithSelector(
                ERC20Helper.ERC20TransferFailed.selector,
                address(token),
                address(0),
                RECIPIENT
            )
        );
        harness.transfer(address(token), RECIPIENT, 1);

        vm.expectRevert(
            abi.encodeWithSelector(
                ERC20Helper.ERC20TransferFromFailed.selector,
                address(token),
                HOLDER,
                RECIPIENT
            )
        );
        harness.transferFrom(address(token), HOLDER, RECIPIENT, 1);
    }

    function testMalformedBalanceAndAllowanceReturnRevert() public {
        MalformedReturnToken token = new MalformedReturnToken();

        vm.expectRevert(
            abi.encodeWithSelector(ERC20Helper.ERC20BalanceOfFailed.selector, address(token), HOLDER)
        );
        harness.balanceOf(address(token), HOLDER);

        vm.expectRevert(
            abi.encodeWithSelector(
                ERC20Helper.ERC20AllowanceFailed.selector,
                address(token),
                HOLDER,
                address(harness)
            )
        );
        harness.allowance(address(token), HOLDER, address(harness));
    }

    function testFuzzStandardTransferFromUsesExactAmount(uint128 rawBalance, uint128 rawAmount) public {
        uint256 balance = bound(uint256(rawBalance), 1, type(uint128).max);
        uint256 amount = bound(uint256(rawAmount), 0, balance);
        TestToken token = new TestToken("Standard", "STD");
        token.mint(HOLDER, balance);
        vm.prank(HOLDER);
        token.approve(address(harness), balance);

        assertTrue(harness.transferFrom(address(token), HOLDER, RECIPIENT, amount));
        assertEq(token.balanceOf(HOLDER), balance - amount);
        assertEq(token.balanceOf(RECIPIENT), amount);
    }

    function testFuzzMaxSyncReturnsMinimum(uint128 rawBalance, uint128 rawAllowance) public {
        uint256 balance = uint256(rawBalance);
        uint256 allowed = uint256(rawAllowance);
        TestToken token = new TestToken("Standard", "STD");
        token.mint(HOLDER, balance);
        vm.prank(HOLDER);
        token.approve(address(harness), allowed);

        assertEq(
            harness.maxSync(address(token), HOLDER, address(harness)),
            balance < allowed ? balance : allowed
        );
    }
}
