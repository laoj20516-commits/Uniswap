(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[34],{

/***/ 5815:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

var __webpack_unused_export__;
var _interopRequireDefault=__webpack_require__(704638);__webpack_unused_export__ = ({value:true});exports.F=useCheckLpApprovalQuery;var _asyncToGenerator2=_interopRequireDefault(__webpack_require__(679283));var _objectWithoutProperties2=_interopRequireDefault(__webpack_require__(670692));var _reactQuery=__webpack_require__(797309);var _urls=__webpack_require__(796058);var _TradingApiClient=__webpack_require__(152119);var _quoteRequestStableKey=__webpack_require__(552396);var _cache=__webpack_require__(685236);var _excluded=["params","headers"];function useCheckLpApprovalQuery(_ref){var params=_ref.params,headers=_ref.headers,rest=(0,_objectWithoutProperties2.default)(_ref,_excluded);var queryKey=[_cache.ReactQueryCacheKey.TradingApi,_urls.uniswapUrls.tradingApiPaths.lpApproval,(0,_quoteRequestStableKey.tradingApiParamsKeyOrSkip)(params)];return(0,_reactQuery.useQuery)(Object.assign({queryKey:queryKey,queryFn:function(){var _queryFn=(0,_asyncToGenerator2.default)(function*(){if(!params){throw{name:'Params are required'};}return yield(0,_TradingApiClient.checkLpApproval)(params,headers);});function queryFn(){return _queryFn.apply(this,arguments);}return queryFn;}()},rest));}

/***/ }),

/***/ 709483:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

var __webpack_unused_export__;
var _interopRequireDefault=__webpack_require__(704638);__webpack_unused_export__ = ({value:true});exports.m=useCreateLpPositionCalldataQuery;var _asyncToGenerator2=_interopRequireDefault(__webpack_require__(679283));var _objectWithoutProperties2=_interopRequireDefault(__webpack_require__(670692));var _reactQuery=__webpack_require__(797309);var _urls=__webpack_require__(796058);var _TradingApiClient=__webpack_require__(152119);var _quoteRequestStableKey=__webpack_require__(552396);var _getTradeSettingsDeadline=__webpack_require__(45533);var _cache=__webpack_require__(685236);var _excluded=["params","deadlineInMinutes"];function useCreateLpPositionCalldataQuery(_ref){var params=_ref.params,deadlineInMinutes=_ref.deadlineInMinutes,rest=(0,_objectWithoutProperties2.default)(_ref,_excluded);var queryKey=[_cache.ReactQueryCacheKey.TradingApi,_urls.uniswapUrls.tradingApiPaths.createLp,(0,_quoteRequestStableKey.tradingApiParamsKeyOrSkip)((0,_getTradeSettingsDeadline.omitTradeSettingsDeadlineForQueryKey)(params)),deadlineInMinutes!=null?deadlineInMinutes:'default-deadline'];return(0,_reactQuery.useQuery)(Object.assign({queryKey:queryKey,queryFn:function(){var _queryFn=(0,_asyncToGenerator2.default)(function*(){if(!params){throw{name:'Params are required'};}return yield(0,_TradingApiClient.createLpPosition)(Object.assign({},params,{deadline:(0,_getTradeSettingsDeadline.getTradeSettingsDeadline)(deadlineInMinutes)}));});function queryFn(){return _queryFn.apply(this,arguments);}return queryFn;}()},rest));}

/***/ }),

/***/ 669931:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

var __webpack_unused_export__;
var _interopRequireDefault=__webpack_require__(704638);__webpack_unused_export__ = ({value:true});exports.M=useIncreaseLpPositionCalldataQuery;var _asyncToGenerator2=_interopRequireDefault(__webpack_require__(679283));var _objectWithoutProperties2=_interopRequireDefault(__webpack_require__(670692));var _reactQuery=__webpack_require__(797309);var _urls=__webpack_require__(796058);var _TradingApiClient=__webpack_require__(152119);var _quoteRequestStableKey=__webpack_require__(552396);var _getTradeSettingsDeadline=__webpack_require__(45533);var _cache=__webpack_require__(685236);var _excluded=["params","deadlineInMinutes"];function useIncreaseLpPositionCalldataQuery(_ref){var params=_ref.params,deadlineInMinutes=_ref.deadlineInMinutes,rest=(0,_objectWithoutProperties2.default)(_ref,_excluded);var queryKey=[_cache.ReactQueryCacheKey.TradingApi,_urls.uniswapUrls.tradingApiPaths.increaseLp,(0,_quoteRequestStableKey.tradingApiParamsKeyOrSkip)((0,_getTradeSettingsDeadline.omitTradeSettingsDeadlineForQueryKey)(params)),deadlineInMinutes!=null?deadlineInMinutes:'default-deadline'];return(0,_reactQuery.useQuery)(Object.assign({queryKey:queryKey,queryFn:function(){var _queryFn=(0,_asyncToGenerator2.default)(function*(){if(!params){throw{name:'Params are required'};}return yield(0,_TradingApiClient.increaseLpPosition)(Object.assign({},params,{deadline:(0,_getTradeSettingsDeadline.getTradeSettingsDeadline)(deadlineInMinutes)}));});function queryFn(){return _queryFn.apply(this,arguments);}return queryFn;}()},rest));}

/***/ }),

/***/ 820740:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   RS: () => (/* binding */ useCreatePositionDependentAmountFallback),
/* harmony export */   Vi: () => (/* binding */ useIncreasePositionDependentAmountFallback),
/* harmony export */   sV: () => (/* binding */ useUpdatedAmountsFromDependentAmount)
/* harmony export */ });
/* harmony import */ var _uniswap_sdk_core__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(100760);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(566112);
/* harmony import */ var types_position__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(677169);
/* harmony import */ var uniswap_src_data_apiClients_tradingApi_useCreateLpPositionCalldataQuery__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(709483);
/* harmony import */ var uniswap_src_data_apiClients_tradingApi_useIncreaseLpPositionCalldataQuery__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(669931);
/* harmony import */ var uniswap_src_features_transactions_hooks_useUSDCPrice__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(826003);
/* harmony import */ var utilities_src_time_time__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(87602);








