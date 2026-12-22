import { createWalletClient, custom, getAddress, type Address, type Hex } from "viem";
import type { Eip1193Provider, PermitBatch, PermitSingle } from "../types.js";
import {
  PERMIT_BATCH_TYPES,
  PERMIT_SINGLE_TYPES,
  permit2Domain,
  toViemPermitBatch,
  toViemPermitSingle,
} from "./typedData.js";

export async function signPermitSingle(args: {
  provider: Eip1193Provider;
  account: Address;
  chainId: number;
  permit2: Address;
  permit: PermitSingle;
}): Promise<Hex> {
  const message = toViemPermitSingle(args.permit);
  const client = createWalletClient({ transport: custom(args.provider) });
  return client.signTypedData({
    account: getAddress(args.account),
    domain: permit2Domain(args.chainId, args.permit2),
    types: PERMIT_SINGLE_TYPES,
    primaryType: "PermitSingle",
    message,
  });
}

export async function signPermitBatch(args: {
  provider: Eip1193Provider;
  account: Address;
  chainId: number;
  permit2: Address;
  permit: PermitBatch;
}): Promise<Hex> {
  const message = toViemPermitBatch(args.permit);
  const client = createWalletClient({ transport: custom(args.provider) });
  return client.signTypedData({
    account: getAddress(args.account),
    domain: permit2Domain(args.chainId, args.permit2),
    types: PERMIT_BATCH_TYPES,
    primaryType: "PermitBatch",
    message,
  });
}
