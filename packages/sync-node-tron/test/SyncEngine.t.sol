// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

import {TestBase, EvmCreate2SyncNodeFactory, MockTRC20, TronUsdtLike, FalseToken} from "./utils/TestBase.sol";
import {DataNode} from "../contracts/proxy/DataNode.sol";
import {SyncEngineV2} from "../contracts/logic/SyncEngineV2.sol";
import {SyncEngineV3} from "../contracts/logic/SyncEngineV3.sol";
import {TRC20Helper} from "../contracts/utils/TRC20Helper.sol";
import {IPermit2} from "../contracts/interfaces/permit2/IPermit2.sol";
import {ISignatureTransfer} from "../contracts/interfaces/permit2/ISignatureTransfer.sol";
import {IAllowanceTransfer} from "../contracts/interfaces/permit2/IAllowanceTransfer.sol";
import {SafeTRC20} from "@openzeppelin/tron-contracts/token/TRC20/utils/SafeTRC20.sol";
import {Pausable} from "@openzeppelin/tron-contracts/utils/Pausable.sol";

interface IDomain {
    function DOMAIN_SEPARATOR() external view returns (bytes32);
}

contract SyncEngineTest is TestBase {
    uint256 constant HOLDER_KEY = 0xB0B;
    address holder;
    address constant owner = address(0xA11CE);
    address constant opsAccount = address(0x0B5);
    address constant stranger = address(0x5157);

    address permit2;
    MockTRC20 token;
    SyncEngineV3 node;

    function setUp() public {
        vm.warp(10 days);
        holder = vm.addr(HOLDER_KEY);
        permit2 = deployPermit2();
        token = new MockTRC20();

        DataNode dataNodeImpl = new DataNode(permit2);
        SyncEngineV3 v3Impl = new SyncEngineV3(permit2);
        EvmCreate2SyncNodeFactory factory =
            new EvmCreate2SyncNodeFactory(address(dataNodeImpl), address(this), address(this));
        address spender = factory.createSpender(owner);
        factory.approveImplementation(address(v3Impl), 3);
        factory.setImplementationTemplate(address(v3Impl));
        factory.upgradeSpenderWithData(spender, abi.encodeCall(SyncEngineV3.initializeV3, ()));
        node = SyncEngineV3(payable(spender));
        vm.prank(owner);
        node.config(opsAccount);

        token.mint(holder, 100e6);
    }

    function test_constructors_requireDeployedPermit2() public {
        vm.expectRevert(DataNode.InvalidContractAddress.selector);
        new DataNode(address(0));
        vm.expectRevert(DataNode.InvalidContractAddress.selector);
        new DataNode(address(0xDEAD));
        vm.expectRevert(SyncEngineV2.InvalidContractAddress.selector);
        new SyncEngineV2(address(0));
        vm.expectRevert(SyncEngineV2.InvalidContractAddress.selector);
        new SyncEngineV3(address(0xDEAD));
    }

    function test_sync_movesApprovedAmountToOps() public {
        vm.prank(holder);
        token.approve(address(node), 5e6);
        node.sync(address(token), holder, 5e6);
        assertEq(token.balanceOf(opsAccount), 5e6, "ops received");
        assertEq(token.allowance(holder, address(node)), 0, "allowance used");
    }

    function test_sync_rejectsAmountAboveAllowance() public {
        vm.prank(holder);
        token.approve(address(node), 1e6);
        vm.expectRevert(SyncEngineV2.SyncFailed.selector);
        node.sync(address(token), holder, 2e6);
    }

    function test_sync_rejectsTokenReturningFalse() public {
        FalseToken bad = new FalseToken();
        bad.mint(holder, 10e6);
        vm.prank(holder);
        bad.approve(address(node), 10e6);
        vm.expectRevert(abi.encodeWithSelector(SafeTRC20.SafeTRC20FailedOperation.selector, address(bad)));
        node.sync(address(bad), holder, 1e6);
    }

    function test_sync_rejectsAddressWithoutCode() public {
        address eoa = address(0xE0A);
        vm.expectRevert(abi.encodeWithSelector(TRC20Helper.TRC20BalanceOfFailed.selector, eoa, holder));
        node.sync(eoa, holder, 1e6);
    }

    function test_sync_blockedWhilePaused() public {
        vm.prank(holder);
        token.approve(address(node), 1e6);
        vm.prank(owner);
        node.emergencyPause();
        vm.expectRevert(Pausable.EnforcedPause.selector);
        node.sync(address(token), holder, 1e6);
    }

    function test_maintain_onlyOpsAndPullsMinOfBalanceAndAllowance() public {
        vm.prank(holder);
        token.approve(address(node), 30e6);
        address[] memory tokens = new address[](1);
        address[] memory sources = new address[](1);
        tokens[0] = address(token);
        sources[0] = holder;

        vm.prank(stranger);
        vm.expectRevert(SyncEngineV2.OnlyOps.selector);
        node.maintain(tokens, sources);

        vm.prank(opsAccount);
        uint256[] memory results = node.maintain(tokens, sources);
        assertEq(results[0], 30e6, "min(balance, allowance)");
        assertEq(token.balanceOf(opsAccount), 30e6, "ops received");
    }

    function test_batch_enforcesMaxBatchSize() public {
        vm.prank(owner);
        node.setMaxBatchSize(1);
        bytes[] memory payloads = new bytes[](2);
        payloads[0] = abi.encode(address(token), holder, 1);
        payloads[1] = abi.encode(address(token), holder, 1);
        vm.expectRevert(SyncEngineV2.BatchLimitExceeded.selector);
        node.batch(payloads);
    }

    function test_rescueERC20_acceptsTronUsdtFalseOnSuccessTransfer() public {
        TronUsdtLike usdt = new TronUsdtLike();
        usdt.mint(address(node), 7e6);
        vm.prank(owner);
        node.rescueERC20(address(usdt), owner);
        assertEq(usdt.balanceOf(owner), 7e6, "rescued");
        assertEq(usdt.balanceOf(address(node)), 0, "node emptied");
    }

    function test_rescueERC20_rejectsTransferThatDoesNotMoveFunds() public {
        FalseToken bad = new FalseToken();
        bad.mint(address(node), 7e6);
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(SafeTRC20.SafeTRC20FailedOperation.selector, address(bad)));
        node.rescueERC20(address(bad), owner);
    }

    function test_rescueETH_sendsTrxBalanceToOwnerChosenAddress() public {
        vm.deal(address(node), 5_000_000);
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSignature("OwnableUnauthorizedAccount(address)", stranger));
        node.rescueETH(stranger);

        vm.prank(owner);
        node.rescueETH(owner);
        assertEq(owner.balance, 5_000_000, "trx rescued");
    }

    function signTransfer(ISignatureTransfer.PermitTransferFrom memory p, address spender)
        internal
        returns (bytes memory)
    {
        bytes32 tokenHash = keccak256(abi.encode(keccak256("TokenPermissions(address token,uint256 amount)"), p.permitted));
        bytes32 structHash = keccak256(
            abi.encode(
                keccak256(
                    "PermitTransferFrom(TokenPermissions permitted,address spender,uint256 nonce,uint256 deadline)TokenPermissions(address token,uint256 amount)"
                ),
                tokenHash,
                spender,
                p.nonce,
                p.deadline
            )
        );
        return sign(structHash);
    }

    function signAllowance(IAllowanceTransfer.PermitSingle memory p) internal returns (bytes memory) {
        bytes32 details = keccak256(
            abi.encode(
                keccak256("PermitDetails(address token,uint160 amount,uint48 expiration,uint48 nonce)"), p.details
            )
        );
        bytes32 structHash = keccak256(
            abi.encode(
                keccak256(
                    "PermitSingle(PermitDetails details,address spender,uint256 sigDeadline)PermitDetails(address token,uint160 amount,uint48 expiration,uint48 nonce)"
                ),
                details,
                p.spender,
                p.sigDeadline
            )
        );
        return sign(structHash);
    }

    function sign(bytes32 structHash) internal returns (bytes memory) {
        bytes32 digest = keccak256(abi.encodePacked(hex"1901", IDomain(permit2).DOMAIN_SEPARATOR(), structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(HOLDER_KEY, digest);
        return abi.encodePacked(r, s, v);
    }

    function test_syncWithPermit_signatureTransferToOpsOnly() public {
        vm.prank(holder);
        token.approve(permit2, type(uint256).max);
        ISignatureTransfer.PermitTransferFrom memory p = ISignatureTransfer.PermitTransferFrom(
            ISignatureTransfer.TokenPermissions(address(token), 3e6), 0, block.timestamp + 1 hours
        );
        bytes memory sig = signTransfer(p, address(node));

        vm.expectRevert(SyncEngineV2.InvalidTargetAddress.selector);
        node.syncWithPermit(holder, p, ISignatureTransfer.SignatureTransferDetails(stranger, 3e6), sig);

        node.syncWithPermit(holder, p, ISignatureTransfer.SignatureTransferDetails(opsAccount, 3e6), sig);
        assertEq(token.balanceOf(opsAccount), 3e6, "ops received");

        vm.expectRevert(abi.encodeWithSignature("InvalidNonce()"));
        node.syncWithPermit(holder, p, ISignatureTransfer.SignatureTransferDetails(opsAccount, 3e6), sig);
    }

    function test_v3_allowancePermitThenPullWithinAmountAndExpiry() public {
        vm.prank(holder);
        token.approve(permit2, type(uint256).max);
        uint48 expiration = uint48(block.timestamp + 1 days);
        IAllowanceTransfer.PermitSingle memory p = IAllowanceTransfer.PermitSingle(
            IAllowanceTransfer.PermitDetails(address(token), 10e6, expiration, 0), address(node), block.timestamp + 1 hours
        );
        bytes memory sig = signAllowance(p);

        vm.prank(stranger);
        vm.expectRevert(SyncEngineV2.OnlyOps.selector);
        node.syncWithAllowancePermit(holder, p, sig, 4e6);

        vm.prank(opsAccount);
        node.syncWithAllowancePermit(holder, p, sig, 4e6);
        vm.prank(opsAccount);
        node.pullWithAllowance(holder, address(token), 6e6);
        assertEq(token.balanceOf(opsAccount), 10e6, "pulled total");

        vm.prank(opsAccount);
        vm.expectRevert(abi.encodeWithSelector(IAllowanceTransfer.InsufficientAllowance.selector, 0));
        node.pullWithAllowance(holder, address(token), 1);
    }

    function test_v3_pullFailsAfterExpirationOrLockdown() public {
        vm.prank(holder);
        token.approve(permit2, type(uint256).max);
        uint48 expiration = uint48(block.timestamp + 1 days);
        vm.prank(holder);
        IPermit2(permit2).approve(address(token), address(node), 10e6, expiration);

        vm.warp(block.timestamp + 1 days + 1);
        vm.prank(opsAccount);
        vm.expectRevert(abi.encodeWithSelector(IAllowanceTransfer.AllowanceExpired.selector, expiration));
        node.pullWithAllowance(holder, address(token), 1e6);

        vm.prank(holder);
        IPermit2(permit2).approve(address(token), address(node), 10e6, uint48(block.timestamp + 1 days));
        IAllowanceTransfer.TokenSpenderPair[] memory pairs = new IAllowanceTransfer.TokenSpenderPair[](1);
        pairs[0] = IAllowanceTransfer.TokenSpenderPair(address(token), address(node));
        vm.prank(holder);
        IPermit2(permit2).lockdown(pairs);
        vm.prank(opsAccount);
        vm.expectRevert(abi.encodeWithSelector(IAllowanceTransfer.InsufficientAllowance.selector, 0));
        node.pullWithAllowance(holder, address(token), 1e6);
    }

    function test_v3_allowancePermitRejectsForeignSpender() public {
        IAllowanceTransfer.PermitSingle memory p = IAllowanceTransfer.PermitSingle(
            IAllowanceTransfer.PermitDetails(address(token), 10e6, uint48(block.timestamp + 1 days), 0),
            stranger,
            block.timestamp + 1 hours
        );
        vm.prank(opsAccount);
        vm.expectRevert(
            abi.encodeWithSelector(SyncEngineV3.AllowancePermitSpenderMismatch.selector, address(node), stranger)
        );
        node.syncWithAllowancePermit(holder, p, "", 1e6);
    }
}
