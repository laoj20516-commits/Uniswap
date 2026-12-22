"use strict";
(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[7633],{

/***/ 632846:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 779400:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 996903:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 887279:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   C: () => (/* binding */ DepositInputForm)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var hooks_Tokens__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(846608);
/* harmony import */ var pages_Pool_Positions_create_hooks__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(48657);
/* harmony import */ var pages_Pool_Positions_create_hooks_useNativeTokenPercentageBufferExperiment__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(384153);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(566112);
/* harmony import */ var types_position__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(677169);
/* harmony import */ var uniswap_src_components_CurrencyInputPanel_CurrencyInputPanel__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(699594);
/* harmony import */ var uniswap_src_types_currency__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(530269);


const _cn3 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-2px ";
const _cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap52 ";
const _cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _backgroundColor-surface2 _borderBottomLeftRadius-t-radius-ro291586424 _borderBottomRightRadius-t-radius-ro291586424 _pt-t-space-spa94665593 _pb-t-space-spa94665593 _pr-t-space-spa1360334076 _pl-t-space-spa1360334076 ";







function UnderCardComponent({ children }) {
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
        className: _cn,
        children: children
    });
}
function DepositInputForm({ token0, token1, currencyAmounts, currencyBalances, currencyAmountsUSDValue, formattedAmounts, onUserInput, onSetMax, deposit0Disabled, deposit1Disabled, token0UnderCardComponent, token1UnderCardComponent, amount0Loading, amount1Loading, autofocus = true }) {
    var _currencyBalances, _currencyBalances1, _currencyAmounts, _currencyAmountsUSDValue, _formattedAmounts, _currencyAmounts1, _currencyAmountsUSDValue1, _formattedAmounts1;
    const bufferPercentage = (0,pages_Pool_Positions_create_hooks_useNativeTokenPercentageBufferExperiment__WEBPACK_IMPORTED_MODULE_2__/* .useNativeTokenPercentageBufferExperiment */ .J)();
    const [focusedInputField, setFocusedInputField] = (0,react__WEBPACK_IMPORTED_MODULE_1__.useState)(autofocus ? types_position__WEBPACK_IMPORTED_MODULE_3__/* .PositionField */ .R.TOKEN0 : void 0);
    const token0BalanceWithBuffer = (0,pages_Pool_Positions_create_hooks__WEBPACK_IMPORTED_MODULE_4__/* .useTokenBalanceWithBuffer */ .Cf)((_currencyBalances = currencyBalances) === null || _currencyBalances === void 0 ? void 0 : _currencyBalances[types_position__WEBPACK_IMPORTED_MODULE_3__/* .PositionField */ .R.TOKEN0], bufferPercentage);
    const token1BalanceWithBuffer = (0,pages_Pool_Positions_create_hooks__WEBPACK_IMPORTED_MODULE_4__/* .useTokenBalanceWithBuffer */ .Cf)((_currencyBalances1 = currencyBalances) === null || _currencyBalances1 === void 0 ? void 0 : _currencyBalances1[types_position__WEBPACK_IMPORTED_MODULE_3__/* .PositionField */ .R.TOKEN1], bufferPercentage);
    const token0CurrencyInfo = (0,hooks_Tokens__WEBPACK_IMPORTED_MODULE_5__/* .useCurrencyInfo */ .J3)(token0);
    const token1CurrencyInfo = (0,hooks_Tokens__WEBPACK_IMPORTED_MODULE_5__/* .useCurrencyInfo */ .J3)(token1);
    const handleUserInput = (field)=>{
        return (newValue)=>{
            onUserInput(field, newValue);
        };
    };
    const handleOnSetMax = (field)=>{
        return (amount)=>{
            setFocusedInputField(field);
            onSetMax(field, amount);
        };
    };
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
        className: _cn2,
        children: [
            !deposit0Disabled && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                className: _cn3,
                children: [
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(uniswap_src_components_CurrencyInputPanel_CurrencyInputPanel__WEBPACK_IMPORTED_MODULE_6__.CurrencyInputPanel, {
                        focus: focusedInputField === types_position__WEBPACK_IMPORTED_MODULE_3__/* .PositionField */ .R.TOKEN0,
                        borderTopLeftRadius: "$rounded20",
                        borderTopRightRadius: "$rounded20",
                        borderBottomLeftRadius: token0UnderCardComponent ? "$rounded0" : "$rounded20",
                        borderBottomRightRadius: token0UnderCardComponent ? "$rounded0" : "$rounded20",
                        backgroundColor: "$surface2",
                        currencyInfo: token0CurrencyInfo,
                        currencyField: uniswap_src_types_currency__WEBPACK_IMPORTED_MODULE_7__.CurrencyField.INPUT,
                        currencyAmount: (_currencyAmounts = currencyAmounts) === null || _currencyAmounts === void 0 ? void 0 : _currencyAmounts[types_position__WEBPACK_IMPORTED_MODULE_3__/* .PositionField */ .R.TOKEN0],
                        currencyBalance: token0BalanceWithBuffer,
                        onSetExactAmount: handleUserInput(types_position__WEBPACK_IMPORTED_MODULE_3__/* .PositionField */ .R.TOKEN0),
                        onToggleIsFiatMode: ()=>void 0,
                        usdValue: (_currencyAmountsUSDValue = currencyAmountsUSDValue) === null || _currencyAmountsUSDValue === void 0 ? void 0 : _currencyAmountsUSDValue[types_position__WEBPACK_IMPORTED_MODULE_3__/* .PositionField */ .R.TOKEN0],
                        onSetPresetValue: handleOnSetMax(types_position__WEBPACK_IMPORTED_MODULE_3__/* .PositionField */ .R.TOKEN0),
                        value: (_formattedAmounts = formattedAmounts) === null || _formattedAmounts === void 0 ? void 0 : _formattedAmounts[types_position__WEBPACK_IMPORTED_MODULE_3__/* .PositionField */ .R.TOKEN0],
                        onPressIn: ()=>setFocusedInputField(types_position__WEBPACK_IMPORTED_MODULE_3__/* .PositionField */ .R.TOKEN0),
                        isLoading: amount0Loading
                    }),
                    token0UnderCardComponent && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(UnderCardComponent, {
                        children: token0UnderCardComponent
                    })
                ]
            }),
            !deposit1Disabled && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                className: _cn3,
                children: [
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(uniswap_src_components_CurrencyInputPanel_CurrencyInputPanel__WEBPACK_IMPORTED_MODULE_6__.CurrencyInputPanel, {
                        focus: focusedInputField === types_position__WEBPACK_IMPORTED_MODULE_3__/* .PositionField */ .R.TOKEN1,
                        py: "$spacing16",
                        borderTopLeftRadius: "$rounded20",
                        borderTopRightRadius: "$rounded20",
                        borderBottomLeftRadius: token1UnderCardComponent ? "$rounded0" : "$rounded20",
                        borderBottomRightRadius: token1UnderCardComponent ? "$rounded0" : "$rounded20",
                        backgroundColor: "$surface2",
                        currencyInfo: token1CurrencyInfo,
                        currencyField: uniswap_src_types_currency__WEBPACK_IMPORTED_MODULE_7__.CurrencyField.INPUT,
                        currencyAmount: (_currencyAmounts1 = currencyAmounts) === null || _currencyAmounts1 === void 0 ? void 0 : _currencyAmounts1[types_position__WEBPACK_IMPORTED_MODULE_3__/* .PositionField */ .R.TOKEN1],
                        currencyBalance: token1BalanceWithBuffer,
                        onSetExactAmount: handleUserInput(types_position__WEBPACK_IMPORTED_MODULE_3__/* .PositionField */ .R.TOKEN1),
                        onToggleIsFiatMode: ()=>void 0,
                        usdValue: (_currencyAmountsUSDValue1 = currencyAmountsUSDValue) === null || _currencyAmountsUSDValue1 === void 0 ? void 0 : _currencyAmountsUSDValue1[types_position__WEBPACK_IMPORTED_MODULE_3__/* .PositionField */ .R.TOKEN1],
                        onSetPresetValue: handleOnSetMax(types_position__WEBPACK_IMPORTED_MODULE_3__/* .PositionField */ .R.TOKEN1),
                        value: (_formattedAmounts1 = formattedAmounts) === null || _formattedAmounts1 === void 0 ? void 0 : _formattedAmounts1[types_position__WEBPACK_IMPORTED_MODULE_3__/* .PositionField */ .R.TOKEN1],
                        onPressIn: ()=>setFocusedInputField(types_position__WEBPACK_IMPORTED_MODULE_3__/* .PositionField */ .R.TOKEN1),
                        isLoading: amount1Loading
                    }),
                    token1UnderCardComponent && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(UnderCardComponent, {
                        children: token1UnderCardComponent
                    })
                ]
            })
        ]
    });
}
__webpack_require__(632846);


/***/ }),

