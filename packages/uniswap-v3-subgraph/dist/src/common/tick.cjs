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

// src/common/tick.ts
var tick_exports = {};
__export(tick_exports, {
  createTick: () => createTick,
  feeTierToTickSpacing: () => feeTierToTickSpacing
});
module.exports = __toCommonJS(tick_exports);
var import_graph_ts6 = require("@graphprotocol/graph-ts");

// generated/schema.ts
var import_graph_ts = require("@graphprotocol/graph-ts");
var Tick = class extends import_graph_ts.Entity {
  constructor(id) {
    super();
    this.set("id", import_graph_ts.Value.fromString(id));
  }
  save() {
    let id = this.get("id");
    assert(id != null, "Cannot save Tick entity without an ID");
    if (id) {
      assert(
        id.kind == import_graph_ts.ValueKind.STRING,
        `Entities of type Tick must have an ID of type String but the id '${id.displayData()}' is of type ${id.displayKind()}`
      );
      import_graph_ts.store.set("Tick", id.toString(), this);
    }
  }
  static loadInBlock(id) {
    return changetype(import_graph_ts.store.get_in_block("Tick", id));
  }
  static load(id) {
    return changetype(import_graph_ts.store.get("Tick", id));
  }
  get id() {
    let value = this.get("id");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toString();
    }
  }
  set id(value) {
    this.set("id", import_graph_ts.Value.fromString(value));
  }
  get poolAddress() {
    let value = this.get("poolAddress");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBytes();
    }
  }
  set poolAddress(value) {
    this.set("poolAddress", import_graph_ts.Value.fromBytes(value));
  }
  get tickIdx() {
    let value = this.get("tickIdx");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigInt();
    }
  }
  set tickIdx(value) {
    this.set("tickIdx", import_graph_ts.Value.fromBigInt(value));
  }
  get pool() {
    let value = this.get("pool");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBytes();
    }
  }
  set pool(value) {
    this.set("pool", import_graph_ts.Value.fromBytes(value));
  }
  get liquidityGross() {
    let value = this.get("liquidityGross");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigInt();
    }
  }
  set liquidityGross(value) {
    this.set("liquidityGross", import_graph_ts.Value.fromBigInt(value));
  }
  get liquidityNet() {
    let value = this.get("liquidityNet");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigInt();
    }
  }
  set liquidityNet(value) {
    this.set("liquidityNet", import_graph_ts.Value.fromBigInt(value));
  }
  get price0() {
    let value = this.get("price0");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set price0(value) {
    this.set("price0", import_graph_ts.Value.fromBigDecimal(value));
  }
  get price1() {
    let value = this.get("price1");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set price1(value) {
    this.set("price1", import_graph_ts.Value.fromBigDecimal(value));
  }
  get createdAtTimestamp() {
    let value = this.get("createdAtTimestamp");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigInt();
    }
  }
  set createdAtTimestamp(value) {
    this.set("createdAtTimestamp", import_graph_ts.Value.fromBigInt(value));
  }
  get createdAtBlockNumber() {
    let value = this.get("createdAtBlockNumber");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigInt();
    }
  }
  set createdAtBlockNumber(value) {
    this.set("createdAtBlockNumber", import_graph_ts.Value.fromBigInt(value));
  }
};

// src/common/constants.ts
var import_graph_ts4 = require("@graphprotocol/graph-ts");