function useIncreasePositionDependentAmountFallback(queryParams, isQueryEnabled) {
    var _queryParams, _data;
    const [hasErrorResponse, setHasErrorResponse] = (0,react__WEBPACK_IMPORTED_MODULE_1__.useState)(false);
    const { data, error } = (0,uniswap_src_data_apiClients_tradingApi_useIncreaseLpPositionCalldataQuery__WEBPACK_IMPORTED_MODULE_2__/* .useIncreaseLpPositionCalldataQuery */ .M)({
        params: {
            ...queryParams,
            simulateTransaction: false
        },
        refetchInterval: hasErrorResponse ? false : 5 * utilities_src_time_time__WEBPACK_IMPORTED_MODULE_3__.ONE_SECOND_MS,
        retry: false,
        enabled: isQueryEnabled && ((_queryParams = queryParams) === null || _queryParams === void 0 ? void 0 : _queryParams.simulateTransaction)
    });
    (0,react__WEBPACK_IMPORTED_MODULE_1__.useEffect)(()=>{
        setHasErrorResponse(!!error);
    }, [
        error,
        queryParams
    ]);
    return (_data = data) === null || _data === void 0 ? void 0 : _data.dependentAmount;
}
function useCreatePositionDependentAmountFallback(queryParams, isQueryEnabled) {
    var _queryParams, _data;
    const [hasErrorResponse, setHasErrorResponse] = (0,react__WEBPACK_IMPORTED_MODULE_1__.useState)(false);
    const { data, error } = (0,uniswap_src_data_apiClients_tradingApi_useCreateLpPositionCalldataQuery__WEBPACK_IMPORTED_MODULE_4__/* .useCreateLpPositionCalldataQuery */ .m)({
        params: {
            ...queryParams,
            simulateTransaction: false
        },
        refetchInterval: hasErrorResponse ? false : 5 * utilities_src_time_time__WEBPACK_IMPORTED_MODULE_3__.ONE_SECOND_MS,
        retry: false,
        enabled: isQueryEnabled && ((_queryParams = queryParams) === null || _queryParams === void 0 ? void 0 : _queryParams.simulateTransaction)
    });
    (0,react__WEBPACK_IMPORTED_MODULE_1__.useEffect)(()=>{
        setHasErrorResponse(!!error);
    }, [
        error,
        queryParams
    ]);
    return (_data = data) === null || _data === void 0 ? void 0 : _data.dependentAmount;
}
function useUpdatedAmountsFromDependentAmount({ token0, token1, dependentAmount, exactField, currencyAmounts, currencyAmountsUSDValue, formattedAmounts, deposit0Disabled, deposit1Disabled }) {
    const dependentAmount0 = dependentAmount && exactField === types_position__WEBPACK_IMPORTED_MODULE_5__/* .PositionField */ .R.TOKEN1 && token0 ? _uniswap_sdk_core__WEBPACK_IMPORTED_MODULE_0__.CurrencyAmount.fromRawAmount(token0, dependentAmount) : void 0;
    const dependentAmount0USDValue = (0,uniswap_src_features_transactions_hooks_useUSDCPrice__WEBPACK_IMPORTED_MODULE_6__.useUSDCValue)(dependentAmount0) ?? void 0;
    const dependentAmount1 = dependentAmount && exactField === types_position__WEBPACK_IMPORTED_MODULE_5__/* .PositionField */ .R.TOKEN0 && token1 ? _uniswap_sdk_core__WEBPACK_IMPORTED_MODULE_0__.CurrencyAmount.fromRawAmount(token1, dependentAmount) : void 0;
    const dependentAmount1USDValue = (0,uniswap_src_features_transactions_hooks_useUSDCPrice__WEBPACK_IMPORTED_MODULE_6__.useUSDCValue)(dependentAmount1) ?? void 0;
    return (0,react__WEBPACK_IMPORTED_MODULE_1__.useMemo)(()=>{
        if (dependentAmount0) {
            var _dependentAmount0, _formattedAmounts, _currencyAmounts;
            return {
                updatedFormattedAmounts: {
                    ...formattedAmounts,
                    TOKEN0: ((_dependentAmount0 = dependentAmount0) === null || _dependentAmount0 === void 0 ? void 0 : _dependentAmount0.toExact()) ?? ((_formattedAmounts = formattedAmounts) === null || _formattedAmounts === void 0 ? void 0 : _formattedAmounts.TOKEN0)
                },
                updatedUSDAmounts: {
                    ...currencyAmountsUSDValue,
                    TOKEN0: dependentAmount0USDValue
                },
                updatedCurrencyAmounts: {
                    ...currencyAmounts,
                    TOKEN0: dependentAmount0 ?? ((_currencyAmounts = currencyAmounts) === null || _currencyAmounts === void 0 ? void 0 : _currencyAmounts.TOKEN0)
                },
                updatedDeposit0Disabled: !dependentAmount0.greaterThan(0),
                updatedDeposit1Disabled: deposit1Disabled
            };
        } else if (dependentAmount1) {
            var _dependentAmount1, _formattedAmounts1, _currencyAmounts1;
            return {
                updatedFormattedAmounts: {
                    ...formattedAmounts,
                    TOKEN1: ((_dependentAmount1 = dependentAmount1) === null || _dependentAmount1 === void 0 ? void 0 : _dependentAmount1.toExact()) ?? ((_formattedAmounts1 = formattedAmounts) === null || _formattedAmounts1 === void 0 ? void 0 : _formattedAmounts1.TOKEN1)
                },
                updatedUSDAmounts: {
                    ...currencyAmountsUSDValue,
                    TOKEN1: dependentAmount1USDValue
                },
                updatedCurrencyAmounts: {
                    ...currencyAmounts,
                    TOKEN1: dependentAmount1 ?? ((_currencyAmounts1 = currencyAmounts) === null || _currencyAmounts1 === void 0 ? void 0 : _currencyAmounts1.TOKEN1)
                },
                updatedDeposit0Disabled: deposit0Disabled,
                updatedDeposit1Disabled: !dependentAmount1.greaterThan(0)
            };
        }
        return {
            updatedFormattedAmounts: formattedAmounts,
            updatedUSDAmounts: currencyAmountsUSDValue,
            updatedCurrencyAmounts: currencyAmounts,
            updatedDeposit0Disabled: deposit0Disabled,
            updatedDeposit1Disabled: deposit1Disabled
        };
    }, [
        dependentAmount0,
        dependentAmount0USDValue,
        dependentAmount1,
        dependentAmount1USDValue,
        currencyAmounts,
        currencyAmountsUSDValue,
        formattedAmounts,
        deposit0Disabled,
        deposit1Disabled
    ]);
}


/***/ }),

/***/ 48657:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";

// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  Vi: () => (/* binding */ useDepositInfo),
  y7: () => (/* binding */ useDerivedDepositInfo),
  Zb: () => (/* binding */ useDerivedPositionInfo),
  Jc: () => (/* binding */ useDerivedPriceRangeInfo),
  Ws: () => (/* binding */ useInitialPoolInputs),
  Cf: () => (/* binding */ useTokenBalanceWithBuffer)
});