/***/ 798599:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

// ESM COMPAT FLAG
__webpack_require__.r(__webpack_exports__);

// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  IncreaseLiquidityModal: () => (/* binding */ IncreaseLiquidityModal)
});

// EXTERNAL MODULE: ../../node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(384250);
// EXTERNAL MODULE: ../../node_modules/@uniswap/client-pools/dist/pools/v1/types_pb.js
var types_pb = __webpack_require__(630699);
// EXTERNAL MODULE: ./src/hooks/useAccount.ts
var useAccount = __webpack_require__(359352);
// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/hooks.tsx + 3 modules
var hooks = __webpack_require__(48657);
// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/utils.tsx
var utils = __webpack_require__(847291);
// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
;// CONCATENATED MODULE: ./src/components/IncreaseLiquidity/hooks.tsx






function useDerivedIncreaseLiquidityInfo(state, unwrapNativeCurrency) {
    const account = (0,useAccount/* useAccount */.m)();
    const { position: positionInfo, exactAmount, exactField } = state;
    if (!positionInfo) {
        throw new Error("no position available");
    }
    const currency0 = (0,utils/* getCurrencyWithOptionalUnwrap */.Q2)({
        currency: positionInfo.currency0Amount.currency,
        shouldUnwrap: unwrapNativeCurrency && positionInfo.version !== types_pb/* ProtocolVersion */.Qe.V4
    });
    const currency1 = (0,utils/* getCurrencyWithOptionalUnwrap */.Q2)({
        currency: positionInfo.currency1Amount.currency,
        shouldUnwrap: unwrapNativeCurrency && positionInfo.version !== types_pb/* ProtocolVersion */.Qe.V4
    });
    const depositInfoProps = (0,react.useMemo)(()=>{
        if (positionInfo.version === types_pb/* ProtocolVersion */.Qe.V2) {
            return {
                protocolVersion: types_pb/* ProtocolVersion */.Qe.V2,
                pair: positionInfo.pair,
                address: account.address,
                token0: currency0,
                token1: currency1,
                exactField,
                exactAmounts: {
                    [exactField]: exactAmount
                },
                deposit0Disabled: false,
                deposit1Disabled: false
            };
        }
        const { tickLower: tickLowerStr, tickUpper: tickUpperStr } = positionInfo;
        const tickLower = tickLowerStr ? parseInt(tickLowerStr) : void 0;
        const tickUpper = tickUpperStr ? parseInt(tickUpperStr) : void 0;
        const deposit0Disabled = Boolean(tickUpper && positionInfo.pool && positionInfo.pool.tickCurrent >= tickUpper);
        const deposit1Disabled = Boolean(tickLower && positionInfo.pool && positionInfo.pool.tickCurrent <= tickLower);
        if (positionInfo.version === types_pb/* ProtocolVersion */.Qe.V3) {
            return {
                protocolVersion: types_pb/* ProtocolVersion */.Qe.V3,
                pool: positionInfo.pool,
                address: account.address,
                tickLower,
                tickUpper,
                token0: currency0,
                token1: currency1,
                exactField,
                exactAmounts: {
                    [exactField]: exactAmount
                },
                deposit0Disabled,
                deposit1Disabled
            };
        }
        if (positionInfo.version === types_pb/* ProtocolVersion */.Qe.V4) {
            return {
                protocolVersion: types_pb/* ProtocolVersion */.Qe.V4,
                pool: positionInfo.pool,
                address: account.address,
                tickLower,
                tickUpper,
                token0: currency0,
                token1: currency1,
                exactField,
                exactAmounts: {
                    [exactField]: exactAmount
                },
                deposit0Disabled,
                deposit1Disabled
            };
        }
        return {
            protocolVersion: types_pb/* ProtocolVersion */.Qe.UNSPECIFIED,
            exactField,
            exactAmounts: {}
        };
    }, [
        account.address,
        exactAmount,
        exactField,
        positionInfo,
        currency0,
        currency1
    ]);
    const depositInfo = (0,hooks/* useDepositInfo */.Vi)(depositInfoProps);
    return (0,react.useMemo)(()=>({
            ...depositInfo,
            deposit0Disabled: depositInfoProps.deposit0Disabled,
            deposit1Disabled: depositInfoProps.deposit1Disabled
        }), [
        depositInfo,
        depositInfoProps.deposit0Disabled,
        depositInfoProps.deposit1Disabled
    ]);
}

// EXTERNAL MODULE: ./src/components/Liquidity/hooks.ts + 2 modules
var Liquidity_hooks = __webpack_require__(575171);
// EXTERNAL MODULE: ./src/types/position.ts
var types_position = __webpack_require__(677169);
;// CONCATENATED MODULE: ./src/components/IncreaseLiquidity/IncreaseLiquidityContext.tsx






var IncreaseLiquidityStep = /* @__PURE__ */ ((IncreaseLiquidityStep2)=>{
    IncreaseLiquidityStep2[IncreaseLiquidityStep2["Input"] = 0] = "Input";
    IncreaseLiquidityStep2[IncreaseLiquidityStep2["Review"] = 1] = "Review";
    return IncreaseLiquidityStep2;
})(IncreaseLiquidityStep || {});
const DEFAULT_INCREASE_LIQUIDITY_STATE = {
    step: 0 /* Input */ ,
    exactField: types_position/* PositionField */.R.TOKEN0
};
const IncreaseLiquidityContext = /*#__PURE__*/ (0,react.createContext)({
    step: 0 /* Input */ ,
    setStep: ()=>void 0,
    increaseLiquidityState: DEFAULT_INCREASE_LIQUIDITY_STATE,
    derivedIncreaseLiquidityInfo: {},
    setIncreaseLiquidityState: ()=>void 0,
    unwrapNativeCurrency: true,
    setUnwrapNativeCurrency: ()=>void 0,
    currentTransactionStep: void 0,
    setCurrentTransactionStep: ()=>void 0
});
function useIncreaseLiquidityContext() {
    return (0,react.useContext)(IncreaseLiquidityContext);
}
function IncreaseLiquidityContextProvider({ children }) {
    const positionInfo = (0,Liquidity_hooks/* useModalLiquidityInitialState */.i4)();
    const [step, setStep] = (0,react.useState)(0 /* Input */ );
    const [unwrapNativeCurrency, setUnwrapNativeCurrency] = (0,react.useState)(true);
    const [increaseLiquidityState, setIncreaseLiquidityState] = (0,react.useState)({
        ...DEFAULT_INCREASE_LIQUIDITY_STATE,
        position: positionInfo
    });
    const [currentTransactionStep, setCurrentTransactionStep] = (0,react.useState)();
    const derivedIncreaseLiquidityInfo = useDerivedIncreaseLiquidityInfo(increaseLiquidityState, unwrapNativeCurrency);
    const value = (0,react.useMemo)(()=>({
            step,
            setStep,
            increaseLiquidityState,
            setIncreaseLiquidityState,
            derivedIncreaseLiquidityInfo,
            unwrapNativeCurrency,
            setUnwrapNativeCurrency,
            currentTransactionStep,
            setCurrentTransactionStep
        }), [
        increaseLiquidityState,
        derivedIncreaseLiquidityInfo,
        step,
        unwrapNativeCurrency,
        currentTransactionStep
    ]);
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(IncreaseLiquidityContext.Provider, {
        value: value,
        children: children
    });
}

// EXTERNAL MODULE: ../../packages/sdk-core/src/index.ts
var src = __webpack_require__(100760);
// EXTERNAL MODULE: ./src/components/Liquidity/hooks/useDependentAmountFallback.ts
var useDependentAmountFallback = __webpack_require__(820740);
// EXTERNAL MODULE: ./src/components/Liquidity/utils.tsx + 1 modules
var Liquidity_utils = __webpack_require__(643054);
// EXTERNAL MODULE: ./src/constants/misc.ts
var misc = __webpack_require__(377503);
// EXTERNAL MODULE: ../../packages/uniswap/src/contexts/UniswapContext.tsx
var UniswapContext = __webpack_require__(973245);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/apiClients/tradingApi/useCheckLpApprovalQuery.ts
var useCheckLpApprovalQuery = __webpack_require__(5815);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/apiClients/tradingApi/useIncreaseLpPositionCalldataQuery.ts
var useIncreaseLpPositionCalldataQuery = __webpack_require__(669931);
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
// EXTERNAL MODULE: ../../packages/uniswap/src/features/tokens/useCurrencyInfo.ts
var useCurrencyInfo = __webpack_require__(195383);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/transactions/components/settings/contexts/TransactionSettingsContext.tsx
var TransactionSettingsContext = __webpack_require__(896286);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/transactions/liquidity/types.ts
var types = __webpack_require__(376882);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/transactions/liquidity/utils.ts
var liquidity_utils = __webpack_require__(116840);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/transactions/steps/types.ts
var steps_types = __webpack_require__(371116);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/transactions/swap/types/swapTxAndGasInfo.ts
var swapTxAndGasInfo = __webpack_require__(12363);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/transactions/swap/utils/trade.ts
var trade = __webpack_require__(989866);
// EXTERNAL MODULE: ../../packages/uniswap/src/utils/currencyId.ts
var currencyId = __webpack_require__(119547);
// EXTERNAL MODULE: ../../packages/utilities/src/logger/logger.ts + 1 modules
var logger = __webpack_require__(601332);
// EXTERNAL MODULE: ../../packages/utilities/src/time/time.ts + 1 modules
var time = __webpack_require__(87602);
// EXTERNAL MODULE: ../../node_modules/wagmi/dist/esm/hooks/useAccount.js + 1 modules
var hooks_useAccount = __webpack_require__(558082);
;// CONCATENATED MODULE: ./src/components/IncreaseLiquidity/IncreaseLiquidityTxContext.tsx






























