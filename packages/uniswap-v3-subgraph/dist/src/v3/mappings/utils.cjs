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

// src/v3/mappings/utils.ts
var utils_exports = {};
__export(utils_exports, {
  loadTransaction: () => loadTransaction
});
module.exports = __toCommonJS(utils_exports);
var import_graph_ts2 = require("@graphprotocol/graph-ts");

// generated/schema.ts
var import_graph_ts = require("@graphprotocol/graph-ts");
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

// src/v3/mappings/utils.ts
function loadTransaction(event) {
  let transaction = Transaction.load(event.transaction.hash.toHexString());
  if (transaction === null) {
    transaction = new Transaction(event.transaction.hash.toHexString());
  }
  transaction.blockNumber = event.block.number;
  transaction.timestamp = event.block.timestamp;
  transaction.gasUsed = import_graph_ts2.BigInt.zero();
  transaction.gasPrice = event.transaction.gasPrice;
  transaction.save();
  return transaction;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  loadTransaction
});