// EXTERNAL MODULE: ../../node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(384250);
// EXTERNAL MODULE: ../../node_modules/@uniswap/client-pools/dist/pools/v1/types_pb.js
var types_pb = __webpack_require__(630699);
// EXTERNAL MODULE: ../../packages/sdk-core/src/index.ts
var src = __webpack_require__(100760);
// EXTERNAL MODULE: ./src/components/Liquidity/utils.tsx + 1 modules
var utils = __webpack_require__(643054);
// EXTERNAL MODULE: ./src/constants/misc.ts
var misc = __webpack_require__(377503);
// EXTERNAL MODULE: ./src/hooks/Tokens.ts
var Tokens = __webpack_require__(846608);
// EXTERNAL MODULE: ./src/hooks/useAccount.ts
var useAccount = __webpack_require__(359352);
// EXTERNAL MODULE: ../../node_modules/ethers/lib/utils.js
var lib_utils = __webpack_require__(462333);
// EXTERNAL MODULE: ../../node_modules/jsbi/dist/jsbi-umd.js
var jsbi_umd = __webpack_require__(660628);
var jsbi_umd_default = /*#__PURE__*/__webpack_require__.n(jsbi_umd);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/transactions/hooks/useUSDCPrice.ts
var useUSDCPrice = __webpack_require__(826003);
;// CONCATENATED MODULE: ./src/hooks/useIsPoolOutOfSync.ts





const WARNING_THRESHOLD = new src.Fraction(5, 100);
const DECIMAL_SCALAR = jsbi_umd_default().exponentiate(jsbi_umd_default().BigInt(10), jsbi_umd_default().BigInt(18));
function useMarketPrice(baseCurrency, quoteCurrency) {
    var _baseCurrency, _quoteCurrency;
    const baseCurrencyUSDPrice = (0,useUSDCPrice.useUSDCValue)(baseCurrency ? src.CurrencyAmount.fromRawAmount(baseCurrency, jsbi_umd_default().BigInt((0,lib_utils.parseUnits)("1", (_baseCurrency = baseCurrency) === null || _baseCurrency === void 0 ? void 0 : _baseCurrency.decimals))) : void 0);
    const quoteCurrencyUSDPrice = (0,useUSDCPrice.useUSDCValue)(quoteCurrency ? src.CurrencyAmount.fromRawAmount(quoteCurrency, jsbi_umd_default().BigInt((0,lib_utils.parseUnits)("1", (_quoteCurrency = quoteCurrency) === null || _quoteCurrency === void 0 ? void 0 : _quoteCurrency.decimals))) : void 0);
    if (!baseCurrencyUSDPrice || !quoteCurrencyUSDPrice) {
        return void 0;
    }
    const marketPrice = new src.Fraction(baseCurrencyUSDPrice.multiply(DECIMAL_SCALAR).toFixed(0), quoteCurrencyUSDPrice.multiply(DECIMAL_SCALAR).toFixed(0));
    return marketPrice;
}
function useIsPoolOutOfSync(poolPrice) {
    var _poolPrice, _poolPrice1, _poolPrice_baseCurrency;
    const marketPrice = useMarketPrice((_poolPrice = poolPrice) === null || _poolPrice === void 0 ? void 0 : _poolPrice.baseCurrency, (_poolPrice1 = poolPrice) === null || _poolPrice1 === void 0 ? void 0 : _poolPrice1.quoteCurrency);
    if (!poolPrice || !marketPrice) {
        return false;
    }
    const scaledMarketPrice = jsbi_umd_default().BigInt(marketPrice.multiply(DECIMAL_SCALAR).toFixed(0));
    const scaledPoolPrice = jsbi_umd_default().BigInt(poolPrice.quote(src.CurrencyAmount.fromRawAmount(poolPrice.baseCurrency, jsbi_umd_default().BigInt((0,lib_utils.parseUnits)("1", (_poolPrice_baseCurrency = poolPrice.baseCurrency) === null || _poolPrice_baseCurrency === void 0 ? void 0 : _poolPrice_baseCurrency.decimals)))).multiply(DECIMAL_SCALAR).toFixed(0));
    const difference = jsbi_umd_default().lessThan(scaledMarketPrice, scaledPoolPrice) ? jsbi_umd_default().subtract(scaledPoolPrice, scaledMarketPrice) : jsbi_umd_default().subtract(scaledMarketPrice, scaledPoolPrice);
    const divergence = new src.Fraction(difference, scaledMarketPrice);
    return divergence.greaterThan(WARNING_THRESHOLD);
}

// EXTERNAL MODULE: ./src/hooks/usePools.ts
var usePools = __webpack_require__(989804);
// EXTERNAL MODULE: ./src/hooks/useV2Pairs.ts
var useV2Pairs = __webpack_require__(307992);
// EXTERNAL MODULE: ./src/lib/utils/tryParseCurrencyAmount.ts
var tryParseCurrencyAmount = __webpack_require__(678225);
// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/CreatePositionContext.tsx
var CreatePositionContext = __webpack_require__(690011);
// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
// EXTERNAL MODULE: ./src/types/position.ts
var position = __webpack_require__(677169);
// EXTERNAL MODULE: ../../packages/uniswap/src/constants/misc.ts
var constants_misc = __webpack_require__(272756);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/transactions/swap/hooks/useTrade.ts
var useTrade = __webpack_require__(716662);
;// CONCATENATED MODULE: ./src/pages/Pool/Positions/create/hooks/useDefaultInitialPrice.ts







function useDefaultInitialPrice({ currencies, skip }) {
    const [price, setPrice] = (0,react.useState)();
    const currencyIn = currencies[position/* PositionField */.R.TOKEN0];
    const currencyOut = currencies[position/* PositionField */.R.TOKEN1];
    const amountSpecified = (0,react.useMemo)(()=>{
        if (!currencyIn) {
            return void 0;
        }
        return src.CurrencyAmount.fromRawAmount(currencyIn, jsbi_umd_default().BigInt(10 ** currencyIn.decimals));
    }, [
        currencyIn
    ]);
    const { trade, isLoading } = (0,useTrade.useTrade)({
        amountSpecified,
        otherCurrency: currencyOut,
        tradeType: src.TradeType.EXACT_INPUT,
        pollInterval: constants_misc.PollingInterval.Slow,
        skip: !amountSpecified || !currencyOut || !!price || skip
    });
    (0,react.useEffect)(()=>{
        setPrice(void 0);
    }, [
        currencyIn,
        currencyOut
    ]);
    (0,react.useEffect)(()=>{
        var _trade;
        if (((_trade = trade) === null || _trade === void 0 ? void 0 : _trade.outputAmount) && currencyIn && currencyOut) {
            setPrice(new src.Price(currencyIn, currencyOut, trade.inputAmount.quotient, trade.outputAmount.quotient));
        }
    }, [
        trade,
        currencyIn,
        currencyOut
    ]);
    return {
        isLoading,
        price
    };
}

// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/hooks/useNativeTokenPercentageBufferExperiment.ts
var useNativeTokenPercentageBufferExperiment = __webpack_require__(384153);
// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/utils.tsx
var create_utils = __webpack_require__(847291);
// EXTERNAL MODULE: ../../node_modules/react-i18next/dist/es/index.js + 15 modules
var es = __webpack_require__(439891);
// EXTERNAL MODULE: ./src/state/multichain/useMultichainContext.tsx
var useMultichainContext = __webpack_require__(256896);
// EXTERNAL MODULE: ./src/state/swap/hooks.tsx
var hooks = __webpack_require__(260744);
// EXTERNAL MODULE: ../../packages/uniswap/src/constants/tokens.ts
var tokens = __webpack_require__(167759);
// EXTERNAL MODULE: ../../packages/uniswap/src/contexts/UrlContext.tsx
var UrlContext = __webpack_require__(211336);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/rest/getPools.ts + 1 modules
var getPools = __webpack_require__(571543);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/rest/restE2eTrace.ts
var restE2eTrace = __webpack_require__(549138);
// EXTERNAL MODULE: ../../packages/utilities/src/e2e/restForensics.ts
var restForensics = __webpack_require__(767326);
;// CONCATENATED MODULE: ./src/pages/Pool/Positions/create/recordCreateV4PoolFromRestE2e.ts




let lastPoolFromRestKey = "";
function recordCreateV4PoolFromRestE2e(input) {
    var _input_restPool;
    const hasRestPool = Boolean(input.restPool);
    const poolId = (_input_restPool = input.restPool) === null || _input_restPool === void 0 ? void 0 : _input_restPool.poolId;
    const hasPoolId = Boolean(poolId);
    const hasSdkPool = Boolean(input.sdkPool);
    const key = `${poolId ?? ""}|${hasSdkPool}|${hasRestPool}`;
    if (key === lastPoolFromRestKey) {
        return;
    }
    lastPoolFromRestKey = key;
    let reason;
    if (!hasRestPool) {
        reason = "rest_pool_missing";
    } else if (!hasSdkPool) {
        var _input_restPool1, _input_restPool2, _input_restPool3, _input_restPool4;
        const missing = [];
        if (!((_input_restPool1 = input.restPool) === null || _input_restPool1 === void 0 ? void 0 : _input_restPool1.sqrtPriceX96)) {
            missing.push("sqrtPriceX96");
        }
        if (!((_input_restPool2 = input.restPool) === null || _input_restPool2 === void 0 ? void 0 : _input_restPool2.liquidity)) {
            missing.push("liquidity");
        }
        if (((_input_restPool3 = input.restPool) === null || _input_restPool3 === void 0 ? void 0 : _input_restPool3.tick) === void 0 || ((_input_restPool4 = input.restPool) === null || _input_restPool4 === void 0 ? void 0 : _input_restPool4.tick) === null) {
            missing.push("tick");
        }
        reason = missing.length > 0 ? `missing_fields:${missing.join(",")}` : "getPoolFromRest_undefined";
    }
    const context = (0,restForensics/* buildRestPoolFromRestE2eContext */.iw)({
        protocolVersion: types_pb/* ProtocolVersion */.Qe.V4,
        hasRestPool,
        hasPoolId,
        poolId,
        hasSdkPool,
        reason
    });
    if (hasSdkPool) {
        (0,restE2eTrace/* recordRestE2eDiagnostic */.Qm)("rest.poolFromRest.built", context);
        (0,restE2eTrace/* recordRestE2eTraceIssue */.XC)({
            severity: "warn",
            code: restForensics/* RestE2eIssueCode */.QM.PoolFromRestBuilt,
            message: "V4 SDK pool rebuilt from ListPools row",
            context
        });
    } else {
        (0,restE2eTrace/* recordRestE2eDiagnostic */.Qm)("rest.poolFromRest.failed", context);
        (0,restE2eTrace/* recordRestE2eTraceIssue */.XC)({
            severity: hasRestPool || hasPoolId ? "error" : "warn",
            code: restForensics/* RestE2eIssueCode */.QM.PoolFromRestFailed,
            message: reason ? `V4 SDK pool rebuild failed (${reason})` : "V4 SDK pool rebuild failed",
            context
        });
    }
    (0,restE2eTrace/* recordRestE2eTraceSpan */.wo)({
        name: "getPoolFromRest V4",
        op: "rest.pool_from_rest",
        durationMs: 0,
        data: context
    });
}

// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/hooks/useEnabledChains.ts + 1 modules
var useEnabledChains = __webpack_require__(974077);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/hooks/useSupportedChainId.ts
var useSupportedChainId = __webpack_require__(432623);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/gas/useMaxAmountSpend.ts
var useMaxAmountSpend = __webpack_require__(759748);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/gas/utils.ts
var gas_utils = __webpack_require__(172540);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/portfolio/api.ts
var api = __webpack_require__(940753);
// EXTERNAL MODULE: ../../packages/uniswap/src/utils/addresses.ts
var addresses = __webpack_require__(16899);
// EXTERNAL MODULE: ./src/utils/chainParams.ts
var chainParams = __webpack_require__(619887);
// EXTERNAL MODULE: ../../node_modules/viem/_esm/utils/address/isAddress.js
var isAddress = __webpack_require__(612399);
// EXTERNAL MODULE: ../../node_modules/viem/_esm/utils/address/getAddress.js
var getAddress = __webpack_require__(113118);
;// CONCATENATED MODULE: ./src/pages/Pool/Positions/create/hooks.tsx


































