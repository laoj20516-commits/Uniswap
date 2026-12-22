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
var import_universal_router_sdk = require("@uniswap/universal-router-sdk");

// src/deploy-addresses.generated.ts
var ADDRESSES_FROM_DEPLOY_JSON = {
  1: {
    "1.2": "0x3fc91a3afd70395cd496c647d5a6cc9d4b2b7fad",
    "2.0": "0x66a9893cc07d91d95644aedd05d03f95e1dba8af"
  },
  5: {
    "1.2": "0x3fc91a3afd70395cd496c647d5a6cc9d4b2b7fad"
  },
  10: {
    "1.2": "0xcb1355ff08ab38bbce60111f1bb2b784be25d7e8",
    "2.0": "0x851116d9223fabed8e56c0e6b8ad0c31d98b3507"
  },
  56: {
    "1.2": "0x4dae2f939acf50408e13d58534ff8c2776d45265",
    "2.0": "0x1906c1d672b88cd1b9ac7593301ca990f94eae07"
  },
  130: {
    "2.0": "0xef740bf23acae26f6492b10de645d6b98dc8eaf3"
  },
  137: {
    "1.2": "0xec7be89e9d109e7e3fec59c222cf297125fefda2",
    "2.0": "0x1095692a6237d83c6a72f3f5efedb9a670c49223"
  },
  143: {
    "1.2": "0x0d97dc33264bfc1c226207428a79b26757fb9dc3",
    "2.0": "0x0d97dc33264bfc1c226207428a79b26757fb9dc3"
  },
  420: {
    "1.2": "0x3fc91a3afd70395cd496c647d5a6cc9d4b2b7fad"
  },
  480: {
    "1.2": "0x7a250d5630b4cf539739df2c5dacb4c659f2488d",
    "2.0": "0x8ac7bee993bb44dab564ea4bc9ea67bf9eb5e743"
  },
  1301: {
    "2.0": "0x986dadb82491834f6d17bd3287eb84be0b4d4cc7"
  },
  1868: {
    "2.0": "0x4cded7edf52c8aa5259a54ec6a3ce7c6d2a455df"
  },
  8453: {
    "1.2": "0x3fc91a3afd70395cd496c647d5a6cc9d4b2b7fad",
    "2.0": "0x6ff5693b99212da76ad316178a184ab56d299b43"
  },
  42161: {
    "1.2": "0x5e325eda8064b456f4781070c0738d849c824258",
    "2.0": "0xa51afafe0263b40edaef0df8781ea9aa03e381a3"
  },
  42220: {
    "1.2": "0x643770e279d5d0733f21d6dc03a8efbabf3255b4",
    "2.0": "0xcb695bc5d3aa22cad1e6df07801b061a05a0233a"
  },
  43114: {
    "1.2": "0x4dae2f939acf50408e13d58534ff8c2776d45265",
    "2.0": "0x94b75331ae8d42c1b61065089b7d48fe14aa73b7"
  },
  44787: {
    "1.2": "0x3fc91a3afd70395cd496c647d5a6cc9d4b2b7fad"
  },
  57073: {
    "2.0": "0x112908dac86e20e7241b0927479ea3bf935d1fa0"
  },
  80001: {
    "1.2": "0x3fc91a3afd70395cd496c647d5a6cc9d4b2b7fad"
  },
  81457: {
    "1.2": "0x643770e279d5d0733f21d6dc03a8efbabf3255b4",
    "2.0": "0xeabbcb3e8e415306207ef514f660a3f820025be3"
  },
  84531: {
    "1.2": "0xd0872d928672ae2ff74bdb2f5130ac12229cafaf"
  },
  84532: {
    "2.0": "0x95273d871c8156636e114b63797d78d7e1720d81"
  },
  421613: {
    "1.2": "0x3fc91a3afd70395cd496c647d5a6cc9d4b2b7fad"
  },
  7777777: {
    "2.0": "0x3315ef7ca28db74abadc6c44570efdf06b04b020"
  },
  11155111: {
    "1.2": "0x3fc91a3afd70395cd496c647d5a6cc9d4b2b7fad",
    "2.0": "0x3a9d48ab9751398bbfa63ad67599bb04e4bdf98b"
  }
};

// src/deploy-addresses.ts
var VERSION_TO_SDK = {
  "1.2": import_universal_router_sdk.UniversalRouterVersion.V1_2,
  "2.0": import_universal_router_sdk.UniversalRouterVersion.V2_0,
  "2.2.0": import_universal_router_sdk.UniversalRouterVersion.V2_2_0
};
function addressFromDeployJson(chainId, version) {
  if (version !== "1.2" && version !== "2.0") {
    return null;
  }
  const generatedVersion = version;
  return ADDRESSES_FROM_DEPLOY_JSON[chainId]?.[generatedVersion] ?? null;
}
function getUniversalRouterAddress(chainId, version) {
  const sdkVersion = VERSION_TO_SDK[version];
  try {
    return (0, import_universal_router_sdk.UNIVERSAL_ROUTER_ADDRESS)(sdkVersion, chainId);
  } catch {
    return addressFromDeployJson(chainId, version);
  }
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
