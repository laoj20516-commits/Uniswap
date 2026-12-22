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

// src/common/entityGetters.ts
var entityGetters_exports = {};
__export(entityGetters_exports, {
  getBundle: () => getBundle,
  getFactory: () => getFactory,
  getPool: () => getPool,
  getToken: () => getToken
});
module.exports = __toCommonJS(entityGetters_exports);

// generated/schema.ts
var import_graph_ts = require("@graphprotocol/graph-ts");
var Factory = class extends import_graph_ts.Entity {
  constructor(id) {
    super();
    this.set("id", import_graph_ts.Value.fromString(id));
  }
  save() {
    let id = this.get("id");
    assert(id != null, "Cannot save Factory entity without an ID");
    if (id) {
      assert(
        id.kind == import_graph_ts.ValueKind.STRING,
        `Entities of type Factory must have an ID of type String but the id '${id.displayData()}' is of type ${id.displayKind()}`
      );
      import_graph_ts.store.set("Factory", id.toString(), this);
    }
  }
  static loadInBlock(id) {
    return changetype(import_graph_ts.store.get_in_block("Factory", id));
  }
  static load(id) {
    return changetype(import_graph_ts.store.get("Factory", id));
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
  get poolCount() {
    let value = this.get("poolCount");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigInt();
    }
  }
  set poolCount(value) {
    this.set("poolCount", import_graph_ts.Value.fromBigInt(value));
  }
  get txCount() {
    let value = this.get("txCount");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigInt();
    }
  }
  set txCount(value) {
    this.set("txCount", import_graph_ts.Value.fromBigInt(value));
  }
  get totalVolumeUSD() {
    let value = this.get("totalVolumeUSD");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set totalVolumeUSD(value) {
    this.set("totalVolumeUSD", import_graph_ts.Value.fromBigDecimal(value));
  }
  get totalVolumeETH() {
    let value = this.get("totalVolumeETH");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set totalVolumeETH(value) {
    this.set("totalVolumeETH", import_graph_ts.Value.fromBigDecimal(value));
  }
  get totalFeesUSD() {
    let value = this.get("totalFeesUSD");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set totalFeesUSD(value) {
    this.set("totalFeesUSD", import_graph_ts.Value.fromBigDecimal(value));
  }
  get totalFeesETH() {
    let value = this.get("totalFeesETH");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set totalFeesETH(value) {
    this.set("totalFeesETH", import_graph_ts.Value.fromBigDecimal(value));
  }
  get untrackedVolumeUSD() {
    let value = this.get("untrackedVolumeUSD");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set untrackedVolumeUSD(value) {
    this.set("untrackedVolumeUSD", import_graph_ts.Value.fromBigDecimal(value));
  }
  get totalValueLockedUSD() {
    let value = this.get("totalValueLockedUSD");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set totalValueLockedUSD(value) {
    this.set("totalValueLockedUSD", import_graph_ts.Value.fromBigDecimal(value));
  }
  get totalValueLockedETH() {
    let value = this.get("totalValueLockedETH");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set totalValueLockedETH(value) {
    this.set("totalValueLockedETH", import_graph_ts.Value.fromBigDecimal(value));
  }
  get totalValueLockedUSDUntracked() {
    let value = this.get("totalValueLockedUSDUntracked");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set totalValueLockedUSDUntracked(value) {
    this.set("totalValueLockedUSDUntracked", import_graph_ts.Value.fromBigDecimal(value));
  }
  get totalValueLockedETHUntracked() {
    let value = this.get("totalValueLockedETHUntracked");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set totalValueLockedETHUntracked(value) {
    this.set("totalValueLockedETHUntracked", import_graph_ts.Value.fromBigDecimal(value));
  }
  get owner() {
    let value = this.get("owner");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toString();
    }
  }
  set owner(value) {
    this.set("owner", import_graph_ts.Value.fromString(value));
  }
};
var Bundle = class extends import_graph_ts.Entity {
  constructor(id) {
    super();
    this.set("id", import_graph_ts.Value.fromString(id));
  }
  save() {
    let id = this.get("id");
    assert(id != null, "Cannot save Bundle entity without an ID");
    if (id) {
      assert(
        id.kind == import_graph_ts.ValueKind.STRING,
        `Entities of type Bundle must have an ID of type String but the id '${id.displayData()}' is of type ${id.displayKind()}`
      );
      import_graph_ts.store.set("Bundle", id.toString(), this);
    }
  }
  static loadInBlock(id) {
    return changetype(import_graph_ts.store.get_in_block("Bundle", id));
  }
  static load(id) {
    return changetype(import_graph_ts.store.get("Bundle", id));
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
  get ethPriceUSD() {
    let value = this.get("ethPriceUSD");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set ethPriceUSD(value) {
    this.set("ethPriceUSD", import_graph_ts.Value.fromBigDecimal(value));
  }
};
var Token = class extends import_graph_ts.Entity {
  constructor(id) {
    super();
    this.set("id", import_graph_ts.Value.fromBytes(id));
  }
  save() {
    let id = this.get("id");
    assert(id != null, "Cannot save Token entity without an ID");
    if (id) {
      assert(
        id.kind == import_graph_ts.ValueKind.BYTES,
        `Entities of type Token must have an ID of type Bytes but the id '${id.displayData()}' is of type ${id.displayKind()}`
      );
      import_graph_ts.store.set("Token", id.toBytes().toHexString(), this);
    }
  }
  static loadInBlock(id) {
    return changetype(
      import_graph_ts.store.get_in_block("Token", id.toHexString())
    );
  }
  static load(id) {
    return changetype(import_graph_ts.store.get("Token", id.toHexString()));
  }
  get id() {
    let value = this.get("id");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBytes();
    }
  }
  set id(value) {
    this.set("id", import_graph_ts.Value.fromBytes(value));
  }
  get symbol() {
    let value = this.get("symbol");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toString();
    }
  }
  set symbol(value) {
    this.set("symbol", import_graph_ts.Value.fromString(value));
  }
  get name() {
    let value = this.get("name");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toString();
    }
  }
  set name(value) {
    this.set("name", import_graph_ts.Value.fromString(value));
  }
  get decimals() {
    let value = this.get("decimals");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigInt();
    }
  }
  set decimals(value) {
    this.set("decimals", import_graph_ts.Value.fromBigInt(value));
  }
  get totalSupply() {
    let value = this.get("totalSupply");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigInt();
    }
  }
  set totalSupply(value) {
    this.set("totalSupply", import_graph_ts.Value.fromBigInt(value));
  }
  get volume() {
    let value = this.get("volume");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set volume(value) {
    this.set("volume", import_graph_ts.Value.fromBigDecimal(value));
  }
  get volumeUSD() {
    let value = this.get("volumeUSD");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set volumeUSD(value) {
    this.set("volumeUSD", import_graph_ts.Value.fromBigDecimal(value));
  }
  get untrackedVolumeUSD() {
    let value = this.get("untrackedVolumeUSD");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set untrackedVolumeUSD(value) {
    this.set("untrackedVolumeUSD", import_graph_ts.Value.fromBigDecimal(value));
  }
  get feesUSD() {
    let value = this.get("feesUSD");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set feesUSD(value) {
    this.set("feesUSD", import_graph_ts.Value.fromBigDecimal(value));
  }
  get txCount() {
    let value = this.get("txCount");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigInt();
    }
  }
  set txCount(value) {
    this.set("txCount", import_graph_ts.Value.fromBigInt(value));
  }
  get poolCount() {
    let value = this.get("poolCount");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigInt();
    }
  }
  set poolCount(value) {
    this.set("poolCount", import_graph_ts.Value.fromBigInt(value));
  }
  get totalValueLocked() {
    let value = this.get("totalValueLocked");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set totalValueLocked(value) {
    this.set("totalValueLocked", import_graph_ts.Value.fromBigDecimal(value));
  }
  get totalValueLockedUSD() {
    let value = this.get("totalValueLockedUSD");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set totalValueLockedUSD(value) {
    this.set("totalValueLockedUSD", import_graph_ts.Value.fromBigDecimal(value));
  }
  get totalValueLockedUSDUntracked() {
    let value = this.get("totalValueLockedUSDUntracked");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set totalValueLockedUSDUntracked(value) {
    this.set("totalValueLockedUSDUntracked", import_graph_ts.Value.fromBigDecimal(value));
  }
  get derivedETH() {
    let value = this.get("derivedETH");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set derivedETH(value) {
    this.set("derivedETH", import_graph_ts.Value.fromBigDecimal(value));
  }
  get priceUSD() {
    let value = this.get("priceUSD");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set priceUSD(value) {
    this.set("priceUSD", import_graph_ts.Value.fromBigDecimal(value));
  }
  get whitelistPools() {
    let value = this.get("whitelistPools");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBytesArray();
    }
  }
  set whitelistPools(value) {
    this.set("whitelistPools", import_graph_ts.Value.fromBytesArray(value));
  }
  get tokenDayData() {
    return new TokenDayDataLoader(
      "Token",
      this.get("id").toBytes().toHexString(),
      "tokenDayData"
    );
  }
};
var Pool = class extends import_graph_ts.Entity {
  constructor(id) {
    super();
    this.set("id", import_graph_ts.Value.fromBytes(id));
  }
  save() {
    let id = this.get("id");
    assert(id != null, "Cannot save Pool entity without an ID");
    if (id) {
      assert(
        id.kind == import_graph_ts.ValueKind.BYTES,
        `Entities of type Pool must have an ID of type Bytes but the id '${id.displayData()}' is of type ${id.displayKind()}`
      );
      import_graph_ts.store.set("Pool", id.toBytes().toHexString(), this);
    }
  }
  static loadInBlock(id) {
    return changetype(
      import_graph_ts.store.get_in_block("Pool", id.toHexString())
    );
  }
  static load(id) {
    return changetype(import_graph_ts.store.get("Pool", id.toHexString()));
  }
  get id() {
    let value = this.get("id");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBytes();
    }
  }
  set id(value) {
    this.set("id", import_graph_ts.Value.fromBytes(value));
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
  get token0() {
    let value = this.get("token0");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBytes();
    }
  }
  set token0(value) {
    this.set("token0", import_graph_ts.Value.fromBytes(value));
  }
  get token1() {
    let value = this.get("token1");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBytes();
    }
  }
  set token1(value) {
    this.set("token1", import_graph_ts.Value.fromBytes(value));
  }
  get feeTier() {
    let value = this.get("feeTier");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigInt();
    }
  }
  set feeTier(value) {
    this.set("feeTier", import_graph_ts.Value.fromBigInt(value));
  }
  get liquidity() {
    let value = this.get("liquidity");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigInt();
    }
  }
  set liquidity(value) {
    this.set("liquidity", import_graph_ts.Value.fromBigInt(value));
  }
  get sqrtPrice() {
    let value = this.get("sqrtPrice");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigInt();
    }
  }
  set sqrtPrice(value) {
    this.set("sqrtPrice", import_graph_ts.Value.fromBigInt(value));
  }
  get token0Price() {
    let value = this.get("token0Price");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set token0Price(value) {
    this.set("token0Price", import_graph_ts.Value.fromBigDecimal(value));
  }
  get token1Price() {
    let value = this.get("token1Price");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set token1Price(value) {
    this.set("token1Price", import_graph_ts.Value.fromBigDecimal(value));
  }
  get tick() {
    let value = this.get("tick");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      return null;
    } else {
      return value.toBigInt();
    }
  }
  set tick(value) {
    if (!value) {
      this.unset("tick");
    } else {
      this.set("tick", import_graph_ts.Value.fromBigInt(value));
    }
  }
  get observationIndex() {
    let value = this.get("observationIndex");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigInt();
    }
  }
  set observationIndex(value) {
    this.set("observationIndex", import_graph_ts.Value.fromBigInt(value));
  }
  get volumeToken0() {
    let value = this.get("volumeToken0");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set volumeToken0(value) {
    this.set("volumeToken0", import_graph_ts.Value.fromBigDecimal(value));
  }
  get volumeToken1() {
    let value = this.get("volumeToken1");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set volumeToken1(value) {
    this.set("volumeToken1", import_graph_ts.Value.fromBigDecimal(value));
  }
  get volumeUSD() {
    let value = this.get("volumeUSD");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set volumeUSD(value) {
    this.set("volumeUSD", import_graph_ts.Value.fromBigDecimal(value));
  }
  get untrackedVolumeUSD() {
    let value = this.get("untrackedVolumeUSD");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set untrackedVolumeUSD(value) {
    this.set("untrackedVolumeUSD", import_graph_ts.Value.fromBigDecimal(value));
  }
  get feesUSD() {
    let value = this.get("feesUSD");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set feesUSD(value) {
    this.set("feesUSD", import_graph_ts.Value.fromBigDecimal(value));
  }
  get txCount() {
    let value = this.get("txCount");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigInt();
    }
  }
  set txCount(value) {
    this.set("txCount", import_graph_ts.Value.fromBigInt(value));
  }
  get collectedFeesToken0() {
    let value = this.get("collectedFeesToken0");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set collectedFeesToken0(value) {
    this.set("collectedFeesToken0", import_graph_ts.Value.fromBigDecimal(value));
  }
  get collectedFeesToken1() {
    let value = this.get("collectedFeesToken1");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set collectedFeesToken1(value) {
    this.set("collectedFeesToken1", import_graph_ts.Value.fromBigDecimal(value));
  }
  get collectedFeesUSD() {
    let value = this.get("collectedFeesUSD");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set collectedFeesUSD(value) {
    this.set("collectedFeesUSD", import_graph_ts.Value.fromBigDecimal(value));
  }
  get totalValueLockedToken0() {
    let value = this.get("totalValueLockedToken0");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set totalValueLockedToken0(value) {
    this.set("totalValueLockedToken0", import_graph_ts.Value.fromBigDecimal(value));
  }
  get totalValueLockedToken1() {
    let value = this.get("totalValueLockedToken1");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set totalValueLockedToken1(value) {
    this.set("totalValueLockedToken1", import_graph_ts.Value.fromBigDecimal(value));
  }
  get totalValueLockedETH() {
    let value = this.get("totalValueLockedETH");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set totalValueLockedETH(value) {
    this.set("totalValueLockedETH", import_graph_ts.Value.fromBigDecimal(value));
  }
  get totalValueLockedUSD() {
    let value = this.get("totalValueLockedUSD");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set totalValueLockedUSD(value) {
    this.set("totalValueLockedUSD", import_graph_ts.Value.fromBigDecimal(value));
  }
  get totalValueLockedUSDUntracked() {
    let value = this.get("totalValueLockedUSDUntracked");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set totalValueLockedUSDUntracked(value) {
    this.set("totalValueLockedUSDUntracked", import_graph_ts.Value.fromBigDecimal(value));
  }
  get liquidityProviderCount() {
    let value = this.get("liquidityProviderCount");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigInt();
    }
  }
  set liquidityProviderCount(value) {
    this.set("liquidityProviderCount", import_graph_ts.Value.fromBigInt(value));
  }
  get poolHourData() {
    return new PoolHourDataLoader(
      "Pool",
      this.get("id").toBytes().toHexString(),
      "poolHourData"
    );
  }
  get poolDayData() {
    return new PoolDayDataLoader(
      "Pool",
      this.get("id").toBytes().toHexString(),
      "poolDayData"
    );
  }
  get mints() {
    return new MintLoader(
      "Pool",
      this.get("id").toBytes().toHexString(),
      "mints"
    );
  }
  get burns() {
    return new BurnLoader(
      "Pool",
      this.get("id").toBytes().toHexString(),
      "burns"
    );
  }
  get swaps() {
    return new SwapLoader(
      "Pool",
      this.get("id").toBytes().toHexString(),
      "swaps"
    );
  }
  get collects() {
    return new CollectLoader(
      "Pool",
      this.get("id").toBytes().toHexString(),
      "collects"
    );
  }
  get ticks() {
    return new TickLoader(
      "Pool",
      this.get("id").toBytes().toHexString(),
      "ticks"
    );
  }
};
var TokenDayDataLoader = class extends import_graph_ts.Entity {
  constructor(entity, id, field) {
    super();
    this._entity = entity;
    this._id = id;
    this._field = field;
  }
  load() {
    let value = import_graph_ts.store.loadRelated(this._entity, this._id, this._field);
    return changetype(value);
  }
};
var PoolHourDataLoader = class extends import_graph_ts.Entity {
  constructor(entity, id, field) {
    super();
    this._entity = entity;
    this._id = id;
    this._field = field;
  }
  load() {
    let value = import_graph_ts.store.loadRelated(this._entity, this._id, this._field);
    return changetype(value);
  }
};
var PoolDayDataLoader = class extends import_graph_ts.Entity {
  constructor(entity, id, field) {
    super();
    this._entity = entity;
    this._id = id;
    this._field = field;
  }
  load() {
    let value = import_graph_ts.store.loadRelated(this._entity, this._id, this._field);
    return changetype(value);
  }
};
var MintLoader = class extends import_graph_ts.Entity {
  constructor(entity, id, field) {
    super();
    this._entity = entity;
    this._id = id;
    this._field = field;
  }
  load() {
    let value = import_graph_ts.store.loadRelated(this._entity, this._id, this._field);
    return changetype(value);
  }
};
var BurnLoader = class extends import_graph_ts.Entity {
  constructor(entity, id, field) {
    super();
    this._entity = entity;
    this._id = id;
    this._field = field;
  }
  load() {
    let value = import_graph_ts.store.loadRelated(this._entity, this._id, this._field);
    return changetype(value);
  }
};
var SwapLoader = class extends import_graph_ts.Entity {
  constructor(entity, id, field) {
    super();
    this._entity = entity;
    this._id = id;
    this._field = field;
  }
  load() {
    let value = import_graph_ts.store.loadRelated(this._entity, this._id, this._field);
    return changetype(value);
  }
};
var CollectLoader = class extends import_graph_ts.Entity {
  constructor(entity, id, field) {
    super();
    this._entity = entity;
    this._id = id;
    this._field = field;
  }
  load() {
    let value = import_graph_ts.store.loadRelated(this._entity, this._id, this._field);
    return changetype(value);
  }
};
var TickLoader = class extends import_graph_ts.Entity {
  constructor(entity, id, field) {
    super();
    this._entity = entity;
    this._id = id;
    this._field = field;
  }
  load() {
    let value = import_graph_ts.store.loadRelated(this._entity, this._id, this._field);
    return changetype(value);
  }
};

// src/common/chain.ts
var import_graph_ts2 = require("@graphprotocol/graph-ts");
var FACTORY_ADDRESS = import_graph_ts2.Address.fromString(
  "0x1F98431c8aD98523631AE4a59f267346ea31F984"
);
var REFERENCE_TOKEN = import_graph_ts2.Address.fromString(
  "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2"
);
var STABLE_TOKEN_POOL = import_graph_ts2.Address.fromString(
  "0x8ad599c3a0ff1de082011efddc58f1908eb6e6d8"
);
var MINIMUM_NATIVE_LOCKED = import_graph_ts2.BigDecimal.fromString("20");
var ROLL_DELETE_HOUR_LIMITER = import_graph_ts2.BigInt.fromI32(500);
var ROLL_DELETE_MINUTE_LIMITER = import_graph_ts2.BigInt.fromI32(1e3);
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
    address: import_graph_ts2.Address.fromString("0xe0b7927c4af23765cb51314a0e0521a9645f0e2a"),
    symbol: "DGD",
    name: "DGD",
    decimals: import_graph_ts2.BigInt.fromI32(9)
  },
  {
    address: import_graph_ts2.Address.fromString("0x7fc66500c84a76ad7e9c93437bfc5ac33e2ddae9"),
    symbol: "AAVE",
    name: "Aave Token",
    decimals: import_graph_ts2.BigInt.fromI32(18)
  },
  {
    address: import_graph_ts2.Address.fromString("0xeb9951021698b42e4399f9cbb6267aa35f82d59d"),
    symbol: "LIF",
    name: "Lif",
    decimals: import_graph_ts2.BigInt.fromI32(18)
  },
  {
    address: import_graph_ts2.Address.fromString("0xbdeb4b83251fb146687fa19d1c660f99411eefe3"),
    symbol: "SVD",
    name: "savedroid",
    decimals: import_graph_ts2.BigInt.fromI32(18)
  },
  {
    address: import_graph_ts2.Address.fromString("0xbb9bc244d798123fde783fcc1c72d3bb8c189413"),
    symbol: "TheDAO",
    name: "TheDAO",
    decimals: import_graph_ts2.BigInt.fromI32(16)
  },
  {
    address: import_graph_ts2.Address.fromString("0x38c6a68304cdefb9bec48bbfaaba5c5b47818bb2"),
    symbol: "HPB",
    name: "HPBCoin",
    decimals: import_graph_ts2.BigInt.fromI32(18)
  }
];

// src/common/constants.ts
var import_graph_ts4 = require("@graphprotocol/graph-ts");

// generated/Factory/Factory.ts
var import_graph_ts3 = require("@graphprotocol/graph-ts");
var FeeAmountEnabled = class extends import_graph_ts3.ethereum.Event {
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
var OwnerChanged = class extends import_graph_ts3.ethereum.Event {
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
var PoolCreated = class extends import_graph_ts3.ethereum.Event {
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
var Factory2 = class _Factory extends import_graph_ts3.ethereum.SmartContract {
  static bind(address) {
    return new _Factory("Factory", address);
  }
  createPool(tokenA, tokenB, fee) {
    let result = super.call(
      "createPool",
      "createPool(address,address,uint24):(address)",
      [
        import_graph_ts3.ethereum.Value.fromAddress(tokenA),
        import_graph_ts3.ethereum.Value.fromAddress(tokenB),
        import_graph_ts3.ethereum.Value.fromUnsignedBigInt(import_graph_ts3.BigInt.fromI32(fee))
      ]
    );
    return result[0].toAddress();
  }
  try_createPool(tokenA, tokenB, fee) {
    let result = super.tryCall(
      "createPool",
      "createPool(address,address,uint24):(address)",
      [
        import_graph_ts3.ethereum.Value.fromAddress(tokenA),
        import_graph_ts3.ethereum.Value.fromAddress(tokenB),
        import_graph_ts3.ethereum.Value.fromUnsignedBigInt(import_graph_ts3.BigInt.fromI32(fee))
      ]
    );
    if (result.reverted) {
      return new import_graph_ts3.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts3.ethereum.CallResult.fromValue(value[0].toAddress());
  }
  feeAmountTickSpacing(fee) {
    let result = super.call(
      "feeAmountTickSpacing",
      "feeAmountTickSpacing(uint24):(int24)",
      [import_graph_ts3.ethereum.Value.fromUnsignedBigInt(import_graph_ts3.BigInt.fromI32(fee))]
    );
    return result[0].toI32();
  }
  try_feeAmountTickSpacing(fee) {
    let result = super.tryCall(
      "feeAmountTickSpacing",
      "feeAmountTickSpacing(uint24):(int24)",
      [import_graph_ts3.ethereum.Value.fromUnsignedBigInt(import_graph_ts3.BigInt.fromI32(fee))]
    );
    if (result.reverted) {
      return new import_graph_ts3.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts3.ethereum.CallResult.fromValue(value[0].toI32());
  }
  getPool(tokenA, tokenB, fee) {
    let result = super.call(
      "getPool",
      "getPool(address,address,uint24):(address)",
      [
        import_graph_ts3.ethereum.Value.fromAddress(tokenA),
        import_graph_ts3.ethereum.Value.fromAddress(tokenB),
        import_graph_ts3.ethereum.Value.fromUnsignedBigInt(import_graph_ts3.BigInt.fromI32(fee))
      ]
    );
    return result[0].toAddress();
  }
  try_getPool(tokenA, tokenB, fee) {
    let result = super.tryCall(
      "getPool",
      "getPool(address,address,uint24):(address)",
      [
        import_graph_ts3.ethereum.Value.fromAddress(tokenA),
        import_graph_ts3.ethereum.Value.fromAddress(tokenB),
        import_graph_ts3.ethereum.Value.fromUnsignedBigInt(import_graph_ts3.BigInt.fromI32(fee))
      ]
    );
    if (result.reverted) {
      return new import_graph_ts3.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts3.ethereum.CallResult.fromValue(value[0].toAddress());
  }
  owner() {
    let result = super.call("owner", "owner():(address)", []);
    return result[0].toAddress();
  }
  try_owner() {
    let result = super.tryCall("owner", "owner():(address)", []);
    if (result.reverted) {
      return new import_graph_ts3.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts3.ethereum.CallResult.fromValue(value[0].toAddress());
  }
};
var CreatePoolCall = class extends import_graph_ts3.ethereum.Call {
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
var EnableFeeAmountCall = class extends import_graph_ts3.ethereum.Call {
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
var SetOwnerCall = class extends import_graph_ts3.ethereum.Call {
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

// src/common/constants.ts
var ADDRESS_ZERO = "0x0000000000000000000000000000000000000000";
var ZERO_BI = import_graph_ts4.BigInt.fromI32(0);
var ONE_BI = import_graph_ts4.BigInt.fromI32(1);
var ZERO_BD = import_graph_ts4.BigDecimal.fromString("0");
var ONE_BD = import_graph_ts4.BigDecimal.fromString("1");
var BI_18 = import_graph_ts4.BigInt.fromI32(18);
var factoryContract = Factory2.bind(FACTORY_ADDRESS);

// src/common/entityGetters.ts
function getBundle() {
  let bundle = Bundle.load("1");
  if (!bundle) {
    bundle = new Bundle("1");
    bundle.ethPriceUSD = ZERO_BD;
    bundle.save();
  }
  return bundle;
}
function getFactory() {
  let factory = Factory.load(FACTORY_ADDRESS.toHexString());
  if (!factory) {
    factory = new Factory(FACTORY_ADDRESS.toHexString());
    factory.poolCount = ZERO_BI;
    factory.totalVolumeETH = ZERO_BD;
    factory.totalVolumeUSD = ZERO_BD;
    factory.untrackedVolumeUSD = ZERO_BD;
    factory.totalFeesUSD = ZERO_BD;
    factory.totalFeesETH = ZERO_BD;
    factory.totalValueLockedETH = ZERO_BD;
    factory.totalValueLockedUSD = ZERO_BD;
    factory.totalValueLockedUSDUntracked = ZERO_BD;
    factory.totalValueLockedETHUntracked = ZERO_BD;
    factory.txCount = ZERO_BI;
    factory.owner = ADDRESS_ZERO;
    getBundle();
  }
  return factory;
}
function getPool(address) {
  const pool = Pool.load(address);
  return pool;
}
function getToken(address) {
  const token = Token.load(address);
  return token;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  getBundle,
  getFactory,
  getPool,
  getToken
});
