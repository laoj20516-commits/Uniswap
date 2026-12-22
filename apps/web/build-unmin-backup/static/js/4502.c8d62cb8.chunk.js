(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[4502],{

/***/ 5815:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

var __webpack_unused_export__;
var _interopRequireDefault=__webpack_require__(704638);__webpack_unused_export__ = ({value:true});exports.F=useCheckLpApprovalQuery;var _asyncToGenerator2=_interopRequireDefault(__webpack_require__(679283));var _objectWithoutProperties2=_interopRequireDefault(__webpack_require__(670692));var _reactQuery=__webpack_require__(797309);var _urls=__webpack_require__(796058);var _TradingApiClient=__webpack_require__(152119);var _quoteRequestStableKey=__webpack_require__(552396);var _cache=__webpack_require__(685236);var _excluded=["params","headers"];function useCheckLpApprovalQuery(_ref){var params=_ref.params,headers=_ref.headers,rest=(0,_objectWithoutProperties2.default)(_ref,_excluded);var queryKey=[_cache.ReactQueryCacheKey.TradingApi,_urls.uniswapUrls.tradingApiPaths.lpApproval,(0,_quoteRequestStableKey.tradingApiParamsKeyOrSkip)(params)];return(0,_reactQuery.useQuery)(Object.assign({queryKey:queryKey,queryFn:function(){var _queryFn=(0,_asyncToGenerator2.default)(function*(){if(!params){throw{name:'Params are required'};}return yield(0,_TradingApiClient.checkLpApproval)(params,headers);});function queryFn(){return _queryFn.apply(this,arguments);}return queryFn;}()},rest));}

/***/ }),

/***/ 843471:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

var __webpack_unused_export__;
var _interopRequireDefault=__webpack_require__(704638);__webpack_unused_export__ = ({value:true});exports.E=useDecreaseLpPositionCalldataQuery;var _asyncToGenerator2=_interopRequireDefault(__webpack_require__(679283));var _objectWithoutProperties2=_interopRequireDefault(__webpack_require__(670692));var _reactQuery=__webpack_require__(797309);var _urls=__webpack_require__(796058);var _TradingApiClient=__webpack_require__(152119);var _quoteRequestStableKey=__webpack_require__(552396);var _getTradeSettingsDeadline=__webpack_require__(45533);var _cache=__webpack_require__(685236);var _excluded=["params","deadlineInMinutes"];function useDecreaseLpPositionCalldataQuery(_ref){var params=_ref.params,deadlineInMinutes=_ref.deadlineInMinutes,rest=(0,_objectWithoutProperties2.default)(_ref,_excluded);var queryKey=[_cache.ReactQueryCacheKey.TradingApi,_urls.uniswapUrls.tradingApiPaths.decreaseLp,(0,_quoteRequestStableKey.tradingApiParamsKeyOrSkip)((0,_getTradeSettingsDeadline.omitTradeSettingsDeadlineForQueryKey)(params)),deadlineInMinutes!=null?deadlineInMinutes:'default-deadline'];return(0,_reactQuery.useQuery)(Object.assign({queryKey:queryKey,queryFn:function(){var _queryFn=(0,_asyncToGenerator2.default)(function*(){if(!params){throw{name:'Params are required'};}return yield(0,_TradingApiClient.decreaseLpPosition)(Object.assign({},params,{deadline:(0,_getTradeSettingsDeadline.getTradeSettingsDeadline)(deadlineInMinutes)}));});function queryFn(){return _queryFn.apply(this,arguments);}return queryFn;}()},rest));}

/***/ }),

/***/ 169961:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 145976:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 110876:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   Y: () => (/* binding */ StyledPercentInput)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var components_formFieldIdentity__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(838855);
/* harmony import */ var components_NumericalInput__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(874234);
/* harmony import */ var pages_Swap_common_shared__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(59900);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(566112);
/* harmony import */ var styled_components__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(497596);
/* harmony import */ var uniswap_src_features_language_hooks__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(547581);








const PercentInput = /*#__PURE__*/ (0,react__WEBPACK_IMPORTED_MODULE_1__.forwardRef)(({ value, onUserInput, placeholder, testId, maxDecimals = 2, ...rest }, ref)=>{
    const inputRegexStr = `^\\d*(\\.\\d{0,${maxDecimals}})?$`;
    const noDecimalRegexStr = "^\\d*$";
    const inputRegex = RegExp(inputRegexStr);
    const noDecimalRegex = RegExp(noDecimalRegexStr);
    const locale = (0,uniswap_src_features_language_hooks__WEBPACK_IMPORTED_MODULE_2__.useCurrentLocale)();
    const { id: idFromRest, name: nameFromRest, ...restWithoutIdName } = rest;
    const enforcer = (nextUserInput)=>{
        const sanitizedInput = nextUserInput.replace(/,/g, ".");
        if (sanitizedInput === "" || (maxDecimals <= 0 ? noDecimalRegex : inputRegex).test(sanitizedInput)) {
            onUserInput(sanitizedInput);
        }
    };
    const formatValueWithLocale = (value2)=>{
        const [searchValue, replaceValue] = (0,components_NumericalInput__WEBPACK_IMPORTED_MODULE_3__/* .localeUsesComma */ .Cb)(locale) ? [
            /\./g,
            ","
        ] : [
            /,/g,
            "."
        ];
        return value2.toString().replace(searchValue, replaceValue);
    };
    const valueFormattedWithLocale = formatValueWithLocale(value);
    const { id: fieldId, name: fieldName } = (0,components_formFieldIdentity__WEBPACK_IMPORTED_MODULE_4__.resolveFormFieldIdentity)({
        id: idFromRest,
        name: nameFromRest,
        testId,
        fallbackId: components_formFieldIdentity__WEBPACK_IMPORTED_MODULE_4__.DEFAULT_PERCENT_FIELD_ID
    });
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_NumericalInput__WEBPACK_IMPORTED_MODULE_3__/* .StyledInput */ .Fy, {
        minLength: 1,
        maxLength: maxDecimals + 2,
        ...restWithoutIdName,
        ref: ref,
        id: fieldId,
        name: fieldName,
        value: valueFormattedWithLocale,
        "data-testid": testId,
        onChange: (event)=>{
            enforcer(event.target.value);
        },
        inputMode: "numeric",
        autoComplete: "off",
        autoCorrect: "off",
        type: "text",
        pattern: maxDecimals <= 0 ? noDecimalRegexStr : inputRegexStr,
        placeholder: placeholder || "0",
        spellCheck: "false"
    });
});
PercentInput.displayName = "Input";
const MemoizedInput = /*#__PURE__*/ react__WEBPACK_IMPORTED_MODULE_1__.memo(PercentInput);
const StyledPercentInput = (0,styled_components__WEBPACK_IMPORTED_MODULE_5__/* ["default"] */ .ZP)(MemoizedInput).withConfig({
    displayName: "D:\\my-uniswap-interface-main\\apps\\web\\src\\components\\PercentInput__StyledPercentInput",
    componentId: "sc-e9522fb3-0"
})`
  max-height: 84px;
  max-width: 100%;
  width: ${({ $width })=>`${$width ?? 43}px`}; // this value is from the size of a 0 which is the default value
  ${pages_Swap_common_shared__WEBPACK_IMPORTED_MODULE_6__/* .NumericalInputFontStyle */ .Wm}

  ::placeholder {
    opacity: 1;
  }
`;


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

/***/ 697617:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
// ESM COMPAT FLAG
__webpack_require__.r(__webpack_exports__);

// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  RemoveLiquidityModal: () => (/* binding */ RemoveLiquidityModal)
});

