// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

import {Test} from "forge-std/Test.sol";
import {OwnableUpgradeable} from "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
import {PausableUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";
import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {ISignatureTransfer} from "@uniswap/permit2/src/interfaces/ISignatureTransfer.sol";
import {SyncEngineV2} from "../contracts/logic/SyncEngineV2.sol";
import {SyncNodeFactory} from "../contracts/factory/SyncNodeFactory.sol";
import {Permit2Mock} from "../contracts/mocks/Permit2Mock.sol";
import {TestToken} from "../contracts/mocks/TestToken.sol";
import {RejectEther, NoReturnTransferToken} from "../contracts/mocks/ERC20HelperHarness.sol";

interface IUUPSProxySE {
    function upgradeToAndCall(address implementation, bytes calldata data) external payable;
}

contract SyncEngineV2Test is Test {
    address internal constant OWNER = address(0xA11CE);
    address internal constant HOLDER = address(0xB0B);
    address internal constant HOLDER2 = address(0xC0C);
    address internal constant NEW_OPS = address(0xD0D);
    address internal constant ATTACKER = address(0xBAD);
    address internal constant OFFICIAL_PERMIT2 = 0x000000000022D473030F116dDEE9F6B43aC78BA3;
    /// @dev ERC-7201 slot of OpenZeppelin v5 Initializable; `_initialized` is the low 64 bits.
    bytes32 internal constant INITIALIZABLE_SLOT = 0xf0c57e16840df040f15088dc2f81fe391c3923bec73e23a9662efc9c229c6a00;

    event Sync(address indexed token, address indexed source, address indexed target, uint256 amount);
    event ConfigUpdate(address indexed oldOps, address indexed newOps);
    event BatchSizeUpdated(uint256 oldSize, uint256 newSize);
    event PauseStatusChanged(bool paused, address indexed operator);
    event RescueETH(address indexed to, uint256 amount);
    event RescueERC20(address indexed token, address indexed to, uint256 amount);
    event BatchOperationStarted(string operationType, uint256 batchSize, address indexed operator);
    event BatchOperationCompleted(string operationType, uint256 successCount, address indexed operator);

    Permit2Mock internal permit2;
    SyncEngineV2 internal implementation;
    SyncNodeFactory internal factory;
    SyncEngineV2 internal engine;
    TestToken internal token;

    function setUp() public {
        vm.warp(10_000);
        permit2 = new Permit2Mock();
        implementation = new SyncEngineV2(address(permit2));
        factory = new SyncNodeFactory(address(implementation), address(this), address(this));
        engine = SyncEngineV2(payable(factory.createSpender(OWNER)));

        token = new TestToken("Test", "TEST");
        token.mint(HOLDER, 100 ether);
        token.mint(HOLDER2, 100 ether);
        vm.prank(HOLDER);
        token.approve(address(engine), type(uint256).max);
    }

    // ------------------------------------------------------------------
    // construction and initialization
    // ------------------------------------------------------------------

    function testConstructorPermit2Selection() public {
        assertEq(new SyncEngineV2(address(0)).permit2(), OFFICIAL_PERMIT2);
        assertEq(engine.permit2(), address(permit2));

        vm.expectRevert(SyncEngineV2.InvalidContractAddress.selector);
        new SyncEngineV2(address(0xDEAD));
    }

    function testInitializeSetsStateAndCannotRepeat() public {
        assertEq(engine.owner(), OWNER);
        assertEq(engine.ops(), OWNER);
        assertEq(engine.factory(), address(factory));
        assertEq(engine.maxBatchSize(), 50);
        assertTrue(engine.hasRole(engine.DEFAULT_ADMIN_ROLE(), OWNER));
        assertTrue(engine.hasRole(engine.UPGRADER_ROLE(), OWNER));
        assertEq(engine.version(), "SyncEngine v2.4 with Permit2");

        vm.expectRevert(Initializable.InvalidInitialization.selector);
        engine.initialize(ATTACKER, address(factory));

        vm.expectRevert(Initializable.InvalidInitialization.selector);
        implementation.initialize(ATTACKER, address(factory));
    }

    function testInitializeV2IsFactoryOnlyAndRunsOnce() public {
        vm.prank(ATTACKER);
        vm.expectRevert(SyncEngineV2.Unauthorized.selector);
        engine.initializeV2();

        vm.prank(OWNER);
        vm.expectRevert(SyncEngineV2.Unauthorized.selector);
        engine.initializeV2();

        vm.prank(address(factory));
        engine.initializeV2();
        assertEq(engine.reinitializerVersion(), 2);
        assertEq(uint64(uint256(vm.load(address(engine), INITIALIZABLE_SLOT))), engine.reinitializerVersion());

        vm.prank(address(factory));
        vm.expectRevert(Initializable.InvalidInitialization.selector);
        engine.initializeV2();
    }

    function testReceivesEther() public {
        vm.deal(address(this), 1 ether);
        (bool ok,) = address(engine).call{value: 1 ether}("");
        assertTrue(ok);
        assertEq(address(engine).balance, 1 ether);
    }

    // ------------------------------------------------------------------
    // sync
    // ------------------------------------------------------------------

    function testSyncTransfersExactAmountToOps() public {
        vm.expectEmit(address(engine));
        emit Sync(address(token), HOLDER, OWNER, 3 ether);
        assertTrue(engine.sync(address(token), HOLDER, 3 ether));

        assertEq(token.balanceOf(OWNER), 3 ether);
        assertEq(token.balanceOf(HOLDER), 97 ether);
    }

    function testSyncRejectsInvalidParams() public {
        vm.expectRevert(SyncEngineV2.InvalidParams.selector);
        engine.sync(address(0), HOLDER, 1);
        vm.expectRevert(SyncEngineV2.InvalidParams.selector);
        engine.sync(address(token), address(0), 1);
        vm.expectRevert(SyncEngineV2.InvalidParams.selector);
        engine.sync(address(token), HOLDER, 0);
    }

    function testSyncFailsWithoutAllowanceOrBalance() public {
        vm.expectRevert(SyncEngineV2.SyncFailed.selector);
        engine.sync(address(token), HOLDER2, 1 ether);

        vm.expectRevert(SyncEngineV2.SyncFailed.selector);
        engine.sync(address(token), HOLDER, 101 ether);
    }

    function testSyncSupportsNoReturnTokens() public {
        NoReturnTransferToken usdtLike = new NoReturnTransferToken();
        usdtLike.mint(HOLDER, 5 ether);
        vm.prank(HOLDER);
        usdtLike.approve(address(engine), type(uint256).max);

        engine.sync(address(usdtLike), HOLDER, 2 ether);
        assertEq(usdtLike.balanceOf(OWNER), 2 ether);
    }

    // ------------------------------------------------------------------
    // syncWithPermit
    // ------------------------------------------------------------------

    function testSyncWithPermitTransfersToOps() public {
        vm.prank(HOLDER);
        token.approve(address(permit2), type(uint256).max);
        permit2.setAllowance(HOLDER, address(engine), type(uint256).max);

        (ISignatureTransfer.PermitTransferFrom memory permit, ISignatureTransfer.SignatureTransferDetails memory details) =
            _permit(1, block.timestamp + 1 hours, 4 ether, OWNER);

        vm.expectEmit(address(engine));
        emit Sync(address(token), HOLDER, OWNER, 4 ether);
        assertTrue(engine.syncWithPermit(HOLDER, permit, details, ""));
        assertEq(token.balanceOf(OWNER), 4 ether);
    }

    function testSyncWithPermitRejectsInvalidParams() public {
        (ISignatureTransfer.PermitTransferFrom memory permit, ISignatureTransfer.SignatureTransferDetails memory details) =
            _permit(2, block.timestamp + 1 hours, 0, OWNER);

        vm.expectRevert(SyncEngineV2.InvalidParams.selector);
        engine.syncWithPermit(HOLDER, permit, details, "");
    }

    function testSyncWithPermitRejectsWrongTargetAndMismatch() public {
        (ISignatureTransfer.PermitTransferFrom memory permit, ISignatureTransfer.SignatureTransferDetails memory details) =
            _permit(3, block.timestamp + 1 hours, 2 ether, HOLDER);
        vm.expectRevert(SyncEngineV2.InvalidTargetAddress.selector);
        engine.syncWithPermit(HOLDER, permit, details, "");

        (permit, details) = _permit(4, block.timestamp + 1 hours, 2 ether, OWNER);
        details.requestedAmount = 1 ether;
        vm.expectRevert(SyncEngineV2.InvalidParams.selector);
        engine.syncWithPermit(HOLDER, permit, details, "");
    }

    // ------------------------------------------------------------------
    // batch
    // ------------------------------------------------------------------

    function testBatchProcessesPayloadsAndEmitsLifecycle() public {
        bytes[] memory payloads = new bytes[](2);
        payloads[0] = abi.encode(address(token), HOLDER, uint256(1 ether));
        payloads[1] = abi.encode(address(token), HOLDER, uint256(2 ether));

        vm.expectEmit(address(engine));
        emit BatchOperationStarted("batch", 2, address(this));
        assertEq(engine.batch(payloads), 2);

        assertEq(token.balanceOf(OWNER), 3 ether);
    }

    function testBatchRejectsOversizeAndInvalidPayload() public {
        vm.prank(OWNER);
        engine.setMaxBatchSize(1);
        bytes[] memory tooMany = new bytes[](2);
        tooMany[0] = abi.encode(address(token), HOLDER, uint256(1));
        tooMany[1] = abi.encode(address(token), HOLDER, uint256(1));
        vm.expectRevert(SyncEngineV2.BatchLimitExceeded.selector);
        engine.batch(tooMany);

        bytes[] memory invalid = new bytes[](1);
        invalid[0] = abi.encode(address(0), HOLDER, uint256(1));
        vm.expectRevert(SyncEngineV2.InvalidParams.selector);
        engine.batch(invalid);
    }

    // ------------------------------------------------------------------
    // maintain
    // ------------------------------------------------------------------

    function testMaintainSyncsMinOfBalanceAndAllowance() public {
        vm.prank(HOLDER);
        token.approve(address(engine), 6 ether);

        address[] memory tokens = new address[](1);
        address[] memory sources = new address[](1);
        tokens[0] = address(token);
        sources[0] = HOLDER;

        vm.prank(OWNER);
        uint256[] memory results = engine.maintain(tokens, sources);
        assertEq(results[0], 6 ether);
        assertEq(token.balanceOf(OWNER), 6 ether);
    }

    function testMaintainAccessAndShapeControls() public {
        address[] memory tokens = new address[](1);
        address[] memory sources = new address[](2);
        tokens[0] = address(token);

        vm.prank(ATTACKER);
        vm.expectRevert(SyncEngineV2.OnlyOps.selector);
        engine.maintain(tokens, sources);

        vm.prank(OWNER);
        vm.expectRevert(SyncEngineV2.ListLengthMismatch.selector);
        engine.maintain(tokens, sources);

        address[] memory manyTokens = new address[](60);
        address[] memory manySources = new address[](60);
        vm.prank(OWNER);
        vm.expectRevert(SyncEngineV2.BatchLimitExceeded.selector);
        engine.maintain(manyTokens, manySources);
    }

    // ------------------------------------------------------------------
    // pause / rescue
    // ------------------------------------------------------------------

    function testEmergencyPauseBlocksOperationsAndOwnerCanUnpause() public {
        vm.prank(OWNER);
        vm.expectEmit(address(engine));
        emit PauseStatusChanged(true, OWNER);
        engine.emergencyPause();

        vm.expectRevert(PausableUpgradeable.EnforcedPause.selector);
        engine.sync(address(token), HOLDER, 1 ether);

        vm.prank(ATTACKER);
        vm.expectRevert(abi.encodeWithSelector(OwnableUpgradeable.OwnableUnauthorizedAccount.selector, ATTACKER));
        engine.unpause();

        vm.prank(OWNER);
        vm.expectEmit(address(engine));
        emit PauseStatusChanged(false, OWNER);
        engine.unpause();
        assertFalse(engine.paused());
    }

    function testRescueEthTransfersAndGuards() public {
        vm.deal(address(engine), 5 ether);

        vm.prank(ATTACKER);
        vm.expectRevert(abi.encodeWithSelector(OwnableUpgradeable.OwnableUnauthorizedAccount.selector, ATTACKER));
        engine.rescueETH(HOLDER);

        vm.prank(OWNER);
        vm.expectRevert(SyncEngineV2.InvalidParams.selector);
        engine.rescueETH(address(0));

        vm.prank(OWNER);
        vm.expectEmit(address(engine));
        emit RescueETH(HOLDER, 5 ether);
        engine.rescueETH(HOLDER);
        assertEq(HOLDER.balance, 5 ether);

        vm.prank(OWNER);
        vm.expectRevert(SyncEngineV2.InvalidParams.selector);
        engine.rescueETH(HOLDER);
    }

    function testRescueEthSurfacesOperationFailedWhenRecipientRejects() public {
        RejectEther rejector = new RejectEther();
        vm.deal(address(engine), 1 ether);

        vm.prank(OWNER);
        vm.expectRevert(SyncEngineV2.OperationFailed.selector);
        engine.rescueETH(address(rejector));
    }

    function testRescueErc20TransfersAndGuards() public {
        token.mint(address(engine), 8 ether);

        vm.prank(OWNER);
        vm.expectRevert(SyncEngineV2.InvalidParams.selector);
        engine.rescueERC20(address(0), HOLDER);
        vm.prank(OWNER);
        vm.expectRevert(SyncEngineV2.InvalidParams.selector);
        engine.rescueERC20(address(token), address(0));

        vm.prank(OWNER);
        vm.expectEmit(address(engine));
        emit RescueERC20(address(token), HOLDER, 8 ether);
        engine.rescueERC20(address(token), HOLDER);
        assertEq(token.balanceOf(HOLDER), 108 ether);

        vm.prank(OWNER);
        vm.expectRevert(SyncEngineV2.InvalidParams.selector);
        engine.rescueERC20(address(token), HOLDER);
    }

    // ------------------------------------------------------------------
    // config / transferOps / setMaxBatchSize / calculate
    // ------------------------------------------------------------------

    function testConfigUpdatesOpsAndSyncsFactory() public {
        vm.prank(OWNER);
        vm.expectEmit(address(engine));
        emit ConfigUpdate(OWNER, NEW_OPS);
        engine.config(NEW_OPS);

        assertEq(engine.ops(), NEW_OPS);
        assertEq(factory.proxyToOps(address(engine)), NEW_OPS);

        vm.prank(OWNER);
        vm.expectRevert(SyncEngineV2.InvalidParams.selector);
        engine.config(address(0));
    }

    function testInitializeRejectsZeroFactory() public {
        vm.expectRevert(SyncEngineV2.InvalidParams.selector);
        new ERC1967Proxy(address(implementation), abi.encodeCall(SyncEngineV2.initialize, (OWNER, address(0))));
    }

    function testInitializeRejectsZeroOwner() public {
        vm.expectRevert(SyncEngineV2.InvalidParams.selector);
        new ERC1967Proxy(address(implementation), abi.encodeCall(SyncEngineV2.initialize, (address(0), address(factory))));
    }

    function testTransferOpsRestrictedToOps() public {
        vm.prank(ATTACKER);
        vm.expectRevert(SyncEngineV2.OnlyOps.selector);
        engine.transferOps(NEW_OPS);

        vm.prank(OWNER);
        vm.expectRevert(SyncEngineV2.InvalidParams.selector);
        engine.transferOps(address(0));

        vm.prank(OWNER);
        engine.transferOps(NEW_OPS);
        assertEq(engine.ops(), NEW_OPS);
        assertEq(factory.userToSpender(NEW_OPS), address(engine));
    }

    function testSetMaxBatchSizeBoundsAndOwnerOnly() public {
        vm.prank(OWNER);
        vm.expectEmit(address(engine));
        emit BatchSizeUpdated(50, 200);
        engine.setMaxBatchSize(200);
        assertEq(engine.maxBatchSize(), 200);

        vm.prank(OWNER);
        vm.expectRevert(SyncEngineV2.InvalidParams.selector);
        engine.setMaxBatchSize(0);

        uint256 overLimit = engine.ABSOLUTE_MAX_BATCH_SIZE() + 1;
        vm.prank(OWNER);
        vm.expectRevert(SyncEngineV2.InvalidParams.selector);
        engine.setMaxBatchSize(overLimit);

        vm.prank(ATTACKER);
        vm.expectRevert(abi.encodeWithSelector(OwnableUpgradeable.OwnableUnauthorizedAccount.selector, ATTACKER));
        engine.setMaxBatchSize(10);
    }

    function testCalculateReturnsMinAndZeroForInvalidInput() public {
        vm.prank(HOLDER);
        token.approve(address(engine), 9 ether);
        assertEq(engine.calculate(address(token), HOLDER), 9 ether);
        assertEq(engine.calculate(address(0), HOLDER), 0);
        assertEq(engine.calculate(address(token), address(0)), 0);
    }

    // ------------------------------------------------------------------
    // upgrade authorization
    // ------------------------------------------------------------------

    function testUpgradeOnlyThroughFactory() public {
        SyncEngineV2 nextImpl = new SyncEngineV2(address(permit2));

        vm.prank(ATTACKER);
        vm.expectRevert(SyncEngineV2.Unauthorized.selector);
        IUUPSProxySE(address(engine)).upgradeToAndCall(address(nextImpl), "");

        factory.approveImplementation(address(nextImpl), 2);
        factory.setProxyUpgradeTarget(address(engine), address(nextImpl));
        factory.upgradeSpender(address(engine));
        assertEq(factory.getProxyImplementation(address(engine)), address(nextImpl));
    }

    function testUpgradeRejectsZeroImplementationEvenFromFactory() public {
        ERC1967Proxy proxy = new ERC1967Proxy(
            address(implementation),
            abi.encodeCall(SyncEngineV2.initialize, (OWNER, address(this)))
        );

        vm.expectRevert(abi.encodeWithSelector(SyncEngineV2.InvalidImplementation.selector, address(0)));
        IUUPSProxySE(address(proxy)).upgradeToAndCall(address(0), "");
    }

    // ------------------------------------------------------------------
    // helpers
    // ------------------------------------------------------------------

    function _permit(uint256 nonce, uint256 deadline, uint256 amount, address to)
        internal
        view
        returns (
            ISignatureTransfer.PermitTransferFrom memory permit,
            ISignatureTransfer.SignatureTransferDetails memory details
        )
    {
        permit = ISignatureTransfer.PermitTransferFrom({
            permitted: ISignatureTransfer.TokenPermissions({token: address(token), amount: amount}),
            nonce: nonce,
            deadline: deadline
        });
        details = ISignatureTransfer.SignatureTransferDetails({to: to, requestedAmount: amount});
    }
}
