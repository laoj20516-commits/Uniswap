// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

import {Test} from "forge-std/Test.sol";
import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {EmptyLogic} from "../contracts/logic/EmptyLogic.sol";
import {SyncEngineV2} from "../contracts/logic/SyncEngineV2.sol";
import {SyncNodeFactory} from "../contracts/factory/SyncNodeFactory.sol";

interface IUUPSProxy {
    function upgradeToAndCall(address implementation, bytes calldata data) external payable;
}

contract WrongUUIDImplementation {
    /// forge-lint: disable-next-item(mixed-case-function)
    function proxiableUUID() external pure returns (bytes32) {
        // Intentionally not ERC-1967 impl slot; constant avoids forge asm-keccak256 note.
        return bytes32(uint256(1));
    }
}

contract UpgradeTest is Test {
    address internal constant ALICE = address(0xA11CE);
    address internal constant ATTACKER = address(0xBAD);

    EmptyLogic internal emptyLogic;
    SyncEngineV2 internal engineImplementation;
    SyncNodeFactory internal factory;

    function setUp() public {
        emptyLogic = new EmptyLogic();
        engineImplementation = new SyncEngineV2(address(0));
        factory = new SyncNodeFactory(address(emptyLogic), address(this), address(this));
    }

    function testProxyIsInitializedExactlyOnce() public {
        address proxy = factory.createSpender(ALICE);

        assertEq(EmptyLogic(payable(proxy)).owner(), ALICE);
        assertEq(EmptyLogic(payable(proxy)).ops(), ALICE);
        assertEq(EmptyLogic(payable(proxy)).factory(), address(factory));
        assertEq(EmptyLogic(payable(proxy)).maxBatchSize(), 50);

        vm.expectRevert();
        EmptyLogic(payable(proxy)).initialize(ATTACKER, address(factory));

        vm.expectRevert();
        emptyLogic.initialize(ATTACKER, address(factory));
    }

    function testEmptyLogicRejectsZeroFactory() public {
        vm.expectRevert("Factory=0");
        new ERC1967Proxy(address(emptyLogic), abi.encodeCall(EmptyLogic.initialize, (ALICE, address(0))));
    }

    function testEmptyLogicRejectsZeroOwner() public {
        vm.expectRevert("Owner=0");
        new ERC1967Proxy(address(emptyLogic), abi.encodeCall(EmptyLogic.initialize, (address(0), address(factory))));
    }

    function testUpgradePreservesInitializedState() public {
        address proxy = factory.createSpender(ALICE);
        factory.approveImplementation(address(engineImplementation), 2);
        factory.setImplementationTemplate(address(engineImplementation));
        factory.upgradeSpender(proxy);

        SyncEngineV2 engine = SyncEngineV2(payable(proxy));
        assertEq(engine.owner(), ALICE);
        assertEq(engine.ops(), ALICE);
        assertEq(engine.factory(), address(factory));
        assertEq(engine.maxBatchSize(), 50);
        assertEq(engine.version(), "SyncEngine v2.4 with Permit2");
    }

    function testUnauthorizedFactoryAndDirectUpgradeAreRejected() public {
        address proxy = factory.createSpender(ALICE);

        vm.startPrank(ATTACKER);
        vm.expectRevert();
        factory.setImplementationTemplate(address(engineImplementation));
        vm.expectRevert();
        factory.upgradeSpender(proxy);
        vm.expectRevert();
        IUUPSProxy(proxy).upgradeToAndCall(address(engineImplementation), "");
        vm.stopPrank();

        assertEq(EmptyLogic(payable(proxy)).version(), "EmptyLogic v1.3-RG-Layout");
    }

    function testWrongUUIDMaliciousImplementationIsRejected() public {
        WrongUUIDImplementation malicious = new WrongUUIDImplementation();

        // approve runs UUID check before marking approved
        vm.expectRevert("Implementation is not UUPS compatible");
        factory.approveImplementation(address(malicious), 2);

        // setImplementationTemplate rejects unapproved targets first
        vm.expectRevert(
            abi.encodeWithSelector(
                SyncNodeFactory.ImplementationNotApproved.selector,
                address(malicious)
            )
        );
        factory.setImplementationTemplate(address(malicious));
        assertEq(factory.implementationTemplate(), address(emptyLogic));
    }

    function testTimelockAdminActionCannotExecuteBeforeDelay() public {
        uint256 delay = 2 days;
        address[] memory proposers = new address[](1);
        address[] memory executors = new address[](1);
        proposers[0] = address(this);
        executors[0] = address(this);
        TimelockController timelock = new TimelockController(delay, proposers, executors, address(this));
        factory.grantRole(factory.ADMIN_ROLE(), address(timelock));

        bytes memory data = abi.encodeCall(SyncNodeFactory.updateBatchLimit, (uint96(7)));
        bytes32 salt = keccak256("factory batch limit");
        timelock.schedule(address(factory), 0, data, bytes32(0), salt, delay);

        vm.expectRevert();
        timelock.execute(address(factory), 0, data, bytes32(0), salt);

        vm.warp(block.timestamp + delay);
        timelock.execute(address(factory), 0, data, bytes32(0), salt);
        assertEq(factory.batchUpgradeLimit(), 7);
    }
}
