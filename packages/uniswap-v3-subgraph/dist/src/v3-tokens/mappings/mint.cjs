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

// src/v3-tokens/mappings/mint.ts
var mint_exports = {};
__export(mint_exports, {
  handleMint: () => handleMint
});
module.exports = __toCommonJS(mint_exports);
var import_graph_ts9 = require("@graphprotocol/graph-ts");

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
var Transaction = class extends import_graph_ts.Entity {
  constructor(id) {
    super();
    this.set("id", import_graph_ts.Value.fromString(id));
  }
  save() {
    let id = this.get("id");
    assert(id != null, "Cannot save Transaction entity without an ID");
    if (id) {
      assert(
        id.kind == import_graph_ts.ValueKind.STRING,
        `Entities of type Transaction must have an ID of type String but the id '${id.displayData()}' is of type ${id.displayKind()}`
      );
      import_graph_ts.store.set("Transaction", id.toString(), this);
    }
  }
  static loadInBlock(id) {
    return changetype(
      import_graph_ts.store.get_in_block("Transaction", id)
    );
  }
  static load(id) {
    return changetype(import_graph_ts.store.get("Transaction", id));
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
  get blockNumber() {
    let value = this.get("blockNumber");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigInt();
    }
  }
  set blockNumber(value) {
    this.set("blockNumber", import_graph_ts.Value.fromBigInt(value));
  }
  get timestamp() {
    let value = this.get("timestamp");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigInt();
    }
  }
  set timestamp(value) {
    this.set("timestamp", import_graph_ts.Value.fromBigInt(value));
  }
  get gasUsed() {
    let value = this.get("gasUsed");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigInt();
    }
  }
  set gasUsed(value) {
    this.set("gasUsed", import_graph_ts.Value.fromBigInt(value));
  }
  get gasPrice() {
    let value = this.get("gasPrice");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigInt();
    }
  }
  set gasPrice(value) {
    this.set("gasPrice", import_graph_ts.Value.fromBigInt(value));
  }
  get mints() {
    return new MintLoader("Transaction", this.get("id").toString(), "mints");
  }
  get burns() {
    return new BurnLoader("Transaction", this.get("id").toString(), "burns");
  }
  get swaps() {
    return new SwapLoader("Transaction", this.get("id").toString(), "swaps");
  }
  get flashed() {
    return new FlashLoader(
      "Transaction",
      this.get("id").toString(),
      "flashed"
    );
  }
  get collects() {
    return new CollectLoader(
      "Transaction",
      this.get("id").toString(),
      "collects"
    );
  }
};
var Mint = class extends import_graph_ts.Entity {
  constructor(id) {
    super();
    this.set("id", import_graph_ts.Value.fromString(id));
  }
  save() {
    let id = this.get("id");
    assert(id != null, "Cannot save Mint entity without an ID");
    if (id) {
      assert(
        id.kind == import_graph_ts.ValueKind.STRING,
        `Entities of type Mint must have an ID of type String but the id '${id.displayData()}' is of type ${id.displayKind()}`
      );
      import_graph_ts.store.set("Mint", id.toString(), this);
    }
  }
  static loadInBlock(id) {
    return changetype(import_graph_ts.store.get_in_block("Mint", id));
  }
  static load(id) {
    return changetype(import_graph_ts.store.get("Mint", id));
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
  get transaction() {
    let value = this.get("transaction");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toString();
    }
  }
  set transaction(value) {
    this.set("transaction", import_graph_ts.Value.fromString(value));
  }
  get timestamp() {
    let value = this.get("timestamp");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigInt();
    }
  }
  set timestamp(value) {
    this.set("timestamp", import_graph_ts.Value.fromBigInt(value));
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
  get owner() {
    let value = this.get("owner");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBytes();
    }
  }
  set owner(value) {
    this.set("owner", import_graph_ts.Value.fromBytes(value));
  }
  get sender() {
    let value = this.get("sender");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      return null;
    } else {
      return value.toBytes();
    }
  }
  set sender(value) {
    if (!value) {
      this.unset("sender");
    } else {
      this.set("sender", import_graph_ts.Value.fromBytes(value));
    }
  }
  get origin() {
    let value = this.get("origin");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBytes();
    }
  }
  set origin(value) {
    this.set("origin", import_graph_ts.Value.fromBytes(value));
  }
  get amount() {
    let value = this.get("amount");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigInt();
    }
  }
  set amount(value) {
    this.set("amount", import_graph_ts.Value.fromBigInt(value));
  }
  get amount0() {
    let value = this.get("amount0");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set amount0(value) {
    this.set("amount0", import_graph_ts.Value.fromBigDecimal(value));
  }
  get amount1() {
    let value = this.get("amount1");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set amount1(value) {
    this.set("amount1", import_graph_ts.Value.fromBigDecimal(value));
  }
  get amountUSD() {
    let value = this.get("amountUSD");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      return null;
    } else {
      return value.toBigDecimal();
    }
  }
  set amountUSD(value) {
    if (!value) {
      this.unset("amountUSD");
    } else {
      this.set("amountUSD", import_graph_ts.Value.fromBigDecimal(value));
    }
  }
  get tickLower() {
    let value = this.get("tickLower");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigInt();
    }
  }
  set tickLower(value) {
    this.set("tickLower", import_graph_ts.Value.fromBigInt(value));
  }
  get tickUpper() {
    let value = this.get("tickUpper");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigInt();
    }
  }
  set tickUpper(value) {
    this.set("tickUpper", import_graph_ts.Value.fromBigInt(value));
  }
  get logIndex() {
    let value = this.get("logIndex");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      return null;
    } else {
      return value.toBigInt();
    }
  }
  set logIndex(value) {
    if (!value) {
      this.unset("logIndex");
    } else {
      this.set("logIndex", import_graph_ts.Value.fromBigInt(value));
    }
  }
};
var UniswapDayData = class extends import_graph_ts.Entity {
  constructor(id) {
    super();
    this.set("id", import_graph_ts.Value.fromString(id));
  }
  save() {
    let id = this.get("id");
    assert(id != null, "Cannot save UniswapDayData entity without an ID");
    if (id) {
      assert(
        id.kind == import_graph_ts.ValueKind.STRING,
        `Entities of type UniswapDayData must have an ID of type String but the id '${id.displayData()}' is of type ${id.displayKind()}`
      );
      import_graph_ts.store.set("UniswapDayData", id.toString(), this);
    }
  }
  static loadInBlock(id) {
    return changetype(
      import_graph_ts.store.get_in_block("UniswapDayData", id)
    );
  }
  static load(id) {
    return changetype(import_graph_ts.store.get("UniswapDayData", id));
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
  get date() {
    let value = this.get("date");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      return 0;
    } else {
      return value.toI32();
    }
  }
  set date(value) {
    this.set("date", import_graph_ts.Value.fromI32(value));
  }
  get volumeETH() {
    let value = this.get("volumeETH");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set volumeETH(value) {
    this.set("volumeETH", import_graph_ts.Value.fromBigDecimal(value));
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
  get volumeUSDUntracked() {
    let value = this.get("volumeUSDUntracked");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set volumeUSDUntracked(value) {
    this.set("volumeUSDUntracked", import_graph_ts.Value.fromBigDecimal(value));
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
  get tvlUSD() {
    let value = this.get("tvlUSD");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set tvlUSD(value) {
    this.set("tvlUSD", import_graph_ts.Value.fromBigDecimal(value));
  }
};
var PoolDayData = class extends import_graph_ts.Entity {
  constructor(id) {
    super();
    this.set("id", import_graph_ts.Value.fromString(id));
  }
  save() {
    let id = this.get("id");
    assert(id != null, "Cannot save PoolDayData entity without an ID");
    if (id) {
      assert(
        id.kind == import_graph_ts.ValueKind.STRING,
        `Entities of type PoolDayData must have an ID of type String but the id '${id.displayData()}' is of type ${id.displayKind()}`
      );
      import_graph_ts.store.set("PoolDayData", id.toString(), this);
    }
  }
  static loadInBlock(id) {
    return changetype(
      import_graph_ts.store.get_in_block("PoolDayData", id)
    );
  }
  static load(id) {
    return changetype(import_graph_ts.store.get("PoolDayData", id));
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
  get date() {
    let value = this.get("date");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      return 0;
    } else {
      return value.toI32();
    }
  }
  set date(value) {
    this.set("date", import_graph_ts.Value.fromI32(value));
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
  get tvlUSD() {
    let value = this.get("tvlUSD");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set tvlUSD(value) {
    this.set("tvlUSD", import_graph_ts.Value.fromBigDecimal(value));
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
  get open() {
    let value = this.get("open");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set open(value) {
    this.set("open", import_graph_ts.Value.fromBigDecimal(value));
  }
  get high() {
    let value = this.get("high");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set high(value) {
    this.set("high", import_graph_ts.Value.fromBigDecimal(value));
  }
  get low() {
    let value = this.get("low");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set low(value) {
    this.set("low", import_graph_ts.Value.fromBigDecimal(value));
  }
  get close() {
    let value = this.get("close");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set close(value) {
    this.set("close", import_graph_ts.Value.fromBigDecimal(value));
  }
};
var PoolHourData = class extends import_graph_ts.Entity {
  constructor(id) {
    super();
    this.set("id", import_graph_ts.Value.fromString(id));
  }
  save() {
    let id = this.get("id");
    assert(id != null, "Cannot save PoolHourData entity without an ID");
    if (id) {
      assert(
        id.kind == import_graph_ts.ValueKind.STRING,
        `Entities of type PoolHourData must have an ID of type String but the id '${id.displayData()}' is of type ${id.displayKind()}`
      );
      import_graph_ts.store.set("PoolHourData", id.toString(), this);
    }
  }
  static loadInBlock(id) {
    return changetype(
      import_graph_ts.store.get_in_block("PoolHourData", id)
    );
  }
  static load(id) {
    return changetype(import_graph_ts.store.get("PoolHourData", id));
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
  get periodStartUnix() {
    let value = this.get("periodStartUnix");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      return 0;
    } else {
      return value.toI32();
    }
  }
  set periodStartUnix(value) {
    this.set("periodStartUnix", import_graph_ts.Value.fromI32(value));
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
  get tvlUSD() {
    let value = this.get("tvlUSD");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set tvlUSD(value) {
    this.set("tvlUSD", import_graph_ts.Value.fromBigDecimal(value));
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
  get open() {
    let value = this.get("open");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set open(value) {
    this.set("open", import_graph_ts.Value.fromBigDecimal(value));
  }
  get high() {
    let value = this.get("high");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set high(value) {
    this.set("high", import_graph_ts.Value.fromBigDecimal(value));
  }
  get low() {
    let value = this.get("low");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set low(value) {
    this.set("low", import_graph_ts.Value.fromBigDecimal(value));
  }
  get close() {
    let value = this.get("close");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set close(value) {
    this.set("close", import_graph_ts.Value.fromBigDecimal(value));
  }
};
var TokenDayData = class extends import_graph_ts.Entity {
  constructor(id) {
    super();
    this.set("id", import_graph_ts.Value.fromString(id));
  }
  save() {
    let id = this.get("id");
    assert(id != null, "Cannot save TokenDayData entity without an ID");
    if (id) {
      assert(
        id.kind == import_graph_ts.ValueKind.STRING,
        `Entities of type TokenDayData must have an ID of type String but the id '${id.displayData()}' is of type ${id.displayKind()}`
      );
      import_graph_ts.store.set("TokenDayData", id.toString(), this);
    }
  }
  static loadInBlock(id) {
    return changetype(
      import_graph_ts.store.get_in_block("TokenDayData", id)
    );
  }
  static load(id) {
    return changetype(import_graph_ts.store.get("TokenDayData", id));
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
  get date() {
    let value = this.get("date");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      return 0;
    } else {
      return value.toI32();
    }
  }
  set date(value) {
    this.set("date", import_graph_ts.Value.fromI32(value));
  }
  get token() {
    let value = this.get("token");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBytes();
    }
  }
  set token(value) {
    this.set("token", import_graph_ts.Value.fromBytes(value));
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
  get open() {
    let value = this.get("open");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set open(value) {
    this.set("open", import_graph_ts.Value.fromBigDecimal(value));
  }
  get high() {
    let value = this.get("high");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set high(value) {
    this.set("high", import_graph_ts.Value.fromBigDecimal(value));
  }
  get low() {
    let value = this.get("low");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set low(value) {
    this.set("low", import_graph_ts.Value.fromBigDecimal(value));
  }
  get close() {
    let value = this.get("close");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set close(value) {
    this.set("close", import_graph_ts.Value.fromBigDecimal(value));
  }
};
var TokenHourData = class extends import_graph_ts.Entity {
  constructor(id) {
    super();
    this.set("id", import_graph_ts.Value.fromString(id));
  }
  save() {
    let id = this.get("id");
    assert(id != null, "Cannot save TokenHourData entity without an ID");
    if (id) {
      assert(
        id.kind == import_graph_ts.ValueKind.STRING,
        `Entities of type TokenHourData must have an ID of type String but the id '${id.displayData()}' is of type ${id.displayKind()}`
      );
      import_graph_ts.store.set("TokenHourData", id.toString(), this);
    }
  }
  static loadInBlock(id) {
    return changetype(
      import_graph_ts.store.get_in_block("TokenHourData", id)
    );
  }
  static load(id) {
    return changetype(import_graph_ts.store.get("TokenHourData", id));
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
  get periodStartUnix() {
    let value = this.get("periodStartUnix");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      return 0;
    } else {
      return value.toI32();
    }
  }
  set periodStartUnix(value) {
    this.set("periodStartUnix", import_graph_ts.Value.fromI32(value));
  }
  get token() {
    let value = this.get("token");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBytes();
    }
  }
  set token(value) {
    this.set("token", import_graph_ts.Value.fromBytes(value));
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
  get open() {
    let value = this.get("open");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set open(value) {
    this.set("open", import_graph_ts.Value.fromBigDecimal(value));
  }
  get high() {
    let value = this.get("high");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set high(value) {
    this.set("high", import_graph_ts.Value.fromBigDecimal(value));
  }
  get low() {
    let value = this.get("low");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set low(value) {
    this.set("low", import_graph_ts.Value.fromBigDecimal(value));
  }
  get close() {
    let value = this.get("close");
    if (!value || value.kind == import_graph_ts.ValueKind.NULL) {
      throw new Error("Cannot return null for a required field.");
    } else {
      return value.toBigDecimal();
    }
  }
  set close(value) {
    this.set("close", import_graph_ts.Value.fromBigDecimal(value));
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
var FlashLoader = class extends import_graph_ts.Entity {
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
var ZERO_BI = import_graph_ts4.BigInt.fromI32(0);
var ONE_BI = import_graph_ts4.BigInt.fromI32(1);
var ZERO_BD = import_graph_ts4.BigDecimal.fromString("0");
var ONE_BD = import_graph_ts4.BigDecimal.fromString("1");
var BI_18 = import_graph_ts4.BigInt.fromI32(18);
var factoryContract = Factory2.bind(FACTORY_ADDRESS);

// src/common/utils.ts
var import_graph_ts5 = require("@graphprotocol/graph-ts");
function exponentToBigDecimal(decimals) {
  let bd = import_graph_ts5.BigDecimal.fromString("1");
  if (decimals < import_graph_ts5.BigInt.fromI32(255)) {
    bd = import_graph_ts5.BigInt.fromI32(10).pow(decimals.toI32()).toBigDecimal();
  }
  return bd;
}
function safeDiv(amount0, amount1) {
  if (amount1.equals(ZERO_BD)) {
    return ZERO_BD;
  } else {
    return amount0.div(amount1);
  }
}
function convertTokenToDecimal(tokenAmount, exchangeDecimals) {
  if (exchangeDecimals == ZERO_BI) {
    return tokenAmount.toBigDecimal();
  }
  return tokenAmount.toBigDecimal().div(exponentToBigDecimal(exchangeDecimals));
}
function fastExponentiation(value, power) {
  if (power < 0) {
    const result2 = fastExponentiation(value, -power);
    return safeDiv(ONE_BD, result2);
  }
  if (power == 0) {
    return ONE_BD;
  }
  if (power == 1) {
    return value;
  }
  const halfPower = power / 2;
  const halfResult = fastExponentiation(value, halfPower);
  let result = halfResult.times(halfResult);
  if (power % 2 == 1) {
    result = result.times(value);
  }
  return result;
}

// src/v3/mappings/intervalUpdates.ts
var import_graph_ts6 = require("@graphprotocol/graph-ts");
function updateUniswapDayData(event, factoryAddress) {
  const uniswap = Factory.load(factoryAddress);
  const timestamp = event.block.timestamp.toI32();
  const dayID = timestamp / 86400;
  const dayStartTimestamp = dayID * 86400;
  let uniswapDayData = UniswapDayData.load(dayID.toString());
  if (uniswapDayData === null) {
    uniswapDayData = new UniswapDayData(dayID.toString());
    uniswapDayData.date = dayStartTimestamp;
    uniswapDayData.volumeETH = ZERO_BD;
    uniswapDayData.volumeUSD = ZERO_BD;
    uniswapDayData.volumeUSDUntracked = ZERO_BD;
    uniswapDayData.feesUSD = ZERO_BD;
  }
  uniswapDayData.tvlUSD = uniswap.totalValueLockedUSD;
  uniswapDayData.txCount = uniswap.txCount;
  uniswapDayData.save();
  return uniswapDayData;
}
function updatePoolDayData(event) {
  const timestamp = event.block.timestamp.toI32();
  const dayID = timestamp / 86400;
  const dayStartTimestamp = dayID * 86400;
  const dayPoolID = event.address.toHexString().concat("-").concat(dayID.toString());
  const pool = Pool.load(event.address);
  let poolDayData = PoolDayData.load(dayPoolID);
  if (poolDayData === null) {
    poolDayData = new PoolDayData(dayPoolID);
    poolDayData.date = dayStartTimestamp;
    poolDayData.pool = pool.id;
    poolDayData.volumeToken0 = ZERO_BD;
    poolDayData.volumeToken1 = ZERO_BD;
    poolDayData.volumeUSD = ZERO_BD;
    poolDayData.feesUSD = ZERO_BD;
    poolDayData.txCount = ZERO_BI;
    poolDayData.open = pool.token0Price;
    poolDayData.high = pool.token0Price;
    poolDayData.low = pool.token0Price;
    poolDayData.close = pool.token0Price;
  }
  if (pool.token0Price.gt(poolDayData.high)) {
    poolDayData.high = pool.token0Price;
  }
  if (pool.token0Price.lt(poolDayData.low)) {
    poolDayData.low = pool.token0Price;
  }
  poolDayData.liquidity = pool.liquidity;
  poolDayData.sqrtPrice = pool.sqrtPrice;
  poolDayData.token0Price = pool.token0Price;
  poolDayData.token1Price = pool.token1Price;
  poolDayData.close = pool.token0Price;
  poolDayData.tick = pool.tick;
  poolDayData.tvlUSD = pool.totalValueLockedUSD;
  poolDayData.txCount = poolDayData.txCount.plus(ONE_BI);
  poolDayData.save();
  return poolDayData;
}
function updatePoolHourData(event) {
  const timestamp = event.block.timestamp.toI32();
  const hourIndex = timestamp / 3600;
  const hourStartUnix = hourIndex * 3600;
  const hourPoolID = event.address.toHexString().concat("-").concat(hourIndex.toString());
  const pool = Pool.load(event.address);
  let poolHourData = PoolHourData.load(hourPoolID);
  if (poolHourData === null) {
    poolHourData = new PoolHourData(hourPoolID);
    poolHourData.periodStartUnix = hourStartUnix;
    poolHourData.pool = pool.id;
    poolHourData.volumeToken0 = ZERO_BD;
    poolHourData.volumeToken1 = ZERO_BD;
    poolHourData.volumeUSD = ZERO_BD;
    poolHourData.txCount = ZERO_BI;
    poolHourData.feesUSD = ZERO_BD;
    poolHourData.open = pool.token0Price;
    poolHourData.high = pool.token0Price;
    poolHourData.low = pool.token0Price;
    poolHourData.close = pool.token0Price;
  }
  if (pool.token0Price.gt(poolHourData.high)) {
    poolHourData.high = pool.token0Price;
  }
  if (pool.token0Price.lt(poolHourData.low)) {
    poolHourData.low = pool.token0Price;
  }
  poolHourData.liquidity = pool.liquidity;
  poolHourData.sqrtPrice = pool.sqrtPrice;
  poolHourData.token0Price = pool.token0Price;
  poolHourData.token1Price = pool.token1Price;
  poolHourData.close = pool.token0Price;
  poolHourData.tick = pool.tick;
  poolHourData.tvlUSD = pool.totalValueLockedUSD;
  poolHourData.txCount = poolHourData.txCount.plus(ONE_BI);
  poolHourData.save();
  return poolHourData;
}
function updateTokenDayData(token, event) {
  const bundle = Bundle.load("1");
  const timestamp = event.block.timestamp.toI32();
  const dayID = timestamp / 86400;
  const dayStartTimestamp = dayID * 86400;
  const tokenDayID = import_graph_ts6.Address.fromBytes(token.id).toHexString().concat("-").concat(dayID.toString());
  const tokenPrice = token.derivedETH.times(bundle.ethPriceUSD);
  let tokenDayData = TokenDayData.load(tokenDayID);
  if (tokenDayData === null) {
    tokenDayData = new TokenDayData(tokenDayID);
    tokenDayData.date = dayStartTimestamp;
    tokenDayData.token = token.id;
    tokenDayData.volume = ZERO_BD;
    tokenDayData.volumeUSD = ZERO_BD;
    tokenDayData.feesUSD = ZERO_BD;
    tokenDayData.untrackedVolumeUSD = ZERO_BD;
    tokenDayData.open = tokenPrice;
    tokenDayData.high = tokenPrice;
    tokenDayData.low = tokenPrice;
    tokenDayData.close = tokenPrice;
  }
  if (tokenPrice.gt(tokenDayData.high)) {
    tokenDayData.high = tokenPrice;
  }
  if (tokenPrice.lt(tokenDayData.low)) {
    tokenDayData.low = tokenPrice;
  }
  tokenDayData.close = tokenPrice;
  tokenDayData.priceUSD = token.derivedETH.times(bundle.ethPriceUSD);
  tokenDayData.totalValueLocked = token.totalValueLocked;
  tokenDayData.totalValueLockedUSD = token.totalValueLockedUSD;
  tokenDayData.save();
  return tokenDayData;
}
function updateTokenHourData(token, event) {
  const bundle = Bundle.load("1");
  const timestamp = event.block.timestamp.toI32();
  const hourIndex = timestamp / 3600;
  const hourStartUnix = hourIndex * 3600;
  const tokenHourID = import_graph_ts6.Address.fromBytes(token.id).toHexString().concat("-").concat(hourIndex.toString());
  let tokenHourData = TokenHourData.load(tokenHourID);
  const tokenPrice = token.derivedETH.times(bundle.ethPriceUSD);
  if (tokenHourData === null) {
    tokenHourData = new TokenHourData(tokenHourID);
    tokenHourData.periodStartUnix = hourStartUnix;
    tokenHourData.token = token.id;
    tokenHourData.volume = ZERO_BD;
    tokenHourData.volumeUSD = ZERO_BD;
    tokenHourData.untrackedVolumeUSD = ZERO_BD;
    tokenHourData.feesUSD = ZERO_BD;
    tokenHourData.open = tokenPrice;
    tokenHourData.high = tokenPrice;
    tokenHourData.low = tokenPrice;
    tokenHourData.close = tokenPrice;
  }
  if (tokenPrice.gt(tokenHourData.high)) {
    tokenHourData.high = tokenPrice;
  }
  if (tokenPrice.lt(tokenHourData.low)) {
    tokenHourData.low = tokenPrice;
  }
  tokenHourData.close = tokenPrice;
  tokenHourData.priceUSD = tokenPrice;
  tokenHourData.totalValueLocked = token.totalValueLocked;
  tokenHourData.totalValueLockedUSD = token.totalValueLockedUSD;
  tokenHourData.save();
  return tokenHourData;
}

// src/v3/mappings/tick.ts
var import_graph_ts7 = require("@graphprotocol/graph-ts");
function createTick(tickId, tickIdx, poolId, event) {
  const tick = new Tick(tickId);
  tick.tickIdx = import_graph_ts7.BigInt.fromI32(tickIdx);
  tick.pool = poolId;
  tick.poolAddress = poolId;
  tick.createdAtTimestamp = event.block.timestamp;
  tick.createdAtBlockNumber = event.block.number;
  tick.liquidityGross = ZERO_BI;
  tick.liquidityNet = ZERO_BI;
  tick.price0 = ONE_BD;
  tick.price1 = ONE_BD;
  const price0 = fastExponentiation(import_graph_ts7.BigDecimal.fromString("1.0001"), tickIdx);
  tick.price0 = price0;
  tick.price1 = safeDiv(ONE_BD, price0);
  return tick;
}

// src/v3/mappings/utils.ts
var import_graph_ts8 = require("@graphprotocol/graph-ts");
function loadTransaction(event) {
  let transaction = Transaction.load(event.transaction.hash.toHexString());
  if (transaction === null) {
    transaction = new Transaction(event.transaction.hash.toHexString());
  }
  transaction.blockNumber = event.block.number;
  transaction.timestamp = event.block.timestamp;
  transaction.gasUsed = import_graph_ts8.BigInt.zero();
  transaction.gasPrice = event.transaction.gasPrice;
  transaction.save();
  return transaction;
}

// src/v3-tokens/mappings/mint.ts
function handleMint(event) {
  const factoryAddress = FACTORY_ADDRESS;
  const bundle = Bundle.load("1");
  const pool = Pool.load(event.address);
  const factory = Factory.load(factoryAddress.toHexString());
  const token0 = Token.load(pool.token0);
  const token1 = Token.load(pool.token1);
  if (token0 && token1) {
    const amount0 = convertTokenToDecimal(event.params.amount0, token0.decimals);
    const amount1 = convertTokenToDecimal(event.params.amount1, token1.decimals);
    const amountUSD = amount0.times(token0.derivedETH.times(bundle.ethPriceUSD)).plus(amount1.times(token1.derivedETH.times(bundle.ethPriceUSD)));
    factory.totalValueLockedETH = factory.totalValueLockedETH.minus(pool.totalValueLockedETH);
    factory.txCount = factory.txCount.plus(ONE_BI);
    token0.txCount = token0.txCount.plus(ONE_BI);
    token0.totalValueLocked = token0.totalValueLocked.plus(amount0);
    token0.totalValueLockedUSD = token0.totalValueLocked.times(token0.derivedETH.times(bundle.ethPriceUSD));
    token0.priceUSD = token0.derivedETH.times(bundle.ethPriceUSD);
    token1.txCount = token1.txCount.plus(ONE_BI);
    token1.totalValueLocked = token1.totalValueLocked.plus(amount1);
    token1.totalValueLockedUSD = token1.totalValueLocked.times(token1.derivedETH.times(bundle.ethPriceUSD));
    token1.priceUSD = token1.derivedETH.times(bundle.ethPriceUSD);
    pool.txCount = pool.txCount.plus(ONE_BI);
    if (pool.tick !== null && import_graph_ts9.BigInt.fromI32(event.params.tickLower).le(pool.tick) && import_graph_ts9.BigInt.fromI32(event.params.tickUpper).gt(pool.tick)) {
      pool.liquidity = pool.liquidity.plus(event.params.amount);
    }
    pool.totalValueLockedToken0 = pool.totalValueLockedToken0.plus(amount0);
    pool.totalValueLockedToken1 = pool.totalValueLockedToken1.plus(amount1);
    pool.totalValueLockedETH = pool.totalValueLockedToken0.times(token0.derivedETH).plus(pool.totalValueLockedToken1.times(token1.derivedETH));
    pool.totalValueLockedUSD = pool.totalValueLockedETH.times(bundle.ethPriceUSD);
    factory.totalValueLockedETH = factory.totalValueLockedETH.plus(pool.totalValueLockedETH);
    factory.totalValueLockedUSD = factory.totalValueLockedETH.times(bundle.ethPriceUSD);
    const transaction = loadTransaction(event);
    const mint = new Mint(transaction.id.toString() + "-" + event.logIndex.toString());
    mint.transaction = transaction.id;
    mint.timestamp = transaction.timestamp;
    mint.pool = pool.id;
    mint.token0 = pool.token0;
    mint.token1 = pool.token1;
    mint.owner = event.params.owner;
    mint.sender = event.params.sender;
    mint.origin = event.transaction.from;
    mint.amount = event.params.amount;
    mint.amount0 = amount0;
    mint.amount1 = amount1;
    mint.amountUSD = amountUSD;
    mint.tickLower = import_graph_ts9.BigInt.fromI32(event.params.tickLower);
    mint.tickUpper = import_graph_ts9.BigInt.fromI32(event.params.tickUpper);
    mint.logIndex = event.logIndex;
    const lowerTickIdx = event.params.tickLower;
    const upperTickIdx = event.params.tickUpper;
    const lowerTickId = pool.id.toHexString() + "#" + import_graph_ts9.BigInt.fromI32(event.params.tickLower).toString();
    const upperTickId = pool.id.toHexString() + "#" + import_graph_ts9.BigInt.fromI32(event.params.tickUpper).toString();
    let lowerTick = Tick.load(lowerTickId);
    let upperTick = Tick.load(upperTickId);
    if (lowerTick === null) {
      lowerTick = createTick(lowerTickId, lowerTickIdx, pool.id, event);
    }
    if (upperTick === null) {
      upperTick = createTick(upperTickId, upperTickIdx, pool.id, event);
    }
    const amount = event.params.amount;
    lowerTick.liquidityGross = lowerTick.liquidityGross.plus(amount);
    lowerTick.liquidityNet = lowerTick.liquidityNet.plus(amount);
    upperTick.liquidityGross = upperTick.liquidityGross.plus(amount);
    upperTick.liquidityNet = upperTick.liquidityNet.minus(amount);
    lowerTick.save();
    upperTick.save();
    updateUniswapDayData(event, factoryAddress.toHexString());
    updatePoolDayData(event);
    updatePoolHourData(event);
    updateTokenDayData(token0, event);
    updateTokenDayData(token1, event);
    updateTokenHourData(token0, event);
    updateTokenHourData(token1, event);
    token0.save();
    token1.save();
    pool.save();
    factory.save();
    mint.save();
  }
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  handleMint
});
