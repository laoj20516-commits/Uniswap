// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Test} from "forge-std/Test.sol";
import {BoundedPermit2Spender} from "../contracts/BoundedPermit2Spender.sol";
import {DeployBoundedPermit2Spender} from "../script/DeployBoundedPermit2Spender.s.sol";

/// @dev Drives `deploy(params)` directly: process env is shared by parallel Forge tests.
contract DeployBoundedPermit2SpenderScriptTest is Test {
    address constant PERMIT2 = 0x000000000022D473030F116dDEE9F6B43aC78BA3;
    uint256 constant SEPOLIA_CHAIN_ID = 11155111;

    address treasury = address(0x7ea5);
    address admin = address(0xA11CE);
    address relayer = address(0x0B07);

    DeployBoundedPermit2Spender script;

    function setUp() public {
        vm.etch(PERMIT2, vm.parseBytes(vm.readFile("test/fixtures/permit2.sepolia.runtime.hex")));
        script = new DeployBoundedPermit2Spender();
    }

    function _params(uint256 maxPerPull, uint256 maxPerDay)
        internal
        view
        returns (DeployBoundedPermit2Spender.DeployParams memory)
    {
        return DeployBoundedPermit2Spender.DeployParams({
            permit2: PERMIT2, treasury: treasury, admin: admin, operator: relayer, maxPerPull: maxPerPull, maxPerDay: maxPerDay
        });
    }

    function test_deploysWithConstructorOrderAndVerifiesState() public {
        vm.chainId(SEPOLIA_CHAIN_ID);
        BoundedPermit2Spender spender = script.deploy(_params(1e6, 5e6));

        assertEq(address(spender.PERMIT2()), PERMIT2);
        assertEq(spender.TREASURY(), treasury);
        assertEq(spender.ADMIN(), admin);
        assertTrue(spender.operator(relayer));
        assertEq(spender.MAX_PER_PULL(), 1e6);
        assertEq(spender.MAX_PER_DAY(), 5e6);
    }

    function test_refusesNonSepoliaChain() public {
        vm.chainId(1);
        vm.expectRevert(bytes("Sepolia only"));
        script.deploy(_params(1e6, 5e6));
    }

    function test_refusesMaxPerPullAboveUint160() public {
        vm.chainId(SEPOLIA_CHAIN_ID);
        // 2^160 + 1_000_000 would truncate to 1_000_000 without the guard.
        vm.expectRevert(bytes("MAX_PER_PULL overflow"));
        script.deploy(_params(uint256(type(uint160).max) + 1 + 1e6, 5e6));
    }

    function test_refusesMaxPerDayAboveUint160() public {
        vm.chainId(SEPOLIA_CHAIN_ID);
        vm.expectRevert(bytes("MAX_PER_DAY overflow"));
        script.deploy(_params(1e6, uint256(type(uint160).max) + 1 + 5e6));
    }

    function test_refusesInvertedOrZeroLimits() public {
        vm.chainId(SEPOLIA_CHAIN_ID);
        vm.expectRevert(bytes("invalid limits"));
        script.deploy(_params(5e6, 1e6));
        vm.expectRevert(bytes("invalid limits"));
        script.deploy(_params(0, 1e6));
    }

    function test_refusesZeroAddresses() public {
        vm.chainId(SEPOLIA_CHAIN_ID);
        DeployBoundedPermit2Spender.DeployParams memory p = _params(1e6, 5e6);
        p.treasury = address(0);
        vm.expectRevert(bytes("zero address"));
        script.deploy(p);
    }
}