const IncreaseLiquidityTxContext = /*#__PURE__*/ (0,react.createContext)(void 0);
function IncreaseLiquidityTxContextProvider({ children }) {
    var _positionInfo, _useUniswapContext_getGeneratePermitAsTransaction, _useUniswapContext, _positionInfo1, _positionInfo2, _positionInfo_liquidityToken, _positionInfo3, _positionInfo4, _positionInfo5, _positionInfo6, _positionInfo7, _positionInfo8, _positionInfo9, _currentTransactionStep, _currentTransactionStep1, _increaseCalldata_increase, _increaseCalldata, _currencyAmounts, _currencyAmounts1;
    const positionInfo = (0,Liquidity_hooks/* useModalLiquidityInitialState */.i4)();
    const { derivedIncreaseLiquidityInfo, increaseLiquidityState, currentTransactionStep } = useIncreaseLiquidityContext();
    const { customDeadline, customSlippageTolerance } = (0,TransactionSettingsContext.useTransactionSettingsContext)();
    const [hasIncreaseErrorResponse, setHasIncreaseErrorResponse] = (0,react.useState)(false);
    const generatePermitAsTransaction = (_useUniswapContext_getGeneratePermitAsTransaction = (_useUniswapContext = (0,UniswapContext.useUniswapContext)()).getGeneratePermitAsTransaction) === null || _useUniswapContext_getGeneratePermitAsTransaction === void 0 ? void 0 : _useUniswapContext_getGeneratePermitAsTransaction.call(_useUniswapContext, (_positionInfo = positionInfo) === null || _positionInfo === void 0 ? void 0 : _positionInfo.chainId);
    const { currencyAmounts, error } = derivedIncreaseLiquidityInfo;
    const { exactField } = increaseLiquidityState;
    const account = (0,hooks_useAccount/* useAccount */.m)();
    const increaseLiquidityApprovalParams = (0,react.useMemo)(()=>{
        var _currencyAmounts, _currencyAmounts1, _currencyAmounts_TOKEN0, _currencyAmounts2, _currencyAmounts_TOKEN1, _currencyAmounts3;
        if (!positionInfo || !account.address || !((_currencyAmounts = currencyAmounts) === null || _currencyAmounts === void 0 ? void 0 : _currencyAmounts.TOKEN0) || !((_currencyAmounts1 = currencyAmounts) === null || _currencyAmounts1 === void 0 ? void 0 : _currencyAmounts1.TOKEN1)) {
            return void 0;
        }
        return {
            simulateTransaction: true,
            walletAddress: account.address,
            chainId: positionInfo.currency0Amount.currency.chainId,
            protocol: (0,Liquidity_utils/* getProtocolItems */.WF)(positionInfo.version),
            token0: (0,utils/* getCurrencyAddressForTradingApi */.d2)(positionInfo.currency0Amount.currency),
            token1: (0,utils/* getCurrencyAddressForTradingApi */.d2)(positionInfo.currency1Amount.currency),
            amount0: (_currencyAmounts2 = currencyAmounts) === null || _currencyAmounts2 === void 0 ? void 0 : (_currencyAmounts_TOKEN0 = _currencyAmounts2.TOKEN0) === null || _currencyAmounts_TOKEN0 === void 0 ? void 0 : _currencyAmounts_TOKEN0.quotient.toString(),
            amount1: (_currencyAmounts3 = currencyAmounts) === null || _currencyAmounts3 === void 0 ? void 0 : (_currencyAmounts_TOKEN1 = _currencyAmounts3.TOKEN1) === null || _currencyAmounts_TOKEN1 === void 0 ? void 0 : _currencyAmounts_TOKEN1.quotient.toString(),
            generatePermitAsTransaction: positionInfo.version === types_pb/* ProtocolVersion */.Qe.V4 ? generatePermitAsTransaction : void 0
        };
    }, [
        positionInfo,
        account.address,
        currencyAmounts,
        generatePermitAsTransaction
    ]);
    const { data: increaseLiquidityTokenApprovals, isLoading: approvalLoading, error: approvalError, refetch: approvalRefetch } = (0,useCheckLpApprovalQuery/* useCheckLpApprovalQuery */.F)({
        params: increaseLiquidityApprovalParams,
        staleTime: 5 * time.ONE_SECOND_MS,
        enabled: !!increaseLiquidityApprovalParams && !error
    });
    if (approvalError) {
        const message = (0,liquidity_utils.parseErrorMessageTitle)(approvalError, {
            defaultTitle: "unknown CheckLpApprovalQuery"
        });
        (0,logger.getLogger)().error(message, {
            tags: {
                file: "IncreaseLiquidityTxContext",
                function: "useEffect"
            }
        });
    }
    const { token0Approval, token1Approval, positionTokenApproval, permitData, gasFeeToken0Approval, gasFeeToken1Approval, gasFeePositionTokenApproval, token0Cancel, token1Cancel, token0PermitTransaction, token1PermitTransaction, gasFeeToken0Permit, gasFeeToken1Permit } = increaseLiquidityTokenApprovals ?? {};
    const gasFeeToken0USD = (0,gas_hooks.useUSDCurrencyAmountOfGasFee)((_positionInfo1 = positionInfo) === null || _positionInfo1 === void 0 ? void 0 : _positionInfo1.currency0Amount.currency.chainId, gasFeeToken0Approval);
    const gasFeeToken1USD = (0,gas_hooks.useUSDCurrencyAmountOfGasFee)((_positionInfo2 = positionInfo) === null || _positionInfo2 === void 0 ? void 0 : _positionInfo2.currency1Amount.currency.chainId, gasFeeToken1Approval);
    const gasFeeLiquidityTokenUSD = (0,gas_hooks.useUSDCurrencyAmountOfGasFee)((_positionInfo3 = positionInfo) === null || _positionInfo3 === void 0 ? void 0 : (_positionInfo_liquidityToken = _positionInfo3.liquidityToken) === null || _positionInfo_liquidityToken === void 0 ? void 0 : _positionInfo_liquidityToken.chainId, gasFeePositionTokenApproval);
    const gasFeeToken0PermitUSD = (0,gas_hooks.useUSDCurrencyAmountOfGasFee)((_positionInfo4 = positionInfo) === null || _positionInfo4 === void 0 ? void 0 : _positionInfo4.currency1Amount.currency.chainId, gasFeeToken0Permit);
    const gasFeeToken1PermitUSD = (0,gas_hooks.useUSDCurrencyAmountOfGasFee)((_positionInfo5 = positionInfo) === null || _positionInfo5 === void 0 ? void 0 : _positionInfo5.currency1Amount.currency.chainId, gasFeeToken1Permit);
    const approvalsNeeded = !approvalLoading && Boolean(permitData || token0Approval || token1Approval || positionTokenApproval || token0PermitTransaction || token1PermitTransaction);
    const increaseCalldataQueryParams = (0,react.useMemo)(()=>{
        var _positionInfo, _currencyAmounts, _currencyAmounts1, _positionInfo_pool_sqrtRatioX96, _positionInfo_pool, _positionInfo_pool1;
        const apiProtocolItems = (0,Liquidity_utils/* getProtocolItems */.WF)((_positionInfo = positionInfo) === null || _positionInfo === void 0 ? void 0 : _positionInfo.version);
        if (!positionInfo || !account.address || !apiProtocolItems || !((_currencyAmounts = currencyAmounts) === null || _currencyAmounts === void 0 ? void 0 : _currencyAmounts.TOKEN0) || !((_currencyAmounts1 = currencyAmounts) === null || _currencyAmounts1 === void 0 ? void 0 : _currencyAmounts1.TOKEN1)) {
            return void 0;
        }
        const token0 = currencyAmounts.TOKEN0.currency;
        const token1 = currencyAmounts.TOKEN1.currency;
        const amount0 = currencyAmounts.TOKEN0.quotient.toString();
        const amount1 = currencyAmounts.TOKEN1.quotient.toString();
        const [independentAmount, dependentAmount2] = exactField === types_position/* PositionField */.R.TOKEN0 ? [
            amount0,
            amount1
        ] : [
            amount1,
            amount0
        ];
        const independentToken = exactField === types_position/* PositionField */.R.TOKEN0 ? _generated_.IndependentToken.TOKEN_0 : _generated_.IndependentToken.TOKEN_1;
        const poolSqrtRatioX96 = positionInfo.version === types_pb/* ProtocolVersion */.Qe.V3 || positionInfo.version === types_pb/* ProtocolVersion */.Qe.V4 ? (_positionInfo_pool = positionInfo.pool) === null || _positionInfo_pool === void 0 ? void 0 : (_positionInfo_pool_sqrtRatioX96 = _positionInfo_pool.sqrtRatioX96) === null || _positionInfo_pool_sqrtRatioX96 === void 0 ? void 0 : _positionInfo_pool_sqrtRatioX96.toString() : void 0;
        const poolCurrentTick = positionInfo.version === types_pb/* ProtocolVersion */.Qe.V3 || positionInfo.version === types_pb/* ProtocolVersion */.Qe.V4 ? (_positionInfo_pool1 = positionInfo.pool) === null || _positionInfo_pool1 === void 0 ? void 0 : _positionInfo_pool1.tickCurrent : void 0;
        return {
            simulateTransaction: !approvalsNeeded,
            protocol: apiProtocolItems,
            tokenId: positionInfo.tokenId ? Number(positionInfo.tokenId) : void 0,
            walletAddress: account.address,
            chainId: positionInfo.currency0Amount.currency.chainId,
            amount0,
            amount1,
            independentAmount,
            independentToken,
            defaultDependentAmount: positionInfo.version === types_pb/* ProtocolVersion */.Qe.V2 ? dependentAmount2 : void 0,
            sqrtRatioX96: poolSqrtRatioX96,
            currentTick: poolCurrentTick,
            position: {
                tickLower: positionInfo.tickLower ? Number(positionInfo.tickLower) : void 0,
                tickUpper: positionInfo.tickUpper ? Number(positionInfo.tickUpper) : void 0,
                pool: {
                    token0: token0.isNative ? misc/* ZERO_ADDRESS */.r_ : token0.address,
                    token1: token1.isNative ? misc/* ZERO_ADDRESS */.r_ : token1.address,
                    fee: positionInfo.feeTier ? Number(positionInfo.feeTier) : void 0,
                    tickSpacing: positionInfo.tickSpacing ? Number(positionInfo.tickSpacing) : void 0,
                    hooks: positionInfo.v4hook
                }
            },
            slippageTolerance: customSlippageTolerance
        };
    }, [
        account,
        positionInfo,
        currencyAmounts,
        approvalsNeeded,
        customSlippageTolerance,
        exactField
    ]);
    const currency0Info = (0,useCurrencyInfo.useCurrencyInfo)((0,currencyId.currencyId)((_positionInfo6 = positionInfo) === null || _positionInfo6 === void 0 ? void 0 : _positionInfo6.currency0Amount.currency));
    const currency1Info = (0,useCurrencyInfo.useCurrencyInfo)((0,currencyId.currencyId)((_positionInfo7 = positionInfo) === null || _positionInfo7 === void 0 ? void 0 : _positionInfo7.currency1Amount.currency));
    const token0FoTError = (0,Liquidity_utils/* hasLPFoTTransferError */.sk)(currency0Info, (_positionInfo8 = positionInfo) === null || _positionInfo8 === void 0 ? void 0 : _positionInfo8.version);
    const token1FoTError = (0,Liquidity_utils/* hasLPFoTTransferError */.sk)(currency1Info, (_positionInfo9 = positionInfo) === null || _positionInfo9 === void 0 ? void 0 : _positionInfo9.version);
    const fotErrorToken = token0FoTError || token1FoTError;
    const isUserCommittedToIncrease = ((_currentTransactionStep = currentTransactionStep) === null || _currentTransactionStep === void 0 ? void 0 : _currentTransactionStep.step.type) === steps_types.TransactionStepType.IncreasePositionTransaction || ((_currentTransactionStep1 = currentTransactionStep) === null || _currentTransactionStep1 === void 0 ? void 0 : _currentTransactionStep1.step.type) === steps_types.TransactionStepType.IncreasePositionTransactionAsync;
    const isQueryEnabled = !isUserCommittedToIncrease && !error && !approvalLoading && !approvalError && Boolean(increaseCalldataQueryParams) && !fotErrorToken;
    const { data: increaseCalldata, isLoading: isCalldataLoading, error: calldataError, refetch: calldataRefetch } = (0,useIncreaseLpPositionCalldataQuery/* useIncreaseLpPositionCalldataQuery */.M)({
        params: increaseCalldataQueryParams,
        deadlineInMinutes: customDeadline,
        refetchInterval: hasIncreaseErrorResponse ? false : 5 * time.ONE_SECOND_MS,
        retry: false,
        enabled: isQueryEnabled
    });
    (0,react.useEffect)(()=>{
        setHasIncreaseErrorResponse(!!calldataError);
    }, [
        calldataError,
        increaseCalldataQueryParams
    ]);
    const { increase, gasFee: actualGasFee, dependentAmount } = increaseCalldata || {};
    if (calldataError) {
        const message = (0,liquidity_utils.parseErrorMessageTitle)(calldataError, {
            defaultTitle: "unknown IncreaseLpPositionCalldataQuery"
        });
        (0,logger.getLogger)().error(message, {
            tags: {
                file: "IncreaseLiquidityTxContext",
                function: "useEffect"
            }
        });
        if (increaseCalldataQueryParams) {
            (0,send_web.sendAnalyticsEvent)(events.InterfaceEventNameLocal.IncreaseLiquidityFailed, {
                message,
                ...increaseCalldataQueryParams
            });
        }
    }
    const fallbackDependentAmount = (0,useDependentAmountFallback/* useIncreasePositionDependentAmountFallback */.Vi)(increaseCalldataQueryParams, isQueryEnabled && Boolean(calldataError));
    const { value: calculatedGasFee } = (0,gas_hooks.useTransactionGasFee)(increase, !!actualGasFee);
    const increaseGasFeeUsd = (0,gas_hooks.useUSDCurrencyAmountOfGasFee)((0,chains_utils.toSupportedChainId)((_increaseCalldata = increaseCalldata) === null || _increaseCalldata === void 0 ? void 0 : (_increaseCalldata_increase = _increaseCalldata.increase) === null || _increaseCalldata_increase === void 0 ? void 0 : _increaseCalldata_increase.chainId) ?? void 0, actualGasFee || calculatedGasFee);
    const increaseLiquidityTxContext = (0,react.useMemo)(()=>{
        var _currencyAmounts, _currencyAmounts1, _positionInfo, _currencyAmounts2, _currencyAmounts3;
        if (!positionInfo || approvalLoading || isCalldataLoading || !increaseCalldata || !((_currencyAmounts = currencyAmounts) === null || _currencyAmounts === void 0 ? void 0 : _currencyAmounts.TOKEN0) || !((_currencyAmounts1 = currencyAmounts) === null || _currencyAmounts1 === void 0 ? void 0 : _currencyAmounts1.TOKEN1)) {
            return void 0;
        }
        const approveToken0Request = (0,trade.validateTransactionRequest)(token0Approval);
        const approveToken1Request = (0,trade.validateTransactionRequest)(token1Approval);
        const approvePositionTokenRequest = (0,trade.validateTransactionRequest)(positionTokenApproval);
        const revokeToken0Request = (0,trade.validateTransactionRequest)(token0Cancel);
        const revokeToken1Request = (0,trade.validateTransactionRequest)(token1Cancel);
        const permit = (0,trade.validatePermit)(permitData);
        const unsigned = Boolean(permitData);
        const txRequest = (0,trade.validateTransactionRequest)(increase);
        const validatedToken0PermitTx = (0,trade.validateTransactionRequest)(token0PermitTransaction);
        const validatedToken1PermitTx = (0,trade.validateTransactionRequest)(token1PermitTransaction);
        return {
            type: types.LiquidityTransactionType.Increase,
            protocolVersion: (_positionInfo = positionInfo) === null || _positionInfo === void 0 ? void 0 : _positionInfo.version,
            action: {
                type: types.LiquidityTransactionType.Increase,
                currency0Amount: (_currencyAmounts2 = currencyAmounts) === null || _currencyAmounts2 === void 0 ? void 0 : _currencyAmounts2.TOKEN0,
                currency1Amount: (_currencyAmounts3 = currencyAmounts) === null || _currencyAmounts3 === void 0 ? void 0 : _currencyAmounts3.TOKEN1,
                liquidityToken: positionInfo.liquidityToken
            },
            approveToken0Request,
            approveToken1Request,
            approvePositionTokenRequest,
            revokeToken0Request,
            revokeToken1Request,
            permit: permit ? {
                method: swapTxAndGasInfo.PermitMethod.TypedData,
                typedData: permit
            } : void 0,
            // TODO: make a PermitMethod.Transaction one if we get them from BE
            token0PermitTransaction: validatedToken0PermitTx,
            token1PermitTransaction: validatedToken1PermitTx,
            positionTokenPermitTransaction: void 0,
            increasePositionRequestArgs: {
                ...increaseCalldataQueryParams,
                batchPermitData: permitData ?? void 0
            },
            txRequest,
            unsigned
        };
    }, [
        positionInfo,
        approvalLoading,
        isCalldataLoading,
        increaseCalldata,
        (_currencyAmounts = currencyAmounts) === null || _currencyAmounts === void 0 ? void 0 : _currencyAmounts.TOKEN0,
        (_currencyAmounts1 = currencyAmounts) === null || _currencyAmounts1 === void 0 ? void 0 : _currencyAmounts1.TOKEN1,
        token0Approval,
        token1Approval,
        positionTokenApproval,
        token0Cancel,
        token1Cancel,
        permitData,
        increase,
        token0PermitTransaction,
        token1PermitTransaction,
        increaseCalldataQueryParams
    ]);
    const totalGasFee = (0,react.useMemo)(()=>{
        const fees = [
            gasFeeToken0USD,
            gasFeeToken1USD,
            gasFeeLiquidityTokenUSD,
            increaseGasFeeUsd,
            gasFeeToken0PermitUSD,
            gasFeeToken1PermitUSD
        ];
        return fees.reduce((total, fee)=>{
            if (fee && total) {
                return total.add(fee);
            }
            return total || fee;
        });
    }, [
        gasFeeToken0USD,
        gasFeeToken1USD,
        gasFeeLiquidityTokenUSD,
        increaseGasFeeUsd,
        gasFeeToken0PermitUSD,
        gasFeeToken1PermitUSD
    ]);
    const value = {
        txInfo: increaseLiquidityTxContext,
        gasFeeEstimateUSD: totalGasFee ?? void 0,
        // in some cases there is an error with create but createCalldata still has a cached value
        dependentAmount: calldataError && dependentAmount ? dependentAmount : fallbackDependentAmount,
        error: (0,liquidity_utils.getErrorMessageToDisplay)({
            approvalError,
            calldataError
        }),
        refetch: approvalError ? approvalRefetch : calldataError ? calldataRefetch : void 0,
        fotErrorToken
    };
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(IncreaseLiquidityTxContext.Provider, {
        value: value,
        children: children
    });
}
const useIncreaseLiquidityTxContext = ()=>{
    const increaseContext = (0,react.useContext)(IncreaseLiquidityTxContext);
    if (!increaseContext) {
        throw new Error("`useIncreaseLiquidityTxContext` must be used inside of `IncreaseLiquidityTxContextProvider`");
    }
    return increaseContext;
};

