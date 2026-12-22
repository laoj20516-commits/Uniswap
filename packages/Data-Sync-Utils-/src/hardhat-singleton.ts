/**
 * Hardhat 单例模式导入文件
 * 所有需要使用 Hardhat 的脚本都应该从这个文件导入
 * 避免 hardhat-lib.js 被多次导入的问题
 */

// 确保在最开始就加载环境变量
import 'dotenv/config';

import * as hardhat from 'hardhat';
import type { HardhatEthersHelpers } from '@nomicfoundation/hardhat-ethers/types';

// 导出所有我们需要的 Hardhat 模块
type HardhatEthers = typeof import('ethers').ethers & HardhatEthersHelpers;

export const ethers: HardhatEthers = hardhat.ethers;
export const network = hardhat.network;
export const upgrades = hardhat.upgrades;
export const run = hardhat.run;
export const artifacts = hardhat.artifacts;
export const config = hardhat.config;

// 导出默认的 Hardhat 实例
export default hardhat;