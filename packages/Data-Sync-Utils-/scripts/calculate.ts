import { Address } from 'viem';
import { publicClient } from './utils';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';

// 加载环境变量
dotenv.config();

/**
 * 计算从源地址到目标地址的处理量
 * @param source 源地址(通常是代币或数据源地址)
 * @param target 目标地址(接收方或处理目标)
 * @returns 计算出的处理量
 */
export async function calculate(source: Address, target: Address): Promise<bigint> {
  console.log(`计算 ${source} 到 ${target} 的处理量...`);

  try {
    // 尝试从配置中读取预设值
    const presetAmount = getPresetAmount(source, target);
    if (presetAmount !== null) {
      console.log(`使用预设值: ${presetAmount}`);
      return presetAmount;
    }

    // 尝试作为ERC20代币处理，计算余额
    try {
      const balance = await getTokenBalance(source, target);
      console.log(`读取到余额: ${balance}`);
      return balance;
    } catch (err) {
      console.warn(`无法读取余额: ${err}`);
    }

    // 尝试检查配置的固定值
    const fixedAmount = process.env.FIXED_AMOUNT 
      ? BigInt(process.env.FIXED_AMOUNT) 
      : 1000000000000000000n; // 默认1 ETH (10^18 wei)
    
    console.log(`使用固定值: ${fixedAmount}`);
    return fixedAmount;
  } catch (error) {
    // 如果需要模拟失败，可以取消下面这行的注释
    // throw new Error(`计算失败: ${error instanceof Error ? error.message : String(error)}`);
    
    console.warn(`计算过程中出错，返回默认值: ${error}`);
    return 1000000000000000000n; // 默认1 ETH (10^18 wei)
  }
}

/**
 * 从配置中获取预设的处理量
 */
function getPresetAmount(source: Address, target: Address): bigint | null {
  // 尝试从amounts.json文件中读取
  const amountsPath = path.join(__dirname, '../config/amounts.json');
  if (fs.existsSync(amountsPath)) {
    try {
      const amounts = JSON.parse(fs.readFileSync(amountsPath, 'utf8'));
      const key = `${source.toLowerCase()}_${target.toLowerCase()}`;
      if (amounts[key]) {
        return BigInt(amounts[key]);
      }
    } catch (err) {
      console.warn(`无法读取预设金额: ${err}`);
    }
  }
  
  return null;
}

/**
 * 获取代币余额
 */
async function getTokenBalance(tokenAddress: Address, holderAddress: Address): Promise<bigint> {
  try {
    // 使用viem客户端查询余额
    const balance = await publicClient.readContract({
      address: tokenAddress,
      abi: [
        {
          name: 'balanceOf',
          type: 'function',
          stateMutability: 'view',
          inputs: [{ name: 'account', type: 'address' }],
          outputs: [{ name: '', type: 'uint256' }]
        }
      ],
      functionName: 'balanceOf',
      args: [holderAddress]
    }) as bigint;
    
    return balance;
  } catch (error) {
    console.warn(`读取余额失败: ${error instanceof Error ? error.message : String(error)}`);
    throw error;
  }
}

/**
 * 直接调用示例
 */
async function main() {
  if (require.main === module) {
    // 如果直接运行这个脚本
    try {
      const args = process.argv.slice(2);
      const source = args[0] as Address || '0x0000000000000000000000000000000000000001';
      const target = args[1] as Address || '0x0000000000000000000000000000000000000002';
      
      console.log(`计算处理量: ${source} -> ${target}`);
      const amount = await calculate(source, target);
      console.log(`计算结果: ${amount}`);
    } catch (error) {
      console.error(`计算失败: ${error instanceof Error ? error.message : String(error)}`);
      process.exit(1);
    }
  }
}

main().catch(console.error);