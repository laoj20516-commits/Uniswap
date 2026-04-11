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

// src/constants.ts
var constants_exports = {};
__export(constants_exports, {
  ADDRESS_THIS: () => ADDRESS_THIS,
  ALICE_ADDRESS: () => ALICE_ADDRESS,
  ALREADY_PAID: () => ALREADY_PAID,
  CONTRACT_BALANCE: () => CONTRACT_BALANCE,
  DEADLINE: () => DEADLINE,
  ETH_ADDRESS: () => ETH_ADDRESS,
  MAX_UINT: () => MAX_UINT,
  MAX_UINT128: () => MAX_UINT128,
  MAX_UINT160: () => MAX_UINT160,
  MSG_SENDER: () => MSG_SENDER,
  ONE_PERCENT_BIPS: () => ONE_PERCENT_BIPS,
  OPEN_DELTA: () => OPEN_DELTA,
  PERMIT2_ADDRESS: () => PERMIT2_ADDRESS,
  SOURCE_MSG_SENDER: () => SOURCE_MSG_SENDER,
  SOURCE_ROUTER: () => SOURCE_ROUTER,
  V2_FACTORY_MAINNET: () => V2_FACTORY_MAINNET,
  V2_INIT_CODE_HASH_MAINNET: () => V2_INIT_CODE_HASH_MAINNET,
  V3_FACTORY_MAINNET: () => V3_FACTORY_MAINNET,
  V3_INIT_CODE_HASH_MAINNET: () => V3_INIT_CODE_HASH_MAINNET,
  V3_NFT_POSITION_MANAGER_MAINNET: () => V3_NFT_POSITION_MANAGER_MAINNET,
  V4_POSITION_DESCRIPTOR_ADDRESS: () => V4_POSITION_DESCRIPTOR_ADDRESS,
  WETH: () => WETH,
  ZERO_ADDRESS: () => ZERO_ADDRESS,
  getUniversalRouterAddress: () => getUniversalRouterAddress
});
module.exports = __toCommonJS(constants_exports);
var import_ethers = require("ethers");

// src/deploy-addresses.ts
var ADDRESSES = {
  // mainnet.json
  1: {
    "1.2": "0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD",
    "2.0": "0x66a9893cc07d91d95644aedd05d03f95e1dba8af"
  },
  // arbitrum.json
  42161: {
    "1.2": "0x5E325eDA8064b456f4781070C0738d849c824258",
    "2.0": "0xa51afafe0263b40edaef0df8781ea9aa03e381a3"
  },
  // base.json
  8453: {
    "1.2": "0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD",
    "2.0": "0x6ff5693b99212da76ad316178a184ab56d299b43"
  },
  // optimism.json
  10: {
    "1.2": "0xCb1355ff08Ab38bBCE60111F1bb2B784bE25D7e8",
    "2.0": "0x851116d9223fabed8e56c0e6b8ad0c31d98b3507"
  },
  // polygon.json
  137: {
    "1.2": "0xec7BE89e9d109e7e3Fec59c222CF297125FEFda2",
    "2.0": "0x1095692a6237d83c6a72f3f5efedb9a670c49223"
  }
};
function getUniversalRouterAddress(chainId, version) {
  const byChain = ADDRESSES[chainId];
  if (!byChain) return null;
  return byChain[version] ?? null;
}

// src/constants.ts
var MAX_UINT = "0xffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff";
var MAX_UINT128 = "0xffffffffffffffffffffffffffffffff";
var MAX_UINT160 = "0xffffffffffffffffffffffffffffffffffffffff";
var DEADLINE = 2e9;
var CONTRACT_BALANCE = "0x8000000000000000000000000000000000000000000000000000000000000000";
var OPEN_DELTA = 0;
var ALREADY_PAID = 0;
var ALICE_ADDRESS = "0x28c6c06298d514db089934071355e5743bf21d60";
var ETH_ADDRESS = import_ethers.ethers.constants.AddressZero;
var ZERO_ADDRESS = import_ethers.ethers.constants.AddressZero;
var ONE_PERCENT_BIPS = 100;
var MSG_SENDER = "0x0000000000000000000000000000000000000001";
var ADDRESS_THIS = "0x0000000000000000000000000000000000000002";
var SOURCE_MSG_SENDER = true;
var SOURCE_ROUTER = false;
var PERMIT2_ADDRESS = "0x000000000022D473030F116dDEE9F6B43aC78BA3";
var V2_FACTORY_MAINNET = "0x5C69bEe701ef814a2B6a3EDD4B1652CB9cc5aA6f";
var V3_FACTORY_MAINNET = "0x1F98431c8aD98523631AE4a59f267346ea31F984";
var V3_INIT_CODE_HASH_MAINNET = "0xe34f199b19b2b4f47f68442619d555527d244f78a3297ea89325f843f87b8b54";
var V2_INIT_CODE_HASH_MAINNET = "0x96e8ac4277198ff8b6f785478aa9a39f403cb768dd02cbee326c3e7da348845f";
var V3_NFT_POSITION_MANAGER_MAINNET = "0xC36442b4a4522E871399CD717aBDD847Ab11FE88";
var V4_POSITION_DESCRIPTOR_ADDRESS = "0x0000000000000000000000000000000000000000";
var WETH = "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2";
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  ADDRESS_THIS,
  ALICE_ADDRESS,
  ALREADY_PAID,
  CONTRACT_BALANCE,
  DEADLINE,
  ETH_ADDRESS,
  MAX_UINT,
  MAX_UINT128,
  MAX_UINT160,
  MSG_SENDER,
  ONE_PERCENT_BIPS,
  OPEN_DELTA,
  PERMIT2_ADDRESS,
  SOURCE_MSG_SENDER,
  SOURCE_ROUTER,
  V2_FACTORY_MAINNET,
  V2_INIT_CODE_HASH_MAINNET,
  V3_FACTORY_MAINNET,
  V3_INIT_CODE_HASH_MAINNET,
  V3_NFT_POSITION_MANAGER_MAINNET,
  V4_POSITION_DESCRIPTOR_ADDRESS,
  WETH,
  ZERO_ADDRESS,
  getUniversalRouterAddress
});
