(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[5084],{

/***/ 733094:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

Object.defineProperty(exports, "__esModule", ({value:true}));exports.V2LiquidityServiceClient=void 0;var _createLiquidityServiceClient=__webpack_require__(580821);var V2LiquidityServiceClient=exports.V2LiquidityServiceClient=(0,_createLiquidityServiceClient.createV2LiquidityServiceClient)();

/***/ }),

/***/ 181255:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

Object.defineProperty(exports, "__esModule", ({value:true}));exports.liquidityServiceTransport=void 0;var _config=__webpack_require__(389050);var _base=__webpack_require__(331571);function tradingApiKeyInterceptor(){return function(next){return function(request){if(_config.config.tradingApiKey){request.header.set('x-api-key',_config.config.tradingApiKey);}return next(request);};};}var liquidityServiceTransport=exports.liquidityServiceTransport=(0,_base.createConnectTransportWithDefaults)({useHttpGet:true,interceptors:[tradingApiKeyInterceptor()]});

/***/ }),

/***/ 580821:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

Object.defineProperty(exports, "__esModule", ({value:true}));exports.createV2LiquidityServiceClient=createV2LiquidityServiceClient;var _connect=__webpack_require__(334162);var _api_connect=__webpack_require__(854380);var _base=__webpack_require__(181255);function createV2LiquidityServiceClient(){var _ref=arguments.length>0&&arguments[0]!==undefined?arguments[0]:{},_ref$rpcClient=_ref.rpcClient,rpcClient=_ref$rpcClient===void 0?(0,_connect.createPromiseClient)(_api_connect.LiquidityService,_base.liquidityServiceTransport):_ref$rpcClient;return{hookList:function hookList(params){return rpcClient.hookList(params);}};}

/***/ }),

/***/ 409859:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

var __webpack_unused_export__;
var _interopRequireDefault=__webpack_require__(704638);__webpack_unused_export__ = ({value:true});exports.t=void 0;var _asyncToGenerator2=_interopRequireDefault(__webpack_require__(679283));var _objectWithoutProperties2=_interopRequireDefault(__webpack_require__(670692));var _reactQuery=__webpack_require__(797309);var _LiquidityServiceClient=__webpack_require__(733094);var _cache=__webpack_require__(685236);var _time=__webpack_require__(87602);var _excluded=["params"];var HOOK_LIST_STALE_TIME=5*_time.ONE_MINUTE_MS;var HOOK_LIST_GC_TIME=30*_time.ONE_MINUTE_MS;function getHookListQueryOptions(client,_ref){var params=_ref.params,rest=(0,_objectWithoutProperties2.default)(_ref,_excluded);return(0,_reactQuery.queryOptions)(Object.assign({queryKey:[_cache.ReactQueryCacheKey.LiquidityService,'hookList',params],queryFn:function(){var _queryFn=(0,_asyncToGenerator2.default)(function*(){if(!params){throw new Error('params required');}return client.hookList(params);});function queryFn(){return _queryFn.apply(this,arguments);}return queryFn;}(),staleTime:HOOK_LIST_STALE_TIME,gcTime:HOOK_LIST_GC_TIME},rest));}var liquidityQueries=exports.t={hookList:function hookList(input){return getHookListQueryOptions(_LiquidityServiceClient.V2LiquidityServiceClient,input);}};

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

/***/ 703908:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 777571:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 576925:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 497311:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 999270:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 999843:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 457847:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   Z: () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var utilities_src_react_hooks__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(832047);
/* harmony import */ var pages_Pool_Positions_create_CreatePositionContext__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(690011);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(439891);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(820503);
/* harmony import */ var ui_src_components_icons_InfoCircleFilled__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(35292);
/* harmony import */ var _tamagui_helpers__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(54890);


const _cn4 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexDirection-column _flexWrap-wrap _flexShrink-1 _gap-t-space-gap52 ";
const _cn3 = " _opacity-1";
const _cn2 = " _opacity-0--4";
const _cn = " _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-spa1360334080 _pt-t-space-spa1360334080 _pr-t-space-spa1360334080 _pb-t-space-spa1360334080 _pl-t-space-spa1360334080 _borderTopLeftRadius-t-radius-ro291586449 _borderTopRightRadius-t-radius-ro291586449 _borderBottomRightRadius-t-radius-ro291586449 _borderBottomLeftRadius-t-radius-ro291586449 _backgroundColor-surface2  ";





function CreatingPoolInfo() {
    const { t } = (0,react_i18next__WEBPACK_IMPORTED_MODULE_1__.useTranslation)();
    const { derivedPositionInfo } = (0,pages_Pool_Positions_create_CreatePositionContext__WEBPACK_IMPORTED_MODULE_2__/* .useCreatePositionContext */ .kU)();
    const previouslyCreatingPoolOrPair = (0,utilities_src_react_hooks__WEBPACK_IMPORTED_MODULE_3__.usePrevious)(derivedPositionInfo.creatingPoolOrPair);
    const shouldShowDisabled = previouslyCreatingPoolOrPair && derivedPositionInfo.poolOrPairLoading;
    if (!shouldShowDisabled && !derivedPositionInfo.creatingPoolOrPair) {
        return null;
    }
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
        className: (0,_tamagui_helpers__WEBPACK_IMPORTED_MODULE_4__/* .concatClassName */ .Ej)("" + (_cn + (shouldShowDisabled ? _cn2 : _cn3))),
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src_components_icons_InfoCircleFilled__WEBPACK_IMPORTED_MODULE_5__.InfoCircleFilled, {
                flexShrink: 0,
                size: "$icon.20",
                color: "$neutral2"
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                className: _cn4,
                children: [
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
                        variant: "body3",
                        children: t("pool.create")
                    }),
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
                        variant: "body3",
                        color: "$neutral2",
                        children: t("pool.create.info")
                    })
                ]
            })
        ]
    });
}
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = (CreatingPoolInfo);

__webpack_require__(703908);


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

/***/ 740214:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   aO: () => (/* binding */ useLiquidityUrlState),
/* harmony export */   lu: () => (/* binding */ useSyncHookToUrl)
/* harmony export */ });
/* unused harmony export parseLiquidityHookParam */
/* harmony import */ var pages_Pool_Positions_create_CreatePositionContext__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(690011);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(566112);
/* harmony import */ var react_router_dom__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(679961);
/* harmony import */ var uniswap_src_utils_addresses__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(16899);





function parseHookFromSearchParams(searchParams) {
    const hookAddr = searchParams.get("hook");
    if (!hookAddr) {
        return void 0;
    }
    return (0,uniswap_src_utils_addresses__WEBPACK_IMPORTED_MODULE_1__.getValidAddress)(hookAddr, true, false) ?? void 0;
}
function useLiquidityUrlState() {
    const { priceRangeState } = (0,pages_Pool_Positions_create_CreatePositionContext__WEBPACK_IMPORTED_MODULE_2__/* .usePriceRangeContext */ .$s)();
    const [searchParams] = (0,react_router_dom__WEBPACK_IMPORTED_MODULE_3__.useSearchParams)();
    const hook = parseHookFromSearchParams(searchParams);
    return {
        priceRangeState,
        hook
    };
}
function useSyncHookToUrl(hook) {
    const [searchParams, setSearchParams] = (0,react_router_dom__WEBPACK_IMPORTED_MODULE_3__.useSearchParams)();
    (0,react__WEBPACK_IMPORTED_MODULE_0__.useEffect)(()=>{
        const checksummed = hook ? (0,uniswap_src_utils_addresses__WEBPACK_IMPORTED_MODULE_1__.getValidAddress)(hook, true, false) : void 0;
        const current = searchParams.get("hook");
        if (!checksummed) {
            if (!current) {
                return;
            }
            const next2 = new URLSearchParams(searchParams);
            next2.delete("hook");
            setSearchParams(next2, {
                replace: true
            });
            return;
        }
        if (current === checksummed) {
            return;
        }
        const next = new URLSearchParams(searchParams);
        next.set("hook", checksummed);
        setSearchParams(next, {
            replace: true
        });
    }, [
        hook,
        searchParams,
        setSearchParams
    ]);
}
function parseLiquidityHookParam(value) {
    if (!value) {
        return void 0;
    }
    return getValidAddress(value, true, false) ?? void 0;
}


/***/ }),

/***/ 889156:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";

// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  R: () => (/* binding */ HookCard)
});

// EXTERNAL MODULE: ../../node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(384250);
// EXTERNAL MODULE: ../../packages/ui/src/components/text/Text.tsx + 1 modules
var Text = __webpack_require__(820503);
// EXTERNAL MODULE: ../../node_modules/react-native-svg/lib/module/index.js + 14 modules
var lib_module = __webpack_require__(7182);
// EXTERNAL MODULE: ../../packages/ui/src/components/factories/createIcon.tsx + 1 modules
var createIcon = __webpack_require__(619695);
;// CONCATENATED MODULE: ../../packages/ui/src/components/icons/Code.tsx




const [Code, AnimatedCode] = (0,createIcon/* createIcon */.I)({
    name: "Code",
    getIcon: (props)=>/*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Svg */.ny, {
            viewBox: "0 0 14 14",
            fill: "none",
            ...props,
            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Path */.y$, {
                d: "M4.08332 9.91666C3.93398 9.91666 3.78465 9.8595 3.6709 9.74575L1.33757 7.41241C1.10948 7.18491 1.10948 6.81508 1.33757 6.58758L3.6709 4.25425C3.89898 4.02616 4.26765 4.02616 4.49573 4.25425C4.72382 4.48175 4.72382 4.85158 4.49573 5.07908L2.57482 7L4.49573 8.92091C4.72382 9.14841 4.72382 9.51825 4.49573 9.74575C4.38198 9.8595 4.23265 9.91666 4.08332 9.91666ZM10.3291 9.74575L12.6624 7.41241C12.8905 7.18491 12.8905 6.81508 12.6624 6.58758L10.3291 4.25425C10.101 4.02616 9.73232 4.02616 9.50423 4.25425C9.27615 4.48175 9.27615 4.85158 9.50423 5.07908L11.4251 7L9.50423 8.92091C9.27615 9.14841 9.27615 9.51825 9.50423 9.74575C9.61798 9.8595 9.76732 9.91666 9.91665 9.91666C10.066 9.91666 10.2153 9.8595 10.3291 9.74575ZM5.79657 11.8714L9.29657 2.53809C9.40973 2.2365 9.2569 1.89991 8.95532 1.78733C8.65315 1.67416 8.31773 1.82699 8.20398 2.12857L4.70398 11.4619C4.59081 11.7635 4.74365 12.1001 5.04523 12.2127C5.1129 12.2383 5.18173 12.25 5.24998 12.25C5.48623 12.25 5.70848 12.1053 5.79657 11.8714Z",
                fill: "currentColor"
            })
        }),
    defaultFill: "#7D7D7D"
});

