(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[243],{

/***/ 891074:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

var __webpack_unused_export__;
var _interopRequireDefault=__webpack_require__(704638);__webpack_unused_export__ = ({value:true});exports.n=useClaimLpFeesCalldataQuery;var _asyncToGenerator2=_interopRequireDefault(__webpack_require__(679283));var _objectWithoutProperties2=_interopRequireDefault(__webpack_require__(670692));var _reactQuery=__webpack_require__(797309);var _urls=__webpack_require__(796058);var _TradingApiClient=__webpack_require__(152119);var _quoteRequestStableKey=__webpack_require__(552396);var _cache=__webpack_require__(685236);var _excluded=["params"];function useClaimLpFeesCalldataQuery(_ref){var params=_ref.params,rest=(0,_objectWithoutProperties2.default)(_ref,_excluded);var queryKey=[_cache.ReactQueryCacheKey.TradingApi,_urls.uniswapUrls.tradingApiPaths.claimLpFees,(0,_quoteRequestStableKey.tradingApiParamsKeyOrSkip)(params)];return(0,_reactQuery.useQuery)(Object.assign({queryKey:queryKey,queryFn:function(){var _queryFn=(0,_asyncToGenerator2.default)(function*(){if(!params){throw{name:'Params are required'};}return yield(0,_TradingApiClient.claimLpFees)(params);});function queryFn(){return _queryFn.apply(this,arguments);}return queryFn;}()},rest));}

/***/ }),

/***/ 687435:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 742221:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 505330:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   p: () => (/* binding */ ErrorCallout)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(439891);
/* harmony import */ var theme_components_styles__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(350501);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(820503);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(626520);
/* harmony import */ var ui_src_components_icons_AlertTriangleFilled__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(364430);
/* harmony import */ var ui_src_components_icons_RotateLeft__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(131800);
/* harmony import */ var _tamagui_helpers__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(54890);


const _cn6 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap52 ";
const _cn5 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexDirection-column _alignItems-flex-start _flexWrap-wrap _flexShrink-1 _gap-t-space-gap52 ";
const _cn4 = " _backgroundColor-statusCriti3045924";
const _cn3 = " _backgroundColor-statusWarni108953";
const _cn2 = " _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _pt-t-space-pad1331704929 _pr-t-space-pad1331704929 _pb-t-space-pad1331704929 _pl-t-space-pad1331704929 _borderTopLeftRadius-t-radius-ro291586453 _borderTopRightRadius-t-radius-ro291586453 _borderBottomRightRadius-t-radius-ro291586453 _borderBottomLeftRadius-t-radius-ro291586453 _alignSelf-flex-start  ";
const _cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-spa1360334080 _backgroundColor-surface2 _borderTopLeftRadius-t-radius-ro291586449 _borderTopRightRadius-t-radius-ro291586449 _borderBottomRightRadius-t-radius-ro291586449 _borderBottomLeftRadius-t-radius-ro291586449 _pt-t-space-pad1331704929 _pr-t-space-pad1331704929 _pb-t-space-pad1331704929 _pl-t-space-pad1331704929 ";





