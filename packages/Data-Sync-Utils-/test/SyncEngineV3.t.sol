// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

import {Test} from "forge-std/Test.sol";
import {PausableUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";
import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {IAllowanceTransfer} from "@uniswap/permit2/src/interfaces/IAllowanceTransfer.sol";
import {SyncEngineV2} from "../contracts/logic/SyncEngineV2.sol";
import {SyncEngineV3} from "../contracts/logic/SyncEngineV3.sol";
import {SyncNodeFactory} from "../contracts/factory/SyncNodeFactory.sol";
import {Permit2Mock} from "../contracts/mocks/Permit2Mock.sol";
import {TestToken} from "../contracts/mocks/TestToken.sol";
import {ReentrantToken} from "../contracts/mocks/ReentrancyMocks.sol";

contract SyncEngineV3Test is Test {
    address internal constant OWNER = address(0xA11CE);
    address internal constant HOLDER = address(0xB0B);
    address internal constant ATTACKER = address(0xBAD);
    uint160 internal constant UNLIMITED = type(uint160).max;
    /// @dev ERC-7201 slot of OpenZeppelin v5 Initializable; `_initialized` is the low 64 bits.
    bytes32 internal constant INITIALIZABLE_SLOT = 0xf0c57e16840df040f15088dc2f81fe391c3923bec73e23a9662efc9c229c6a00;

    event Sync(address indexed token, address indexed source, address indexed target, uint256 amount);

    Permit2Mock internal permit2;
    SyncNodeFactory internal factory;
    SyncEngineV3 internal engine;
    TestToken internal token;

    function setUp() public {
        vm.warp(10_000);
        permit2 = new Permit2Mock();
        SyncEngineV3 implementation = new SyncEngineV3(address(permit2));
        factory = new SyncNodeFactory(address(implementation), address(this), address(this));
        engine = SyncEngineV3(payable(factory.createSpender(OWNER)));

        token = new TestToken("Test", "TEST");
        token.mint(HOLDER, 100 ether);
        vm.prank(HOLDER);
        token.approve(address(permit2), type(uint256).max);
    }

    // ------------------------------------------------------------------
    // metadata and initialization
    // ------------------------------------------------------------------

    function testVersionReportsV3() public view {
        assertEq(engine.version(), "SyncEngine v3.1 with Permit2 AllowanceTransfer");
    }

    function testInitializeV3IsFactoryOnlyAndRunsOnce() public {
        vm.prank(ATTACKER);
        vm.expectRevert(SyncEngineV2.Unauthorized.selector);
        engine.initializeV3();

        vm.prank(OWNER);
        vm.expectRevert(SyncEngineV2.Unauthorized.selector);
        engine.initializeV3();

        vm.prank(address(factory));
        engine.initializeV3();
        assertEq(engine.reinitializerVersion(), 3);
        assertEq(uint64(uint256(vm.load(address(engine), INITIALIZABLE_SLOT))), engine.reinitializerVersion());

        vm.prank(address(factory));
        vm.expectRevert(Initializable.InvalidInitialization.selector);
        engine.initializeV3();
    }

    // ------------------------------------------------------------------
    // syncWithAllowancePermit
    // ------------------------------------------------------------------

    function testSyncWithAllowancePermitRegistersAndPullsToOps() public {
        IAllowanceTransfer.PermitSingle memory permitSingle = _permit(address(token), 5 ether, address(engine));

        vm.expectEmit(address(engine));
        emit Sync(address(token), HOLDER, OWNER, 3 ether);
        vm.prank(OWNER);
        assertTrue(engine.syncWithAllowancePermit(HOLDER, permitSingle, "", 3 ether));

        assertEq(token.balanceOf(OWNER), 3 ether);
        assertEq(token.balanceOf(HOLDER), 97 ether);
        (uint160 remaining,) = permit2.packedAllowance(HOLDER, address(token), address(engine));
        assertEq(remaining, 2 ether);
    }

    function testSyncWithAllowancePermitRejectsForeignSpender() public {
        IAllowanceTransfer.PermitSingle memory permitSingle = _permit(address(token), 5 ether, ATTACKER);

        vm.prank(OWNER);
        vm.expectRevert(
            abi.encodeWithSelector(SyncEngineV3.AllowancePermitSpenderMismatch.selector, address(engine), ATTACKER)
        );
        engine.syncWithAllowancePermit(HOLDER, permitSingle, "", 1 ether);
    }

    function testSyncWithAllowancePermitRejectsInvalidParams() public {
        IAllowanceTransfer.PermitSingle memory permitSingle = _permit(address(token), 5 ether, address(engine));

        vm.startPrank(OWNER);
        vm.expectRevert(SyncEngineV2.InvalidParams.selector);
        engine.syncWithAllowancePermit(HOLDER, permitSingle, "", 0);
        vm.expectRevert(SyncEngineV2.InvalidParams.selector);
        engine.syncWithAllowancePermit(address(0), permitSingle, "", 1 ether);

        permitSingle.details.token = address(0);
        vm.expectRevert(SyncEngineV2.InvalidParams.selector);
        engine.syncWithAllowancePermit(HOLDER, permitSingle, "", 1 ether);
        vm.stopPrank();
    }

    function testSyncWithAllowancePermitRestrictedToOps() public {
        IAllowanceTransfer.PermitSingle memory permitSingle = _permit(address(token), 5 ether, address(engine));

        vm.prank(ATTACKER);
        vm.expectRevert(SyncEngineV2.OnlyOps.selector);
        engine.syncWithAllowancePermit(HOLDER, permitSingle, "", 1 ether);
    }

    // ------------------------------------------------------------------
    // pullWithAllowance
    // ------------------------------------------------------------------

    function testPullWithAllowanceRepeatsWithinUnlimitedAllowance() public {
        _register(UNLIMITED, 1 ether);

        vm.startPrank(OWNER);
        engine.pullWithAllowance(HOLDER, address(token), 4 ether);
        engine.pullWithAllowance(HOLDER, address(token), 5 ether);
        vm.stopPrank();

        assertEq(token.balanceOf(OWNER), 10 ether);
        (uint160 remaining,) = permit2.packedAllowance(HOLDER, address(token), address(engine));
        assertEq(remaining, UNLIMITED);
    }

    function testPullWithAllowanceDecrementsFiniteAllowance() public {
        _register(5 ether, 3 ether);

        vm.startPrank(OWNER);
        vm.expectRevert(bytes("Insufficient allowance"));
        engine.pullWithAllowance(HOLDER, address(token), 3 ether);

        engine.pullWithAllowance(HOLDER, address(token), 2 ether);
        vm.stopPrank();

        assertEq(token.balanceOf(OWNER), 5 ether);
    }

    function testPullWithAllowanceRejectsAfterExpiration() public {
        _register(UNLIMITED, 1 ether);
        vm.warp(block.timestamp + 31 days);

        vm.prank(OWNER);
        vm.expectRevert(bytes("Allowance expired"));
        engine.pullWithAllowance(HOLDER, address(token), 1 ether);
    }

    function testPullWithAllowanceRejectsInvalidParamsAndNonOps() public {
        vm.startPrank(OWNER);
        vm.expectRevert(SyncEngineV2.InvalidParams.selector);
        engine.pullWithAllowance(HOLDER, address(token), 0);
        vm.expectRevert(SyncEngineV2.InvalidParams.selector);
        engine.pullWithAllowance(address(0), address(token), 1 ether);
        vm.expectRevert(SyncEngineV2.InvalidParams.selector);
        engine.pullWithAllowance(HOLDER, address(0), 1 ether);
        vm.stopPrank();

        vm.prank(ATTACKER);
        vm.expectRevert(SyncEngineV2.OnlyOps.selector);
        engine.pullWithAllowance(HOLDER, address(token), 1 ether);
    }

    // ------------------------------------------------------------------
    // pause and reentrancy
    // ------------------------------------------------------------------

    function testPauseBlocksAllowanceOperations() public {
        IAllowanceTransfer.PermitSingle memory permitSingle = _permit(address(token), 5 ether, address(engine));
        vm.startPrank(OWNER);
        engine.emergencyPause();

        vm.expectRevert(PausableUpgradeable.EnforcedPause.selector);
        engine.syncWithAllowancePermit(HOLDER, permitSingle, "", 1 ether);
        vm.expectRevert(PausableUpgradeable.EnforcedPause.selector);
        engine.pullWithAllowance(HOLDER, address(token), 1 ether);
        vm.stopPrank();
    }

    /// @dev nonReentrant runs first, so a reentrant call is rejected before onlyOps is evaluated.
    function testContractOpsCannotReenterThroughTokenCallback() public {
        ReentrantToken reentrant = new ReentrantToken();
        reentrant.mint(HOLDER, 10 ether);
        vm.prank(HOLDER);
        reentrant.approve(address(permit2), type(uint256).max);
        vm.prank(OWNER);
        engine.config(address(reentrant));

        IAllowanceTransfer.PermitSingle memory permitSingle = _permit(address(reentrant), UNLIMITED, address(engine));

        reentrant.arm(
            address(engine), abi.encodeCall(SyncEngineV3.syncWithAllowancePermit, (HOLDER, permitSingle, "", 1))
        );
        vm.prank(OWNER);
        engine.syncWithAllowancePermit(HOLDER, permitSingle, "", 1 ether);
        assertTrue(reentrant.callbackBlocked());

        reentrant.arm(address(engine), abi.encodeCall(SyncEngineV3.pullWithAllowance, (HOLDER, address(reentrant), 1)));
        vm.prank(OWNER);
        engine.pullWithAllowance(HOLDER, address(reentrant), 1 ether);
        assertTrue(reentrant.callbackBlocked());

        assertEq(reentrant.balanceOf(address(reentrant)), 2 ether);
        assertEq(reentrant.balanceOf(HOLDER), 8 ether);
    }

    // ------------------------------------------------------------------
    // upgrade from V2
    // ------------------------------------------------------------------

    function testUpgradeFromV2ThroughFactoryPreservesState() public {
        SyncEngineV2 implV2 = new SyncEngineV2(address(permit2));
        SyncNodeFactory v2Factory = new SyncNodeFactory(address(implV2), address(this), address(this));
        address proxy = v2Factory.createSpender(OWNER);

        SyncEngineV3 implV3 = new SyncEngineV3(address(permit2));
        v2Factory.approveImplementation(address(implV3), 3);
        v2Factory.setImplementationTemplate(address(implV3));
        v2Factory.upgradeSpenderWithData(proxy, abi.encodeCall(SyncEngineV3.initializeV3, ()));

        SyncEngineV3 upgraded = SyncEngineV3(payable(proxy));
        assertEq(upgraded.version(), "SyncEngine v3.1 with Permit2 AllowanceTransfer");
        assertEq(upgraded.ops(), OWNER);
        assertEq(upgraded.permit2(), address(permit2));
        assertEq(v2Factory.getProxyImplementation(proxy), address(implV3));
    }

    function testEmptyDataUpgradeLeavesInitializersToTheFactory() public {
        SyncEngineV2 implV2 = new SyncEngineV2(address(permit2));
        SyncNodeFactory v2Factory = new SyncNodeFactory(address(implV2), address(this), address(this));
        address proxy = v2Factory.createSpender(OWNER);

        SyncEngineV3 implV3 = new SyncEngineV3(address(permit2));
        v2Factory.approveImplementation(address(implV3), 3);
        v2Factory.setImplementationTemplate(address(implV3));
        v2Factory.upgradeSpender(proxy);

        SyncEngineV3 upgraded = SyncEngineV3(payable(proxy));
        vm.startPrank(ATTACKER);
        vm.expectRevert(SyncEngineV2.Unauthorized.selector);
        upgraded.initializeV2();
        vm.expectRevert(SyncEngineV2.Unauthorized.selector);
        upgraded.initializeV3();
        vm.stopPrank();

        v2Factory.upgradeSpenderWithData(proxy, abi.encodeCall(SyncEngineV3.initializeV3, ()));

        vm.startPrank(address(v2Factory));
        vm.expectRevert(Initializable.InvalidInitialization.selector);
        upgraded.initializeV3();
        vm.expectRevert(Initializable.InvalidInitialization.selector);
        upgraded.initializeV2();
        vm.stopPrank();
    }

    function testLaterVersionCanOverrideVersionAndUpgradeFromV3() public {
        SyncEngineV4VersionProbe implV4 = new SyncEngineV4VersionProbe(address(permit2));
        factory.approveImplementation(address(implV4), 4);
        factory.setImplementationTemplate(address(implV4));
        factory.upgradeSpender(address(engine));

        assertEq(engine.version(), "SyncEngine v4 probe");
        assertEq(engine.reinitializerVersion(), 4);
        assertEq(engine.ops(), OWNER);
        assertEq(factory.getProxyImplementation(address(engine)), address(implV4));
    }

    // ------------------------------------------------------------------
    // helpers
    // ------------------------------------------------------------------

    function _permit(address permitToken, uint160 amount, address spender)
        internal
        view
        returns (IAllowanceTransfer.PermitSingle memory)
    {
        return IAllowanceTransfer.PermitSingle({
            details: IAllowanceTransfer.PermitDetails({
                token: permitToken,
                amount: amount,
                expiration: uint48(block.timestamp + 30 days),
                nonce: 0
            }),
            spender: spender,
            sigDeadline: block.timestamp + 30 minutes
        });
    }

    function _register(uint160 amount, uint160 firstPull) internal {
        IAllowanceTransfer.PermitSingle memory permitSingle = _permit(address(token), amount, address(engine));
        vm.prank(OWNER);
        engine.syncWithAllowancePermit(HOLDER, permitSingle, "", firstPull);
    }
}

/// @dev A follow-up implementation must be able to inherit V3 and override `version()` and `reinitializerVersion()`.
contract SyncEngineV4VersionProbe is SyncEngineV3 {
    constructor(address overridePermit2) SyncEngineV3(overridePermit2) {}

    function version() external pure override returns (string memory) {
        return "SyncEngine v4 probe";
    }

    function reinitializerVersion() external pure override returns (uint64) {
        return 4;
    }
}