// EXTERNAL MODULE: ../../node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(384250);
// EXTERNAL MODULE: ./src/components/Liquidity/LiquidityModalHeader.tsx
var LiquidityModalHeader = __webpack_require__(574438);
// EXTERNAL MODULE: ./src/components/Liquidity/hooks.ts + 2 modules
var hooks = __webpack_require__(575171);
// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
;// CONCATENATED MODULE: ./src/components/RemoveLiquidity/RemoveLiquidityModalContext.tsx




var DecreaseLiquidityStep = /* @__PURE__ */ ((DecreaseLiquidityStep2)=>{
    DecreaseLiquidityStep2[DecreaseLiquidityStep2["Input"] = 0] = "Input";
    DecreaseLiquidityStep2[DecreaseLiquidityStep2["Review"] = 1] = "Review";
    return DecreaseLiquidityStep2;
})(DecreaseLiquidityStep || {});
const RemoveLiquidityModalContext = /*#__PURE__*/ (0,react.createContext)({
    step: 0 /* Input */ ,
    setStep: ()=>null,
    percent: "",
    setPercent: ()=>null,
    percentInvalid: true,
    unwrapNativeCurrency: true,
    setUnwrapNativeCurrency: ()=>null,
    currentTransactionStep: void 0,
    setCurrentTransactionStep: ()=>null
});
function RemoveLiquidityModalContextProvider({ children }) {
    const [step, setStep] = (0,react.useState)(0 /* Input */ );
    const [unwrapNativeCurrency, setUnwrapNativeCurrency] = (0,react.useState)(true);
    const [percent, setPercent] = (0,react.useState)("");
    const [currentTransactionStep, setCurrentTransactionStep] = (0,react.useState)();
    const positionInfo = (0,hooks/* useModalLiquidityInitialState */.i4)();
    const percentInvalid = percent === "0" || percent === "" || !percent;
    const ctx = (0,react.useMemo)(()=>({
            percent,
            setPercent,
            step,
            setStep,
            positionInfo,
            percentInvalid,
            unwrapNativeCurrency,
            setUnwrapNativeCurrency,
            currentTransactionStep,
            setCurrentTransactionStep
        }), [
        percent,
        step,
        positionInfo,
        percentInvalid,
        unwrapNativeCurrency,
        setUnwrapNativeCurrency,
        currentTransactionStep
    ]);
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(RemoveLiquidityModalContext.Provider, {
        value: ctx,
        children: children
    });
}
function useRemoveLiquidityModalContext() {
    const removeModalContext = (0,react.useContext)(RemoveLiquidityModalContext);
    if (removeModalContext === void 0) {
        throw new Error("`useRemoveLiquidityTxContext` must be used inside of `RemoveLiquidityTxContextProvider`");
    }
    return removeModalContext;
}

// EXTERNAL MODULE: ../../node_modules/@uniswap/client-pools/dist/pools/v1/types_pb.js
var types_pb = __webpack_require__(630699);
// EXTERNAL MODULE: ../../packages/sdk-core/src/index.ts
var src = __webpack_require__(100760);
// EXTERNAL MODULE: ./src/components/Liquidity/TokenInfo.tsx
var TokenInfo = __webpack_require__(156912);
// EXTERNAL MODULE: ./src/components/Liquidity/analytics.ts
var analytics = __webpack_require__(906442);
// EXTERNAL MODULE: ./src/components/Liquidity/utils.tsx + 1 modules
var utils = __webpack_require__(643054);
// EXTERNAL MODULE: ./src/constants/misc.ts
var misc = __webpack_require__(377503);
// EXTERNAL MODULE: ../../node_modules/jsbi/dist/jsbi-umd.js
var jsbi_umd = __webpack_require__(660628);
var jsbi_umd_default = /*#__PURE__*/__webpack_require__.n(jsbi_umd);
// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/utils.tsx
var create_utils = __webpack_require__(847291);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/apiClients/tradingApi/useCheckLpApprovalQuery.ts
var useCheckLpApprovalQuery = __webpack_require__(5815);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/apiClients/tradingApi/useDecreaseLpPositionCalldataQuery.ts
var useDecreaseLpPositionCalldataQuery = __webpack_require__(843471);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/tradingApi/__generated__/index.ts
var _generated_ = __webpack_require__(686983);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/utils.ts
var chains_utils = __webpack_require__(872765);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/gas/hooks.ts
var gas_hooks = __webpack_require__(976829);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/events.ts
var events = __webpack_require__(478350);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/send.web.ts
var send_web = __webpack_require__(589795);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/transactions/components/settings/contexts/TransactionSettingsContext.tsx
var TransactionSettingsContext = __webpack_require__(896286);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/transactions/liquidity/utils.ts
var liquidity_utils = __webpack_require__(116840);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/transactions/steps/types.ts
var types = __webpack_require__(371116);
// EXTERNAL MODULE: ../../packages/utilities/src/logger/logger.ts + 1 modules
var logger = __webpack_require__(601332);
// EXTERNAL MODULE: ../../packages/utilities/src/time/time.ts + 1 modules
var time = __webpack_require__(87602);
;// CONCATENATED MODULE: ./src/components/RemoveLiquidity/hooks.ts





