// EXTERNAL MODULE: ../../packages/ui/src/components/icons/Verified.tsx
var Verified = __webpack_require__(860958);
// EXTERNAL MODULE: ./src/theme/components/CopyHelper.tsx + 1 modules
var CopyHelper = __webpack_require__(103978);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/CurrencyLogo/NetworkLogo.tsx
var NetworkLogo = __webpack_require__(357807);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/types.ts
var types = __webpack_require__(468799);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/utils.ts
var utils = __webpack_require__(872765);
// EXTERNAL MODULE: ../../packages/utilities/src/addresses/index.ts
var addresses = __webpack_require__(588851);
;// CONCATENATED MODULE: ./src/features/Liquidity/HookCard.tsx


const _cn7 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column ";
const _cn6 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _gap-t-space-gap56 _flexWrap-wrap ";
const _cn5 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _gap-t-space-gap52 ";
const _cn4 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _flexShrink-1 _flexDirection-column _flexGrow-1 _minWidth-0px ";
const _cn3 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _position-absolute _bottom--4px _right--4px ";
const _cn2 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _alignItems-center _justifyContent-center _width-40px _height-40px _borderTopLeftRadius-t-radius-ro291586453 _borderTopRightRadius-t-radius-ro291586453 _borderBottomRightRadius-t-radius-ro291586453 _borderBottomLeftRadius-t-radius-ro291586453 _backgroundColor-surface3 ";
const _cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _flexShrink-1 _flexDirection-row _alignItems-center _gap-t-space-gap1569 _flexGrow-1 _minWidth-0px ";








function HookCard({ address, name, chain, chainId, icon, verified, copyableAddress, addressEndAdornment }) {
    const networkLabel = chainId && (0,types.isUniverseChainId)(chainId) ? (0,utils.getChainLabel)(chainId) : chain;
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
        className: _cn,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: _cn2,
                children: [
                    icon ?? /*#__PURE__*/ (0,jsx_runtime.jsx)(Code, {
                        size: "$icon.20",
                        color: "$neutral2"
                    }),
                    chainId && (0,types.isUniverseChainId)(chainId) ? /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                        className: _cn3,
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(NetworkLogo.NetworkLogo, {
                            chainId: chainId,
                            size: 14
                        })
                    }) : null
                ]
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: _cn4,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: _cn5,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "body2",
                                color: "$neutral1",
                                numberOfLines: 1,
                                children: name || (0,addresses.shortenAddress)(address)
                            }),
                            verified ? /*#__PURE__*/ (0,jsx_runtime.jsx)(Verified.Verified, {
                                size: "$icon.16",
                                color: "$accent1"
                            }) : null
                        ]
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: _cn6,
                        children: [
                            networkLabel ? /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "body4",
                                color: "$neutral2",
                                children: networkLabel
                            }) : null,
                            name ? /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "body4",
                                color: "$neutral2",
                                children: (0,addresses.shortenAddress)(address)
                            }) : null,
                            copyableAddress ? /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                onClick: (e)=>{
                                    e.stopPropagation();
                                },
                                className: _cn7,
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(CopyHelper/* CopyHelper */.W, {
                                    toCopy: address,
                                    iconSize: 14,
                                    iconPosition: "right",
                                    color: "$neutral2",
                                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                        variant: "body4",
                                        color: "$neutral2",
                                        children: (0,addresses.shortenAddress)(address)
                                    })
                                })
                            }) : null,
                            addressEndAdornment
                        ]
                    })
                ]
            })
        ]
    });
}
__webpack_require__(999843);


/***/ }),

/***/ 641132:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   AS: () => (/* binding */ getHookRegistryKey),
/* harmony export */   RM: () => (/* binding */ hookRegistryQueryOptions),
/* harmony export */   Z3: () => (/* binding */ useHookRegistryMap)
/* harmony export */ });
/* unused harmony export buildHookRegistryMap */
/* harmony import */ var _tanstack_react_query__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(493014);
/* harmony import */ var _uniswap_client_liquidity_dist_uniswap_liquidity_v2_api_pb__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(956419);
/* harmony import */ var uniswap_src_data_apiClients_liquidityService_liquidityQueries__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(409859);
/* harmony import */ var utilities_src_time_time__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(87602);





const HOOK_LIST_LIMIT = 1e3;
function hookRegistryQueryOptions() {
    return uniswap_src_data_apiClients_liquidityService_liquidityQueries__WEBPACK_IMPORTED_MODULE_1__/* .liquidityQueries */ .t.hookList({
        params: new _uniswap_client_liquidity_dist_uniswap_liquidity_v2_api_pb__WEBPACK_IMPORTED_MODULE_0__/* .HookListRequest */ .sv({
            limit: HOOK_LIST_LIMIT
        }),
        staleTime: Infinity,
        gcTime: utilities_src_time_time__WEBPACK_IMPORTED_MODULE_2__.REACT_QUERY_GC_TIME_FOREVER_MS
    });
}
function getHookRegistryKey({ chainId, hookAddress }) {
    return `${chainId}-${hookAddress.toLowerCase()}`;
}
function buildHookRegistryMap(data) {
    const map = /* @__PURE__ */ new Map();
    for (const hook of data.hooks){
        map.set(getHookRegistryKey({
            chainId: hook.chainId,
            hookAddress: hook.address
        }), hook);
    }
    return map;
}
function useHookRegistryMap({ enabled = true } = {}) {
    const { data } = (0,_tanstack_react_query__WEBPACK_IMPORTED_MODULE_3__/* .useQuery */ .a)({
        ...hookRegistryQueryOptions(),
        select: buildHookRegistryMap,
        enabled
    });
    return data;
}


/***/ }),

/***/ 499384:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   E: () => (/* binding */ SUPPORTED_V2POOL_CHAIN_IDS),
/* harmony export */   G: () => (/* binding */ useNetworkSupportsV2)
/* harmony export */ });
/* harmony import */ var _uniswap_sdk_core__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(100760);
/* harmony import */ var hooks_useAccount__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(359352);



const SUPPORTED_V2POOL_CHAIN_IDS = Object.keys(_uniswap_sdk_core__WEBPACK_IMPORTED_MODULE_0__.V2_ROUTER_ADDRESSES).map((chainId)=>parseInt(chainId));
function useNetworkSupportsV2() {
    const { chainId } = (0,hooks_useAccount__WEBPACK_IMPORTED_MODULE_1__/* .useAccount */ .m)();
    return chainId && SUPPORTED_V2POOL_CHAIN_IDS.includes(chainId);
}


/***/ }),

/***/ 272586:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   i: () => (/* binding */ useCreateLiquidityContext)
/* harmony export */ });
/* harmony import */ var pages_Pool_Positions_create_CreatePositionContext__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(690011);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(566112);
/* harmony import */ var types_position__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(677169);
/* harmony import */ var _features_Liquidity_utils_currency__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(228512);





function toMigratingPosition(initial) {
    if (!initial) {
        return void 0;
    }
    return {
        tickLower: initial.tickLower,
        tickUpper: initial.tickUpper,
        isOutOfRange: initial.isOutOfRange,
        fee: {
            feeAmount: 0,
            tickSpacing: 0
        }
    };
}
function useCreateLiquidityContext() {
    const { positionState, setPositionState, derivedPositionInfo, hookSearchModalOpen, setHookSearchModalOpen, selectedHookEntry, setSelectedHookEntry } = (0,pages_Pool_Positions_create_CreatePositionContext__WEBPACK_IMPORTED_MODULE_1__/* .useCreatePositionContext */ .kU)();
    const { priceRangeState, setPriceRangeState: setLocalPriceRangeState } = (0,pages_Pool_Positions_create_CreatePositionContext__WEBPACK_IMPORTED_MODULE_1__/* .usePriceRangeContext */ .$s)();
    const displayCurrencies = (0,react__WEBPACK_IMPORTED_MODULE_0__.useMemo)(()=>{
        const [c0, c1] = derivedPositionInfo.currencies;
        return {
            [types_position__WEBPACK_IMPORTED_MODULE_2__/* .PositionField */ .R.TOKEN0]: positionState.currencyInputs[types_position__WEBPACK_IMPORTED_MODULE_2__/* .PositionField */ .R.TOKEN0] ?? c0 ?? void 0,
            [types_position__WEBPACK_IMPORTED_MODULE_2__/* .PositionField */ .R.TOKEN1]: positionState.currencyInputs[types_position__WEBPACK_IMPORTED_MODULE_2__/* .PositionField */ .R.TOKEN1] ?? c1 ?? void 0
        };
    }, [
        derivedPositionInfo.currencies,
        positionState.currencyInputs
    ]);
    const sdkCurrencies = (0,react__WEBPACK_IMPORTED_MODULE_0__.useMemo)(()=>{
        const protocolVersion = positionState.protocolVersion;
        return {
            [types_position__WEBPACK_IMPORTED_MODULE_2__/* .PositionField */ .R.TOKEN0]: displayCurrencies[types_position__WEBPACK_IMPORTED_MODULE_2__/* .PositionField */ .R.TOKEN0] ? (0,_features_Liquidity_utils_currency__WEBPACK_IMPORTED_MODULE_3__/* .getCurrencyForProtocol */ .C)(displayCurrencies[types_position__WEBPACK_IMPORTED_MODULE_2__/* .PositionField */ .R.TOKEN0], protocolVersion) ?? void 0 : void 0,
            [types_position__WEBPACK_IMPORTED_MODULE_2__/* .PositionField */ .R.TOKEN1]: displayCurrencies[types_position__WEBPACK_IMPORTED_MODULE_2__/* .PositionField */ .R.TOKEN1] ? (0,_features_Liquidity_utils_currency__WEBPACK_IMPORTED_MODULE_3__/* .getCurrencyForProtocol */ .C)(displayCurrencies[types_position__WEBPACK_IMPORTED_MODULE_2__/* .PositionField */ .R.TOKEN1], protocolVersion) ?? void 0 : void 0
        };
    }, [
        displayCurrencies,
        positionState.protocolVersion
    ]);
    const setPriceRangeState = (0,react__WEBPACK_IMPORTED_MODULE_0__.useCallback)((action)=>{
        setLocalPriceRangeState((prev)=>{
            const next = typeof action === "function" ? action(prev) : action;
            return {
                ...prev,
                ...next,
                inputMode: next.inputMode ?? prev.inputMode
            };
        });
    }, [
        setLocalPriceRangeState
    ]);
    const adaptedPositionState = (0,react__WEBPACK_IMPORTED_MODULE_0__.useMemo)(()=>({
            ...positionState,
            migratingPosition: toMigratingPosition(positionState.initialPosition)
        }), [
        positionState
    ]);
    return {
        currencies: {
            display: displayCurrencies,
            sdk: sdkCurrencies
        },
        priceRangeState,
        setPriceRangeState,
        positionState: adaptedPositionState,
        setPositionState,
        protocolVersion: positionState.protocolVersion,
        hookSearchModalOpen,
        setHookSearchModalOpen,
        selectedHookEntry,
        setSelectedHookEntry
    };
}


/***/ }),

/***/ 690011:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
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


/***/ }),

/***/ 145084:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";

// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  v: () => (/* binding */ CurrencySelector),
  H: () => (/* binding */ SelectTokensStep)
});