// EXTERNAL MODULE: ./src/components/Liquidity/TokenInfo.tsx
var TokenInfo = __webpack_require__(156912);
// EXTERNAL MODULE: ./src/components/Liquidity/analytics.ts
var analytics = __webpack_require__(906442);
// EXTERNAL MODULE: ./src/components/swap/DetailLineItem.tsx
var DetailLineItem = __webpack_require__(330424);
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
;// CONCATENATED MODULE: ./src/components/IncreaseLiquidity/IncreaseLiquidityReview.tsx


const _cn7 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row ";
const _cn6 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap52 _alignItems-center ";
const _cn5 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap52 ";
const _cn4 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap56 _pr-t-space-pad1331704925 _pl-t-space-pad1331704925 _pb-t-space-pad1331704929 ";
const _cn3 = "  is_Separator _display-flex _alignItems-stretch _flexDirection-column _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _borderTopColor-surface3 _borderRightColor-surface3 _borderBottomColor-surface3 _borderLeftColor-surface3 _flexShrink-1 _borderTopWidth-0px _borderRightWidth-0px _borderBottomWidth-1px _borderLeftWidth-0px _flexGrow-1 _height-0px _maxHeight-0px _mr-t-space-pad1331704925 _ml-t-space-pad1331704925 _borderBottomStyle-solid _borderTopStyle-solid _borderLeftStyle-solid _borderRightStyle-solid ";
const _cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap1573 _pr-t-space-pad1331704925 _pl-t-space-pad1331704925 _pt-t-space-pad1331704929 ";
const _cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap1569 ";


























