// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test, console2} from "forge-std/Test.sol";
import {ISignatureTransfer} from "../../permit2/src/interfaces/ISignatureTransfer.sol";
import {Permit2} from "../../permit2/src/Permit2.sol";
import {IAllowanceTransfer} from "../../permit2/src/interfaces/IAllowanceTransfer.sol";
import {PermitHash} from "../../permit2/src/libraries/PermitHash.sol";
import {TestEIP712Utils} from "../utils/TestEIP712Utils.sol";
import {MockERC20} from "../mock/MockERC20.sol";
import {MockWitness} from "../mock/MockWitness.sol";

/// @title Permit2TestTemplate
/// @notice Example tests using `TestEIP712Utils` for EIP-712 flows.
contract Permit2TestTemplate is Test {
    using PermitHash for IAllowanceTransfer.PermitSingle;
    using PermitHash for IAllowanceTransfer.PermitBatch;

    address constant ALLOWANCE_SPENDER = address(1);
    address constant RECIPIENT = address(0xB0B);
    uint48 constant EXPIRATION = 10000000000000;
    uint256 constant AMOUNT = 1 ether;

    address owner;
    uint256 ownerPrivateKey;
    Permit2 permit2;
    MockERC20 token;

    function setUp() public {
        ownerPrivateKey = 0x1234;
        owner = vm.addr(ownerPrivateKey);

        permit2 = new Permit2{salt: 0x00}();
        token = new MockERC20{salt: 0x00}();

        vm.prank(owner);
        token.approve(address(permit2), type(uint256).max);
    }

    function testSignatureTransfer_WithUtils() public {
        token.mint(owner, AMOUNT);

        ISignatureTransfer.PermitTransferFrom memory permit = ISignatureTransfer.PermitTransferFrom({
            permitted: ISignatureTransfer.TokenPermissions({token: address(token), amount: AMOUNT}),
            nonce: 0,
            deadline: EXPIRATION
        });

        TestEIP712Utils.logTestEnvironment("testSignatureTransfer_WithUtils", owner, address(this), address(permit2));

        bytes32 domainSeparator = permit2.DOMAIN_SEPARATOR();
        bytes32 structHash = TestEIP712Utils.structHashPermitTransferFrom(permit, address(this));
        bytes memory signature =
            TestEIP712Utils.generateEIP712Signature(vm, domainSeparator, structHash, ownerPrivateKey);

        bytes32 finalHash = TestEIP712Utils.generateEIP712Hash(domainSeparator, structHash);
        TestEIP712Utils.logSignatureVerification(finalHash, signature, owner);

        ISignatureTransfer.SignatureTransferDetails memory details =
            ISignatureTransfer.SignatureTransferDetails({to: RECIPIENT, requestedAmount: AMOUNT});
        permit2.permitTransferFrom(permit, details, owner, signature);

        assertEq(token.balanceOf(RECIPIENT), AMOUNT, "Recipient should have received tokens");
        assertEq(token.balanceOf(owner), 0, "Owner should have no tokens left");
        console2.log("[PASS] testSignatureTransfer_WithUtils passed!");
    }

    function testSignatureTransferWitness_WithUtils() public {
        token.mint(owner, AMOUNT);

        ISignatureTransfer.PermitTransferFrom memory permit = ISignatureTransfer.PermitTransferFrom({
            permitted: ISignatureTransfer.TokenPermissions({token: address(token), amount: AMOUNT}),
            nonce: 0,
            deadline: EXPIRATION
        });

        bytes32 witness = MockWitness.hash(0);
        string memory witnessTypeString =
            "MockWitness witness)MockWitness(uint256 mock)TokenPermissions(address token,uint256 amount)";

        TestEIP712Utils.logTestEnvironment(
            "testSignatureTransferWitness_WithUtils", owner, address(this), address(permit2)
        );

        bytes32 domainSeparator = permit2.DOMAIN_SEPARATOR();
        bytes memory signature = TestEIP712Utils.generateEIP712SignatureWithWitness(
            vm, domainSeparator, permit, witness, witnessTypeString, address(this), ownerPrivateKey
        );

        bytes32 structHash =
            TestEIP712Utils.structHashPermitTransferFromWithWitness(permit, witness, witnessTypeString, address(this));
        bytes32 finalHash = TestEIP712Utils.generateEIP712Hash(domainSeparator, structHash);
        TestEIP712Utils.logSignatureVerification(finalHash, signature, owner);

        ISignatureTransfer.SignatureTransferDetails memory details =
            ISignatureTransfer.SignatureTransferDetails({to: RECIPIENT, requestedAmount: AMOUNT});
        permit2.permitWitnessTransferFrom(permit, details, owner, witness, witnessTypeString, signature);

        assertEq(token.balanceOf(RECIPIENT), AMOUNT, "Recipient should have received tokens");
        assertEq(token.balanceOf(owner), 0, "Owner should have no tokens left");
        console2.log("[PASS] testSignatureTransferWitness_WithUtils passed!");
    }

    function testSignatureTransferBatch_WithUtils() public {
        ISignatureTransfer.TokenPermissions[] memory permitted = new ISignatureTransfer.TokenPermissions[](1);
        permitted[0] = ISignatureTransfer.TokenPermissions({token: address(token), amount: AMOUNT});

        ISignatureTransfer.PermitBatchTransferFrom memory permitBatch =
            ISignatureTransfer.PermitBatchTransferFrom({permitted: permitted, nonce: 0, deadline: EXPIRATION});

        TestEIP712Utils.logTestEnvironment(
            "testSignatureTransferBatch_WithUtils", owner, address(this), address(permit2)
        );

        bytes32 domainSeparator = permit2.DOMAIN_SEPARATOR();
        bytes32 structHash = TestEIP712Utils.structHashPermitBatchTransferFrom(permitBatch, address(this));
        bytes memory signature =
            TestEIP712Utils.generateEIP712SignatureBatch(vm, domainSeparator, permitBatch, address(this), ownerPrivateKey);

        bytes32 finalHash = TestEIP712Utils.generateEIP712Hash(domainSeparator, structHash);
        TestEIP712Utils.logSignatureVerification(finalHash, signature, owner);

        ISignatureTransfer.SignatureTransferDetails[] memory details =
            new ISignatureTransfer.SignatureTransferDetails[](1);
        details[0] = ISignatureTransfer.SignatureTransferDetails({to: RECIPIENT, requestedAmount: AMOUNT});

        token.mint(owner, AMOUNT);

        permit2.permitTransferFrom(permitBatch, details, owner, signature);

        assertEq(token.balanceOf(RECIPIENT), AMOUNT, "Recipient should have received tokens");
        assertEq(token.balanceOf(owner), 0, "Owner should have no tokens left");
        console2.log("[PASS] testSignatureTransferBatch_WithUtils passed!");
    }

    function testPermitSingle_WithUtils() public {
        IAllowanceTransfer.PermitSingle memory permitSingle = IAllowanceTransfer.PermitSingle({
            details: IAllowanceTransfer.PermitDetails({
                token: address(token),
                amount: uint160(AMOUNT),
                expiration: EXPIRATION,
                nonce: 0
            }),
            spender: ALLOWANCE_SPENDER,
            sigDeadline: EXPIRATION
        });

        TestEIP712Utils.logTestEnvironment("testPermitSingle_WithUtils", owner, address(this), address(permit2));

        bytes32 domainSeparator = permit2.DOMAIN_SEPARATOR();
        bytes memory signature = TestEIP712Utils.generateEIP712SignaturePermitSingle(
            vm, domainSeparator, permitSingle, ownerPrivateKey
        );

        bytes32 finalHash = TestEIP712Utils.generateEIP712Hash(domainSeparator, permitSingle.hash());
        TestEIP712Utils.logSignatureVerification(finalHash, signature, owner);

        permit2.permit(owner, permitSingle, signature);

        (uint160 amount, uint48 expiry, uint48 nonce) = permit2.allowance(owner, address(token), ALLOWANCE_SPENDER);
        assertEq(amount, uint160(AMOUNT), "Allowance amount should match");
        assertEq(expiry, EXPIRATION, "Allowance expiry should match");
        assertEq(nonce, 1, "Nonce should be incremented");
        console2.log("[PASS] testPermitSingle_WithUtils passed!");
    }

    function testAllWithUtils() public {
        console2.log("[START] Starting all tests with TestEIP712Utils...");

        uint256 snap = vm.snapshot();
        testPermitSingle_WithUtils();
        vm.revertTo(snap);
        testSignatureTransfer_WithUtils();
        vm.revertTo(snap);
        testSignatureTransferBatch_WithUtils();
        vm.revertTo(snap);
        testSignatureTransferWitness_WithUtils();

        console2.log("[SUCCESS] All tests with TestEIP712Utils completed successfully!");
    }
}