function useRemoveLiquidityTxAndGasInfo({ account }) {
    var _positionInfo, _positionInfo1, _positionInfo2, _positionInfo3, _positionInfo_liquidityToken, _positionInfo4, _v2LpTokenApproval, _feeValue0, _feeValue1, _currentTransactionStep, _decreaseCalldata, _decreaseCalldata1, _decreaseCalldata_decrease, _decreaseCalldata2, _decreaseCalldata3, _decreaseGasFeeUsd;
    const { positionInfo, percent, percentInvalid, unwrapNativeCurrency, currentTransactionStep } = useRemoveLiquidityModalContext();
    const { customDeadline, customSlippageTolerance } = (0,TransactionSettingsContext.useTransactionSettingsContext)();
    const [hasDecreaseErrorResponse, setHasDecreaseErrorResponse] = (0,react.useState)(false);
    const currency0 = (0,create_utils/* getCurrencyWithOptionalUnwrap */.Q2)({
        currency: (_positionInfo = positionInfo) === null || _positionInfo === void 0 ? void 0 : _positionInfo.currency0Amount.currency,
        shouldUnwrap: unwrapNativeCurrency && ((_positionInfo1 = positionInfo) === null || _positionInfo1 === void 0 ? void 0 : _positionInfo1.version) !== types_pb/* ProtocolVersion */.Qe.V4
    });
    const currency1 = (0,create_utils/* getCurrencyWithOptionalUnwrap */.Q2)({
        currency: (_positionInfo2 = positionInfo) === null || _positionInfo2 === void 0 ? void 0 : _positionInfo2.currency1Amount.currency,
        shouldUnwrap: unwrapNativeCurrency && ((_positionInfo3 = positionInfo) === null || _positionInfo3 === void 0 ? void 0 : _positionInfo3.version) !== types_pb/* ProtocolVersion */.Qe.V4
    });
    const v2LpTokenApprovalQueryParams = (0,react.useMemo)(()=>{
        if (!positionInfo || !positionInfo.liquidityToken || percentInvalid || !positionInfo.liquidityAmount) {
            return void 0;
        }
        return {
            protocol: _generated_.ProtocolItems.V2,
            walletAddress: account,
            chainId: positionInfo.liquidityToken.chainId,
            positionToken: positionInfo.liquidityToken.address,
            positionAmount: positionInfo.liquidityAmount.multiply(jsbi_umd_default().BigInt(percent)).divide(jsbi_umd_default().BigInt(100)).quotient.toString()
        };
    }, [
        positionInfo,
        percent,
        account,
        percentInvalid
    ]);
    const { data: v2LpTokenApproval, isLoading: v2ApprovalLoading, error: approvalError, refetch: approvalRefetch } = (0,useCheckLpApprovalQuery/* useCheckLpApprovalQuery */.F)({
        params: v2LpTokenApprovalQueryParams,
        staleTime: 5 * time.ONE_SECOND_MS,
        enabled: Boolean(v2LpTokenApprovalQueryParams)
    });
    if (approvalError) {
        (0,logger.getLogger)().info("RemoveLiquidityTxAndGasInfo", "RemoveLiquidityTxAndGasInfo", (0,liquidity_utils.parseErrorMessageTitle)(approvalError, {
            defaultTitle: "unkown CheckLpApprovalQuery"
        }), {
            error: JSON.stringify(approvalError),
            v2LpTokenApprovalQueryParams: JSON.stringify(v2LpTokenApprovalQueryParams)
        });
    }
    const v2ApprovalGasFeeUSD = (0,gas_hooks.useUSDCurrencyAmountOfGasFee)((_positionInfo4 = positionInfo) === null || _positionInfo4 === void 0 ? void 0 : (_positionInfo_liquidityToken = _positionInfo4.liquidityToken) === null || _positionInfo_liquidityToken === void 0 ? void 0 : _positionInfo_liquidityToken.chainId, (_v2LpTokenApproval = v2LpTokenApproval) === null || _v2LpTokenApproval === void 0 ? void 0 : _v2LpTokenApproval.gasFeePositionTokenApproval) ?? void 0;
    const approvalsNeeded = Boolean(v2LpTokenApproval);
    const { feeValue0, feeValue1 } = (0,hooks/* usePositionDerivedInfo */.rZ)(positionInfo);
    const decreaseCalldataQueryParams = (0,react.useMemo)(()=>{
        var _positionInfo, _positionInfo_liquidityAmount, _feeValue0, _feeValue1, _positionInfo1, _positionInfo2;
        const apiProtocolItems = (0,utils/* getProtocolItems */.WF)((_positionInfo = positionInfo) === null || _positionInfo === void 0 ? void 0 : _positionInfo.version);
        if (!positionInfo || !apiProtocolItems || !account || percentInvalid || !currency0 || !currency1) {
            return void 0;
        }
        return {
            simulateTransaction: !approvalsNeeded,
            protocol: apiProtocolItems,
            tokenId: positionInfo.tokenId ? Number(positionInfo.tokenId) : void 0,
            chainId: positionInfo.currency0Amount.currency.chainId,
            walletAddress: account,
            // UI percent is 0–100 (e.g. "50"); Trading API expects a fraction in (0, 1].
            liquidityPercentageToDecrease: Number(percent) / 100,
            liquidity0: positionInfo.version === types_pb/* ProtocolVersion */.Qe.V2 ? positionInfo.currency0Amount.quotient.toString() : void 0,
            liquidity1: positionInfo.version === types_pb/* ProtocolVersion */.Qe.V2 ? positionInfo.currency1Amount.quotient.toString() : void 0,
            positionLiquidity: positionInfo.version === types_pb/* ProtocolVersion */.Qe.V2 ? (_positionInfo_liquidityAmount = positionInfo.liquidityAmount) === null || _positionInfo_liquidityAmount === void 0 ? void 0 : _positionInfo_liquidityAmount.quotient.toString() : positionInfo.liquidity,
            expectedTokenOwed0RawAmount: positionInfo.version !== types_pb/* ProtocolVersion */.Qe.V4 ? (_feeValue0 = feeValue0) === null || _feeValue0 === void 0 ? void 0 : _feeValue0.quotient.toString() : void 0,
            expectedTokenOwed1RawAmount: positionInfo.version !== types_pb/* ProtocolVersion */.Qe.V4 ? (_feeValue1 = feeValue1) === null || _feeValue1 === void 0 ? void 0 : _feeValue1.quotient.toString() : void 0,
            position: {
                tickLower: positionInfo.tickLower ? Number(positionInfo.tickLower) : void 0,
                tickUpper: positionInfo.tickUpper ? Number(positionInfo.tickUpper) : void 0,
                pool: {
                    token0: currency0.isNative ? misc/* ZERO_ADDRESS */.r_ : currency0.address,
                    token1: currency1.isNative ? misc/* ZERO_ADDRESS */.r_ : currency1.address,
                    fee: positionInfo.feeTier ? Number(positionInfo.feeTier) : void 0,
                    tickSpacing: ((_positionInfo1 = positionInfo) === null || _positionInfo1 === void 0 ? void 0 : _positionInfo1.tickSpacing) ? Number((_positionInfo2 = positionInfo) === null || _positionInfo2 === void 0 ? void 0 : _positionInfo2.tickSpacing) : void 0,
                    hooks: positionInfo.v4hook
                }
            },
            slippageTolerance: customSlippageTolerance
        };
    }, [
        positionInfo,
        account,
        percentInvalid,
        currency0,
        currency1,
        approvalsNeeded,
        percent,
        (_feeValue0 = feeValue0) === null || _feeValue0 === void 0 ? void 0 : _feeValue0.quotient,
        (_feeValue1 = feeValue1) === null || _feeValue1 === void 0 ? void 0 : _feeValue1.quotient,
        customSlippageTolerance
    ]);
    const isUserCommittedToDecrease = ((_currentTransactionStep = currentTransactionStep) === null || _currentTransactionStep === void 0 ? void 0 : _currentTransactionStep.step.type) === types.TransactionStepType.DecreasePositionTransaction;
    const { data: decreaseCalldata, isLoading: decreaseCalldataLoading, error: calldataError, refetch: calldataRefetch } = (0,useDecreaseLpPositionCalldataQuery/* useDecreaseLpPositionCalldataQuery */.E)({
        params: decreaseCalldataQueryParams,
        deadlineInMinutes: customDeadline,
        refetchInterval: hasDecreaseErrorResponse ? false : 5 * time.ONE_SECOND_MS,
        retry: false,
        enabled: !isUserCommittedToDecrease && !!decreaseCalldataQueryParams && (!percentInvalid && !v2LpTokenApprovalQueryParams || !v2ApprovalLoading && !approvalError && Boolean(v2LpTokenApproval))
    });
    (0,react.useEffect)(()=>{
        setHasDecreaseErrorResponse(!!calldataError);
    }, [
        calldataError,
        decreaseCalldataQueryParams
    ]);
    if (calldataError) {
        const message = (0,liquidity_utils.parseErrorMessageTitle)(calldataError, {
            defaultTitle: "DecreaseLpPositionCalldataQuery"
        });
        (0,logger.getLogger)().error(message, {
            tags: {
                file: "RemoveLiquidityTxAndGasInfo",
                function: "useEffect"
            }
        });
        (0,send_web.sendAnalyticsEvent)(events.InterfaceEventNameLocal.DecreaseLiquidityFailed, {
            message
        });
    }
    const { value: estimatedGasFee } = (0,gas_hooks.useTransactionGasFee)((_decreaseCalldata = decreaseCalldata) === null || _decreaseCalldata === void 0 ? void 0 : _decreaseCalldata.decrease, !!((_decreaseCalldata1 = decreaseCalldata) === null || _decreaseCalldata1 === void 0 ? void 0 : _decreaseCalldata1.gasFee));
    const decreaseGasFeeUsd = (0,gas_hooks.useUSDCurrencyAmountOfGasFee)((0,chains_utils.toSupportedChainId)((_decreaseCalldata2 = decreaseCalldata) === null || _decreaseCalldata2 === void 0 ? void 0 : (_decreaseCalldata_decrease = _decreaseCalldata2.decrease) === null || _decreaseCalldata_decrease === void 0 ? void 0 : _decreaseCalldata_decrease.chainId) ?? void 0, ((_decreaseCalldata3 = decreaseCalldata) === null || _decreaseCalldata3 === void 0 ? void 0 : _decreaseCalldata3.gasFee) || estimatedGasFee) ?? void 0;
    const totalGasFeeEstimate = v2ApprovalGasFeeUSD ? (_decreaseGasFeeUsd = decreaseGasFeeUsd) === null || _decreaseGasFeeUsd === void 0 ? void 0 : _decreaseGasFeeUsd.add(v2ApprovalGasFeeUSD) : decreaseGasFeeUsd;
    return {
        gasFeeEstimateUSD: totalGasFeeEstimate,
        decreaseCalldataLoading,
        decreaseCalldata,
        v2LpTokenApproval,
        approvalLoading: v2ApprovalLoading,
        error: (0,liquidity_utils.getErrorMessageToDisplay)({
            approvalError,
            calldataError
        }),
        refetch: approvalError ? approvalRefetch : calldataError ? calldataRefetch : void 0
    };
}

