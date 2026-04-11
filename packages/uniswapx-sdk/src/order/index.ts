import { DutchOrder } from "./DutchOrder.js";
import { SignedPriorityOrder, UnsignedPriorityOrder } from "./PriorityOrder.js";
import { RelayOrder } from "./RelayOrder.js";
import { CosignedV2DutchOrder, UnsignedV2DutchOrder } from "./V2DutchOrder.js";
import { SignedV3DutchOrder, UnsignedV3DutchOrder } from "./v3/index.js";

export * from "./DutchOrder.js";
export * from "./RelayOrder.js";
export * from "./types.js";
export * from "./validation.js";
export * from "./V2DutchOrder.js";
export * from "./v3/index.js";
export * from "./PriorityOrder.js";

export type UniswapXOrder =
  | DutchOrder
  | UnsignedV2DutchOrder
  | CosignedV2DutchOrder
  | UnsignedV3DutchOrder
  | SignedV3DutchOrder
  | UnsignedPriorityOrder
  | SignedPriorityOrder;

export type Order = UniswapXOrder | RelayOrder;
