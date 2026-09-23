import { DutchOrder } from "./DutchOrder.js";
import { CosignedPriorityOrder, UnsignedPriorityOrder } from "./PriorityOrder.js";
import { RelayOrder } from "./RelayOrder.js";
import { CosignedV2DutchOrder, UnsignedV2DutchOrder } from "./V2DutchOrder.js";
import { CosignedV3DutchOrder, UnsignedV3DutchOrder } from "./V3DutchOrder.js";

export * from "./DutchOrder.js";
export * from "./PriorityOrder.js";
export * from "./RelayOrder.js";
export * from "./types.js";
export * from "./V2DutchOrder.js";
export * from "./V3DutchOrder.js";
export * from "./validation.js";

export type UniswapXOrder =
  | DutchOrder
  | UnsignedV2DutchOrder
  | CosignedV2DutchOrder
  | UnsignedV3DutchOrder
  | CosignedV3DutchOrder
  | UnsignedPriorityOrder
  | CosignedPriorityOrder;

export type Order = UniswapXOrder | RelayOrder;