function IncreaseLiquidityReview({ onClose }) {
    var _currencyAmounts_TOKEN0, _currencyAmounts, _currencyAmounts_TOKEN1, _currencyAmounts1, _updatedCurrencyAmounts, _updatedCurrencyAmounts1, _updatedCurrencyAmounts2, _updatedUSDAmounts, _updatedCurrencyAmounts3, _updatedUSDAmounts1;
    const { t } = (0,es.useTranslation)();
    const dispatch = (0,react_redux_es.useDispatch)();
    const selectChain = (0,useSelectChain/* default */.Z)();
    const connectedAccount = (0,useAccount/* useAccount */.m)();
    const startChainId = connectedAccount.chainId;
    const account = (0,UniswapContext.useAccountMeta)();
    const trace = (0,TraceContext.useTrace)();
    const { formatCurrencyAmount, formatPercent } = (0,LocalizationContext.useLocalizationContext)();
    const { derivedIncreaseLiquidityInfo, increaseLiquidityState, currentTransactionStep, setCurrentTransactionStep } = useIncreaseLiquidityContext();
    const { txInfo, gasFeeEstimateUSD, dependentAmount } = useIncreaseLiquidityTxContext();
    const { exactField } = increaseLiquidityState;
    const { currencyAmounts, currencyAmountsUSDValue, deposit0Disabled, deposit1Disabled } = derivedIncreaseLiquidityInfo;
    const { updatedCurrencyAmounts, updatedUSDAmounts } = (0,useDependentAmountFallback/* useUpdatedAmountsFromDependentAmount */.sV)({
        token0: (_currencyAmounts = currencyAmounts) === null || _currencyAmounts === void 0 ? void 0 : (_currencyAmounts_TOKEN0 = _currencyAmounts.TOKEN0) === null || _currencyAmounts_TOKEN0 === void 0 ? void 0 : _currencyAmounts_TOKEN0.currency,
        token1: (_currencyAmounts1 = currencyAmounts) === null || _currencyAmounts1 === void 0 ? void 0 : (_currencyAmounts_TOKEN1 = _currencyAmounts1.TOKEN1) === null || _currencyAmounts_TOKEN1 === void 0 ? void 0 : _currencyAmounts_TOKEN1.currency,
        dependentAmount,
        exactField,
        currencyAmounts,
        currencyAmountsUSDValue,
        deposit0Disabled: deposit0Disabled || false,
        deposit1Disabled: deposit1Disabled || false
    });
    const [steps, setSteps] = (0,react.useState)([]);
    if (!increaseLiquidityState.position) {
        throw new Error("a position must be defined");
    }
    const { version, poolId, currency0Amount, currency1Amount, feeTier, chainId } = increaseLiquidityState.position;
    const currentPrice = (0,Liquidity_hooks/* usePositionCurrentPrice */.K_)(increaseLiquidityState.position);
    const poolTokenPercentage = (0,Liquidity_hooks/* useGetPoolTokenPercentage */.qz)(increaseLiquidityState.position);
    const newToken0Amount = (0,react.useMemo)(()=>{
        var _updatedCurrencyAmounts, _updatedCurrencyAmounts_TOKEN0, _updatedCurrencyAmounts1, _updatedCurrencyAmounts_TOKEN01, _updatedCurrencyAmounts2;
        if (!((_updatedCurrencyAmounts = updatedCurrencyAmounts) === null || _updatedCurrencyAmounts === void 0 ? void 0 : _updatedCurrencyAmounts.TOKEN0)) {
            return void 0;
        }
        const additionalToken0Amount = src.CurrencyAmount.fromRawAmount((_updatedCurrencyAmounts1 = updatedCurrencyAmounts) === null || _updatedCurrencyAmounts1 === void 0 ? void 0 : (_updatedCurrencyAmounts_TOKEN0 = _updatedCurrencyAmounts1.TOKEN0) === null || _updatedCurrencyAmounts_TOKEN0 === void 0 ? void 0 : _updatedCurrencyAmounts_TOKEN0.currency, currency0Amount.quotient);
        return (_updatedCurrencyAmounts2 = updatedCurrencyAmounts) === null || _updatedCurrencyAmounts2 === void 0 ? void 0 : (_updatedCurrencyAmounts_TOKEN01 = _updatedCurrencyAmounts2.TOKEN0) === null || _updatedCurrencyAmounts_TOKEN01 === void 0 ? void 0 : _updatedCurrencyAmounts_TOKEN01.add(additionalToken0Amount);
    }, [
        currency0Amount,
        (_updatedCurrencyAmounts = updatedCurrencyAmounts) === null || _updatedCurrencyAmounts === void 0 ? void 0 : _updatedCurrencyAmounts.TOKEN0
    ]);
    const newToken0AmountUSD = (0,useUSDCPrice.useUSDCValue)(newToken0Amount);
    const newToken1Amount = (0,react.useMemo)(()=>{
        var _updatedCurrencyAmounts, _updatedCurrencyAmounts_TOKEN1, _updatedCurrencyAmounts1, _updatedCurrencyAmounts_TOKEN11, _updatedCurrencyAmounts2;
        if (!((_updatedCurrencyAmounts = updatedCurrencyAmounts) === null || _updatedCurrencyAmounts === void 0 ? void 0 : _updatedCurrencyAmounts.TOKEN1)) {
            return void 0;
        }
        const additionalToken1Amount = src.CurrencyAmount.fromRawAmount((_updatedCurrencyAmounts1 = updatedCurrencyAmounts) === null || _updatedCurrencyAmounts1 === void 0 ? void 0 : (_updatedCurrencyAmounts_TOKEN1 = _updatedCurrencyAmounts1.TOKEN1) === null || _updatedCurrencyAmounts_TOKEN1 === void 0 ? void 0 : _updatedCurrencyAmounts_TOKEN1.currency, currency1Amount.quotient);
        return (_updatedCurrencyAmounts2 = updatedCurrencyAmounts) === null || _updatedCurrencyAmounts2 === void 0 ? void 0 : (_updatedCurrencyAmounts_TOKEN11 = _updatedCurrencyAmounts2.TOKEN1) === null || _updatedCurrencyAmounts_TOKEN11 === void 0 ? void 0 : _updatedCurrencyAmounts_TOKEN11.add(additionalToken1Amount);
    }, [
        currency1Amount,
        (_updatedCurrencyAmounts1 = updatedCurrencyAmounts) === null || _updatedCurrencyAmounts1 === void 0 ? void 0 : _updatedCurrencyAmounts1.TOKEN1
    ]);
    const newToken1AmountUSD = (0,useUSDCPrice.useUSDCValue)(newToken1Amount);
    const onFailure = ()=>{
        setCurrentTransactionStep(void 0);
    };
    const onSuccess = ()=>{
        setSteps([]);
        setCurrentTransactionStep(void 0);
        onClose();
    };
    const onIncreaseLiquidity = ()=>{
        var _account, _currencyAmounts, _currencyAmounts_TOKEN0, _currencyAmounts1, _currencyAmounts_TOKEN1, _currencyAmounts2, _currencyAmountsUSDValue, _currencyAmountsUSDValue1, _currencyAmounts_TOKEN0_quotient, _currencyAmounts3, _currencyAmounts_TOKEN1_quotient, _currencyAmounts4;
        const isValidTx = (0,types.isValidLiquidityTxContext)(txInfo);
        if (!account || ((_account = account) === null || _account === void 0 ? void 0 : _account.type) !== accounts_types.AccountType.SignerMnemonic || !isValidTx || !increaseLiquidityState.position || !((_currencyAmounts = currencyAmounts) === null || _currencyAmounts === void 0 ? void 0 : _currencyAmounts.TOKEN0) || !currencyAmounts.TOKEN1) {
            return;
        }
        dispatch(liquiditySaga/* liquiditySaga */.h.actions.trigger({
            selectChain,
            startChainId,
            account,
            liquidityTxContext: txInfo,
            setCurrentStep: setCurrentTransactionStep,
            setSteps,
            onSuccess,
            onFailure,
            analytics: {
                ...(0,analytics/* getLPBaseAnalyticsProperties */.l)({
                    trace,
                    fee: feeTier,
                    version,
                    poolId,
                    currency0: (_currencyAmounts1 = currencyAmounts) === null || _currencyAmounts1 === void 0 ? void 0 : (_currencyAmounts_TOKEN0 = _currencyAmounts1.TOKEN0) === null || _currencyAmounts_TOKEN0 === void 0 ? void 0 : _currencyAmounts_TOKEN0.currency,
                    currency1: (_currencyAmounts2 = currencyAmounts) === null || _currencyAmounts2 === void 0 ? void 0 : (_currencyAmounts_TOKEN1 = _currencyAmounts2.TOKEN1) === null || _currencyAmounts_TOKEN1 === void 0 ? void 0 : _currencyAmounts_TOKEN1.currency,
                    currency0AmountUsd: (_currencyAmountsUSDValue = currencyAmountsUSDValue) === null || _currencyAmountsUSDValue === void 0 ? void 0 : _currencyAmountsUSDValue.TOKEN0,
                    currency1AmountUsd: (_currencyAmountsUSDValue1 = currencyAmountsUSDValue) === null || _currencyAmountsUSDValue1 === void 0 ? void 0 : _currencyAmountsUSDValue1.TOKEN1
                }),
                expectedAmountBaseRaw: ((_currencyAmounts3 = currencyAmounts) === null || _currencyAmounts3 === void 0 ? void 0 : (_currencyAmounts_TOKEN0_quotient = _currencyAmounts3.TOKEN0.quotient) === null || _currencyAmounts_TOKEN0_quotient === void 0 ? void 0 : _currencyAmounts_TOKEN0_quotient.toString()) ?? "-",
                expectedAmountQuoteRaw: ((_currencyAmounts4 = currencyAmounts) === null || _currencyAmounts4 === void 0 ? void 0 : (_currencyAmounts_TOKEN1_quotient = _currencyAmounts4.TOKEN1.quotient) === null || _currencyAmounts_TOKEN1_quotient === void 0 ? void 0 : _currencyAmounts_TOKEN1_quotient.toString()) ?? "-",
                createPosition: false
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
                        currencyAmount: (_updatedCurrencyAmounts2 = updatedCurrencyAmounts) === null || _updatedCurrencyAmounts2 === void 0 ? void 0 : _updatedCurrencyAmounts2.TOKEN0,
                        currencyUSDAmount: (_updatedUSDAmounts = updatedUSDAmounts) === null || _updatedUSDAmounts === void 0 ? void 0 : _updatedUSDAmounts.TOKEN0
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                        variant: "body3",
                        color: "$neutral2",
                        children: t("common.and")
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(TokenInfo/* TokenInfo */.s, {
                        currencyAmount: (_updatedCurrencyAmounts3 = updatedCurrencyAmounts) === null || _updatedCurrencyAmounts3 === void 0 ? void 0 : _updatedCurrencyAmounts3.TOKEN1,
                        currencyUSDAmount: (_updatedUSDAmounts1 = updatedUSDAmounts) === null || _updatedUSDAmounts1 === void 0 ? void 0 : _updatedUSDAmounts1.TOKEN1
                    })
                ]
            }),
            currentTransactionStep ? /*#__PURE__*/ (0,jsx_runtime.jsx)(ProgressIndicator.ProgressIndicator, {
                currentStep: currentTransactionStep,
                steps: steps
            }) : /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                        className: _cn3
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: _cn4,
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
                                    Label: ()=>{
                                        var _currencyAmounts_TOKEN0, _currencyAmounts;
                                        return /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                            variant: "body3",
                                            color: "$neutral2",
                                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                                i18nKey: "pool.newSpecificPosition",
                                                values: {
                                                    symbol: (_currencyAmounts = currencyAmounts) === null || _currencyAmounts === void 0 ? void 0 : (_currencyAmounts_TOKEN0 = _currencyAmounts.TOKEN0) === null || _currencyAmounts_TOKEN0 === void 0 ? void 0 : _currencyAmounts_TOKEN0.currency.symbol
                                                }
                                            })
                                        });
                                    },
                                    Value: ()=>{
                                        var _newToken0Amount;
                                        return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                            className: _cn5,
                                            children: [
                                                /*#__PURE__*/ (0,jsx_runtime.jsxs)(Text.Text, {
                                                    variant: "body3",
                                                    children: [
                                                        formatCurrencyAmount({
                                                            value: newToken0Amount,
                                                            type: formatNumbers/* NumberType */.sw.TokenNonTx
                                                        }),
                                                        " ",
                                                        (0,currency.getSymbolDisplayText)((_newToken0Amount = newToken0Amount) === null || _newToken0Amount === void 0 ? void 0 : _newToken0Amount.currency.symbol)
                                                    ]
                                                }),
                                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                    variant: "body3",
                                                    color: "$neutral2",
                                                    children: `(${formatCurrencyAmount({
                                                        value: newToken0AmountUSD,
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
                                    Label: ()=>{
                                        var _currencyAmounts_TOKEN1, _currencyAmounts;
                                        return /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                            variant: "body3",
                                            color: "$neutral2",
                                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                                i18nKey: "pool.newSpecificPosition",
                                                values: {
                                                    symbol: (_currencyAmounts = currencyAmounts) === null || _currencyAmounts === void 0 ? void 0 : (_currencyAmounts_TOKEN1 = _currencyAmounts.TOKEN1) === null || _currencyAmounts_TOKEN1 === void 0 ? void 0 : _currencyAmounts_TOKEN1.currency.symbol
                                                }
                                            })
                                        });
                                    },
                                    Value: ()=>{
                                        var _newToken1Amount;
                                        return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                            className: _cn5,
                                            children: [
                                                /*#__PURE__*/ (0,jsx_runtime.jsxs)(Text.Text, {
                                                    variant: "body3",
                                                    children: [
                                                        formatCurrencyAmount({
                                                            value: newToken1Amount,
                                                            type: formatNumbers/* NumberType */.sw.TokenNonTx
                                                        }),
                                                        " ",
                                                        (0,currency.getSymbolDisplayText)((_newToken1Amount = newToken1Amount) === null || _newToken1Amount === void 0 ? void 0 : _newToken1Amount.currency.symbol)
                                                    ]
                                                }),
                                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                    variant: "body3",
                                                    color: "$neutral2",
                                                    children: `(${formatCurrencyAmount({
                                                        value: newToken1AmountUSD,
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
                                            className: _cn6,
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
                        className: _cn7,
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                            variant: "branded",
                            size: "large",
                            onPress: onIncreaseLiquidity,
                            children: t("common.confirm")
                        })
                    })
                ]
            })
        ]
    });
}
__webpack_require__(779400);