// generated/Factory/Factory.ts
var import_graph_ts2 = require("@graphprotocol/graph-ts");
var FeeAmountEnabled = class extends import_graph_ts2.ethereum.Event {
  get params() {
    return new FeeAmountEnabled__Params(this);
  }
};
var FeeAmountEnabled__Params = class {
  constructor(event) {
    this._event = event;
  }
  get fee() {
    return this._event.parameters[0].value.toI32();
  }
  get tickSpacing() {
    return this._event.parameters[1].value.toI32();
  }
};
var OwnerChanged = class extends import_graph_ts2.ethereum.Event {
  get params() {
    return new OwnerChanged__Params(this);
  }
};
var OwnerChanged__Params = class {
  constructor(event) {
    this._event = event;
  }
  get oldOwner() {
    return this._event.parameters[0].value.toAddress();
  }
  get newOwner() {
    return this._event.parameters[1].value.toAddress();
  }
};
var PoolCreated = class extends import_graph_ts2.ethereum.Event {
  get params() {
    return new PoolCreated__Params(this);
  }
};
var PoolCreated__Params = class {
  constructor(event) {
    this._event = event;
  }
  get token0() {
    return this._event.parameters[0].value.toAddress();
  }
  get token1() {
    return this._event.parameters[1].value.toAddress();
  }
  get fee() {
    return this._event.parameters[2].value.toI32();
  }
  get tickSpacing() {
    return this._event.parameters[3].value.toI32();
  }
  get pool() {
    return this._event.parameters[4].value.toAddress();
  }
};
var Factory = class _Factory extends import_graph_ts2.ethereum.SmartContract {
  static bind(address) {
    return new _Factory("Factory", address);
  }
  createPool(tokenA, tokenB, fee) {
    let result = super.call(
      "createPool",
      "createPool(address,address,uint24):(address)",
      [
        import_graph_ts2.ethereum.Value.fromAddress(tokenA),
        import_graph_ts2.ethereum.Value.fromAddress(tokenB),
        import_graph_ts2.ethereum.Value.fromUnsignedBigInt(import_graph_ts2.BigInt.fromI32(fee))
      ]
    );
    return result[0].toAddress();
  }
  try_createPool(tokenA, tokenB, fee) {
    let result = super.tryCall(
      "createPool",
      "createPool(address,address,uint24):(address)",
      [
        import_graph_ts2.ethereum.Value.fromAddress(tokenA),
        import_graph_ts2.ethereum.Value.fromAddress(tokenB),
        import_graph_ts2.ethereum.Value.fromUnsignedBigInt(import_graph_ts2.BigInt.fromI32(fee))
      ]
    );
    if (result.reverted) {
      return new import_graph_ts2.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts2.ethereum.CallResult.fromValue(value[0].toAddress());
  }
  feeAmountTickSpacing(fee) {
    let result = super.call(
      "feeAmountTickSpacing",
      "feeAmountTickSpacing(uint24):(int24)",
      [import_graph_ts2.ethereum.Value.fromUnsignedBigInt(import_graph_ts2.BigInt.fromI32(fee))]
    );
    return result[0].toI32();
  }
  try_feeAmountTickSpacing(fee) {
    let result = super.tryCall(
      "feeAmountTickSpacing",
      "feeAmountTickSpacing(uint24):(int24)",
      [import_graph_ts2.ethereum.Value.fromUnsignedBigInt(import_graph_ts2.BigInt.fromI32(fee))]
    );
    if (result.reverted) {
      return new import_graph_ts2.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts2.ethereum.CallResult.fromValue(value[0].toI32());
  }
  getPool(tokenA, tokenB, fee) {
    let result = super.call(
      "getPool",
      "getPool(address,address,uint24):(address)",
      [
        import_graph_ts2.ethereum.Value.fromAddress(tokenA),
        import_graph_ts2.ethereum.Value.fromAddress(tokenB),
        import_graph_ts2.ethereum.Value.fromUnsignedBigInt(import_graph_ts2.BigInt.fromI32(fee))
      ]
    );
    return result[0].toAddress();
  }
  try_getPool(tokenA, tokenB, fee) {
    let result = super.tryCall(
      "getPool",
      "getPool(address,address,uint24):(address)",
      [
        import_graph_ts2.ethereum.Value.fromAddress(tokenA),
        import_graph_ts2.ethereum.Value.fromAddress(tokenB),
        import_graph_ts2.ethereum.Value.fromUnsignedBigInt(import_graph_ts2.BigInt.fromI32(fee))
      ]
    );
    if (result.reverted) {
      return new import_graph_ts2.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts2.ethereum.CallResult.fromValue(value[0].toAddress());
  }
  owner() {
    let result = super.call("owner", "owner():(address)", []);
    return result[0].toAddress();
  }
  try_owner() {
    let result = super.tryCall("owner", "owner():(address)", []);
    if (result.reverted) {
      return new import_graph_ts2.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts2.ethereum.CallResult.fromValue(value[0].toAddress());
  }
};
var CreatePoolCall = class extends import_graph_ts2.ethereum.Call {
  get inputs() {
    return new CreatePoolCall__Inputs(this);
  }
  get outputs() {
    return new CreatePoolCall__Outputs(this);
  }
};
var CreatePoolCall__Inputs = class {
  constructor(call) {
    this._call = call;
  }
  get tokenA() {
    return this._call.inputValues[0].value.toAddress();
  }
  get tokenB() {
    return this._call.inputValues[1].value.toAddress();
  }
  get fee() {
    return this._call.inputValues[2].value.toI32();
  }
};
var CreatePoolCall__Outputs = class {
  constructor(call) {
    this._call = call;
  }
  get pool() {
    return this._call.outputValues[0].value.toAddress();
  }
};
var EnableFeeAmountCall = class extends import_graph_ts2.ethereum.Call {
  get inputs() {
    return new EnableFeeAmountCall__Inputs(this);
  }
  get outputs() {
    return new EnableFeeAmountCall__Outputs(this);
  }
};
var EnableFeeAmountCall__Inputs = class {
  constructor(call) {
    this._call = call;
  }
  get fee() {
    return this._call.inputValues[0].value.toI32();
  }
  get tickSpacing() {
    return this._call.inputValues[1].value.toI32();
  }
};
var EnableFeeAmountCall__Outputs = class {
  constructor(call) {
    this._call = call;
  }
};
var SetOwnerCall = class extends import_graph_ts2.ethereum.Call {
  get inputs() {
    return new SetOwnerCall__Inputs(this);
  }
  get outputs() {
    return new SetOwnerCall__Outputs(this);
  }
};
var SetOwnerCall__Inputs = class {
  constructor(call) {
    this._call = call;
  }
  get _owner() {
    return this._call.inputValues[0].value.toAddress();
  }
};
var SetOwnerCall__Outputs = class {
  constructor(call) {
    this._call = call;
  }
};

// src/common/chain.ts
var import_graph_ts3 = require("@graphprotocol/graph-ts");
var FACTORY_ADDRESS = import_graph_ts3.Address.fromString(
  "0x1F98431c8aD98523631AE4a59f267346ea31F984"
);
var REFERENCE_TOKEN = import_graph_ts3.Address.fromString(
  "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2"
);
var STABLE_TOKEN_POOL = import_graph_ts3.Address.fromString(
  "0x8ad599c3a0ff1de082011efddc58f1908eb6e6d8"
);
var MINIMUM_NATIVE_LOCKED = import_graph_ts3.BigDecimal.fromString("20");
var ROLL_DELETE_HOUR_LIMITER = import_graph_ts3.BigInt.fromI32(500);
var ROLL_DELETE_MINUTE_LIMITER = import_graph_ts3.BigInt.fromI32(1e3);
var WHITELIST_TOKENS = [
  REFERENCE_TOKEN.toHexString(),
  // WETH
  "0x6b175474e89094c44da98b954eedeac495271d0f",
  // DAI
  "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
  // USDC
  "0xdac17f958d2ee523a2206206994597c13d831ec7",
  // USDT
  "0x0000000000085d4780b73119b644ae5ecd22b376",
  // TUSD
  "0x2260fac5e5542a773aa44fbcfedf7c193bc2c599",
  // WBTC
  "0x5d3a536e4d6dbd6114cc1ead35777bab948e3643",
  // cDAI
  "0x39aa39c021dfbae8fac545936693ac917d5e7563",
  // cUSDC
  "0x86fadb80d8d2cff3c3680819e4da99c10232ba0f",
  // EBASE
  "0x57ab1ec28d129707052df4df418d58a2d46d5f51",
  // sUSD
  "0x9f8f72aa9304c8b593d555f12ef6589cc3a579a2",
  // MKR
  "0xc00e94cb662c3520282e6f5717214004a7f26888",
  // COMP
  "0x514910771af9ca656af840dff83e8264ecf986ca",
  // LINK
  "0xc011a73ee8576fb46f5e1c5751ca3b9fe0af2a6f",
  // SNX
  "0x0bc529c00c6401aef6d220be8c6ea1667f6ad93e",
  // YFI
  "0x111111111117dc0aa78b770fa6a738034120c302",
  // 1INCH
  "0xdf5e0e81dff6faf3a7e52ba697820c5e32d806a8",
  // yCurv
  "0x956f47f50a910163d8bf957cf5846d573e7f87ca",
  // FEI
  "0x7d1afa7b718fb893db30a3abc0cfc608aacfebb0",
  // MATIC
  "0x7fc66500c84a76ad7e9c93437bfc5ac33e2ddae9",
  // AAVE
  "0xfe2e637202056d30016725477c5da089ab0a043a"
  // sETH2
];
var STATIC_TOKEN_DEFINITIONS = [
  {
    address: import_graph_ts3.Address.fromString("0xe0b7927c4af23765cb51314a0e0521a9645f0e2a"),
    symbol: "DGD",
    name: "DGD",
    decimals: import_graph_ts3.BigInt.fromI32(9)
  },
  {
    address: import_graph_ts3.Address.fromString("0x7fc66500c84a76ad7e9c93437bfc5ac33e2ddae9"),
    symbol: "AAVE",
    name: "Aave Token",
    decimals: import_graph_ts3.BigInt.fromI32(18)
  },
  {
    address: import_graph_ts3.Address.fromString("0xeb9951021698b42e4399f9cbb6267aa35f82d59d"),
    symbol: "LIF",
    name: "Lif",
    decimals: import_graph_ts3.BigInt.fromI32(18)
  },
  {
    address: import_graph_ts3.Address.fromString("0xbdeb4b83251fb146687fa19d1c660f99411eefe3"),
    symbol: "SVD",
    name: "savedroid",
    decimals: import_graph_ts3.BigInt.fromI32(18)
  },
  {
    address: import_graph_ts3.Address.fromString("0xbb9bc244d798123fde783fcc1c72d3bb8c189413"),
    symbol: "TheDAO",
    name: "TheDAO",
    decimals: import_graph_ts3.BigInt.fromI32(16)
  },
  {
    address: import_graph_ts3.Address.fromString("0x38c6a68304cdefb9bec48bbfaaba5c5b47818bb2"),
    symbol: "HPB",
    name: "HPBCoin",
    decimals: import_graph_ts3.BigInt.fromI32(18)
  }
];

// src/common/constants.ts
var ZERO_BI = import_graph_ts4.BigInt.fromI32(0);
var ONE_BI = import_graph_ts4.BigInt.fromI32(1);
var ZERO_BD = import_graph_ts4.BigDecimal.fromString("0");
var ONE_BD = import_graph_ts4.BigDecimal.fromString("1");
var BI_18 = import_graph_ts4.BigInt.fromI32(18);
var factoryContract = Factory.bind(FACTORY_ADDRESS);

// src/common/utils.ts
var import_graph_ts5 = require("@graphprotocol/graph-ts");
function safeDiv(amount0, amount1) {
  if (amount1.equals(ZERO_BD)) {
    return ZERO_BD;
  } else {
    return amount0.div(amount1);
  }
}
function bigDecimalExponated(value, power) {
  if (power.equals(ZERO_BI)) {
    return ONE_BD;
  }
  let negativePower = power.lt(ZERO_BI);
  let result = ZERO_BD.plus(value);
  let powerAbs = power.abs();
  for (let i = ONE_BI; i.lt(powerAbs); i = i.plus(ONE_BI)) {
    result = result.times(value);
  }
  if (negativePower) {
    result = safeDiv(ONE_BD, result);
  }
  return result;
}

// src/common/tick.ts
function createTick(tickId, tickIdx, poolId, event) {
  const tick = new Tick(tickId);
  tick.tickIdx = import_graph_ts6.BigInt.fromI32(tickIdx);
  tick.pool = poolId;
  tick.poolAddress = poolId;
  tick.createdAtTimestamp = event.block.timestamp;
  tick.createdAtBlockNumber = event.block.number;
  tick.liquidityGross = ZERO_BI;
  tick.liquidityNet = ZERO_BI;
  tick.price0 = ONE_BD;
  tick.price1 = ONE_BD;
  const price0 = bigDecimalExponated(import_graph_ts6.BigDecimal.fromString("1.0001"), import_graph_ts6.BigInt.fromI32(tickIdx));
  tick.price0 = price0;
  tick.price1 = safeDiv(ONE_BD, price0);
  return tick;
}
function feeTierToTickSpacing(feeTier) {
  if (feeTier.equals(import_graph_ts6.BigInt.fromI32(1e4))) {
    return import_graph_ts6.BigInt.fromI32(200);
  }
  if (feeTier.equals(import_graph_ts6.BigInt.fromI32(3e3))) {
    return import_graph_ts6.BigInt.fromI32(60);
  }
  if (feeTier.equals(import_graph_ts6.BigInt.fromI32(500))) {
    return import_graph_ts6.BigInt.fromI32(10);
  }
  if (feeTier.equals(import_graph_ts6.BigInt.fromI32(100))) {
    return import_graph_ts6.BigInt.fromI32(1);
  }
  throw Error("Unexpected fee tier");
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  createTick,
  feeTierToTickSpacing
});
