"use strict";
(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[6340],{

/***/ 828798:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {


// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  j: () => (/* binding */ useSwapTaxes)
});

// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/events.ts
var events = __webpack_require__(478350);
// EXTERNAL MODULE: ../../packages/sdk-core/src/index.ts
var src = __webpack_require__(100760);
// EXTERNAL MODULE: ../../packages/universal-router-sdk/dist/esm/src/index.js + 24 modules
var esm_src = __webpack_require__(488314);
// EXTERNAL MODULE: ./src/constants/misc.ts
var misc = __webpack_require__(377503);
// EXTERNAL MODULE: ./src/constants/tokens.ts
var tokens = __webpack_require__(463690);
// EXTERNAL MODULE: ./src/hooks/useAccount.ts
var useAccount = __webpack_require__(359352);
// EXTERNAL MODULE: ./src/hooks/useContract.ts + 2 modules
var useContract = __webpack_require__(86514);
// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
;// CONCATENATED MODULE: ../../packages/uniswap/src/abis/fee-on-transfer-detector.json
const fee_on_transfer_detector_namespaceObject = /*#__PURE__*/JSON.parse('[{"inputs":[{"internalType":"address","name":"_factoryV2","type":"address"}],"stateMutability":"nonpayable","type":"constructor"},{"inputs":[],"name":"PairLookupFailed","type":"error"},{"inputs":[],"name":"SameToken","type":"error"},{"inputs":[{"internalType":"address[]","name":"tokens","type":"address[]"},{"internalType":"address","name":"baseToken","type":"address"},{"internalType":"uint256","name":"amountToBorrow","type":"uint256"}],"name":"batchValidate","outputs":[{"components":[{"internalType":"uint256","name":"buyFeeBps","type":"uint256"},{"internalType":"uint256","name":"sellFeeBps","type":"uint256"}],"internalType":"struct TokenFees[]","name":"fotResults","type":"tuple[]"}],"stateMutability":"nonpayable","type":"function"},{"inputs":[{"internalType":"address","name":"","type":"address"},{"internalType":"uint256","name":"amount0","type":"uint256"},{"internalType":"uint256","name":"","type":"uint256"},{"internalType":"bytes","name":"data","type":"bytes"}],"name":"uniswapV2Call","outputs":[],"stateMutability":"nonpayable","type":"function"},{"inputs":[{"internalType":"address","name":"token","type":"address"},{"internalType":"address","name":"baseToken","type":"address"},{"internalType":"uint256","name":"amountToBorrow","type":"uint256"}],"name":"validate","outputs":[{"components":[{"internalType":"uint256","name":"buyFeeBps","type":"uint256"},{"internalType":"uint256","name":"sellFeeBps","type":"uint256"}],"internalType":"struct TokenFees","name":"fotResult","type":"tuple"}],"stateMutability":"nonpayable","type":"function"}]');
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/chainInfo.ts + 16 modules
var chainInfo = __webpack_require__(136859);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/send.web.ts
var send_web = __webpack_require__(589795);
// EXTERNAL MODULE: ../../packages/utilities/src/addresses/index.ts
var addresses = __webpack_require__(588851);
// EXTERNAL MODULE: ../../packages/utilities/src/logger/logger.ts + 1 modules
var logger = __webpack_require__(601332);
;// CONCATENATED MODULE: ./src/hooks/useSwapTaxes.ts

function asyncGeneratorStep(gen, resolve, reject, _next, _throw, key, arg) {
    try {
        var info = gen[key](arg);
        var value = info.value;
    } catch (error) {
        reject(error);
        return;
    }
    if (info.done) {
        resolve(value);
    } else {
        Promise.resolve(value).then(_next, _throw);
    }
}
function _async_to_generator(fn) {
    return function() {
        var self = this, args = arguments;
        return new Promise(function(resolve, reject) {
            var gen = fn.apply(self, args);
            function _next(value) {
                asyncGeneratorStep(gen, resolve, reject, _next, _throw, "next", value);
            }
            function _throw(err) {
                asyncGeneratorStep(gen, resolve, reject, _next, _throw, "throw", err);
            }
            _next(undefined);
        });
    };
}













function useFeeOnTransferDetectorContract(chainId) {
    const account = (0,useAccount/* useAccount */.m)();
    const contract = (0,useContract/* useContract */.cq)((0,chainInfo.getFeeOnTransferDetectorAddress)(chainId), fee_on_transfer_detector_namespaceObject, true, chainId);
    (0,react.useEffect)(()=>{
        if (contract && account.address) {
            (0,send_web.sendAnalyticsEvent)(events.InterfaceEventName.WALLET_PROVIDER_USED, {
                source: "useFeeOnTransferDetectorContract",
                contract: {
                    name: "FeeOnTransferDetector",
                    address: (0,chainInfo.getFeeOnTransferDetectorAddress)(chainId)
                }
            });
        }
    }, [
        account.address,
        chainId,
        contract
    ]);
    return contract;
}
const AMOUNT_TO_BORROW = 1e4;
const FEE_CACHE = {};
const ZERO_TAX_ROW = {
    sellTax: misc/* ZERO_PERCENT */.fI,
    buyTax: misc/* ZERO_PERCENT */.fI
};
function addressMatchesCurrency(addr, currency) {
    if (!addr || !currency || currency.isNative) {
        return false;
    }
    return currency.wrapped.address.toLowerCase() === addr.toLowerCase();
}
function feeCacheKey(chainId, tokenAddress) {
    return `${chainId}:${tokenAddress.toLowerCase()}`;
}
function isTransientFotRpcFailure(error) {
    if (!(error instanceof Error)) {
        return false;
    }
    const msg = error.message;
    return /missing revert data/i.test(msg) || /CALL_EXCEPTION/i.test(msg) || /Transaction reverted without a reason string/i.test(msg) || /PairLookupFailed/i.test(msg);
}
function validateOneToken(fotDetector, tokenAddress, chainId) {
    return _validateOneToken.apply(this, arguments);
}
function _validateOneToken() {
    _validateOneToken = _async_to_generator(function*(fotDetector, tokenAddress, chainId) {
        const key = feeCacheKey(chainId, tokenAddress);
        const cached = FEE_CACHE[key];
        if (cached) {
            return cached;
        }
        const baseToken = (0,esm_src/* WETH_ADDRESS */.tG)(chainId);
        let lastError;
        for(let attempt = 0; attempt < 2; attempt++){
            try {
                const row = yield fotDetector.callStatic.validate(tokenAddress, baseToken, AMOUNT_TO_BORROW);
                const result = {
                    sellTax: new src.Percent(row.sellFeeBps.toNumber(), misc/* BIPS_BASE */.PM),
                    buyTax: new src.Percent(row.buyFeeBps.toNumber(), misc/* BIPS_BASE */.PM)
                };
                FEE_CACHE[key] = result;
                return result;
            } catch (e) {
                lastError = e;
                if (attempt === 0 && isTransientFotRpcFailure(e)) {
                    yield new Promise((r)=>setTimeout(r, 150));
                    continue;
                }
                break;
            }
        }
        FEE_CACHE[key] = ZERO_TAX_ROW;
        if (isTransientFotRpcFailure(lastError)) {
            (0,logger.getLogger)().debug("useSwapTaxes", "validateOneToken", "Fee-on-transfer validate soft-failed (using 0 tax)", {
                tokenAddress,
                chainId,
                error: lastError instanceof Error ? lastError.message : String(lastError)
            });
        } else {
            (0,logger.getLogger)().warn("useSwapTaxes", "validateOneToken", "Fee-on-transfer validate failed for token", {
                tokenAddress,
                chainId,
                error: lastError
            });
        }
        return ZERO_TAX_ROW;
    });
    return _validateOneToken.apply(this, arguments);
}
function getSwapTaxes(fotDetector, inputTokenAddress, outputTokenAddress, chainId, feeMetadata) {
    return _getSwapTaxes.apply(this, arguments);
}
function _getSwapTaxes() {
    _getSwapTaxes = _async_to_generator(function*(fotDetector, inputTokenAddress, outputTokenAddress, chainId, feeMetadata) {
        var _feeMetadata, _feeMetadata1;
        let inputTax = misc/* ZERO_PERCENT */.fI;
        let outputTax = misc/* ZERO_PERCENT */.fI;
        const inputMeta = (_feeMetadata = feeMetadata) === null || _feeMetadata === void 0 ? void 0 : _feeMetadata.inputCurrency;
        const outputMeta = (_feeMetadata1 = feeMetadata) === null || _feeMetadata1 === void 0 ? void 0 : _feeMetadata1.outputCurrency;
        const inputSellFromMeta = inputTokenAddress && inputTokenAddress !== tokens/* NATIVE_CHAIN_ID */.dt && addressMatchesCurrency(inputTokenAddress, inputMeta) && inputMeta && !inputMeta.isNative && inputMeta.wrapped.sellFeeBps !== void 0;
        const outputBuyFromMeta = outputTokenAddress && outputTokenAddress !== tokens/* NATIVE_CHAIN_ID */.dt && addressMatchesCurrency(outputTokenAddress, outputMeta) && outputMeta && !outputMeta.isNative && outputMeta.wrapped.buyFeeBps !== void 0;
        if (inputSellFromMeta && inputMeta && !inputMeta.isNative) {
            inputTax = new src.Percent(inputMeta.wrapped.sellFeeBps.toNumber(), misc/* BIPS_BASE */.PM);
        }
        if (outputBuyFromMeta && outputMeta && !outputMeta.isNative) {
            outputTax = new src.Percent(outputMeta.wrapped.buyFeeBps.toNumber(), misc/* BIPS_BASE */.PM);
        }
        const inputAddrOk = Boolean(inputTokenAddress && inputTokenAddress !== tokens/* NATIVE_CHAIN_ID */.dt && (0,addresses.isAddress)(inputTokenAddress));
        const outputAddrOk = Boolean(outputTokenAddress && outputTokenAddress !== tokens/* NATIVE_CHAIN_ID */.dt && (0,addresses.isAddress)(outputTokenAddress));
        const needInputChain = inputAddrOk && !inputSellFromMeta;
        const needOutputChain = outputAddrOk && !outputBuyFromMeta;
        const addressesToValidate = /* @__PURE__ */ new Set();
        if (needInputChain && inputTokenAddress && FEE_CACHE[feeCacheKey(chainId, inputTokenAddress)] === void 0) {
            addressesToValidate.add(inputTokenAddress);
        }
        if (needOutputChain && outputTokenAddress && FEE_CACHE[feeCacheKey(chainId, outputTokenAddress)] === void 0) {
            addressesToValidate.add(outputTokenAddress);
        }
        if (addressesToValidate.size > 0 && fotDetector) {
            yield Promise.all([
                ...addressesToValidate
            ].map(function() {
                var _ref = _async_to_generator(function*(addr) {
                    yield validateOneToken(fotDetector, addr, chainId);
                });
                return function(addr) {
                    return _ref.apply(this, arguments);
                };
            }()));
        }
        if (needInputChain && inputTokenAddress) {
            const row = FEE_CACHE[feeCacheKey(chainId, inputTokenAddress)];
            if (row) {
                inputTax = row.sellTax;
            }
        }
        if (needOutputChain && outputTokenAddress) {
            const row = FEE_CACHE[feeCacheKey(chainId, outputTokenAddress)];
            if (row) {
                outputTax = row.buyTax;
            }
        }
        return {
            inputTax,
            outputTax
        };
    });
    return _getSwapTaxes.apply(this, arguments);
}
function useSwapTaxes(inputTokenAddress, outputTokenAddress, tokenChainId, feeMetadata) {
    var _feeMetadata_inputCurrency_wrapped, _feeMetadata_inputCurrency, _feeMetadata, _feeMetadata_inputCurrency_wrapped_sellFeeBps, _feeMetadata_inputCurrency_wrapped1, _feeMetadata_inputCurrency1, _feeMetadata1, _feeMetadata_outputCurrency_wrapped, _feeMetadata_outputCurrency, _feeMetadata2, _feeMetadata_outputCurrency_wrapped_buyFeeBps, _feeMetadata_outputCurrency_wrapped1, _feeMetadata_outputCurrency1, _feeMetadata3;
    const account = (0,useAccount/* useAccount */.m)();
    const chainId = tokenChainId ?? account.chainId;
    const fotDetector = useFeeOnTransferDetectorContract(chainId);
    const [{ inputTax, outputTax }, setTaxes] = (0,react.useState)({
        inputTax: misc/* ZERO_PERCENT */.fI,
        outputTax: misc/* ZERO_PERCENT */.fI
    });
    const feeInputWrappedAddress = (_feeMetadata = feeMetadata) === null || _feeMetadata === void 0 ? void 0 : (_feeMetadata_inputCurrency = _feeMetadata.inputCurrency) === null || _feeMetadata_inputCurrency === void 0 ? void 0 : (_feeMetadata_inputCurrency_wrapped = _feeMetadata_inputCurrency.wrapped) === null || _feeMetadata_inputCurrency_wrapped === void 0 ? void 0 : _feeMetadata_inputCurrency_wrapped.address;
    const feeInputSellFeeBpsStr = (_feeMetadata1 = feeMetadata) === null || _feeMetadata1 === void 0 ? void 0 : (_feeMetadata_inputCurrency1 = _feeMetadata1.inputCurrency) === null || _feeMetadata_inputCurrency1 === void 0 ? void 0 : (_feeMetadata_inputCurrency_wrapped1 = _feeMetadata_inputCurrency1.wrapped) === null || _feeMetadata_inputCurrency_wrapped1 === void 0 ? void 0 : (_feeMetadata_inputCurrency_wrapped_sellFeeBps = _feeMetadata_inputCurrency_wrapped1.sellFeeBps) === null || _feeMetadata_inputCurrency_wrapped_sellFeeBps === void 0 ? void 0 : _feeMetadata_inputCurrency_wrapped_sellFeeBps.toString();
    const feeOutputWrappedAddress = (_feeMetadata2 = feeMetadata) === null || _feeMetadata2 === void 0 ? void 0 : (_feeMetadata_outputCurrency = _feeMetadata2.outputCurrency) === null || _feeMetadata_outputCurrency === void 0 ? void 0 : (_feeMetadata_outputCurrency_wrapped = _feeMetadata_outputCurrency.wrapped) === null || _feeMetadata_outputCurrency_wrapped === void 0 ? void 0 : _feeMetadata_outputCurrency_wrapped.address;
    const feeOutputBuyFeeBpsStr = (_feeMetadata3 = feeMetadata) === null || _feeMetadata3 === void 0 ? void 0 : (_feeMetadata_outputCurrency1 = _feeMetadata3.outputCurrency) === null || _feeMetadata_outputCurrency1 === void 0 ? void 0 : (_feeMetadata_outputCurrency_wrapped1 = _feeMetadata_outputCurrency1.wrapped) === null || _feeMetadata_outputCurrency_wrapped1 === void 0 ? void 0 : (_feeMetadata_outputCurrency_wrapped_buyFeeBps = _feeMetadata_outputCurrency_wrapped1.buyFeeBps) === null || _feeMetadata_outputCurrency_wrapped_buyFeeBps === void 0 ? void 0 : _feeMetadata_outputCurrency_wrapped_buyFeeBps.toString();
    (0,react.useEffect)(()=>{
        if (!chainId) {
            return;
        }
        getSwapTaxes(fotDetector, inputTokenAddress, outputTokenAddress, chainId, feeMetadata).then(({ inputTax: inputTax2, outputTax: outputTax2 })=>{
            setTaxes({
                inputTax: inputTax2,
                outputTax: outputTax2
            });
        }).catch((e)=>{
            (0,logger.getLogger)().warn("useSwapTaxes", "getSwapTaxes", "Failed to get taxes", e);
        });
    }, [
        fotDetector,
        inputTokenAddress,
        outputTokenAddress,
        chainId,
        feeInputWrappedAddress,
        feeInputSellFeeBpsStr,
        feeOutputWrappedAddress,
        feeOutputBuyFeeBpsStr
    ]);
    return {
        inputTax,
        outputTax
    };
}


/***/ }),

