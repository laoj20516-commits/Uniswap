// SPDX-License-Identifier: MIT
pragma solidity ^0.8.15;

import {Test, stdJson, console2} from "forge-std/Test.sol";
import {ISignatureTransfer} from "../permit2/src/interfaces/ISignatureTransfer.sol";
import {Permit2} from "../permit2/src/Permit2.sol";
import {IAllowanceTransfer} from "../permit2/src/interfaces/IAllowanceTransfer.sol";
import {PermitHash} from "../permit2/src/libraries/PermitHash.sol";
import {MockERC20} from "./mock/MockERC20.sol";
import {MockWitness} from "./mock/MockWitness.sol";

contract Permit2Test is Test {
    using stdJson for string;
    using PermitHash for IAllowanceTransfer.PermitSingle;
    using PermitHash for IAllowanceTransfer.PermitBatch;
    using PermitHash for ISignatureTransfer.PermitTransferFrom;
    using PermitHash for ISignatureTransfer.PermitBatchTransferFrom;

    address constant SPENDER = address(1);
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
            spender: SPENDER,
            sigDeadline: EXPIRATION
        });
        
        bytes32 msgHash = permit2.DOMAIN_SEPARATOR();
        bytes32 structHash = permitSingle.hash();
        bytes32 finalHash = keccak256(abi.encodePacked("\x19\x01", msgHash, structHash));
        
        permit2.permit(from, permitSingle, sign(finalHash));

        (uint160 amount, uint48 expiry, uint48 nonce) = permit2.allowance(from, address(token), SPENDER);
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
            spender: SPENDER, 
            sigDeadline: EXPIRATION
        });
        
        bytes32 msgHash = permit2.DOMAIN_SEPARATOR();
        bytes32 structHash = permitBatch.hash();
        bytes32 finalHash = keccak256(abi.encodePacked("\x19\x01", msgHash, structHash));

        permit2.permit(from, permitBatch, sign(finalHash));

        (uint160 amount, uint48 expiry, uint48 nonce) = permit2.allowance(from, address(token), SPENDER);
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
        
        // 输出测试环境信息
        logTestEnvironment("testSignatureTransfer");
        
        // 使用通用函数生成 EIP-712 签名
        bytes memory signature = generateEIP712Signature(permit, fromPrivateKey);
        
        // 验证签名（可选，用于调试�?
        vm.startPrank(SPENDER);
        bytes32 structHash = permit.hash();
        bytes32 domainSeparator = permit2.DOMAIN_SEPARATOR();
        bytes32 finalHash = keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
        vm.stopPrank();
        verifySignature(finalHash, signature, from);

        // 执行 permit transfer（msg.sender 必须�?SPENDER�?
        vm.prank(SPENDER);
        ISignatureTransfer.SignatureTransferDetails memory details =
            ISignatureTransfer.SignatureTransferDetails({to: address(SPENDER), requestedAmount: AMOUNT});
        permit2.permitTransferFrom(permit, details, from, signature);

        // 验证转移结果
        assertEq(token.balanceOf(address(SPENDER)), AMOUNT, unicode"SPENDER 应该收到代币");
        assertEq(token.balanceOf(address(from)), 0, unicode"Owner 应该没有剩余代币");
        console2.log(unicode"�?testSignatureTransfer 测试通过�?);
    }

    function testSignatureTransferBatch() public {
        ISignatureTransfer.TokenPermissions[] memory permitted = new ISignatureTransfer.TokenPermissions[](1);
        permitted[0] = ISignatureTransfer.TokenPermissions({token: address(token), amount: AMOUNT});

        ISignatureTransfer.PermitBatchTransferFrom memory permit = ISignatureTransfer.PermitBatchTransferFrom({
            permitted: permitted, 
            nonce: 0, 
            deadline: EXPIRATION
        });
        
        // 输出测试环境信息
        logTestEnvironment("testSignatureTransferBatch");
        
        // 使用通用函数生成批量 EIP-712 签名
        bytes memory signature = generateEIP712SignatureBatch(permit, fromPrivateKey);
        
        // 验证签名（可选，用于调试�?
        vm.startPrank(SPENDER);
        bytes32 structHash = permit.hash();
        bytes32 domainSeparator = permit2.DOMAIN_SEPARATOR();
        bytes32 finalHash = keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
        vm.stopPrank();
        verifySignature(finalHash, signature, from);

        ISignatureTransfer.SignatureTransferDetails[] memory details =
            new ISignatureTransfer.SignatureTransferDetails[](1);
        details[0] = ISignatureTransfer.SignatureTransferDetails({to: address(SPENDER), requestedAmount: AMOUNT});

        token.mint(from, AMOUNT);

        // 执行 permit transfer（msg.sender 必须�?SPENDER�?
        vm.prank(SPENDER);
        permit2.permitTransferFrom(permit, details, from, signature);

        // 验证转移结果
        assertEq(token.balanceOf(address(SPENDER)), AMOUNT, "SPENDER should have received tokens");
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
        string memory witnessTypeString = "MockWitness witness)MockWitness(uint256 mock)TokenPermissions(address token,uint256 amount)";
        
        // 输出测试环境信息
        logTestEnvironment("testSignatureTransferWitness");
        
        // 使用通用函数生成带见证的 EIP-712 签名
        bytes memory signature = generateEIP712SignatureWithWitness(permit, witness, witnessTypeString, fromPrivateKey);
        
        // 验证签名（可选，用于调试�?
        vm.startPrank(SPENDER);
        bytes32 structHash = permit.hashWithWitness(witness, witnessTypeString);
        bytes32 domainSeparator = permit2.DOMAIN_SEPARATOR();
        bytes32 finalHash = keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
        vm.stopPrank();
        verifySignature(finalHash, signature, from);

        // 执行带见证的 permit transfer（msg.sender 必须�?SPENDER�?
        vm.prank(SPENDER);
        ISignatureTransfer.SignatureTransferDetails memory details =
            ISignatureTransfer.SignatureTransferDetails({to: address(SPENDER), requestedAmount: AMOUNT});
        permit2.permitWitnessTransferFrom(
            permit,
            details,
            from,
            witness,
            witnessTypeString,
            signature
        );

        // 验证转移结果
        assertEq(token.balanceOf(address(SPENDER)), AMOUNT, "SPENDER should have received tokens");
        assertEq(token.balanceOf(address(from)), 0, "Owner should have no tokens left");
        console2.log("[PASS] testSignatureTransferWitness passed!");
    }

    // ========== 通用签名和调试函�?==========
    
    /// @notice 生成 EIP-712 签名（标准范式）
    /// @param permit 要签名的 permit 结构�?
    /// @param ownerPrivateKey 签名者私�?
    /// @return signature 签名
    function generateEIP712Signature(
        ISignatureTransfer.PermitTransferFrom memory permit,
        uint256 ownerPrivateKey
    ) internal returns (bytes memory signature) {
        // 1. 设置 spender 角色（影�?msg.sender�?
        vm.startPrank(SPENDER);
        
        // 2. 构�?structHash，msg.sender = spender
        bytes32 structHash = permit.hash();
        
        // 3. 域分隔符
        bytes32 domainSeparator = permit2.DOMAIN_SEPARATOR();
        
        // 4. EIP-712 最终hash
        bytes32 finalHash = keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
        
        // 5. �?owner 的私钥对 finalHash 签名
        signature = sign(finalHash);
        
        vm.stopPrank();
        
        return signature;
    }

    /// @notice 生成带见证的 EIP-712 签名
    /// @param permit 要签名的 permit 结构�?
    /// @param witness 见证数据
    /// @param witnessTypeString 见证类型字符�?
    /// @param ownerPrivateKey 签名者私�?
    /// @return signature 签名
    function generateEIP712SignatureWithWitness(
        ISignatureTransfer.PermitTransferFrom memory permit,
        bytes32 witness,
        string memory witnessTypeString,
        uint256 ownerPrivateKey
    ) internal returns (bytes memory signature) {
        // 1. 设置 spender 角色（影�?msg.sender�?
        vm.startPrank(SPENDER);
        
        // 2. 构造带见证�?structHash，msg.sender = spender
        bytes32 structHash = permit.hashWithWitness(witness, witnessTypeString);
        
        // 3. 域分隔符
        bytes32 domainSeparator = permit2.DOMAIN_SEPARATOR();
        
        // 4. EIP-712 最终hash
        bytes32 finalHash = keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
        
        // 5. �?owner 的私钥对 finalHash 签名
        signature = sign(finalHash);
        
        vm.stopPrank();
        
        return signature;
    }

    /// @notice 验证签名并输出调试信�?
    /// @param finalHash EIP-712 最终哈�?
    /// @param signature 签名
    /// @param expectedSigner 期望的签名者地址
    function verifySignature(bytes32 finalHash, bytes memory signature, address expectedSigner) internal pure {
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

    /// @notice 输出测试环境信息
    /// @param testName 测试名称
    function logTestEnvironment(string memory testName) internal view {
        console2.log("=== Test Environment:", testName, "===");
        console2.log("Owner address:", from);
        console2.log("SPENDER address:", SPENDER);
        console2.log("Permit2 address:", address(permit2));
        console2.log("Token address:", address(token));
        console2.log("Current msg.sender:", msg.sender);
    }

    /// @notice 生成批量转移�?EIP-712 签名
    /// @param permit 要签名的批量 permit 结构�?
    /// @param ownerPrivateKey 签名者私�?
    /// @return signature 签名
    function generateEIP712SignatureBatch(
        ISignatureTransfer.PermitBatchTransferFrom memory permit,
        uint256 ownerPrivateKey
    ) internal returns (bytes memory signature) {
        // 1. 设置 spender 角色（影�?msg.sender�?
        vm.startPrank(SPENDER);
        
        // 2. 构�?structHash，msg.sender = spender
        bytes32 structHash = permit.hash();
        
        // 3. 域分隔符
        bytes32 domainSeparator = permit2.DOMAIN_SEPARATOR();
        
        // 4. EIP-712 最终hash
        bytes32 finalHash = keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
        
        // 5. �?owner 的私钥对 finalHash 签名
        signature = sign(finalHash);
        
        vm.stopPrank();
        
        return signature;
    }

    /// @notice 运行所有测试的完整流程
    function testAllSignatureTransfers() public {
        console2.log("[START] Starting all signature transfer tests...");
        
        // 测试基础签名转移
        testSignatureTransfer();
        
        // 测试批量签名转移
        testSignatureTransferBatch();
        
        // 测试带见证的签名转移
        testSignatureTransferWitness();
        
        console2.log("[SUCCESS] All signature transfer tests completed successfully!");
    }

    // ========== 基础签名函数 ==========
    
    function sign(bytes32 msgHash) public view returns (bytes memory sig) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(fromPrivateKey, msgHash);
        return bytes.concat(r, s, bytes1(v));
    }
}
