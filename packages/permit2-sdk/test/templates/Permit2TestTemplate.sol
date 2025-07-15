// SPDX-License-Identifier: MIT
pragma solidity ^0.8.15;

import {Test, console2} from "forge-std/Test.sol";
import {ISignatureTransfer} from "../../permit2/src/interfaces/ISignatureTransfer.sol";
import {Permit2} from "../../permit2/src/Permit2.sol";
import {IAllowanceTransfer} from "../../permit2/src/interfaces/IAllowanceTransfer.sol";
import {PermitHash} from "../../permit2/src/libraries/PermitHash.sol";
import {TestEIP712Utils} from "../utils/TestEIP712Utils.sol";
import {MockERC20} from "../mock/MockERC20.sol";
import {MockWitness} from "../mock/MockWitness.sol";

/**
 * @title Permit2TestTemplate
 * @notice 标准化的 Permit2 测试模板 - 使用 TestEIP712Utils 工具�?
 * @dev 展示如何使用通用 EIP-712 测试工具�?
 * @author Your Team
 */
contract Permit2TestTemplate is Test {
    using TestEIP712Utils for *;
    using PermitHash for IAllowanceTransfer.PermitSingle;
    using PermitHash for IAllowanceTransfer.PermitBatch;
    using PermitHash for ISignatureTransfer.PermitTransferFrom;
    using PermitHash for ISignatureTransfer.PermitBatchTransferFrom;

    // ========== 测试常量 ==========
    address constant SPENDER = address(1);
    uint48 constant EXPIRATION = 10000000000000;
    uint256 constant AMOUNT = 1 ether;

    // ========== 测试变量 ==========
    address owner;
    uint256 ownerPrivateKey;
    Permit2 permit2;
    MockERC20 token;

    // ========== 设置函数 ==========
    function setUp() public {
        // 生成测试账户
        ownerPrivateKey = 0x1234;
        owner = vm.addr(ownerPrivateKey);
        
        // 部署合约
        permit2 = new Permit2{salt: 0x00}();
        token = new MockERC20{salt: 0x00}();

        // 授权
        vm.prank(owner);
        token.approve(address(permit2), type(uint256).max);
    }

    // ========== 标准测试模板 ==========

    /**
     * @notice 基础签名转移测试 - 使用工具�?
     */
    function testSignatureTransfer_WithUtils() public {
        // 1. 准备测试数据
        token.mint(owner, AMOUNT);
        
        ISignatureTransfer.PermitTransferFrom memory permit = ISignatureTransfer.PermitTransferFrom({
            permitted: ISignatureTransfer.TokenPermissions({token: address(token), amount: AMOUNT}),
            nonce: 0,
            deadline: EXPIRATION
        });

        // 2. 输出测试环境信息
        TestEIP712Utils.logTestEnvironment("testSignatureTransfer_WithUtils", owner, SPENDER, address(permit2));

        // 3. 生成签名（使用工具库�?
        bytes32 domainSeparator = permit2.DOMAIN_SEPARATOR();
        bytes memory signature = TestEIP712Utils.generateEIP712Signature(
            vm,
            SPENDER,
            domainSeparator,
            permit.hash(),
            ownerPrivateKey
        );

        // 4. 验证签名（可选）
        bytes32 finalHash = TestEIP712Utils.generateEIP712Hash(domainSeparator, permit.hash());
        TestEIP712Utils.logSignatureVerification(finalHash, signature, owner);

        // 5. 执行转移
        vm.prank(SPENDER);
        ISignatureTransfer.SignatureTransferDetails memory details =
            ISignatureTransfer.SignatureTransferDetails({to: address(SPENDER), requestedAmount: AMOUNT});
        permit2.permitTransferFrom(permit, details, owner, signature);

        // 6. 验证结果
        assertEq(token.balanceOf(address(SPENDER)), AMOUNT, "SPENDER should have received tokens");
        assertEq(token.balanceOf(owner), 0, "Owner should have no tokens left");
        console2.log("[PASS] testSignatureTransfer_WithUtils passed!");
    }

    /**
     * @notice 带见证的签名转移测试 - 使用工具�?
     */
    function testSignatureTransferWitness_WithUtils() public {
        // 1. 准备测试数据
        token.mint(owner, AMOUNT);
        
        ISignatureTransfer.PermitTransferFrom memory permit = ISignatureTransfer.PermitTransferFrom({
            permitted: ISignatureTransfer.TokenPermissions({token: address(token), amount: AMOUNT}),
            nonce: 0,
            deadline: EXPIRATION
        });
        
        bytes32 witness = MockWitness.hash(0);
        string memory witnessTypeString = "MockWitness witness)MockWitness(uint256 mock)TokenPermissions(address token,uint256 amount)";

        // 2. 输出测试环境信息
        TestEIP712Utils.logTestEnvironment("testSignatureTransferWitness_WithUtils", owner, SPENDER, address(permit2));

        // 3. 生成带见证的签名（使用工具库�?
        bytes32 domainSeparator = permit2.DOMAIN_SEPARATOR();
        bytes memory signature = TestEIP712Utils.generateEIP712SignatureWithWitness(
            vm,
            SPENDER,
            domainSeparator,
            permit,
            witness,
            witnessTypeString,
            ownerPrivateKey
        );

        // 4. 验证签名（可选）
        bytes32 structHash = permit.hashWithWitness(witness, witnessTypeString);
        bytes32 finalHash = TestEIP712Utils.generateEIP712Hash(domainSeparator, structHash);
        TestEIP712Utils.logSignatureVerification(finalHash, signature, owner);

        // 5. 执行带见证的转移
        vm.prank(SPENDER);
        ISignatureTransfer.SignatureTransferDetails memory details =
            ISignatureTransfer.SignatureTransferDetails({to: address(SPENDER), requestedAmount: AMOUNT});
        permit2.permitWitnessTransferFrom(
            permit,
            details,
            owner,
            witness,
            witnessTypeString,
            signature
        );

        // 6. 验证结果
        assertEq(token.balanceOf(address(SPENDER)), AMOUNT, "SPENDER should have received tokens");
        assertEq(token.balanceOf(owner), 0, "Owner should have no tokens left");
        console2.log("[PASS] testSignatureTransferWitness_WithUtils passed!");
    }

    /**
     * @notice 批量签名转移测试 - 使用工具�?
     */
    function testSignatureTransferBatch_WithUtils() public {
        // 1. 准备测试数据
        ISignatureTransfer.TokenPermissions[] memory permitted = new ISignatureTransfer.TokenPermissions[](1);
        permitted[0] = ISignatureTransfer.TokenPermissions({token: address(token), amount: AMOUNT});

        ISignatureTransfer.PermitBatchTransferFrom memory permitBatch = ISignatureTransfer.PermitBatchTransferFrom({
            permitted: permitted, 
            nonce: 0, 
            deadline: EXPIRATION
        });

        // 2. 输出测试环境信息
        TestEIP712Utils.logTestEnvironment("testSignatureTransferBatch_WithUtils", owner, SPENDER, address(permit2));

        // 3. 生成批量签名（使用工具库�?
        bytes32 domainSeparator = permit2.DOMAIN_SEPARATOR();
        bytes memory signature = TestEIP712Utils.generateEIP712SignatureBatch(
            vm,
            SPENDER,
            domainSeparator,
            permitBatch,
            ownerPrivateKey
        );

        // 4. 验证签名（可选）
        bytes32 finalHash = TestEIP712Utils.generateEIP712Hash(domainSeparator, permitBatch.hash());
        TestEIP712Utils.logSignatureVerification(finalHash, signature, owner);

        // 5. 准备转移详情
        ISignatureTransfer.SignatureTransferDetails[] memory details =
            new ISignatureTransfer.SignatureTransferDetails[](1);
        details[0] = ISignatureTransfer.SignatureTransferDetails({to: address(SPENDER), requestedAmount: AMOUNT});

        token.mint(owner, AMOUNT);

        // 6. 执行批量转移
        vm.prank(SPENDER);
        permit2.permitTransferFrom(permitBatch, details, owner, signature);

        // 7. 验证结果
        assertEq(token.balanceOf(address(SPENDER)), AMOUNT, "SPENDER should have received tokens");
        assertEq(token.balanceOf(owner), 0, "Owner should have no tokens left");
        console2.log("[PASS] testSignatureTransferBatch_WithUtils passed!");
    }

    /**
     * @notice 单次授权测试 - 使用工具�?
     */
    function testPermitSingle_WithUtils() public {
        // 1. 准备测试数据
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

        // 2. 输出测试环境信息
        TestEIP712Utils.logTestEnvironment("testPermitSingle_WithUtils", owner, SPENDER, address(permit2));

        // 3. 生成授权签名（使用工具库�?
        bytes32 domainSeparator = permit2.DOMAIN_SEPARATOR();
        bytes memory signature = TestEIP712Utils.generateEIP712SignaturePermitSingle(
            vm,
            SPENDER,
            domainSeparator,
            permitSingle,
            ownerPrivateKey
        );

        // 4. 验证签名（可选）
        bytes32 finalHash = TestEIP712Utils.generateEIP712Hash(domainSeparator, permitSingle.hash());
        TestEIP712Utils.logSignatureVerification(finalHash, signature, owner);

        // 5. 执行授权
        permit2.permit(owner, permitSingle, signature);

        // 6. 验证结果
        (uint160 amount, uint48 expiry, uint48 nonce) = permit2.allowance(owner, address(token), SPENDER);
        assertEq(amount, uint160(AMOUNT), "Allowance amount should match");
        assertEq(expiry, EXPIRATION, "Allowance expiry should match");
        assertEq(nonce, 1, "Nonce should be incremented");
        console2.log("[PASS] testPermitSingle_WithUtils passed!");
    }

    /**
     * @notice 运行所有测试的完整流程
     */
    function testAllWithUtils() public {
        console2.log("[START] Starting all tests with TestEIP712Utils...");
        
        testPermitSingle_WithUtils();
        testSignatureTransfer_WithUtils();
        testSignatureTransferBatch_WithUtils();
        testSignatureTransferWitness_WithUtils();
        
        console2.log("[SUCCESS] All tests with TestEIP712Utils completed successfully!");
    }
} 