/***/ 336340:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {


// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  a6: () => (/* binding */ useRangeHopCallbacks),
  m2: () => (/* binding */ useV3DerivedMintInfo),
  EG: () => (/* binding */ useV3MintActionHandlers)
});

// EXTERNAL MODULE: ../../node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(384250);
// EXTERNAL MODULE: ../../packages/sdk-core/src/index.ts
var src = __webpack_require__(100760);
// EXTERNAL MODULE: ../../packages/v3-sdk/src/index.ts + 45 modules
var v3_sdk_src = __webpack_require__(165535);
// EXTERNAL MODULE: ../../packages/v4-sdk/dist/v4-sdk.esm.js
var v4_sdk_esm = __webpack_require__(792163);
// EXTERNAL MODULE: ./src/constants/misc.ts
var misc = __webpack_require__(377503);
// EXTERNAL MODULE: ./src/hooks/useAccount.ts
var useAccount = __webpack_require__(359352);
// EXTERNAL MODULE: ./src/hooks/usePools.ts
var usePools = __webpack_require__(989804);
// EXTERNAL MODULE: ./src/hooks/useSwapTaxes.ts + 1 modules
var useSwapTaxes = __webpack_require__(828798);
// EXTERNAL MODULE: ../../node_modules/jsbi/dist/jsbi-umd.js
var jsbi_umd = __webpack_require__(660628);
var jsbi_umd_default = /*#__PURE__*/__webpack_require__.n(jsbi_umd);
// EXTERNAL MODULE: ./src/lib/utils/tryParseCurrencyAmount.ts
var tryParseCurrencyAmount = __webpack_require__(678225);
// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
// EXTERNAL MODULE: ../../node_modules/react-i18next/dist/es/index.js + 15 modules
var es = __webpack_require__(439891);
// EXTERNAL MODULE: ../../node_modules/react-router-dom/dist/index.js
var dist = __webpack_require__(679961);
// EXTERNAL MODULE: ./src/lib/hooks/useCurrencyBalance.ts
var useCurrencyBalance = __webpack_require__(456210);
// EXTERNAL MODULE: ./src/state/hooks.ts
var hooks = __webpack_require__(889397);
// EXTERNAL MODULE: ./src/state/mint/v3/actions.ts
var actions = __webpack_require__(90726);
;// CONCATENATED MODULE: ./src/state/mint/v3/rangeHopTick.ts