// EXTERNAL MODULE: ../../packages/uniswap/src/contexts/UniswapContext.tsx
var UniswapContext = __webpack_require__(973245);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/gating/flags.ts
var flags = __webpack_require__(744437);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/gating/hooks.ts
var gating_hooks = __webpack_require__(807182);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/transactions/liquidity/types.ts
var liquidity_types = __webpack_require__(376882);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/transactions/swap/utils/trade.ts
var trade = __webpack_require__(989866);
// EXTERNAL MODULE: ../../packages/utilities/src/logger/contextEnhancer.web.ts
var contextEnhancer_web = __webpack_require__(832770);
;// CONCATENATED MODULE: ./src/components/RemoveLiquidity/RemoveLiquidityTxContext.tsx













const RemoveLiquidityTxContext = /*#__PURE__*/ (0,react.createContext)(void 0);
function RemoveLiquidityTxContextProvider({ children }) {
    var _account, _positionInfo, _positionInfo1, _removeLiquidityTxInfo_v2LpTokenApproval;
    const account = (0,UniswapContext.useAccountMeta)();
    const { positionInfo, percent, unwrapNativeCurrency } = useRemoveLiquidityModalContext();
    const removeLiquidityTxInfo = useRemoveLiquidityTxAndGasInfo({
        account: (_account = account) === null || _account === void 0 ? void 0 : _account.address
    });
    const { approvalLoading, decreaseCalldataLoading, decreaseCalldata, error, refetch } = removeLiquidityTxInfo;
    const datadogEnabled = (0,gating_hooks.useFeatureFlag)(flags.FeatureFlags.Datadog);
    (0,react.useEffect)(()=>{
        (0,contextEnhancer_web.logContextUpdate)("RemoveLiquidityTxContext", removeLiquidityTxInfo, datadogEnabled);
    }, [
        removeLiquidityTxInfo,
        datadogEnabled
    ]);
    const currency0 = (0,create_utils/* getCurrencyWithOptionalUnwrap */.Q2)({
        currency: (_positionInfo = positionInfo) === null || _positionInfo === void 0 ? void 0 : _positionInfo.currency0Amount.currency,
        shouldUnwrap: unwrapNativeCurrency
    });
    const currency1 = (0,create_utils/* getCurrencyWithOptionalUnwrap */.Q2)({
        currency: (_positionInfo1 = positionInfo) === null || _positionInfo1 === void 0 ? void 0 : _positionInfo1.currency1Amount.currency,
        shouldUnwrap: unwrapNativeCurrency
    });
    const decreaseLiquidityTxContext = (0,react.useMemo)(()=>{
        var _removeLiquidityTxInfo_v2LpTokenApproval;
        if (!positionInfo || approvalLoading || decreaseCalldataLoading || !decreaseCalldata || !currency0 || !currency1) {
            return void 0;
        }
        const approvePositionTokenRequest = (0,trade.validateTransactionRequest)((_removeLiquidityTxInfo_v2LpTokenApproval = removeLiquidityTxInfo.v2LpTokenApproval) === null || _removeLiquidityTxInfo_v2LpTokenApproval === void 0 ? void 0 : _removeLiquidityTxInfo_v2LpTokenApproval.positionTokenApproval);
        const txRequest = (0,trade.validateTransactionRequest)(decreaseCalldata.decrease);
        if (!txRequest) {
            return void 0;
        }
        const { currency0Amount, currency1Amount } = positionInfo;
        const token0Amount = src.CurrencyAmount.fromRawAmount(currency0, currency0Amount.quotient);
        const token1Amount = src.CurrencyAmount.fromRawAmount(currency1, currency1Amount.quotient);
        const currency0AmountToRemove = token0Amount.multiply(percent).divide(100);
        const currency1AmountToRemove = token1Amount.multiply(percent).divide(100);
        return {
            type: liquidity_types.LiquidityTransactionType.Decrease,
            protocolVersion: positionInfo.version,
            action: {
                type: liquidity_types.LiquidityTransactionType.Decrease,
                currency0Amount: currency0AmountToRemove,
                currency1Amount: currency1AmountToRemove,
                liquidityToken: positionInfo.liquidityToken
            },
            approvePositionTokenRequest,
            txRequest,
            approveToken0Request: void 0,
            approveToken1Request: void 0,
            revokeToken0Request: void 0,
            revokeToken1Request: void 0,
            token0PermitTransaction: void 0,
            token1PermitTransaction: void 0,
            positionTokenPermitTransaction: void 0,
            permit: void 0
        };
    }, [
        positionInfo,
        approvalLoading,
        decreaseCalldataLoading,
        decreaseCalldata,
        currency0,
        currency1,
        (_removeLiquidityTxInfo_v2LpTokenApproval = removeLiquidityTxInfo.v2LpTokenApproval) === null || _removeLiquidityTxInfo_v2LpTokenApproval === void 0 ? void 0 : _removeLiquidityTxInfo_v2LpTokenApproval.positionTokenApproval,
        percent
    ]);
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(RemoveLiquidityTxContext.Provider, {
        value: {
            ...removeLiquidityTxInfo,
            txContext: decreaseLiquidityTxContext,
            error,
            refetch
        },
        children: children
    });
}
const useRemoveLiquidityTxContext = ()=>{
    const removeContext = (0,react.useContext)(RemoveLiquidityTxContext);
    if (removeContext === void 0) {
        throw new Error("`useRemoveLiquidityTxContext` must be used inside of `RemoveLiquidityTxContextProvider`");
    }
    return removeContext;
};