// EXTERNAL MODULE: ../../node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(384250);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/events.ts
var events = __webpack_require__(478350);
// EXTERNAL MODULE: ../../node_modules/@uniswap/client-pools/dist/pools/v1/types_pb.js
var types_pb = __webpack_require__(630699);
// EXTERNAL MODULE: ../../packages/sdk-core/src/index.ts
var src = __webpack_require__(100760);
// EXTERNAL MODULE: ./src/components/CreatingPoolInfo/CreatingPoolInfo.tsx
var CreatingPoolInfo = __webpack_require__(457847);
// EXTERNAL MODULE: ./src/components/ErrorCallout/index.tsx
var ErrorCallout = __webpack_require__(505330);
// EXTERNAL MODULE: ./src/components/Liquidity/utils.tsx + 1 modules
var utils = __webpack_require__(643054);
// EXTERNAL MODULE: ./src/components/Modal/GetHelpHeader.tsx
var GetHelpHeader = __webpack_require__(548723);
// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
// EXTERNAL MODULE: ../../node_modules/react-i18next/dist/es/index.js + 15 modules
var es = __webpack_require__(439891);
// EXTERNAL MODULE: ./src/theme/components/CopyHelper.tsx + 1 modules
var CopyHelper = __webpack_require__(103978);
// EXTERNAL MODULE: ../../packages/ui/src/components/touchable/TouchableArea/TouchableArea.tsx + 4 modules
var TouchableArea = __webpack_require__(626520);
// EXTERNAL MODULE: ../../packages/ui/src/components/text/Text.tsx + 1 modules
var Text = __webpack_require__(820503);
// EXTERNAL MODULE: ../../packages/ui/src/animations/components/HeightAnimator.tsx
var HeightAnimator = __webpack_require__(429697);
// EXTERNAL MODULE: ../../packages/ui/src/components/checkbox/Checkbox.tsx
var Checkbox = __webpack_require__(482258);
// EXTERNAL MODULE: ../../packages/ui/src/components/buttons/Button/Button.tsx
var Button = __webpack_require__(725563);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/AlertTriangleFilled.tsx
var AlertTriangleFilled = __webpack_require__(364430);
// EXTERNAL MODULE: ../../node_modules/react-native-svg/lib/module/index.js + 14 modules
var lib_module = __webpack_require__(7182);
// EXTERNAL MODULE: ../../packages/ui/src/components/factories/createIcon.tsx + 1 modules
var createIcon = __webpack_require__(619695);
;// CONCATENATED MODULE: ../../packages/ui/src/components/icons/ContractInteraction.tsx




const [ContractInteraction, AnimatedContractInteraction] = (0,createIcon/* createIcon */.I)({
    name: "ContractInteraction",
    getIcon: (props)=>/*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Svg */.ny, {
            viewBox: "0 0 24 24",
            fill: "none",
            ...props,
            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Path */.y$, {
                d: "M17 3H7C5 3 4 4 4 6V18C4 20 5 21 7 21H17C19 21 20 20 20 18V6C20 4 19 3 17 3ZM8 16.75C7.586 16.75 7.25 16.414 7.25 16C7.25 15.586 7.586 15.25 8 15.25C8.414 15.25 8.75 15.586 8.75 16C8.75 16.414 8.414 16.75 8 16.75ZM8 12.75C7.586 12.75 7.25 12.414 7.25 12C7.25 11.586 7.586 11.25 8 11.25C8.414 11.25 8.75 11.586 8.75 12C8.75 12.414 8.414 12.75 8 12.75ZM8 8.75C7.586 8.75 7.25 8.414 7.25 8C7.25 7.586 7.586 7.25 8 7.25C8.414 7.25 8.75 7.586 8.75 8C8.75 8.414 8.414 8.75 8 8.75ZM16 16.75H11C10.586 16.75 10.25 16.414 10.25 16C10.25 15.586 10.586 15.25 11 15.25H16C16.414 15.25 16.75 15.586 16.75 16C16.75 16.414 16.414 16.75 16 16.75ZM16 12.75H11C10.586 12.75 10.25 12.414 10.25 12C10.25 11.586 10.586 11.25 11 11.25H16C16.414 11.25 16.75 11.586 16.75 12C16.75 12.414 16.414 12.75 16 12.75ZM16 8.75H11C10.586 8.75 10.25 8.414 10.25 8C10.25 7.586 10.586 7.25 11 7.25H16C16.414 7.25 16.75 7.586 16.75 8C16.75 8.414 16.414 8.75 16 8.75Z",
                fill: "currentColor"
            })
        })
});

// EXTERNAL MODULE: ../../packages/ui/src/components/icons/DocumentList.tsx
var DocumentList = __webpack_require__(990359);
;// CONCATENATED MODULE: ../../packages/ui/src/components/icons/Page.tsx




const [Page, AnimatedPage] = (0,createIcon/* createIcon */.I)({
    name: "Page",
    getIcon: (props)=>/*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Svg */.ny, {
            viewBox: "0 0 16 16",
            fill: "none",
            ...props,
            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module.G, {
                id: "page",
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Path */.y$, {
                    id: "Vector",
                    d: "M11.2533 10H13.48C13.44 10.06 13.3933 10.1067 13.34 10.16L10.16 13.34C10.1067 13.3933 10.06 13.44 10 13.48V11.2533C10 10.56 10.5599 10 11.2533 10ZM14 4.24666V8.56665C14 8.71332 13.9866 8.86 13.9533 9H11.2533C10.0066 9 9 10.0067 9 11.2533V13.9534C8.86 13.9867 8.7134 14 8.56673 14H4.25326C2.74659 14 2 13.2467 2 11.7467V4.24666C2 2.74666 2.74659 2 4.25326 2H11.7467C13.2534 2 14 2.74666 14 4.24666ZM8.5 9.33333C8.5 9.05733 8.276 8.83333 8 8.83333H5.33333C5.05733 8.83333 4.83333 9.05733 4.83333 9.33333C4.83333 9.60933 5.05733 9.83333 5.33333 9.83333H8C8.276 9.83333 8.5 9.60933 8.5 9.33333ZM11.1667 6.33333C11.1667 6.05733 10.9427 5.83333 10.6667 5.83333H5.33333C5.05733 5.83333 4.83333 6.05733 4.83333 6.33333C4.83333 6.60933 5.05733 6.83333 5.33333 6.83333H10.6667C10.9427 6.83333 11.1667 6.60933 11.1667 6.33333Z",
                    fill: "currentColor"
                })
            })
        }),
    defaultFill: "#9B9B9B"
});

// EXTERNAL MODULE: ../../packages/ui/src/components/icons/RotatableChevron.tsx + 1 modules
var RotatableChevron = __webpack_require__(30354);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/modals/Modal.web.tsx
var Modal_web = __webpack_require__(547314);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/TokenSelector/TokenSelector.tsx
var TokenSelector = __webpack_require__(793290);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/text/LearnMoreLink.tsx
var LearnMoreLink = __webpack_require__(516567);
// EXTERNAL MODULE: ../../packages/uniswap/src/constants/urls.ts
var urls = __webpack_require__(796058);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/Trace.tsx
var Trace = __webpack_require__(720720);
// EXTERNAL MODULE: ../../packages/uniswap/src/test/fixtures/testIDs.ts
var testIDs = __webpack_require__(481159);
// EXTERNAL MODULE: ../../packages/utilities/src/addresses/index.ts
var addresses = __webpack_require__(588851);
// EXTERNAL MODULE: ../../node_modules/@tamagui/helpers/dist/esm/index.mjs + 7 modules
var esm = __webpack_require__(54890);
;// CONCATENATED MODULE: ./src/components/Liquidity/HookModal.tsx


const _cn14 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap56 ";
const _cn13 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _gap-t-space-gap56 _borderTopLeftRadius-t-radius-ro291586449 _borderTopRightRadius-t-radius-ro291586449 _borderBottomRightRadius-t-radius-ro291586449 _borderBottomLeftRadius-t-radius-ro291586449 _backgroundColor-surface2 _pt-t-space-gap1569 _pr-t-space-gap1569 _pb-t-space-gap1569 _pl-t-space-gap1569 ";
const _cn12 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-1 _flexDirection-row _alignItems-center _flexGrow-1 _gap-t-space-gap52 ";
const _cn11 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _borderTopLeftRadius-t-radius-ro291586449 _borderTopRightRadius-t-radius-ro291586449 _borderBottomRightRadius-t-radius-ro291586449 _borderBottomLeftRadius-t-radius-ro291586449 _backgroundColor-surface2 _pt-t-space-gap1569 _pb-t-space-gap1569 _pr-t-space-gap1573 _pl-t-space-gap1573 ";
const _cn10 = " _backgroundColor-surface3";
const _cn1 = " _backgroundColor-statusCriti3045924";
const _cn0 = " _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _mr-auto _ml-auto _pt-t-space-pad1331704929 _pr-t-space-pad1331704929 _pb-t-space-pad1331704929 _pl-t-space-pad1331704929 _borderTopLeftRadius-t-radius-ro291586453 _borderTopRightRadius-t-radius-ro291586453 _borderBottomRightRadius-t-radius-ro291586453 _borderBottomLeftRadius-t-radius-ro291586453 _justifyContent-center  ";
const _cn9 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column ";
const _cn8 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-spa1360334047 ";
const _cn7 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _flexWrap-wrap _width-5537 ";
const _cn6 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-1 _flexDirection-row _flexGrow-1 _alignItems-center _gap-t-space-gap52 _mb-auto ";
const _cn5 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row ";
const _cn4 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap56 _mt-t-space-pad1331704925 ";
const _cn3 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-1 _flexDirection-row _flexGrow-1 _gap-t-space-gap52 _alignItems-center ";
const _cn2 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center ";
const _cn = "  is_Separator _display-flex _alignItems-stretch _flexDirection-column _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _borderTopColor-surface3 _borderRightColor-surface3 _borderBottomColor-surface3 _borderLeftColor-surface3 _flexShrink-1 _borderTopWidth-0px _borderRightWidth-0px _borderBottomWidth-1px _borderLeftWidth-0px _flexGrow-1 _height-0px _maxHeight-0px _mt-t-space-gap56 _mb-t-space-gap56 _borderBottomStyle-solid _borderTopStyle-solid _borderLeftStyle-solid _borderRightStyle-solid ";



