function ErrorCallout({ errorMessage, description, title, isWarning = false, action, pressIcon = /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src_components_icons_RotateLeft__WEBPACK_IMPORTED_MODULE_2__/* .RotateLeft */ .C, {
    size: "$icon.16",
    color: "$neutral1"
}), onPress }) {
    const { t } = (0,react_i18next__WEBPACK_IMPORTED_MODULE_1__.useTranslation)();
    if (!errorMessage) {
        return null;
    }
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
        className: _cn,
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
                className: (0,_tamagui_helpers__WEBPACK_IMPORTED_MODULE_3__/* .concatClassName */ .Ej)("" + (_cn2 + (isWarning ? _cn3 : _cn4))),
                children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src_components_icons_AlertTriangleFilled__WEBPACK_IMPORTED_MODULE_4__.AlertTriangleFilled, {
                    color: isWarning ? "$statusWarning" : "$statusCritical",
                    size: "$icon.20"
                })
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                className: _cn5,
                children: [
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_5__.Text, {
                        color: isWarning ? "$statusWarning" : "$statusCritical",
                        variant: "body3",
                        children: title || t("common.card.error.description")
                    }),
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_5__.Text, {
                        variant: "body3",
                        color: "$neutral2",
                        children: description || t("pool.liquidity.data.error.message")
                    }),
                    errorMessage !== true && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(ui_src__WEBPACK_IMPORTED_MODULE_5__.Text, {
                        variant: "body3",
                        color: "$neutral3",
                        children: [
                            t("common.error.label"),
                            ": ",
                            errorMessage
                        ]
                    }),
                    Boolean(onPress) && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__.TouchableArea, {
                        ...theme_components_styles__WEBPACK_IMPORTED_MODULE_7__/* .ClickableTamaguiStyle */ .G,
                        onPress: onPress,
                        mt: "$spacing2",
                        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                            className: _cn6,
                            children: [
                                pressIcon,
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_5__.Text, {
                                    variant: "buttonLabel3",
                                    children: action || t("common.button.tryAgain")
                                })
                            ]
                        })
                    })
                ]
            })
        ]
    });
}

__webpack_require__(687435);


/***/ }),

/***/ 880243:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   ClaimFeeModal: () => (/* binding */ ClaimFeeModal)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(630699);
/* harmony import */ var _uniswap_sdk_core__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(100760);
/* harmony import */ var components_ErrorCallout__WEBPACK_IMPORTED_MODULE_38__ = __webpack_require__(505330);
/* harmony import */ var components_Liquidity_analytics__WEBPACK_IMPORTED_MODULE_30__ = __webpack_require__(906442);
/* harmony import */ var components_Liquidity_hooks__WEBPACK_IMPORTED_MODULE_10__ = __webpack_require__(575171);
/* harmony import */ var components_Liquidity_utils__WEBPACK_IMPORTED_MODULE_20__ = __webpack_require__(643054);
/* harmony import */ var components_Modal_GetHelpHeader__WEBPACK_IMPORTED_MODULE_32__ = __webpack_require__(548723);
/* harmony import */ var constants_misc__WEBPACK_IMPORTED_MODULE_21__ = __webpack_require__(377503);
/* harmony import */ var hooks_useAccount__WEBPACK_IMPORTED_MODULE_19__ = __webpack_require__(359352);
/* harmony import */ var hooks_useModalState__WEBPACK_IMPORTED_MODULE_13__ = __webpack_require__(101033);
/* harmony import */ var hooks_useSelectChain__WEBPACK_IMPORTED_MODULE_18__ = __webpack_require__(969241);
/* harmony import */ var pages_Pool_Positions_create_utils__WEBPACK_IMPORTED_MODULE_12__ = __webpack_require__(847291);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(566112);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(439891);
/* harmony import */ var state_hooks__WEBPACK_IMPORTED_MODULE_17__ = __webpack_require__(889397);
/* harmony import */ var state_sagas_liquidity_liquiditySaga__WEBPACK_IMPORTED_MODULE_29__ = __webpack_require__(681651);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(820503);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(333078);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_39__ = __webpack_require__(725563);
/* harmony import */ var ui_src_theme__WEBPACK_IMPORTED_MODULE_36__ = __webpack_require__(72757);
/* harmony import */ var uniswap_src_components_CurrencyLogo_CurrencyLogo__WEBPACK_IMPORTED_MODULE_35__ = __webpack_require__(254425);
/* harmony import */ var uniswap_src_components_modals_Modal__WEBPACK_IMPORTED_MODULE_31__ = __webpack_require__(547314);
/* harmony import */ var uniswap_src_constants_tokens__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(167759);
/* harmony import */ var uniswap_src_constants_urls__WEBPACK_IMPORTED_MODULE_33__ = __webpack_require__(796058);
/* harmony import */ var uniswap_src_contexts_UniswapContext__WEBPACK_IMPORTED_MODULE_11__ = __webpack_require__(973245);
/* harmony import */ var uniswap_src_data_apiClients_tradingApi_useClaimLpFeesCalldataQuery__WEBPACK_IMPORTED_MODULE_22__ = __webpack_require__(891074);
/* harmony import */ var uniswap_src_features_accounts_types__WEBPACK_IMPORTED_MODULE_28__ = __webpack_require__(9431);
/* harmony import */ var uniswap_src_features_language_LocalizationContext__WEBPACK_IMPORTED_MODULE_9__ = __webpack_require__(610889);
/* harmony import */ var uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_14__ = __webpack_require__(478350);
/* harmony import */ var uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_14___default = /*#__PURE__*/__webpack_require__.n(uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_14__);
/* harmony import */ var uniswap_src_features_telemetry_send__WEBPACK_IMPORTED_MODULE_25__ = __webpack_require__(589795);
/* harmony import */ var uniswap_src_features_tokens_useCurrencyInfo__WEBPACK_IMPORTED_MODULE_15__ = __webpack_require__(195383);
/* harmony import */ var uniswap_src_features_transactions_liquidity_types__WEBPACK_IMPORTED_MODULE_27__ = __webpack_require__(376882);
/* harmony import */ var uniswap_src_features_transactions_liquidity_utils__WEBPACK_IMPORTED_MODULE_23__ = __webpack_require__(116840);
/* harmony import */ var uniswap_src_features_transactions_swap_utils_trade__WEBPACK_IMPORTED_MODULE_26__ = __webpack_require__(989866);
/* harmony import */ var uniswap_src_utils_currencyId__WEBPACK_IMPORTED_MODULE_16__ = __webpack_require__(119547);
/* harmony import */ var utils_formatNumbers__WEBPACK_IMPORTED_MODULE_37__ = __webpack_require__(518462);
/* harmony import */ var utilities_src_logger_logger__WEBPACK_IMPORTED_MODULE_24__ = __webpack_require__(601332);
/* harmony import */ var utilities_src_telemetry_trace_TraceContext__WEBPACK_IMPORTED_MODULE_8__ = __webpack_require__(672429);
/* harmony import */ var _tamagui_helpers__WEBPACK_IMPORTED_MODULE_34__ = __webpack_require__(54890);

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