function alignHoppedTick(rawTick, tickSpacing) {
    const clamped = Math.min(Math.max(rawTick, v3_sdk_src.TickMath.MIN_TICK), v3_sdk_src.TickMath.MAX_TICK);
    return (0,v3_sdk_src.nearestUsableTick)(clamped, tickSpacing);
}

// EXTERNAL MODULE: ./src/state/mint/v3/utils.ts
var utils = __webpack_require__(172754);
// EXTERNAL MODULE: ./src/utils/getTickToPrice.ts
var getTickToPrice = __webpack_require__(562634);
;// CONCATENATED MODULE: ./src/state/mint/v3/hooks.tsx




















function useV3MintState() {
    return (0,hooks/* useAppSelector */.C)((state)=>state.mintV3);
}
function useV3MintActionHandlers(noLiquidity) {
    const dispatch = (0,hooks/* useAppDispatch */.T)();
    const onFieldAInput = (0,react.useCallback)((typedValue)=>{
        dispatch((0,actions/* typeInput */.LC)({
            field: actions/* Field */.gN.CURRENCY_A,
            typedValue,
            noLiquidity: noLiquidity === true
        }));
    }, [
        dispatch,
        noLiquidity
    ]);
    const onFieldBInput = (0,react.useCallback)((typedValue)=>{
        dispatch((0,actions/* typeInput */.LC)({
            field: actions/* Field */.gN.CURRENCY_B,
            typedValue,
            noLiquidity: noLiquidity === true
        }));
    }, [
        dispatch,
        noLiquidity
    ]);
    const [searchParams, setSearchParams] = (0,dist.useSearchParams)();
    const onLeftRangeInput = (0,react.useCallback)((typedValue)=>{
        dispatch((0,actions/* typeLeftRangeInput */.yw)({
            typedValue
        }));
        const paramMinPrice = searchParams.get("minPrice");
        if (!paramMinPrice || paramMinPrice && paramMinPrice !== typedValue) {
            searchParams.set("minPrice", typedValue);
            setSearchParams(searchParams);
        }
    }, [
        dispatch,
        searchParams,
        setSearchParams
    ]);
    const onRightRangeInput = (0,react.useCallback)((typedValue)=>{
        dispatch((0,actions/* typeRightRangeInput */.ay)({
            typedValue
        }));
        const paramMaxPrice = searchParams.get("maxPrice");
        if (!paramMaxPrice || paramMaxPrice && paramMaxPrice !== typedValue) {
            searchParams.set("maxPrice", typedValue);
            setSearchParams(searchParams);
        }
    }, [
        dispatch,
        searchParams,
        setSearchParams
    ]);
    const onStartPriceInput = (0,react.useCallback)((typedValue)=>{
        dispatch((0,actions/* typeStartPriceInput */.A8)({
            typedValue
        }));
    }, [
        dispatch
    ]);
    return {
        onFieldAInput,
        onFieldBInput,
        onLeftRangeInput,
        onRightRangeInput,
        onStartPriceInput
    };
}
function useV3DerivedMintInfo(currencyA, currencyB, feeAmount, baseCurrency, existingPosition) {
    var _currencyA, _currencyB, _currencyBalances_Field_CURRENCY_A, _currencyBalances, _currencyBalances_Field_CURRENCY_B, _currencyBalances1;
    const { t } = (0,es.useTranslation)();
    const account = (0,useAccount/* useAccount */.m)();
    const { independentField, typedValue, leftRangeTypedValue, rightRangeTypedValue, startPriceTypedValue } = useV3MintState();
    const dependentField = independentField === actions/* Field */.gN.CURRENCY_A ? actions/* Field */.gN.CURRENCY_B : actions/* Field */.gN.CURRENCY_A;
    const currencies = (0,react.useMemo)(()=>({
            [actions/* Field */.gN.CURRENCY_A]: currencyA,
            [actions/* Field */.gN.CURRENCY_B]: currencyB
        }), [
        currencyA,
        currencyB
    ]);
    const [tokenA, tokenB, baseToken] = (0,react.useMemo)(()=>{
        var _currencyA, _currencyB, _baseCurrency;
        return [
            (_currencyA = currencyA) === null || _currencyA === void 0 ? void 0 : _currencyA.wrapped,
            (_currencyB = currencyB) === null || _currencyB === void 0 ? void 0 : _currencyB.wrapped,
            (_baseCurrency = baseCurrency) === null || _baseCurrency === void 0 ? void 0 : _baseCurrency.wrapped
        ];
    }, [
        currencyA,
        currencyB,
        baseCurrency
    ]);
    const [token0, token1] = (0,react.useMemo)(()=>tokenA && tokenB ? tokenA.sortsBefore(tokenB) ? [
            tokenA,
            tokenB
        ] : [
            tokenB,
            tokenA
        ] : [
            void 0,
            void 0
        ], [
        tokenA,
        tokenB
    ]);
    const balances = (0,useCurrencyBalance/* useCurrencyBalances */.K5)(account.address, (0,react.useMemo)(()=>[
            currencies[actions/* Field */.gN.CURRENCY_A],
            currencies[actions/* Field */.gN.CURRENCY_B]
        ], [
        currencies
    ]));
    const currencyBalances = {
        [actions/* Field */.gN.CURRENCY_A]: balances[0],
        [actions/* Field */.gN.CURRENCY_B]: balances[1]
    };
    const [poolState, pool] = (0,usePools/* usePool */.AI)(currencies[actions/* Field */.gN.CURRENCY_A], currencies[actions/* Field */.gN.CURRENCY_B], feeAmount);
    const noLiquidity = poolState === usePools/* PoolState */.tK.NOT_EXISTS;
    const invertPrice = Boolean(baseToken && token0 && !baseToken.equals(token0));
    const price = (0,react.useMemo)(()=>{
        if (noLiquidity) {
            const parsedQuoteAmount = (0,tryParseCurrencyAmount/* default */.Z)(startPriceTypedValue, invertPrice ? token0 : token1);
            if (parsedQuoteAmount && token0 && token1) {
                var _price2;
                const baseAmount = (0,tryParseCurrencyAmount/* default */.Z)("1", invertPrice ? token1 : token0);
                const price2 = baseAmount && parsedQuoteAmount ? new src.Price(baseAmount.currency, parsedQuoteAmount.currency, baseAmount.quotient, parsedQuoteAmount.quotient) : void 0;
                return (invertPrice ? (_price2 = price2) === null || _price2 === void 0 ? void 0 : _price2.invert() : price2) ?? void 0;
            }
            return void 0;
        } else {
            return pool && token0 ? pool.priceOf(token0) : void 0;
        }
    }, [
        noLiquidity,
        startPriceTypedValue,
        invertPrice,
        token1,
        token0,
        pool
    ]);
    const invalidPrice = (0,react.useMemo)(()=>{
        const sqrtRatioX96 = price ? (0,v3_sdk_src.encodeSqrtRatioX96)(price.numerator, price.denominator) : void 0;
        return price && sqrtRatioX96 && !(jsbi_umd_default().greaterThanOrEqual(sqrtRatioX96, v3_sdk_src.TickMath.MIN_SQRT_RATIO) && jsbi_umd_default().lessThan(sqrtRatioX96, v3_sdk_src.TickMath.MAX_SQRT_RATIO));
    }, [
        price
    ]);
    const mockPool = (0,react.useMemo)(()=>{
        if (tokenA && tokenB && feeAmount && price && !invalidPrice) {
            const currentTick = (0,v3_sdk_src.priceToClosestTick)(price);
            const currentSqrt = v3_sdk_src.TickMath.getSqrtRatioAtTick(currentTick);
            return new v3_sdk_src.Pool(tokenA, tokenB, feeAmount, currentSqrt, jsbi_umd_default().BigInt(0), currentTick, []);
        } else {
            return void 0;
        }
    }, [
        feeAmount,
        invalidPrice,
        price,
        tokenA,
        tokenB
    ]);
    const poolForPosition = pool ?? mockPool;
    const tickSpaceLimits = (0,react.useMemo)(()=>({
            [actions/* Bound */.Mb.LOWER]: feeAmount ? (0,v3_sdk_src.nearestUsableTick)(v3_sdk_src.TickMath.MIN_TICK, v3_sdk_src.TICK_SPACINGS[feeAmount]) : void 0,
            [actions/* Bound */.Mb.UPPER]: feeAmount ? (0,v3_sdk_src.nearestUsableTick)(v3_sdk_src.TickMath.MAX_TICK, v3_sdk_src.TICK_SPACINGS[feeAmount]) : void 0
        }), [
        feeAmount
    ]);
    const ticks = (0,react.useMemo)(()=>{
        var _existingPosition, _existingPosition1;
        return {
            [actions/* Bound */.Mb.LOWER]: typeof ((_existingPosition = existingPosition) === null || _existingPosition === void 0 ? void 0 : _existingPosition.tickLower) === "number" ? existingPosition.tickLower : invertPrice && typeof rightRangeTypedValue === "boolean" || !invertPrice && typeof leftRangeTypedValue === "boolean" ? tickSpaceLimits[actions/* Bound */.Mb.LOWER] : invertPrice ? (0,utils/* tryParseTick */.L)(token1, token0, feeAmount, rightRangeTypedValue.toString()) : (0,utils/* tryParseTick */.L)(token0, token1, feeAmount, leftRangeTypedValue.toString()),
            [actions/* Bound */.Mb.UPPER]: typeof ((_existingPosition1 = existingPosition) === null || _existingPosition1 === void 0 ? void 0 : _existingPosition1.tickUpper) === "number" ? existingPosition.tickUpper : !invertPrice && typeof rightRangeTypedValue === "boolean" || invertPrice && typeof leftRangeTypedValue === "boolean" ? tickSpaceLimits[actions/* Bound */.Mb.UPPER] : invertPrice ? (0,utils/* tryParseTick */.L)(token1, token0, feeAmount, leftRangeTypedValue.toString()) : (0,utils/* tryParseTick */.L)(token0, token1, feeAmount, rightRangeTypedValue.toString())
        };
    }, [
        existingPosition,
        feeAmount,
        invertPrice,
        leftRangeTypedValue,
        rightRangeTypedValue,
        token0,
        token1,
        tickSpaceLimits
    ]);
    const { [actions/* Bound */.Mb.LOWER]: tickLower, [actions/* Bound */.Mb.UPPER]: tickUpper } = ticks || {};
    const ticksAtLimit = (0,react.useMemo)(()=>({
            [actions/* Bound */.Mb.LOWER]: feeAmount && tickLower === tickSpaceLimits.LOWER,
            [actions/* Bound */.Mb.UPPER]: feeAmount && tickUpper === tickSpaceLimits.UPPER
        }), [
        tickSpaceLimits,
        tickLower,
        tickUpper,
        feeAmount
    ]);
    const invalidRange = Boolean(typeof tickLower === "number" && typeof tickUpper === "number" && tickLower >= tickUpper);
    const pricesAtLimit = (0,react.useMemo)(()=>{
        return {
            [actions/* Bound */.Mb.LOWER]: (0,getTickToPrice/* getTickToPrice */.L)(token0, token1, tickSpaceLimits.LOWER),
            [actions/* Bound */.Mb.UPPER]: (0,getTickToPrice/* getTickToPrice */.L)(token0, token1, tickSpaceLimits.UPPER)
        };
    }, [
        token0,
        token1,
        tickSpaceLimits.LOWER,
        tickSpaceLimits.UPPER
    ]);
    const pricesAtTicks = (0,react.useMemo)(()=>{
        return {
            [actions/* Bound */.Mb.LOWER]: (0,getTickToPrice/* getTickToPrice */.L)(token0, token1, ticks[actions/* Bound */.Mb.LOWER]),
            [actions/* Bound */.Mb.UPPER]: (0,getTickToPrice/* getTickToPrice */.L)(token0, token1, ticks[actions/* Bound */.Mb.UPPER])
        };
    }, [
        token0,
        token1,
        ticks
    ]);
    const { [actions/* Bound */.Mb.LOWER]: lowerPrice, [actions/* Bound */.Mb.UPPER]: upperPrice } = pricesAtTicks;
    const outOfRange = Boolean(!invalidRange && price && lowerPrice && upperPrice && (price.lessThan(lowerPrice) || price.greaterThan(upperPrice)));
    const independentAmount = (0,tryParseCurrencyAmount/* default */.Z)(typedValue, currencies[independentField]);
    const dependentAmount = (0,react.useMemo)(()=>{
        var _independentAmount;
        const wrappedIndependentAmount = (_independentAmount = independentAmount) === null || _independentAmount === void 0 ? void 0 : _independentAmount.wrapped;
        const dependentCurrency = dependentField === actions/* Field */.gN.CURRENCY_B ? currencyB : currencyA;
        if (independentAmount && wrappedIndependentAmount && typeof tickLower === "number" && typeof tickUpper === "number" && poolForPosition) {
            if (outOfRange || invalidRange) {
                return void 0;
            }
            const position2 = wrappedIndependentAmount.currency.equals(poolForPosition.token0) ? v3_sdk_src.Position.fromAmount0({
                pool: poolForPosition,
                tickLower,
                tickUpper,
                amount0: independentAmount.quotient,
                useFullPrecision: true
            }) : v3_sdk_src.Position.fromAmount1({
                pool: poolForPosition,
                tickLower,
                tickUpper,
                amount1: independentAmount.quotient
            });
            const dependentTokenAmount = wrappedIndependentAmount.currency.equals(poolForPosition.token0) ? position2.amount1 : position2.amount0;
            return dependentCurrency && src.CurrencyAmount.fromRawAmount(dependentCurrency, dependentTokenAmount.quotient);
        }
        return void 0;
    }, [
        independentAmount,
        outOfRange,
        dependentField,
        currencyB,
        currencyA,
        tickLower,
        tickUpper,
        poolForPosition,
        invalidRange
    ]);
    const parsedAmounts = (0,react.useMemo)(()=>{
        return {
            [actions/* Field */.gN.CURRENCY_A]: independentField === actions/* Field */.gN.CURRENCY_A ? independentAmount : dependentAmount,
            [actions/* Field */.gN.CURRENCY_B]: independentField === actions/* Field */.gN.CURRENCY_A ? dependentAmount : independentAmount
        };
    }, [
        dependentAmount,
        independentAmount,
        independentField
    ]);
    const deposit0Disabled = Boolean(typeof tickUpper === "number" && poolForPosition && poolForPosition.tickCurrent >= tickUpper);
    const deposit1Disabled = Boolean(typeof tickLower === "number" && poolForPosition && poolForPosition.tickCurrent <= tickLower);
    const depositADisabled = invalidRange || Boolean(deposit0Disabled && poolForPosition && tokenA && poolForPosition.token0.equals(tokenA) || deposit1Disabled && poolForPosition && tokenA && poolForPosition.token1.equals(tokenA));
    const depositBDisabled = invalidRange || Boolean(deposit0Disabled && poolForPosition && tokenB && poolForPosition.token0.equals(tokenB) || deposit1Disabled && poolForPosition && tokenB && poolForPosition.token1.equals(tokenB));
    const { inputTax: currencyATax, outputTax: currencyBTax } = (0,useSwapTaxes/* useSwapTaxes */.j)(((_currencyA = currencyA) === null || _currencyA === void 0 ? void 0 : _currencyA.isToken) ? currencyA.address : void 0, ((_currencyB = currencyB) === null || _currencyB === void 0 ? void 0 : _currencyB.isToken) ? currencyB.address : void 0, account.chainId, {
        inputCurrency: currencyA,
        outputCurrency: currencyB
    });
    const position = (0,react.useMemo)(()=>{
        var _parsedAmounts_, _parsedAmounts, _parsedAmounts_1, _parsedAmounts1;
        if (!poolForPosition || !tokenA || !tokenB || typeof tickLower !== "number" || typeof tickUpper !== "number" || invalidRange) {
            return void 0;
        }
        const amount0 = !deposit0Disabled ? (_parsedAmounts = parsedAmounts) === null || _parsedAmounts === void 0 ? void 0 : (_parsedAmounts_ = _parsedAmounts[tokenA.equals(poolForPosition.token0) ? actions/* Field */.gN.CURRENCY_A : actions/* Field */.gN.CURRENCY_B]) === null || _parsedAmounts_ === void 0 ? void 0 : _parsedAmounts_.quotient : misc/* BIG_INT_ZERO */.iV;
        const amount1 = !deposit1Disabled ? (_parsedAmounts1 = parsedAmounts) === null || _parsedAmounts1 === void 0 ? void 0 : (_parsedAmounts_1 = _parsedAmounts1[tokenA.equals(poolForPosition.token0) ? actions/* Field */.gN.CURRENCY_B : actions/* Field */.gN.CURRENCY_A]) === null || _parsedAmounts_1 === void 0 ? void 0 : _parsedAmounts_1.quotient : misc/* BIG_INT_ZERO */.iV;
        if (amount0 !== void 0 && amount1 !== void 0) {
            return v3_sdk_src.Position.fromAmounts({
                pool: poolForPosition,
                tickLower,
                tickUpper,
                amount0,
                amount1,
                useFullPrecision: true
            });
        } else {
            return void 0;
        }
    }, [
        parsedAmounts,
        poolForPosition,
        tokenA,
        tokenB,
        deposit0Disabled,
        deposit1Disabled,
        invalidRange,
        tickLower,
        tickUpper
    ]);
    let errorMessage;
    if (!account.isConnected) {
        errorMessage = t("common.connectWallet.button");
    }
    if (poolState === usePools/* PoolState */.tK.INVALID) {
        errorMessage = errorMessage ?? /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
            i18nKey: "common.invalidPair"
        });
    }
    if (invalidPrice) {
        errorMessage = errorMessage ?? /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
            i18nKey: "mint.v3.input.invalidPrice.error"
        });
    }
    if (!parsedAmounts[actions/* Field */.gN.CURRENCY_A] && !depositADisabled || !parsedAmounts[actions/* Field */.gN.CURRENCY_B] && !depositBDisabled) {
        errorMessage = errorMessage ?? /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
            i18nKey: "common.noAmount.error"
        });
    }
    const { [actions/* Field */.gN.CURRENCY_A]: currencyAAmount, [actions/* Field */.gN.CURRENCY_B]: currencyBAmount } = parsedAmounts;
    if (currencyAAmount && ((_currencyBalances = currencyBalances) === null || _currencyBalances === void 0 ? void 0 : (_currencyBalances_Field_CURRENCY_A = _currencyBalances[actions/* Field */.gN.CURRENCY_A]) === null || _currencyBalances_Field_CURRENCY_A === void 0 ? void 0 : _currencyBalances_Field_CURRENCY_A.lessThan(currencyAAmount))) {
        var _currencies_Field_CURRENCY_A;
        errorMessage = /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
            i18nKey: "common.insufficientTokenBalance.error",
            values: {
                tokenSymbol: (_currencies_Field_CURRENCY_A = currencies[actions/* Field */.gN.CURRENCY_A]) === null || _currencies_Field_CURRENCY_A === void 0 ? void 0 : _currencies_Field_CURRENCY_A.symbol
            }
        });
    }
    if (currencyBAmount && ((_currencyBalances1 = currencyBalances) === null || _currencyBalances1 === void 0 ? void 0 : (_currencyBalances_Field_CURRENCY_B = _currencyBalances1[actions/* Field */.gN.CURRENCY_B]) === null || _currencyBalances_Field_CURRENCY_B === void 0 ? void 0 : _currencyBalances_Field_CURRENCY_B.lessThan(currencyBAmount))) {
        var _currencies_Field_CURRENCY_B;
        errorMessage = /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
            i18nKey: "common.insufficientTokenBalance.error",
            values: {
                tokenSymbol: (_currencies_Field_CURRENCY_B = currencies[actions/* Field */.gN.CURRENCY_B]) === null || _currencies_Field_CURRENCY_B === void 0 ? void 0 : _currencies_Field_CURRENCY_B.symbol
            }
        });
    }
    const isTaxed = currencyATax.greaterThan(0) || currencyBTax.greaterThan(0);
    const invalidPool = poolState === usePools/* PoolState */.tK.INVALID || isTaxed;
    return {
        dependentField,
        currencies,
        pool,
        poolState,
        currencyBalances,
        parsedAmounts,
        ticks,
        price,
        pricesAtTicks,
        pricesAtLimit,
        position,
        noLiquidity,
        errorMessage,
        invalidPool,
        invalidRange,
        outOfRange,
        depositADisabled,
        depositBDisabled,
        invertPrice,
        ticksAtLimit,
        isTaxed
    };
}
function useRangeHopCallbacks(props) {
    const { baseCurrency, quoteCurrency, tickLower, tickUpper, pool } = props;
    let tickSpacing;
    let feeAmount;
    if ("feeAmount" in props) {
        feeAmount = props.feeAmount;
        tickSpacing = props.feeAmount ? v3_sdk_src.TICK_SPACINGS[props.feeAmount] : void 0;
    } else if ("fee" in props) {
        var _props_fee, _props_fee1;
        feeAmount = (_props_fee = props.fee) === null || _props_fee === void 0 ? void 0 : _props_fee.feeAmount;
        tickSpacing = (_props_fee1 = props.fee) === null || _props_fee1 === void 0 ? void 0 : _props_fee1.tickSpacing;
    }
    const dispatch = (0,hooks/* useAppDispatch */.T)();
    const baseToken = (0,react.useMemo)(()=>{
        var _baseCurrency;
        return (_baseCurrency = baseCurrency) === null || _baseCurrency === void 0 ? void 0 : _baseCurrency.wrapped;
    }, [
        baseCurrency
    ]);
    const quoteToken = (0,react.useMemo)(()=>{
        var _quoteCurrency;
        return (_quoteCurrency = quoteCurrency) === null || _quoteCurrency === void 0 ? void 0 : _quoteCurrency.wrapped;
    }, [
        quoteCurrency
    ]);
    const tickToPrice = (0,react.useCallback)((rawTick)=>{
        if (!Number.isFinite(rawTick) || !tickSpacing) {
            return "";
        }
        const tick = alignHoppedTick(rawTick, tickSpacing);
        if ("feeAmount" in props) {
            if (!baseToken || !quoteToken) {
                return "";
            }
            const newPrice2 = (0,v3_sdk_src.tickToPrice)(baseToken, quoteToken, tick);
            return newPrice2.toSignificant(5, void 0, src.Rounding.ROUND_UP);
        }
        if (!baseCurrency || !quoteCurrency) {
            return "";
        }
        const newPrice = (0,v4_sdk_esm.tickToPrice)(baseCurrency, quoteCurrency, tick);
        return newPrice.toSignificant(5, void 0, src.Rounding.ROUND_UP);
    }, [
        baseCurrency,
        baseToken,
        props,
        quoteCurrency,
        quoteToken,
        tickSpacing
    ]);
    const getDecrementLower = (0,react.useCallback)(()=>{
        if (tickLower !== void 0 && Number.isFinite(tickLower) && feeAmount && tickSpacing) {
            return tickToPrice(tickLower - tickSpacing);
        }
        if ((tickLower === void 0 || !Number.isFinite(tickLower)) && feeAmount && pool && tickSpacing && Number.isFinite(pool.tickCurrent)) {
            return tickToPrice(pool.tickCurrent - tickSpacing);
        }
        return "";
    }, [
        tickLower,
        feeAmount,
        tickSpacing,
        pool,
        tickToPrice
    ]);
    const getIncrementLower = (0,react.useCallback)(()=>{
        if (tickLower !== void 0 && Number.isFinite(tickLower) && feeAmount && tickSpacing) {
            return tickToPrice(tickLower + tickSpacing);
        }
        if ((tickLower === void 0 || !Number.isFinite(tickLower)) && feeAmount && pool && tickSpacing && Number.isFinite(pool.tickCurrent)) {
            return tickToPrice(pool.tickCurrent + tickSpacing);
        }
        return "";
    }, [
        tickLower,
        feeAmount,
        tickSpacing,
        pool,
        tickToPrice
    ]);
    const getDecrementUpper = (0,react.useCallback)(()=>{
        if (tickUpper !== void 0 && Number.isFinite(tickUpper) && feeAmount && tickSpacing) {
            return tickToPrice(tickUpper - tickSpacing);
        }
        if ((tickUpper === void 0 || !Number.isFinite(tickUpper)) && feeAmount && pool && tickSpacing && Number.isFinite(pool.tickCurrent)) {
            return tickToPrice(pool.tickCurrent - tickSpacing);
        }
        return "";
    }, [
        tickUpper,
        feeAmount,
        tickSpacing,
        pool,
        tickToPrice
    ]);
    const getIncrementUpper = (0,react.useCallback)(()=>{
        if (tickUpper !== void 0 && Number.isFinite(tickUpper) && feeAmount && tickSpacing) {
            return tickToPrice(tickUpper + tickSpacing);
        }
        if ((tickUpper === void 0 || !Number.isFinite(tickUpper)) && feeAmount && pool && tickSpacing && Number.isFinite(pool.tickCurrent)) {
            return tickToPrice(pool.tickCurrent + tickSpacing);
        }
        return "";
    }, [
        tickUpper,
        feeAmount,
        tickSpacing,
        pool,
        tickToPrice
    ]);
    const getSetFullRange = (0,react.useCallback)(()=>{
        dispatch((0,actions/* setFullRange */._h)());
    }, [
        dispatch
    ]);
    return {
        getDecrementLower,
        getIncrementLower,
        getDecrementUpper,
        getIncrementUpper,
        getSetFullRange
    };
}


/***/ })

}]);