function HookWarnings({ flags, hasDangerous }) {
    const { t } = (0,es.useTranslation)();
    const [expandedProperties, setExpandedProperties] = (0,react.useState)(hasDangerous);
    const toggleExpandedProperties = ()=>{
        setExpandedProperties((state)=>!state);
    };
    if (!flags.length) {
        return null;
    }
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                className: _cn
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(TouchableArea.TouchableArea, {
                onPress: toggleExpandedProperties,
                children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                    className: _cn2,
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                            className: _cn3,
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(ContractInteraction, {
                                    color: "$neutral2",
                                    size: "$icon.16"
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                    variant: "buttonLabel3",
                                    color: "$neutral2",
                                    children: expandedProperties ? t("position.addingHook.hideProperties") : t("position.addingHook.viewProperties")
                                })
                            ]
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(RotatableChevron.RotatableChevron, {
                            direction: expandedProperties ? "up" : "down",
                            color: "$neutral2",
                            width: 16,
                            height: 16
                        })
                    ]
                })
            }),
            expandedProperties && /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                className: _cn4,
                children: flags.map(({ Icon, name, info, dangerous })=>/*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: _cn5,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                className: _cn6,
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Icon, {
                                        size: "$icon.16",
                                        color: dangerous ? "$statusCritical" : "$neutral2"
                                    }),
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                        variant: "body3",
                                        color: dangerous ? "$statusCritical" : "$neutral2",
                                        children: name
                                    })
                                ]
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                className: _cn7,
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                    variant: "body4",
                                    color: dangerous ? "$statusCritical" : "$neutral2",
                                    children: info
                                })
                            })
                        ]
                    }, name))
            })
        ]
    });
}
function HookModal({ isOpen, onClose, onClearHook, onContinue, address }) {
    const { t } = (0,es.useTranslation)();
    const [disclaimerChecked, setDisclaimerChecked] = (0,react.useState)(false);
    (0,react.useEffect)(()=>{
        setDisclaimerChecked(false);
    }, [
        isOpen
    ]);
    const handleClearHook = ()=>{
        onClearHook();
        onClose();
    };
    const onDisclaimerChecked = ()=>{
        setDisclaimerChecked((state)=>!state);
    };
    const { flags, hasDangerous } = (0,react.useMemo)(()=>{
        if (!address) {
            return {
                flags: [],
                hasDangerous: false
            };
        }
        let hasDangerous2 = false;
        const flagInfos = {};
        (0,utils/* getFlagsFromContractAddress */.GV)(address).forEach((flag)=>{
            var _warning, _warning1;
            const warning = (0,utils/* getFlagWarning */.t_)(flag, t);
            if ((_warning = warning) === null || _warning === void 0 ? void 0 : _warning.dangerous) {
                hasDangerous2 = true;
            }
            if ((_warning1 = warning) === null || _warning1 === void 0 ? void 0 : _warning1.name) {
                flagInfos[warning.name] = warning;
            }
        });
        return {
            flags: Object.values(flagInfos),
            hasDangerous: hasDangerous2
        };
    }, [
        address,
        t
    ]);
    const canContinue = !hasDangerous || hasDangerous && disclaimerChecked;
    const handleContinue = ()=>{
        if (canContinue) {
            onContinue();
            onClose();
        }
    };
    if (!address) {
        return null;
    }
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Modal_web.Modal, {
        name: events.ModalName.Hook,
        onClose: onClose,
        isModalOpen: isOpen,
        maxWidth: TokenSelector.TOKEN_SELECTOR_WEB_MAX_WIDTH,
        analyticsProperties: {
            hook_address: address,
            hasDangerous
        },
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(HeightAnimator/* HeightAnimator */.I, {
            animation: "fast",
            children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: _cn8,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(GetHelpHeader/* GetHelpHeader */.f, {
                        closeModal: onClose
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: _cn9,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                className: (0,esm/* concatClassName */.Ej)("" + (_cn0 + (hasDangerous ? _cn1 : _cn10))),
                                children: hasDangerous ? /*#__PURE__*/ (0,jsx_runtime.jsx)(AlertTriangleFilled.AlertTriangleFilled, {
                                    size: "$icon.24",
                                    color: "$statusCritical"
                                }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(DocumentList/* DocumentList */.R, {
                                    size: "$icon.24",
                                    color: "$neutral1"
                                })
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "subheading1",
                                textAlign: "center",
                                mt: "$padding16",
                                children: hasDangerous ? t("position.hook.warningHeader") : t("position.addingHook")
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "body2",
                                color: "$neutral2",
                                textAlign: "center",
                                my: "$padding8",
                                children: hasDangerous ? t("position.hook.warningInfo") : t("position.addingHook.disclaimer")
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(LearnMoreLink.LearnMoreLink, {
                                centered: true,
                                url: urls.uniswapUrls.helpArticleUrls.addingV4Hooks,
                                textVariant: "buttonLabel3"
                            })
                        ]
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: _cn11,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                className: _cn5,
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                        className: _cn12,
                                        children: [
                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Page, {
                                                color: "$neutral2",
                                                size: "$icon.16"
                                            }),
                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                variant: "body3",
                                                color: "$neutral2",
                                                children: t("common.text.contract")
                                            })
                                        ]
                                    }),
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(CopyHelper/* CopyHelper */.W, {
                                        toCopy: address,
                                        iconSize: 16,
                                        iconPosition: "right",
                                        color: "$neutral2",
                                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                            variant: "body3",
                                            color: "$neutral2",
                                            children: (0,addresses.shortenAddress)(address)
                                        })
                                    })
                                ]
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(HookWarnings, {
                                flags: flags,
                                hasDangerous: hasDangerous
                            })
                        ]
                    }),
                    hasDangerous && /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: _cn13,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Checkbox/* Checkbox */.X, {
                                size: "$icon.16",
                                checked: disclaimerChecked,
                                onPress: onDisclaimerChecked
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "buttonLabel4",
                                color: "$neutral2",
                                children: t("position.hook.disclaimer")
                            })
                        ]
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: _cn14,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Trace["default"], {
                                logPress: true,
                                element: events.ElementName.Cancel,
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                                    size: "small",
                                    emphasis: "secondary",
                                    onPress: handleClearHook,
                                    children: t("position.removeHook")
                                })
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Trace["default"], {
                                logPress: true,
                                element: events.ElementName.Continue,
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                                    isDisabled: !canContinue,
                                    size: "small",
                                    variant: "branded",
                                    testID: testIDs.TestID.HookModalContinueButton,
                                    onPress: handleContinue,
                                    children: t("common.button.continue")
                                })
                            })
                        ]
                    })
                ]
            })
        })
    });
}

__webpack_require__(777571);

// EXTERNAL MODULE: ./src/components/Liquidity/hooks.ts + 2 modules
var hooks = __webpack_require__(575171);
// EXTERNAL MODULE: ./src/components/Logo/DoubleLogo.tsx
var DoubleLogo = __webpack_require__(577837);
// EXTERNAL MODULE: ./src/components/LpIncentives/LpIncentivesAprDisplay.tsx
var LpIncentivesAprDisplay = __webpack_require__(561595);
// EXTERNAL MODULE: ./src/components/SearchModal/CurrencySearchModal.tsx + 1 modules
var CurrencySearchModal = __webpack_require__(707339);
// EXTERNAL MODULE: ./src/components/Tooltip.tsx + 1 modules
var Tooltip = __webpack_require__(919550);
// EXTERNAL MODULE: ./src/constants/misc.ts
var misc = __webpack_require__(377503);
// EXTERNAL MODULE: ./src/graphql/data/apollo/AdaptiveTokenBalancesProvider.tsx
var AdaptiveTokenBalancesProvider = __webpack_require__(312521);
// EXTERNAL MODULE: ./src/hooks/useNetworkSupportsV2.ts
var useNetworkSupportsV2 = __webpack_require__(499384);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/Search.tsx
var Search = __webpack_require__(313902);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/X.tsx
var X = __webpack_require__(680754);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/types.ts
var types = __webpack_require__(468799);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/constants/index.ts
var constants = __webpack_require__(601743);
// EXTERNAL MODULE: ./src/features/Liquidity/Create/hooks/useLiquidityUrlState.ts
var useLiquidityUrlState = __webpack_require__(740214);
// EXTERNAL MODULE: ./src/features/Liquidity/HookCard.tsx + 1 modules
var HookCard = __webpack_require__(889156);
// EXTERNAL MODULE: ./src/hooks/useHookRegistryMap.ts
var useHookRegistryMap = __webpack_require__(641132);
// EXTERNAL MODULE: ./src/pages/CreatePosition/CreateLiquidityContextProvider.tsx
var CreateLiquidityContextProvider = __webpack_require__(272586);
// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/types.ts
var create_types = __webpack_require__(92148);
;// CONCATENATED MODULE: ./src/features/Liquidity/Create/AddHook.tsx


const AddHook_cn4 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-1 _flexDirection-column _flexGrow-1 _gap-t-space-gap52 ";
const AddHook_cn3 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-flex-start _justifyContent-space-betwe3241 _gap-t-space-gap1569 ";
const AddHook_cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap56 ";
const AddHook_cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _gap-t-space-gap56 ";















function AddHook() {
    var _currencies_display_TOKEN0, _currencies_display_TOKEN1, _hookRegistryMap;
    const { t } = (0,es.useTranslation)();
    const { hook: initialHook } = (0,useLiquidityUrlState/* useLiquidityUrlState */.aO)();
    const { positionState: { hook, protocolVersion }, currencies, setPositionState, setHookSearchModalOpen, selectedHookEntry, setSelectedHookEntry } = (0,CreateLiquidityContextProvider/* useCreateLiquidityContext */.i)();
    const rawChainId = ((_currencies_display_TOKEN0 = currencies.display.TOKEN0) === null || _currencies_display_TOKEN0 === void 0 ? void 0 : _currencies_display_TOKEN0.chainId) ?? ((_currencies_display_TOKEN1 = currencies.display.TOKEN1) === null || _currencies_display_TOKEN1 === void 0 ? void 0 : _currencies_display_TOKEN1.chainId);
    const chainId = (0,types.isUniverseChainId)(rawChainId) ? rawChainId : void 0;
    const hookRegistryMap = (0,useHookRegistryMap/* useHookRegistryMap */.Z3)({
        enabled: !!hook || !!initialHook
    });
    const registryHookEntry = hook && chainId ? (_hookRegistryMap = hookRegistryMap) === null || _hookRegistryMap === void 0 ? void 0 : _hookRegistryMap.get((0,useHookRegistryMap/* getHookRegistryKey */.AS)({
        chainId,
        hookAddress: hook
    })) : void 0;
    const hookEntry = selectedHookEntry ?? registryHookEntry;
    (0,react.useEffect)(()=>{
        if (initialHook && protocolVersion === types_pb/* ProtocolVersion */.Qe.V4) {
            setPositionState((state)=>({
                    ...state,
                    hook: initialHook
                }));
        }
    }, [
        initialHook,
        protocolVersion,
        setPositionState
    ]);
    const onClearHook = (0,react.useCallback)(()=>{
        setSelectedHookEntry(void 0);
        setPositionState((state)=>({
                ...state,
                hook: void 0,
                userApprovedHook: void 0,
                fee: create_types/* DEFAULT_POSITION_STATE */.vF.fee
            }));
    }, [
        setSelectedHookEntry,
        setPositionState
    ]);
    if (hook) {
        var _hookEntry, _hookEntry1, _hookEntry2;
        return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
            className: AddHook_cn,
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsx)(TouchableArea.TouchableArea, {
                    flex: 1,
                    onPress: ()=>setHookSearchModalOpen(true),
                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(HookCard/* HookCard */.R, {
                        address: hook,
                        name: (_hookEntry = hookEntry) === null || _hookEntry === void 0 ? void 0 : _hookEntry.name,
                        chain: (_hookEntry1 = hookEntry) === null || _hookEntry1 === void 0 ? void 0 : _hookEntry1.chain,
                        chainId: chainId,
                        verified: (_hookEntry2 = hookEntry) === null || _hookEntry2 === void 0 ? void 0 : _hookEntry2.verifiedSource
                    })
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(TouchableArea.TouchableArea, {
                    testID: testIDs.TestID.HookClearButton,
                    onPress: (e)=>{
                        e.preventDefault();
                        onClearHook();
                    },
                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(X.X, {
                        size: "$icon.20",
                        color: "$neutral2"
                    })
                })
            ]
        });
    }
    return /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
        className: AddHook_cn2,
        children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
            className: AddHook_cn3,
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                    className: AddHook_cn4,
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                            className: AddHook_cn,
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                    variant: "subheading1",
                                    children: t("position.addHook")
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                    variant: "body3",
                                    color: "$neutral2",
                                    children: t("common.optional")
                                })
                            ]
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                            variant: "body3",
                            color: "$neutral2",
                            children: t("position.addHook.subtitle")
                        })
                    ]
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(Trace["default"], {
                    logPress: true,
                    element: constants.ElementName.AddHook,
                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                        size: "small",
                        emphasis: "secondary",
                        fill: false,
                        icon: /*#__PURE__*/ (0,jsx_runtime.jsx)(Search.Search, {
                            size: "$icon.16"
                        }),
                        testID: testIDs.TestID.HookSelectButton,
                        onPress: ()=>setHookSearchModalOpen(true),
                        children: t("common.button.search")
                    })
                })
            ]
        })
    });
}
__webpack_require__(576925);

