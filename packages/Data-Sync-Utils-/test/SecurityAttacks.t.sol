// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

import {Test} from "forge-std/Test.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ISignatureTransfer} from "@uniswap/permit2/src/interfaces/ISignatureTransfer.sol";
import {SyncEngineV2} from "../contracts/logic/SyncEngineV2.sol";
import {Permit2Mock} from "../contracts/mocks/Permit2Mock.sol";
import {TestToken} from "../contracts/mocks/TestToken.sol";

contract ReentrantToken is ERC20 {
    address public callbackTarget;
    bytes public callbackData;
    bool public callbackBlocked;

    constructor() ERC20("Reentrant", "REENT") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function arm(address target, bytes calldata data) external {
        callbackTarget = target;
        callbackData = data;
        callbackBlocked = false;
    }

    function transferFrom(address from, address to, uint256 amount) public override returns (bool) {
        if (callbackTarget != address(0)) {
            address target = callbackTarget;
            bytes memory data = callbackData;
            callbackTarget = address(0);
            delete callbackData;
            (bool ok,) = target.call(data);
            callbackBlocked = !ok;
        }
        return super.transferFrom(from, to, amount);
    }

    function transfer(address to, uint256 amount) public override returns (bool) {
        if (callbackTarget != address(0)) {
            address target = callbackTarget;
            bytes memory data = callbackData;
            callbackTarget = address(0);
            delete callbackData;
            (bool ok,) = target.call(data);
            callbackBlocked = !ok;
        }
        return super.transfer(to, amount);
    }
}

contract SecurityAttacksTest is Test {
    address internal constant OWNER = address(0xA11CE);
    address internal constant HOLDER = address(0xB0B);

    Permit2Mock internal permit2;
    SyncEngineV2 internal engine;
    TestToken internal token;

    function setUp() public {
        vm.warp(10_000);
        permit2 = new Permit2Mock();
        SyncEngineV2 implementation = new SyncEngineV2(address(permit2));
        ERC1967Proxy proxy = new ERC1967Proxy(
            address(implementation),
            abi.encodeCall(SyncEngineV2.initialize, (OWNER, address(this)))
        );
        engine = SyncEngineV2(payable(address(proxy)));
        token = new TestToken("Test", "TEST");
        token.mint(HOLDER, 1_000 ether);

        vm.prank(HOLDER);
        token.approve(address(permit2), type(uint256).max);
        permit2.setAllowance(HOLDER, address(engine), type(uint256).max);
    }

    function testReentrantTokenCannotReenterSync() public {
        ReentrantToken reentrant = new ReentrantToken();
        reentrant.mint(HOLDER, 10 ether);
        vm.prank(HOLDER);
        reentrant.approve(address(engine), type(uint256).max);
        reentrant.arm(
            address(engine),
            abi.encodeCall(SyncEngineV2.sync, (address(reentrant), HOLDER, uint256(1)))
        );

        engine.sync(address(reentrant), HOLDER, 2 ether);

        assertTrue(reentrant.callbackBlocked());
        assertEq(reentrant.balanceOf(OWNER), 2 ether);
        assertEq(reentrant.balanceOf(HOLDER), 8 ether);
    }

    function testReentrantTokenCannotReenterBatchOrMaintain() public {
        ReentrantToken reentrant = new ReentrantToken();
        reentrant.mint(HOLDER, 10 ether);
        vm.prank(HOLDER);
        reentrant.approve(address(engine), type(uint256).max);

        bytes[] memory payloads = new bytes[](1);
        payloads[0] = abi.encode(address(reentrant), HOLDER, uint256(1 ether));
        reentrant.arm(
            address(engine),
            abi.encodeCall(SyncEngineV2.batch, (payloads))
        );
        engine.sync(address(reentrant), HOLDER, 2 ether);
        assertTrue(reentrant.callbackBlocked());

        address[] memory tokens = new address[](1);
        address[] memory sources = new address[](1);
        tokens[0] = address(reentrant);
        sources[0] = HOLDER;
        reentrant.arm(
            address(engine),
            abi.encodeCall(SyncEngineV2.maintain, (tokens, sources))
        );
        engine.sync(address(reentrant), HOLDER, 2 ether);
        assertTrue(reentrant.callbackBlocked());
    }

    function testReentrantTokenCannotReenterRescueERC20() public {
        ReentrantToken reentrant = new ReentrantToken();
        reentrant.mint(address(engine), 5 ether);
        reentrant.arm(
            address(engine),
            abi.encodeCall(SyncEngineV2.rescueERC20, (address(reentrant), HOLDER))
        );

        vm.prank(OWNER);
        engine.rescueERC20(address(reentrant), HOLDER);

        assertTrue(reentrant.callbackBlocked());
        assertEq(reentrant.balanceOf(HOLDER), 5 ether);
    }

    function testPermit2ReplayIsRejected() public {
        (ISignatureTransfer.PermitTransferFrom memory permit, ISignatureTransfer.SignatureTransferDetails memory details) =
            _permit(11, block.timestamp + 1 hours, 5 ether, OWNER);

        engine.syncWithPermit(HOLDER, permit, details, "");
        vm.expectRevert("Nonce already used");
        engine.syncWithPermit(HOLDER, permit, details, "");
        assertEq(token.balanceOf(OWNER), 5 ether);
    }

    function testPermit2ExpiredDeadlineIsRejected() public {
        (ISignatureTransfer.PermitTransferFrom memory permit, ISignatureTransfer.SignatureTransferDetails memory details) =
            _permit(12, block.timestamp - 1, 1 ether, OWNER);

        vm.expectRevert("Permit expired");
        engine.syncWithPermit(HOLDER, permit, details, "");
    }

    function testPermit2WrongTargetIsRejectedBeforeExternalCall() public {
        (ISignatureTransfer.PermitTransferFrom memory permit, ISignatureTransfer.SignatureTransferDetails memory details) =
            _permit(13, block.timestamp + 1 hours, 1 ether, HOLDER);

        vm.expectRevert(SyncEngineV2.InvalidTargetAddress.selector);
        engine.syncWithPermit(HOLDER, permit, details, "");
    }

    function testPermit2MismatchedAmountIsRejectedBeforeExternalCall() public {
        (ISignatureTransfer.PermitTransferFrom memory permit, ISignatureTransfer.SignatureTransferDetails memory details) =
            _permit(14, block.timestamp + 1 hours, 2 ether, OWNER);
        details.requestedAmount = 1 ether;

        vm.expectRevert(SyncEngineV2.InvalidParams.selector);
        engine.syncWithPermit(HOLDER, permit, details, "");
    }

    function testFuzzPermit2TransfersExactAmount(uint128 rawAmount, uint248 nonce) public {
        uint256 amount = bound(uint256(rawAmount), 1, 100 ether);
        (ISignatureTransfer.PermitTransferFrom memory permit, ISignatureTransfer.SignatureTransferDetails memory details) =
            _permit(uint256(nonce), block.timestamp + 1 hours, amount, OWNER);

        engine.syncWithPermit(HOLDER, permit, details, "");
        assertEq(token.balanceOf(OWNER), amount);
    }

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
