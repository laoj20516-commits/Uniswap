// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/**
 * @title Permit2Mock
 * @notice 用于测试的Permit2模拟合约，严格遵循Uniswap Permit2标准
 * @dev 这是一个简化版实现，仅用于测试环境
 */

// 严格匹配Uniswap Permit2的结构定义
struct TokenPermissions {
    // ERC20代币地址
    address token;
    // 可以花费的最大金额
    uint256 amount;
}

struct PermitTransferFrom {
    // 许可的代币和金额信息
    TokenPermissions permitted;
    // 用于防止签名重放攻击的唯一值
    uint256 nonce;
    // 许可的截止时间
    uint256 deadline;
}

struct SignatureTransferDetails {
    // 接收地址
    address to;
    // 请求转账的金额
    uint256 requestedAmount;
}

// AllowanceTransfer（额度授权）结构，严格匹配 Uniswap IAllowanceTransfer
struct AllowancePermitDetails {
    address token;
    uint160 amount;
    uint48 expiration;
    uint48 nonce;
}

struct AllowancePermitSingle {
    AllowancePermitDetails details;
    address spender;
    uint256 sigDeadline;
}

contract Permit2Mock {
    using SafeERC20 for IERC20;
    // 事件定义
    event TransferFrom(address indexed from, address indexed to, address indexed token, uint256 amount);
    event Permit(
        address indexed owner,
        address indexed token,
        address indexed spender,
        uint160 amount,
        uint48 expiration,
        uint48 nonce
    );

    // 已登记的额度授权：packedAllowance[owner][token][spender] = (amount, expiration)
    struct PackedAllowance {
        uint160 amount;
        uint48 expiration;
    }

    // 状态变量
    mapping(address => mapping(uint256 => bool)) private _usedNonces;
    mapping(address => mapping(address => uint256)) public allowance;
    mapping(address => mapping(address => mapping(address => PackedAllowance))) public packedAllowance;
    
    /**
     * @dev 设置授权额度（仅用于测试）
     * @param owner 所有者地址
     * @param spender 授权地址
     * @param amount 授权额度
     */
    function setAllowance(address owner, address spender, uint256 amount) external {
        allowance[owner][spender] = amount;
    }
    
    /**
     * @dev 严格遵循Uniswap Permit2标准的permitTransferFrom实现
     * @param permitData 代币所有者签名的许可数据
     * @param transferDetails 接收地址和请求金额
     * @param owner 代币所有者地址
     */
    function permitTransferFrom(
        PermitTransferFrom memory permitData,
        SignatureTransferDetails calldata transferDetails,
        address owner,
        bytes calldata /* signature */
    ) external {
        // 验证nonce
        require(!_isNonceUsed(owner, permitData.nonce), "Nonce already used");
        _useNonce(owner, permitData.nonce);
        
        // 验证截止时间
        // 注意：依赖区块时间戳有一定风险，因为矿工可能在小范围内操纵时间戳
        // 但对于许可过期的检查而言，几秒钟的误差通常是可接受的
        // 实际生产环境可以考虑更安全的时间校验机制
        require(block.timestamp <= permitData.deadline, "Permit expired");

        // 验证授权额度 - 在真实环境中是通过签名验证，这里简化为直接检查allowance
        require(allowance[owner][msg.sender] >= permitData.permitted.amount, "Insufficient allowance");
        
        // 验证请求金额不超过许可金额
        require(transferDetails.requestedAmount <= permitData.permitted.amount, "Request exceeds permitted amount");
        
        // 执行转账 - 从所有者地址转到指定的目标地址
        IERC20(permitData.permitted.token).safeTransferFrom(
            owner,
            transferDetails.to,
            transferDetails.requestedAmount
        );
        
        // 减少授权额度
        allowance[owner][msg.sender] -= transferDetails.requestedAmount;
        
        // 触发事件
        emit TransferFrom(owner, transferDetails.to, permitData.permitted.token, transferDetails.requestedAmount);
    }

    /**
     * @dev AllowanceTransfer：用签名登记额度（简化版，不校验签名，只校验截止时间）
     * @param owner 代币所有者地址
     * @param permitSingle 额度授权数据；额度登记给 permitSingle.spender
     */
    function permit(
        address owner,
        AllowancePermitSingle memory permitSingle,
        bytes calldata /* signature */
    ) external {
        require(block.timestamp <= permitSingle.sigDeadline, "Signature expired");
        AllowancePermitDetails memory details = permitSingle.details;
        packedAllowance[owner][details.token][permitSingle.spender] =
            PackedAllowance({amount: details.amount, expiration: details.expiration});
        emit Permit(owner, details.token, permitSingle.spender, details.amount, details.expiration, details.nonce);
    }

    /**
     * @dev AllowanceTransfer：在已登记额度内转账，msg.sender 必须是登记时的 spender
     * @param from 代币所有者地址
     * @param to 接收地址
     * @param amount 转账金额
     * @param token 代币地址
     */
    function transferFrom(address from, address to, uint160 amount, address token) external {
        PackedAllowance storage allowed = packedAllowance[from][token][msg.sender];
        require(block.timestamp <= allowed.expiration, "Allowance expired");
        // amount == type(uint160).max 表示无限额度，不扣减
        if (allowed.amount != type(uint160).max) {
            require(allowed.amount >= amount, "Insufficient allowance");
            allowed.amount -= amount;
        }
        IERC20(token).safeTransferFrom(from, to, amount);
        emit TransferFrom(from, to, token, amount);
    }
    
    /**
     * @dev 检查nonce是否已使用
     * @param owner 所有者地址
     * @param nonce nonce值
     * @return 是否已使用
     */
    function _isNonceUsed(address owner, uint256 nonce) internal view returns (bool) {
        return _usedNonces[owner][nonce];
    }
    
    /**
     * @dev 标记nonce为已使用
     * @param owner 所有者地址
     * @param nonce nonce值
     */
    function _useNonce(address owner, uint256 nonce) internal {
        _usedNonces[owner][nonce] = true;
    }
}