// EXTERNAL MODULE: ./src/components/swap/DetailLineItem.tsx
var DetailLineItem = __webpack_require__(330424);
// EXTERNAL MODULE: ./src/hooks/Tokens.ts
var Tokens = __webpack_require__(846608);
// EXTERNAL MODULE: ./src/hooks/useAccount.ts
var useAccount = __webpack_require__(359352);
// EXTERNAL MODULE: ./src/hooks/useSelectChain.ts
var useSelectChain = __webpack_require__(969241);
// EXTERNAL MODULE: ../../node_modules/react-i18next/dist/es/index.js + 15 modules
var es = __webpack_require__(439891);
// EXTERNAL MODULE: ../../node_modules/react-redux/es/index.js + 21 modules
var react_redux_es = __webpack_require__(127201);
// EXTERNAL MODULE: ./src/state/sagas/liquidity/liquiditySaga.ts
var liquiditySaga = __webpack_require__(681651);
// EXTERNAL MODULE: ../../packages/ui/src/components/text/Text.tsx + 1 modules
var Text = __webpack_require__(820503);
// EXTERNAL MODULE: ../../packages/ui/src/components/buttons/Button/Button.tsx
var Button = __webpack_require__(725563);
// EXTERNAL MODULE: ../../packages/ui/src/theme/iconSizes.ts
var iconSizes = __webpack_require__(72757);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/ConfirmSwapModal/ProgressIndicator.tsx
var ProgressIndicator = __webpack_require__(915782);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/CurrencyLogo/CurrencyLogo.tsx
var CurrencyLogo = __webpack_require__(254425);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/CurrencyLogo/NetworkLogo.tsx
var NetworkLogo = __webpack_require__(357807);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/accounts/types.ts
var accounts_types = __webpack_require__(9431);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/language/LocalizationContext.tsx
var LocalizationContext = __webpack_require__(610889);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/transactions/hooks/useUSDCPrice.ts
var useUSDCPrice = __webpack_require__(826003);
// EXTERNAL MODULE: ../../packages/uniswap/src/utils/currency.ts
var currency = __webpack_require__(642739);
// EXTERNAL MODULE: ./src/utils/formatNumbers.ts + 1 modules
var formatNumbers = __webpack_require__(518462);
// EXTERNAL MODULE: ../../packages/utilities/src/telemetry/trace/TraceContext.tsx
var TraceContext = __webpack_require__(672429);
;// CONCATENATED MODULE: ./src/components/RemoveLiquidity/RemoveLiquidityReview.tsx


const _cn1 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row ";
const _cn0 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap52 _alignItems-center ";
const _cn9 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap52 ";
const _cn8 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap56 _pr-t-space-pad1331704925 _pl-t-space-pad1331704925 ";
const _cn7 = "  is_Separator _display-flex _alignItems-stretch _flexDirection-column _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _borderTopColor-surface3 _borderRightColor-surface3 _borderBottomColor-surface3 _borderLeftColor-surface3 _flexShrink-1 _borderTopWidth-0px _borderRightWidth-0px _borderBottomWidth-1px _borderLeftWidth-0px _flexGrow-1 _height-0px _maxHeight-0px _mr-t-space-pad1331704925 _ml-t-space-pad1331704925 _borderBottomStyle-solid _borderTopStyle-solid _borderLeftStyle-solid _borderRightStyle-solid ";
const _cn6 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _gap-t-space-spa94665589 ";
const _cn5 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap56 _alignItems-center ";
const _cn4 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _justifyContent-space-betwe3241 ";
const _cn3 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _pt-t-space-spa1360334076 _pr-t-space-spa1360334076 _pb-t-space-spa1360334076 _pl-t-space-spa1360334076 _gap-t-space-gap1569 _background-surface2 _borderTopLeftRadius-t-radius-ro291586453 _borderTopRightRadius-t-radius-ro291586453 _borderBottomRightRadius-t-radius-ro291586453 _borderBottomLeftRadius-t-radius-ro291586453 ";
const _cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap1573 _pr-t-space-pad1331704925 _pl-t-space-pad1331704925 ";
const _cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap1573 ";





























