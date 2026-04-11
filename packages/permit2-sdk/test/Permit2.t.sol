// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test, stdJson, console2} from "forge-std/Test.sol";
import {ISignatureTransfer} from "../permit2/src/interfaces/ISignatureTransfer.sol";
import {Permit2} from "../permit2/src/Permit2.sol";
import {IAllowanceTransfer} from "../permit2/src/interfaces/IAllowanceTransfer.sol";
import {PermitHash} from "../permit2/src/libraries/PermitHash.sol";
import {TestEIP712Utils} from "./utils/TestEIP712Utils.sol";
import {MockERC20} from "./mock/MockERC20.sol";
import {MockWitness} from "./mock/MockWitness.sol";

contract Permit2Test is Test {
    using stdJson for string;
    using PermitHash for IAllowanceTransfer.PermitSingle;
    using PermitHash for IAllowanceTransfer.PermitBatch;

    /// @dev Allowance `spender` field (embedded in typed data; not `msg.sender` for Permit2 allowance flow).
    address constant ALLOWANCE_SPENDER = address(1);
    /// @dev Recipient of tokens in signature-transfer tests.
    address constant RECIPIENT = address(0xB0B);
    uint48 constant EXPIRATION = 10000000000000;
    uint256 constant AMOUNT = 1 ether;

    address from;
    uint256 fromPrivateKey;
    Permit2 permit2;
    MockERC20 token;

    function setUp() public {
        fromPrivateKey = 0x1234;
        from = vm.addr(fromPrivateKey);
        permit2 = new Permit2{salt: 0x00}();
        token = new MockERC20{salt: 0x00}();

        vm.prank(from);
        token.approve(address(permit2), type(uint256).max);
    }

    function testPermit() public {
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

        bytes32 msgHash = permit2.DOMAIN_SEPARATOR();
        bytes32 structHash = permitSingle.hash();
        bytes32 finalHash = keccak256(abi.encodePacked("\x19\x01", msgHash, structHash));

        permit2.permit(from, permitSingle, sign(finalHash));

        (uint160 amount, uint48 expiry, uint48 nonce) = permit2.allowance(from, address(token), ALLOWANCE_SPENDER);
        assertEq(amount, uint160(AMOUNT));
        assertEq(expiry, EXPIRATION);
        assertEq(nonce, 1);
    }

    function testPermitBatch() public {
        IAllowanceTransfer.PermitDetails[] memory details = new IAllowanceTransfer.PermitDetails[](1);
        details[0] = IAllowanceTransfer.PermitDetails({
            token: address(token),
            amount: uint160(AMOUNT),
            expiration: EXPIRATION,
            nonce: 0
        });

        IAllowanceTransfer.PermitBatch memory permitBatch = IAllowanceTransfer.PermitBatch({
            details: details,
            spender: ALLOWANCE_SPENDER,
            sigDeadline: EXPIRATION
        });

        bytes32 msgHash = permit2.DOMAIN_SEPARATOR();
        bytes32 structHash = permitBatch.hash();
        bytes32 finalHash = keccak256(abi.encodePacked("\x19\x01", msgHash, structHash));

        permit2.permit(from, permitBatch, sign(finalHash));

        (uint160 amount, uint48 expiry, uint48 nonce) = permit2.allowance(from, address(token), ALLOWANCE_SPENDER);
        assertEq(amount, uint160(AMOUNT));
        assertEq(expiry, EXPIRATION);
        assertEq(nonce, 1);
    }

    function testSignatureTransfer() public {
        token.mint(from, AMOUNT);

        ISignatureTransfer.PermitTransferFrom memory permit = ISignatureTransfer.PermitTransferFrom({
            permitted: ISignatureTransfer.TokenPermissions({token: address(token), amount: AMOUNT}),
            nonce: 0,
            deadline: EXPIRATION
        });

        logTestEnvironment("testSignatureTransfer");

        bytes memory signature = generateEIP712Signature(permit);

        bytes32 structHash = TestEIP712Utils.structHashPermitTransferFrom(permit, address(this));
        bytes32 domainSeparator = permit2.DOMAIN_SEPARATOR();
        bytes32 finalHash = keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
        verifySignature(finalHash, signature, from);

        ISignatureTransfer.SignatureTransferDetails memory details =
            ISignatureTransfer.SignatureTransferDetails({to: RECIPIENT, requestedAmount: AMOUNT});
        permit2.permitTransferFrom(permit, details, from, signature);

        assertEq(token.balanceOf(RECIPIENT), AMOUNT, "Recipient should have received tokens");
        assertEq(token.balanceOf(address(from)), 0, "Owner should have no tokens left");
        console2.log("[PASS] testSignatureTransfer passed!");
    }

    function testSignatureTransferBatch() public {
        ISignatureTransfer.TokenPermissions[] memory permitted = new ISignatureTransfer.TokenPermissions[](1);
        permitted[0] = ISignatureTransfer.TokenPermissions({token: address(token), amount: AMOUNT});

        ISignatureTransfer.PermitBatchTransferFrom memory permit =
            ISignatureTransfer.PermitBatchTransferFrom({permitted: permitted, nonce: 0, deadline: EXPIRATION});

        logTestEnvironment("testSignatureTransferBatch");

        bytes memory signature = generateEIP712SignatureBatch(permit);

        bytes32 structHash = TestEIP712Utils.structHashPermitBatchTransferFrom(permit, address(this));
        bytes32 domainSeparator = permit2.DOMAIN_SEPARATOR();
        bytes32 finalHash = keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
        verifySignature(finalHash, signature, from);

        ISignatureTransfer.SignatureTransferDetails[] memory details =
            new ISignatureTransfer.SignatureTransferDetails[](1);
        details[0] = ISignatureTransfer.SignatureTransferDetails({to: RECIPIENT, requestedAmount: AMOUNT});

        token.mint(from, AMOUNT);

        permit2.permitTransferFrom(permit, details, from, signature);

        assertEq(token.balanceOf(RECIPIENT), AMOUNT, "Recipient should have received tokens");
        assertEq(token.balanceOf(address(from)), 0, "Owner should have no tokens left");
        console2.log("[PASS] testSignatureTransferBatch passed!");
    }

    function testSignatureTransferWitness() public {
        token.mint(from, AMOUNT);

        ISignatureTransfer.PermitTransferFrom memory permit = ISignatureTransfer.PermitTransferFrom({
            permitted: ISignatureTransfer.TokenPermissions({token: address(token), amount: AMOUNT}),
            nonce: 0,
            deadline: EXPIRATION
        });

        bytes32 witness = MockWitness.hash(0);
        string memory witnessTypeString =
            "MockWitness witness)MockWitness(uint256 mock)TokenPermissions(address token,uint256 amount)";

        logTestEnvironment("testSignatureTransferWitness");

        bytes memory signature = generateEIP712SignatureWithWitness(permit, witness, witnessTypeString);

        bytes32 structHash =
            TestEIP712Utils.structHashPermitTransferFromWithWitness(permit, witness, witnessTypeString, address(this));
        bytes32 domainSeparator = permit2.DOMAIN_SEPARATOR();
        bytes32 finalHash = keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
        verifySignature(finalHash, signature, from);

        ISignatureTransfer.SignatureTransferDetails memory details =
            ISignatureTransfer.SignatureTransferDetails({to: RECIPIENT, requestedAmount: AMOUNT});
        permit2.permitWitnessTransferFrom(permit, details, from, witness, witnessTypeString, signature);

        assertEq(token.balanceOf(RECIPIENT), AMOUNT, "Recipient should have received tokens");
        assertEq(token.balanceOf(address(from)), 0, "Owner should have no tokens left");
        console2.log("[PASS] testSignatureTransferWitness passed!");
    }

    function generateEIP712Signature(ISignatureTransfer.PermitTransferFrom memory permit)
        internal
        view
        returns (bytes memory signature)
    {
        bytes32 structHash = TestEIP712Utils.structHashPermitTransferFrom(permit, address(this));
        bytes32 domainSeparator = permit2.DOMAIN_SEPARATOR();
        bytes32 finalHash = keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
        return sign(finalHash);
    }

    function generateEIP712SignatureWithWitness(
        ISignatureTransfer.PermitTransferFrom memory permit,
        bytes32 witness,
        string memory witnessTypeString
    ) internal view returns (bytes memory signature) {
        bytes32 structHash =
            TestEIP712Utils.structHashPermitTransferFromWithWitness(permit, witness, witnessTypeString, address(this));
        bytes32 domainSeparator = permit2.DOMAIN_SEPARATOR();
        bytes32 finalHash = keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
        return sign(finalHash);
    }

    function verifySignature(bytes32 finalHash, bytes memory signature, address expectedSigner) internal view {
        (bytes32 r, bytes32 s) = abi.decode(signature, (bytes32, bytes32));
        uint8 v = uint8(signature[64]);
        address recoveredSigner = ecrecover(finalHash, v, r, s);

        console2.log("=== Signature Verification ===");
        console2.log("Final hash:", uint256(finalHash));
        console2.log("Recovered signer:", recoveredSigner);
        console2.log("Expected signer:", expectedSigner);
        console2.log("Signature valid:", recoveredSigner == expectedSigner);

        require(recoveredSigner == expectedSigner, "Signature verification failed");
    }

    function logTestEnvironment(string memory testName) internal view {
        console2.log("=== Test Environment:", testName, "===");
        console2.log("Owner address:", from);
        console2.log("PermitTransfer caller (this test contract):", address(this));
        console2.log("Permit2 address:", address(permit2));
        console2.log("Token address:", address(token));
        console2.log("Current msg.sender:", msg.sender);
    }

    function generateEIP712SignatureBatch(ISignatureTransfer.PermitBatchTransferFrom memory permit)
        internal
        view
        returns (bytes memory signature)
    {
        bytes32 structHash = TestEIP712Utils.structHashPermitBatchTransferFrom(permit, address(this));
        bytes32 domainSeparator = permit2.DOMAIN_SEPARATOR();
        bytes32 finalHash = keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
        return sign(finalHash);
    }

    function testAllSignatureTransfers() public {
        console2.log("[START] Starting all signature transfer tests...");

        uint256 snap = vm.snapshot();
        testSignatureTransfer();
        vm.revertTo(snap);
        testSignatureTransferBatch();
        vm.revertTo(snap);
        testSignatureTransferWitness();

        console2.log("[SUCCESS] All signature transfer tests completed successfully!");
    }

    function sign(bytes32 msgHash) public view returns (bytes memory sig) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(fromPrivateKey, msgHash);
        return bytes.concat(r, s, bytes1(v));
    }
}