const _cn8 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row ";
const _cn7 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap56 _alignItems-center ";
const _cn6 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _justifyContent-space-betwe3241 ";
const _cn5 = "  _borderBottomLeftRadius-t-radius-ro291586453 _borderBottomRightRadius-t-radius-ro291586453";
const _cn4 = " _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _backgroundColor-surface2 _borderTopLeftRadius-t-radius-ro291586453 _borderTopRightRadius-t-radius-ro291586453 _pt-t-space-pad1331704925 _pr-t-space-pad1331704925 _pb-t-space-pad1331704925 _pl-t-space-pad1331704925 _gap-t-space-gap1569  ";
const _cn3 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap52 ";
const _cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap1573 ";
const _cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _backgroundColor-surface2 _borderBottomLeftRadius-t-radius-ro291586453 _borderBottomRightRadius-t-radius-ro291586453 _justifyContent-space-betwe3241 _alignItems-center _pt-t-space-pad95589114 _pb-t-space-pad95589114 _pr-t-space-pad1331704925 _pl-t-space-pad1331704925 ";




































function UnwrapUnderCard({ unwrapNativeCurrency, setUnwrapNativeCurrency, chainId }) {
    var _nativeCurrency;
    const nativeCurrency = chainId ? (0,uniswap_src_constants_tokens__WEBPACK_IMPORTED_MODULE_5__.nativeOnChain)(chainId) : void 0;
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
        className: _cn,
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
                variant: "body3",
                color: "$neutral2",
                children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_4__.Trans, {
                    i18nKey: "pool.collectAs",
                    values: {
                        nativeWrappedSymbol: (_nativeCurrency = nativeCurrency) === null || _nativeCurrency === void 0 ? void 0 : _nativeCurrency.symbol
                    }
                })
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_7__/* .Switch */ .r, {
                id: "collect-as-weth",
                checked: unwrapNativeCurrency,
                onCheckedChange: ()=>setUnwrapNativeCurrency((unwrapNativeCurrency2)=>!unwrapNativeCurrency2),
                variant: "default"
            })
        ]
    });
}
function ClaimFeeModal() {
    var _currency0Amount, _positionInfo, _currency1Amount, _positionInfo1, _token0Fees, _token1Fees, _account, _token0Fees1, _token1Fees1, _data, _currency0, _currency1, _data1;
    const { t } = (0,react_i18next__WEBPACK_IMPORTED_MODULE_4__.useTranslation)();
    const trace = (0,utilities_src_telemetry_trace_TraceContext__WEBPACK_IMPORTED_MODULE_8__.useTrace)();
    const { formatCurrencyAmount } = (0,uniswap_src_features_language_LocalizationContext__WEBPACK_IMPORTED_MODULE_9__.useLocalizationContext)();
    const positionInfo = (0,components_Liquidity_hooks__WEBPACK_IMPORTED_MODULE_10__/* .useModalLiquidityInitialState */ .i4)();
    const account = (0,uniswap_src_contexts_UniswapContext__WEBPACK_IMPORTED_MODULE_11__.useAccountMeta)();
    const [currentTransactionStep, setCurrentTransactionStep] = (0,react__WEBPACK_IMPORTED_MODULE_3__.useState)();
    const [unwrapNativeCurrency, setUnwrapNativeCurrency] = (0,react__WEBPACK_IMPORTED_MODULE_3__.useState)(true);
    const { currency0Amount, currency1Amount, chainId } = positionInfo || {};
    const canUnwrap0 = (0,pages_Pool_Positions_create_utils__WEBPACK_IMPORTED_MODULE_12__/* .canUnwrapCurrency */ .GM)((_currency0Amount = currency0Amount) === null || _currency0Amount === void 0 ? void 0 : _currency0Amount.currency, (_positionInfo = positionInfo) === null || _positionInfo === void 0 ? void 0 : _positionInfo.version);
    const canUnwrap1 = (0,pages_Pool_Positions_create_utils__WEBPACK_IMPORTED_MODULE_12__/* .canUnwrapCurrency */ .GM)((_currency1Amount = currency1Amount) === null || _currency1Amount === void 0 ? void 0 : _currency1Amount.currency, (_positionInfo1 = positionInfo) === null || _positionInfo1 === void 0 ? void 0 : _positionInfo1.version);
    const canUnwrap = positionInfo && chainId && (canUnwrap0 || canUnwrap1);
    const { closeModal } = (0,hooks_useModalState__WEBPACK_IMPORTED_MODULE_13__/* .useModalState */ .X)(uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_14__.ModalName.ClaimFee);
    const { feeValue0: token0Fees, feeValue1: token1Fees, fiatFeeValue0: token0FeesUsd, fiatFeeValue1: token1FeesUsd } = (0,components_Liquidity_hooks__WEBPACK_IMPORTED_MODULE_10__/* .usePositionDerivedInfo */ .rZ)(positionInfo);
    const currency0 = (0,pages_Pool_Positions_create_utils__WEBPACK_IMPORTED_MODULE_12__/* .getCurrencyWithOptionalUnwrap */ .Q2)({
        currency: (_token0Fees = token0Fees) === null || _token0Fees === void 0 ? void 0 : _token0Fees.currency,
        shouldUnwrap: unwrapNativeCurrency && canUnwrap0
    });
    const currency1 = (0,pages_Pool_Positions_create_utils__WEBPACK_IMPORTED_MODULE_12__/* .getCurrencyWithOptionalUnwrap */ .Q2)({
        currency: (_token1Fees = token1Fees) === null || _token1Fees === void 0 ? void 0 : _token1Fees.currency,
        shouldUnwrap: unwrapNativeCurrency && canUnwrap1
    });
    const currencyInfo0 = (0,uniswap_src_features_tokens_useCurrencyInfo__WEBPACK_IMPORTED_MODULE_15__.useCurrencyInfo)((0,uniswap_src_utils_currencyId__WEBPACK_IMPORTED_MODULE_16__.currencyId)(currency0));
    const currencyInfo1 = (0,uniswap_src_features_tokens_useCurrencyInfo__WEBPACK_IMPORTED_MODULE_15__.useCurrencyInfo)((0,uniswap_src_utils_currencyId__WEBPACK_IMPORTED_MODULE_16__.currencyId)(currency1));
    const dispatch = (0,state_hooks__WEBPACK_IMPORTED_MODULE_17__/* .useAppDispatch */ .T)();
    const selectChain = (0,hooks_useSelectChain__WEBPACK_IMPORTED_MODULE_18__/* ["default"] */ .Z)();
    const connectedAccount = (0,hooks_useAccount__WEBPACK_IMPORTED_MODULE_19__/* .useAccount */ .m)();
    const startChainId = connectedAccount.chainId;
    const claimLpFeesParams = (0,react__WEBPACK_IMPORTED_MODULE_3__.useMemo)(()=>{
        var _account, _positionInfo, _positionInfo1, _token0Fees, _token1Fees;
        if (!positionInfo || !currency0 || !currency1) {
            return void 0;
        }
        return {
            simulateTransaction: true,
            protocol: (0,components_Liquidity_utils__WEBPACK_IMPORTED_MODULE_20__/* .getProtocolItems */ .WF)(positionInfo.version),
            tokenId: positionInfo.tokenId ? Number(positionInfo.tokenId) : void 0,
            walletAddress: (_account = account) === null || _account === void 0 ? void 0 : _account.address,
            chainId: positionInfo.currency0Amount.currency.chainId,
            position: {
                pool: {
                    token0: currency0.isNative ? constants_misc__WEBPACK_IMPORTED_MODULE_21__/* .ZERO_ADDRESS */ .r_ : currency0.address,
                    token1: currency1.isNative ? constants_misc__WEBPACK_IMPORTED_MODULE_21__/* .ZERO_ADDRESS */ .r_ : currency1.address,
                    fee: positionInfo.feeTier ? Number(positionInfo.feeTier) : void 0,
                    tickSpacing: ((_positionInfo = positionInfo) === null || _positionInfo === void 0 ? void 0 : _positionInfo.tickSpacing) ? Number((_positionInfo1 = positionInfo) === null || _positionInfo1 === void 0 ? void 0 : _positionInfo1.tickSpacing) : void 0,
                    hooks: positionInfo.v4hook
                },
                tickLower: positionInfo.tickLower ? Number(positionInfo.tickLower) : void 0,
                tickUpper: positionInfo.tickUpper ? Number(positionInfo.tickUpper) : void 0
            },
            expectedTokenOwed0RawAmount: positionInfo.version !== _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_1__/* .ProtocolVersion */ .Qe.V4 ? (_token0Fees = token0Fees) === null || _token0Fees === void 0 ? void 0 : _token0Fees.quotient.toString() : void 0,
            expectedTokenOwed1RawAmount: positionInfo.version !== _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_1__/* .ProtocolVersion */ .Qe.V4 ? (_token1Fees = token1Fees) === null || _token1Fees === void 0 ? void 0 : _token1Fees.quotient.toString() : void 0,
            collectAsWETH: positionInfo.version !== _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_1__/* .ProtocolVersion */ .Qe.V4 ? !unwrapNativeCurrency : void 0
        };
    }, [
        (_account = account) === null || _account === void 0 ? void 0 : _account.address,
        currency0,
        currency1,
        positionInfo,
        (_token0Fees1 = token0Fees) === null || _token0Fees1 === void 0 ? void 0 : _token0Fees1.quotient,
        (_token1Fees1 = token1Fees) === null || _token1Fees1 === void 0 ? void 0 : _token1Fees1.quotient,
        unwrapNativeCurrency
    ]);
    const { data, isLoading: calldataLoading, error, refetch } = (0,uniswap_src_data_apiClients_tradingApi_useClaimLpFeesCalldataQuery__WEBPACK_IMPORTED_MODULE_22__/* .useClaimLpFeesCalldataQuery */ .n)({
        params: claimLpFeesParams,
        enabled: Boolean(claimLpFeesParams)
    });
    if (error && Object.keys(error).length > 0) {
        const message = (0,uniswap_src_features_transactions_liquidity_utils__WEBPACK_IMPORTED_MODULE_23__.parseErrorMessageTitle)(error, {
            defaultTitle: "unknown ClaimLPFeesCalldataQuery"
        });
        (0,utilities_src_logger_logger__WEBPACK_IMPORTED_MODULE_24__.getLogger)().error(message, {
            tags: {
                file: "ClaimFeeModal",
                function: "useEffect"
            }
        });
        (0,uniswap_src_features_telemetry_send__WEBPACK_IMPORTED_MODULE_25__.sendAnalyticsEvent)(uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_14__.InterfaceEventNameLocal.CollectLiquidityFailed, {
            message
        });
    }
    const txInfo = (0,react__WEBPACK_IMPORTED_MODULE_3__.useMemo)(()=>{
        var _data, _positionInfo;
        const validatedTxRequest = (0,uniswap_src_features_transactions_swap_utils_trade__WEBPACK_IMPORTED_MODULE_26__.validateTransactionRequest)((_data = data) === null || _data === void 0 ? void 0 : _data.claim);
        if (!positionInfo || !validatedTxRequest) {
            return void 0;
        }
        return {
            type: uniswap_src_features_transactions_liquidity_types__WEBPACK_IMPORTED_MODULE_27__.LiquidityTransactionType.Collect,
            protocolVersion: (_positionInfo = positionInfo) === null || _positionInfo === void 0 ? void 0 : _positionInfo.version,
            action: {
                type: uniswap_src_features_transactions_liquidity_types__WEBPACK_IMPORTED_MODULE_27__.LiquidityTransactionType.Collect,
                currency0Amount: token0Fees || _uniswap_sdk_core__WEBPACK_IMPORTED_MODULE_2__.CurrencyAmount.fromRawAmount(positionInfo.currency0Amount.currency, 0),
                currency1Amount: token1Fees || _uniswap_sdk_core__WEBPACK_IMPORTED_MODULE_2__.CurrencyAmount.fromRawAmount(positionInfo.currency1Amount.currency, 0)
            },
            txRequest: validatedTxRequest
        };
    }, [
        (_data = data) === null || _data === void 0 ? void 0 : _data.claim,
        token0Fees,
        token1Fees,
        positionInfo
    ]);
    const onPressConfirm = function() {
        var _ref = _async_to_generator(function*() {
            var _account, _token0Fees, _token1Fees, _currencyInfo0, _currencyInfo1, _positionInfo;
            const isValidTx = (0,uniswap_src_features_transactions_liquidity_types__WEBPACK_IMPORTED_MODULE_27__.isValidLiquidityTxContext)(txInfo);
            if (!account || ((_account = account) === null || _account === void 0 ? void 0 : _account.type) !== uniswap_src_features_accounts_types__WEBPACK_IMPORTED_MODULE_28__.AccountType.SignerMnemonic || !isValidTx) {
                return;
            }
            dispatch(state_sagas_liquidity_liquiditySaga__WEBPACK_IMPORTED_MODULE_29__/* .liquiditySaga */ .h.actions.trigger({
                selectChain,
                startChainId,
                account,
                liquidityTxContext: txInfo,
                setCurrentStep: setCurrentTransactionStep,
                setSteps: ()=>void 0,
                onSuccess: ()=>{
                    closeModal();
                },
                onFailure: ()=>{
                    setCurrentTransactionStep(void 0);
                },
                analytics: positionInfo && ((_token0Fees = token0Fees) === null || _token0Fees === void 0 ? void 0 : _token0Fees.currency) && ((_token1Fees = token1Fees) === null || _token1Fees === void 0 ? void 0 : _token1Fees.currency) ? {
                    ...(0,components_Liquidity_analytics__WEBPACK_IMPORTED_MODULE_30__/* .getLPBaseAnalyticsProperties */ .l)({
                        trace,
                        poolId: positionInfo.poolId,
                        currency0: ((_currencyInfo0 = currencyInfo0) === null || _currencyInfo0 === void 0 ? void 0 : _currencyInfo0.currency) ?? token0Fees.currency,
                        currency1: ((_currencyInfo1 = currencyInfo1) === null || _currencyInfo1 === void 0 ? void 0 : _currencyInfo1.currency) ?? token1Fees.currency,
                        currency0AmountUsd: token0FeesUsd,
                        currency1AmountUsd: token1FeesUsd,
                        version: (_positionInfo = positionInfo) === null || _positionInfo === void 0 ? void 0 : _positionInfo.version
                    })
                } : void 0
            }));
        });
        return function onPressConfirm() {
            return _ref.apply(this, arguments);
        };
    }();
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(uniswap_src_components_modals_Modal__WEBPACK_IMPORTED_MODULE_31__.Modal, {
        name: uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_14__.ModalName.ClaimFee,
        onClose: closeModal,
        isDismissible: true,
        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
            className: _cn2,
            children: [
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Modal_GetHelpHeader__WEBPACK_IMPORTED_MODULE_32__/* .GetHelpHeader */ .f, {
                    link: uniswap_src_constants_urls__WEBPACK_IMPORTED_MODULE_33__.uniswapUrls.helpRequestUrl,
                    title: t("pool.collectFees"),
                    closeModal: closeModal,
                    closeDataTestId: "ClaimFeeModal-close-icon"
                }),
                token0Fees && token1Fees && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                    className: _cn3,
                    children: [
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                            className: (0,_tamagui_helpers__WEBPACK_IMPORTED_MODULE_34__/* .concatClassName */ .Ej)("" + (_cn4 + (canUnwrap ? " " : _cn5))),
                            children: [
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                                    className: _cn6,
                                    children: [
                                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                                            className: _cn7,
                                            children: [
                                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(uniswap_src_components_CurrencyLogo_CurrencyLogo__WEBPACK_IMPORTED_MODULE_35__.CurrencyLogo, {
                                                    currencyInfo: currencyInfo0,
                                                    size: ui_src_theme__WEBPACK_IMPORTED_MODULE_36__/* .iconSizes */ ._.icon24
                                                }),
                                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
                                                    variant: "body1",
                                                    color: "neutral1",
                                                    children: (_currency0 = currency0) === null || _currency0 === void 0 ? void 0 : _currency0.symbol
                                                })
                                            ]
                                        }),
                                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                                            className: _cn7,
                                            children: [
                                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
                                                    variant: "body1",
                                                    color: "$neutral1",
                                                    children: formatCurrencyAmount({
                                                        value: token0Fees
                                                    })
                                                }),
                                                token0FeesUsd && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
                                                    variant: "body1",
                                                    color: "$neutral2",
                                                    children: [
                                                        "(",
                                                        formatCurrencyAmount({
                                                            value: token0FeesUsd,
                                                            type: utils_formatNumbers__WEBPACK_IMPORTED_MODULE_37__/* .NumberType */ .sw.FiatTokenPrice
                                                        }),
                                                        ")"
                                                    ]
                                                })
                                            ]
                                        })
                                    ]
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                                    className: _cn6,
                                    children: [
                                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                                            className: _cn7,
                                            children: [
                                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(uniswap_src_components_CurrencyLogo_CurrencyLogo__WEBPACK_IMPORTED_MODULE_35__.CurrencyLogo, {
                                                    currencyInfo: currencyInfo1,
                                                    size: ui_src_theme__WEBPACK_IMPORTED_MODULE_36__/* .iconSizes */ ._.icon24
                                                }),
                                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
                                                    variant: "body1",
                                                    color: "neutral1",
                                                    children: (_currency1 = currency1) === null || _currency1 === void 0 ? void 0 : _currency1.symbol
                                                })
                                            ]
                                        }),
                                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                                            className: _cn7,
                                            children: [
                                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
                                                    variant: "body1",
                                                    color: "$neutral1",
                                                    children: formatCurrencyAmount({
                                                        value: token1Fees
                                                    })
                                                }),
                                                token1FeesUsd && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
                                                    variant: "body1",
                                                    color: "$neutral2",
                                                    children: [
                                                        "(",
                                                        formatCurrencyAmount({
                                                            value: token1FeesUsd,
                                                            type: utils_formatNumbers__WEBPACK_IMPORTED_MODULE_37__/* .NumberType */ .sw.FiatTokenPrice
                                                        }),
                                                        ")"
                                                    ]
                                                })
                                            ]
                                        })
                                    ]
                                })
                            ]
                        }),
                        canUnwrap && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(UnwrapUnderCard, {
                            unwrapNativeCurrency: unwrapNativeCurrency,
                            setUnwrapNativeCurrency: setUnwrapNativeCurrency,
                            chainId: chainId
                        })
                    ]
                }),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_ErrorCallout__WEBPACK_IMPORTED_MODULE_38__/* .ErrorCallout */ .p, {
                    errorMessage: (0,uniswap_src_features_transactions_liquidity_utils__WEBPACK_IMPORTED_MODULE_23__.getErrorMessageToDisplay)({
                        calldataError: error
                    }),
                    onPress: refetch
                }),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
                    className: _cn8,
                    children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_39__/* .Button */ .z, {
                        isDisabled: !((_data1 = data) === null || _data1 === void 0 ? void 0 : _data1.claim) || Boolean(currentTransactionStep),
                        loading: calldataLoading || Boolean(currentTransactionStep),
                        size: "large",
                        variant: "branded",
                        onPress: onPressConfirm,
                        children: currentTransactionStep ? t("common.confirmWallet") : t("common.collect.button")
                    }, "LoaderButton-animation-ClaimFeeModal-button")
                })
            ]
        })
    });
}

