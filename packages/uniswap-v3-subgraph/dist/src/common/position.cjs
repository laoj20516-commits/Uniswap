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

// src/common/position.ts
var position_exports = {};
__export(position_exports, {
  hexToBigint: () => hexToBigint
});
module.exports = __toCommonJS(position_exports);
var import_graph_ts = require("@graphprotocol/graph-ts");
function hexToBigint(hex) {
  let bigint = import_graph_ts.BigInt.fromI32(0);
  let power = import_graph_ts.BigInt.fromI32(1);
  for (let i = hex.length - 1; i >= 0; i--) {
    const char = hex.charCodeAt(i);
    let value = 0;
    if (char >= 48 && char <= 57) {
      value = char - 48;
    } else if (char >= 65 && char <= 70) {
      value = char - 55;
    }
    bigint = bigint.plus(import_graph_ts.BigInt.fromI32(value).times(power));
    power = power.times(import_graph_ts.BigInt.fromI32(16));
  }
  return bigint;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  hexToBigint
});
