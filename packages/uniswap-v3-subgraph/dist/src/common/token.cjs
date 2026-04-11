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

// src/common/token.ts
var token_exports = {};
__export(token_exports, {
  fetchTokenDecimals: () => fetchTokenDecimals,
  fetchTokenName: () => fetchTokenName,
  fetchTokenSymbol: () => fetchTokenSymbol,
  fetchTokenTotalSupply: () => fetchTokenTotalSupply
});
module.exports = __toCommonJS(token_exports);
var import_graph_ts8 = require("@graphprotocol/graph-ts");

// generated/Factory/ERC20.ts
var import_graph_ts = require("@graphprotocol/graph-ts");
var Approval = class extends import_graph_ts.ethereum.Event {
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
var Transfer = class extends import_graph_ts.ethereum.Event {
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
var ERC20 = class _ERC20 extends import_graph_ts.ethereum.SmartContract {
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
      return new import_graph_ts.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts.ethereum.CallResult.fromValue(value[0].toString());
  }
  approve(_spender, _value) {
    let result = super.call("approve", "approve(address,uint256):(bool)", [
      import_graph_ts.ethereum.Value.fromAddress(_spender),
      import_graph_ts.ethereum.Value.fromUnsignedBigInt(_value)
    ]);
    return result[0].toBoolean();
  }
  try_approve(_spender, _value) {
    let result = super.tryCall("approve", "approve(address,uint256):(bool)", [
      import_graph_ts.ethereum.Value.fromAddress(_spender),
      import_graph_ts.ethereum.Value.fromUnsignedBigInt(_value)
    ]);
    if (result.reverted) {
      return new import_graph_ts.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts.ethereum.CallResult.fromValue(value[0].toBoolean());
  }
  totalSupply() {
    let result = super.call("totalSupply", "totalSupply():(uint256)", []);
    return result[0].toBigInt();
  }
  try_totalSupply() {
    let result = super.tryCall("totalSupply", "totalSupply():(uint256)", []);
    if (result.reverted) {
      return new import_graph_ts.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts.ethereum.CallResult.fromValue(value[0].toBigInt());
  }
  transferFrom(_from, _to, _value) {
    let result = super.call(
      "transferFrom",
      "transferFrom(address,address,uint256):(bool)",
      [
        import_graph_ts.ethereum.Value.fromAddress(_from),
        import_graph_ts.ethereum.Value.fromAddress(_to),
        import_graph_ts.ethereum.Value.fromUnsignedBigInt(_value)
      ]
    );
    return result[0].toBoolean();
  }
  try_transferFrom(_from, _to, _value) {
    let result = super.tryCall(
      "transferFrom",
      "transferFrom(address,address,uint256):(bool)",
      [
        import_graph_ts.ethereum.Value.fromAddress(_from),
        import_graph_ts.ethereum.Value.fromAddress(_to),
        import_graph_ts.ethereum.Value.fromUnsignedBigInt(_value)
      ]
    );
    if (result.reverted) {
      return new import_graph_ts.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts.ethereum.CallResult.fromValue(value[0].toBoolean());
  }
  decimals() {
    let result = super.call("decimals", "decimals():(uint256)", []);
    return result[0].toBigInt();
  }
  try_decimals() {
    let result = super.tryCall("decimals", "decimals():(uint256)", []);
    if (result.reverted) {
      return new import_graph_ts.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts.ethereum.CallResult.fromValue(value[0].toBigInt());
  }
  balanceOf(_owner) {
    let result = super.call("balanceOf", "balanceOf(address):(uint256)", [
      import_graph_ts.ethereum.Value.fromAddress(_owner)
    ]);
    return result[0].toBigInt();
  }
  try_balanceOf(_owner) {
    let result = super.tryCall("balanceOf", "balanceOf(address):(uint256)", [
      import_graph_ts.ethereum.Value.fromAddress(_owner)
    ]);
    if (result.reverted) {
      return new import_graph_ts.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts.ethereum.CallResult.fromValue(value[0].toBigInt());
  }
  symbol() {
    let result = super.call("symbol", "symbol():(string)", []);
    return result[0].toString();
  }
  try_symbol() {
    let result = super.tryCall("symbol", "symbol():(string)", []);
    if (result.reverted) {
      return new import_graph_ts.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts.ethereum.CallResult.fromValue(value[0].toString());
  }
  transfer(_to, _value) {
    let result = super.call("transfer", "transfer(address,uint256):(bool)", [
      import_graph_ts.ethereum.Value.fromAddress(_to),
      import_graph_ts.ethereum.Value.fromUnsignedBigInt(_value)
    ]);
    return result[0].toBoolean();
  }
  try_transfer(_to, _value) {
    let result = super.tryCall("transfer", "transfer(address,uint256):(bool)", [
      import_graph_ts.ethereum.Value.fromAddress(_to),
      import_graph_ts.ethereum.Value.fromUnsignedBigInt(_value)
    ]);
    if (result.reverted) {
      return new import_graph_ts.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts.ethereum.CallResult.fromValue(value[0].toBoolean());
  }
  allowance(_owner, _spender) {
    let result = super.call(
      "allowance",
      "allowance(address,address):(uint256)",
      [
        import_graph_ts.ethereum.Value.fromAddress(_owner),
        import_graph_ts.ethereum.Value.fromAddress(_spender)
      ]
    );
    return result[0].toBigInt();
  }
  try_allowance(_owner, _spender) {
    let result = super.tryCall(
      "allowance",
      "allowance(address,address):(uint256)",
      [
        import_graph_ts.ethereum.Value.fromAddress(_owner),
        import_graph_ts.ethereum.Value.fromAddress(_spender)
      ]
    );
    if (result.reverted) {
      return new import_graph_ts.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts.ethereum.CallResult.fromValue(value[0].toBigInt());
  }
};
var ApproveCall = class extends import_graph_ts.ethereum.Call {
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
var TransferFromCall = class extends import_graph_ts.ethereum.Call {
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
var TransferCall = class extends import_graph_ts.ethereum.Call {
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
var DefaultCall = class extends import_graph_ts.ethereum.Call {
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

// generated/Factory/ERC20NameBytes.ts
var import_graph_ts2 = require("@graphprotocol/graph-ts");
var ERC20NameBytes = class _ERC20NameBytes extends import_graph_ts2.ethereum.SmartContract {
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
      return new import_graph_ts2.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts2.ethereum.CallResult.fromValue(value[0].toBytes());
  }
};

// generated/Factory/ERC20SymbolBytes.ts
var import_graph_ts3 = require("@graphprotocol/graph-ts");
var ERC20SymbolBytes = class _ERC20SymbolBytes extends import_graph_ts3.ethereum.SmartContract {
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
      return new import_graph_ts3.ethereum.CallResult();
    }
    let value = result.value;
    return import_graph_ts3.ethereum.CallResult.fromValue(value[0].toBytes());
  }
};

// src/common/chain.ts
var import_graph_ts4 = require("@graphprotocol/graph-ts");
var FACTORY_ADDRESS = import_graph_ts4.Address.fromString(
  "0x1F98431c8aD98523631AE4a59f267346ea31F984"
);
var REFERENCE_TOKEN = import_graph_ts4.Address.fromString(
  "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2"
);
var STABLE_TOKEN_POOL = import_graph_ts4.Address.fromString(
  "0x8ad599c3a0ff1de082011efddc58f1908eb6e6d8"
);
var MINIMUM_NATIVE_LOCKED = import_graph_ts4.BigDecimal.fromString("20");
var ROLL_DELETE_HOUR_LIMITER = import_graph_ts4.BigInt.fromI32(500);
var ROLL_DELETE_MINUTE_LIMITER = import_graph_ts4.BigInt.fromI32(1e3);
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
    address: import_graph_ts4.Address.fromString("0xe0b7927c4af23765cb51314a0e0521a9645f0e2a"),
    symbol: "DGD",
    name: "DGD",
    decimals: import_graph_ts4.BigInt.fromI32(9)
  },
  {
    address: import_graph_ts4.Address.fromString("0x7fc66500c84a76ad7e9c93437bfc5ac33e2ddae9"),
    symbol: "AAVE",
    name: "Aave Token",
    decimals: import_graph_ts4.BigInt.fromI32(18)
  },
  {
    address: import_graph_ts4.Address.fromString("0xeb9951021698b42e4399f9cbb6267aa35f82d59d"),
    symbol: "LIF",
    name: "Lif",
    decimals: import_graph_ts4.BigInt.fromI32(18)
  },
  {
    address: import_graph_ts4.Address.fromString("0xbdeb4b83251fb146687fa19d1c660f99411eefe3"),
    symbol: "SVD",
    name: "savedroid",
    decimals: import_graph_ts4.BigInt.fromI32(18)
  },
  {
    address: import_graph_ts4.Address.fromString("0xbb9bc244d798123fde783fcc1c72d3bb8c189413"),
    symbol: "TheDAO",
    name: "TheDAO",
    decimals: import_graph_ts4.BigInt.fromI32(16)
  },
  {
    address: import_graph_ts4.Address.fromString("0x38c6a68304cdefb9bec48bbfaaba5c5b47818bb2"),
    symbol: "HPB",
    name: "HPBCoin",
    decimals: import_graph_ts4.BigInt.fromI32(18)
  }
];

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
var import_graph_ts7 = require("@graphprotocol/graph-ts");

// src/common/constants.ts
var import_graph_ts6 = require("@graphprotocol/graph-ts");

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
var Factory = class _Factory extends import_graph_ts5.ethereum.SmartContract {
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

// src/common/constants.ts
var ZERO_BI = import_graph_ts6.BigInt.fromI32(0);
var ONE_BI = import_graph_ts6.BigInt.fromI32(1);
var ZERO_BD = import_graph_ts6.BigDecimal.fromString("0");
var ONE_BD = import_graph_ts6.BigDecimal.fromString("1");
var BI_18 = import_graph_ts6.BigInt.fromI32(18);
var factoryContract = Factory.bind(FACTORY_ADDRESS);

// src/common/utils.ts
function isNullEthValue(value) {
  return value == "0x0000000000000000000000000000000000000000000000000000000000000001";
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
  let totalSupplyValue = import_graph_ts8.BigInt.zero();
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
    if (decimalResult.value.lt(import_graph_ts8.BigInt.fromI32(255))) {
      return decimalResult.value;
    }
  }
  return null;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  fetchTokenDecimals,
  fetchTokenName,
  fetchTokenSymbol,
  fetchTokenTotalSupply
});