__webpack_require__(742221);


/***/ }),

/***/ 131800:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   C: () => (/* binding */ RotateLeft)
/* harmony export */ });
/* unused harmony export AnimatedRotateLeft */
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var react_native_svg__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(7182);
/* harmony import */ var _factories_createIcon__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(619695);




const [RotateLeft, AnimatedRotateLeft] = (0,_factories_createIcon__WEBPACK_IMPORTED_MODULE_2__/* .createIcon */ .I)({
    name: "RotateLeft",
    getIcon: (props)=>/*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_native_svg__WEBPACK_IMPORTED_MODULE_1__/* .Svg */ .ny, {
            viewBox: "0 0 16 16",
            fill: "none",
            ...props,
            children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_native_svg__WEBPACK_IMPORTED_MODULE_1__/* .Path */ .y$, {
                d: "M14.6667 8C14.6667 11.676 11.676 14.6667 8.00004 14.6667C5.45204 14.6667 3.16399 13.248 2.02999 10.9634C1.86599 10.6334 2.00077 10.2333 2.33077 10.07C2.65944 9.90532 3.06067 10.0413 3.224 10.3706C4.13133 12.1986 5.96137 13.334 8.00004 13.334C10.9407 13.334 13.3334 10.9413 13.3334 8.00065C13.3334 5.05998 10.9407 2.66732 8.00004 2.66732C6.07537 2.66732 4.33143 3.71065 3.39343 5.33398H5.33337C5.70204 5.33398 6.00004 5.63265 6.00004 6.00065C6.00004 6.36865 5.70204 6.66732 5.33337 6.66732H2.00004C1.63137 6.66732 1.33337 6.36865 1.33337 6.00065V2.66732C1.33337 2.29932 1.63137 2.00065 2.00004 2.00065C2.36871 2.00065 2.66671 2.29932 2.66671 2.66732V4.00602C3.90204 2.35736 5.86471 1.33398 8.00004 1.33398C11.676 1.33332 14.6667 4.324 14.6667 8Z",
                fill: "currentColor"
            })
        })
});


/***/ })

}]);