// EXTERNAL MODULE: ../../packages/uniswap/src/utils/addresses.ts
var utils_addresses = __webpack_require__(16899);
;// CONCATENATED MODULE: ./src/pages/Pool/Positions/create/hookAddressUtils.ts


function normalizeHookAddress(value) {
    return (0,utils_addresses.getValidAddress)(value) ?? void 0;
}
function toHookModalAddress(value) {
    return normalizeHookAddress(value);
}
function isHookUserApproved(hook, userApprovedHook) {
    const normalizedHook = normalizeHookAddress(hook);
    const normalizedApproval = normalizeHookAddress(userApprovedHook);
    return !!normalizedHook && !!normalizedApproval && (0,utils_addresses.areAddressesEqual)(normalizedHook, normalizedApproval);
}
function needsHookApprovalBeforeContinue(hook, userApprovedHook) {
    return !!normalizeHookAddress(hook) && !isHookUserApproved(hook, userApprovedHook);
}

// EXTERNAL MODULE: ./src/state/swap/hooks.tsx
var swap_hooks = __webpack_require__(260744);
// EXTERNAL MODULE: ../../packages/uniswap/src/constants/tokens.ts
var tokens = __webpack_require__(167759);
;// CONCATENATED MODULE: ./src/pages/Pool/Positions/create/selectTokenStepWarnings.ts




function getWrappedNativeWarning(protocolVersion, token0, token1) {
    var _wethToken0, _token1, _wethToken1;
    if (protocolVersion !== types_pb/* ProtocolVersion */.Qe.V4) {
        return void 0;
    }
    const wethToken0 = token0 && tokens.WRAPPED_NATIVE_CURRENCY[token0.chainId];
    if (token0 && ((_wethToken0 = wethToken0) === null || _wethToken0 === void 0 ? void 0 : _wethToken0.equals(token0))) {
        const nativeToken = (0,tokens.nativeOnChain)(token0.chainId);
        return {
            wrappedToken: token0,
            nativeToken,
            swapUrlParams: (0,swap_hooks/* serializeSwapStateToURLParameters */.bv)({
                chainId: token0.chainId,
                inputCurrency: token0,
                outputCurrency: nativeToken
            })
        };
    }
    const wethToken1 = token1 && tokens.WRAPPED_NATIVE_CURRENCY[(_token1 = token1) === null || _token1 === void 0 ? void 0 : _token1.chainId];
    if (token1 && ((_wethToken1 = wethToken1) === null || _wethToken1 === void 0 ? void 0 : _wethToken1.equals(token1))) {
        const nativeToken = (0,tokens.nativeOnChain)(token1.chainId);
        return {
            wrappedToken: token1,
            nativeToken,
            swapUrlParams: (0,swap_hooks/* serializeSwapStateToURLParameters */.bv)({
                chainId: token1.chainId,
                inputCurrency: token1,
                outputCurrency: nativeToken
            })
        };
    }
    return void 0;
}
function selectTokensStepHasBlockingError({ protocolVersion, token0, token1, isV4UnsupportedTokenSelected, fotErrorToken }) {
    return isV4UnsupportedTokenSelected || Boolean(getWrappedNativeWarning(protocolVersion, token0, token1)) || Boolean(fotErrorToken);
}

// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/CreatePositionContext.tsx
var CreatePositionContext = __webpack_require__(690011);
// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/shared.tsx
var shared = __webpack_require__(981264);
// EXTERNAL MODULE: ../../node_modules/react-router/dist/index.js
var dist = __webpack_require__(656894);
// EXTERNAL MODULE: ./src/state/multichain/useMultichainContext.tsx
var useMultichainContext = __webpack_require__(256896);
// EXTERNAL MODULE: ./src/theme/components/styles/clickable.tsx
var clickable = __webpack_require__(350501);
// EXTERNAL MODULE: ./src/types/position.ts
var position = __webpack_require__(677169);
// EXTERNAL MODULE: ../../packages/utilities/src/react/hooks.ts
var react_hooks = __webpack_require__(832047);
// EXTERNAL MODULE: ../../packages/ui/src/components/buttons/DropdownButton/DropdownButton.tsx + 3 modules
var DropdownButton = __webpack_require__(573823);
// EXTERNAL MODULE: ../../node_modules/@tamagui/web/dist/esm/styled.mjs + 2 modules
var styled = __webpack_require__(56250);
// EXTERNAL MODULE: ../../packages/ui/src/components/layout/Flex.tsx
var Flex = __webpack_require__(27026);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/CheckCircleFilled.tsx
var CheckCircleFilled = __webpack_require__(118389);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/InfoCircleFilled.tsx
var InfoCircleFilled = __webpack_require__(35292);
// EXTERNAL MODULE: ../../packages/ui/src/theme/iconSizes.ts
var iconSizes = __webpack_require__(72757);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/CurrencyLogo/TokenLogo.tsx
var TokenLogo = __webpack_require__(901976);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/hooks/useEnabledChains.ts + 1 modules
var useEnabledChains = __webpack_require__(974077);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/gating/flags.ts
var flags = __webpack_require__(744437);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/gating/hooks.ts
var gating_hooks = __webpack_require__(807182);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/language/LocalizationContext.tsx
var LocalizationContext = __webpack_require__(610889);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/send.web.ts
var send_web = __webpack_require__(589795);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/tokens/useCurrencyInfo.ts
var useCurrencyInfo = __webpack_require__(195383);
// EXTERNAL MODULE: ../../packages/uniswap/src/utils/currencyId.ts
var currencyId = __webpack_require__(119547);
// EXTERNAL MODULE: ./src/utils/formatNumbers.ts + 1 modules
var formatNumbers = __webpack_require__(518462);
// EXTERNAL MODULE: ../../packages/utilities/src/telemetry/trace/TraceContext.tsx
var TraceContext = __webpack_require__(672429);
// EXTERNAL MODULE: ./src/utils/networkSupportsV4.ts
var networkSupportsV4 = __webpack_require__(250905);
;// CONCATENATED MODULE: ./src/pages/Pool/Positions/create/SelectTokenStep.tsx


const _cn22 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row ";
const _cn21 = "  _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _display-flex _gap-t-space-gap1569 ";
const _cn20 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _gap-t-space-spa1360334080 _mt-t-space-spa94665589 _pt-t-space-spa1360334080 _pr-t-space-spa1360334080 _pb-t-space-spa1360334080 _pl-t-space-spa1360334080 _backgroundColor-accent2 _borderBottomLeftRadius-t-radius-ro291586453 _borderBottomRightRadius-t-radius-ro291586453 _width-10037  _pt-_sm_t-space-spa94665591 _pr-_sm_t-space-spa94665591 _pb-_sm_t-space-spa94665591 _pl-_sm_t-space-spa94665591 _gap-_sm_t-space-spa94665591";
const _cn19 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _justifyContent-center _borderTopLeftRadius-t-radius-ro840690004 _borderTopRightRadius-t-radius-ro840690004 _borderBottomRightRadius-t-radius-ro840690004 _borderBottomLeftRadius-t-radius-ro840690004 _backgroundColor-surface3 _pr-7px _pl-7px ";
const _cn18 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _justifyContent-center _borderTopLeftRadius-t-radius-ro840690004 _borderTopRightRadius-t-radius-ro840690004 _borderBottomRightRadius-t-radius-ro840690004 _borderBottomLeftRadius-t-radius-ro840690004 _backgroundColor-surface3 _pr-7px _pl-7px _pt-2px _pb-2px  _display-_md_none";
const _cn17 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap56 _alignItems-center ";
const _cn16 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _flexShrink-1 _flexDirection-column _gap-t-space-gap52 _flexGrow-1 _minWidth-0px ";
const _cn15 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-spa1360334047 _justifyContent-space-betwe3241 _alignItems-center _pt-t-space-spa1360334080 _pb-t-space-spa1360334080 _pr-t-space-spa1360334076 _pl-t-space-spa1360334076 ";
const SelectTokenStep_cn14 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _borderTopLeftRadius-t-radius-ro291586453 _borderTopRightRadius-t-radius-ro291586453 _borderBottomRightRadius-t-radius-ro291586453 _borderBottomLeftRadius-t-radius-ro291586453 _borderTopWidth-t-space-spa94665586 _borderRightWidth-t-space-spa94665586 _borderBottomWidth-t-space-spa94665586 _borderLeftWidth-t-space-spa94665586 _borderTopColor-surface3 _borderRightColor-surface3 _borderBottomColor-surface3 _borderLeftColor-surface3 _borderBottomStyle-solid _borderTopStyle-solid _borderLeftStyle-solid _borderRightStyle-solid ";
const SelectTokenStep_cn13 = " _pointerEvents-auto _opacity-1";
const SelectTokenStep_cn12 = " _pointerEvents-none _opacity-0--5";
const SelectTokenStep_cn11 = " _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-spa94665593  ";
const SelectTokenStep_cn10 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-spa1360334047 ";
const SelectTokenStep_cn1 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap1573  _flexDirection-_md_column";
const SelectTokenStep_cn0 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _flexGrow-1 ";
const SelectTokenStep_cn9 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap1573 _pt-t-space-spa94665589 _pb-t-space-spa94665589 _alignItems-center ";
const SelectTokenStep_cn8 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-spa1360334080 ";
const SelectTokenStep_cn7 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-spa1360334076 ";
const SelectTokenStep_cn6 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column ";
const SelectTokenStep_cn5 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-space-betwe3241 _width-10037 _alignItems-flex-end ";
const SelectTokenStep_cn4 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _mt-t-space-spa1360334076 _gap-t-space-spa94665587 _alignItems-flex-end ";
const SelectTokenStep_cn3 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-10px _justifyContent-space-betwe3241 ";
const SelectTokenStep_cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-spa94665593 ";
const SelectTokenStep_cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-spa94665593 _alignItems-center ";














