// EXTERNAL MODULE: ./src/components/Liquidity/LiquidityModalHeader.tsx
var LiquidityModalHeader = __webpack_require__(574438);
// EXTERNAL MODULE: ./src/hooks/useModalState.ts
var useModalState = __webpack_require__(101033);
// EXTERNAL MODULE: ./src/components/ErrorCallout/index.tsx
var ErrorCallout = __webpack_require__(505330);
// EXTERNAL MODULE: ./src/components/Liquidity/DepositInputForm.tsx
var DepositInputForm = __webpack_require__(887279);
// EXTERNAL MODULE: ./src/components/Liquidity/LiquidityModalDetailRows.tsx
var LiquidityModalDetailRows = __webpack_require__(124241);
// EXTERNAL MODULE: ./src/components/Liquidity/LiquidityPositionInfo.tsx + 1 modules
var LiquidityPositionInfo = __webpack_require__(453757);
// EXTERNAL MODULE: ../../packages/ui/src/components/switch/Switch.web.tsx + 1 modules
var Switch_web = __webpack_require__(333078);
// EXTERNAL MODULE: ../../packages/uniswap/src/constants/tokens.ts
var tokens = __webpack_require__(167759);
;// CONCATENATED MODULE: ./src/pages/IncreaseLiquidity/IncreaseLiquidityForm.tsx


