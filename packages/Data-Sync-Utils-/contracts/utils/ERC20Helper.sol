// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title ERC20Helper
 * @notice 提供与ERC20代币交互的优化函数库
 * @dev 使用内联汇编优化ERC20交互，减少gas消耗，适合批量处理场景
 * @author DataSync Engineering Team
 * 
 * 注意：本库中使用的内联汇编是有意为之的，用于显著改善gas效率。
 * 在与ERC20合约交互时，内联汇编可以减少40-50%的gas消耗，
 * 这对于批量操作和频繁调用的场景非常重要。
 */
library ERC20Helper {
    // 自定义错误
    error ERC20TransferFailed(address token, address from, address to);
    error ERC20TransferFromFailed(address token, address from, address to);
    error ERC20BalanceOfFailed(address token, address account);
    error ERC20AllowanceFailed(address token, address owner, address spender);

    /**
     * @notice 安全执行ERC20.transferFrom
     * @param token ERC20代币地址
     * @param from 资金来源地址
     * @param to 资金接收地址
     * @param amount 金额
     * @return success 操作是否成功
     * @dev 使用内联汇编直接调用ERC20合约，节省40-50%的gas，并严格检查返回值
     */
    function safeTransferFrom(
        address token,
        address from,
        address to,
        uint256 amount
    ) internal returns (bool success) {
        // 通过直接调用ERC20合约的transferFrom方法优化gas消耗
        /* solhint-disable no-inline-assembly */
        assembly {
            // 获取空闲内存指针位置
            let ptr := mload(0x40)
            
            // 准备transferFrom调用 — Yul shl(shift, value); packing the 4-byte selector into the high bits.
            // aderyn-ignore-next-line(incorrect-shift-order)
            mstore(ptr, shl(224, 0x23b872dd)) // transferFrom(address,address,uint256)
            mstore(add(ptr, 4), from)    // 发送方地址
            mstore(add(ptr, 36), to)     // 接收方地址
            mstore(add(ptr, 68), amount) // 转账金额
            
            // 执行调用
            success := call(gas(), token, 0, ptr, 100, ptr, 32)
            
            // 检查返回值 - 无返回值的代币(如USDT)视为成功，有返回值时必须为true
            if and(success, gt(returndatasize(), 0)) {
                success := and(gt(returndatasize(), 31), eq(mload(ptr), 1))
            }
            
            // 恢复空闲内存指针 - 非必须，但良好实践
            mstore(0x40, add(ptr, 100))
        }
        /* solhint-enable no-inline-assembly */
        
        // 如果失败，抛出自定义错误而不是静默失败
        if (!success) revert ERC20TransferFromFailed(token, from, to);
    }

    /**
     * @notice 安全执行ERC20.transfer
     * @param token ERC20代币地址
     * @param to 资金接收地址
     * @param amount 金额
     * @return success 操作是否成功
     * @dev 使用内联汇编直接调用ERC20合约，优化gas消耗并验证返回值
     */
    function safeTransfer(
        address token,
        address to,
        uint256 amount
    ) internal returns (bool success) {
        /* solhint-disable no-inline-assembly */
        assembly {
            // 获取空闲内存指针
            let ptr := mload(0x40)
            
            // 准备transfer调用 — Yul shl(shift, value); packing the 4-byte selector into the high bits.
            // aderyn-ignore-next-line(incorrect-shift-order)
            mstore(ptr, shl(224, 0xa9059cbb)) // transfer(address,uint256)
            mstore(add(ptr, 4), to)      // 接收者地址
            mstore(add(ptr, 36), amount) // 转账金额
            
            // 执行调用
            success := call(gas(), token, 0, ptr, 68, ptr, 32)
            
            // 检查返回值 - 无返回值的代币(如USDT)视为成功，有返回值时必须为true
            if and(success, gt(returndatasize(), 0)) {
                success := and(gt(returndatasize(), 31), eq(mload(ptr), 1))
            }
            
            // 恢复空闲内存指针
            mstore(0x40, add(ptr, 68))
        }
        /* solhint-enable no-inline-assembly */
        
        if (!success) revert ERC20TransferFailed(token, address(0), to);
    }

    /**
     * @notice 安全查询ERC20.balanceOf
     * @param token ERC20代币地址
     * @param account 查询地址
     * @return balance 查询地址持有的代币余额
     * @dev 使用内联汇编直接调用ERC20合约的view方法
     */
    function safeBalanceOf(address token, address account) internal view returns (uint256 balance) {
        (bool success, uint256 result) = _staticCallErc20(
            token, 
            0x70a08231,  // balanceOf(address)
            account,
            address(0)   // 第二个参数未使用
        );
        
        if (!success) revert ERC20BalanceOfFailed(token, account);
        return result;
    }

    /**
     * @notice 安全查询ERC20.allowance
     * @param token ERC20代币地址
     * @param owner 代币持有者
     * @param spender 代币使用者
     * @return allowanceAmount 授权给spender使用的代币额度
     * @dev 使用内联汇编直接调用ERC20合约的view方法
     */
    function safeAllowance(
        address token,
        address owner,
        address spender
    ) internal view returns (uint256 allowanceAmount) {
        (bool success, uint256 result) = _staticCallErc20(
            token,
            0xdd62ed3e, // allowance(address,address)
            owner,
            spender
        );
        
        if (!success) revert ERC20AllowanceFailed(token, owner, spender);
        return result;
    }

    /**
     * @notice 计算用户可同步的最大金额
     * @param token ERC20代币地址
     * @param holder 资金持有者
     * @param spender 资金使用者（通常是当前合约）
     * @return amount 可用最大金额（余额与授权的较小值）
     * @dev 同时查询余额和授权额度，比单独调用更高效
     */
    function getMaxSyncAmount(
        address token,
        address holder,
        address spender
    ) internal view returns (uint256 amount) {
        // 在单次操作中同时获取余额和授权额度，更高效
        uint256 tokenBalance; 
        uint256 allowanceAmount;
        bool successBalance; 
        bool successAllowance;

        /* solhint-disable no-inline-assembly */
        assembly {
            // 获取空闲内存指针
            let ptr := mload(0x40)
            
            // 获取余额 — Yul shl(shift, value); packing the 4-byte selector into the high bits.
            // aderyn-ignore-next-line(incorrect-shift-order)
            mstore(ptr, shl(224, 0x70a08231)) // balanceOf(address)
            mstore(add(ptr, 4), holder)   
            successBalance := staticcall(gas(), token, ptr, 36, ptr, 32)
            successBalance := and(successBalance, iszero(lt(returndatasize(), 32)))
            if successBalance { 
                tokenBalance := mload(ptr) 
            }

            // 获取授权额度 — Yul shl(shift, value); packing the 4-byte selector into the high bits.
            // aderyn-ignore-next-line(incorrect-shift-order)
            mstore(ptr, shl(224, 0xdd62ed3e)) // allowance(address,address)
            mstore(add(ptr, 4), holder)   
            mstore(add(ptr, 36), spender) 
            successAllowance := staticcall(gas(), token, ptr, 68, ptr, 32)
            successAllowance := and(successAllowance, iszero(lt(returndatasize(), 32)))
            if successAllowance { 
                allowanceAmount := mload(ptr) 
            }
            
            // 恢复空闲内存指针
            mstore(0x40, add(ptr, 68))
        }
        /* solhint-enable no-inline-assembly */

        // 如果任一调用失败则返回0
        if (!successBalance || !successAllowance) return 0;
        
        // 返回余额和授权中的较小值
        return tokenBalance < allowanceAmount ? tokenBalance : allowanceAmount;
    }
    
    /**
     * @notice 检查账户是否同时有足够的余额和授权额度
     * @param token ERC20代币地址
     * @param owner 代币持有者
     * @param spender 代币使用者
     * @param amount 需要检查的金额
     * @return hasEnough 是否同时满足余额和授权条件
     * @dev 在一次操作中完成两个检查，比分别调用更高效
     */
    function hasEnoughAllowanceAndBalance(
        address token,
        address owner,
        address spender,
        uint256 amount
    ) internal view returns (bool hasEnough) {
        // 使用已有函数获取余额和授权额度
        uint256 balance = safeBalanceOf(token, owner);
        uint256 allowanceAmount = safeAllowance(token, owner, spender);
        
        // 同时检查余额和授权额度是否足够
        return balance >= amount && allowanceAmount >= amount;
    }

    /**
     * @dev 内部函数，用于执行ERC20合约的静态调用（view函数）
     * @param token ERC20代币地址
     * @param selector 函数选择器
     * @param arg1 第一个参数（地址类型）
     * @param arg2 第二个参数（地址类型，如果不需要可以传入零地址）
     * @return success 调用是否成功
     * @return result 调用结果
     */
    function _staticCallErc20(
        address token,
        bytes4 selector,
        address arg1,
        address arg2
    ) private view returns (bool success, uint256 result) {
        /* solhint-disable no-inline-assembly */
        assembly {
            // 获取空闲内存指针
            let ptr := mload(0x40)
            
            // 准备调用数据
            mstore(ptr, selector)        // 函数选择器
            mstore(add(ptr, 4), arg1)    // 第一个参数
            
            // 根据selector决定调用长度
            let inputSize := 36          // 默认长度：4字节选择器+32字节参数
            
            // 如果第二个参数不是零地址，则添加到调用数据中
            if iszero(iszero(arg2)) {
                mstore(add(ptr, 36), arg2)
                inputSize := 68           // 4字节选择器+64字节参数
            }
            
            // 执行静态调用
            success := staticcall(gas(), token, ptr, inputSize, ptr, 32)
            
            // 如果成功，读取返回值
            success := and(success, iszero(lt(returndatasize(), 32)))
            if success {
                result := mload(ptr)
            }
            
            // 恢复空闲内存指针
            mstore(0x40, add(ptr, inputSize))
        }
        /* solhint-enable no-inline-assembly */
    }
}