function useDerivedPositionInfo(state) {
    var _sortedCurrencies, _sortedCurrencies1, _state_hook, _poolData, _sortedTokens, _sortedTokens1, _sortedTokens2, _sortedTokens3, _v3Pool, _poolData1, _pool, _pool1, _pool2;
    const { chainId } = (0,useMultichainContext/* useMultichainContext */.m)();
    const { currencyInputs: { TOKEN0: token0Input, TOKEN1: token1Input }, protocolVersion } = state;
    const TOKEN0 = token0Input;
    const TOKEN1 = token1Input;
    const sortedCurrencies = (0,create_utils/* getSortedCurrenciesTuple */.ZX)(TOKEN0, TOKEN1);
    const validCurrencyInput = (0,create_utils/* validateCurrencyInput */.At)(sortedCurrencies);
    const sortedTokens = (0,create_utils/* getSortedCurrenciesTuple */.ZX)((0,create_utils/* getCurrencyWithWrap */.EE)(sortedCurrencies[0], protocolVersion), (0,create_utils/* getCurrencyWithWrap */.EE)(sortedCurrencies[1], protocolVersion));
    const poolsQueryEnabled = (0,create_utils/* poolEnabledProtocolVersion */.vS)(protocolVersion) && validCurrencyInput;
    const { data: poolData, isLoading: poolIsLoading, refetch: refetchPoolData } = (0,getPools/* useGetPoolsByTokens */.k)({
        fee: state.fee.feeAmount,
        chainId,
        protocolVersions: [
            protocolVersion
        ],
        token0: (0,create_utils/* getCurrencyAddressWithWrap */.I3)((_sortedCurrencies = sortedCurrencies) === null || _sortedCurrencies === void 0 ? void 0 : _sortedCurrencies[0], protocolVersion),
        token1: (0,create_utils/* getCurrencyAddressWithWrap */.I3)((_sortedCurrencies1 = sortedCurrencies) === null || _sortedCurrencies1 === void 0 ? void 0 : _sortedCurrencies1[1], protocolVersion),
        hooks: ((_state_hook = state.hook) === null || _state_hook === void 0 ? void 0 : _state_hook.toLowerCase()) ?? misc/* ZERO_ADDRESS */.r_
    }, poolsQueryEnabled);
    const pool = ((_poolData = poolData) === null || _poolData === void 0 ? void 0 : _poolData.pools) && poolData.pools.length > 0 ? poolData.pools[0] : void 0;
    const { pairsQueryEnabled } = (0,react.useMemo)(()=>{
        if (!(0,create_utils/* pairEnabledProtocolVersion */.zi)(protocolVersion)) {
            return {
                pairsQueryEnabled: false
            };
        }
        if (!(0,create_utils/* validateCurrencyInput */.At)(sortedTokens)) {
            return {
                pairsQueryEnabled: false
            };
        }
        return {
            pairsQueryEnabled: true
        };
    }, [
        protocolVersion,
        sortedTokens
    ]);
    const pairResult = (0,useV2Pairs/* useV2Pair */.Oo)((_sortedTokens = sortedTokens) === null || _sortedTokens === void 0 ? void 0 : _sortedTokens[0], (_sortedTokens1 = sortedTokens) === null || _sortedTokens1 === void 0 ? void 0 : _sortedTokens1[1]);
    const pairIsLoading = pairResult[0] === useV2Pairs/* PairState */._G.LOADING;
    const pair = pairsQueryEnabled ? pairResult[1] || void 0 : void 0;
    const v3PoolResult = (0,usePools/* usePool */.AI)((_sortedTokens2 = sortedTokens) === null || _sortedTokens2 === void 0 ? void 0 : _sortedTokens2[0], (_sortedTokens3 = sortedTokens) === null || _sortedTokens3 === void 0 ? void 0 : _sortedTokens3[1], state.fee.feeAmount);
    const v3Pool = protocolVersion === types_pb/* ProtocolVersion */.Qe.V3 ? v3PoolResult[1] ?? void 0 : void 0;
    const v3Price = (_v3Pool = v3Pool) === null || _v3Pool === void 0 ? void 0 : _v3Pool.token0Price;
    const { v4Pool, v4Price } = (0,react.useMemo)(()=>{
        var _sortedCurrencies, _sortedCurrencies1, _pool_hooks, _pool, _v4Pool2;
        const v4Pool2 = protocolVersion === types_pb/* ProtocolVersion */.Qe.V4 ? (0,utils/* getPoolFromRest */.tg)({
            pool,
            token0: (_sortedCurrencies = sortedCurrencies) === null || _sortedCurrencies === void 0 ? void 0 : _sortedCurrencies[0],
            token1: (_sortedCurrencies1 = sortedCurrencies) === null || _sortedCurrencies1 === void 0 ? void 0 : _sortedCurrencies1[1],
            protocolVersion,
            hooks: ((_pool = pool) === null || _pool === void 0 ? void 0 : (_pool_hooks = _pool.hooks) === null || _pool_hooks === void 0 ? void 0 : _pool_hooks.address) || ""
        }) : void 0;
        return {
            v4Pool: v4Pool2,
            v4Price: (_v4Pool2 = v4Pool2) === null || _v4Pool2 === void 0 ? void 0 : _v4Pool2.token0Price
        };
    }, [
        pool,
        protocolVersion,
        sortedCurrencies
    ]);
    (0,react.useEffect)(()=>{
        if (protocolVersion !== types_pb/* ProtocolVersion */.Qe.V4) {
            return;
        }
        recordCreateV4PoolFromRestE2e({
            restPool: pool,
            sdkPool: v4Pool
        });
    }, [
        pool,
        protocolVersion,
        v4Pool
    ]);
    const isPoolOutOfSync = useIsPoolOutOfSync(v4Price || v3Price);
    const creatingPoolOrPair = (0,react.useMemo)(()=>{
        var _poolData;
        if (protocolVersion === types_pb/* ProtocolVersion */.Qe.UNSPECIFIED) {
            return false;
        }
        if (protocolVersion === types_pb/* ProtocolVersion */.Qe.V2) {
            return pairResult[0] === useV2Pairs/* PairState */._G.NOT_EXISTS;
        }
        if (protocolVersion === types_pb/* ProtocolVersion */.Qe.V3) {
            return v3PoolResult[0] === usePools/* PoolState */.tK.NOT_EXISTS;
        }
        return ((_poolData = poolData) === null || _poolData === void 0 ? void 0 : _poolData.pools) && poolData.pools.length === 0;
    }, [
        protocolVersion,
        (_poolData1 = poolData) === null || _poolData1 === void 0 ? void 0 : _poolData1.pools,
        pairResult,
        v3PoolResult
    ]);
    const { price: defaultInitialPrice, isLoading: isDefaultInitialPriceLoading } = useDefaultInitialPrice({
        currencies: state.currencyInputs,
        // V2 create flow doesn't show the liquidity range chart so we always want
        // to get the default initial price for DisplayCurrentPrice in deposit step
        skip: !creatingPoolOrPair && ((_pool = pool) === null || _pool === void 0 ? void 0 : _pool.protocolVersion) === types_pb/* ProtocolVersion */.Qe.V2
    });
    return (0,react.useMemo)(()=>{
        var _pool, _pool1;
        const currencies = [
            TOKEN0,
            TOKEN1
        ];
        if (protocolVersion === types_pb/* ProtocolVersion */.Qe.UNSPECIFIED) {
            return {
                currencies,
                protocolVersion: types_pb/* ProtocolVersion */.Qe.V4,
                isPoolOutOfSync: false,
                defaultInitialPrice,
                isDefaultInitialPriceLoading,
                refetchPoolData: ()=>void 0
            };
        }
        if (protocolVersion === types_pb/* ProtocolVersion */.Qe.V2) {
            return {
                currencies,
                protocolVersion,
                pair,
                creatingPoolOrPair,
                poolOrPairLoading: pairIsLoading,
                isPoolOutOfSync,
                defaultInitialPrice,
                isDefaultInitialPriceLoading,
                refetchPoolData
            };
        }
        if (protocolVersion === types_pb/* ProtocolVersion */.Qe.V3) {
            var _pool2;
            return {
                currencies,
                protocolVersion,
                pool: v3Pool,
                creatingPoolOrPair,
                poolOrPairLoading: poolIsLoading,
                isPoolOutOfSync,
                poolId: (_pool2 = pool) === null || _pool2 === void 0 ? void 0 : _pool2.poolId,
                defaultInitialPrice,
                isDefaultInitialPriceLoading,
                refetchPoolData
            };
        }
        return {
            currencies,
            protocolVersion,
            // V4
            pool: v4Pool,
            creatingPoolOrPair,
            poolOrPairLoading: poolIsLoading,
            isPoolOutOfSync,
            poolId: (_pool = pool) === null || _pool === void 0 ? void 0 : _pool.poolId,
            boostedApr: (_pool1 = pool) === null || _pool1 === void 0 ? void 0 : _pool1.boostedApr,
            defaultInitialPrice,
            isDefaultInitialPriceLoading,
            refetchPoolData
        };
    }, [
        TOKEN0,
        TOKEN1,
        protocolVersion,
        v4Pool,
        creatingPoolOrPair,
        poolIsLoading,
        isPoolOutOfSync,
        (_pool1 = pool) === null || _pool1 === void 0 ? void 0 : _pool1.poolId,
        pair,
        pairIsLoading,
        defaultInitialPrice,
        isDefaultInitialPriceLoading,
        v3Pool,
        refetchPoolData,
        (_pool2 = pool) === null || _pool2 === void 0 ? void 0 : _pool2.boostedApr
    ]);
}
function useDerivedPriceRangeInfo(state) {
    const { positionState, derivedPositionInfo } = (0,CreatePositionContext/* useCreatePositionContext */.kU)();
    const priceRangeInfo = (0,react.useMemo)(()=>{
        if (derivedPositionInfo.protocolVersion === types_pb/* ProtocolVersion */.Qe.V2) {
            return (0,create_utils/* getV2PriceRangeInfo */.St)({
                state,
                derivedPositionInfo
            });
        }
        if (derivedPositionInfo.protocolVersion === types_pb/* ProtocolVersion */.Qe.V3) {
            return (0,create_utils/* getV3PriceRangeInfo */.Pw)({
                state,
                positionState,
                derivedPositionInfo
            });
        }
        return (0,create_utils/* getV4PriceRangeInfo */.Ym)({
            state,
            positionState,
            derivedPositionInfo
        });
    }, [
        derivedPositionInfo,
        state,
        positionState
    ]);
    return priceRangeInfo;
}
function useDerivedDepositInfo(state) {
    const account = (0,useAccount/* useAccount */.m)();
    const { derivedPositionInfo } = (0,CreatePositionContext/* useCreatePositionContext */.kU)();
    const { derivedPriceRangeInfo } = (0,CreatePositionContext/* usePriceRangeContext */.$s)();
    const { exactAmounts, exactField } = state;
    const { protocolVersion } = derivedPriceRangeInfo;
    const depositInfoProps = (0,react.useMemo)(()=>{
        var _derivedPriceRangeInfo_ticks, _derivedPriceRangeInfo_ticks1;
        if (protocolVersion === types_pb/* ProtocolVersion */.Qe.V2) {
            return {
                protocolVersion,
                pair: (0,create_utils/* getPairFromPositionStateAndRangeState */.vz)({
                    derivedPositionInfo,
                    derivedPriceRangeInfo
                }),
                address: account.address,
                token0: derivedPositionInfo.currencies[0],
                token1: derivedPositionInfo.currencies[1],
                exactField,
                exactAmounts
            };
        }
        const tickLower = (_derivedPriceRangeInfo_ticks = derivedPriceRangeInfo.ticks) === null || _derivedPriceRangeInfo_ticks === void 0 ? void 0 : _derivedPriceRangeInfo_ticks[0];
        const tickUpper = (_derivedPriceRangeInfo_ticks1 = derivedPriceRangeInfo.ticks) === null || _derivedPriceRangeInfo_ticks1 === void 0 ? void 0 : _derivedPriceRangeInfo_ticks1[1];
        const { invalidRange, outOfRange, deposit0Disabled, deposit1Disabled } = derivedPriceRangeInfo;
        if (protocolVersion === types_pb/* ProtocolVersion */.Qe.V3) {
            return {
                protocolVersion,
                pool: (0,create_utils/* getPoolFromPositionStateAndRangeState */.Xb)({
                    derivedPositionInfo,
                    derivedPriceRangeInfo
                }),
                address: account.address,
                tickLower,
                tickUpper,
                token0: derivedPositionInfo.currencies[0],
                token1: derivedPositionInfo.currencies[1],
                exactField,
                exactAmounts,
                skipDependentAmount: outOfRange || invalidRange,
                deposit0Disabled,
                deposit1Disabled
            };
        }
        return {
            protocolVersion,
            pool: (0,create_utils/* getPoolFromPositionStateAndRangeState */.Xb)({
                derivedPositionInfo,
                derivedPriceRangeInfo
            }),
            address: account.address,
            tickLower,
            tickUpper,
            token0: derivedPositionInfo.currencies[0],
            token1: derivedPositionInfo.currencies[1],
            exactField,
            exactAmounts,
            skipDependentAmount: outOfRange || invalidRange,
            deposit0Disabled,
            deposit1Disabled
        };
    }, [
        account.address,
        derivedPositionInfo,
        derivedPriceRangeInfo,
        exactAmounts,
        exactField,
        protocolVersion
    ]);
    return useDepositInfo(depositInfoProps);
}
function useTokenBalanceWithBuffer(currencyBalance, bufferPercentage) {
    return (0,react.useMemo)(()=>{
        if (!currencyBalance) {
            return void 0;
        }
        return (0,gas_utils.applyNativeTokenPercentageBuffer)(currencyBalance, bufferPercentage);
    }, [
        currencyBalance,
        bufferPercentage
    ]);
}
function useDepositInfo(state) {
    var _token0, _token1;
    const account = (0,useAccount/* useAccount */.m)();
    const bufferPercentage = (0,useNativeTokenPercentageBufferExperiment/* useNativeTokenPercentageBufferExperiment */.J)();
    const { protocolVersion, address, token0, token1, exactField, exactAmounts, deposit0Disabled, deposit1Disabled } = state;
    const validatedAddress = address && (0,isAddress/* isAddress */.U)(address) ? (0,getAddress/* getAddress */.K)(address) : void 0;
    const { balance: token0Balance } = (0,api.useOnChainCurrencyBalance)(token0, validatedAddress);
    const { balance: token1Balance } = (0,api.useOnChainCurrencyBalance)(token1, validatedAddress);
    const token0BalanceWithBuffer = useTokenBalanceWithBuffer(token0Balance, bufferPercentage);
    const token1BalanceWithBuffer = useTokenBalanceWithBuffer(token1Balance, bufferPercentage);
    const token0MaxAmount = (0,useMaxAmountSpend.useMaxAmountSpend)({
        currencyAmount: token0BalanceWithBuffer
    });
    const token1MaxAmount = (0,useMaxAmountSpend.useMaxAmountSpend)({
        currencyAmount: token1BalanceWithBuffer
    });
    const [independentToken, dependentToken] = exactField === position/* PositionField */.R.TOKEN0 ? [
        token0,
        token1
    ] : [
        token1,
        token0
    ];
    const independentAmount = (0,tryParseCurrencyAmount/* default */.Z)(exactAmounts[exactField], independentToken);
    const otherAmount = (0,tryParseCurrencyAmount/* default */.Z)(exactAmounts[exactField === position/* PositionField */.R.TOKEN0 ? position/* PositionField */.R.TOKEN1 : position/* PositionField */.R.TOKEN0], dependentToken);
    const dependentAmount = (0,react.useMemo)(()=>{
        const shouldSkip = state.skipDependentAmount || protocolVersion === types_pb/* ProtocolVersion */.Qe.UNSPECIFIED;
        if (shouldSkip) {
            return dependentToken && src.CurrencyAmount.fromRawAmount(dependentToken, 0);
        }
        if (protocolVersion === types_pb/* ProtocolVersion */.Qe.V2) {
            return (0,create_utils/* getDependentAmountFromV2Pair */.vX)({
                independentAmount,
                otherAmount,
                pair: state.pair,
                exactField,
                token0,
                token1,
                dependentToken
            });
        }
        const { tickLower, tickUpper } = state;
        if (tickLower === void 0 || tickUpper === void 0 || !state.pool || !independentAmount) {
            return void 0;
        }
        const dependentTokenAmount = protocolVersion === types_pb/* ProtocolVersion */.Qe.V3 ? (0,create_utils/* getDependentAmountFromV3Position */.XN)({
            independentAmount,
            pool: state.pool,
            tickLower,
            tickUpper
        }) : (0,create_utils/* getDependentAmountFromV4Position */.gz)({
            independentAmount,
            pool: state.pool,
            tickLower,
            tickUpper
        });
        return dependentToken && src.CurrencyAmount.fromRawAmount(dependentToken, dependentTokenAmount.quotient);
    }, [
        state,
        protocolVersion,
        independentAmount,
        otherAmount,
        dependentToken,
        exactField,
        token0,
        token1
    ]);
    const independentTokenUSDValue = (0,useUSDCPrice.useUSDCValue)(independentAmount) || void 0;
    const dependentTokenUSDValue = (0,useUSDCPrice.useUSDCValue)(dependentAmount) || void 0;
    const dependentField = exactField === position/* PositionField */.R.TOKEN0 ? position/* PositionField */.R.TOKEN1 : position/* PositionField */.R.TOKEN0;
    const parsedAmounts = (0,react.useMemo)(()=>{
        return {
            [position/* PositionField */.R.TOKEN0]: exactField === position/* PositionField */.R.TOKEN0 ? independentAmount : dependentAmount,
            [position/* PositionField */.R.TOKEN1]: exactField === position/* PositionField */.R.TOKEN0 ? dependentAmount : independentAmount
        };
    }, [
        dependentAmount,
        independentAmount,
        exactField
    ]);
    const { [position/* PositionField */.R.TOKEN0]: currency0Amount, [position/* PositionField */.R.TOKEN1]: currency1Amount } = parsedAmounts;
    const { t } = (0,es.useTranslation)();
    const error = (0,react.useMemo)(()=>{
        var _token0MaxAmount, _token1MaxAmount;
        if (!account.isConnected) {
            return t("common.connectWallet.button");
        }
        if (!parsedAmounts[position/* PositionField */.R.TOKEN0] && !deposit0Disabled || !parsedAmounts[position/* PositionField */.R.TOKEN1] && !deposit1Disabled) {
            return t("common.noAmount.error");
        }
        const insufficientToken0Balance = currency0Amount && ((_token0MaxAmount = token0MaxAmount) === null || _token0MaxAmount === void 0 ? void 0 : _token0MaxAmount.lessThan(currency0Amount));
        const insufficientToken1Balance = currency1Amount && ((_token1MaxAmount = token1MaxAmount) === null || _token1MaxAmount === void 0 ? void 0 : _token1MaxAmount.lessThan(currency1Amount));
        if (insufficientToken0Balance && insufficientToken1Balance) {
            return /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                i18nKey: "common.insufficientBalance.error"
            });
        }
        if (insufficientToken0Balance) {
            var _token0;
            return /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                i18nKey: "common.insufficientTokenBalance.error",
                values: {
                    tokenSymbol: (_token0 = token0) === null || _token0 === void 0 ? void 0 : _token0.symbol
                }
            });
        }
        if (insufficientToken1Balance) {
            var _token1;
            return /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                i18nKey: "common.insufficientTokenBalance.error",
                values: {
                    tokenSymbol: (_token1 = token1) === null || _token1 === void 0 ? void 0 : _token1.symbol
                }
            });
        }
        return void 0;
    }, [
        account.isConnected,
        parsedAmounts,
        deposit0Disabled,
        deposit1Disabled,
        currency0Amount,
        token0MaxAmount,
        currency1Amount,
        token1MaxAmount,
        t,
        (_token0 = token0) === null || _token0 === void 0 ? void 0 : _token0.symbol,
        (_token1 = token1) === null || _token1 === void 0 ? void 0 : _token1.symbol
    ]);
    return (0,react.useMemo)(()=>{
        var _dependentAmount;
        return {
            currencyBalances: {
                [position/* PositionField */.R.TOKEN0]: token0Balance,
                [position/* PositionField */.R.TOKEN1]: token1Balance
            },
            formattedAmounts: {
                [exactField]: exactAmounts[exactField],
                [dependentField]: (_dependentAmount = dependentAmount) === null || _dependentAmount === void 0 ? void 0 : _dependentAmount.toExact()
            },
            currencyAmounts: {
                [exactField]: independentAmount,
                [dependentField]: dependentAmount
            },
            currencyAmountsUSDValue: {
                [exactField]: independentTokenUSDValue,
                [dependentField]: dependentTokenUSDValue
            },
            error
        };
    }, [
        token0Balance,
        token1Balance,
        exactField,
        exactAmounts,
        dependentField,
        dependentAmount,
        independentAmount,
        independentTokenUSDValue,
        dependentTokenUSDValue,
        error
    ]);
}
function getParsedHookAddrParam(params) {
    var _params;
    const hookAddr = (_params = params) === null || _params === void 0 ? void 0 : _params.hook;
    if (!hookAddr || typeof hookAddr !== "string") {
        return void 0;
    }
    const validAddress = (0,addresses.getValidAddress)(hookAddr, true, false);
    return validAddress || void 0;
}
function useInitialPoolInputs() {
    const { defaultChainId } = (0,useEnabledChains.useEnabledChains)();
    const defaultInitialToken = (0,tokens.nativeOnChain)(defaultChainId);
    const { useParsedQueryString } = (0,UrlContext.useUrlContext)();
    const parsedQs = useParsedQueryString();
    const hookAddress = getParsedHookAddrParam(parsedQs);
    const parsedChainId = (0,chainParams/* getParsedChainId */.O3)(parsedQs);
    const supportedChainId = (0,useSupportedChainId.useSupportedChainId)(parsedChainId) ?? defaultChainId;
    const { currencyAddressA, currencyAddressB } = (0,react.useMemo)(()=>{
        var _WRAPPED_NATIVE_CURRENCY_supportedChainId, _WRAPPED_NATIVE_CURRENCY_supportedChainId1;
        const currencyAddressA2 = (0,hooks/* parseCurrencyFromURLParameter */.jz)(parsedQs.currencyA ?? parsedQs.currencya);
        const parsedCurrencyAddressB = (0,hooks/* parseCurrencyFromURLParameter */.jz)(parsedQs.currencyB ?? parsedQs.currencyb);
        const currencyAddressB2 = parsedCurrencyAddressB === currencyAddressA2 ? void 0 : parsedCurrencyAddressB;
        const isETHOrWETHA = (0,Tokens/* checkIsNative */.BU)(currencyAddressA2) || currencyAddressA2 === ((_WRAPPED_NATIVE_CURRENCY_supportedChainId = tokens.WRAPPED_NATIVE_CURRENCY[supportedChainId]) === null || _WRAPPED_NATIVE_CURRENCY_supportedChainId === void 0 ? void 0 : _WRAPPED_NATIVE_CURRENCY_supportedChainId.address);
        const isETHOrWETHB = (0,Tokens/* checkIsNative */.BU)(currencyAddressB2) || currencyAddressB2 === ((_WRAPPED_NATIVE_CURRENCY_supportedChainId1 = tokens.WRAPPED_NATIVE_CURRENCY[supportedChainId]) === null || _WRAPPED_NATIVE_CURRENCY_supportedChainId1 === void 0 ? void 0 : _WRAPPED_NATIVE_CURRENCY_supportedChainId1.address);
        return {
            currencyAddressA: currencyAddressA2,
            currencyAddressB: currencyAddressB2 && !(isETHOrWETHA && isETHOrWETHB) ? currencyAddressB2 : void 0
        };
    }, [
        parsedQs.currencyA,
        parsedQs.currencyB,
        parsedQs.currencya,
        parsedQs.currencyb,
        supportedChainId
    ]);
    const currencyA = (0,Tokens/* useCurrency */.U8)(currencyAddressA, supportedChainId);
    const currencyB = (0,Tokens/* useCurrency */.U8)(currencyAddressB, supportedChainId);
    return (0,react.useMemo)(()=>{
        return {
            [position/* PositionField */.R.TOKEN0]: currencyA ?? currencyB ?? defaultInitialToken,
            [position/* PositionField */.R.TOKEN1]: currencyA && currencyB ? currencyB : void 0,
            hook: hookAddress
        };
    }, [
        currencyA,
        currencyB,
        hookAddress,
        defaultInitialToken
    ]);
}