function RemoveLiquidityReview({ onClose }) {
    var _positionInfo, _positionInfo1, _positionInfo2, _positionInfo3, _currency0FiatAmount, _currency1FiatAmount;
    const { t } = (0,es.useTranslation)();
    const { percent, positionInfo, unwrapNativeCurrency, currentTransactionStep, setCurrentTransactionStep } = useRemoveLiquidityModalContext();
    const [steps, setSteps] = (0,react.useState)([]);
    const removeLiquidityTxContext = useRemoveLiquidityTxContext();
    const { formatCurrencyAmount, formatPercent } = (0,LocalizationContext.useLocalizationContext)();
    const currency0FiatAmount = (0,useUSDCPrice.useUSDCValue)((_positionInfo = positionInfo) === null || _positionInfo === void 0 ? void 0 : _positionInfo.currency0Amount) ?? void 0;
    const currency1FiatAmount = (0,useUSDCPrice.useUSDCValue)((_positionInfo1 = positionInfo) === null || _positionInfo1 === void 0 ? void 0 : _positionInfo1.currency1Amount) ?? void 0;
    const selectChain = (0,useSelectChain/* default */.Z)();
    const connectedAccount = (0,useAccount/* useAccount */.m)();
    const startChainId = connectedAccount.chainId;
    const account = (0,UniswapContext.useAccountMeta)();
    const dispatch = (0,react_redux_es.useDispatch)();
    const trace = (0,TraceContext.useTrace)();
    const { txContext, gasFeeEstimateUSD } = removeLiquidityTxContext;
    const onSuccess = ()=>{
        setSteps([]);
        setCurrentTransactionStep(void 0);
        onClose();
    };
    const onFailure = ()=>{
        setCurrentTransactionStep(void 0);
    };
    if (!positionInfo) {
        throw new Error("RemoveLiquidityModal must have an initial state when opening");
    }
    const { feeValue0, feeValue1, fiatFeeValue0, fiatFeeValue1 } = (0,hooks/* usePositionDerivedInfo */.rZ)(positionInfo);
    const { currency0Amount, currency1Amount, chainId, feeTier, version, poolId } = positionInfo;
    const currentPrice = (0,hooks/* usePositionCurrentPrice */.K_)(positionInfo);
    const currency0 = (0,create_utils/* getCurrencyWithOptionalUnwrap */.Q2)({
        currency: (_positionInfo2 = positionInfo) === null || _positionInfo2 === void 0 ? void 0 : _positionInfo2.currency0Amount.currency,
        shouldUnwrap: unwrapNativeCurrency
    });
    const currency1 = (0,create_utils/* getCurrencyWithOptionalUnwrap */.Q2)({
        currency: (_positionInfo3 = positionInfo) === null || _positionInfo3 === void 0 ? void 0 : _positionInfo3.currency1Amount.currency,
        shouldUnwrap: unwrapNativeCurrency
    });
    const { unwrappedCurrency0AmountToRemove, unwrappedCurrency1AmountToRemove, currency0AmountToRemove, currency1AmountToRemove } = (0,react.useMemo)(()=>{
        const unwrappedCurrency0AmountToRemove2 = src.CurrencyAmount.fromRawAmount(currency0, currency0Amount.quotient).multiply(percent).divide(100);
        const unwrappedCurrency1AmountToRemove2 = src.CurrencyAmount.fromRawAmount(currency1, currency1Amount.quotient).multiply(percent).divide(100);
        const currency0AmountToRemove2 = currency0Amount.multiply(percent).divide(100);
        const currency1AmountToRemove2 = currency1Amount.multiply(percent).divide(100);
        return {
            unwrappedCurrency0AmountToRemove: unwrappedCurrency0AmountToRemove2,
            unwrappedCurrency1AmountToRemove: unwrappedCurrency1AmountToRemove2,
            currency0AmountToRemove: currency0AmountToRemove2,
            currency1AmountToRemove: currency1AmountToRemove2
        };
    }, [
        currency0Amount,
        currency0,
        currency1Amount,
        currency1,
        percent
    ]);
    const currency0AmountToRemoveUSD = (0,useUSDCPrice.useUSDCValue)(unwrappedCurrency0AmountToRemove);
    const currency1AmountToRemoveUSD = (0,useUSDCPrice.useUSDCValue)(unwrappedCurrency1AmountToRemove);
    const newCurrency0Amount = currency0Amount.subtract(currency0AmountToRemove);
    const newCurrency1Amount = currency1Amount.subtract(currency1AmountToRemove);
    const newCurrency0AmountUSD = (0,useUSDCPrice.useUSDCValue)(newCurrency0Amount);
    const newCurrency1AmountUSD = (0,useUSDCPrice.useUSDCValue)(newCurrency1Amount);
    const poolTokenPercentage = (0,hooks/* useGetPoolTokenPercentage */.qz)(positionInfo);
    const currency0CurrencyInfo = (0,Tokens/* useCurrencyInfo */.J3)(currency0Amount.currency);
    const currency1CurrencyInfo = (0,Tokens/* useCurrencyInfo */.J3)(currency1Amount.currency);
    const onDecreaseLiquidity = ()=>{
        var _account, _unwrappedCurrency0AmountToRemove, _unwrappedCurrency1AmountToRemove;
        const isValidTx = (0,liquidity_types.isValidLiquidityTxContext)(txContext);
        if (!account || ((_account = account) === null || _account === void 0 ? void 0 : _account.type) !== accounts_types.AccountType.SignerMnemonic || !isValidTx || !positionInfo) {
            return;
        }
        dispatch(liquiditySaga/* liquiditySaga */.h.actions.trigger({
            selectChain,
            startChainId,
            account,
            liquidityTxContext: txContext,
            setCurrentStep: setCurrentTransactionStep,
            setSteps,
            onSuccess,
            onFailure,
            analytics: {
                ...(0,analytics/* getLPBaseAnalyticsProperties */.l)({
                    trace,
                    fee: feeTier,
                    poolId,
                    currency0,
                    currency1,
                    currency0AmountUsd: currency0AmountToRemoveUSD,
                    currency1AmountUsd: currency1AmountToRemoveUSD,
                    version
                }),
                expectedAmountBaseRaw: ((_unwrappedCurrency0AmountToRemove = unwrappedCurrency0AmountToRemove) === null || _unwrappedCurrency0AmountToRemove === void 0 ? void 0 : _unwrappedCurrency0AmountToRemove.quotient.toString()) ?? "-",
                expectedAmountQuoteRaw: ((_unwrappedCurrency1AmountToRemove = unwrappedCurrency1AmountToRemove) === null || _unwrappedCurrency1AmountToRemove === void 0 ? void 0 : _unwrappedCurrency1AmountToRemove.quotient.toString()) ?? "-",
                closePosition: percent === "100"
            }
        }));
    };
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
        className: _cn,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: _cn2,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(TokenInfo/* TokenInfo */.s, {
                        currencyAmount: unwrappedCurrency0AmountToRemove,
                        currencyUSDAmount: (_currency0FiatAmount = currency0FiatAmount) === null || _currency0FiatAmount === void 0 ? void 0 : _currency0FiatAmount.multiply(percent).divide(100)
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                        variant: "body3",
                        color: "$neutral2",
                        children: t("common.and")
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(TokenInfo/* TokenInfo */.s, {
                        currencyAmount: unwrappedCurrency1AmountToRemove,
                        currencyUSDAmount: (_currency1FiatAmount = currency1FiatAmount) === null || _currency1FiatAmount === void 0 ? void 0 : _currency1FiatAmount.multiply(percent).divide(100)
                    }),
                    positionInfo.version !== types_pb/* ProtocolVersion */.Qe.V2 && /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: _cn3,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "body4",
                                color: "$neutral2",
                                children: t("fee.uncollected")
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                className: _cn4,
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                        className: _cn5,
                                        children: [
                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(CurrencyLogo.CurrencyLogo, {
                                                currencyInfo: currency0CurrencyInfo,
                                                size: 24
                                            }),
                                            /*#__PURE__*/ (0,jsx_runtime.jsxs)(Text.Text, {
                                                variant: "body3",
                                                children: [
                                                    currency0Amount.currency.symbol,
                                                    " fees"
                                                ]
                                            })
                                        ]
                                    }),
                                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                        className: _cn6,
                                        children: [
                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                variant: "body3",
                                                children: formatCurrencyAmount({
                                                    value: feeValue0
                                                })
                                            }),
                                            " ",
                                            /*#__PURE__*/ (0,jsx_runtime.jsxs)(Text.Text, {
                                                variant: "body3",
                                                color: "$neutral2",
                                                children: [
                                                    "(",
                                                    formatCurrencyAmount({
                                                        value: fiatFeeValue0,
                                                        type: formatNumbers/* NumberType */.sw.FiatTokenPrice
                                                    }),
                                                    ")"
                                                ]
                                            })
                                        ]
                                    })
                                ]
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                className: _cn4,
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                        className: _cn5,
                                        children: [
                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(CurrencyLogo.CurrencyLogo, {
                                                currencyInfo: currency1CurrencyInfo,
                                                size: 24
                                            }),
                                            /*#__PURE__*/ (0,jsx_runtime.jsxs)(Text.Text, {
                                                variant: "body3",
                                                children: [
                                                    currency1Amount.currency.symbol,
                                                    " fees"
                                                ]
                                            })
                                        ]
                                    }),
                                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                        className: _cn6,
                                        children: [
                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                variant: "body3",
                                                children: formatCurrencyAmount({
                                                    value: feeValue1
                                                })
                                            }),
                                            " ",
                                            /*#__PURE__*/ (0,jsx_runtime.jsxs)(Text.Text, {
                                                variant: "body3",
                                                color: "$neutral2",
                                                children: [
                                                    "(",
                                                    formatCurrencyAmount({
                                                        value: fiatFeeValue1,
                                                        type: formatNumbers/* NumberType */.sw.FiatTokenPrice
                                                    }),
                                                    ")"
                                                ]
                                            })
                                        ]
                                    })
                                ]
                            })
                        ]
                    })
                ]
            }),
            currentTransactionStep ? /*#__PURE__*/ (0,jsx_runtime.jsx)(ProgressIndicator.ProgressIndicator, {
                steps: steps,
                currentStep: currentTransactionStep
            }) : /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                        className: _cn7
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: _cn8,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(DetailLineItem/* DetailLineItem */.O, {
                                LineItem: {
                                    Label: ()=>/*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                            variant: "body3",
                                            color: "$neutral2",
                                            children: t("common.rate")
                                        }),
                                    Value: ()=>{
                                        var _currentPrice, _currentPrice1, _currentPrice2;
                                        return /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                            variant: "body3",
                                            children: `1 ${(_currentPrice = currentPrice) === null || _currentPrice === void 0 ? void 0 : _currentPrice.baseCurrency.symbol} = ${(_currentPrice1 = currentPrice) === null || _currentPrice1 === void 0 ? void 0 : _currentPrice1.toFixed()} ${(_currentPrice2 = currentPrice) === null || _currentPrice2 === void 0 ? void 0 : _currentPrice2.quoteCurrency.symbol}`
                                        });
                                    }
                                }
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(DetailLineItem/* DetailLineItem */.O, {
                                LineItem: {
                                    Label: ()=>/*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                            variant: "body3",
                                            color: "$neutral2",
                                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                                i18nKey: "pool.newSpecificPosition",
                                                values: {
                                                    symbol: currency0Amount.currency.symbol
                                                }
                                            })
                                        }),
                                    Value: ()=>{
                                        var _newCurrency0Amount;
                                        return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                            className: _cn9,
                                            children: [
                                                /*#__PURE__*/ (0,jsx_runtime.jsxs)(Text.Text, {
                                                    variant: "body3",
                                                    children: [
                                                        formatCurrencyAmount({
                                                            value: newCurrency0Amount,
                                                            type: formatNumbers/* NumberType */.sw.TokenNonTx
                                                        }),
                                                        " ",
                                                        (0,currency.getSymbolDisplayText)((_newCurrency0Amount = newCurrency0Amount) === null || _newCurrency0Amount === void 0 ? void 0 : _newCurrency0Amount.currency.symbol)
                                                    ]
                                                }),
                                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                    variant: "body3",
                                                    color: "$neutral2",
                                                    children: `(${formatCurrencyAmount({
                                                        value: newCurrency0AmountUSD,
                                                        type: formatNumbers/* NumberType */.sw.FiatStandard
                                                    })})`
                                                })
                                            ]
                                        });
                                    }
                                }
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(DetailLineItem/* DetailLineItem */.O, {
                                LineItem: {
                                    Label: ()=>/*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                            variant: "body3",
                                            color: "$neutral2",
                                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                                i18nKey: "pool.newSpecificPosition",
                                                values: {
                                                    symbol: currency1Amount.currency.symbol
                                                }
                                            })
                                        }),
                                    Value: ()=>{
                                        var _newCurrency1Amount;
                                        return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                            className: _cn9,
                                            children: [
                                                /*#__PURE__*/ (0,jsx_runtime.jsxs)(Text.Text, {
                                                    variant: "body3",
                                                    children: [
                                                        formatCurrencyAmount({
                                                            value: newCurrency1Amount,
                                                            type: formatNumbers/* NumberType */.sw.TokenNonTx
                                                        }),
                                                        " ",
                                                        (0,currency.getSymbolDisplayText)((_newCurrency1Amount = newCurrency1Amount) === null || _newCurrency1Amount === void 0 ? void 0 : _newCurrency1Amount.currency.symbol)
                                                    ]
                                                }),
                                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                    variant: "body3",
                                                    color: "$neutral2",
                                                    children: `(${formatCurrencyAmount({
                                                        value: newCurrency1AmountUSD,
                                                        type: formatNumbers/* NumberType */.sw.FiatStandard
                                                    })})`
                                                })
                                            ]
                                        });
                                    }
                                }
                            }),
                            poolTokenPercentage ? /*#__PURE__*/ (0,jsx_runtime.jsx)(DetailLineItem/* DetailLineItem */.O, {
                                LineItem: {
                                    Label: ()=>/*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                            variant: "body3",
                                            color: "$neutral2",
                                            children: t("addLiquidity.shareOfPool")
                                        }),
                                    Value: ()=>/*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                            variant: "body3",
                                            children: formatPercent(poolTokenPercentage.toFixed())
                                        })
                                }
                            }) : null,
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(DetailLineItem/* DetailLineItem */.O, {
                                LineItem: {
                                    Label: ()=>/*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                            variant: "body3",
                                            color: "$neutral2",
                                            children: t("common.networkCost")
                                        }),
                                    Value: ()=>/*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                            className: _cn0,
                                            children: [
                                                /*#__PURE__*/ (0,jsx_runtime.jsx)(NetworkLogo.NetworkLogo, {
                                                    chainId: chainId,
                                                    size: iconSizes/* iconSizes */._.icon16,
                                                    shape: "square"
                                                }),
                                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                    variant: "body3",
                                                    children: formatCurrencyAmount({
                                                        value: gasFeeEstimateUSD,
                                                        type: formatNumbers/* NumberType */.sw.FiatGasPrice
                                                    })
                                                })
                                            ]
                                        })
                                }
                            })
                        ]
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                        className: _cn1,
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                            size: "large",
                            onPress: onDecreaseLiquidity,
                            children: t("common.confirm")
                        })
                    })
                ]
            })
        ]
    });
}
__webpack_require__(169961);

