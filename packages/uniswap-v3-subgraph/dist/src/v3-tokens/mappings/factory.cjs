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

// src/v3-tokens/mappings/factory.ts
var factory_exports = {};
__export(factory_exports, {
  handlePoolCreated: () => handlePoolCreated
});
module.exports = __toCommonJS(factory_exports);
var import_graph_ts13 = require("@graphprotocol/graph-ts");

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

// generated/templates.ts
var import_graph_ts2 = require("@graphprotocol/graph-ts");
var Pool2 = class extends import_graph_ts2.DataSourceTemplate {
  static create(address) {
    import_graph_ts2.DataSourceTemplate.create("Pool", [address.toHex()]);
  }
  static createWithContext(address, context) {
    import_graph_ts2.DataSourceTemplate.createWithContext("Pool", [address.toHex()], context);
  }
};

// src/common/backfill.ts
var import_graph_ts12 = require("@graphprotocol/graph-ts");

// generated/Factory/ERC20.ts
var import_graph_ts3 = require("@graphprotocol/graph-ts");
var Approval = class extends import_graph_ts3.ethereum.Event {
  get params() {
    return new Approval__Params(this);
  }
};
var Approval__Params = class {
  constructor(event) {
    this._event = event;
  }
  get owner() {
    return this._event.parameters[0].value.toAddress();
  }
  get spender() {
    return this._event.parameters[1].value.toAddress();
  }
  get value() {
    return this._event.parameters[2].value.toBigInt();
  }
};
var Transfer = class extends import_graph_ts3.ethereum.Event {
  get params() {
    return new Transfer__Params(this);
  }
};
var Transfer__Params = class {
  constructor(event) {
    this._event = event;
  }
  get from() {
    return this._event.parameters[0].value.toAddress();
  }
  get to() {
    return this._event.parameters[1].value.toAddress();
  }
  get value() {
    return this._event.parameters[2].value.toBigInt();
  }
};
var ERC20 = class _ERC20 extends import_graph_ts3.ethereum.SmartContract {
  static bind(address) {
    return new _ERC20("ERC20", address);
  }
  name() {
    let result = super.call("name", "name():(string)", []);
    return result[0].toString();
  }
  try_name() {
    let result = super.tryCall("name", "name():(string)", []);
    if (result.reverted) {
      return new import_graph_ts3.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts3.ethereum.CallResult.fromValue(value[0].toString());
  }
  approve(_spender, _value) {
    let result = super.call("approve", "approve(address,uint256):(bool)", [
      import_graph_ts3.ethereum.Value.fromAddress(_spender),
      import_graph_ts3.ethereum.Value.fromUnsignedBigInt(_value)
    ]);
    return result[0].toBoolean();
  }
  try_approve(_spender, _value) {
    let result = super.tryCall("approve", "approve(address,uint256):(bool)", [
      import_graph_ts3.ethereum.Value.fromAddress(_spender),
      import_graph_ts3.ethereum.Value.fromUnsignedBigInt(_value)
    ]);
    if (result.reverted) {
      return new import_graph_ts3.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts3.ethereum.CallResult.fromValue(value[0].toBoolean());
  }
  totalSupply() {
    let result = super.call("totalSupply", "totalSupply():(uint256)", []);
    return result[0].toBigInt();
  }
  try_totalSupply() {
    let result = super.tryCall("totalSupply", "totalSupply():(uint256)", []);
    if (result.reverted) {
      return new import_graph_ts3.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts3.ethereum.CallResult.fromValue(value[0].toBigInt());
  }
  transferFrom(_from, _to, _value) {
    let result = super.call(
      "transferFrom",
      "transferFrom(address,address,uint256):(bool)",
      [
        import_graph_ts3.ethereum.Value.fromAddress(_from),
        import_graph_ts3.ethereum.Value.fromAddress(_to),
        import_graph_ts3.ethereum.Value.fromUnsignedBigInt(_value)
      ]
    );
    return result[0].toBoolean();
  }
  try_transferFrom(_from, _to, _value) {
    let result = super.tryCall(
      "transferFrom",
      "transferFrom(address,address,uint256):(bool)",
      [
        import_graph_ts3.ethereum.Value.fromAddress(_from),
        import_graph_ts3.ethereum.Value.fromAddress(_to),
        import_graph_ts3.ethereum.Value.fromUnsignedBigInt(_value)
      ]
    );
    if (result.reverted) {
      return new import_graph_ts3.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts3.ethereum.CallResult.fromValue(value[0].toBoolean());
  }
  decimals() {
    let result = super.call("decimals", "decimals():(uint256)", []);
    return result[0].toBigInt();
  }
  try_decimals() {
    let result = super.tryCall("decimals", "decimals():(uint256)", []);
    if (result.reverted) {
      return new import_graph_ts3.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts3.ethereum.CallResult.fromValue(value[0].toBigInt());
  }
  balanceOf(_owner) {
    let result = super.call("balanceOf", "balanceOf(address):(uint256)", [
      import_graph_ts3.ethereum.Value.fromAddress(_owner)
    ]);
    return result[0].toBigInt();
  }
  try_balanceOf(_owner) {
    let result = super.tryCall("balanceOf", "balanceOf(address):(uint256)", [
      import_graph_ts3.ethereum.Value.fromAddress(_owner)
    ]);
    if (result.reverted) {
      return new import_graph_ts3.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts3.ethereum.CallResult.fromValue(value[0].toBigInt());
  }
  symbol() {
    let result = super.call("symbol", "symbol():(string)", []);
    return result[0].toString();
  }
  try_symbol() {
    let result = super.tryCall("symbol", "symbol():(string)", []);
    if (result.reverted) {
      return new import_graph_ts3.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts3.ethereum.CallResult.fromValue(value[0].toString());
  }
  transfer(_to, _value) {
    let result = super.call("transfer", "transfer(address,uint256):(bool)", [
      import_graph_ts3.ethereum.Value.fromAddress(_to),
      import_graph_ts3.ethereum.Value.fromUnsignedBigInt(_value)
    ]);
    return result[0].toBoolean();
  }
  try_transfer(_to, _value) {
    let result = super.tryCall("transfer", "transfer(address,uint256):(bool)", [
      import_graph_ts3.ethereum.Value.fromAddress(_to),
      import_graph_ts3.ethereum.Value.fromUnsignedBigInt(_value)
    ]);
    if (result.reverted) {
      return new import_graph_ts3.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts3.ethereum.CallResult.fromValue(value[0].toBoolean());
  }
  allowance(_owner, _spender) {
    let result = super.call(
      "allowance",
      "allowance(address,address):(uint256)",
      [
        import_graph_ts3.ethereum.Value.fromAddress(_owner),
        import_graph_ts3.ethereum.Value.fromAddress(_spender)
      ]
    );
    return result[0].toBigInt();
  }
  try_allowance(_owner, _spender) {
    let result = super.tryCall(
      "allowance",
      "allowance(address,address):(uint256)",
      [
        import_graph_ts3.ethereum.Value.fromAddress(_owner),
        import_graph_ts3.ethereum.Value.fromAddress(_spender)
      ]
    );
    if (result.reverted) {
      return new import_graph_ts3.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts3.ethereum.CallResult.fromValue(value[0].toBigInt());
  }
};
var ApproveCall = class extends import_graph_ts3.ethereum.Call {
  get inputs() {
    return new ApproveCall__Inputs(this);
  }
  get outputs() {
    return new ApproveCall__Outputs(this);
  }
};
var ApproveCall__Inputs = class {
  constructor(call) {
    this._call = call;
  }
  get _spender() {
    return this._call.inputValues[0].value.toAddress();
  }
  get _value() {
    return this._call.inputValues[1].value.toBigInt();
  }
};
var ApproveCall__Outputs = class {
  constructor(call) {
    this._call = call;
  }
  get value0() {
    return this._call.outputValues[0].value.toBoolean();
  }
};
var TransferFromCall = class extends import_graph_ts3.ethereum.Call {
  get inputs() {
    return new TransferFromCall__Inputs(this);
  }
  get outputs() {
    return new TransferFromCall__Outputs(this);
  }
};
var TransferFromCall__Inputs = class {
  constructor(call) {
    this._call = call;
  }
  get _from() {
    return this._call.inputValues[0].value.toAddress();
  }
  get _to() {
    return this._call.inputValues[1].value.toAddress();
  }
  get _value() {
    return this._call.inputValues[2].value.toBigInt();
  }
};
var TransferFromCall__Outputs = class {
  constructor(call) {
    this._call = call;
  }
  get value0() {
    return this._call.outputValues[0].value.toBoolean();
  }
};
var TransferCall = class extends import_graph_ts3.ethereum.Call {
  get inputs() {
    return new TransferCall__Inputs(this);
  }
  get outputs() {
    return new TransferCall__Outputs(this);
  }
};
var TransferCall__Inputs = class {
  constructor(call) {
    this._call = call;
  }
  get _to() {
    return this._call.inputValues[0].value.toAddress();
  }
  get _value() {
    return this._call.inputValues[1].value.toBigInt();
  }
};
var TransferCall__Outputs = class {
  constructor(call) {
    this._call = call;
  }
  get value0() {
    return this._call.outputValues[0].value.toBoolean();
  }
};
var DefaultCall = class extends import_graph_ts3.ethereum.Call {
  get inputs() {
    return new DefaultCall__Inputs(this);
  }
  get outputs() {
    return new DefaultCall__Outputs(this);
  }
};
var DefaultCall__Inputs = class {
  constructor(call) {
    this._call = call;
  }
};
var DefaultCall__Outputs = class {
  constructor(call) {
    this._call = call;
  }
};

// generated/Factory/Pool.ts
var import_graph_ts4 = require("@graphprotocol/graph-ts");
var Burn = class extends import_graph_ts4.ethereum.Event {
  get params() {
    return new Burn__Params(this);
  }
};
var Burn__Params = class {
  constructor(event) {
    this._event = event;
  }
  get owner() {
    return this._event.parameters[0].value.toAddress();
  }
  get tickLower() {
    return this._event.parameters[1].value.toI32();
  }
  get tickUpper() {
    return this._event.parameters[2].value.toI32();
  }
  get amount() {
    return this._event.parameters[3].value.toBigInt();
  }
  get amount0() {
    return this._event.parameters[4].value.toBigInt();
  }
  get amount1() {
    return this._event.parameters[5].value.toBigInt();
  }
};
var Collect = class extends import_graph_ts4.ethereum.Event {
  get params() {
    return new Collect__Params(this);
  }
};
var Collect__Params = class {
  constructor(event) {
    this._event = event;
  }
  get owner() {
    return this._event.parameters[0].value.toAddress();
  }
  get recipient() {
    return this._event.parameters[1].value.toAddress();
  }
  get tickLower() {
    return this._event.parameters[2].value.toI32();
  }
  get tickUpper() {
    return this._event.parameters[3].value.toI32();
  }
  get amount0() {
    return this._event.parameters[4].value.toBigInt();
  }
  get amount1() {
    return this._event.parameters[5].value.toBigInt();
  }
};
var CollectProtocol = class extends import_graph_ts4.ethereum.Event {
  get params() {
    return new CollectProtocol__Params(this);
  }
};
var CollectProtocol__Params = class {
  constructor(event) {
    this._event = event;
  }
  get sender() {
    return this._event.parameters[0].value.toAddress();
  }
  get recipient() {
    return this._event.parameters[1].value.toAddress();
  }
  get amount0() {
    return this._event.parameters[2].value.toBigInt();
  }
  get amount1() {
    return this._event.parameters[3].value.toBigInt();
  }
};
var Flash = class extends import_graph_ts4.ethereum.Event {
  get params() {
    return new Flash__Params(this);
  }
};
var Flash__Params = class {
  constructor(event) {
    this._event = event;
  }
  get sender() {
    return this._event.parameters[0].value.toAddress();
  }
  get recipient() {
    return this._event.parameters[1].value.toAddress();
  }
  get amount0() {
    return this._event.parameters[2].value.toBigInt();
  }
  get amount1() {
    return this._event.parameters[3].value.toBigInt();
  }
  get paid0() {
    return this._event.parameters[4].value.toBigInt();
  }
  get paid1() {
    return this._event.parameters[5].value.toBigInt();
  }
};
var IncreaseObservationCardinalityNext = class extends import_graph_ts4.ethereum.Event {
  get params() {
    return new IncreaseObservationCardinalityNext__Params(this);
  }
};
var IncreaseObservationCardinalityNext__Params = class {
  constructor(event) {
    this._event = event;
  }
  get observationCardinalityNextOld() {
    return this._event.parameters[0].value.toI32();
  }
  get observationCardinalityNextNew() {
    return this._event.parameters[1].value.toI32();
  }
};
var Initialize = class extends import_graph_ts4.ethereum.Event {
  get params() {
    return new Initialize__Params(this);
  }
};
var Initialize__Params = class {
  constructor(event) {
    this._event = event;
  }
  get sqrtPriceX96() {
    return this._event.parameters[0].value.toBigInt();
  }
  get tick() {
    return this._event.parameters[1].value.toI32();
  }
};
var Mint = class extends import_graph_ts4.ethereum.Event {
  get params() {
    return new Mint__Params(this);
  }
};
var Mint__Params = class {
  constructor(event) {
    this._event = event;
  }
  get sender() {
    return this._event.parameters[0].value.toAddress();
  }
  get owner() {
    return this._event.parameters[1].value.toAddress();
  }
  get tickLower() {
    return this._event.parameters[2].value.toI32();
  }
  get tickUpper() {
    return this._event.parameters[3].value.toI32();
  }
  get amount() {
    return this._event.parameters[4].value.toBigInt();
  }
  get amount0() {
    return this._event.parameters[5].value.toBigInt();
  }
  get amount1() {
    return this._event.parameters[6].value.toBigInt();
  }
};
var SetFeeProtocol = class extends import_graph_ts4.ethereum.Event {
  get params() {
    return new SetFeeProtocol__Params(this);
  }
};
var SetFeeProtocol__Params = class {
  constructor(event) {
    this._event = event;
  }
  get feeProtocol0Old() {
    return this._event.parameters[0].value.toI32();
  }
  get feeProtocol1Old() {
    return this._event.parameters[1].value.toI32();
  }
  get feeProtocol0New() {
    return this._event.parameters[2].value.toI32();
  }
  get feeProtocol1New() {
    return this._event.parameters[3].value.toI32();
  }
};
var Swap = class extends import_graph_ts4.ethereum.Event {
  get params() {
    return new Swap__Params(this);
  }
};
var Swap__Params = class {
  constructor(event) {
    this._event = event;
  }
  get sender() {
    return this._event.parameters[0].value.toAddress();
  }
  get recipient() {
    return this._event.parameters[1].value.toAddress();
  }
  get amount0() {
    return this._event.parameters[2].value.toBigInt();
  }
  get amount1() {
    return this._event.parameters[3].value.toBigInt();
  }
  get sqrtPriceX96() {
    return this._event.parameters[4].value.toBigInt();
  }
  get liquidity() {
    return this._event.parameters[5].value.toBigInt();
  }
  get tick() {
    return this._event.parameters[6].value.toI32();
  }
};
var Pool__burnResult = class {
  constructor(value0, value1) {
    this.value0 = value0;
    this.value1 = value1;
  }
  toMap() {
    let map = new import_graph_ts4.TypedMap();
    map.set("value0", import_graph_ts4.ethereum.Value.fromUnsignedBigInt(this.value0));
    map.set("value1", import_graph_ts4.ethereum.Value.fromUnsignedBigInt(this.value1));
    return map;
  }
  getAmount0() {
    return this.value0;
  }
  getAmount1() {
    return this.value1;
  }
};
var Pool__collectResult = class {
  constructor(value0, value1) {
    this.value0 = value0;
    this.value1 = value1;
  }
  toMap() {
    let map = new import_graph_ts4.TypedMap();
    map.set("value0", import_graph_ts4.ethereum.Value.fromUnsignedBigInt(this.value0));
    map.set("value1", import_graph_ts4.ethereum.Value.fromUnsignedBigInt(this.value1));
    return map;
  }
  getAmount0() {
    return this.value0;
  }
  getAmount1() {
    return this.value1;
  }
};
var Pool__collectProtocolResult = class {
  constructor(value0, value1) {
    this.value0 = value0;
    this.value1 = value1;
  }
  toMap() {
    let map = new import_graph_ts4.TypedMap();
    map.set("value0", import_graph_ts4.ethereum.Value.fromUnsignedBigInt(this.value0));
    map.set("value1", import_graph_ts4.ethereum.Value.fromUnsignedBigInt(this.value1));
    return map;
  }
  getAmount0() {
    return this.value0;
  }
  getAmount1() {
    return this.value1;
  }
};
var Pool__mintResult = class {
  constructor(value0, value1) {
    this.value0 = value0;
    this.value1 = value1;
  }
  toMap() {
    let map = new import_graph_ts4.TypedMap();
    map.set("value0", import_graph_ts4.ethereum.Value.fromUnsignedBigInt(this.value0));
    map.set("value1", import_graph_ts4.ethereum.Value.fromUnsignedBigInt(this.value1));
    return map;
  }
  getAmount0() {
    return this.value0;
  }
  getAmount1() {
    return this.value1;
  }
};
var Pool__observationsResult = class {
  constructor(value0, value1, value2, value3) {
    this.value0 = value0;
    this.value1 = value1;
    this.value2 = value2;
    this.value3 = value3;
  }
  toMap() {
    let map = new import_graph_ts4.TypedMap();
    map.set("value0", import_graph_ts4.ethereum.Value.fromUnsignedBigInt(this.value0));
    map.set("value1", import_graph_ts4.ethereum.Value.fromSignedBigInt(this.value1));
    map.set("value2", import_graph_ts4.ethereum.Value.fromUnsignedBigInt(this.value2));
    map.set("value3", import_graph_ts4.ethereum.Value.fromBoolean(this.value3));
    return map;
  }
  getBlockTimestamp() {
    return this.value0;
  }
  getTickCumulative() {
    return this.value1;
  }
  getSecondsPerLiquidityCumulativeX128() {
    return this.value2;
  }
  getInitialized() {
    return this.value3;
  }
};
var Pool__observeResult = class {
  constructor(value0, value1) {
    this.value0 = value0;
    this.value1 = value1;
  }
  toMap() {
    let map = new import_graph_ts4.TypedMap();
    map.set("value0", import_graph_ts4.ethereum.Value.fromSignedBigIntArray(this.value0));
    map.set("value1", import_graph_ts4.ethereum.Value.fromUnsignedBigIntArray(this.value1));
    return map;
  }
  getTickCumulatives() {
    return this.value0;
  }
  getSecondsPerLiquidityCumulativeX128s() {
    return this.value1;
  }
};
var Pool__positionsResult = class {
  constructor(value0, value1, value2, value3, value4) {
    this.value0 = value0;
    this.value1 = value1;
    this.value2 = value2;
    this.value3 = value3;
    this.value4 = value4;
  }
  toMap() {
    let map = new import_graph_ts4.TypedMap();
    map.set("value0", import_graph_ts4.ethereum.Value.fromUnsignedBigInt(this.value0));
    map.set("value1", import_graph_ts4.ethereum.Value.fromUnsignedBigInt(this.value1));
    map.set("value2", import_graph_ts4.ethereum.Value.fromUnsignedBigInt(this.value2));
    map.set("value3", import_graph_ts4.ethereum.Value.fromUnsignedBigInt(this.value3));
    map.set("value4", import_graph_ts4.ethereum.Value.fromUnsignedBigInt(this.value4));
    return map;
  }
  get_liquidity() {
    return this.value0;
  }
  getFeeGrowthInside0LastX128() {
    return this.value1;
  }
  getFeeGrowthInside1LastX128() {
    return this.value2;
  }
  getTokensOwed0() {
    return this.value3;
  }
  getTokensOwed1() {
    return this.value4;
  }
};
var Pool__protocolFeesResult = class {
  constructor(value0, value1) {
    this.value0 = value0;
    this.value1 = value1;
  }
  toMap() {
    let map = new import_graph_ts4.TypedMap();
    map.set("value0", import_graph_ts4.ethereum.Value.fromUnsignedBigInt(this.value0));
    map.set("value1", import_graph_ts4.ethereum.Value.fromUnsignedBigInt(this.value1));
    return map;
  }
  getToken0() {
    return this.value0;
  }
  getToken1() {
    return this.value1;
  }
};
var Pool__slot0Result = class {
  constructor(value0, value1, value2, value3, value4, value5, value6) {
    this.value0 = value0;
    this.value1 = value1;
    this.value2 = value2;
    this.value3 = value3;
    this.value4 = value4;
    this.value5 = value5;
    this.value6 = value6;
  }
  toMap() {
    let map = new import_graph_ts4.TypedMap();
    map.set("value0", import_graph_ts4.ethereum.Value.fromUnsignedBigInt(this.value0));
    map.set("value1", import_graph_ts4.ethereum.Value.fromI32(this.value1));
    map.set(
      "value2",
      import_graph_ts4.ethereum.Value.fromUnsignedBigInt(import_graph_ts4.BigInt.fromI32(this.value2))
    );
    map.set(
      "value3",
      import_graph_ts4.ethereum.Value.fromUnsignedBigInt(import_graph_ts4.BigInt.fromI32(this.value3))
    );
    map.set(
      "value4",
      import_graph_ts4.ethereum.Value.fromUnsignedBigInt(import_graph_ts4.BigInt.fromI32(this.value4))
    );
    map.set(
      "value5",
      import_graph_ts4.ethereum.Value.fromUnsignedBigInt(import_graph_ts4.BigInt.fromI32(this.value5))
    );
    map.set("value6", import_graph_ts4.ethereum.Value.fromBoolean(this.value6));
    return map;
  }
  getSqrtPriceX96() {
    return this.value0;
  }
  getTick() {
    return this.value1;
  }
  getObservationIndex() {
    return this.value2;
  }
  getObservationCardinality() {
    return this.value3;
  }
  getObservationCardinalityNext() {
    return this.value4;
  }
  getFeeProtocol() {
    return this.value5;
  }
  getUnlocked() {
    return this.value6;
  }
};
var Pool__snapshotCumulativesInsideResult = class {
  constructor(value0, value1, value2) {
    this.value0 = value0;
    this.value1 = value1;
    this.value2 = value2;
  }
  toMap() {
    let map = new import_graph_ts4.TypedMap();
    map.set("value0", import_graph_ts4.ethereum.Value.fromSignedBigInt(this.value0));
    map.set("value1", import_graph_ts4.ethereum.Value.fromUnsignedBigInt(this.value1));
    map.set("value2", import_graph_ts4.ethereum.Value.fromUnsignedBigInt(this.value2));
    return map;
  }
  getTickCumulativeInside() {
    return this.value0;
  }
  getSecondsPerLiquidityInsideX128() {
    return this.value1;
  }
  getSecondsInside() {
    return this.value2;
  }
};
var Pool__swapResult = class {
  constructor(value0, value1) {
    this.value0 = value0;
    this.value1 = value1;
  }
  toMap() {
    let map = new import_graph_ts4.TypedMap();
    map.set("value0", import_graph_ts4.ethereum.Value.fromSignedBigInt(this.value0));
    map.set("value1", import_graph_ts4.ethereum.Value.fromSignedBigInt(this.value1));
    return map;
  }
  getAmount0() {
    return this.value0;
  }
  getAmount1() {
    return this.value1;
  }
};
var Pool__ticksResult = class {
  constructor(value0, value1, value2, value3, value4, value5, value6, value7) {
    this.value0 = value0;
    this.value1 = value1;
    this.value2 = value2;
    this.value3 = value3;
    this.value4 = value4;
    this.value5 = value5;
    this.value6 = value6;
    this.value7 = value7;
  }
  toMap() {
    let map = new import_graph_ts4.TypedMap();
    map.set("value0", import_graph_ts4.ethereum.Value.fromUnsignedBigInt(this.value0));
    map.set("value1", import_graph_ts4.ethereum.Value.fromSignedBigInt(this.value1));
    map.set("value2", import_graph_ts4.ethereum.Value.fromUnsignedBigInt(this.value2));
    map.set("value3", import_graph_ts4.ethereum.Value.fromUnsignedBigInt(this.value3));
    map.set("value4", import_graph_ts4.ethereum.Value.fromSignedBigInt(this.value4));
    map.set("value5", import_graph_ts4.ethereum.Value.fromUnsignedBigInt(this.value5));
    map.set("value6", import_graph_ts4.ethereum.Value.fromUnsignedBigInt(this.value6));
    map.set("value7", import_graph_ts4.ethereum.Value.fromBoolean(this.value7));
    return map;
  }
  getLiquidityGross() {
    return this.value0;
  }
  getLiquidityNet() {
    return this.value1;
  }
  getFeeGrowthOutside0X128() {
    return this.value2;
  }
  getFeeGrowthOutside1X128() {
    return this.value3;
  }
  getTickCumulativeOutside() {
    return this.value4;
  }
  getSecondsPerLiquidityOutsideX128() {
    return this.value5;
  }
  getSecondsOutside() {
    return this.value6;
  }
  getInitialized() {
    return this.value7;
  }
};
var Pool3 = class _Pool extends import_graph_ts4.ethereum.SmartContract {
  static bind(address) {
    return new _Pool("Pool", address);
  }
  burn(tickLower, tickUpper, amount) {
    let result = super.call(
      "burn",
      "burn(int24,int24,uint128):(uint256,uint256)",
      [
        import_graph_ts4.ethereum.Value.fromI32(tickLower),
        import_graph_ts4.ethereum.Value.fromI32(tickUpper),
        import_graph_ts4.ethereum.Value.fromUnsignedBigInt(amount)
      ]
    );
    return new Pool__burnResult(result[0].toBigInt(), result[1].toBigInt());
  }
  try_burn(tickLower, tickUpper, amount) {
    let result = super.tryCall(
      "burn",
      "burn(int24,int24,uint128):(uint256,uint256)",
      [
        import_graph_ts4.ethereum.Value.fromI32(tickLower),
        import_graph_ts4.ethereum.Value.fromI32(tickUpper),
        import_graph_ts4.ethereum.Value.fromUnsignedBigInt(amount)
      ]
    );
    if (result.reverted) {
      return new import_graph_ts4.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts4.ethereum.CallResult.fromValue(
      new Pool__burnResult(value[0].toBigInt(), value[1].toBigInt())
    );
  }
  collect(recipient, tickLower, tickUpper, amount0Requested, amount1Requested) {
    let result = super.call(
      "collect",
      "collect(address,int24,int24,uint128,uint128):(uint128,uint128)",
      [
        import_graph_ts4.ethereum.Value.fromAddress(recipient),
        import_graph_ts4.ethereum.Value.fromI32(tickLower),
        import_graph_ts4.ethereum.Value.fromI32(tickUpper),
        import_graph_ts4.ethereum.Value.fromUnsignedBigInt(amount0Requested),
        import_graph_ts4.ethereum.Value.fromUnsignedBigInt(amount1Requested)
      ]
    );
    return new Pool__collectResult(result[0].toBigInt(), result[1].toBigInt());
  }
  try_collect(recipient, tickLower, tickUpper, amount0Requested, amount1Requested) {
    let result = super.tryCall(
      "collect",
      "collect(address,int24,int24,uint128,uint128):(uint128,uint128)",
      [
        import_graph_ts4.ethereum.Value.fromAddress(recipient),
        import_graph_ts4.ethereum.Value.fromI32(tickLower),
        import_graph_ts4.ethereum.Value.fromI32(tickUpper),
        import_graph_ts4.ethereum.Value.fromUnsignedBigInt(amount0Requested),
        import_graph_ts4.ethereum.Value.fromUnsignedBigInt(amount1Requested)
      ]
    );
    if (result.reverted) {
      return new import_graph_ts4.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts4.ethereum.CallResult.fromValue(
      new Pool__collectResult(value[0].toBigInt(), value[1].toBigInt())
    );
  }
  collectProtocol(recipient, amount0Requested, amount1Requested) {
    let result = super.call(
      "collectProtocol",
      "collectProtocol(address,uint128,uint128):(uint128,uint128)",
      [
        import_graph_ts4.ethereum.Value.fromAddress(recipient),
        import_graph_ts4.ethereum.Value.fromUnsignedBigInt(amount0Requested),
        import_graph_ts4.ethereum.Value.fromUnsignedBigInt(amount1Requested)
      ]
    );
    return new Pool__collectProtocolResult(
      result[0].toBigInt(),
      result[1].toBigInt()
    );
  }
  try_collectProtocol(recipient, amount0Requested, amount1Requested) {
    let result = super.tryCall(
      "collectProtocol",
      "collectProtocol(address,uint128,uint128):(uint128,uint128)",
      [
        import_graph_ts4.ethereum.Value.fromAddress(recipient),
        import_graph_ts4.ethereum.Value.fromUnsignedBigInt(amount0Requested),
        import_graph_ts4.ethereum.Value.fromUnsignedBigInt(amount1Requested)
      ]
    );
    if (result.reverted) {
      return new import_graph_ts4.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts4.ethereum.CallResult.fromValue(
      new Pool__collectProtocolResult(value[0].toBigInt(), value[1].toBigInt())
    );
  }
  factory() {
    let result = super.call("factory", "factory():(address)", []);
    return result[0].toAddress();
  }
  try_factory() {
    let result = super.tryCall("factory", "factory():(address)", []);
    if (result.reverted) {
      return new import_graph_ts4.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts4.ethereum.CallResult.fromValue(value[0].toAddress());
  }
  fee() {
    let result = super.call("fee", "fee():(uint24)", []);
    return result[0].toI32();
  }
  try_fee() {
    let result = super.tryCall("fee", "fee():(uint24)", []);
    if (result.reverted) {
      return new import_graph_ts4.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts4.ethereum.CallResult.fromValue(value[0].toI32());
  }
  feeGrowthGlobal0X128() {
    let result = super.call(
      "feeGrowthGlobal0X128",
      "feeGrowthGlobal0X128():(uint256)",
      []
    );
    return result[0].toBigInt();
  }
  try_feeGrowthGlobal0X128() {
    let result = super.tryCall(
      "feeGrowthGlobal0X128",
      "feeGrowthGlobal0X128():(uint256)",
      []
    );
    if (result.reverted) {
      return new import_graph_ts4.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts4.ethereum.CallResult.fromValue(value[0].toBigInt());
  }
  feeGrowthGlobal1X128() {
    let result = super.call(
      "feeGrowthGlobal1X128",
      "feeGrowthGlobal1X128():(uint256)",
      []
    );
    return result[0].toBigInt();
  }
  try_feeGrowthGlobal1X128() {
    let result = super.tryCall(
      "feeGrowthGlobal1X128",
      "feeGrowthGlobal1X128():(uint256)",
      []
    );
    if (result.reverted) {
      return new import_graph_ts4.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts4.ethereum.CallResult.fromValue(value[0].toBigInt());
  }
  liquidity() {
    let result = super.call("liquidity", "liquidity():(uint128)", []);
    return result[0].toBigInt();
  }
  try_liquidity() {
    let result = super.tryCall("liquidity", "liquidity():(uint128)", []);
    if (result.reverted) {
      return new import_graph_ts4.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts4.ethereum.CallResult.fromValue(value[0].toBigInt());
  }
  maxLiquidityPerTick() {
    let result = super.call(
      "maxLiquidityPerTick",
      "maxLiquidityPerTick():(uint128)",
      []
    );
    return result[0].toBigInt();
  }
  try_maxLiquidityPerTick() {
    let result = super.tryCall(
      "maxLiquidityPerTick",
      "maxLiquidityPerTick():(uint128)",
      []
    );
    if (result.reverted) {
      return new import_graph_ts4.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts4.ethereum.CallResult.fromValue(value[0].toBigInt());
  }
  mint(recipient, tickLower, tickUpper, amount, data) {
    let result = super.call(
      "mint",
      "mint(address,int24,int24,uint128,bytes):(uint256,uint256)",
      [
        import_graph_ts4.ethereum.Value.fromAddress(recipient),
        import_graph_ts4.ethereum.Value.fromI32(tickLower),
        import_graph_ts4.ethereum.Value.fromI32(tickUpper),
        import_graph_ts4.ethereum.Value.fromUnsignedBigInt(amount),
        import_graph_ts4.ethereum.Value.fromBytes(data)
      ]
    );
    return new Pool__mintResult(result[0].toBigInt(), result[1].toBigInt());
  }
  try_mint(recipient, tickLower, tickUpper, amount, data) {
    let result = super.tryCall(
      "mint",
      "mint(address,int24,int24,uint128,bytes):(uint256,uint256)",
      [
        import_graph_ts4.ethereum.Value.fromAddress(recipient),
        import_graph_ts4.ethereum.Value.fromI32(tickLower),
        import_graph_ts4.ethereum.Value.fromI32(tickUpper),
        import_graph_ts4.ethereum.Value.fromUnsignedBigInt(amount),
        import_graph_ts4.ethereum.Value.fromBytes(data)
      ]
    );
    if (result.reverted) {
      return new import_graph_ts4.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts4.ethereum.CallResult.fromValue(
      new Pool__mintResult(value[0].toBigInt(), value[1].toBigInt())
    );
  }
  observations(index) {
    let result = super.call(
      "observations",
      "observations(uint256):(uint32,int56,uint160,bool)",
      [import_graph_ts4.ethereum.Value.fromUnsignedBigInt(index)]
    );
    return new Pool__observationsResult(
      result[0].toBigInt(),
      result[1].toBigInt(),
      result[2].toBigInt(),
      result[3].toBoolean()
    );
  }
  try_observations(index) {
    let result = super.tryCall(
      "observations",
      "observations(uint256):(uint32,int56,uint160,bool)",
      [import_graph_ts4.ethereum.Value.fromUnsignedBigInt(index)]
    );
    if (result.reverted) {
      return new import_graph_ts4.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts4.ethereum.CallResult.fromValue(
      new Pool__observationsResult(
        value[0].toBigInt(),
        value[1].toBigInt(),
        value[2].toBigInt(),
        value[3].toBoolean()
      )
    );
  }
  observe(secondsAgos) {
    let result = super.call(
      "observe",
      "observe(uint32[]):(int56[],uint160[])",
      [import_graph_ts4.ethereum.Value.fromUnsignedBigIntArray(secondsAgos)]
    );
    return new Pool__observeResult(
      result[0].toBigIntArray(),
      result[1].toBigIntArray()
    );
  }
  try_observe(secondsAgos) {
    let result = super.tryCall(
      "observe",
      "observe(uint32[]):(int56[],uint160[])",
      [import_graph_ts4.ethereum.Value.fromUnsignedBigIntArray(secondsAgos)]
    );
    if (result.reverted) {
      return new import_graph_ts4.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts4.ethereum.CallResult.fromValue(
      new Pool__observeResult(
        value[0].toBigIntArray(),
        value[1].toBigIntArray()
      )
    );
  }
  positions(key) {
    let result = super.call(
      "positions",
      "positions(bytes32):(uint128,uint256,uint256,uint128,uint128)",
      [import_graph_ts4.ethereum.Value.fromFixedBytes(key)]
    );
    return new Pool__positionsResult(
      result[0].toBigInt(),
      result[1].toBigInt(),
      result[2].toBigInt(),
      result[3].toBigInt(),
      result[4].toBigInt()
    );
  }
  try_positions(key) {
    let result = super.tryCall(
      "positions",
      "positions(bytes32):(uint128,uint256,uint256,uint128,uint128)",
      [import_graph_ts4.ethereum.Value.fromFixedBytes(key)]
    );
    if (result.reverted) {
      return new import_graph_ts4.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts4.ethereum.CallResult.fromValue(
      new Pool__positionsResult(
        value[0].toBigInt(),
        value[1].toBigInt(),
        value[2].toBigInt(),
        value[3].toBigInt(),
        value[4].toBigInt()
      )
    );
  }
  protocolFees() {
    let result = super.call(
      "protocolFees",
      "protocolFees():(uint128,uint128)",
      []
    );
    return new Pool__protocolFeesResult(
      result[0].toBigInt(),
      result[1].toBigInt()
    );
  }
  try_protocolFees() {
    let result = super.tryCall(
      "protocolFees",
      "protocolFees():(uint128,uint128)",
      []
    );
    if (result.reverted) {
      return new import_graph_ts4.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts4.ethereum.CallResult.fromValue(
      new Pool__protocolFeesResult(value[0].toBigInt(), value[1].toBigInt())
    );
  }
  slot0() {
    let result = super.call(
      "slot0",
      "slot0():(uint160,int24,uint16,uint16,uint16,uint8,bool)",
      []
    );
    return new Pool__slot0Result(
      result[0].toBigInt(),
      result[1].toI32(),
      result[2].toI32(),
      result[3].toI32(),
      result[4].toI32(),
      result[5].toI32(),
      result[6].toBoolean()
    );
  }
  try_slot0() {
    let result = super.tryCall(
      "slot0",
      "slot0():(uint160,int24,uint16,uint16,uint16,uint8,bool)",
      []
    );
    if (result.reverted) {
      return new import_graph_ts4.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts4.ethereum.CallResult.fromValue(
      new Pool__slot0Result(
        value[0].toBigInt(),
        value[1].toI32(),
        value[2].toI32(),
        value[3].toI32(),
        value[4].toI32(),
        value[5].toI32(),
        value[6].toBoolean()
      )
    );
  }
  snapshotCumulativesInside(tickLower, tickUpper) {
    let result = super.call(
      "snapshotCumulativesInside",
      "snapshotCumulativesInside(int24,int24):(int56,uint160,uint32)",
      [import_graph_ts4.ethereum.Value.fromI32(tickLower), import_graph_ts4.ethereum.Value.fromI32(tickUpper)]
    );
    return new Pool__snapshotCumulativesInsideResult(
      result[0].toBigInt(),
      result[1].toBigInt(),
      result[2].toBigInt()
    );
  }
  try_snapshotCumulativesInside(tickLower, tickUpper) {
    let result = super.tryCall(
      "snapshotCumulativesInside",
      "snapshotCumulativesInside(int24,int24):(int56,uint160,uint32)",
      [import_graph_ts4.ethereum.Value.fromI32(tickLower), import_graph_ts4.ethereum.Value.fromI32(tickUpper)]
    );
    if (result.reverted) {
      return new import_graph_ts4.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts4.ethereum.CallResult.fromValue(
      new Pool__snapshotCumulativesInsideResult(
        value[0].toBigInt(),
        value[1].toBigInt(),
        value[2].toBigInt()
      )
    );
  }
  swap(recipient, zeroForOne, amountSpecified, sqrtPriceLimitX96, data) {
    let result = super.call(
      "swap",
      "swap(address,bool,int256,uint160,bytes):(int256,int256)",
      [
        import_graph_ts4.ethereum.Value.fromAddress(recipient),
        import_graph_ts4.ethereum.Value.fromBoolean(zeroForOne),
        import_graph_ts4.ethereum.Value.fromSignedBigInt(amountSpecified),
        import_graph_ts4.ethereum.Value.fromUnsignedBigInt(sqrtPriceLimitX96),
        import_graph_ts4.ethereum.Value.fromBytes(data)
      ]
    );
    return new Pool__swapResult(result[0].toBigInt(), result[1].toBigInt());
  }
  try_swap(recipient, zeroForOne, amountSpecified, sqrtPriceLimitX96, data) {
    let result = super.tryCall(
      "swap",
      "swap(address,bool,int256,uint160,bytes):(int256,int256)",
      [
        import_graph_ts4.ethereum.Value.fromAddress(recipient),
        import_graph_ts4.ethereum.Value.fromBoolean(zeroForOne),
        import_graph_ts4.ethereum.Value.fromSignedBigInt(amountSpecified),
        import_graph_ts4.ethereum.Value.fromUnsignedBigInt(sqrtPriceLimitX96),
        import_graph_ts4.ethereum.Value.fromBytes(data)
      ]
    );
    if (result.reverted) {
      return new import_graph_ts4.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts4.ethereum.CallResult.fromValue(
      new Pool__swapResult(value[0].toBigInt(), value[1].toBigInt())
    );
  }
  tickBitmap(wordPosition) {
    let result = super.call("tickBitmap", "tickBitmap(int16):(uint256)", [
      import_graph_ts4.ethereum.Value.fromI32(wordPosition)
    ]);
    return result[0].toBigInt();
  }
  try_tickBitmap(wordPosition) {
    let result = super.tryCall("tickBitmap", "tickBitmap(int16):(uint256)", [
      import_graph_ts4.ethereum.Value.fromI32(wordPosition)
    ]);
    if (result.reverted) {
      return new import_graph_ts4.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts4.ethereum.CallResult.fromValue(value[0].toBigInt());
  }
  tickSpacing() {
    let result = super.call("tickSpacing", "tickSpacing():(int24)", []);
    return result[0].toI32();
  }
  try_tickSpacing() {
    let result = super.tryCall("tickSpacing", "tickSpacing():(int24)", []);
    if (result.reverted) {
      return new import_graph_ts4.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts4.ethereum.CallResult.fromValue(value[0].toI32());
  }
  ticks(tick) {
    let result = super.call(
      "ticks",
      "ticks(int24):(uint128,int128,uint256,uint256,int56,uint160,uint32,bool)",
      [import_graph_ts4.ethereum.Value.fromI32(tick)]
    );
    return new Pool__ticksResult(
      result[0].toBigInt(),
      result[1].toBigInt(),
      result[2].toBigInt(),
      result[3].toBigInt(),
      result[4].toBigInt(),
      result[5].toBigInt(),
      result[6].toBigInt(),
      result[7].toBoolean()
    );
  }
  try_ticks(tick) {
    let result = super.tryCall(
      "ticks",
      "ticks(int24):(uint128,int128,uint256,uint256,int56,uint160,uint32,bool)",
      [import_graph_ts4.ethereum.Value.fromI32(tick)]
    );
    if (result.reverted) {
      return new import_graph_ts4.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts4.ethereum.CallResult.fromValue(
      new Pool__ticksResult(
        value[0].toBigInt(),
        value[1].toBigInt(),
        value[2].toBigInt(),
        value[3].toBigInt(),
        value[4].toBigInt(),
        value[5].toBigInt(),
        value[6].toBigInt(),
        value[7].toBoolean()
      )
    );
  }
  token0() {
    let result = super.call("token0", "token0():(address)", []);
    return result[0].toAddress();
  }
  try_token0() {
    let result = super.tryCall("token0", "token0():(address)", []);
    if (result.reverted) {
      return new import_graph_ts4.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts4.ethereum.CallResult.fromValue(value[0].toAddress());
  }
  token1() {
    let result = super.call("token1", "token1():(address)", []);
    return result[0].toAddress();
  }
  try_token1() {
    let result = super.tryCall("token1", "token1():(address)", []);
    if (result.reverted) {
      return new import_graph_ts4.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts4.ethereum.CallResult.fromValue(value[0].toAddress());
  }
};
var ConstructorCall = class extends import_graph_ts4.ethereum.Call {
  get inputs() {
    return new ConstructorCall__Inputs(this);
  }
  get outputs() {
    return new ConstructorCall__Outputs(this);
  }
};
var ConstructorCall__Inputs = class {
  constructor(call) {
    this._call = call;
  }
};
var ConstructorCall__Outputs = class {
  constructor(call) {
    this._call = call;
  }
};
var BurnCall = class extends import_graph_ts4.ethereum.Call {
  get inputs() {
    return new BurnCall__Inputs(this);
  }
  get outputs() {
    return new BurnCall__Outputs(this);
  }
};
var BurnCall__Inputs = class {
  constructor(call) {
    this._call = call;
  }
  get tickLower() {
    return this._call.inputValues[0].value.toI32();
  }
  get tickUpper() {
    return this._call.inputValues[1].value.toI32();
  }
  get amount() {
    return this._call.inputValues[2].value.toBigInt();
  }
};
var BurnCall__Outputs = class {
  constructor(call) {
    this._call = call;
  }
  get amount0() {
    return this._call.outputValues[0].value.toBigInt();
  }
  get amount1() {
    return this._call.outputValues[1].value.toBigInt();
  }
};
var CollectCall = class extends import_graph_ts4.ethereum.Call {
  get inputs() {
    return new CollectCall__Inputs(this);
  }
  get outputs() {
    return new CollectCall__Outputs(this);
  }
};
var CollectCall__Inputs = class {
  constructor(call) {
    this._call = call;
  }
  get recipient() {
    return this._call.inputValues[0].value.toAddress();
  }
  get tickLower() {
    return this._call.inputValues[1].value.toI32();
  }
  get tickUpper() {
    return this._call.inputValues[2].value.toI32();
  }
  get amount0Requested() {
    return this._call.inputValues[3].value.toBigInt();
  }
  get amount1Requested() {
    return this._call.inputValues[4].value.toBigInt();
  }
};
var CollectCall__Outputs = class {
  constructor(call) {
    this._call = call;
  }
  get amount0() {
    return this._call.outputValues[0].value.toBigInt();
  }
  get amount1() {
    return this._call.outputValues[1].value.toBigInt();
  }
};
var CollectProtocolCall = class extends import_graph_ts4.ethereum.Call {
  get inputs() {
    return new CollectProtocolCall__Inputs(this);
  }
  get outputs() {
    return new CollectProtocolCall__Outputs(this);
  }
};
var CollectProtocolCall__Inputs = class {
  constructor(call) {
    this._call = call;
  }
  get recipient() {
    return this._call.inputValues[0].value.toAddress();
  }
  get amount0Requested() {
    return this._call.inputValues[1].value.toBigInt();
  }
  get amount1Requested() {
    return this._call.inputValues[2].value.toBigInt();
  }
};
var CollectProtocolCall__Outputs = class {
  constructor(call) {
    this._call = call;
  }
  get amount0() {
    return this._call.outputValues[0].value.toBigInt();
  }
  get amount1() {
    return this._call.outputValues[1].value.toBigInt();
  }
};
var FlashCall = class extends import_graph_ts4.ethereum.Call {
  get inputs() {
    return new FlashCall__Inputs(this);
  }
  get outputs() {
    return new FlashCall__Outputs(this);
  }
};
var FlashCall__Inputs = class {
  constructor(call) {
    this._call = call;
  }
  get recipient() {
    return this._call.inputValues[0].value.toAddress();
  }
  get amount0() {
    return this._call.inputValues[1].value.toBigInt();
  }
  get amount1() {
    return this._call.inputValues[2].value.toBigInt();
  }
  get data() {
    return this._call.inputValues[3].value.toBytes();
  }
};
var FlashCall__Outputs = class {
  constructor(call) {
    this._call = call;
  }
};
var IncreaseObservationCardinalityNextCall = class extends import_graph_ts4.ethereum.Call {
  get inputs() {
    return new IncreaseObservationCardinalityNextCall__Inputs(this);
  }
  get outputs() {
    return new IncreaseObservationCardinalityNextCall__Outputs(this);
  }
};
var IncreaseObservationCardinalityNextCall__Inputs = class {
  constructor(call) {
    this._call = call;
  }
  get observationCardinalityNext() {
    return this._call.inputValues[0].value.toI32();
  }
};
var IncreaseObservationCardinalityNextCall__Outputs = class {
  constructor(call) {
    this._call = call;
  }
};
var InitializeCall = class extends import_graph_ts4.ethereum.Call {
  get inputs() {
    return new InitializeCall__Inputs(this);
  }
  get outputs() {
    return new InitializeCall__Outputs(this);
  }
};
var InitializeCall__Inputs = class {
  constructor(call) {
    this._call = call;
  }
  get sqrtPriceX96() {
    return this._call.inputValues[0].value.toBigInt();
  }
};
var InitializeCall__Outputs = class {
  constructor(call) {
    this._call = call;
  }
};
var MintCall = class extends import_graph_ts4.ethereum.Call {
  get inputs() {
    return new MintCall__Inputs(this);
  }
  get outputs() {
    return new MintCall__Outputs(this);
  }
};
var MintCall__Inputs = class {
  constructor(call) {
    this._call = call;
  }
  get recipient() {
    return this._call.inputValues[0].value.toAddress();
  }
  get tickLower() {
    return this._call.inputValues[1].value.toI32();
  }
  get tickUpper() {
    return this._call.inputValues[2].value.toI32();
  }
  get amount() {
    return this._call.inputValues[3].value.toBigInt();
  }
  get data() {
    return this._call.inputValues[4].value.toBytes();
  }
};
var MintCall__Outputs = class {
  constructor(call) {
    this._call = call;
  }
  get amount0() {
    return this._call.outputValues[0].value.toBigInt();
  }
  get amount1() {
    return this._call.outputValues[1].value.toBigInt();
  }
};
var SetFeeProtocolCall = class extends import_graph_ts4.ethereum.Call {
  get inputs() {
    return new SetFeeProtocolCall__Inputs(this);
  }
  get outputs() {
    return new SetFeeProtocolCall__Outputs(this);
  }
};
var SetFeeProtocolCall__Inputs = class {
  constructor(call) {
    this._call = call;
  }
  get feeProtocol0() {
    return this._call.inputValues[0].value.toI32();
  }
  get feeProtocol1() {
    return this._call.inputValues[1].value.toI32();
  }
};
var SetFeeProtocolCall__Outputs = class {
  constructor(call) {
    this._call = call;
  }
};
var SwapCall = class extends import_graph_ts4.ethereum.Call {
  get inputs() {
    return new SwapCall__Inputs(this);
  }
  get outputs() {
    return new SwapCall__Outputs(this);
  }
};
var SwapCall__Inputs = class {
  constructor(call) {
    this._call = call;
  }
  get recipient() {
    return this._call.inputValues[0].value.toAddress();
  }
  get zeroForOne() {
    return this._call.inputValues[1].value.toBoolean();
  }
  get amountSpecified() {
    return this._call.inputValues[2].value.toBigInt();
  }
  get sqrtPriceLimitX96() {
    return this._call.inputValues[3].value.toBigInt();
  }
  get data() {
    return this._call.inputValues[4].value.toBytes();
  }
};
var SwapCall__Outputs = class {
  constructor(call) {
    this._call = call;
  }
  get amount0() {
    return this._call.outputValues[0].value.toBigInt();
  }
  get amount1() {
    return this._call.outputValues[1].value.toBigInt();
  }
};

// src/common/constants.ts
var import_graph_ts7 = require("@graphprotocol/graph-ts");

// generated/Factory/Factory.ts
var import_graph_ts5 = require("@graphprotocol/graph-ts");
var FeeAmountEnabled = class extends import_graph_ts5.ethereum.Event {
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
var OwnerChanged = class extends import_graph_ts5.ethereum.Event {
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
var PoolCreated = class extends import_graph_ts5.ethereum.Event {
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
var Factory2 = class _Factory extends import_graph_ts5.ethereum.SmartContract {
  static bind(address) {
    return new _Factory("Factory", address);
  }
  createPool(tokenA, tokenB, fee) {
    let result = super.call(
      "createPool",
      "createPool(address,address,uint24):(address)",
      [
        import_graph_ts5.ethereum.Value.fromAddress(tokenA),
        import_graph_ts5.ethereum.Value.fromAddress(tokenB),
        import_graph_ts5.ethereum.Value.fromUnsignedBigInt(import_graph_ts5.BigInt.fromI32(fee))
      ]
    );
    return result[0].toAddress();
  }
  try_createPool(tokenA, tokenB, fee) {
    let result = super.tryCall(
      "createPool",
      "createPool(address,address,uint24):(address)",
      [
        import_graph_ts5.ethereum.Value.fromAddress(tokenA),
        import_graph_ts5.ethereum.Value.fromAddress(tokenB),
        import_graph_ts5.ethereum.Value.fromUnsignedBigInt(import_graph_ts5.BigInt.fromI32(fee))
      ]
    );
    if (result.reverted) {
      return new import_graph_ts5.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts5.ethereum.CallResult.fromValue(value[0].toAddress());
  }
  feeAmountTickSpacing(fee) {
    let result = super.call(
      "feeAmountTickSpacing",
      "feeAmountTickSpacing(uint24):(int24)",
      [import_graph_ts5.ethereum.Value.fromUnsignedBigInt(import_graph_ts5.BigInt.fromI32(fee))]
    );
    return result[0].toI32();
  }
  try_feeAmountTickSpacing(fee) {
    let result = super.tryCall(
      "feeAmountTickSpacing",
      "feeAmountTickSpacing(uint24):(int24)",
      [import_graph_ts5.ethereum.Value.fromUnsignedBigInt(import_graph_ts5.BigInt.fromI32(fee))]
    );
    if (result.reverted) {
      return new import_graph_ts5.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts5.ethereum.CallResult.fromValue(value[0].toI32());
  }
  getPool(tokenA, tokenB, fee) {
    let result = super.call(
      "getPool",
      "getPool(address,address,uint24):(address)",
      [
        import_graph_ts5.ethereum.Value.fromAddress(tokenA),
        import_graph_ts5.ethereum.Value.fromAddress(tokenB),
        import_graph_ts5.ethereum.Value.fromUnsignedBigInt(import_graph_ts5.BigInt.fromI32(fee))
      ]
    );
    return result[0].toAddress();
  }
  try_getPool(tokenA, tokenB, fee) {
    let result = super.tryCall(
      "getPool",
      "getPool(address,address,uint24):(address)",
      [
        import_graph_ts5.ethereum.Value.fromAddress(tokenA),
        import_graph_ts5.ethereum.Value.fromAddress(tokenB),
        import_graph_ts5.ethereum.Value.fromUnsignedBigInt(import_graph_ts5.BigInt.fromI32(fee))
      ]
    );
    if (result.reverted) {
      return new import_graph_ts5.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts5.ethereum.CallResult.fromValue(value[0].toAddress());
  }
  owner() {
    let result = super.call("owner", "owner():(address)", []);
    return result[0].toAddress();
  }
  try_owner() {
    let result = super.tryCall("owner", "owner():(address)", []);
    if (result.reverted) {
      return new import_graph_ts5.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts5.ethereum.CallResult.fromValue(value[0].toAddress());
  }
};
var CreatePoolCall = class extends import_graph_ts5.ethereum.Call {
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
var EnableFeeAmountCall = class extends import_graph_ts5.ethereum.Call {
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
var SetOwnerCall = class extends import_graph_ts5.ethereum.Call {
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
var import_graph_ts6 = require("@graphprotocol/graph-ts");
var FACTORY_ADDRESS = import_graph_ts6.Address.fromString(
  "0x1F98431c8aD98523631AE4a59f267346ea31F984"
);
var REFERENCE_TOKEN = import_graph_ts6.Address.fromString(
  "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2"
);
var STABLE_TOKEN_POOL = import_graph_ts6.Address.fromString(
  "0x8ad599c3a0ff1de082011efddc58f1908eb6e6d8"
);
var MINIMUM_NATIVE_LOCKED = import_graph_ts6.BigDecimal.fromString("20");
var ROLL_DELETE_HOUR_LIMITER = import_graph_ts6.BigInt.fromI32(500);
var ROLL_DELETE_MINUTE_LIMITER = import_graph_ts6.BigInt.fromI32(1e3);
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
var SKIP_POOLS = [
  "0x8fe8d9bb8eeba3ed688069c3d6b556c9ca258248"
];
var POOL_MAPINGS = [];
var STATIC_TOKEN_DEFINITIONS = [
  {
    address: import_graph_ts6.Address.fromString("0xe0b7927c4af23765cb51314a0e0521a9645f0e2a"),
    symbol: "DGD",
    name: "DGD",
    decimals: import_graph_ts6.BigInt.fromI32(9)
  },
  {
    address: import_graph_ts6.Address.fromString("0x7fc66500c84a76ad7e9c93437bfc5ac33e2ddae9"),
    symbol: "AAVE",
    name: "Aave Token",
    decimals: import_graph_ts6.BigInt.fromI32(18)
  },
  {
    address: import_graph_ts6.Address.fromString("0xeb9951021698b42e4399f9cbb6267aa35f82d59d"),
    symbol: "LIF",
    name: "Lif",
    decimals: import_graph_ts6.BigInt.fromI32(18)
  },
  {
    address: import_graph_ts6.Address.fromString("0xbdeb4b83251fb146687fa19d1c660f99411eefe3"),
    symbol: "SVD",
    name: "savedroid",
    decimals: import_graph_ts6.BigInt.fromI32(18)
  },
  {
    address: import_graph_ts6.Address.fromString("0xbb9bc244d798123fde783fcc1c72d3bb8c189413"),
    symbol: "TheDAO",
    name: "TheDAO",
    decimals: import_graph_ts6.BigInt.fromI32(16)
  },
  {
    address: import_graph_ts6.Address.fromString("0x38c6a68304cdefb9bec48bbfaaba5c5b47818bb2"),
    symbol: "HPB",
    name: "HPBCoin",
    decimals: import_graph_ts6.BigInt.fromI32(18)
  }
];

// src/common/constants.ts
var ADDRESS_ZERO = "0x0000000000000000000000000000000000000000";
var ZERO_BI = import_graph_ts7.BigInt.fromI32(0);
var ONE_BI = import_graph_ts7.BigInt.fromI32(1);
var ZERO_BD = import_graph_ts7.BigDecimal.fromString("0");
var ONE_BD = import_graph_ts7.BigDecimal.fromString("1");
var BI_18 = import_graph_ts7.BigInt.fromI32(18);
var factoryContract = Factory2.bind(FACTORY_ADDRESS);

// src/common/token.ts
var import_graph_ts11 = require("@graphprotocol/graph-ts");

// generated/Factory/ERC20NameBytes.ts
var import_graph_ts8 = require("@graphprotocol/graph-ts");
var ERC20NameBytes = class _ERC20NameBytes extends import_graph_ts8.ethereum.SmartContract {
  static bind(address) {
    return new _ERC20NameBytes("ERC20NameBytes", address);
  }
  name() {
    let result = super.call("name", "name():(bytes32)", []);
    return result[0].toBytes();
  }
  try_name() {
    let result = super.tryCall("name", "name():(bytes32)", []);
    if (result.reverted) {
      return new import_graph_ts8.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts8.ethereum.CallResult.fromValue(value[0].toBytes());
  }
};

// generated/Factory/ERC20SymbolBytes.ts
var import_graph_ts9 = require("@graphprotocol/graph-ts");
var ERC20SymbolBytes = class _ERC20SymbolBytes extends import_graph_ts9.ethereum.SmartContract {
  static bind(address) {
    return new _ERC20SymbolBytes("ERC20SymbolBytes", address);
  }
  symbol() {
    let result = super.call("symbol", "symbol():(bytes32)", []);
    return result[0].toBytes();
  }
  try_symbol() {
    let result = super.tryCall("symbol", "symbol():(bytes32)", []);
    if (result.reverted) {
      return new import_graph_ts9.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts9.ethereum.CallResult.fromValue(value[0].toBytes());
  }
};

// src/common/staticTokenDefinition.ts
var getStaticDefinition = (tokenAddress) => {
  const staticDefinitions = STATIC_TOKEN_DEFINITIONS;
  const tokenAddressHex = tokenAddress.toHexString();
  for (let i = 0; i < staticDefinitions.length; i++) {
    const staticDefinition = staticDefinitions[i];
    if (staticDefinition.address.toHexString().toLowerCase() == tokenAddressHex.toLowerCase()) {
      return staticDefinition;
    }
  }
  return null;
};

// src/common/utils.ts
var import_graph_ts10 = require("@graphprotocol/graph-ts");
function exponentToBigDecimal(decimals) {
  let bd = import_graph_ts10.BigDecimal.fromString("1");
  if (decimals < import_graph_ts10.BigInt.fromI32(255)) {
    bd = import_graph_ts10.BigInt.fromI32(10).pow(decimals.toI32()).toBigDecimal();
  }
  return bd;
}
function isNullEthValue(value) {
  return value == "0x0000000000000000000000000000000000000000000000000000000000000001";
}
function convertTokenToDecimal(tokenAmount, exchangeDecimals) {
  if (exchangeDecimals == ZERO_BI) {
    return tokenAmount.toBigDecimal();
  }
  return tokenAmount.toBigDecimal().div(exponentToBigDecimal(exchangeDecimals));
}

// src/common/token.ts
function fetchTokenSymbol(tokenAddress) {
  let staticDefinition = getStaticDefinition(tokenAddress);
  if (staticDefinition != null) {
    let symbol = staticDefinition.symbol;
    return symbol != null ? symbol : "unknown";
  }
  let contract = ERC20.bind(tokenAddress);
  let contractSymbolBytes = ERC20SymbolBytes.bind(tokenAddress);
  let symbolValue = "unknown";
  let symbolResult = contract.try_symbol();
  if (symbolResult.reverted) {
    let symbolResultBytes = contractSymbolBytes.try_symbol();
    if (!symbolResultBytes.reverted) {
      if (!isNullEthValue(symbolResultBytes.value.toHexString())) {
        symbolValue = symbolResultBytes.value.toString();
      }
    }
  } else {
    symbolValue = symbolResult.value;
  }
  return symbolValue;
}
function fetchTokenName(tokenAddress) {
  let staticDefinition = getStaticDefinition(tokenAddress);
  if (staticDefinition != null) {
    let name = staticDefinition.name;
    return name != null ? name : "unknown";
  }
  let contract = ERC20.bind(tokenAddress);
  let contractNameBytes = ERC20NameBytes.bind(tokenAddress);
  let nameValue = "unknown";
  let nameResult = contract.try_name();
  if (nameResult.reverted) {
    let nameResultBytes = contractNameBytes.try_name();
    if (!nameResultBytes.reverted) {
      if (!isNullEthValue(nameResultBytes.value.toHexString())) {
        nameValue = nameResultBytes.value.toString();
      }
    }
  } else {
    nameValue = nameResult.value;
  }
  return nameValue;
}
function fetchTokenTotalSupply(tokenAddress) {
  let contract = ERC20.bind(tokenAddress);
  let totalSupplyValue = import_graph_ts11.BigInt.zero();
  let totalSupplyResult = contract.try_totalSupply();
  if (!totalSupplyResult.reverted) {
    totalSupplyValue = totalSupplyResult.value;
  }
  return totalSupplyValue;
}
function fetchTokenDecimals(tokenAddress) {
  let staticDefinition = getStaticDefinition(tokenAddress);
  if (staticDefinition != null) {
    return staticDefinition.decimals;
  }
  let contract = ERC20.bind(tokenAddress);
  let decimalResult = contract.try_decimals();
  if (!decimalResult.reverted) {
    if (decimalResult.value.lt(import_graph_ts11.BigInt.fromI32(255))) {
      return decimalResult.value;
    }
  }
  return null;
}

// src/common/backfill.ts
function populateToken(tokenAddress) {
  let token = Token.load(tokenAddress);
  if (token != null) {
    return;
  }
  token = new Token(tokenAddress);
  token.symbol = fetchTokenSymbol(tokenAddress);
  token.name = fetchTokenName(tokenAddress);
  token.totalSupply = fetchTokenTotalSupply(tokenAddress);
  const decimals = fetchTokenDecimals(tokenAddress);
  if (decimals === null) {
    return;
  }
  token.decimals = decimals;
  token.derivedETH = ZERO_BD;
  token.volume = ZERO_BD;
  token.volumeUSD = ZERO_BD;
  token.feesUSD = ZERO_BD;
  token.untrackedVolumeUSD = ZERO_BD;
  token.totalValueLocked = ZERO_BD;
  token.totalValueLockedUSD = ZERO_BD;
  token.totalValueLockedUSDUntracked = ZERO_BD;
  token.txCount = ZERO_BI;
  token.poolCount = ZERO_BI;
  token.whitelistPools = [];
  token.save();
}
function populateEmptyPools(event, poolMappings, whitelistTokens) {
  const length = poolMappings.length;
  for (let i = 0; i < length; ++i) {
    const poolMapping = poolMappings[i];
    const newAddress = poolMapping[1];
    const token0Address = poolMapping[2];
    const token1Address = poolMapping[3];
    const poolContract = Pool3.bind(newAddress);
    const pool = new Pool(newAddress);
    pool.createdAtBlockNumber = event.block.number;
    pool.createdAtTimestamp = event.block.timestamp;
    pool.token0 = token0Address;
    pool.token1 = token1Address;
    pool.liquidity = poolContract.liquidity();
    pool.sqrtPrice = ZERO_BI;
    pool.token0Price = ZERO_BD;
    pool.token1Price = ZERO_BD;
    pool.observationIndex = ZERO_BI;
    pool.liquidityProviderCount = ZERO_BI;
    pool.txCount = ZERO_BI;
    pool.totalValueLockedToken0 = ZERO_BD;
    pool.totalValueLockedToken1 = ZERO_BD;
    pool.totalValueLockedETH = ZERO_BD;
    pool.totalValueLockedUSD = ZERO_BD;
    pool.totalValueLockedUSDUntracked = ZERO_BD;
    pool.volumeToken0 = ZERO_BD;
    pool.volumeToken1 = ZERO_BD;
    pool.volumeUSD = ZERO_BD;
    pool.untrackedVolumeUSD = ZERO_BD;
    pool.feesUSD = ZERO_BD;
    pool.collectedFeesToken0 = ZERO_BD;
    pool.collectedFeesToken1 = ZERO_BD;
    pool.collectedFeesUSD = ZERO_BD;
    const feeTier = poolContract.fee();
    pool.feeTier = import_graph_ts12.BigInt.fromI32(feeTier);
    populateToken(token0Address);
    populateToken(token1Address);
    const token0 = Token.load(token0Address);
    const token1 = Token.load(token1Address);
    if (token0 && token1) {
      if (whitelistTokens.includes(pool.token0.toHexString())) {
        const newPools = token1.whitelistPools;
        newPools.push(pool.id);
        token1.whitelistPools = newPools;
      }
      if (whitelistTokens.includes(token1.id.toHexString())) {
        const newPools = token0.whitelistPools;
        newPools.push(pool.id);
        token0.whitelistPools = newPools;
      }
      const token0Contract = ERC20.bind(import_graph_ts12.Address.fromBytes(pool.token0));
      const tvlToken0Raw = token0Contract.balanceOf(import_graph_ts12.Address.fromBytes(pool.id));
      const tvlToken0Adjusted = convertTokenToDecimal(tvlToken0Raw, token0.decimals);
      pool.totalValueLockedToken0 = tvlToken0Adjusted;
      token0.totalValueLocked = tvlToken0Adjusted;
      const token1Contract = ERC20.bind(import_graph_ts12.Address.fromBytes(pool.token1));
      const tvlToken1Raw = token1Contract.balanceOf(import_graph_ts12.Address.fromBytes(pool.id));
      const tvlToken1Adjusted = convertTokenToDecimal(tvlToken1Raw, token1.decimals);
      pool.totalValueLockedToken1 = tvlToken1Adjusted;
      token1.totalValueLocked = tvlToken1Adjusted;
      Pool2.create(import_graph_ts12.Address.fromBytes(pool.id));
      token0.save();
      token1.save();
      pool.save();
    }
  }
}

// src/v3-tokens/mappings/factory.ts
function handlePoolCreated(event) {
  const factoryAddress = FACTORY_ADDRESS;
  const whitelistTokens = WHITELIST_TOKENS;
  const poolsToSkip = SKIP_POOLS;
  const poolMappings = POOL_MAPINGS;
  if (poolsToSkip.includes(event.params.pool.toHexString())) {
    return;
  }
  let factory = Factory.load(factoryAddress.toHexString());
  if (factory === null) {
    factory = new Factory(factoryAddress.toHexString());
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
    const bundle = new Bundle("1");
    bundle.ethPriceUSD = ZERO_BD;
    bundle.save();
    populateEmptyPools(event, poolMappings, whitelistTokens);
  }
  factory.poolCount = factory.poolCount.plus(ONE_BI);
  const pool = new Pool(event.params.pool);
  let token0 = Token.load(event.params.token0);
  let token1 = Token.load(event.params.token1);
  if (token0 === null) {
    token0 = new Token(event.params.token0);
    token0.symbol = fetchTokenSymbol(event.params.token0);
    token0.name = fetchTokenName(event.params.token0);
    token0.totalSupply = fetchTokenTotalSupply(event.params.token0);
    const decimals = fetchTokenDecimals(event.params.token0);
    if (decimals === null) {
      import_graph_ts13.log.debug("mybug the decimal on token 0 was null", []);
      return;
    }
    token0.decimals = decimals;
    token0.derivedETH = ZERO_BD;
    token0.priceUSD = ZERO_BD;
    token0.volume = ZERO_BD;
    token0.volumeUSD = ZERO_BD;
    token0.feesUSD = ZERO_BD;
    token0.untrackedVolumeUSD = ZERO_BD;
    token0.totalValueLocked = ZERO_BD;
    token0.totalValueLockedUSD = ZERO_BD;
    token0.totalValueLockedUSDUntracked = ZERO_BD;
    token0.txCount = ZERO_BI;
    token0.poolCount = ZERO_BI;
    token0.whitelistPools = [];
  }
  if (token1 === null) {
    token1 = new Token(event.params.token1);
    token1.symbol = fetchTokenSymbol(event.params.token1);
    token1.name = fetchTokenName(event.params.token1);
    token1.totalSupply = fetchTokenTotalSupply(event.params.token1);
    const decimals = fetchTokenDecimals(event.params.token1);
    if (decimals === null) {
      import_graph_ts13.log.debug("mybug the decimal on token 0 was null", []);
      return;
    }
    token1.decimals = decimals;
    token1.derivedETH = ZERO_BD;
    token1.priceUSD = ZERO_BD;
    token1.volume = ZERO_BD;
    token1.volumeUSD = ZERO_BD;
    token1.untrackedVolumeUSD = ZERO_BD;
    token1.feesUSD = ZERO_BD;
    token1.totalValueLocked = ZERO_BD;
    token1.totalValueLockedUSD = ZERO_BD;
    token1.totalValueLockedUSDUntracked = ZERO_BD;
    token1.txCount = ZERO_BI;
    token1.poolCount = ZERO_BI;
    token1.whitelistPools = [];
  }
  if (whitelistTokens.includes(token0.id.toHexString())) {
    const newPools = token1.whitelistPools;
    newPools.push(pool.id);
    token1.whitelistPools = newPools;
  }
  if (whitelistTokens.includes(token1.id.toHexString())) {
    const newPools = token0.whitelistPools;
    newPools.push(pool.id);
    token0.whitelistPools = newPools;
  }
  pool.token0 = token0.id;
  pool.token1 = token1.id;
  pool.feeTier = import_graph_ts13.BigInt.fromI32(event.params.fee);
  pool.createdAtTimestamp = event.block.timestamp;
  pool.createdAtBlockNumber = event.block.number;
  pool.liquidityProviderCount = ZERO_BI;
  pool.txCount = ZERO_BI;
  pool.liquidity = ZERO_BI;
  pool.sqrtPrice = ZERO_BI;
  pool.token0Price = ZERO_BD;
  pool.token1Price = ZERO_BD;
  pool.observationIndex = ZERO_BI;
  pool.totalValueLockedToken0 = ZERO_BD;
  pool.totalValueLockedToken1 = ZERO_BD;
  pool.totalValueLockedUSD = ZERO_BD;
  pool.totalValueLockedETH = ZERO_BD;
  pool.totalValueLockedUSDUntracked = ZERO_BD;
  pool.volumeToken0 = ZERO_BD;
  pool.volumeToken1 = ZERO_BD;
  pool.volumeUSD = ZERO_BD;
  pool.feesUSD = ZERO_BD;
  pool.untrackedVolumeUSD = ZERO_BD;
  pool.collectedFeesToken0 = ZERO_BD;
  pool.collectedFeesToken1 = ZERO_BD;
  pool.collectedFeesUSD = ZERO_BD;
  pool.save();
  Pool2.create(event.params.pool);
  token0.save();
  token1.save();
  factory.save();
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  handlePoolCreated
});
