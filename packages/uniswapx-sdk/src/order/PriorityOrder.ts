import { defaultAbiCoder } from "@ethersproject/abi";
import type { SignatureLike } from "@ethersproject/bytes";
import { hexZeroPad, splitSignature } from "@ethersproject/bytes";
import { keccak256 } from "@ethersproject/keccak256";
import type {
  PermitBatchTransferFromData,
  PermitTransferFromData,
} from "@laotl5342/permit2-sdk";
import type { Signer } from "ethers";
import { ethers } from "ethers";

import type { OffChainOrder } from "./types.js";
import type { UnsignedPriorityOrderInfo } from "./types.js";

export class UnsignedPriorityOrder implements OffChainOrder {
  public readonly info: UnsignedPriorityOrderInfo;
  public readonly chainId: number;

  constructor(orderInfo: UnsignedPriorityOrderInfo, chainId: number) {
    this.info = orderInfo;
    this.chainId = chainId;
  }

  /**
   * Hash the order for signing
   */
  public hash(): string {
    return keccak256(
      defaultAbiCoder.encode(
        [
          "tuple(address reactor, address swapper, uint256 deadline, uint256 nonce, address inputToken, uint256 inputStartAmount, uint256 inputEndAmount, address outputToken, uint256 outputStartAmount, uint256 outputEndAmount, bytes exclusiveFiller, uint256 exclusivityOverrideBps, bytes permit2Signature, uint256 mpsPerPriorityFeeWei, uint256 baselinePriorityFeeWei)",
        ],
        [
          {
            reactor: this.info.reactor,
            swapper: this.info.swapper,
            deadline: this.info.deadline,
            nonce: this.info.nonce,
            inputToken: this.info.input.token,
            inputStartAmount: this.info.input.startAmount,
            inputEndAmount: this.info.input.endAmount,
            outputToken: this.info.outputs[0].token,
            outputStartAmount: this.info.outputs[0].startAmount,
            outputEndAmount: this.info.outputs[0].endAmount,
            exclusiveFiller: this.info.exclusiveFiller,
            exclusivityOverrideBps: this.info.exclusivityOverrideBps,
            permit2Signature: this.info.permit2Signature,
            mpsPerPriorityFeeWei: this.info.mpsPerPriorityFeeWei,
            baselinePriorityFeeWei: this.info.baselinePriorityFeeWei,
          },
        ]
      )
    );
  }

  /**
   * Recover signer address from the signature.
   * Priority orders are signed via personal_sign over the order hash (EIP-191).
   */
  public getSigner(signature: SignatureLike): string {
    const digest = ethers.utils.hashMessage(ethers.utils.arrayify(this.hash()));
    return ethers.utils.recoverAddress(digest, signature);
  }

  public serialize(): string {
    throw new Error('UnsignedPriorityOrder.serialize() not implemented');
  }

  public permitData(): PermitTransferFromData | PermitBatchTransferFromData {
    throw new Error('UnsignedPriorityOrder.permitData() not implemented');
  }

  /**
   * Sign the order
   */
  public async sign(signer: Signer): Promise<SignedPriorityOrder> {
    const hash = this.hash();
    const signature = await signer.signMessage(hash);
    const { v, r, s } = splitSignature(signature);

    return new SignedPriorityOrder(this, {
      v,
      r: hexZeroPad(r, 32),
      s: hexZeroPad(s, 32),
    });
  }
}

export class SignedPriorityOrder extends UnsignedPriorityOrder {
  public readonly signature: {
    v: number;
    r: string;
    s: string;
  };

  constructor(unsignedOrder: UnsignedPriorityOrder, signature: { v: number; r: string; s: string }) {
    super(unsignedOrder.info, unsignedOrder.chainId);
    this.signature = signature;
  }

  /**
   * Get the order hash
   */
  public get orderHash(): string {
    return this.hash();
  }

  /**
   * Get the signature hash
   */
  public get signatureHash(): string {
    return keccak256(
      defaultAbiCoder.encode(
        [
          "tuple(address reactor, address swapper, uint256 deadline, uint256 nonce, address inputToken, uint256 inputStartAmount, uint256 inputEndAmount, address outputToken, uint256 outputStartAmount, uint256 outputEndAmount, bytes exclusiveFiller, uint256 exclusivityOverrideBps, bytes permit2Signature, uint256 mpsPerPriorityFeeWei, uint256 baselinePriorityFeeWei, uint8 v, bytes32 r, bytes32 s)",
        ],
        [
          {
            reactor: this.info.reactor,
            swapper: this.info.swapper,
            deadline: this.info.deadline,
            nonce: this.info.nonce,
            inputToken: this.info.input.token,
            inputStartAmount: this.info.input.startAmount,
            inputEndAmount: this.info.input.endAmount,
            outputToken: this.info.outputs[0].token,
            outputStartAmount: this.info.outputs[0].startAmount,
            outputEndAmount: this.info.outputs[0].endAmount,
            exclusiveFiller: this.info.exclusiveFiller,
            exclusivityOverrideBps: this.info.exclusivityOverrideBps,
            permit2Signature: this.info.permit2Signature,
            mpsPerPriorityFeeWei: this.info.mpsPerPriorityFeeWei,
            baselinePriorityFeeWei: this.info.baselinePriorityFeeWei,
            v: this.signature.v,
            r: this.signature.r,
            s: this.signature.s,
          },
        ]
      )
    );
  }
}
