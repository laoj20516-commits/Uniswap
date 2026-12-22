"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/planner.ts
var planner_exports = {};
__export(planner_exports, {
  CommandType: () => CommandType,
  RoutePlanner: () => RoutePlanner,
  createCommand: () => createCommand
});
module.exports = __toCommonJS(planner_exports);
var import_ethers_lib_utils = require("@laotl5342/ethers-lib-utils");
var CommandType = /* @__PURE__ */ ((CommandType2) => {
  CommandType2[CommandType2["V3_SWAP_EXACT_IN"] = 0] = "V3_SWAP_EXACT_IN";
  CommandType2[CommandType2["V3_SWAP_EXACT_OUT"] = 1] = "V3_SWAP_EXACT_OUT";
  CommandType2[CommandType2["PERMIT2_TRANSFER_FROM"] = 2] = "PERMIT2_TRANSFER_FROM";
  CommandType2[CommandType2["PERMIT2_PERMIT_BATCH"] = 3] = "PERMIT2_PERMIT_BATCH";
  CommandType2[CommandType2["SWEEP"] = 4] = "SWEEP";
  CommandType2[CommandType2["TRANSFER"] = 5] = "TRANSFER";
  CommandType2[CommandType2["PAY_PORTION"] = 6] = "PAY_PORTION";
  CommandType2[CommandType2["V2_SWAP_EXACT_IN"] = 8] = "V2_SWAP_EXACT_IN";
  CommandType2[CommandType2["V2_SWAP_EXACT_OUT"] = 9] = "V2_SWAP_EXACT_OUT";
  CommandType2[CommandType2["PERMIT2_PERMIT"] = 10] = "PERMIT2_PERMIT";
  CommandType2[CommandType2["WRAP_ETH"] = 11] = "WRAP_ETH";
  CommandType2[CommandType2["UNWRAP_WETH"] = 12] = "UNWRAP_WETH";
  CommandType2[CommandType2["PERMIT2_TRANSFER_FROM_BATCH"] = 13] = "PERMIT2_TRANSFER_FROM_BATCH";
  CommandType2[CommandType2["BALANCE_CHECK_ERC20"] = 14] = "BALANCE_CHECK_ERC20";
  CommandType2[CommandType2["V4_SWAP"] = 16] = "V4_SWAP";
  CommandType2[CommandType2["V3_POSITION_MANAGER_PERMIT"] = 17] = "V3_POSITION_MANAGER_PERMIT";
  CommandType2[CommandType2["V3_POSITION_MANAGER_CALL"] = 18] = "V3_POSITION_MANAGER_CALL";
  CommandType2[CommandType2["V4_INITIALIZE_POOL"] = 19] = "V4_INITIALIZE_POOL";
  CommandType2[CommandType2["V4_POSITION_MANAGER_CALL"] = 20] = "V4_POSITION_MANAGER_CALL";
  CommandType2[CommandType2["EXECUTE_SUB_PLAN"] = 33] = "EXECUTE_SUB_PLAN";
  return CommandType2;
})(CommandType || {});
var ALLOW_REVERT_FLAG = 128;
var REVERTIBLE_COMMANDS = /* @__PURE__ */ new Set([
  33 /* EXECUTE_SUB_PLAN */,
  10 /* PERMIT2_PERMIT */,
  3 /* PERMIT2_PERMIT_BATCH */
]);
var PERMIT_STRUCT = "((address token,uint160 amount,uint48 expiration,uint48 nonce) details, address spender, uint256 sigDeadline)";
var POOL_KEY_STRUCT = "(address currency0,address currency1,uint24 fee,int24 tickSpacing,address hooks)";
var PERMIT_BATCH_STRUCT = "((address token,uint160 amount,uint48 expiration,uint48 nonce)[] details, address spender, uint256 sigDeadline)";
var PERMIT2_TRANSFER_FROM_STRUCT = "(address from,address to,uint160 amount,address token)";
var PERMIT2_TRANSFER_FROM_BATCH_STRUCT = PERMIT2_TRANSFER_FROM_STRUCT + "[]";
var ABI_DEFINITION = {
  // Batch Reverts
  [33 /* EXECUTE_SUB_PLAN */]: ["bytes", "bytes[]"],
  // Permit2 Actions
  [10 /* PERMIT2_PERMIT */]: [PERMIT_STRUCT, "bytes"],
  [3 /* PERMIT2_PERMIT_BATCH */]: [PERMIT_BATCH_STRUCT, "bytes"],
  [2 /* PERMIT2_TRANSFER_FROM */]: ["address", "address", "uint160"],
  [13 /* PERMIT2_TRANSFER_FROM_BATCH */]: [PERMIT2_TRANSFER_FROM_BATCH_STRUCT],
  // Uniswap Actions
  [0 /* V3_SWAP_EXACT_IN */]: ["address", "uint256", "uint256", "bytes", "bool"],
  [1 /* V3_SWAP_EXACT_OUT */]: ["address", "uint256", "uint256", "bytes", "bool"],
  [8 /* V2_SWAP_EXACT_IN */]: ["address", "uint256", "uint256", "address[]", "bool"],
  [9 /* V2_SWAP_EXACT_OUT */]: ["address", "uint256", "uint256", "address[]", "bool"],
  // Token Actions and Checks
  [11 /* WRAP_ETH */]: ["address", "uint256"],
  [12 /* UNWRAP_WETH */]: ["address", "uint256"],
  [4 /* SWEEP */]: ["address", "address", "uint256"],
  [5 /* TRANSFER */]: ["address", "address", "uint256"],
  [6 /* PAY_PORTION */]: ["address", "address", "uint256"],
  [14 /* BALANCE_CHECK_ERC20 */]: ["address", "address", "uint256"],
  [16 /* V4_SWAP */]: ["bytes", "bytes[]"],
  [17 /* V3_POSITION_MANAGER_PERMIT */]: ["bytes"],
  [18 /* V3_POSITION_MANAGER_CALL */]: ["bytes"],
  [19 /* V4_INITIALIZE_POOL */]: [POOL_KEY_STRUCT, "uint160"],
  [20 /* V4_POSITION_MANAGER_CALL */]: ["bytes"]
};
var RoutePlanner = class {
  constructor() {
    this.commands = "0x";
    this.inputs = [];
  }
  addSubPlan(subplan) {
    this.addCommand(33 /* EXECUTE_SUB_PLAN */, [subplan.commands, subplan.inputs], true);
  }
  addCommand(type, parameters, allowRevert = false) {
    let command = createCommand(type, parameters);
    this.inputs.push(command.encodedInput);
    if (allowRevert) {
      if (!REVERTIBLE_COMMANDS.has(command.type)) {
        throw new Error(`command type: ${command.type} cannot be allowed to revert`);
      }
      command.type = command.type | ALLOW_REVERT_FLAG;
    }
    this.commands = this.commands.concat(command.type.toString(16).padStart(2, "0"));
  }
};
function createCommand(type, parameters) {
  if (type === 18 /* V3_POSITION_MANAGER_CALL */ || type === 17 /* V3_POSITION_MANAGER_PERMIT */ || type === 20 /* V4_POSITION_MANAGER_CALL */) {
    return { type, encodedInput: parameters[0] };
  } else {
    const encodedInput = import_ethers_lib_utils.defaultAbiCoder.encode(ABI_DEFINITION[type], parameters);
    return { type, encodedInput };
  }
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  CommandType,
  RoutePlanner,
  createCommand
});