// EXTERNAL MODULE: ./src/hooks/useModalState.ts
var useModalState = __webpack_require__(101033);
// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/hooks/useLPSlippageValues.ts
var useLPSlippageValues = __webpack_require__(81296);
// EXTERNAL MODULE: ./src/components/ErrorCallout/index.tsx
var ErrorCallout = __webpack_require__(505330);
// EXTERNAL MODULE: ./src/components/Liquidity/LiquidityModalDetailRows.tsx
var LiquidityModalDetailRows = __webpack_require__(124241);
// EXTERNAL MODULE: ./src/components/Liquidity/LiquidityPositionInfo.tsx + 1 modules
var LiquidityPositionInfo = __webpack_require__(453757);
// EXTERNAL MODULE: ./src/components/PercentInput.tsx
var PercentInput = __webpack_require__(110876);
// EXTERNAL MODULE: ./src/pages/Swap/Buy/PredefinedAmount.tsx
var PredefinedAmount = __webpack_require__(587264);
// EXTERNAL MODULE: ./src/pages/Swap/common/shared.tsx
var shared = __webpack_require__(59900);
// EXTERNAL MODULE: ../../packages/ui/src/hooks/useSporeColors.ts
var useSporeColors = __webpack_require__(98215);
// EXTERNAL MODULE: ../../packages/ui/src/components/switch/Switch.web.tsx + 1 modules
var Switch_web = __webpack_require__(333078);
// EXTERNAL MODULE: ../../packages/uniswap/src/constants/tokens.ts
var tokens = __webpack_require__(167759);
// EXTERNAL MODULE: ../../node_modules/use-resize-observer/dist/bundle.esm.js
var bundle_esm = __webpack_require__(913830);
// EXTERNAL MODULE: ../../node_modules/@tamagui/helpers/dist/esm/index.mjs + 7 modules
var esm = __webpack_require__(54890);
;// CONCATENATED MODULE: ./src/pages/RemoveLiquidity/RemoveLiquidityForm.tsx


const RemoveLiquidityForm_cn9 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row ";
const RemoveLiquidityForm_cn8 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap56 _width-10037 _justifyContent-center ";
const RemoveLiquidityForm_cn7 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _justifyContent-center _width-10037 ";
const RemoveLiquidityForm_cn6 = "  _borderBottomLeftRadius-t-radius-ro291586453 _borderBottomRightRadius-t-radius-ro291586453";
const RemoveLiquidityForm_cn5 = " _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _backgroundColor-surface2 _borderTopLeftRadius-t-radius-ro291586453 _borderTopRightRadius-t-radius-ro291586453 _pt-t-space-pad1331704925 _pr-t-space-pad1331704925 _pb-t-space-pad1331704925 _pl-t-space-pad1331704925 _gap-t-space-gap1569  ";
const RemoveLiquidityForm_cn4 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap52 ";
const RemoveLiquidityForm_cn3 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _width-10037 _justifyContent-flex-start ";
const RemoveLiquidityForm_cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap1602 ";
const RemoveLiquidityForm_cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _backgroundColor-surface2 _borderBottomLeftRadius-t-radius-ro291586453 _borderBottomRightRadius-t-radius-ro291586453 _justifyContent-space-betwe3241 _alignItems-center _pt-t-space-pad95589114 _pb-t-space-pad95589114 _pr-t-space-pad1331704925 _pl-t-space-pad1331704925 ";














