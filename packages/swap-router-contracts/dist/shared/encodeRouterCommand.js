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

// test/shared/encodeRouterCommand.ts
var encodeRouterCommand_exports = {};
__export(encodeRouterCommand_exports, {
  encodeRouterCommand: () => encodeRouterCommand
});
module.exports = __toCommonJS(encodeRouterCommand_exports);
var import_ethers_v6_lib_utils = require("@laotl5342/ethers-v6-lib-utils");
function encodeRouterCommand(target, functionSignature, values) {
  const fn = target.interface.getFunction(functionSignature);
  if (!fn) {
    throw new Error(`Unknown router function: ${functionSignature}`);
  }
  const types = fn.inputs.map((p) => p.type);
  return (0, import_ethers_v6_lib_utils.solidityPack)(["bytes4", "bytes"], [fn.selector, import_ethers_v6_lib_utils.defaultAbiCoder.encode(types, values)]);
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  encodeRouterCommand
});
