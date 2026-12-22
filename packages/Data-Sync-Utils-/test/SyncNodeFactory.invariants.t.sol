// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

import {Test} from "forge-std/Test.sol";
import {StdInvariant} from "forge-std/StdInvariant.sol";
import {Vm} from "forge-std/Vm.sol";
import {SyncEngineV2} from "../contracts/logic/SyncEngineV2.sol";
import {SyncNodeFactory} from "../contracts/factory/SyncNodeFactory.sol";

contract FactoryHandler {
    /// forge-lint: disable-next-item(screaming-snake-case-const)
    Vm internal constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));

    /// forge-lint: disable-next-item(screaming-snake-case-immutable)
    SyncNodeFactory public immutable factory;
    address[] public proxies;

    constructor(SyncNodeFactory factory_) {
        factory = factory_;
    }

    function create(uint256 ownerSeed) external {
        if (proxies.length >= 8) return;
        address owner = address(uint160(uint256(keccak256(abi.encode(ownerSeed, proxies.length)))));
        if (owner == address(0)) owner = address(1);
        proxies.push(factory.createSpender(owner));
    }

    function transfer(uint256 proxySeed, uint256 ownerSeed) external {
        if (proxies.length == 0) return;
        address proxy = proxies[proxySeed % proxies.length];
        SyncEngineV2 engine = SyncEngineV2(payable(proxy));
        address newOwner = address(uint160(uint256(keccak256(abi.encode(ownerSeed)))));
        if (newOwner == address(0)) newOwner = address(1);

        vm.prank(engine.ops());
        engine.transferOps(newOwner);
    }

    function proxyCount() external view returns (uint256) {
        return proxies.length;
    }
}

contract SyncNodeFactoryInvariantTest is StdInvariant, Test {
    SyncNodeFactory internal factory;
    FactoryHandler internal handler;

    function setUp() public {
        SyncEngineV2 implementation = new SyncEngineV2(address(0));
        factory = new SyncNodeFactory(address(implementation), address(this), address(this));
        handler = new FactoryHandler(factory);
        factory.grantRole(factory.ADMIN_ROLE(), address(handler));

        targetContract(address(handler));
    }

    function invariantEveryTrackedProxyRemainsRegisteredAndOwned() public view {
        uint256 count = handler.proxyCount();
        assertEq(factory.getSpenderCount(), count);

        for (uint256 i; i < count; ++i) {
            address proxy = handler.proxies(i);
            address owner = factory.proxyToOps(proxy);
            assertTrue(factory.isRegistered(proxy));
            assertTrue(factory.isOpsOfProxy(owner, proxy));
            assertEq(SyncEngineV2(payable(proxy)).ops(), owner);
            assertTrue(_contains(factory.getOpsSpenders(owner), proxy));
        }
    }

    function invariantFactoryNeverRegistersZeroAddress() public view {
        address[] memory all = factory.getAllSpenders();
        for (uint256 i; i < all.length; ++i) {
            assertTrue(all[i] != address(0));
        }
    }

    function _contains(address[] memory values, address needle) internal pure returns (bool) {
        for (uint256 i; i < values.length; ++i) {
            if (values[i] == needle) return true;
        }
        return false;
    }
}

contract SyncNodeFactoryOwnerMappingTest is Test {
    SyncNodeFactory internal factory;

    function setUp() public {
        SyncEngineV2 implementation = new SyncEngineV2(address(0));
        factory = new SyncNodeFactory(address(implementation), address(this), address(this));
    }

    function testOwnerMappingsFollowOpsTransfer() public {
        address oldOwner = address(0xA11CE);
        address newOwner = address(0xB0B);
        address proxy = factory.createSpender(oldOwner);

        vm.prank(oldOwner);
        SyncEngineV2(payable(proxy)).transferOps(newOwner);

        assertEq(factory.proxyToOps(proxy), newOwner);
        assertEq(factory.userToSpender(oldOwner), address(0));
        assertEq(factory.userToSpender(newOwner), proxy);
        assertFalse(factory.isOpsOfProxy(oldOwner, proxy));
        assertTrue(factory.isOpsOfProxy(newOwner, proxy));
        assertEq(factory.getOpsSpenders(oldOwner).length, 0);
        assertEq(factory.getOpsSpenders(newOwner).length, 1);
    }

    function testMovingOneProxyPreservesLegacyMappingForRemainingProxy() public {
        address oldOwner = address(0xA11CE);
        address newOwner = address(0xB0B);
        address first = factory.createSpender(oldOwner);
        address remaining = factory.createSpender(oldOwner);
        assertEq(factory.userToSpender(oldOwner), remaining);

        vm.prank(oldOwner);
        SyncEngineV2(payable(first)).transferOps(newOwner);

        assertTrue(factory.isOpsOfProxy(oldOwner, remaining));
        assertEq(factory.getOpsSpenders(oldOwner).length, 1);
        assertEq(factory.userToSpender(oldOwner), remaining);
    }

    function testFuzzOwnerMappingsFollowOpsTransfer(address oldOwner, address newOwner) public {
        vm.assume(oldOwner != address(0));
        vm.assume(newOwner != address(0));
        vm.assume(oldOwner != newOwner);
        address proxy = factory.createSpender(oldOwner);

        vm.prank(oldOwner);
        SyncEngineV2(payable(proxy)).transferOps(newOwner);

        assertEq(factory.proxyToOps(proxy), newOwner);
        assertEq(factory.userToSpender(newOwner), proxy);
        assertTrue(factory.isOpsOfProxy(newOwner, proxy));
    }
}
