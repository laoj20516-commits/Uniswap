// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Test} from "forge-std/Test.sol";
import {BoundedSpender} from "../contracts/BoundedSpender.sol";
import {DeployBoundedSpender} from "../script/DeployBoundedSpender.s.sol";

/// @dev Drives `deploy(params)` directly: process env is shared by parallel Forge tests.
contract DeployBoundedSpenderScriptTest is Test {
    address constant PERMIT2 = 0x000000000022D473030F116dDEE9F6B43aC78BA3;
    uint256 constant SEPOLIA_CHAIN_ID = 11155111;

    address treasury = address(0x7ea5);
    address admin = address(0xA11CE);
    address relayer = address(0x0B07);

    DeployBoundedSpender script;

    function setUp() public {
        vm.etch(PERMIT2, vm.parseBytes(vm.readFile("test/fixtures/permit2.sepolia.runtime.hex")));
        script = new DeployBoundedSpender();
    }

    function _params(uint256 maxPerPull, uint256 maxPerDay, uint256 ttl)
        internal
        view
        returns (DeployBoundedSpender.DeployParams memory)
    {
        return DeployBoundedSpender.DeployParams({
            permit2: PERMIT2,
            treasury: treasury,
            admin: admin,
            operator: relayer,
            maxPerPull: maxPerPull,
            maxPerDay: maxPerDay,
            erc2612AuthorizationTtl: ttl
        });
    }

    function test_deploysWithConstructorOrderAndVerifiesState() public {
        vm.chainId(SEPOLIA_CHAIN_ID);
        BoundedSpender spender = script.deploy(_params(1e6, 5e6, 30 days));

        assertEq(address(spender.PERMIT2()), PERMIT2);
        assertEq(spender.TREASURY(), treasury);
        assertEq(spender.ADMIN(), admin);
        assertTrue(spender.operator(relayer));
        assertEq(spender.MAX_PER_PULL(), 1e6);
        assertEq(spender.MAX_PER_DAY(), 5e6);
        assertEq(spender.ERC2612_AUTHORIZATION_TTL(), 30 days);
    }

    function test_refusesNonSepoliaChain() public {
        vm.chainId(1);
        vm.expectRevert(bytes("Sepolia only"));
        script.deploy(_params(1e6, 5e6, 30 days));
    }

    function test_refusesLimitsAboveUint160OrInverted() public {
        vm.chainId(SEPOLIA_CHAIN_ID);
        vm.expectRevert(bytes("MAX_PER_PULL overflow"));
        script.deploy(_params(uint256(type(uint160).max) + 1 + 1e6, 5e6, 30 days));
        vm.expectRevert(bytes("MAX_PER_DAY overflow"));
        script.deploy(_params(1e6, uint256(type(uint160).max) + 1 + 5e6, 30 days));
        vm.expectRevert(bytes("invalid limits"));
        script.deploy(_params(5e6, 1e6, 30 days));
    }

    function test_refusesZeroOrOversizedTtl() public {
        vm.chainId(SEPOLIA_CHAIN_ID);
        vm.expectRevert(bytes("invalid TTL"));
        script.deploy(_params(1e6, 5e6, 0));
        // 2^48 + 1 day would truncate to 1 day without the guard.
        vm.expectRevert(bytes("invalid TTL"));
        script.deploy(_params(1e6, 5e6, uint256(type(uint48).max) + 1 + 1 days));
    }

    function test_refusesZeroAddresses() public {
        vm.chainId(SEPOLIA_CHAIN_ID);
        DeployBoundedSpender.DeployParams memory p = _params(1e6, 5e6, 30 days);
        p.admin = address(0);
        vm.expectRevert(bytes("zero address"));
        script.deploy(p);
    }
}