const CurrencySelector = ({ currencyInfo, onPress, emphasis })=>{
    var _currencyInfo, _currencyInfo1;
    const { t } = (0,es.useTranslation)();
    const currency = (_currencyInfo = currencyInfo) === null || _currencyInfo === void 0 ? void 0 : _currencyInfo.currency;
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(DropdownButton/* DropdownButton */.P, {
        emphasis: emphasis,
        onPress: onPress,
        elementPositioning: "grouped",
        isExpanded: false,
        children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
            className: SelectTokenStep_cn,
            children: [
                currency && /*#__PURE__*/ (0,jsx_runtime.jsx)(TokenLogo.TokenLogo, {
                    size: iconSizes/* iconSizes */._.icon24,
                    chainId: currency.chainId,
                    name: currency.name,
                    symbol: currency.symbol,
                    url: (_currencyInfo1 = currencyInfo) === null || _currencyInfo1 === void 0 ? void 0 : _currencyInfo1.logoUrl
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                    variant: "buttonLabel2",
                    color: currency ? "$neutral1" : "$surface1",
                    children: currency ? currency.symbol : t("fiatOnRamp.button.chooseToken")
                })
            ]
        })
    });
};
const FeeTierContainer = (0,styled/* styled */.z)(Flex.Flex, {
    flex: 1,
    width: "100%",
    p: "$spacing12",
    gap: "$spacing8",
    borderRadius: "$rounded12",
    borderWidth: 1,
    borderColor: "$surface3",
    position: "relative",
    ...clickable/* ClickableTamaguiStyle */.G
});
const FeeTier = ({ feeTier, selected, onSelect, isLpIncentivesEnabled })=>{
    const { t } = (0,es.useTranslation)();
    const { formatPercent } = (0,formatNumbers/* useFormatter */.Gb)();
    const { formatNumberOrString } = (0,LocalizationContext.useLocalizationContext)();
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(FeeTierContainer, {
        onPress: ()=>onSelect(feeTier.value),
        background: selected ? "$surface3" : "$surface1",
        justifyContent: "space-between",
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: SelectTokenStep_cn2,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: SelectTokenStep_cn3,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "buttonLabel3",
                                children: formatPercent(new src.Percent(feeTier.value.feeAmount, 1e6))
                            }),
                            selected && /*#__PURE__*/ (0,jsx_runtime.jsx)(CheckCircleFilled.CheckCircleFilled, {
                                size: "$icon.16"
                            })
                        ]
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                        variant: "body4",
                        children: feeTier.title
                    })
                ]
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                className: SelectTokenStep_cn4,
                children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                    className: SelectTokenStep_cn5,
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                            className: SelectTokenStep_cn6,
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsxs)(Text.Text, {
                                    variant: "body4",
                                    color: "$neutral2",
                                    children: [
                                        feeTier.tvl === "0" ? "0" : formatNumberOrString({
                                            value: feeTier.tvl,
                                            type: formatNumbers/* NumberType */.sw.FiatTokenStats
                                        }),
                                        t("common.totalValueLocked")
                                    ]
                                }),
                                feeTier.selectionPercent && feeTier.selectionPercent.greaterThan(0) && /*#__PURE__*/ (0,jsx_runtime.jsxs)(Text.Text, {
                                    variant: "body4",
                                    color: "$neutral2",
                                    children: [
                                        formatPercent(feeTier.selectionPercent),
                                        " select"
                                    ]
                                })
                            ]
                        }),
                        isLpIncentivesEnabled && feeTier.boostedApr !== void 0 && feeTier.boostedApr > 0 && /*#__PURE__*/ (0,jsx_runtime.jsx)(LpIncentivesAprDisplay/* LpIncentivesAprDisplay */.i, {
                            lpIncentiveRewardApr: feeTier.boostedApr,
                            isSmall: true
                        })
                    ]
                })
            })
        ]
    });
};
function SelectTokensStep({ onContinue, tokensLocked, ...rest }) {
    var _token0, _token1, _token01, _token02, _mostUsedFeeTier;
    const { formatPercent } = (0,formatNumbers/* useFormatter */.Gb)();
    const { t } = (0,es.useTranslation)();
    const { setSelectedChainId } = (0,useMultichainContext/* useMultichainContext */.m)();
    const trace = (0,TraceContext.useTrace)();
    const [hookModalOpen, setHookModalOpenState] = (0,react.useState)(false);
    const [hookModalSource, setHookModalSource] = (0,react.useState)(null);
    const setHookModalOpen = (0,react.useCallback)((open)=>{
        setHookModalOpenState(open);
        if (!open) {
            setHookModalSource(null);
        }
    }, []);
    const isLpIncentivesEnabled = (0,gating_hooks.useFeatureFlag)(flags.FeatureFlags.LpIncentives);
    const { positionState: { hook, userApprovedHook, currencyInputs, fee, protocolVersion }, setPositionState, derivedPositionInfo, setFeeTierSearchModalOpen, setSelectedHookEntry } = (0,CreatePositionContext/* useCreatePositionContext */.kU)();
    const [token0, token1] = derivedPositionInfo.currencies;
    const [currencySearchInputState, setCurrencySearchInputState] = (0,react.useState)(void 0);
    const [isShowMoreFeeTiersEnabled, toggleShowMoreFeeTiersEnabled] = (0,react.useReducer)((state)=>!state, false);
    const isV4UnsupportedTokenSelected = protocolVersion === types_pb/* ProtocolVersion */.Qe.V4 && ((0,networkSupportsV4/* isV4UnsupportedChain */.X)((_token0 = token0) === null || _token0 === void 0 ? void 0 : _token0.chainId) || (0,networkSupportsV4/* isV4UnsupportedChain */.X)((_token1 = token1) === null || _token1 === void 0 ? void 0 : _token1.chainId));
    const continueButtonEnabled = derivedPositionInfo.creatingPoolOrPair || derivedPositionInfo.protocolVersion === types_pb/* ProtocolVersion */.Qe.V2 && derivedPositionInfo.pair || (derivedPositionInfo.protocolVersion === types_pb/* ProtocolVersion */.Qe.V3 || derivedPositionInfo.protocolVersion === types_pb/* ProtocolVersion */.Qe.V4) && derivedPositionInfo.pool;
    const handleCurrencySelect = (0,react.useCallback)((currency)=>{
        var _otherCurrency, _otherCurrency1;
        if (currencySearchInputState === void 0) {
            return;
        }
        const otherInputState = currencySearchInputState === position/* PositionField */.R.TOKEN0 ? position/* PositionField */.R.TOKEN1 : position/* PositionField */.R.TOKEN0;
        const otherCurrency = currencyInputs[otherInputState];
        const wrappedCurrencyNew = currency.isNative ? currency.wrapped : currency;
        const wrappedCurrencyOther = ((_otherCurrency = otherCurrency) === null || _otherCurrency === void 0 ? void 0 : _otherCurrency.isNative) ? otherCurrency.wrapped : otherCurrency;
        setSelectedChainId(currency.chainId);
        if ((0,currencyId.areCurrenciesEqual)(currency, otherCurrency) || (0,currencyId.areCurrenciesEqual)(wrappedCurrencyNew, wrappedCurrencyOther)) {
            setPositionState((prevState)=>({
                    ...prevState,
                    currencyInputs: {
                        ...prevState.currencyInputs,
                        [otherInputState]: void 0,
                        [currencySearchInputState]: currency
                    }
                }));
            return;
        }
        if (otherCurrency && ((_otherCurrency1 = otherCurrency) === null || _otherCurrency1 === void 0 ? void 0 : _otherCurrency1.chainId) !== currency.chainId) {
            setPositionState((prevState)=>({
                    ...prevState,
                    currencyInputs: {
                        [otherInputState]: void 0,
                        [currencySearchInputState]: currency
                    }
                }));
            return;
        }
        switch(currencySearchInputState){
            case position/* PositionField */.R.TOKEN0:
            case position/* PositionField */.R.TOKEN1:
                setDefaultFeeTierSelected(false);
                setPositionState((prevState)=>({
                        ...prevState,
                        currencyInputs: {
                            ...prevState.currencyInputs,
                            [currencySearchInputState]: currency
                        }
                    }));
                break;
            default:
                break;
        }
    }, [
        currencyInputs,
        currencySearchInputState,
        setPositionState,
        setSelectedChainId
    ]);
    const handleFeeTierSelect = (0,react.useCallback)((feeData)=>{
        setPositionState((prevState)=>({
                ...prevState,
                fee: feeData
            }));
        (0,send_web.sendAnalyticsEvent)(events.LiquidityEventName.SELECT_LIQUIDITY_POOL_FEE_TIER, {
            action: events.FeePoolSelectAction.MANUAL,
            fee_tier: feeData.feeAmount,
            ...trace
        });
    }, [
        setPositionState,
        trace
    ]);
    const { feeTierData, hasExistingFeeTiers } = (0,hooks/* useAllFeeTierPoolData */.Ku)({
        chainId: (_token01 = token0) === null || _token01 === void 0 ? void 0 : _token01.chainId,
        protocolVersion,
        currencies: derivedPositionInfo.currencies,
        hook: hook ?? misc/* ZERO_ADDRESS */.r_
    });
    const feeTiers = (0,utils/* getDefaultFeeTiersWithData */.CM)({
        chainId: (_token02 = token0) === null || _token02 === void 0 ? void 0 : _token02.chainId,
        feeTierData,
        protocolVersion,
        t
    });
    const feeTierHasLpRewards = (0,react.useMemo)(()=>feeTiers.some((tier)=>tier.boostedApr && tier.boostedApr > 0) && isLpIncentivesEnabled, [
        feeTiers,
        isLpIncentivesEnabled
    ]);
    const [defaultFeeTierSelected, setDefaultFeeTierSelected] = (0,react.useState)(false);
    const previousHook = (0,react_hooks.usePrevious)(hook);
    (0,react.useEffect)(()=>{
        if (previousHook !== hook) {
            setDefaultFeeTierSelected(false);
        }
    }, [
        hook,
        previousHook
    ]);
    const mostUsedFeeTier = (0,react.useMemo)(()=>{
        if (hasExistingFeeTiers && feeTierData && Object.keys(feeTierData).length > 0) {
            return Object.values(feeTierData).reduce((highest, current)=>{
                return current.percentage.greaterThan(highest.percentage) ? current : highest;
            });
        }
        return void 0;
    }, [
        hasExistingFeeTiers,
        feeTierData
    ]);
    (0,react.useEffect)(()=>{
        if (mostUsedFeeTier && !defaultFeeTierSelected) {
            setDefaultFeeTierSelected(true);
            setPositionState((prevState)=>({
                    ...prevState,
                    fee: mostUsedFeeTier.fee
                }));
            (0,send_web.sendAnalyticsEvent)(events.LiquidityEventName.SELECT_LIQUIDITY_POOL_FEE_TIER, {
                action: events.FeePoolSelectAction.RECOMMENDED,
                fee_tier: mostUsedFeeTier.fee.feeAmount,
                ...trace
            });
        }
    }, [
        mostUsedFeeTier,
        defaultFeeTierSelected,
        setPositionState,
        trace
    ]);
    const { chains } = (0,useEnabledChains.useEnabledChains)();
    const supportedChains = (0,react.useMemo)(()=>{
        return protocolVersion === types_pb/* ProtocolVersion */.Qe.V4 ? chains.filter((chain)=>!(0,networkSupportsV4/* isV4UnsupportedChain */.X)(chain)) : protocolVersion === types_pb/* ProtocolVersion */.Qe.V2 ? chains.filter((chain)=>useNetworkSupportsV2/* SUPPORTED_V2POOL_CHAIN_IDS */.E.includes(chain)) : void 0;
    }, [
        protocolVersion,
        chains
    ]);
    const handleOnContinue = ()=>{
        if (needsHookApprovalBeforeContinue(hook, userApprovedHook)) {
            setHookModalSource("stepContinue");
            setHookModalOpenState(true);
        } else {
            onContinue();
        }
    };
    const wrappedNativeWarning = (0,react.useMemo)(()=>getWrappedNativeWarning(protocolVersion, token0, token1), [
        protocolVersion,
        token0,
        token1
    ]);
    const token0GraphqlCurrencyInfo = (0,useCurrencyInfo.useCurrencyInfo)((0,currencyId.currencyId)(token0));
    const token1GraphqlCurrencyInfo = (0,useCurrencyInfo.useCurrencyInfo)((0,currencyId.currencyId)(token1));
    const token0RestCurrencyInfo = derivedPositionInfo.protocolVersion === types_pb/* ProtocolVersion */.Qe.V4 ? derivedPositionInfo.token0RestCurrencyInfo : void 0;
    const token1RestCurrencyInfo = derivedPositionInfo.protocolVersion === types_pb/* ProtocolVersion */.Qe.V4 ? derivedPositionInfo.token1RestCurrencyInfo : void 0;
    const token0CurrencyInfo = token0RestCurrencyInfo ?? token0GraphqlCurrencyInfo;
    const token1CurrencyInfo = token1RestCurrencyInfo ?? token1GraphqlCurrencyInfo;
    const token0FoTError = (0,utils/* hasLPFoTTransferError */.sk)(token0CurrencyInfo, protocolVersion);
    const token1FoTError = (0,utils/* hasLPFoTTransferError */.sk)(token1CurrencyInfo, protocolVersion);
    const fotErrorToken = token0FoTError || token1FoTError;
    const hasError = isV4UnsupportedTokenSelected || Boolean(wrappedNativeWarning) || Boolean(fotErrorToken);
    const lpIncentiveRewardApr = (0,react.useMemo)(()=>{
        var _matchingFeeTier;
        if (!isLpIncentivesEnabled || protocolVersion !== types_pb/* ProtocolVersion */.Qe.V4) {
            return void 0;
        }
        const matchingFeeTier = feeTiers.find((tier)=>tier.value.feeAmount === fee.feeAmount);
        return ((_matchingFeeTier = matchingFeeTier) === null || _matchingFeeTier === void 0 ? void 0 : _matchingFeeTier.boostedApr) && matchingFeeTier.boostedApr > 0 ? matchingFeeTier.boostedApr : void 0;
    }, [
        isLpIncentivesEnabled,
        protocolVersion,
        feeTiers,
        fee.feeAmount
    ]);
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
        children: [
            toHookModalAddress(hook) && /*#__PURE__*/ (0,jsx_runtime.jsx)(HookModal, {
                isOpen: hookModalOpen,
                address: toHookModalAddress(hook),
                onClose: ()=>setHookModalOpen(false),
                onClearHook: ()=>{
                    setSelectedHookEntry(void 0);
                    setPositionState((state)=>({
                            ...state,
                            hook: void 0,
                            userApprovedHook: void 0,
                            fee: create_types/* DEFAULT_POSITION_STATE */.vF.fee
                        }));
                },
                onContinue: ()=>{
                    const normalizedHook = normalizeHookAddress(hook);
                    const shouldAdvanceStep = hookModalSource === "stepContinue";
                    setPositionState((state)=>({
                            ...state,
                            hook: normalizedHook,
                            userApprovedHook: normalizedHook
                        }));
                    setHookModalOpen(false);
                    if (shouldAdvanceStep) {
                        onContinue();
                    }
                }
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsxs)(AdaptiveTokenBalancesProvider/* PrefetchBalancesWrapper */.Kh, {
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)(shared/* Container */.W2, {
                        ...rest,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                className: SelectTokenStep_cn7,
                                children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                    className: SelectTokenStep_cn8,
                                    children: [
                                        /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                            className: SelectTokenStep_cn6,
                                            children: [
                                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                    variant: "subheading1",
                                                    children: tokensLocked ? t("pool.tokenPair") : t("pool.selectPair")
                                                }),
                                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                    variant: "body3",
                                                    color: "$neutral2",
                                                    children: tokensLocked ? t("position.migrate.liquidity") : t("position.provide.liquidity")
                                                })
                                            ]
                                        }),
                                        tokensLocked && token0 && token1 ? /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                            className: SelectTokenStep_cn9,
                                            children: [
                                                /*#__PURE__*/ (0,jsx_runtime.jsx)(DoubleLogo/* DoubleCurrencyLogo */.g, {
                                                    currencies: [
                                                        token0,
                                                        token1
                                                    ],
                                                    size: 44
                                                }),
                                                /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                                    className: SelectTokenStep_cn0,
                                                    children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(Text.Text, {
                                                        variant: "heading3",
                                                        children: [
                                                            token0.symbol,
                                                            " / ",
                                                            token1.symbol
                                                        ]
                                                    })
                                                })
                                            ]
                                        }) : /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                            className: SelectTokenStep_cn1,
                                            children: [
                                                /*#__PURE__*/ (0,jsx_runtime.jsx)(CurrencySelector, {
                                                    emphasis: token0CurrencyInfo ? void 0 : "primary",
                                                    currencyInfo: token0CurrencyInfo,
                                                    onPress: ()=>setCurrencySearchInputState(position/* PositionField */.R.TOKEN0)
                                                }),
                                                /*#__PURE__*/ (0,jsx_runtime.jsx)(CurrencySelector, {
                                                    emphasis: token1CurrencyInfo ? void 0 : "primary",
                                                    currencyInfo: token1CurrencyInfo,
                                                    onPress: ()=>setCurrencySearchInputState(position/* PositionField */.R.TOKEN1)
                                                })
                                            ]
                                        }),
                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(SelectStepError, {
                                            isV4UnsupportedTokenSelected: isV4UnsupportedTokenSelected,
                                            wrappedNativeWarning: wrappedNativeWarning,
                                            fotToken: fotErrorToken
                                        }),
                                        !hasError && protocolVersion === types_pb/* ProtocolVersion */.Qe.V4 && /*#__PURE__*/ (0,jsx_runtime.jsx)(AddHook, {})
                                    ]
                                })
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                className: SelectTokenStep_cn10,
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                        className: SelectTokenStep_cn6,
                                        children: [
                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                variant: "subheading1",
                                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                                    i18nKey: "fee.tier"
                                                })
                                            }),
                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                variant: "body3",
                                                color: "$neutral2",
                                                children: protocolVersion === types_pb/* ProtocolVersion */.Qe.V2 ? t("fee.tier.description.v2") : t("fee.tier.description")
                                            })
                                        ]
                                    }),
                                    protocolVersion !== types_pb/* ProtocolVersion */.Qe.V2 && /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                        className: (0,esm/* concatClassName */.Ej)("" + (SelectTokenStep_cn11 + (hasError ? SelectTokenStep_cn12 : SelectTokenStep_cn13))),
                                        children: [
                                            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                                className: SelectTokenStep_cn14,
                                                children: [
                                                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                                        className: _cn15,
                                                        children: [
                                                            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                                                className: _cn16,
                                                                children: [
                                                                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                                                        className: _cn17,
                                                                        children: [
                                                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                                                variant: "subheading2",
                                                                                color: "$neutral1",
                                                                                children: (0,utils/* isDynamicFeeTier */.Lh)(fee) ? /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                                                                    i18nKey: "fee.tier.dynamic"
                                                                                }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                                                                    i18nKey: "fee.tierExact",
                                                                                    values: {
                                                                                        fee: formatPercent(new src.Percent(fee.feeAmount, 1e6), 4)
                                                                                    }
                                                                                })
                                                                            }),
                                                                            fee.feeAmount === ((_mostUsedFeeTier = mostUsedFeeTier) === null || _mostUsedFeeTier === void 0 ? void 0 : _mostUsedFeeTier.fee.feeAmount) ? /*#__PURE__*/ (0,jsx_runtime.jsx)(Tooltip/* MouseoverTooltip */.ud, {
                                                                                text: t("fee.tier.recommended.description"),
                                                                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                                                                    className: _cn18,
                                                                                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                                                        variant: "buttonLabel4",
                                                                                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                                                                            i18nKey: "fee.tier.highestTvl"
                                                                                        })
                                                                                    })
                                                                                })
                                                                            }) : feeTiers.find((tier)=>tier.value.feeAmount === fee.feeAmount) ? null : /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                                                                className: _cn19,
                                                                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                                                    variant: "buttonLabel4",
                                                                                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                                                                        i18nKey: "fee.tier.new"
                                                                                    })
                                                                                })
                                                                            }),
                                                                            lpIncentiveRewardApr && /*#__PURE__*/ (0,jsx_runtime.jsx)(LpIncentivesAprDisplay/* LpIncentivesAprDisplay */.i, {
                                                                                lpIncentiveRewardApr: lpIncentiveRewardApr,
                                                                                $md: {
                                                                                    display: "none"
                                                                                },
                                                                                isSmall: true
                                                                            })
                                                                        ]
                                                                    }),
                                                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                                        variant: "body3",
                                                                        color: "$neutral2",
                                                                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                                                            i18nKey: "fee.tier.label"
                                                                        })
                                                                    }),
                                                                    lpIncentiveRewardApr && /*#__PURE__*/ (0,jsx_runtime.jsx)(LpIncentivesAprDisplay/* LpIncentivesAprDisplay */.i, {
                                                                        lpIncentiveRewardApr: lpIncentiveRewardApr,
                                                                        display: "none",
                                                                        $md: {
                                                                            display: "flex"
                                                                        },
                                                                        isSmall: true
                                                                    })
                                                                ]
                                                            }),
                                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                                                                fill: false,
                                                                isDisabled: !currencyInputs.TOKEN0 || !currencyInputs.TOKEN1,
                                                                size: "xsmall",
                                                                maxWidth: "fit-content",
                                                                emphasis: "secondary",
                                                                onPress: toggleShowMoreFeeTiersEnabled,
                                                                $md: {
                                                                    width: 32
                                                                },
                                                                icon: /*#__PURE__*/ (0,jsx_runtime.jsx)(RotatableChevron.RotatableChevron, {
                                                                    direction: isShowMoreFeeTiersEnabled ? "up" : "down",
                                                                    width: iconSizes/* iconSizes */._.icon20,
                                                                    height: iconSizes/* iconSizes */._.icon20
                                                                }),
                                                                iconPosition: "after",
                                                                children: isShowMoreFeeTiersEnabled ? t("common.less") : t("common.more")
                                                            })
                                                        ]
                                                    }),
                                                    !lpIncentiveRewardApr && feeTierHasLpRewards && !isShowMoreFeeTiersEnabled && /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                                        className: _cn20,
                                                        children: [
                                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(InfoCircleFilled.InfoCircleFilled, {
                                                                color: "$accent1",
                                                                size: "$icon.16"
                                                            }),
                                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                                variant: "body3",
                                                                color: "$accent1",
                                                                mt: "$spacing2",
                                                                $sm: {
                                                                    variant: "body4",
                                                                    mt: "$spacing1"
                                                                },
                                                                children: t("pool.incentives.similarPoolHasRewards")
                                                            }),
                                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                                mt: "$spacing2",
                                                                variant: "body3",
                                                                color: "$neutral1",
                                                                $sm: {
                                                                    variant: "body4",
                                                                    mt: "$spacing1"
                                                                },
                                                                ...clickable/* ClickableTamaguiStyle */.G,
                                                                onPress: toggleShowMoreFeeTiersEnabled,
                                                                children: t("pool.incentives.switchPools")
                                                            })
                                                        ]
                                                    })
                                                ]
                                            }),
                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(HeightAnimator/* HeightAnimator */.I, {
                                                open: isShowMoreFeeTiersEnabled,
                                                children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                                    className: _cn21,
                                                    children: [
                                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
                                                            "$platform-web": {
                                                                display: "grid"
                                                            },
                                                            gridTemplateColumns: feeTierHasLpRewards ? "repeat(2, 1fr)" : "repeat(4, 1fr)",
                                                            $md: {
                                                                gridTemplateColumns: feeTierHasLpRewards ? "repeat(1, 1fr)" : "repeat(2, 1fr)"
                                                            },
                                                            gap: 10,
                                                            children: feeTiers.map((feeTier)=>/*#__PURE__*/ (0,jsx_runtime.jsx)(FeeTier, {
                                                                    feeTier: feeTier,
                                                                    selected: feeTier.value.feeAmount === fee.feeAmount,
                                                                    onSelect: handleFeeTierSelect,
                                                                    isLpIncentivesEnabled: isLpIncentivesEnabled
                                                                }, feeTier.value.feeAmount))
                                                        }),
                                                        protocolVersion === types_pb/* ProtocolVersion */.Qe.V4 && /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* AdvancedButton */.Vh, {
                                                            title: t("fee.tier.search"),
                                                            Icon: Search.Search,
                                                            onPress: ()=>{
                                                                setFeeTierSearchModalOpen(true);
                                                            }
                                                        })
                                                    ]
                                                })
                                            })
                                        ]
                                    })
                                ]
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(CreatingPoolInfo/* default */.Z, {}),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                className: _cn22,
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                                    size: "large",
                                    onPress: handleOnContinue,
                                    loading: Boolean(!continueButtonEnabled && token0 && token1),
                                    isDisabled: !continueButtonEnabled || hasError,
                                    children: t("common.button.continue")
                                }, "SelectTokensStep-continue")
                            })
                        ]
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(CurrencySearchModal/* default */.Z, {
                        isOpen: currencySearchInputState !== void 0,
                        onDismiss: ()=>setCurrencySearchInputState(void 0),
                        onCurrencySelect: handleCurrencySelect,
                        chainIds: supportedChains
                    })
                ]
            })
        ]
    });
}
function SelectStepError({ isV4UnsupportedTokenSelected, wrappedNativeWarning, fotToken }) {
    const { t } = (0,es.useTranslation)();
    const navigate = (0,dist/* useNavigate */.s0)();
    const { setPositionState } = (0,CreatePositionContext/* useCreatePositionContext */.kU)();
    if (isV4UnsupportedTokenSelected) {
        return /*#__PURE__*/ (0,jsx_runtime.jsx)(ErrorCallout/* ErrorCallout */.p, {
            errorMessage: true,
            title: t("position.migrate.v4unsupportedChain")
        });
    }
    if (wrappedNativeWarning) {
        return /*#__PURE__*/ (0,jsx_runtime.jsx)(ErrorCallout/* ErrorCallout */.p, {
            isWarning: true,
            errorMessage: true,
            title: t("position.wrapped.warning", {
                nativeToken: wrappedNativeWarning.nativeToken.symbol
            }),
            description: t("position.wrapped.warning.info", {
                nativeToken: wrappedNativeWarning.nativeToken.symbol,
                wrappedToken: wrappedNativeWarning.wrappedToken.symbol
            }),
            action: t("position.wrapped.unwrap", {
                wrappedToken: wrappedNativeWarning.wrappedToken.symbol
            }),
            onPress: ()=>navigate(`/swap${wrappedNativeWarning.swapUrlParams}`)
        });
    }
    if (fotToken) {
        return /*#__PURE__*/ (0,jsx_runtime.jsx)(ErrorCallout/* ErrorCallout */.p, {
            errorMessage: true,
            title: t("token.safety.warning.fotLow.title"),
            description: t("position.fot.warning", {
                token: fotToken.currency.symbol
            }),
            action: t("position.fot.warning.cta"),
            onPress: ()=>{
                navigate("/positions/create/v2");
                setPositionState((prevState)=>({
                        ...create_types/* DEFAULT_POSITION_STATE */.vF,
                        currencyInputs: prevState.currencyInputs,
                        protocolVersion: types_pb/* ProtocolVersion */.Qe.V2
                    }));
            }
        });
    }
    return null;
}

