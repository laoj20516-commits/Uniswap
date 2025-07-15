// SPDX-License-Identifier: MIT
pragma solidity ^0.8.15;

import {Vm} from "forge-std/Vm.sol";
import {console2} from "forge-std/console2.sol";
import {ISignatureTransfer} from "../../permit2/src/interfaces/ISignatureTransfer.sol";
import {IAllowanceTransfer} from "../../permit2/src/interfaces/IAllowanceTransfer.sol";
import {PermitHash} from "../../permit2/src/libraries/PermitHash.sol";

/**
 * @title TestEIP712Utils
 * @notice 通用 EIP-712 测试工具�?- "一套走天下"
 * @dev 适用于所有基�?EIP-712 + msg.sender 的合约测�?
 * @author Your Team
 */
library TestEIP712Utils {
    using PermitHash for ISignatureTransfer.PermitTransferFrom;
    using PermitHash for ISignatureTransfer.PermitBatchTransferFrom;
    using PermitHash for IAllowanceTransfer.PermitSingle;
    using PermitHash for IAllowanceTransfer.PermitBatch;
    
    // ========== 核心签名生成函数 ==========
    
    /**
     * @notice 生成基础 EIP-712 签名（标准范式）
     * @param vm Foundry Vm 实例
     * @param spender 执行合约调用的地址（msg.sender�?
     * @param domainSeparator EIP-712 域分隔符
     * @param structHash 结构体哈�?
     * @param signerSk 签名者私�?
     * @return signature 签名
     */
    function generateEIP712Signature(
        Vm vm,
        address spender,
        bytes32 domainSeparator,
        bytes32 structHash,
        uint256 signerSk
    ) internal returns (bytes memory signature) {
        vm.startPrank(spender);
        bytes32 finalHash = keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(signerSk, finalHash);
        vm.stopPrank();
        return abi.encodePacked(r, s, v);
    }

    /**
     * @notice 生成带见证的 EIP-712 签名
     * @param vm Foundry Vm 实例
     * @param spender 执行合约调用的地址（msg.sender�?
     * @param domainSeparator EIP-712 域分隔符
     * @param permit PermitTransferFrom 结构�?
     * @param witness 见证数据
     * @param witnessTypeString 见证类型字符�?
     * @param signerSk 签名者私�?
     * @return signature 签名
     */
    function generateEIP712SignatureWithWitness(
        Vm vm,
        address spender,
        bytes32 domainSeparator,
        ISignatureTransfer.PermitTransferFrom memory permit,
        bytes32 witness,
        string memory witnessTypeString,
        uint256 signerSk
    ) internal returns (bytes memory signature) {
        vm.startPrank(spender);
        bytes32 structHash = permit.hashWithWitness(witness, witnessTypeString);
        bytes32 finalHash = keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(signerSk, finalHash);
        vm.stopPrank();
        return abi.encodePacked(r, s, v);
    }

    /**
     * @notice 生成批量转移�?EIP-712 签名
     * @param vm Foundry Vm 实例
     * @param spender 执行合约调用的地址（msg.sender�?
     * @param domainSeparator EIP-712 域分隔符
     * @param permitBatch PermitBatchTransferFrom 结构�?
     * @param signerSk 签名者私�?
     * @return signature 签名
     */
    function generateEIP712SignatureBatch(
        Vm vm,
        address spender,
        bytes32 domainSeparator,
        ISignatureTransfer.PermitBatchTransferFrom memory permitBatch,
        uint256 signerSk
    ) internal returns (bytes memory signature) {
        vm.startPrank(spender);
        bytes32 structHash = permitBatch.hash();
        bytes32 finalHash = keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(signerSk, finalHash);
        vm.stopPrank();
        return abi.encodePacked(r, s, v);
    }

    /**
     * @notice 生成带见证的批量转移 EIP-712 签名
     * @param vm Foundry Vm 实例
     * @param spender 执行合约调用的地址（msg.sender�?
     * @param domainSeparator EIP-712 域分隔符
     * @param permitBatch PermitBatchTransferFrom 结构�?
     * @param witness 见证数据
     * @param witnessTypeString 见证类型字符�?
     * @param signerSk 签名者私�?
     * @return signature 签名
     */
    function generateEIP712SignatureBatchWithWitness(
        Vm vm,
        address spender,
        bytes32 domainSeparator,
        ISignatureTransfer.PermitBatchTransferFrom memory permitBatch,
        bytes32 witness,
        string memory witnessTypeString,
        uint256 signerSk
    ) internal returns (bytes memory signature) {
        vm.startPrank(spender);
        bytes32 structHash = permitBatch.hashWithWitness(witness, witnessTypeString);
        bytes32 finalHash = keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(signerSk, finalHash);
        vm.stopPrank();
        return abi.encodePacked(r, s, v);
    }

    // ========== AllowanceTransfer 相关签名 ==========
    
    /**
     * @notice 生成单次授权�?EIP-712 签名
     * @param vm Foundry Vm 实例
     * @param spender 执行合约调用的地址（msg.sender�?
     * @param domainSeparator EIP-712 域分隔符
     * @param permitSingle PermitSingle 结构�?
     * @param signerSk 签名者私�?
     * @return signature 签名
     */
    function generateEIP712SignaturePermitSingle(
        Vm vm,
        address spender,
        bytes32 domainSeparator,
        IAllowanceTransfer.PermitSingle memory permitSingle,
        uint256 signerSk
    ) internal returns (bytes memory signature) {
        vm.startPrank(spender);
        bytes32 structHash = permitSingle.hash();
        bytes32 finalHash = keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(signerSk, finalHash);
        vm.stopPrank();
        return abi.encodePacked(r, s, v);
    }

    /**
     * @notice 生成批量授权�?EIP-712 签名
     * @param vm Foundry Vm 实例
     * @param spender 执行合约调用的地址（msg.sender�?
     * @param domainSeparator EIP-712 域分隔符
     * @param permitBatch PermitBatch 结构�?
     * @param signerSk 签名者私�?
     * @return signature 签名
     */
    function generateEIP712SignaturePermitBatch(
        Vm vm,
        address spender,
        bytes32 domainSeparator,
        IAllowanceTransfer.PermitBatch memory permitBatch,
        uint256 signerSk
    ) internal returns (bytes memory signature) {
        vm.startPrank(spender);
        bytes32 structHash = permitBatch.hash();
        bytes32 finalHash = keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(signerSk, finalHash);
        vm.stopPrank();
        return abi.encodePacked(r, s, v);
    }

    // ========== 通用工具函数 ==========
    
    /**
     * @notice 验证签名并输出调试信�?
     * @param finalHash EIP-712 最终哈�?
     * @param signature 签名
     * @param expectedSigner 期望的签名者地址
     * @return isValid 签名是否有效
     */
    function verifySignature(
        bytes32 finalHash,
        bytes memory signature,
        address expectedSigner
    ) internal pure returns (bool isValid) {
        require(signature.length == 65, "Invalid signature length");
        
        (bytes32 r, bytes32 s) = abi.decode(signature, (bytes32, bytes32));
        uint8 v = uint8(signature[64]);
        
        // 处理 v �?
        if (v < 27) v += 27;
        require(v == 27 || v == 28, "Invalid signature 'v' value");
        
        address recoveredSigner = ecrecover(finalHash, v, r, s);
        isValid = recoveredSigner == expectedSigner;
        
        return isValid;
    }

    /**
     * @notice 输出详细的签名验证信�?
     * @param finalHash EIP-712 最终哈�?
     * @param signature 签名
     * @param expectedSigner 期望的签名者地址
     */
    function logSignatureVerification(
        bytes32 finalHash,
        bytes memory signature,
        address expectedSigner
    ) internal pure {
        (bytes32 r, bytes32 s) = abi.decode(signature, (bytes32, bytes32));
        uint8 v = uint8(signature[64]);
        address recoveredSigner = ecrecover(finalHash, v, r, s);
        
        console2.log("=== Signature Verification ===");
        console2.log("Final hash:", uint256(finalHash));
        console2.log("Recovered signer:", recoveredSigner);
        console2.log("Expected signer:", expectedSigner);
        console2.log("Signature valid:", recoveredSigner == expectedSigner);
    }

    /**
     * @notice 输出测试环境信息
     * @param testName 测试名称
     * @param owner 所有者地址
     * @param spender 执行者地址
     * @param contractAddress 合约地址
     */
    function logTestEnvironment(
        string memory testName,
        address owner,
        address spender,
        address contractAddress
    ) internal view {
        console2.log("=== Test Environment:", testName, "===");
        console2.log("Owner address:", owner);
        console2.log("Spender address:", spender);
        console2.log("Contract address:", contractAddress);
        console2.log("Current msg.sender:", msg.sender);
    }

    /**
     * @notice 生成 EIP-712 最终哈�?
     * @param domainSeparator 域分隔符
     * @param structHash 结构体哈�?
     * @return finalHash EIP-712 最终哈�?
     */
    function generateEIP712Hash(
        bytes32 domainSeparator,
        bytes32 structHash
    ) internal pure returns (bytes32 finalHash) {
        return keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
    }
} 