const IncreaseLiquidityForm_cn3 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row ";
const IncreaseLiquidityForm_cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap1602 ";
const IncreaseLiquidityForm_cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-space-betwe3241 _alignItems-center ";














function IncreaseLiquidityForm() {
    var _currencyAmounts, _txInfo, _txInfo1;
    const { t } = (0,es.useTranslation)();
    const { setStep, increaseLiquidityState, derivedIncreaseLiquidityInfo, setIncreaseLiquidityState, unwrapNativeCurrency, setUnwrapNativeCurrency } = useIncreaseLiquidityContext();
    const { formattedAmounts, currencyAmounts, currencyAmountsUSDValue, currencyBalances, deposit0Disabled, deposit1Disabled, error } = derivedIncreaseLiquidityInfo;
    const { position, exactField } = increaseLiquidityState;
    const { gasFeeEstimateUSD, txInfo, error: dataFetchingError, refetch, dependentAmount, fotErrorToken } = useIncreaseLiquidityTxContext();
    if (!position) {
        throw new Error("AddLiquidityModal must have an initial state when opening");
    }
    const { currency0Amount: initialCurrency0Amount, currency1Amount: initialCurrency1Amount } = position;
    const canUnwrap0 = (0,utils/* canUnwrapCurrency */.GM)(initialCurrency0Amount.currency, position.version);
    const canUnwrap1 = (0,utils/* canUnwrapCurrency */.GM)(initialCurrency1Amount.currency, position.version);
    const token0 = (0,utils/* getCurrencyWithOptionalUnwrap */.Q2)({
        currency: initialCurrency0Amount.currency,
        shouldUnwrap: unwrapNativeCurrency && canUnwrap0
    });
    const token1 = (0,utils/* getCurrencyWithOptionalUnwrap */.Q2)({
        currency: initialCurrency1Amount.currency,
        shouldUnwrap: unwrapNativeCurrency && canUnwrap1
    });
    const nativeCurrency = (0,tokens.nativeOnChain)(position.chainId);
    const currency0Amount = (0,react.useMemo)(()=>{
        if (unwrapNativeCurrency && canUnwrap0) {
            return src.CurrencyAmount.fromRawAmount(token0, initialCurrency0Amount.quotient);
        }
        return initialCurrency0Amount;
    }, [
        unwrapNativeCurrency,
        canUnwrap0,
        token0,
        initialCurrency0Amount
    ]);
    const currency1Amount = (0,react.useMemo)(()=>{
        if (unwrapNativeCurrency && canUnwrap1) {
            return src.CurrencyAmount.fromRawAmount(token1, initialCurrency1Amount.quotient);
        }
        return initialCurrency1Amount;
    }, [
        unwrapNativeCurrency,
        canUnwrap1,
        token1,
        initialCurrency1Amount
    ]);
    const { updatedFormattedAmounts, updatedUSDAmounts } = (0,useDependentAmountFallback/* useUpdatedAmountsFromDependentAmount */.sV)({
        token0,
        token1,
        dependentAmount,
        exactField,
        currencyAmounts,
        currencyAmountsUSDValue,
        formattedAmounts,
        deposit0Disabled: deposit0Disabled || false,
        deposit1Disabled: deposit1Disabled || false
    });
    const handleUserInput = (field, newValue)=>{
        setIncreaseLiquidityState((prev)=>({
                ...prev,
                exactField: field,
                exactAmount: newValue
            }));
    };
    const handleOnSetMax = (field, amount)=>{
        setIncreaseLiquidityState((prev)=>({
                ...prev,
                exactField: field,
                exactAmount: amount
            }));
    };
    const handleOnContinue = ()=>{
        if (!error) {
            setStep(IncreaseLiquidityStep.Review);
        }
    };
    const UnwrapNativeCurrencyToggle = (0,react.useMemo)(()=>{
        return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
            className: IncreaseLiquidityForm_cn,
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                    variant: "body3",
                    color: "$neutral2",
                    children: t("pool.addAs", {
                        nativeWrappedSymbol: nativeCurrency.symbol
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
        nativeCurrency,
        t,
        unwrapNativeCurrency,
        setUnwrapNativeCurrency
    ]);
    const requestLoading = Boolean(!dataFetchingError && !error && ((_currencyAmounts = currencyAmounts) === null || _currencyAmounts === void 0 ? void 0 : _currencyAmounts.TOKEN0) && currencyAmounts.TOKEN1 && !((_txInfo = txInfo) === null || _txInfo === void 0 ? void 0 : _txInfo.txRequest) && !fotErrorToken);
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
        className: IncreaseLiquidityForm_cn2,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: IncreaseLiquidityForm_cn2,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(LiquidityPositionInfo/* LiquidityPositionInfo */.U, {
                        positionInfo: position
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(DepositInputForm/* DepositInputForm */.C, {
                        token0: token0,
                        token1: token1,
                        formattedAmounts: updatedFormattedAmounts,
                        currencyAmounts: currencyAmounts,
                        currencyAmountsUSDValue: updatedUSDAmounts,
                        currencyBalances: currencyBalances,
                        onUserInput: handleUserInput,
                        onSetMax: handleOnSetMax,
                        deposit0Disabled: deposit0Disabled,
                        deposit1Disabled: deposit1Disabled,
                        amount0Loading: requestLoading && exactField === types_position/* PositionField */.R.TOKEN1,
                        amount1Loading: requestLoading && exactField === types_position/* PositionField */.R.TOKEN0,
                        token0UnderCardComponent: canUnwrap0 ? UnwrapNativeCurrencyToggle : void 0,
                        token1UnderCardComponent: canUnwrap1 ? UnwrapNativeCurrencyToggle : void 0
                    })
                ]
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(LiquidityModalDetailRows/* LiquidityModalDetailRows */.V, {
                currency0Amount: currency0Amount,
                currency1Amount: currency1Amount,
                networkCost: gasFeeEstimateUSD
            }),
            fotErrorToken && /*#__PURE__*/ (0,jsx_runtime.jsx)(ErrorCallout/* ErrorCallout */.p, {
                errorMessage: true,
                title: t("token.safety.warning.fotLow.title"),
                description: t("position.increase.fot", {
                    token: fotErrorToken.currency.symbol
                })
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(ErrorCallout/* ErrorCallout */.p, {
                errorMessage: dataFetchingError,
                onPress: refetch
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                className: IncreaseLiquidityForm_cn3,
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                    isDisabled: Boolean(error) || !((_txInfo1 = txInfo) === null || _txInfo1 === void 0 ? void 0 : _txInfo1.txRequest) || Boolean(fotErrorToken),
                    onPress: handleOnContinue,
                    loading: requestLoading,
                    variant: "branded",
                    size: "large",
                    children: error || t("common.add.label")
                }, "LoaderButton-animation-IncreaseLiquidity-continue")
            })
        ]
    });
}
__webpack_require__(996903);

// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/hooks/useLPSlippageValues.ts
var useLPSlippageValues = __webpack_require__(81296);
// EXTERNAL MODULE: ../../packages/ui/src/animations/components/HeightAnimator.tsx
var HeightAnimator = __webpack_require__(429697);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/modals/Modal.web.tsx
var Modal_web = __webpack_require__(547314);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/transactions/components/settings/slice.ts
var slice = __webpack_require__(681499);
;// CONCATENATED MODULE: ./src/pages/IncreaseLiquidity/IncreaseLiquidityModal.tsx















function IncreaseLiquidityModalInner() {
    var _increaseLiquidityState_position, _increaseLiquidityState_position1, _increaseLiquidityState_position2;
    const { t } = (0,es.useTranslation)();
    const { step, setStep, increaseLiquidityState } = useIncreaseLiquidityContext();
    const { closeModal } = (0,useModalState/* useModalState */.X)(events.ModalName.AddLiquidity);
    const autoSlippageTolerance = (0,useLPSlippageValues/* useLPSlippageValue */.F)((_increaseLiquidityState_position = increaseLiquidityState.position) === null || _increaseLiquidityState_position === void 0 ? void 0 : _increaseLiquidityState_position.version, (_increaseLiquidityState_position1 = increaseLiquidityState.position) === null || _increaseLiquidityState_position1 === void 0 ? void 0 : _increaseLiquidityState_position1.currency0Amount.currency, (_increaseLiquidityState_position2 = increaseLiquidityState.position) === null || _increaseLiquidityState_position2 === void 0 ? void 0 : _increaseLiquidityState_position2.currency1Amount.currency);
    let modalContent;
    switch(step){
        case IncreaseLiquidityStep.Input:
            modalContent = /*#__PURE__*/ (0,jsx_runtime.jsx)(IncreaseLiquidityForm, {});
            break;
        case IncreaseLiquidityStep.Review:
            modalContent = /*#__PURE__*/ (0,jsx_runtime.jsx)(IncreaseLiquidityReview, {
                onClose: closeModal
            });
            break;
    }
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(TransactionSettingsContext.TransactionSettingsContextProvider, {
        settingKey: slice.TransactionSettingKey.LP,
        autoSlippageTolerance: autoSlippageTolerance,
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(IncreaseLiquidityTxContextProvider, {
            children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(Modal_web.Modal, {
                name: events.ModalName.AddLiquidity,
                onClose: closeModal,
                isDismissible: true,
                gap: "$gap24",
                padding: "$padding16",
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(LiquidityModalHeader/* LiquidityModalHeader */.w, {
                        title: t("common.addLiquidity"),
                        closeModal: closeModal,
                        goBack: step === IncreaseLiquidityStep.Review ? ()=>setStep(IncreaseLiquidityStep.Input) : void 0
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
function IncreaseLiquidityModal() {
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(IncreaseLiquidityContextProvider, {
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(IncreaseLiquidityModalInner, {})
    });
}


/***/ }),

/***/ 690011:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   $s: () => (/* binding */ usePriceRangeContext),
/* harmony export */   EY: () => (/* binding */ useDepositContext),
/* harmony export */   Fh: () => (/* binding */ DepositContext),
/* harmony export */   H1: () => (/* binding */ PriceRangeContext),
/* harmony export */   Qk: () => (/* binding */ CreateTxContext),
/* harmony export */   RN: () => (/* binding */ useCreateTxContext),
/* harmony export */   a2: () => (/* binding */ CreatePositionContext),
/* harmony export */   be: () => (/* binding */ DEFAULT_PRICE_RANGE_STATE),
/* harmony export */   gr: () => (/* binding */ DEFAULT_DEPOSIT_STATE),
/* harmony export */   kU: () => (/* binding */ useCreatePositionContext)
/* harmony export */ });
/* harmony import */ var _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(630699);
/* harmony import */ var pages_Pool_Positions_create_types__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(92148);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(566112);
/* harmony import */ var types_position__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(677169);





const CreatePositionContext = /*#__PURE__*/ react__WEBPACK_IMPORTED_MODULE_1__.createContext({
    reset: ()=>void 0,
    step: pages_Pool_Positions_create_types__WEBPACK_IMPORTED_MODULE_2__/* .PositionFlowStep */ .bC.SELECT_TOKENS_AND_FEE_TIER,
    setStep: ()=>void 0,
    positionState: pages_Pool_Positions_create_types__WEBPACK_IMPORTED_MODULE_2__/* .DEFAULT_POSITION_STATE */ .vF,
    setPositionState: ()=>void 0,
    feeTierSearchModalOpen: false,
    setFeeTierSearchModalOpen: ()=>void 0,
    derivedPositionInfo: {
        protocolVersion: _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_0__/* .ProtocolVersion */ .Qe.V4,
        currencies: [
            void 0,
            void 0
        ],
        isPoolOutOfSync: false,
        refetchPoolData: ()=>void 0,
        defaultInitialPrice: void 0,
        isDefaultInitialPriceLoading: false
    },
    dynamicFeeTierSpeedbumpData: {
        open: false,
        wishFeeData: pages_Pool_Positions_create_types__WEBPACK_IMPORTED_MODULE_2__/* .DEFAULT_POSITION_STATE */ .vF.fee
    },
    setDynamicFeeTierSpeedbumpData: ()=>void 0,
    currentTransactionStep: void 0,
    setCurrentTransactionStep: ()=>void 0,
    hookSearchModalOpen: false,
    setHookSearchModalOpen: ()=>void 0,
    selectedHookEntry: void 0,
    setSelectedHookEntry: ()=>void 0
});
const useCreatePositionContext = ()=>{
    return (0,react__WEBPACK_IMPORTED_MODULE_1__.useContext)(CreatePositionContext);
};
const DEFAULT_PRICE_RANGE_STATE = {
    priceInverted: false,
    fullRange: true,
    minPrice: "",
    maxPrice: "",
    minTick: void 0,
    maxTick: void 0,
    inputMode: void 0,
    initialPrice: ""
};
const PriceRangeContext = /*#__PURE__*/ react__WEBPACK_IMPORTED_MODULE_1__.createContext({
    reset: ()=>void 0,
    priceRangeState: DEFAULT_PRICE_RANGE_STATE,
    setPriceRangeState: ()=>void 0,
    derivedPriceRangeInfo: {
        protocolVersion: _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_0__/* .ProtocolVersion */ .Qe.V4,
        isSorted: false,
        ticksAtLimit: [
            false,
            false
        ],
        invertPrice: false,
        tickSpaceLimits: [
            0,
            0
        ],
        deposit0Disabled: false,
        deposit1Disabled: false,
        ticks: [
            0,
            0
        ],
        invalidPrice: false,
        invalidRange: false,
        outOfRange: false,
        prices: [
            void 0,
            void 0
        ],
        pricesAtLimit: [
            void 0,
            void 0
        ],
        pricesAtTicks: [
            void 0,
            void 0
        ]
    }
});
const usePriceRangeContext = ()=>{
    return (0,react__WEBPACK_IMPORTED_MODULE_1__.useContext)(PriceRangeContext);
};
const DEFAULT_DEPOSIT_STATE = {
    exactField: types_position__WEBPACK_IMPORTED_MODULE_3__/* .PositionField */ .R.TOKEN0,
    exactAmounts: {}
};
const DepositContext = /*#__PURE__*/ react__WEBPACK_IMPORTED_MODULE_1__.createContext({
    reset: ()=>void 0,
    depositState: DEFAULT_DEPOSIT_STATE,
    setDepositState: ()=>void 0,
    derivedDepositInfo: {}
});
const useDepositContext = ()=>{
    return (0,react__WEBPACK_IMPORTED_MODULE_1__.useContext)(DepositContext);
};
const CreateTxContext = /*#__PURE__*/ react__WEBPACK_IMPORTED_MODULE_1__.createContext({
    error: false
});
const useCreateTxContext = ()=>{
    return (0,react__WEBPACK_IMPORTED_MODULE_1__.useContext)(CreateTxContext);
};


/***/ })

}]);