const isValidPercentageInput = (value)=>{
    const numValue = Number(value);
    return !isNaN(numValue) && numValue <= 100;
};
function RemoveLiquidityForm() {
    var _txContext, _txContext1;
    const hiddenObserver = (0,bundle_esm/* default */.Z)();
    const { t } = (0,es.useTranslation)();
    const colors = (0,useSporeColors.useSporeColors)();
    const { percent, positionInfo, setPercent, setStep, percentInvalid, unwrapNativeCurrency, setUnwrapNativeCurrency } = useRemoveLiquidityModalContext();
    const { gasFeeEstimateUSD, txContext, error, refetch } = useRemoveLiquidityTxContext();
    if (!positionInfo) {
        throw new Error("RemoveLiquidityModal must have an initial state when opening");
    }
    const { currency0Amount, currency1Amount } = positionInfo;
    const canUnwrap0 = (0,create_utils/* canUnwrapCurrency */.GM)(currency0Amount.currency, positionInfo.version);
    const canUnwrap1 = (0,create_utils/* canUnwrapCurrency */.GM)(currency1Amount.currency, positionInfo.version);
    const nativeCurrency = (0,tokens.nativeOnChain)(positionInfo.chainId);
    const canUnwrap = canUnwrap0 || canUnwrap1;
    const unwrapUnderCard = (0,react.useMemo)(()=>{
        if (!canUnwrap) {
            return null;
        }
        return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
            className: RemoveLiquidityForm_cn,
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                    variant: "body3",
                    color: "$neutral2",
                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                        i18nKey: "pool.withdrawAs",
                        values: {
                            nativeWrappedSymbol: nativeCurrency.symbol
                        }
                    })
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(Switch_web/* Switch */.r, {
                    id: "add-as-weth",
                    checked: unwrapNativeCurrency,
                    onCheckedChange: ()=>setUnwrapNativeCurrency((unwrapNativeCurrency2)=>!unwrapNativeCurrency2),
                    variant: "branded"
                })
            ]
        });
    }, [
        canUnwrap,
        nativeCurrency,
        unwrapNativeCurrency,
        setUnwrapNativeCurrency
    ]);
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
        className: RemoveLiquidityForm_cn2,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                className: RemoveLiquidityForm_cn3,
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(LiquidityPositionInfo/* LiquidityPositionInfo */.U, {
                    positionInfo: positionInfo
                })
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: RemoveLiquidityForm_cn4,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: (0,esm/* concatClassName */.Ej)("" + (RemoveLiquidityForm_cn5 + (canUnwrap ? " " : RemoveLiquidityForm_cn6))),
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "body3",
                                color: "$neutral2",
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                    i18nKey: "common.withdrawal.amount"
                                })
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                className: RemoveLiquidityForm_cn7,
                                children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(shared/* NumericalInputWrapper */.DV, {
                                    width: "100%",
                                    children: [
                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(PercentInput/* StyledPercentInput */.Y, {
                                            value: percent,
                                            onUserInput: (value)=>{
                                                if (isValidPercentageInput(value)) {
                                                    setPercent(value);
                                                }
                                            },
                                            placeholder: "0",
                                            $width: percent && hiddenObserver.width ? hiddenObserver.width + 1 : void 0,
                                            maxDecimals: 0,
                                            maxLength: 3
                                        }),
                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* NumericalInputSymbolContainer */.zu, {
                                            showPlaceholder: !percent,
                                            children: "%"
                                        }),
                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* NumericalInputMimic */.gt, {
                                            ref: hiddenObserver.ref,
                                            children: percent
                                        })
                                    ]
                                })
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                className: RemoveLiquidityForm_cn8,
                                children: [
                                    25,
                                    50,
                                    75,
                                    100
                                ].map((option)=>{
                                    const active = percent === option.toString();
                                    const disabled = false;
                                    return /*#__PURE__*/ (0,jsx_runtime.jsx)(PredefinedAmount/* ClickablePill */.q, {
                                        onPress: ()=>{
                                            setPercent(option.toString());
                                        },
                                        $disabled: disabled,
                                        $active: active,
                                        customBorderColor: colors.surface3.val,
                                        foregroundColor: colors[disabled ? "neutral3" : active ? "neutral1" : "neutral2"].val,
                                        label: option < 100 ? option + "%" : t("swap.button.max"),
                                        px: "$spacing16",
                                        textVariant: "buttonLabel2"
                                    }, option);
                                })
                            })
                        ]
                    }),
                    unwrapUnderCard
                ]
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(LiquidityModalDetailRows/* LiquidityModalDetailRows */.V, {
                currency0Amount: currency0Amount,
                currency1Amount: currency1Amount,
                networkCost: gasFeeEstimateUSD
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(ErrorCallout/* ErrorCallout */.p, {
                errorMessage: error,
                onPress: refetch
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                className: RemoveLiquidityForm_cn9,
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                    isDisabled: percentInvalid || !((_txContext = txContext) === null || _txContext === void 0 ? void 0 : _txContext.txRequest),
                    onPress: ()=>setStep(DecreaseLiquidityStep.Review),
                    loading: !error && !percentInvalid && !((_txContext1 = txContext) === null || _txContext1 === void 0 ? void 0 : _txContext1.txRequest),
                    variant: "branded",
                    size: "large",
                    children: t("common.button.remove")
                }, "LoaderButton-animation-RemoveLiquidity-continue")
            })
        ]
    });
}

__webpack_require__(145976);

// EXTERNAL MODULE: ../../packages/ui/src/animations/components/HeightAnimator.tsx
var HeightAnimator = __webpack_require__(429697);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/modals/Modal.web.tsx
var Modal_web = __webpack_require__(547314);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/transactions/components/settings/slice.ts
var slice = __webpack_require__(681499);
;// CONCATENATED MODULE: ./src/pages/RemoveLiquidity/RemoveLiquidityModal.tsx















function RemoveLiquidityModalInner() {
    var _positionInfo, _positionInfo1, _positionInfo2;
    const { closeModal } = (0,useModalState/* useModalState */.X)(events.ModalName.RemoveLiquidity);
    const { t } = (0,es.useTranslation)();
    const { step, setStep, positionInfo } = useRemoveLiquidityModalContext();
    const autoSlippageTolerance = (0,useLPSlippageValues/* useLPSlippageValue */.F)((_positionInfo = positionInfo) === null || _positionInfo === void 0 ? void 0 : _positionInfo.version, (_positionInfo1 = positionInfo) === null || _positionInfo1 === void 0 ? void 0 : _positionInfo1.currency0Amount.currency, (_positionInfo2 = positionInfo) === null || _positionInfo2 === void 0 ? void 0 : _positionInfo2.currency1Amount.currency);
    let modalContent;
    switch(step){
        case DecreaseLiquidityStep.Input:
            modalContent = /*#__PURE__*/ (0,jsx_runtime.jsx)(RemoveLiquidityForm, {});
            break;
        case DecreaseLiquidityStep.Review:
            modalContent = /*#__PURE__*/ (0,jsx_runtime.jsx)(RemoveLiquidityReview, {
                onClose: closeModal
            });
            break;
    }
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(TransactionSettingsContext.TransactionSettingsContextProvider, {
        settingKey: slice.TransactionSettingKey.LP,
        autoSlippageTolerance: autoSlippageTolerance,
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(RemoveLiquidityTxContextProvider, {
            children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(Modal_web.Modal, {
                name: events.ModalName.RemoveLiquidity,
                onClose: closeModal,
                isDismissible: true,
                gap: "$gap24",
                padding: "$padding16",
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(LiquidityModalHeader/* LiquidityModalHeader */.w, {
                        title: t("pool.removeLiquidity"),
                        closeModal: closeModal,
                        goBack: step === DecreaseLiquidityStep.Review ? ()=>setStep(DecreaseLiquidityStep.Input) : void 0
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(HeightAnimator/* HeightAnimator */.I, {
                        animation: "fast",
                        children: modalContent
                    })
                ]
            })
        })
    });
}
function RemoveLiquidityModal() {
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(RemoveLiquidityModalContextProvider, {
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(RemoveLiquidityModalInner, {})
    });
}


/***/ })

}]);