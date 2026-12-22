/**
 * 完整示例：带 cosigner 的 V2 Dutch 订单 + 按时间解析金额
 *
 * 用法（在 monorepo 根目录或 packages/uniswapx-sdk）：
 *   node --loader ts-node/esm src/examples/cosigned-v2-order.example.ts
 * 或复制以下逻辑到你的应用，并：
 *   import { UnsignedV2DutchOrder, CosignedV2DutchOrder, CosignerData } from "@laotl5342/uniswapx-sdk";
 */

import { BigNumber } from "ethers";

import { CosignedV2DutchOrder, type CosignerData, UnsignedV2DutchOrder } from "../index.js";

const CHAIN_ID = 1;
const ZERO = "0x0000000000000000000000000000000000000000";
const INPUT_TOKEN = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
const OUTPUT_TOKEN = "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2";
const RAW = BigNumber.from("1000000");

async function main() {
  const now = Math.floor(Date.now() / 1000);
  const decayStartTime = now;
  const decayEndTime = now + 1000;
  const deadline = now + 2000;

  // 1. 已有仅 swapper 签名的订单（UnsignedV2DutchOrder）
  const unsignedOrderInfo = {
    reactor: ZERO,
    swapper: ZERO,
    nonce: BigNumber.from(10),
    deadline,
    additionalValidationContract: ZERO,
    additionalValidationData: "0x" as const,
    cosigner: ZERO, // 下面会用 cosigner 钱包地址覆盖
    input: {
      token: INPUT_TOKEN,
      startAmount: RAW,
      endAmount: RAW,
    },
    outputs: [
      {
        token: OUTPUT_TOKEN,
        startAmount: RAW,
        endAmount: RAW.mul(90).div(100),
        recipient: ZERO,
      },
    ],
  };

  // 使用 ethers Wallet 模拟 cosigner（实际中为 filler 的 signer）
  const ethers = await import("ethers");
  const cosignerSigner = ethers.Wallet.createRandom();
  const unsignedOrder = new UnsignedV2DutchOrder(
    {
      ...unsignedOrderInfo,
      cosigner: await cosignerSigner.getAddress(),
    },
    CHAIN_ID,
  );

  // 2. CosignerData：衰减区间与 override 金额
  const cosignerData: CosignerData = {
    decayStartTime,
    decayEndTime,
    exclusiveFiller: ZERO,
    exclusivityOverrideBps: BigNumber.from(0),
    inputOverride: unsignedOrder.info.input.startAmount,
    outputOverrides: unsignedOrder.info.outputs.map((o) => o.startAmount.mul(102).div(100)),
  };

  // 3. 得到带 cosigner 的完整订单（与 V2DutchOrder.test.ts 一致：hash || cosignerData 后签名）
  const cosignature = await cosignerSigner.signMessage(unsignedOrder.cosignatureHash(cosignerData));
  const cosignedOrder = CosignedV2DutchOrder.fromUnsignedOrder(unsignedOrder, cosignerData, cosignature);

  console.log("Cosigner recovered:", cosignedOrder.recoverCosigner());

  // 4. 按时间解析金额：当前时间
  const nowTs = Math.floor(Date.now() / 1000);
  const resolved = cosignedOrder.resolve({ timestamp: nowTs });
  console.log("Resolved now - input amount:", resolved.input.amount.toString());
  console.log("Resolved now - output amount:", resolved.outputs[0].amount.toString());

  // 5. 按时间解析金额：deadline 时刻
  const atDeadline = cosignedOrder.resolve({ timestamp: cosignedOrder.info.deadline });
  console.log("Resolved at deadline - input:", atDeadline.input.amount.toString());
  console.log("Resolved at deadline - output:", atDeadline.outputs[0].amount.toString());
}

main().catch(console.error);