/***/ }),

/***/ 81296:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   F: () => (/* binding */ useLPSlippageValue)
/* harmony export */ });
/* harmony import */ var _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(630699);
/* harmony import */ var uniswap_src_features_gating_configs__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(721910);
/* harmony import */ var uniswap_src_features_gating_hooks__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(807182);





function useLPSlippageValue(version, currencyA, currencyB) {
    var _currencyA, _currencyB;
    const defaultSlippage = (0,uniswap_src_features_gating_hooks__WEBPACK_IMPORTED_MODULE_1__.useDynamicConfigValue)(uniswap_src_features_gating_configs__WEBPACK_IMPORTED_MODULE_2__.DynamicConfigs.LPConfig, uniswap_src_features_gating_configs__WEBPACK_IMPORTED_MODULE_2__.LPConfigKey.DefaultSlippage, 2.5);
    const v4SlippageOverride = (0,uniswap_src_features_gating_hooks__WEBPACK_IMPORTED_MODULE_1__.useDynamicConfigValue)(uniswap_src_features_gating_configs__WEBPACK_IMPORTED_MODULE_2__.DynamicConfigs.LPConfig, uniswap_src_features_gating_configs__WEBPACK_IMPORTED_MODULE_2__.LPConfigKey.V4SlippageOverride, 0.05);
    const isNativePool = ((_currencyA = currencyA) === null || _currencyA === void 0 ? void 0 : _currencyA.isNative) || ((_currencyB = currencyB) === null || _currencyB === void 0 ? void 0 : _currencyB.isNative);
    if (version === _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_0__/* .ProtocolVersion */ .Qe.V4 && isNativePool) {
        return v4SlippageOverride;
    }
    return defaultSlippage;
}


/***/ }),

/***/ 384153:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   J: () => (/* binding */ useNativeTokenPercentageBufferExperiment)
/* harmony export */ });
/* harmony import */ var uniswap_src_features_gating_experiments__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(609858);
/* harmony import */ var uniswap_src_features_gating_hooks__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(807182);



function useNativeTokenPercentageBufferExperiment() {
    const bufferSize = (0,uniswap_src_features_gating_hooks__WEBPACK_IMPORTED_MODULE_0__.useExperimentValue)(uniswap_src_features_gating_experiments__WEBPACK_IMPORTED_MODULE_1__.Experiments.NativeTokenPercentageBuffer, uniswap_src_features_gating_experiments__WEBPACK_IMPORTED_MODULE_1__.NativeTokenPercentageBufferProperties.BufferSize, 1);
    return bufferSize;
}


/***/ })

}]);