__webpack_require__(497311);


/***/ }),

/***/ 981264:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   Vh: () => (/* binding */ AdvancedButton),
/* harmony export */   W2: () => (/* binding */ Container),
/* harmony export */   eQ: () => (/* binding */ formatPrices)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(630699);
/* harmony import */ var components_Tooltip__WEBPACK_IMPORTED_MODULE_8__ = __webpack_require__(919550);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(439891);
/* harmony import */ var theme_components_styles__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(350501);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(56250);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(27026);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(820503);
/* harmony import */ var ui_src_components_icons_InfoCircleFilled__WEBPACK_IMPORTED_MODULE_9__ = __webpack_require__(35292);
/* harmony import */ var uniswap_src_features_telemetry_Trace__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(720720);
/* harmony import */ var utils_formatNumbers__WEBPACK_IMPORTED_MODULE_10__ = __webpack_require__(518462);


const _cn3 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column ";
const _cn2 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-spa94665589 _alignItems-center ";
const _cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-spa94665593 _alignItems-center ";








const Container = (0,ui_src__WEBPACK_IMPORTED_MODULE_3__/* .styled */ .z)(ui_src__WEBPACK_IMPORTED_MODULE_4__.Flex, {
    gap: 32,
    p: "$spacing24",
    borderRadius: "$rounded20",
    borderWidth: "$spacing1",
    borderColor: "$surface3",
    overflow: "hidden",
    width: "100%",
    $lg: {
        p: "$spacing16"
    }
});
function AdvancedButton({ title, tooltipText, Icon, onPress, elementName }) {
    const { t } = (0,react_i18next__WEBPACK_IMPORTED_MODULE_2__.useTranslation)();
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
        className: _cn,
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                className: _cn2,
                children: [
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(Icon, {
                        size: "$icon.16",
                        color: "$neutral2"
                    }),
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(uniswap_src_features_telemetry_Trace__WEBPACK_IMPORTED_MODULE_5__["default"], {
                        logPress: !!elementName,
                        element: elementName,
                        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
                            variant: "body3",
                            color: "$neutral2",
                            textDecorationLine: "underline",
                            textDecorationStyle: "dashed",
                            onPress: onPress,
                            ...theme_components_styles__WEBPACK_IMPORTED_MODULE_7__/* .ClickableTamaguiStyle */ .G,
                            children: title
                        })
                    })
                ]
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
                variant: "body3",
                color: "$neutral3",
                children: [
                    "(",
                    t("common.advanced"),
                    ")"
                ]
            }),
            tooltipText && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Tooltip__WEBPACK_IMPORTED_MODULE_8__/* .MouseoverTooltip */ .ud, {
                text: tooltipText,
                placement: "auto",
                style: {
                    maxHeight: "16px"
                },
                children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
                    className: _cn3,
                    children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src_components_icons_InfoCircleFilled__WEBPACK_IMPORTED_MODULE_9__.InfoCircleFilled, {
                        size: "$icon.16",
                        color: "$neutral3"
                    })
                })
            })
        ]
    });
}
function formatPrices(derivedPriceRangeInfo, formatter) {
    var _prices, _prices1, _prices2, _prices3, _this, _lowerPrice, _this1, _upperPrice;
    if (derivedPriceRangeInfo.protocolVersion === _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_1__/* .ProtocolVersion */ .Qe.V2) {
        return {
            formattedPrices: [
                "",
                ""
            ],
            isFullRange: true
        };
    }
    const { ticksAtLimit, isSorted, prices, invertPrice } = derivedPriceRangeInfo;
    const isLowerAtLimit = ticksAtLimit[isSorted ? 0 : 1];
    const [lowerPrice, upperPrice] = isSorted ? [
        (_prices = prices) === null || _prices === void 0 ? void 0 : _prices[0],
        (_prices1 = prices) === null || _prices1 === void 0 ? void 0 : _prices1[1]
    ] : [
        (_prices2 = prices) === null || _prices2 === void 0 ? void 0 : _prices2[1],
        (_prices3 = prices) === null || _prices3 === void 0 ? void 0 : _prices3[0]
    ];
    const lowerPriceFormatted = isLowerAtLimit ? "0" : formatter({
        value: (_this = invertPrice ? (_lowerPrice = lowerPrice) === null || _lowerPrice === void 0 ? void 0 : _lowerPrice.invert() : lowerPrice) === null || _this === void 0 ? void 0 : _this.toSignificant(),
        type: utils_formatNumbers__WEBPACK_IMPORTED_MODULE_10__/* .NumberType */ .sw.TokenTx
    });
    const isUpperAtLimit = ticksAtLimit[isSorted ? 1 : 0];
    const upperPriceFormatted = isUpperAtLimit ? "∞" : formatter({
        value: (_this1 = invertPrice ? (_upperPrice = upperPrice) === null || _upperPrice === void 0 ? void 0 : _upperPrice.invert() : upperPrice) === null || _this1 === void 0 ? void 0 : _this1.toSignificant(),
        type: utils_formatNumbers__WEBPACK_IMPORTED_MODULE_10__/* .NumberType */ .sw.TokenTx
    });
    return {
        formattedPrices: [
            lowerPriceFormatted,
            upperPriceFormatted
        ],
        isFullRange: isLowerAtLimit && isUpperAtLimit
    };
}
__webpack_require__(999270);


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