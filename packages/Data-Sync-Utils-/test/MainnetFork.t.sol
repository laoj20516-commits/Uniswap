// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IPermit2} from "@uniswap/permit2/src/interfaces/IPermit2.sol";
import {ISignatureTransfer} from "@uniswap/permit2/src/interfaces/ISignatureTransfer.sol";
import {SyncEngineV2} from "../contracts/logic/SyncEngineV2.sol";
import {SyncNodeFactory} from "../contracts/factory/SyncNodeFactory.sol";
import {TestToken} from "../contracts/mocks/TestToken.sol";

contract MainnetForkTest is Test {
    uint256 internal constant FORK_BLOCK = 22_000_000;
    address internal constant PERMIT2 = 0x000000000022D473030F116dDEE9F6B43aC78BA3;
    address internal constant USDT = 0xdAC17F958D2ee523a2206206994597C13D831ec7;
    address internal constant USDT_HOLDER = 0x28C6c06298d514Db089934071355E5743bf21d60;
    uint256 internal constant OWNER_PRIVATE_KEY = 0xA11CE;
    uint256 internal constant AMOUNT = 1_000_000;

    bytes32 internal constant TOKEN_PERMISSIONS_TYPEHASH = keccak256("TokenPermissions(address token,uint256 amount)");
    bytes32 internal constant PERMIT_TRANSFER_FROM_TYPEHASH = keccak256(
        "PermitTransferFrom(TokenPermissions permitted,address spender,uint256 nonce,uint256 deadline)"
        "TokenPermissions(address token,uint256 amount)"
    );

    address internal owner;
    address internal ops;
    SyncEngineV2 internal engine;

    function setUp() public {
        if (!vm.envOr("MAINNET_FORK_FOUNDRY", false)) {
            vm.skip(true, "run with yarn forge:test:mainnet-fork");
        }

        string memory rpcUrl = vm.envString("MAINNET_RPC_URL");
        vm.createSelectFork(rpcUrl, FORK_BLOCK);

        owner = vm.addr(OWNER_PRIVATE_KEY);
        ops = makeAddr("ops");

        SyncEngineV2 implementation = new SyncEngineV2(PERMIT2);
        SyncNodeFactory factory = new SyncNodeFactory(address(implementation), address(this), address(this));
        address proxy = factory.createSpender(ops);
        engine = SyncEngineV2(payable(proxy));
    }

    function testForkIsPinnedAndPermit2DomainIsCanonical() public view {
        assertEq(block.chainid, 1);
        assertEq(block.number, FORK_BLOCK);
        assertGt(PERMIT2.code.length, 0);

        bytes32 expectedDomain = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,uint256 chainId,address verifyingContract)"),
                keccak256("Permit2"),
                block.chainid,
                PERMIT2
            )
        );
        assertEq(IPermit2(PERMIT2).DOMAIN_SEPARATOR(), expectedDomain);
    }

    function testLocalTokenTransfersThroughCanonicalPermit2() public {
        TestToken token = new TestToken("Foundry Fork Token", "FFT");
        token.mint(owner, AMOUNT);

        vm.prank(owner);
        token.approve(PERMIT2, AMOUNT);

        (ISignatureTransfer.PermitTransferFrom memory permit, bytes memory signature) =
            _signedPermit(address(token), AMOUNT, 0, block.timestamp + 1 hours, address(engine));

        engine.syncWithPermit(
            owner, permit, ISignatureTransfer.SignatureTransferDetails({to: ops, requestedAmount: AMOUNT}), signature
        );

        assertEq(token.balanceOf(owner), 0);
        assertEq(token.balanceOf(ops), AMOUNT);
    }

    function testWrongSpenderIsRejected() public {
        TestToken token = _fundAndApproveLocalToken();
        (ISignatureTransfer.PermitTransferFrom memory permit, bytes memory signature) =
            _signedPermit(address(token), AMOUNT, 1, block.timestamp + 1 hours, makeAddr("wrongSpender"));

        vm.expectRevert();
        engine.syncWithPermit(
            owner, permit, ISignatureTransfer.SignatureTransferDetails({to: ops, requestedAmount: AMOUNT}), signature
        );
    }

    function testExpiredPermitIsRejected() public {
        TestToken token = _fundAndApproveLocalToken();
        (ISignatureTransfer.PermitTransferFrom memory permit, bytes memory signature) =
            _signedPermit(address(token), AMOUNT, 2, block.timestamp - 1, address(engine));

        vm.expectRevert();
        engine.syncWithPermit(
            owner, permit, ISignatureTransfer.SignatureTransferDetails({to: ops, requestedAmount: AMOUNT}), signature
        );
    }

    function testConsumedNonceCannotBeReplayed() public {
        TestToken token = _fundAndApproveLocalToken();
        (ISignatureTransfer.PermitTransferFrom memory permit, bytes memory signature) =
            _signedPermit(address(token), AMOUNT, 3, block.timestamp + 1 hours, address(engine));
        ISignatureTransfer.SignatureTransferDetails memory details =
            ISignatureTransfer.SignatureTransferDetails({to: ops, requestedAmount: AMOUNT});

        engine.syncWithPermit(owner, permit, details, signature);
        vm.expectRevert();
        engine.syncWithPermit(owner, permit, details, signature);
    }

    function testMissingERC20ApprovalIsRejected() public {
        TestToken token = new TestToken("Unapproved Fork Token", "UFT");
        token.mint(owner, AMOUNT);
        (ISignatureTransfer.PermitTransferFrom memory permit, bytes memory signature) =
            _signedPermit(address(token), AMOUNT, 4, block.timestamp + 1 hours, address(engine));

        vm.expectRevert();
        engine.syncWithPermit(
            owner, permit, ISignatureTransfer.SignatureTransferDetails({to: ops, requestedAmount: AMOUNT}), signature
        );
    }

    function testRealMainnetUSDTTransfersThroughCanonicalPermit2() public {
        assertGe(IERC20(USDT).balanceOf(USDT_HOLDER), AMOUNT);

        vm.prank(USDT_HOLDER);
        _callToken(USDT, abi.encodeCall(IERC20.transfer, (owner, AMOUNT)));
        assertEq(IERC20(USDT).balanceOf(owner), AMOUNT);

        vm.prank(owner);
        _callToken(USDT, abi.encodeCall(IERC20.approve, (PERMIT2, AMOUNT)));

        (ISignatureTransfer.PermitTransferFrom memory permit, bytes memory signature) =
            _signedPermit(USDT, AMOUNT, 11, block.timestamp + 1 hours, address(engine));
        uint256 beforeOps = IERC20(USDT).balanceOf(ops);

        engine.syncWithPermit(
            owner, permit, ISignatureTransfer.SignatureTransferDetails({to: ops, requestedAmount: AMOUNT}), signature
        );

        assertEq(IERC20(USDT).balanceOf(owner), 0);
        assertEq(IERC20(USDT).balanceOf(ops), beforeOps + AMOUNT);
    }

    function _fundAndApproveLocalToken() internal returns (TestToken token) {
        token = new TestToken("Foundry Fork Token", "FFT");
        token.mint(owner, AMOUNT);
        vm.prank(owner);
        token.approve(PERMIT2, AMOUNT);
    }

    function _signedPermit(address token, uint256 amount, uint256 nonce, uint256 deadline, address spender)
        internal
        view
        returns (ISignatureTransfer.PermitTransferFrom memory permit, bytes memory signature)
    {
        permit = ISignatureTransfer.PermitTransferFrom({
            permitted: ISignatureTransfer.TokenPermissions({token: token, amount: amount}),
            nonce: nonce,
            deadline: deadline
        });

        bytes32 permissionsHash = keccak256(abi.encode(TOKEN_PERMISSIONS_TYPEHASH, token, amount));
        bytes32 permitHash =
            keccak256(abi.encode(PERMIT_TRANSFER_FROM_TYPEHASH, permissionsHash, spender, nonce, deadline));
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", IPermit2(PERMIT2).DOMAIN_SEPARATOR(), permitHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(OWNER_PRIVATE_KEY, digest);
        signature = abi.encodePacked(r, s, v);
    }

    function _callToken(address token, bytes memory data) internal {
        (bool success, bytes memory result) = token.call(data);
        assertTrue(success);
        assertTrue(result.length == 0 || (result.length >= 32 && abi.decode(result, (bool))));
    }
}
