"use strict";
(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[6428],{

/***/ 512334:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 425771:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   OL: () => (/* binding */ TickTooltip)
/* harmony export */ });
/* unused harmony exports shouldShowSinglePrice, getPricePairLabel, TickTooltipContent */
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var _uniswap_sdk_core__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(100760);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(439891);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(820503);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_13__ = __webpack_require__(27026);
/* harmony import */ var ui_src_theme__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(72757);
/* harmony import */ var uniswap_src_features_language_hooks__WEBPACK_IMPORTED_MODULE_8__ = __webpack_require__(547581);
/* harmony import */ var uniswap_src_features_language_LocalizationContext__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(610889);
/* harmony import */ var uniswap_src_features_transactions_hooks_useUSDCPrice__WEBPACK_IMPORTED_MODULE_9__ = __webpack_require__(826003);
/* harmony import */ var utilities_src_format_types__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(670070);
/* harmony import */ var _components_Logo_DoubleLogo__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(577837);
/* harmony import */ var _features_Liquidity_utils_getTickToPrice__WEBPACK_IMPORTED_MODULE_11__ = __webpack_require__(592507);
/* harmony import */ var _lib_utils_tryParseCurrencyAmount__WEBPACK_IMPORTED_MODULE_10__ = __webpack_require__(678225);
/* harmony import */ var _pages_PoolDetails_components_formatPriceWithSubscript__WEBPACK_IMPORTED_MODULE_12__ = __webpack_require__(789192);


const _cn6 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-flex-end ";
const _cn5 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _pr-t-space-pad95589112 _pl-t-space-pad95589112 _pt-t-space-spa94665587 _pb-t-space-spa94665587 _borderTopLeftRadius-t-radius-ro840690002 _borderTopRightRadius-t-radius-ro840690002 _borderBottomRightRadius-t-radius-ro840690002 _borderBottomLeftRadius-t-radius-ro840690002 _backgroundColor-accent2 ";
const _cn4 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _justifyContent-space-betwe3241 _gap-t-space-gap56 ";
const _cn3 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _gap-t-space-gap52 ";
const _cn2 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap52 _alignItems-center ";
const _cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-space-betwe3241 _alignItems-center _gap-t-space-gap56 ";












function shouldShowSinglePrice(params) {
    const { showSingleTick, formattedPriceLow, formattedPriceHigh } = params;
    return Boolean(showSingleTick) || formattedPriceLow === void 0 || formattedPriceHigh === void 0 || formattedPriceLow === formattedPriceHigh;
}
function getPricePairLabel(params) {
    const { quoteSymbol, baseSymbol } = params;
    return quoteSymbol && baseSymbol ? `${quoteSymbol}/${baseSymbol}` : quoteSymbol ?? "";
}
function TickTooltip({ hoverY, hoveredTick, currentPrice, currentTick, containerHeight, contentWidth, axisLabelPaneWidth, quoteCurrency, baseCurrency, tickSpacing, priceInverted, protocolVersion }) {
    const atTop = hoverY < 20;
    const atBottom = containerHeight - hoverY < 20;
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(TickTooltipContent, {
        position: "absolute",
        top: hoverY - 18,
        right: contentWidth + axisLabelPaneWidth + 8,
        transform: atBottom ? "translateY(-12px)" : atTop ? "translateY(14px)" : void 0,
        currentPrice: currentPrice,
        hoveredTick: hoveredTick,
        currentTick: currentTick,
        quoteCurrency: quoteCurrency,
        baseCurrency: baseCurrency,
        tickSpacing: tickSpacing,
        priceInverted: priceInverted,
        protocolVersion: protocolVersion
    });
}
function CurrencyAmountRow({ currency, lockedUSD, lockedPercent }) {
    const { formatPercent, convertFiatAmountFormatted } = (0,uniswap_src_features_language_LocalizationContext__WEBPACK_IMPORTED_MODULE_3__.useLocalizationContext)();
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
        className: _cn,
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                className: _cn2,
                children: [
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(_components_Logo_DoubleLogo__WEBPACK_IMPORTED_MODULE_4__/* .DoubleCurrencyLogo */ .g, {
                        currencies: [
                            currency
                        ],
                        size: ui_src_theme__WEBPACK_IMPORTED_MODULE_5__/* .iconSizes */ ._.icon16
                    }),
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
                        variant: "body4",
                        children: currency.symbol
                    })
                ]
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                className: _cn3,
                children: [
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
                        variant: "body4",
                        children: convertFiatAmountFormatted(lockedUSD.toExact(), utilities_src_format_types__WEBPACK_IMPORTED_MODULE_7__.NumberType.FiatTokenStats)
                    }),
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
                        variant: "body4",
                        color: "$neutral2",
                        children: formatPercent(lockedPercent)
                    })
                ]
            })
        ]
    });
}
function TickTooltipContent({ currentPrice, hoveredTick, currentTick, quoteCurrency, baseCurrency, tickSpacing = 60, showQuoteCurrencyFirst = true, priceInverted, protocolVersion, ...props }) {
    var _baseCurrency, _hoveredTick_amount1Locked, _quoteCurrency, _hoveredTick_amount0Locked, _hoveredTick_bucket;
    const { t } = (0,react_i18next__WEBPACK_IMPORTED_MODULE_2__.useTranslation)();
    const { formatNumberOrString, convertFiatAmountFormatted } = (0,uniswap_src_features_language_LocalizationContext__WEBPACK_IMPORTED_MODULE_3__.useLocalizationContext)();
    const locale = (0,uniswap_src_features_language_hooks__WEBPACK_IMPORTED_MODULE_8__.useCurrentLocale)();
    const amountBaseLockedUSD = (0,uniswap_src_features_transactions_hooks_useUSDCPrice__WEBPACK_IMPORTED_MODULE_9__.useUSDCValue)((0,_lib_utils_tryParseCurrencyAmount__WEBPACK_IMPORTED_MODULE_10__/* ["default"] */ .Z)((_hoveredTick_amount1Locked = hoveredTick.amount1Locked) === null || _hoveredTick_amount1Locked === void 0 ? void 0 : _hoveredTick_amount1Locked.toFixed(((_baseCurrency = baseCurrency) === null || _baseCurrency === void 0 ? void 0 : _baseCurrency.decimals) ?? 0), baseCurrency ?? void 0));
    const amountQuoteLockedUSD = (0,uniswap_src_features_transactions_hooks_useUSDCPrice__WEBPACK_IMPORTED_MODULE_9__.useUSDCValue)((0,_lib_utils_tryParseCurrencyAmount__WEBPACK_IMPORTED_MODULE_10__/* ["default"] */ .Z)((_hoveredTick_amount0Locked = hoveredTick.amount0Locked) === null || _hoveredTick_amount0Locked === void 0 ? void 0 : _hoveredTick_amount0Locked.toFixed(((_quoteCurrency = quoteCurrency) === null || _quoteCurrency === void 0 ? void 0 : _quoteCurrency.decimals) ?? 0), quoteCurrency ?? void 0));
    const price0 = typeof hoveredTick.price0 === "string" ? parseFloat(hoveredTick.price0) : hoveredTick.price0;
    const showQuoteCurrency = showQuoteCurrencyFirst ? currentPrice >= price0 : currentPrice <= price0;
    if (!amountBaseLockedUSD && !amountQuoteLockedUSD) {
        return null;
    }
    if (!quoteCurrency || !baseCurrency) {
        return null;
    }
    const isCurrentTick = "bucket" in hoveredTick ? currentTick !== void 0 && ((_hoveredTick_bucket = hoveredTick.bucket) === null || _hoveredTick_bucket === void 0 ? void 0 : _hoveredTick_bucket.startTick) !== void 0 && currentTick >= hoveredTick.bucket.startTick && currentTick < hoveredTick.bucket.endTick : hoveredTick.tick === currentTick;
    const segment = "segment" in hoveredTick ? hoveredTick.segment : void 0;
    const segmentBps = segment ? Math.abs(segment.endTick - segment.startTick) : 0;
    const showSingleTick = segment && segmentBps / tickSpacing === 1;
    const segmentPriceA = segment ? (0,_features_Liquidity_utils_getTickToPrice__WEBPACK_IMPORTED_MODULE_11__/* .getDisplayPriceFromTick */ .Mt)({
        tick: segment.startTick,
        baseCurrency,
        quoteCurrency,
        priceInverted,
        protocolVersion
    }) : void 0;
    const segmentPriceB = segment ? (0,_features_Liquidity_utils_getTickToPrice__WEBPACK_IMPORTED_MODULE_11__/* .getDisplayPriceFromTick */ .Mt)({
        tick: segment.endTick,
        baseCurrency,
        quoteCurrency,
        priceInverted,
        protocolVersion
    }) : void 0;
    const [priceLow, priceHigh] = segmentPriceA !== void 0 && segmentPriceB !== void 0 && segmentPriceA > segmentPriceB ? [
        segmentPriceB,
        segmentPriceA
    ] : [
        segmentPriceA,
        segmentPriceB
    ];
    const formatPrice = (value)=>(0,_pages_PoolDetails_components_formatPriceWithSubscript__WEBPACK_IMPORTED_MODULE_12__/* .formatPriceWithSubscript */ .L)({
            price: value,
            locale,
            formatNumberOrString,
            numberType: utilities_src_format_types__WEBPACK_IMPORTED_MODULE_7__.NumberType.TokenTx,
            // Route anything below 0.001 through the subscript helper. The TokenTx formatter's
            // FiveDecimals rule otherwise rounds the entire [1e-5, 1e-3) range to "0.00001"
            // (see WBTC/USDC tick prices around 1.11e-5) — adjacent ticks then render as the
            // same string. The subscript helper preserves 6 sig digits so neighbors stay
            // distinguishable.
            subscriptThreshold: 1e-3,
            // Tooltips show one price at a time and benefit from extra precision so adjacent
            // ticks render as distinct strings (e.g. "0.0₅96712" vs "0.0₅96755").
            maxSigDigits: 6
        });
    const formattedPriceLow = priceLow !== void 0 ? formatPrice(priceLow) : void 0;
    const formattedPriceHigh = priceHigh !== void 0 ? formatPrice(priceHigh) : void 0;
    const showSinglePrice = shouldShowSinglePrice({
        showSingleTick,
        formattedPriceLow,
        formattedPriceHigh
    });
    const pricePairLabel = getPricePairLabel({
        quoteSymbol: quoteCurrency.symbol,
        baseSymbol: baseCurrency.symbol
    });
    const priceSuffix = pricePairLabel ? /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
        variant: "body4",
        color: "$neutral2",
        children: [
            " ",
            pricePairLabel
        ]
    }) : null;
    const totalLockedUSD = (amountQuoteLockedUSD ? Number(amountQuoteLockedUSD.toExact()) : 0) + (amountBaseLockedUSD ? Number(amountBaseLockedUSD.toExact()) : 0);
    const densityPerBpsUSD = segmentBps > 0 ? totalLockedUSD / segmentBps : void 0;
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(ui_src__WEBPACK_IMPORTED_MODULE_13__.Flex, {
        p: "$padding8",
        gap: "$gap4",
        minWidth: 150,
        borderRadius: "$rounded12",
        borderColor: "$surface3",
        borderWidth: "$spacing1",
        backgroundColor: "$surface2",
        pointerEvents: "none",
        ...props,
        children: [
            segment && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                className: _cn4,
                children: [
                    showSinglePrice ? /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
                        variant: "body4",
                        color: "$neutral2",
                        children: priceLow !== void 0 ? /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.Fragment, {
                            children: [
                                formatPrice(priceLow),
                                priceSuffix
                            ]
                        }) : /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.Fragment, {
                            children: [
                                t("common.tick"),
                                ": ",
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
                                    variant: "body4",
                                    children: hoveredTick.tick
                                })
                            ]
                        })
                    }) : /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                        className: _cn3,
                        children: [
                            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
                                variant: "body4",
                                children: formattedPriceLow
                            }),
                            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
                                variant: "body4",
                                color: "$neutral2",
                                children: t("common.to")
                            }),
                            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
                                variant: "body4",
                                children: formattedPriceHigh
                            }),
                            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
                                variant: "body4",
                                color: "$neutral2",
                                children: pricePairLabel
                            })
                        ]
                    }),
                    isCurrentTick && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
                        className: _cn5,
                        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
                            variant: "body4",
                            color: "$accent1",
                            children: t("common.current")
                        })
                    })
                ]
            }),
            (showQuoteCurrency || isCurrentTick) && amountQuoteLockedUSD && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(CurrencyAmountRow, {
                currency: quoteCurrency,
                lockedUSD: amountQuoteLockedUSD,
                lockedPercent: isCurrentTick && amountBaseLockedUSD ? new _uniswap_sdk_core__WEBPACK_IMPORTED_MODULE_1__.Percent(amountQuoteLockedUSD.quotient, amountBaseLockedUSD.add(amountQuoteLockedUSD).quotient).toSignificant() : 100
            }),
            (!showQuoteCurrency || isCurrentTick) && amountBaseLockedUSD && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(CurrencyAmountRow, {
                currency: baseCurrency,
                lockedUSD: amountBaseLockedUSD,
                lockedPercent: isCurrentTick && amountQuoteLockedUSD ? new _uniswap_sdk_core__WEBPACK_IMPORTED_MODULE_1__.Percent(amountBaseLockedUSD.quotient, amountQuoteLockedUSD.add(amountBaseLockedUSD).quotient).toSignificant() : 100
            }),
            densityPerBpsUSD !== void 0 && Number.isFinite(densityPerBpsUSD) && densityPerBpsUSD > 0 && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
                className: _cn6,
                children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
                    variant: "body4",
                    color: "$neutral2",
                    children: t("chart.density.perBps", {
                        value: convertFiatAmountFormatted(densityPerBpsUSD.toString(), utilities_src_format_types__WEBPACK_IMPORTED_MODULE_7__.NumberType.FiatTokenStats)
                    })
                })
            })
        ]
    });
}
__webpack_require__(512334);


/***/ }),

/***/ 157490:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {


// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  Fh: () => (/* binding */ CHART_HEIGHT),
  xx: () => (/* binding */ CHART_WIDTH),
  M: () => (/* binding */ LiquidityPositionRangeChartLoader),
  L3: () => (/* binding */ WrappedLiquidityPositionRangeChart),
  uh: () => (/* binding */ getLiquidityRangeChartProps)
});

// EXTERNAL MODULE: ../../node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(384250);
// EXTERNAL MODULE: ../../node_modules/@uniswap/client-pools/dist/pools/v1/types_pb.js
var types_pb = __webpack_require__(630699);
// EXTERNAL MODULE: ./src/graphql/data/graphqlApi.ts
var graphqlApi = __webpack_require__(134348);
// EXTERNAL MODULE: ../../packages/utilities/src/platform/index.web.ts
var index_web = __webpack_require__(980933);
// EXTERNAL MODULE: ../../node_modules/lightweight-charts/dist/lightweight-charts.production.mjs + 5 modules
var lightweight_charts_production = __webpack_require__(269632);
// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
// EXTERNAL MODULE: ../../packages/ui/src/loading/Shine.web.tsx
var Shine_web = __webpack_require__(127906);
// EXTERNAL MODULE: ../../packages/ui/src/hooks/useSporeColors.ts
var useSporeColors = __webpack_require__(98215);
// EXTERNAL MODULE: ../../packages/ui/src/components/layout/Flex.tsx
var Flex = __webpack_require__(27026);
// EXTERNAL MODULE: ../../node_modules/react-native-svg/lib/module/index.js + 14 modules
var lib_module = __webpack_require__(7182);
// EXTERNAL MODULE: ../../packages/ui/src/components/factories/createIcon.tsx + 1 modules
var createIcon = __webpack_require__(619695);
;// CONCATENATED MODULE: ../../packages/ui/src/components/icons/HorizontalDensityChart.tsx




const [HorizontalDensityChart, AnimatedHorizontalDensityChart] = (0,createIcon/* createIcon */.I)({
    name: "HorizontalDensityChart",
    getIcon: (props)=>/*#__PURE__*/ (0,jsx_runtime.jsxs)(lib_module/* Svg */.ny, {
            viewBox: "0 0 124 160",
            fill: "none",
            ...props,
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 10)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 13.75)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 17.5)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 21.25)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 25)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 28.75)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 32.5)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 36.25)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 40)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 43.75)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 47.5)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 51.25)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 55)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 58.75)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 62.5)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 66.25)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 70)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 73.75)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 77.5)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 81.25)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 85)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 88.75)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 92.5)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 96.25)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 100)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 103.75)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 107.5)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 111.25)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 115)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 118.75)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 122.5)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 126.25)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 130)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 133.75)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 137.5)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 141.25)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 145)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 148.75)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                    width: "60",
                    height: "1",
                    rx: "0.5",
                    transform: "matrix(1 0 0 -1 84 152.5)",
                    fill: "currentColor",
                    fillOpacity: "0.6"
                })
            ]
        }),
    defaultFill: "#5E5E5E"
});

;// CONCATENATED MODULE: ../../packages/ui/src/components/icons/LoadingPriceCurve.tsx




const [LoadingPriceCurve, AnimatedLoadingPriceCurve] = (0,createIcon/* createIcon */.I)({
    name: "LoadingPriceCurve",
    getIcon: (props)=>/*#__PURE__*/ (0,jsx_runtime.jsxs)(lib_module/* Svg */.ny, {
            viewBox: "0 0 224 52",
            fill: "none",
            ...props,
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsxs)(lib_module.G, {
                    clipPath: "url(#clip0_6507_58835)",
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsx)("mask", {
                            id: "mask0_6507_58835",
                            mask: "alpha",
                            maskUnits: "userSpaceOnUse",
                            x: "-1",
                            y: "0",
                            width: "229",
                            height: "35",
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Path */.y$, {
                                d: "M0 17.3223L2.27128 15.3383L4.54257 13.3855L6.81385 11.4949L9.08514 9.6961L11.3564 8.0176L13.6277 6.4859L15.899 5.125L18.1703 3.9565L20.4416 2.9988L22.7128 2.267L24.9841 1.7726L27.2554 1.5234H29.5267L31.798 1.7726L34.0693 2.267L36.3406 2.9988L38.6118 3.9565L40.8831 5.125L43.1544 6.4859L45.4257 8.0176L47.697 9.6961L49.9683 11.4949L52.2396 13.3855L54.5108 15.3383L56.7821 17.3223L59.0534 19.3064L61.3247 21.2591L63.596 23.1498L65.8673 24.9485L68.1385 26.627L70.4098 28.1588L72.6811 29.5196L74.9524 30.6881L77.2237 31.6458L79.495 32.3777L81.7663 32.872L84.0375 33.1212H86.3088L88.5801 32.872L90.8514 32.3777L93.1227 31.6458L95.394 30.6881L97.6653 29.5196L99.9365 28.1588L102.208 26.627L104.479 24.9485L106.75 23.1498L109.022 21.2591L111.293 19.3064L113.564 17.3223L115.836 15.3383L118.107 13.3855L120.378 11.4949L122.649 9.6961L124.921 8.0176L127.192 6.4859L129.463 5.125L131.735 3.9565L134.006 2.9988L136.277 2.267L138.548 1.7726L140.82 1.5234L143.091 1.5234L145.362 1.7726L147.634 2.267L149.905 2.9988L152.176 3.9565L154.447 5.125L156.719 6.4859L158.99 8.0176L161.261 9.6961L163.533 11.4949L165.804 13.3855L168.075 15.3383L170.346 17.3223L172.618 19.3064L174.889 21.2591L177.16 23.1498L179.432 24.9485L181.703 26.627L183.974 28.1588L186.245 29.5196L188.517 30.6881L190.788 31.6458L193.059 32.3777L195.331 32.872L197.602 33.1212H199.873L202.144 32.872L204.416 32.3777L206.687 31.6458L208.958 30.6881L211.229 29.5196L213.501 28.1588L215.772 26.627L218.043 24.9485L220.315 23.1498L222.586 21.2591L224.857 19.3064L227.128 17.3223",
                                stroke: "currentColor",
                                strokeWidth: "2"
                            })
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsxs)(lib_module.G, {
                            mask: "url(#mask0_6507_58835)",
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                                    width: "224",
                                    height: "76.9609",
                                    rx: "1.2514",
                                    fill: "currentColor",
                                    fillOpacity: "0.12"
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module.G, {
                                    filter: "url(#filter0_f_6507_58835)",
                                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Circle */.Cd, {
                                        cx: "-0.156054",
                                        cy: "19.1994",
                                        r: "17.676",
                                        fill: "currentColor",
                                        fillOpacity: "0.24"
                                    })
                                })
                            ]
                        })
                    ]
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsxs)(lib_module/* Defs */.eP, {
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsxs)("filter", {
                            id: "filter0_f_6507_58835",
                            x: "-20.9605",
                            y: "-1.60505",
                            width: "41.6085",
                            height: "41.6085",
                            filterUnits: "userSpaceOnUse",
                            colorInterpolationFilters: "sRGB",
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsx)("feFlood", {
                                    result: "BackgroundImageFix",
                                    floodOpacity: "0"
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)("feBlend", {
                                    mode: "normal",
                                    in: "SourceGraphic",
                                    in2: "BackgroundImageFix",
                                    result: "shape"
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)("feGaussianBlur", {
                                    stdDeviation: "1.56425",
                                    result: "effect1_foregroundBlur_6507_58835"
                                })
                            ]
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* ClipPath */.IN, {
                            id: "clip0_6507_58835",
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Rect */.UL, {
                                width: "224",
                                height: "52",
                                fill: "currentColor"
                            })
                        })
                    ]
                })
            ]
        })
});

// EXTERNAL MODULE: ../../packages/ui/src/theme/color/utils.ts
var utils = __webpack_require__(123600);
// EXTERNAL MODULE: ../../packages/ui/src/theme/zIndexes.ts
var zIndexes = __webpack_require__(473157);
// EXTERNAL MODULE: ./src/constants/misc.ts
var misc = __webpack_require__(377503);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/chainInfo.ts + 16 modules
var chains_chainInfo = __webpack_require__(136859);
// EXTERNAL MODULE: ../../node_modules/use-resize-observer/dist/bundle.esm.js
var bundle_esm = __webpack_require__(913830);
// EXTERNAL MODULE: ../../packages/utilities/src/format/localeBased.ts + 1 modules
var localeBased = __webpack_require__(863696);
;// CONCATENATED MODULE: ./src/components/Charts/BandsIndicator/helpers/closest-index.ts

class ClosestTimeIndexFinder {
    numbers;
    cache;
    constructor(sortedNumbers){
        this.numbers = sortedNumbers;
        this.cache = /* @__PURE__ */ new Map();
    }
    findClosestIndex(target, direction) {
        const cacheKey = `${target}:${direction}`;
        if (this.cache.has(cacheKey)) {
            return this.cache.get(cacheKey);
        }
        const closestIndex = this._performSearch(target, direction);
        this.cache.set(cacheKey, closestIndex);
        return closestIndex;
    }
    _performSearch(target, direction) {
        var _this_numbers_, _this_numbers_high;
        let low = 0;
        let high = this.numbers.length - 1;
        if (target <= ((_this_numbers_ = this.numbers[0]) === null || _this_numbers_ === void 0 ? void 0 : _this_numbers_.time)) {
            return 0;
        }
        if (target >= ((_this_numbers_high = this.numbers[high]) === null || _this_numbers_high === void 0 ? void 0 : _this_numbers_high.time)) {
            return high;
        }
        while(low <= high){
            var _this_numbers_mid;
            const mid = Math.floor((low + high) / 2);
            const num = (_this_numbers_mid = this.numbers[mid]) === null || _this_numbers_mid === void 0 ? void 0 : _this_numbers_mid.time;
            if (num === target) {
                return mid;
            } else if (num > target) {
                high = mid - 1;
            } else {
                low = mid + 1;
            }
        }
        return direction === "left" ? low : high;
    }
}

;// CONCATENATED MODULE: ./src/components/Charts/BandsIndicator/helpers/min-max-in-range.ts

class UpperLowerInRange {
    _arr;
    _chunkSize;
    _cache;
    constructor(arr, chunkSize = 10){
        this._arr = arr;
        this._chunkSize = chunkSize;
        this._cache = /* @__PURE__ */ new Map();
    }
    getMinMax(startIndex, endIndex) {
        const cacheKey = `${startIndex}:${endIndex}`;
        if (cacheKey in this._cache) {
            return this._cache.get(cacheKey);
        }
        const result = {
            lower: Infinity,
            upper: -Infinity
        };
        const startChunkIndex = Math.floor(startIndex / this._chunkSize);
        const endChunkIndex = Math.floor(endIndex / this._chunkSize);
        for(let chunkIndex = startChunkIndex; chunkIndex <= endChunkIndex; chunkIndex++){
            const chunkStart = chunkIndex * this._chunkSize;
            const chunkEnd = Math.min((chunkIndex + 1) * this._chunkSize - 1, this._arr.length - 1);
            const chunkCacheKey = `${chunkStart}:${chunkEnd}`;
            if (chunkCacheKey in this._cache.keys()) {
                const item = this._cache.get(cacheKey);
                this._check(item, result);
            } else {
                const chunkResult = {
                    lower: Infinity,
                    upper: -Infinity
                };
                for(let i = chunkStart; i <= chunkEnd; i++){
                    this._check(this._arr[i], chunkResult);
                }
                this._cache.set(chunkCacheKey, chunkResult);
                this._check(chunkResult, result);
            }
        }
        this._cache.set(cacheKey, result);
        return result;
    }
    _check(item, state) {
        if (item.lower < state.lower) {
            state.lower = item.lower;
        }
        if (item.upper > state.upper) {
            state.upper = item.upper;
        }
    }
}

;// CONCATENATED MODULE: ./src/components/Charts/BandsIndicator/helpers/simple-clone.ts

function cloneReadonly(obj) {
    return JSON.parse(JSON.stringify(obj));
}

;// CONCATENATED MODULE: ./src/components/Charts/BandsIndicator/plugin-base.ts

class PluginBase {
    _chart = void 0;
    _series = void 0;
    requestUpdate() {
        if (this._requestUpdate) {
            this._requestUpdate();
        }
    }
    _requestUpdate;
    attached({ chart, series, requestUpdate }) {
        this._chart = chart;
        this._series = series;
        this._series.subscribeDataChanged(this._fireDataUpdated);
        this._requestUpdate = requestUpdate;
        this.requestUpdate();
    }
    detached() {
        var _this__series;
        (_this__series = this._series) === null || _this__series === void 0 ? void 0 : _this__series.unsubscribeDataChanged(this._fireDataUpdated);
        this._chart = void 0;
        this._series = void 0;
        this._requestUpdate = void 0;
    }
    get chart() {
        if (!this._chart) {
            throw new Error("Value is undefined");
        }
        return this._chart;
    }
    get series() {
        if (!this._series) {
            throw new Error("Value is undefined");
        }
        return this._series;
    }
    // This method is a class property to maintain the
    // lexical 'this' scope (due to the use of the arrow function)
    // and to ensure its reference stays the same, so we can unsubscribe later.
    _fireDataUpdated = (scope)=>{
        if (this.dataUpdated) {
            this.dataUpdated(scope);
        }
    };
}

;// CONCATENATED MODULE: ./src/components/Charts/BandsIndicator/bands-indicator.ts





let BandsIndicatorPaneRenderer = class BandsIndicatorPaneRenderer {
    _viewData;
    constructor(data){
        this._viewData = data;
    }
    draw() {}
    drawBackground(target) {
        const points = this._viewData.data;
        target.useBitmapCoordinateSpace((scope)=>{
            var _points_, _points_1, _points_2, _points_3, _points_end, _points_end1, _points_end2, _points_end3, _points_4, _points_5;
            const ctx = scope.context;
            ctx.scale(scope.horizontalPixelRatio, scope.verticalPixelRatio);
            ctx.strokeStyle = this._viewData.options.lineColor;
            ctx.lineWidth = this._viewData.options.lineWidth;
            ctx.beginPath();
            const region = new Path2D();
            const lines = new Path2D();
            region.moveTo((_points_ = points[0]) === null || _points_ === void 0 ? void 0 : _points_.x, (_points_1 = points[0]) === null || _points_1 === void 0 ? void 0 : _points_1.upper);
            lines.moveTo((_points_2 = points[0]) === null || _points_2 === void 0 ? void 0 : _points_2.x, (_points_3 = points[0]) === null || _points_3 === void 0 ? void 0 : _points_3.upper);
            for (const point of points){
                var _point, _point1;
                region.lineTo((_point = point) === null || _point === void 0 ? void 0 : _point.x, point.upper);
                lines.lineTo((_point1 = point) === null || _point1 === void 0 ? void 0 : _point1.x, point.upper);
            }
            const end = points.length - 1;
            region.lineTo((_points_end = points[end]) === null || _points_end === void 0 ? void 0 : _points_end.x, (_points_end1 = points[end]) === null || _points_end1 === void 0 ? void 0 : _points_end1.lower);
            lines.moveTo((_points_end2 = points[end]) === null || _points_end2 === void 0 ? void 0 : _points_end2.x, (_points_end3 = points[end]) === null || _points_end3 === void 0 ? void 0 : _points_end3.lower);
            for(let i = points.length - 2; i >= 0; i--){
                var _points_i, _points_i1, _points_i2, _points_i3;
                region.lineTo((_points_i = points[i]) === null || _points_i === void 0 ? void 0 : _points_i.x, (_points_i1 = points[i]) === null || _points_i1 === void 0 ? void 0 : _points_i1.lower);
                lines.lineTo((_points_i2 = points[i]) === null || _points_i2 === void 0 ? void 0 : _points_i2.x, (_points_i3 = points[i]) === null || _points_i3 === void 0 ? void 0 : _points_i3.lower);
            }
            region.lineTo((_points_4 = points[0]) === null || _points_4 === void 0 ? void 0 : _points_4.x, (_points_5 = points[0]) === null || _points_5 === void 0 ? void 0 : _points_5.upper);
            region.closePath();
            ctx.stroke(lines);
            ctx.fillStyle = this._viewData.options.fillColor;
            ctx.fill(region);
        });
    }
};
let BandsIndicatorPaneView = class BandsIndicatorPaneView {
    _source;
    _data;
    constructor(source){
        this._source = source;
        this._data = {
            data: [],
            options: this._source._options
        };
    }
    update() {
        const series = this._source.series;
        const timeScale = this._source.chart.timeScale();
        this._data.data = this._source._bandsData.map((d)=>{
            return {
                x: timeScale.timeToCoordinate(d.time) ?? -100,
                upper: series.priceToCoordinate(d.upper) ?? -100,
                lower: series.priceToCoordinate(d.lower) ?? -100
            };
        });
    }
    renderer() {
        return new BandsIndicatorPaneRenderer(this._data);
    }
};
class BandsIndicator extends PluginBase {
    _paneViews;
    _seriesData = [];
    _bandsData = [];
    _options;
    _timeIndices;
    _upperLower;
    constructor(options){
        super();
        this._options = options;
        this._paneViews = [
            new BandsIndicatorPaneView(this)
        ];
        this._timeIndices = new ClosestTimeIndexFinder([]);
        this._upperLower = new UpperLowerInRange([]);
    }
    updateOptions(options) {
        this._options = options;
        this.dataUpdated("full");
    }
    updateAllViews() {
        this._paneViews.forEach((pw)=>pw.update());
    }
    paneViews() {
        return this._paneViews;
    }
    attached(p) {
        super.attached(p);
        this.dataUpdated("full");
    }
    dataUpdated(scope) {
        this._seriesData = cloneReadonly(this.series.data());
        this.calculateBands();
        if (scope === "full") {
            this._timeIndices = new ClosestTimeIndexFinder(this._seriesData);
        }
    }
    calculateBands() {
        const bandData = this._seriesData.map((d)=>{
            return {
                upper: this._options.upperValue,
                lower: this._options.lowerValue,
                time: d.time
            };
        });
        this._bandsData = bandData;
        this._upperLower = new UpperLowerInRange(this._bandsData, 4);
    }
}

// EXTERNAL MODULE: ./src/components/Charts/ChartModel.tsx + 1 modules
var ChartModel = __webpack_require__(820470);
// EXTERNAL MODULE: ./src/components/Charts/utils.tsx
var Charts_utils = __webpack_require__(712143);
// EXTERNAL MODULE: ./src/components/ErrorBoundary.tsx
var ErrorBoundary = __webpack_require__(519576);
// EXTERNAL MODULE: ../../packages/sdk-core/src/index.ts
var src = __webpack_require__(100760);
// EXTERNAL MODULE: ../../node_modules/d3/src/index.js + 178 modules
var d3_src = __webpack_require__(502874);
// EXTERNAL MODULE: ../../packages/ui/src/components/text/Text.tsx + 1 modules
var Text = __webpack_require__(820503);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/language/LocalizationContext.tsx
var LocalizationContext = __webpack_require__(610889);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/language/hooks.tsx
var hooks = __webpack_require__(547581);
// EXTERNAL MODULE: ../../packages/utilities/src/format/types.ts
var types = __webpack_require__(670070);
// EXTERNAL MODULE: ./src/pages/PoolDetails/components/formatPriceWithSubscript.ts
var formatPriceWithSubscript = __webpack_require__(789192);
;// CONCATENATED MODULE: ./src/features/Liquidity/charts/ActiveLiquidityChart/AxisRight.tsx








const AXIS_SUBSCRIPT_THRESHOLD = 0.01;
const TEXT_Y_OFFSET = 5;
const Axis = ({ axisGenerator, yScale, height })=>{
    const axisRef = (axis)=>{
        (0,d3_src/* select */.Ys)(axis).call(axisGenerator).call((g)=>g.select(".domain").remove()).call((g)=>g.selectAll("text").attr("transform", function(d) {
                const yCoordinate = yScale(d);
                if (yCoordinate < TEXT_Y_OFFSET) {
                    return `translate(0, ${TEXT_Y_OFFSET})`;
                }
                if (yCoordinate > height - TEXT_Y_OFFSET) {
                    return `translate(0, ${-TEXT_Y_OFFSET})`;
                }
                return "";
            }));
    };
    return /*#__PURE__*/ (0,jsx_runtime.jsx)("g", {
        ref: axisRef
    });
};
const AxisRight = ({ yScale, offset = 0, min, current, max, height })=>{
    const { formatNumberOrString } = (0,LocalizationContext.useLocalizationContext)();
    const locale = (0,hooks.useCurrentLocale)();
    const tickValues = (0,react.useMemo)(()=>{
        const minCoordinate = min ? yScale(min) : void 0;
        const maxCoordinate = max ? yScale(max) : void 0;
        const currentCoordinate = current ? yScale(current) : void 0;
        if (minCoordinate && currentCoordinate && Math.abs(minCoordinate - currentCoordinate) < TEXT_Y_OFFSET) {
            return [
                min,
                max
            ].filter(Boolean);
        }
        if (maxCoordinate && currentCoordinate && Math.abs(maxCoordinate - currentCoordinate) < TEXT_Y_OFFSET) {
            return [
                min,
                max
            ].filter(Boolean);
        }
        return [
            min,
            current,
            max
        ].filter(Boolean);
    }, [
        current,
        max,
        min,
        yScale
    ]);
    return /*#__PURE__*/ (0,jsx_runtime.jsx)("g", {
        transform: `translate(${offset}, 0)`,
        className: "axis-right",
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Axis, {
            axisGenerator: (0,d3_src/* axisRight */.Khx)(yScale).tickValues(tickValues).tickFormat((d)=>(0,formatPriceWithSubscript/* formatPriceWithSubscript */.L)({
                    price: d,
                    locale,
                    formatNumberOrString,
                    numberType: types.NumberType.TokenNonTx,
                    subscriptThreshold: AXIS_SUBSCRIPT_THRESHOLD
                })),
            height: height,
            yScale: yScale
        })
    });
};

// EXTERNAL MODULE: ../../node_modules/react-i18next/dist/es/index.js + 15 modules
var es = __webpack_require__(439891);
;// CONCATENATED MODULE: ./src/features/Liquidity/charts/LiquidityRangeInput/svg.tsx


const brushHandlePath = (width)=>[
        `M 0 0`,
        // move to origin
        `h ${width}`
    ].join(" ");
const brushHandleAccentPath = (width)=>{
    const lineStart = width / 2 - 15;
    return [
        "M 0 0",
        // move to origin
        `m ${lineStart} 8`,
        // move to start of accent line
        `h 30`
    ].join(" ");
};
const OffScreenHandle = ({ color, size = 6 })=>{
    const center = size / 3;
    return /*#__PURE__*/ (0,jsx_runtime.jsx)("polygon", {
        points: `0 0, ${size} ${size}, 0 ${size}`,
        transform: `translate(${center}, ${center}) rotate(-45) translate(-${center}, -${center})`,
        fill: color,
        stroke: color,
        strokeWidth: "4",
        strokeLinejoin: "round"
    });
};

// EXTERNAL MODULE: ./src/hooks/usePrevious.ts
var usePrevious = __webpack_require__(912288);
;// CONCATENATED MODULE: ./src/features/Liquidity/charts/ActiveLiquidityChart/Brush.tsx








const FLIP_HANDLE_THRESHOLD_PX = 20;
const BRUSH_EXTENT_MARGIN_PX = 2;
const compare = (a, b, yScale)=>{
    const aNorm = a.map((y)=>yScale(y).toFixed(1));
    const bNorm = b.map((y)=>yScale(y).toFixed(1));
    return aNorm.every((v, i)=>v === bNorm[i]);
};
const toYScale = (extent, yScale)=>{
    return [
        yScale(extent[1]),
        yScale(extent[0])
    ];
};
const toPriceExtent = (selection, yScale)=>{
    return [
        yScale.invert(selection[1]),
        yScale.invert(selection[0])
    ];
};
const normalizeExtent = (extent)=>extent[0] < extent[1] ? extent : [
        extent[1],
        extent[0]
    ];
const Brush = ({ id, yScale, interactive, brushExtent, setBrushExtent, hideHandles, width, height })=>{
    const colors = (0,useSporeColors.useSporeColors)();
    const brushRef = (0,react.useRef)(null);
    const brushBehavior = (0,react.useRef)(null);
    const { t } = (0,es.useTranslation)();
    const [localBrushExtent, setLocalBrushExtent] = (0,react.useState)(brushExtent);
    const previousBrushExtent = (0,usePrevious/* default */.Z)(brushExtent);
    const brushInProgressRef = (0,react.useRef)(false);
    (0,react.useEffect)(()=>{
        if (brushInProgressRef.current) {
            return;
        }
        setLocalBrushExtent(brushExtent);
    }, [
        brushExtent
    ]);
    (0,react.useEffect)(()=>{
        if (!brushRef.current) {
            return;
        }
        const normalizedExtent = normalizeExtent(brushExtent);
        const scaledExtent = toYScale(normalizedExtent, yScale);
        brushBehavior.current = (0,d3_src/* brushY */.Lae)().extent([
            // x0, y0 (top left)
            [
                0,
                BRUSH_EXTENT_MARGIN_PX
            ],
            // x1, y1 (bottom right)
            [
                width,
                height - BRUSH_EXTENT_MARGIN_PX
            ]
        ]).handleSize(30).filter(()=>interactive).filter((event)=>{
            const target = event.target;
            return target.classList.contains("selection") || target.classList.contains("handle");
        }).on("brush", (event)=>{
            const { selection } = event;
            brushInProgressRef.current = true;
            if (!selection) {
                setLocalBrushExtent(null);
                return;
            }
            const priceExtent = normalizeExtent(toPriceExtent(selection, yScale));
            setLocalBrushExtent(priceExtent);
        }).on("end", (event)=>{
            const { selection, mode } = event;
            if (!selection) {
                setLocalBrushExtent(null);
                return;
            }
            const priceExtent = normalizeExtent(toPriceExtent(selection, yScale));
            if (!compare(normalizedExtent, priceExtent, yScale)) {
                setBrushExtent(priceExtent, mode);
            }
            setLocalBrushExtent(priceExtent);
            brushInProgressRef.current = false;
        });
        brushBehavior.current((0,d3_src/* select */.Ys)(brushRef.current));
        if (!brushInProgressRef.current && previousBrushExtent && compare(normalizedExtent, normalizeExtent(previousBrushExtent), yScale)) {
            (0,d3_src/* select */.Ys)(brushRef.current).transition().call(brushBehavior.current.move, scaledExtent);
        }
        (0,d3_src/* select */.Ys)(brushRef.current).selectAll(".overlay").attr("cursor", "default");
        (0,d3_src/* select */.Ys)(brushRef.current).selectAll(".selection").attr("stroke", "none").attr("fill-opacity", "0.1").attr("fill", `url(#${id}-gradient-selection)`).attr("cursor", "grab");
    }, [
        brushExtent,
        id,
        height,
        interactive,
        previousBrushExtent,
        yScale,
        width,
        setBrushExtent
    ]);
    (0,react.useEffect)(()=>{
        if (!brushRef.current || !brushBehavior.current) {
            return;
        }
        brushBehavior.current.move((0,d3_src/* select */.Ys)(brushRef.current), normalizeExtent(toYScale(brushExtent, yScale)));
    }, [
        brushExtent,
        yScale
    ]);
    const normalizedBrushExtent = normalizeExtent(localBrushExtent ?? brushExtent);
    const flipNorthHandle = yScale(normalizedBrushExtent[1]) < FLIP_HANDLE_THRESHOLD_PX;
    const flipSouthHandle = yScale(normalizedBrushExtent[0]) > height - FLIP_HANDLE_THRESHOLD_PX;
    const showNorthArrow = yScale(normalizedBrushExtent[0]) < 0 || yScale(normalizedBrushExtent[1]) < 0;
    const showSouthArrow = yScale(normalizedBrushExtent[0]) > height || yScale(normalizedBrushExtent[1]) > height;
    const southHandleInView = yScale(normalizedBrushExtent[0]) >= 0 && yScale(normalizedBrushExtent[0]) <= height;
    const northHandleInView = yScale(normalizedBrushExtent[1]) >= 0 && yScale(normalizedBrushExtent[1]) <= height;
    return (0,react.useMemo)(()=>/*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsxs)("defs", {
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsxs)("linearGradient", {
                            id: `${id}-gradient-selection`,
                            x1: "0%",
                            y1: "100%",
                            x2: "100%",
                            y2: "100%",
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsx)("stop", {
                                    stopColor: colors.accent1.val
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)("stop", {
                                    stopColor: colors.accent1.val,
                                    offset: "1"
                                })
                            ]
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)("clipPath", {
                            id: `${id}-brush-clip`,
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)("rect", {
                                x: 0,
                                y: "0",
                                width: width,
                                height: height
                            })
                        })
                    ]
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)("g", {
                    ref: brushRef,
                    clipPath: `url(#${id}-brush-clip)`
                }),
                !hideHandles && /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
                    children: [
                        northHandleInView ? /*#__PURE__*/ (0,jsx_runtime.jsx)("g", {
                            transform: `translate(0, ${Math.max(0, yScale(normalizedBrushExtent[1]))}), scale(1, ${flipNorthHandle ? "1" : "-1"})`,
                            cursor: interactive ? "ns-resize" : "default",
                            pointerEvents: "none",
                            children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("g", {
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)("path", {
                                        color: colors.neutral2.val,
                                        stroke: colors.neutral2.val,
                                        opacity: 0.6,
                                        d: brushHandlePath(width)
                                    }),
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)("path", {
                                        color: colors.neutral2.val,
                                        stroke: colors.neutral2.val,
                                        strokeWidth: 4,
                                        strokeLinecap: "round",
                                        d: brushHandleAccentPath(width)
                                    })
                                ]
                            })
                        }) : null,
                        southHandleInView ? /*#__PURE__*/ (0,jsx_runtime.jsx)("g", {
                            transform: `translate(0, ${yScale(normalizedBrushExtent[0])}), scale(1, ${flipSouthHandle ? "-1" : "1"})`,
                            cursor: interactive ? "ns-resize" : "default",
                            pointerEvents: "none",
                            children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("g", {
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)("path", {
                                        color: colors.neutral2.val,
                                        stroke: colors.neutral2.val,
                                        opacity: 0.6,
                                        d: brushHandlePath(width)
                                    }),
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)("path", {
                                        color: colors.neutral2.val,
                                        stroke: colors.neutral2.val,
                                        strokeWidth: 4,
                                        strokeLinecap: "round",
                                        d: brushHandleAccentPath(width)
                                    })
                                ]
                            })
                        }) : null,
                        showNorthArrow && /*#__PURE__*/ (0,jsx_runtime.jsxs)("g", {
                            transform: "translate(18, 16) scale(1,-1)",
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(OffScreenHandle, {
                                    color: colors.accent1.val
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)("text", {
                                    x: 14,
                                    y: -3,
                                    fill: colors.accent1.val,
                                    fontSize: 10,
                                    alignmentBaseline: "middle",
                                    transform: "scale(1,-1)",
                                    children: t("range.outOfView")
                                })
                            ]
                        }),
                        showSouthArrow && /*#__PURE__*/ (0,jsx_runtime.jsxs)("g", {
                            transform: `translate(18, ${height - 16}) `,
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(OffScreenHandle, {
                                    color: colors.accent1.val
                                }),
                                !showNorthArrow && /*#__PURE__*/ (0,jsx_runtime.jsx)("text", {
                                    x: 14,
                                    y: 5,
                                    fill: colors.accent1.val,
                                    fontSize: 10,
                                    alignmentBaseline: "middle",
                                    children: t("range.outOfView")
                                })
                            ]
                        })
                    ]
                })
            ]
        }), [
        id,
        colors.accent1.val,
        colors.neutral2.val,
        width,
        height,
        normalizedBrushExtent,
        hideHandles,
        northHandleInView,
        yScale,
        flipNorthHandle,
        interactive,
        southHandleInView,
        flipSouthHandle,
        showNorthArrow,
        t,
        showSouthArrow
    ]);
};

;// CONCATENATED MODULE: ./src/features/Liquidity/charts/ActiveLiquidityChart/HorizontalArea.tsx



const HorizontalArea = ({ series, xScale, yScale, xValue, yValue, fill, brushDomain, selectedFill, containerHeight, containerWidth })=>{
    const colors = (0,useSporeColors.useSporeColors)();
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(jsx_runtime.Fragment, {
        children: series.filter((d)=>{
            const value = yScale(yValue(d));
            return value > 0 && value <= containerHeight;
        }).map((d, i)=>{
            const price = yValue(d);
            const isInDomain = brushDomain && price >= brushDomain[0] && price <= brushDomain[1];
            const fillWithDefault = (isInDomain ? selectedFill : fill) ?? colors.accent1.val;
            return /*#__PURE__*/ (0,jsx_runtime.jsx)("rect", {
                x: xScale(xValue(d)),
                y: yScale(price),
                width: xScale(containerWidth) - xScale(xValue(d)),
                height: 0.2,
                fill: fillWithDefault,
                stroke: fillWithDefault,
                rx: 1,
                ry: 1
            }, i);
        })
    });
};

;// CONCATENATED MODULE: ./src/features/Liquidity/charts/ActiveLiquidityChart/HorizontalLine.tsx



const HorizontalLine = ({ value, yScale, width, containerWidth, lineStyle = "dashed" })=>{
    const lineStart = containerWidth - width;
    const colors = (0,useSporeColors.useSporeColors)();
    if (isNaN(lineStart)) {
        return null;
    }
    const strokeDasharray = lineStyle === "dashed" ? "1, 4" : "none";
    return /*#__PURE__*/ (0,jsx_runtime.jsx)("line", {
        strokeDasharray: strokeDasharray,
        stroke: colors.neutral2.val,
        opacity: 0.5,
        strokeWidth: 1,
        fill: "none",
        y1: yScale(value),
        x1: lineStart,
        y2: yScale(value),
        x2: lineStart + width
    });
};

// EXTERNAL MODULE: ./src/features/Liquidity/charts/ActiveLiquidityChart/TickTooltip.tsx
var TickTooltip = __webpack_require__(425771);
;// CONCATENATED MODULE: ./src/features/Liquidity/charts/ActiveLiquidityChart/ActiveLiquidityChart.tsx













const xAccessor = (d)=>d.liquidityActive;
const yAccessor = (d)=>d.price0;
const priceDataCache = /* @__PURE__ */ new Map();
function findClosestElementBinarySearch(data, target) {
    let left = 0;
    let right = data.length - 1;
    if (!target) {
        return null;
    }
    if (priceDataCache.has(target.toString())) {
        return priceDataCache.get(target.toString());
    }
    while(left <= right){
        const mid = Math.floor((left + right) / 2);
        if (data[mid].price0 === target) {
            priceDataCache.set(target.toString(), data[mid]);
            return data[mid];
        } else if (data[mid].price0 < target) {
            left = mid + 1;
        } else {
            right = mid - 1;
        }
    }
    const closest = data[right] ?? {
        price0: Infinity
    };
    const nextClosest = data[left] ?? {
        price0: Infinity
    };
    const closestElement = Math.abs(closest.price0 - target) <= Math.abs(nextClosest.price0 - target) ? closest : nextClosest;
    priceDataCache.set(target.toString(), closestElement);
    return closestElement;
}
function scaleToInteger(a, precision = 18) {
    const scaleFactor = Math.pow(10, precision);
    return Math.round(a * scaleFactor);
}
function ActiveLiquidityChart({ id = "ActiveLiquidityChart2", quoteCurrency, baseCurrency, data: { series, current, min, max }, dimensions: { width, height, contentWidth, axisLabelPaneWidth }, brushDomain, onBrushDomainChange, disableBrush, disableRightAxis, disableBrushInteraction, showDiffIndicators, isMobile, barColor, priceInverted, protocolVersion }) {
    var _brushDomain, _brushDomain1;
    const { formatPercent } = (0,LocalizationContext.useLocalizationContext)();
    const colors = (0,useSporeColors.useSporeColors)();
    const svgRef = (0,react.useRef)(null);
    const [hoverY, setHoverY] = (0,react.useState)();
    const { xScale, yScale } = (0,react.useMemo)(()=>{
        const activeEntries = min && max ? series.filter((d)=>d.price0 >= min && d.price0 <= max) : series;
        const scales = {
            yScale: (0,d3_src/* scaleLinear */.BYU)().domain([
                min,
                max
            ]).range([
                height,
                0
            ]),
            xScale: (0,d3_src/* scaleLinear */.BYU)().domain([
                0,
                (0,d3_src/* max */.Fp7)(activeEntries, xAccessor)
            ]).range([
                width - axisLabelPaneWidth,
                width - axisLabelPaneWidth - contentWidth
            ])
        };
        return scales;
    }, [
        min,
        max,
        series,
        height,
        width,
        axisLabelPaneWidth,
        contentWidth
    ]);
    const hoveredTick = (0,react.useMemo)(()=>{
        if (!hoverY) {
            return void 0;
        }
        const price = yScale.invert(hoverY);
        return findClosestElementBinarySearch(series, price);
    }, [
        hoverY,
        series,
        yScale
    ]);
    const currentTick = (0,react.useMemo)(()=>{
        var _findClosestElementBinarySearch;
        return (_findClosestElementBinarySearch = findClosestElementBinarySearch(series, current)) === null || _findClosestElementBinarySearch === void 0 ? void 0 : _findClosestElementBinarySearch.tick;
    }, [
        current,
        series
    ]);
    (0,react.useEffect)(()=>{
        if (!brushDomain) {
            const [min2, max2] = yScale.domain();
            const lowerBound = min2 + (max2 - min2) * 0.2;
            const upperBound = min2 + (max2 - min2) * 0.8;
            onBrushDomainChange([
                lowerBound,
                upperBound
            ], void 0);
        }
    }, [
        brushDomain,
        onBrushDomainChange,
        yScale
    ]);
    const southHandleInView = brushDomain && yScale(brushDomain[0]) >= 0 && yScale(brushDomain[0]) <= height;
    const northHandleInView = brushDomain && yScale(brushDomain[1]) >= 0 && yScale(brushDomain[1]) <= height;
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
        children: [
            hoverY && hoveredTick ? /*#__PURE__*/ (0,jsx_runtime.jsx)(TickTooltip/* TickTooltip */.OL, {
                containerHeight: height,
                hoverY: hoverY,
                hoveredTick: hoveredTick,
                currentTick: currentTick,
                currentPrice: current,
                contentWidth: contentWidth,
                axisLabelPaneWidth: axisLabelPaneWidth,
                quoteCurrency: quoteCurrency,
                baseCurrency: baseCurrency,
                priceInverted: priceInverted,
                protocolVersion: protocolVersion
            }) : null,
            showDiffIndicators && /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
                children: [
                    southHandleInView && /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
                        borderRadius: "$rounded12",
                        backgroundColor: "$surface2",
                        borderColor: "$surface3",
                        borderWidth: "$spacing1",
                        p: "$padding8",
                        position: "absolute",
                        left: 0,
                        top: yScale(brushDomain[0]) - 16,
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                            variant: "body4",
                            children: formatPercent(new src.Percent(scaleToInteger(brushDomain[0] - current), scaleToInteger(current)).toSignificant())
                        })
                    }),
                    northHandleInView && /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
                        borderRadius: "$rounded12",
                        backgroundColor: "$surface2",
                        borderColor: "$surface3",
                        borderWidth: "$spacing1",
                        p: "$padding8",
                        position: "absolute",
                        left: 0,
                        top: yScale(brushDomain[1]) - 16,
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                            variant: "body4",
                            children: formatPercent(new src.Percent(scaleToInteger(brushDomain[1] - current), scaleToInteger(current)).toSignificant())
                        })
                    })
                ]
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsxs)("svg", {
                ref: svgRef,
                width: "100%",
                height: "100%",
                viewBox: `0 0 ${width} ${height}`,
                onMouseMove: (event)=>{
                    if (!svgRef.current) {
                        return;
                    }
                    const rect = svgRef.current.getBoundingClientRect();
                    const y = event.clientY - rect.top;
                    const x = event.clientX - rect.left;
                    if (x > width - axisLabelPaneWidth - contentWidth) {
                        setHoverY(y);
                    } else {
                        setHoverY(void 0);
                    }
                },
                onMouseLeave: ()=>setHoverY(void 0),
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("defs", {
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)("clipPath", {
                                id: `${id}-chart-clip`,
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)("rect", {
                                    x: "0",
                                    y: "0",
                                    width: width,
                                    height: height
                                })
                            }),
                            brushDomain && !disableBrush && // mask to highlight selected area
                            /*#__PURE__*/ (0,jsx_runtime.jsx)("mask", {
                                id: `${id}-chart-area-mask`,
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)("rect", {
                                    fill: "white",
                                    y: yScale(brushDomain[1]),
                                    x: width - axisLabelPaneWidth - contentWidth - 1,
                                    height: yScale(brushDomain[0]) - yScale(brushDomain[1]),
                                    width: contentWidth + 2
                                })
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)("style", {
                                children: `
              .axis-right line { display: none; }
              .axis-right text { fill: ${colors.neutral2.val}; }
            `
                            })
                        ]
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("g", {
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsxs)("g", {
                                clipPath: `url(#${id}-chart-clip)`,
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(HorizontalArea, {
                                        series: series,
                                        xScale: xScale,
                                        yScale: yScale,
                                        xValue: xAccessor,
                                        yValue: yAccessor,
                                        brushDomain: brushDomain,
                                        containerHeight: height,
                                        fill: (0,utils/* opacify */.j)(10, brushDomain ? colors.neutral1.val : barColor ?? colors.accent1.val),
                                        selectedFill: (0,utils/* opacify */.j)(10, barColor ?? colors.accent1.val),
                                        containerWidth: width - axisLabelPaneWidth
                                    }),
                                    !disableBrush && /*#__PURE__*/ (0,jsx_runtime.jsx)(HorizontalLine, {
                                        value: current,
                                        yScale: yScale,
                                        width: contentWidth + 12,
                                        containerWidth: width - axisLabelPaneWidth
                                    }),
                                    hoverY && hoveredTick && Number(hoveredTick.amount0Locked) + Number(hoveredTick.amount1Locked) > 0 && /*#__PURE__*/ (0,jsx_runtime.jsx)(HorizontalLine, {
                                        value: yScale.invert(hoverY),
                                        yScale: yScale,
                                        width: contentWidth + 12,
                                        containerWidth: width - axisLabelPaneWidth,
                                        lineStyle: "solid"
                                    })
                                ]
                            }),
                            isMobile || disableRightAxis ? null : /*#__PURE__*/ (0,jsx_runtime.jsx)(AxisRight, {
                                yScale: yScale,
                                offset: width - axisLabelPaneWidth,
                                min: (_brushDomain = brushDomain) === null || _brushDomain === void 0 ? void 0 : _brushDomain[0],
                                current: current,
                                max: (_brushDomain1 = brushDomain) === null || _brushDomain1 === void 0 ? void 0 : _brushDomain1[1],
                                height: height
                            }),
                            !disableBrush && /*#__PURE__*/ (0,jsx_runtime.jsx)(Brush, {
                                id: id,
                                yScale: yScale,
                                interactive: !disableBrushInteraction,
                                brushExtent: brushDomain ?? yScale.domain(),
                                hideHandles: !brushDomain,
                                width: width - axisLabelPaneWidth,
                                height: height,
                                setBrushExtent: onBrushDomainChange
                            })
                        ]
                    })
                ]
            })
        ]
    });
}

;// CONCATENATED MODULE: ./src/features/Liquidity/charts/LiquidityPositionRangeChart/utils.ts


function getCrosshairProps(color, { yCoordinate, xCoordinate }) {
    return {
        position: "absolute",
        left: xCoordinate - 3,
        top: yCoordinate - 3,
        // Center the crosshair vertically on the price line.
        width: 6,
        height: 6,
        borderRadius: "$roundedFull",
        backgroundColor: color
    };
}
function isEffectivelyInfinity(value) {
    return Math.abs(value) >= 1e20 || Math.abs(value) <= 1e-20;
}
function priceToNumber(price, defaultValue) {
    var _price;
    const baseCurrency = (_price = price) === null || _price === void 0 ? void 0 : _price.baseCurrency;
    if (!baseCurrency) {
        return defaultValue;
    }
    const sigFigs = Boolean(baseCurrency.decimals) && baseCurrency.decimals > 0 ? baseCurrency.decimals : 6;
    const numPrice = Number(price.quote(src.CurrencyAmount.fromRawAmount(baseCurrency, Math.pow(10, baseCurrency.decimals))).toSignificant(sigFigs));
    if (isEffectivelyInfinity(numPrice)) {
        return defaultValue;
    }
    return numPrice;
}

// EXTERNAL MODULE: ./src/features/Liquidity/charts/LiquidityRangeInput/hooks.ts + 2 modules
var LiquidityRangeInput_hooks = __webpack_require__(334475);
// EXTERNAL MODULE: ./src/features/Liquidity/charts/usePoolPriceChartData.tsx + 1 modules
var usePoolPriceChartData = __webpack_require__(920135);
// EXTERNAL MODULE: ./src/features/Liquidity/utils/currency.ts
var currency = __webpack_require__(228512);
// EXTERNAL MODULE: ../../packages/v3-sdk/src/index.ts + 45 modules
var v3_sdk_src = __webpack_require__(165535);
;// CONCATENATED MODULE: ./src/features/Liquidity/utils/getPoolIdOrAddressFromCreatePositionInfo.ts




function getPoolIdOrAddressFromCreatePositionInfo({ protocolVersion, poolOrPair, sdkCurrencies }) {
    if (!poolOrPair) {
        return void 0;
    }
    switch(protocolVersion){
        case types_pb/* ProtocolVersion */.Qe.V2:
            {
                if ("liquidityToken" in poolOrPair) {
                    return poolOrPair.liquidityToken.address;
                }
                return void 0;
            }
        case types_pb/* ProtocolVersion */.Qe.V3:
            {
                if ("fee" in poolOrPair && "chainId" in poolOrPair) {
                    return poolOrPair.chainId && sdkCurrencies.TOKEN0 && sdkCurrencies.TOKEN1 ? (0,v3_sdk_src.computePoolAddress)({
                        factoryAddress: src.V3_CORE_FACTORY_ADDRESSES[poolOrPair.chainId],
                        tokenA: sdkCurrencies.TOKEN0.wrapped,
                        tokenB: sdkCurrencies.TOKEN1.wrapped,
                        fee: poolOrPair.fee,
                        chainId: poolOrPair.chainId
                    }) : void 0;
                }
                return void 0;
            }
        case types_pb/* ProtocolVersion */.Qe.V4:
        default:
            {
                if ("poolId" in poolOrPair) {
                    return poolOrPair.poolId;
                }
                return void 0;
            }
    }
}

// EXTERNAL MODULE: ./src/features/Liquidity/utils/priceRangeInfo.ts
var priceRangeInfo = __webpack_require__(991242);
;// CONCATENATED MODULE: ./src/features/Liquidity/charts/LiquidityPositionRangeChart/LiquidityPositionRangeChart.tsx



























const CHART_HEIGHT = 52;
const CHART_WIDTH = 224;
const X_AXIS_HEIGHT = 28;
const Y_AXIS_WIDTH = 60;
const LIQUIDITY_BARS_WIDTH = 120;
const pulseKeyframe = `
  @keyframes pulse {
    0% {
      transform: scale(1);
      opacity: 1;
    }
    100% {
      transform: scale(5);
      opacity: 0;
    }
  }
`;
let LPPriceChartModel = class LPPriceChartModel extends ChartModel/* ChartModel */.BH {
    series;
    rangeBandSeries;
    extendedData;
    positionRangeMin;
    positionRangeMax;
    bandIndicator;
    currentParams;
    constructor(chartDiv, params){
        super(chartDiv, params);
        this.currentParams = params;
        this.series = this.api.addAreaSeries();
        this.series.setData(this.data);
        this.extendedData = LPPriceChartModel.generateExtendedData(this.data, params.disableExtendedTimeScale);
        this.rangeBandSeries = this.api.addLineSeries({
            priceScaleId: "right"
        });
        this.rangeBandSeries.setData(this.extendedData);
        this.rangeBandSeries.applyOptions({
            priceLineVisible: false,
            color: "transparent"
        });
        this.calculatePositionRange(params);
        this.updateOptions(params);
        this.fitContent();
        this.overrideCrosshair(params);
        if (params.onChartReady) {
            params.onChartReady(this);
        }
    }
    updateOptions(params) {
        var _this_rangeBandSeries;
        this.currentParams = params;
        if (this.data !== params.data) {
            var _this_rangeBandSeries1;
            this.data = params.data;
            this.series.setData(this.data);
            this.extendedData = LPPriceChartModel.generateExtendedData(this.data, params.disableExtendedTimeScale);
            this.calculatePositionRange(params);
            (_this_rangeBandSeries1 = this.rangeBandSeries) === null || _this_rangeBandSeries1 === void 0 ? void 0 : _this_rangeBandSeries1.setData(this.extendedData);
            this.fitContent();
            this.overrideCrosshair(params);
        }
        super.updateOptions(params, {
            rightPriceScale: {
                visible: false,
                autoScale: true,
                borderVisible: false,
                minimumWidth: Y_AXIS_WIDTH,
                alignLabels: true
            },
            leftPriceScale: {
                visible: false
            },
            timeScale: {
                visible: params.showXAxis ?? false,
                borderVisible: false,
                tickMarkFormatter: Charts_utils/* formatTickMarks */.Kh
            },
            handleScroll: false,
            handleScale: false,
            localization: {
                priceFormatter: (priceValue)=>{
                    const currentLocale = window.navigator.languages[0];
                    const formatted = (0,localeBased.formatNumber)({
                        input: priceValue,
                        locale: currentLocale
                    });
                    return formatted;
                }
            },
            crosshair: {
                mode: lightweight_charts_production/* CrosshairMode */.rM.Hidden,
                vertLine: {
                    color: "transparent"
                },
                horzLine: {
                    color: "transparent"
                }
            }
        });
        const autoscaleInfoProvider = (original)=>{
            const res = original();
            if (params.minVisiblePrice && params.maxVisiblePrice) {
                return {
                    ...res,
                    priceRange: {
                        minValue: params.minVisiblePrice,
                        maxValue: params.maxVisiblePrice
                    }
                };
            }
            return res;
        };
        const priceLineColor = LPPriceChartModel.getPriceLineColor(params);
        this.series.applyOptions({
            priceLineVisible: true,
            priceLineStyle: lightweight_charts_production/* LineStyle */.TD.SparseDotted,
            priceLineColor: params.currentPriceLineColor ?? priceLineColor,
            lineType: this.data.length < 20 ? lightweight_charts_production/* LineType */.SP.WithSteps : lightweight_charts_production/* LineType */.SP.Curved,
            lineWidth: 2,
            lineColor: priceLineColor,
            topColor: "transparent",
            bottomColor: "transparent",
            autoscaleInfoProvider
        });
        this.series.priceScale().applyOptions({
            scaleMargins: params.priceScaleMargins ?? {
                top: ChartModel/* DEFAULT_TOP_PRICE_SCALE_MARGIN */.Zz,
                bottom: ChartModel/* DEFAULT_BOTTOM_PRICE_SCALE_MARGIN */.J5
            }
        });
        (_this_rangeBandSeries = this.rangeBandSeries) === null || _this_rangeBandSeries === void 0 ? void 0 : _this_rangeBandSeries.applyOptions({
            autoscaleInfoProvider
        });
        requestAnimationFrame(()=>{
            this.resetBoundaryPrices();
        });
    }
    resetBoundaryPrices() {
        var _this_currentParams;
        if ((_this_currentParams = this.currentParams) === null || _this_currentParams === void 0 ? void 0 : _this_currentParams.setBoundaryPrices) {
            const maxPrice = this.series.coordinateToPrice(0);
            const minPrice = this.series.coordinateToPrice(this.currentParams.height);
            this.currentParams.setBoundaryPrices([
                minPrice,
                maxPrice
            ]);
        }
    }
    static getPriceLineColor(params) {
        if (params.color) {
            return params.color;
        }
        switch(params.positionStatus){
            case types_pb/* PositionStatus */.H6.OUT_OF_RANGE:
                return params.colors.statusCritical.val;
            case types_pb/* PositionStatus */.H6.IN_RANGE:
                return params.colors.statusSuccess.val;
            case types_pb/* PositionStatus */.H6.CLOSED:
            default:
                return params.colors.neutral2.val;
        }
    }
    calculatePositionRange(params) {
        this.positionRangeMin = typeof params.positionPriceLower === "number" ? params.positionPriceLower : priceToNumber(params.positionPriceLower, 0);
        this.positionRangeMax = typeof params.positionPriceUpper === "number" ? params.positionPriceUpper : priceToNumber(params.positionPriceUpper, Number.MAX_SAFE_INTEGER);
        if (params.positionPriceLower !== void 0 && params.positionPriceUpper !== void 0) {
            if (!this.bandIndicator) {
                var _this_rangeBandSeries;
                this.bandIndicator = new BandsIndicator({
                    lineColor: (0,utils/* opacify */.j)(40, params.colors.neutral1.val),
                    fillColor: params.colors.surface3.val,
                    lineWidth: 1.5,
                    upperValue: this.positionRangeMax,
                    lowerValue: this.positionRangeMin
                });
                (_this_rangeBandSeries = this.rangeBandSeries) === null || _this_rangeBandSeries === void 0 ? void 0 : _this_rangeBandSeries.attachPrimitive(this.bandIndicator);
            } else {
                this.bandIndicator.updateOptions({
                    lineColor: (0,utils/* opacify */.j)(10, params.colors.neutral1.val),
                    fillColor: params.colors.surface3.val,
                    lineWidth: 1,
                    upperValue: this.positionRangeMax,
                    lowerValue: this.positionRangeMin
                });
                this.bandIndicator.updateAllViews();
            }
        }
    }
    overrideCrosshair(params) {
        const lastDataPoint = this.data[this.data.length - 1];
        if (!lastDataPoint) {
            return;
        }
        requestAnimationFrame(()=>{
            var _params_setCrosshairCoordinates, _params;
            const xCoordinate = this.api.timeScale().timeToCoordinate(lastDataPoint.time);
            const yCoordinate = this.series.priceToCoordinate(lastDataPoint.value);
            (_params_setCrosshairCoordinates = (_params = params).setCrosshairCoordinates) === null || _params_setCrosshairCoordinates === void 0 ? void 0 : _params_setCrosshairCoordinates.call(_params, {
                x: Number(xCoordinate),
                y: Number(yCoordinate)
            });
        });
    }
    static generateExtendedData(data, disableExtendedTimeScale = false) {
        var _data_, _data_1;
        if (disableExtendedTimeScale) {
            return data;
        }
        const lastTime = (_data_ = data[data.length - 1]) === null || _data_ === void 0 ? void 0 : _data_.time;
        if (!lastTime) {
            return data;
        }
        const timeDelta = lastTime - ((_data_1 = data[0]) === null || _data_1 === void 0 ? void 0 : _data_1.time);
        const timeIncrement = timeDelta / data.length;
        if (timeIncrement === 0) {
            return data;
        }
        const newData = cloneReadonly(data);
        const lastData = newData[newData.length - 1];
        for(let i = 1; i <= Math.floor(data.length / 10); i++){
            const time = lastTime + timeIncrement * i;
            newData.push({
                ...lastData,
                time
            });
        }
        return newData;
    }
};
function getLiquidityRangeChartProps({ protocolVersion, sdkCurrencies, priceInverted, interactive, poolOrPair, ticks, pricesAtTicks }) {
    const { baseCurrency, quoteCurrency } = (0,currency/* getBaseAndQuoteCurrencies */.B)(sdkCurrencies, priceInverted);
    if (!baseCurrency || !quoteCurrency || !quoteCurrency.chainId) {
        return void 0;
    }
    const poolAddressOrId = getPoolIdOrAddressFromCreatePositionInfo({
        protocolVersion,
        poolOrPair,
        sdkCurrencies
    });
    const priceOrdering = protocolVersion === types_pb/* ProtocolVersion */.Qe.V2 ? {} : {
        base: sdkCurrencies.TOKEN0,
        priceLower: pricesAtTicks[0],
        priceUpper: pricesAtTicks[1]
    };
    const outOfRange = (0,priceRangeInfo/* isOutOfRange */.ri)({
        poolOrPair,
        lowerTick: ticks[0],
        upperTick: ticks[1]
    });
    return {
        poolAddressOrId,
        version: protocolVersion,
        priceInverted,
        quoteCurrency,
        baseCurrency,
        sdkCurrencies,
        chainId: quoteCurrency.chainId,
        priceOrdering,
        positionStatus: protocolVersion !== types_pb/* ProtocolVersion */.Qe.V2 && outOfRange ? types_pb/* PositionStatus */.H6.OUT_OF_RANGE : types_pb/* PositionStatus */.H6.IN_RANGE,
        interactive
    };
}
function LiquidityPositionRangeChartLoader({ width, height, ...rest }) {
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Shine_web/* Shine */.Z, {
        height: height,
        width: width,
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        alignItems: "center",
        justifyContent: "center",
        ...rest,
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(LoadingPriceCurve, {
            size: {
                width,
                height
            },
            color: "$neutral2"
        })
    });
}
function LiquidityPositionRangeChart({ version, quoteCurrency, baseCurrency, sdkCurrencies, priceInverted, poolAddressOrId, chainId, positionStatus, priceOrdering, duration, width = CHART_WIDTH, height = CHART_HEIGHT, showXAxis, showYAxis = false, interactive, tickSpacing, hook, feeTier, showLiquidityBars, crosshairEnabled, showChartBorder = false }) {
    var _crosshairCoordinates, _priceData_entries_;
    const colors = (0,useSporeColors.useSporeColors)();
    const isV2 = version === types_pb/* ProtocolVersion */.Qe.V2;
    const isV3 = version === types_pb/* ProtocolVersion */.Qe.V3;
    const isV4 = version === types_pb/* ProtocolVersion */.Qe.V4;
    const chainInfo = (0,chains_chainInfo.getChainInfo)(chainId);
    const variables = poolAddressOrId ? {
        addressOrId: poolAddressOrId,
        chain: chainInfo.backendChain.chain,
        duration: duration ?? graphqlApi/* GraphQLApi */.N.HistoryDuration.Month,
        isV4,
        isV3,
        isV2
    } : void 0;
    const priceData = (0,usePoolPriceChartData/* usePoolPriceChartData */.u)({
        variables,
        priceInverted
    });
    const [crosshairCoordinates, setCrosshairCoordinates] = (0,react.useState)();
    const [boundaryPrices, setBoundaryPrices] = (0,react.useState)();
    const chartParams = (0,react.useMemo)(()=>{
        return {
            data: priceData.entries,
            stale: priceData.dataQuality === Charts_utils/* DataQuality */.x1.STALE,
            type: Charts_utils/* PriceChartType */.E4.LINE,
            color: LPPriceChartModel.getPriceLineColor({
                positionStatus,
                colors
            }),
            colors,
            positionPriceLower: isV2 ? 0 : priceOrdering.priceLower,
            positionPriceUpper: isV2 ? Number.MAX_SAFE_INTEGER : priceOrdering.priceUpper,
            height: showLiquidityBars ? height - X_AXIS_HEIGHT : height,
            priceScaleMargins: {
                top: 0,
                bottom: 0
            },
            setCrosshairCoordinates,
            setBoundaryPrices,
            showXAxis,
            showYAxis,
            interactive
        };
    }, [
        priceOrdering.priceLower,
        priceOrdering.priceUpper,
        priceData.entries,
        priceData.dataQuality,
        positionStatus,
        colors,
        isV2,
        height,
        showLiquidityBars,
        showXAxis,
        showYAxis,
        interactive
    ]);
    const { formattedData, isLoading: liquidityDataLoading } = (0,LiquidityRangeInput_hooks/* useDensityChartData */.p)({
        poolId: poolAddressOrId,
        sdkCurrencies,
        version,
        feeAmount: Number(feeTier),
        tickSpacing,
        hooks: hook ?? misc/* ZERO_ADDRESS */.r_,
        skip: !showLiquidityBars
    });
    const sortedFormattedData = (0,react.useMemo)(()=>{
        if (!formattedData) {
            return void 0;
        }
        const uniqueTicksMap = /* @__PURE__ */ new Map();
        formattedData.forEach((entry)=>{
            uniqueTicksMap.set(entry.tick, entry);
        });
        return Array.from(uniqueTicksMap.values()).sort((a, b)=>a.price0 - b.price0);
    }, [
        formattedData
    ]);
    const loading = liquidityDataLoading && priceData.loading && priceData.entries.length === 0;
    const dataUnavailable = priceData.entries.length === 0 && !liquidityDataLoading && !priceData.loading;
    const { ref: frameRef, width: chartWidth } = (0,bundle_esm/* default */.Z)();
    const hasChartWidth = !!chartWidth;
    const shouldRenderChart = !dataUnavailable && hasChartWidth;
    const shouldRenderCrosshair = crosshairEnabled && shouldRenderChart && !priceData.loading && ((_crosshairCoordinates = crosshairCoordinates) === null || _crosshairCoordinates === void 0 ? void 0 : _crosshairCoordinates.y) && crosshairCoordinates.y > 5 && crosshairCoordinates.x;
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(Flex.Flex, {
        ref: frameRef,
        height: height,
        width: width,
        $md: {
            width: "100%"
        },
        overflow: "hidden",
        position: "relative",
        children: [
            loading && chartWidth && !dataUnavailable && /*#__PURE__*/ (0,jsx_runtime.jsx)(LiquidityPositionRangeChartLoader, {
                width: chartWidth - (showLiquidityBars ? Y_AXIS_WIDTH : 0),
                height: height
            }),
            loading && /*#__PURE__*/ (0,jsx_runtime.jsx)(LoadingPriceCurve, {
                size: {
                    width: chartWidth ?? CHART_WIDTH,
                    height
                },
                color: "$neutral2",
                mt: "$spacing8",
                ml: "$spacing4"
            }),
            shouldRenderChart && /*#__PURE__*/ (0,jsx_runtime.jsxs)(Flex.Flex, {
                width: showLiquidityBars ? chartWidth - Y_AXIS_WIDTH + 2 : chartWidth,
                $md: {
                    width: "100%"
                },
                zIndex: zIndexes/* zIndexes */.U.default,
                position: "relative",
                children: [
                    showChartBorder && /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
                        position: "absolute",
                        left: 0,
                        top: 0,
                        width: chartWidth - Y_AXIS_WIDTH,
                        height: height - X_AXIS_HEIGHT,
                        borderRightWidth: 1,
                        borderBottomWidth: 1,
                        borderColor: "$surface3"
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(ChartModel/* Chart */.kL, {
                        Model: LPPriceChartModel,
                        params: chartParams,
                        height: height,
                        disableChartTouchPanning: true
                    })
                ]
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)("style", {
                children: pulseKeyframe
            }),
            shouldRenderCrosshair && /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
                        ...getCrosshairProps(LPPriceChartModel.getPriceLineColor({
                            positionStatus,
                            colors
                        }), {
                            xCoordinate: crosshairCoordinates.x,
                            yCoordinate: crosshairCoordinates.y
                        })
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
                        ...getCrosshairProps(LPPriceChartModel.getPriceLineColor({
                            positionStatus,
                            colors
                        }), {
                            xCoordinate: crosshairCoordinates.x,
                            yCoordinate: crosshairCoordinates.y
                        }),
                        style: {
                            animation: "pulse 1.5s linear infinite"
                        }
                    })
                ]
            }),
            showLiquidityBars && chartWidth && sortedFormattedData && !loading && boundaryPrices && /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
                width: chartWidth,
                height: height - X_AXIS_HEIGHT,
                position: "absolute",
                left: 0,
                top: 0,
                zIndex: zIndexes/* zIndexes */.U.mask,
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(ActiveLiquidityChart, {
                    barColor: colors.surface3.val,
                    data: {
                        series: sortedFormattedData,
                        current: (_priceData_entries_ = priceData.entries[priceData.entries.length - 1]) === null || _priceData_entries_ === void 0 ? void 0 : _priceData_entries_.value,
                        min: boundaryPrices[0],
                        max: boundaryPrices[1]
                    },
                    brushDomain: [
                        priceToNumber(priceOrdering.priceLower, 0),
                        priceToNumber(priceOrdering.priceUpper, Number.MAX_SAFE_INTEGER)
                    ],
                    disableBrush: true,
                    disableRightAxis: !showYAxis,
                    showDiffIndicators: false,
                    dimensions: {
                        width: chartWidth,
                        height: height - X_AXIS_HEIGHT,
                        contentWidth: LIQUIDITY_BARS_WIDTH,
                        axisLabelPaneWidth: Y_AXIS_WIDTH
                    },
                    onBrushDomainChange: ()=>{},
                    quoteCurrency: quoteCurrency,
                    baseCurrency: baseCurrency,
                    isMobile: index_web.isMobileWeb,
                    priceInverted: priceInverted,
                    protocolVersion: version
                })
            }),
            showLiquidityBars && loading && chartWidth && /*#__PURE__*/ (0,jsx_runtime.jsx)(Shine_web/* Shine */.Z, {
                position: "absolute",
                right: Y_AXIS_WIDTH,
                top: 0,
                alignItems: "flex-end",
                height: height - X_AXIS_HEIGHT,
                width: chartWidth - Y_AXIS_WIDTH,
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(HorizontalDensityChart, {
                    color: "$neutral2",
                    size: height - X_AXIS_HEIGHT
                })
            })
        ]
    });
}
function WrappedLiquidityPositionRangeChart(props) {
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(ErrorBoundary/* default */.Z, {
        fallback: ()=>null,
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(LiquidityPositionRangeChart, {
            ...props
        })
    });
}


/***/ }),

/***/ 334475:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {


// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  p: () => (/* binding */ useDensityChartData)
});

// EXTERNAL MODULE: ../../node_modules/@tanstack/react-query/build/modern/useQuery.js
var useQuery = __webpack_require__(493014);
// EXTERNAL MODULE: ../../node_modules/jsbi/dist/jsbi-umd.js
var jsbi_umd = __webpack_require__(660628);
var jsbi_umd_default = /*#__PURE__*/__webpack_require__.n(jsbi_umd);
// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
// EXTERNAL MODULE: ../../packages/utilities/src/reactQuery/cache.ts
var cache = __webpack_require__(685236);
// EXTERNAL MODULE: ../../packages/sdk-core/src/index.ts
var src = __webpack_require__(100760);
// EXTERNAL MODULE: ../../packages/v3-sdk/src/index.ts + 45 modules
var v3_sdk_src = __webpack_require__(165535);
// EXTERNAL MODULE: ../../packages/utilities/src/logger/logger.ts + 1 modules
var logger = __webpack_require__(601332);
;// CONCATENATED MODULE: ./src/features/Liquidity/charts/LiquidityChart/utils/getAmounts.ts



function getAmount0({ tickLower, tickUpper, currentTick, liquidity, currSqrtPriceX96 }) {
    const sqrtRatioAX96 = v3_sdk_src.TickMath.getSqrtRatioAtTick(tickLower);
    const sqrtRatioBX96 = v3_sdk_src.TickMath.getSqrtRatioAtTick(tickUpper);
    let amount0 = jsbi_umd_default().BigInt(0);
    const roundUp = jsbi_umd_default().greaterThan(liquidity, jsbi_umd_default().BigInt(0));
    if (currentTick < tickLower) {
        amount0 = v3_sdk_src.SqrtPriceMath.getAmount0Delta(sqrtRatioAX96, sqrtRatioBX96, liquidity, roundUp);
    } else if (currentTick < tickUpper) {
        amount0 = v3_sdk_src.SqrtPriceMath.getAmount0Delta(currSqrtPriceX96, sqrtRatioBX96, liquidity, roundUp);
    }
    return amount0;
}
function getAmount1({ tickLower, tickUpper, currentTick, liquidity, currSqrtPriceX96 }) {
    const sqrtRatioAX96 = v3_sdk_src.TickMath.getSqrtRatioAtTick(tickLower);
    const sqrtRatioBX96 = v3_sdk_src.TickMath.getSqrtRatioAtTick(tickUpper);
    let amount1 = jsbi_umd_default().BigInt(0);
    const roundUp = jsbi_umd_default().greaterThan(liquidity, jsbi_umd_default().BigInt(0));
    if (currentTick < tickLower) {
        amount1 = jsbi_umd_default().BigInt(0);
    } else if (currentTick < tickUpper) {
        amount1 = v3_sdk_src.SqrtPriceMath.getAmount1Delta(sqrtRatioAX96, currSqrtPriceX96, liquidity, roundUp);
    } else {
        amount1 = v3_sdk_src.SqrtPriceMath.getAmount1Delta(sqrtRatioAX96, sqrtRatioBX96, liquidity, roundUp);
    }
    return amount1;
}

;// CONCATENATED MODULE: ./src/features/Liquidity/charts/LiquidityChart/utils/calculateTokensLocked.ts





function calculateTokensLocked({ token0, token1, tickSpacing, currentTick, nextTick, amount, tick, sqrtPriceX96 }) {
    try {
        const tickLower = tick.tick;
        const tickUpper = Math.min(v3_sdk_src.TickMath.MAX_TICK, nextTick ?? v3_sdk_src.TickMath.MAX_TICK);
        const currSqrtPriceX96 = sqrtPriceX96 ?? v3_sdk_src.TickMath.getSqrtRatioAtTick(currentTick);
        const amount0BigInt = getAmount0({
            tickLower,
            tickUpper,
            currentTick,
            liquidity: amount,
            currSqrtPriceX96
        });
        const amount1BigInt = getAmount1({
            tickLower,
            tickUpper,
            currentTick,
            liquidity: amount,
            currSqrtPriceX96
        });
        const amount0Locked = parseFloat(src.CurrencyAmount.fromRawAmount(token0, amount0BigInt.toString()).toExact());
        const amount1Locked = parseFloat(src.CurrencyAmount.fromRawAmount(token1, amount1BigInt.toString()).toExact());
        return {
            amount0Locked,
            amount1Locked
        };
    } catch (error) {
        logger.logger.error(error, {
            tags: {
                file: "LiquidityChart/utils/calculateTokensLocked.ts",
                function: "calculateTokensLocked"
            },
            extra: {
                token0,
                token1,
                tickSpacing,
                currentTick,
                amount,
                tick
            }
        });
        return {
            amount0Locked: 0,
            amount1Locked: 0
        };
    }
}

// EXTERNAL MODULE: ./src/features/Liquidity/hooks/usePoolTickData.ts + 2 modules
var usePoolTickData = __webpack_require__(64192);
;// CONCATENATED MODULE: ./src/features/Liquidity/charts/LiquidityRangeInput/hooks.ts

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






function useDensityChartData({ poolId, sdkCurrencies, feeAmount, priceInverted, version, chainId, tickSpacing, hooks, skip }) {
    const { isLoading, error, data, activeTick, liquidity, sqrtPriceX96 } = (0,usePoolTickData/* usePoolActiveLiquidity */.K)({
        sdkCurrencies,
        version,
        poolId,
        feeAmount,
        chainId,
        tickSpacing,
        hooks,
        skip
    });
    const fetcher = function() {
        var _ref = _async_to_generator(function*() {
            if (!sdkCurrencies.TOKEN0 || !sdkCurrencies.TOKEN1 || feeAmount === void 0 || !tickSpacing) {
                return null;
            }
            if (!data || activeTick === void 0 || !liquidity) {
                return null;
            }
            const newData = [];
            for(let i = 0; i < data.length; i++){
                var _data_;
                const t = data[i];
                const price0 = priceInverted ? t.sdkPrice.invert().toSignificant(8) : t.sdkPrice.toSignificant(8);
                const { amount0Locked, amount1Locked } = calculateTokensLocked({
                    token0: sdkCurrencies.TOKEN0,
                    token1: sdkCurrencies.TOKEN1,
                    tickSpacing,
                    currentTick: activeTick,
                    nextTick: (_data_ = data[i + 1]) === null || _data_ === void 0 ? void 0 : _data_.tick,
                    amount: jsbi_umd_default().BigInt(t.liquidityActive.toString()),
                    tick: t,
                    sqrtPriceX96
                });
                const chartEntry = {
                    liquidityActive: parseFloat(t.liquidityActive.toString()),
                    liquidityNet: parseFloat(t.liquidityNet.toString()),
                    price0: parseFloat(price0),
                    tick: t.tick,
                    amount0Locked: priceInverted ? amount0Locked : amount1Locked,
                    amount1Locked: priceInverted ? amount1Locked : amount0Locked
                };
                newData.push(chartEntry);
            }
            return newData;
        });
        return function fetcher() {
            return _ref.apply(this, arguments);
        };
    }();
    const { data: formattedData } = (0,useQuery/* useQuery */.a)({
        queryKey: [
            cache.ReactQueryCacheKey.DensityChartData,
            poolId,
            sdkCurrencies.TOKEN0,
            sdkCurrencies.TOKEN1,
            feeAmount,
            priceInverted,
            version,
            chainId,
            tickSpacing,
            data
        ],
        queryFn: fetcher
    });
    return (0,react.useMemo)(()=>{
        return {
            isLoading: isLoading || Boolean(data) && !formattedData,
            error,
            formattedData: isLoading || !formattedData ? void 0 : formattedData
        };
    }, [
        data,
        error,
        formattedData,
        isLoading
    ]);
}


/***/ }),

/***/ 920135:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {


// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  u: () => (/* binding */ usePoolPriceChartData)
});

// EXTERNAL MODULE: ./src/graphql/poolChartQueryConstants.ts
var poolChartQueryConstants = __webpack_require__(213310);
// EXTERNAL MODULE: ./src/graphql/data/graphqlApi.ts
var graphqlApi = __webpack_require__(134348);
// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
;// CONCATENATED MODULE: ./src/utils/hashKey.ts

function hashKey(value) {
    try {
        return JSON.stringify(value);
    } catch  {
        return String(value);
    }
}

// EXTERNAL MODULE: ./src/components/Charts/utils.tsx
var utils = __webpack_require__(712143);
// EXTERNAL MODULE: ./src/utils/prices.ts
var prices = __webpack_require__(768010);
;// CONCATENATED MODULE: ./src/features/Liquidity/charts/usePoolPriceChartData.tsx







function usePoolPriceChartData({ variables, priceInverted }) {
    var _variables, _variables1, _data, _data1, _data2;
    const addressOrId = (_variables = variables) === null || _variables === void 0 ? void 0 : _variables.addressOrId;
    const isV4 = Boolean((_variables1 = variables) === null || _variables1 === void 0 ? void 0 : _variables1.isV4);
    const { data, loading } = graphqlApi/* GraphQLApi */.N.usePoolPriceHistoryQuery({
        variables: addressOrId && variables ? {
            poolId: isV4 ? addressOrId : poolChartQueryConstants/* GRAPHQL_POOL_CHART_DUMMY_POOL_ID */.E,
            poolAddress: isV4 ? poolChartQueryConstants/* GRAPHQL_POOL_CHART_DUMMY_ETHEREUM_ADDRESS */.I : addressOrId,
            chain: variables.chain,
            duration: variables.duration,
            isV4: variables.isV4,
            isV3: variables.isV3,
            isV2: variables.isV2
        } : void 0,
        skip: !addressOrId
    });
    return (0,react.useMemo)(()=>{
        var _data, _data1, _data2, _priceHistory;
        const { priceHistory } = ((_data = data) === null || _data === void 0 ? void 0 : _data.v2Pair) ?? ((_data1 = data) === null || _data1 === void 0 ? void 0 : _data1.v3Pool) ?? ((_data2 = data) === null || _data2 === void 0 ? void 0 : _data2.v4Pool) ?? {};
        const entries = ((_priceHistory = priceHistory) === null || _priceHistory === void 0 ? void 0 : _priceHistory.filter((price)=>Boolean(price)).map((price)=>{
            const value = priceInverted ? price.token0Price : price.token1Price;
            return {
                time: price.timestamp,
                value,
                open: value,
                high: value,
                low: value,
                close: value
            };
        })) ?? [];
        const filteredEntries = (0,prices/* removeOutliers */.$P)(entries);
        const dataQuality = loading || !priceHistory || !priceHistory.length ? utils/* DataQuality */.x1.INVALID : utils/* DataQuality */.x1.VALID;
        const dataHash = hashKey(filteredEntries);
        return {
            chartType: utils/* ChartType */.oX.PRICE,
            entries: filteredEntries,
            loading,
            dataQuality,
            dataHash
        };
    }, [
        (_data = data) === null || _data === void 0 ? void 0 : _data.v2Pair,
        (_data1 = data) === null || _data1 === void 0 ? void 0 : _data1.v3Pool,
        (_data2 = data) === null || _data2 === void 0 ? void 0 : _data2.v4Pool,
        loading,
        priceInverted
    ]);
}


/***/ }),

/***/ 64192:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {


// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  z: () => (/* binding */ useAllPoolTicks),
  K: () => (/* binding */ usePoolActiveLiquidity)
});

// EXTERNAL MODULE: ../../node_modules/@uniswap/client-pools/dist/pools/v1/types_pb.js
var types_pb = __webpack_require__(630699);
// EXTERNAL MODULE: ../../packages/sdk-core/src/index.ts
var src = __webpack_require__(100760);
// EXTERNAL MODULE: ../../packages/v3-sdk/src/index.ts + 45 modules
var v3_sdk_src = __webpack_require__(165535);
// EXTERNAL MODULE: ../../packages/v4-sdk/dist/v4-sdk.esm.js
var v4_sdk_esm = __webpack_require__(792163);
// EXTERNAL MODULE: ./src/constants/misc.ts
var misc = __webpack_require__(377503);
;// CONCATENATED MODULE: ./src/graphql/data/AllV3TicksQuery.ts


function getPoolTicksFromAllTicksQueryData(version, data) {
    if (!data) {
        return [];
    }
    if (version === types_pb/* ProtocolVersion */.Qe.V3 && "v3Pool" in data) {
        var _data_v3Pool;
        return ((_data_v3Pool = data.v3Pool) === null || _data_v3Pool === void 0 ? void 0 : _data_v3Pool.ticks) ?? [];
    }
    if (version === types_pb/* ProtocolVersion */.Qe.V4 && "v4Pool" in data) {
        var _data_v4Pool;
        return ((_data_v4Pool = data.v4Pool) === null || _data_v4Pool === void 0 ? void 0 : _data_v4Pool.ticks) ?? [];
    }
    return [];
}

// EXTERNAL MODULE: ../../node_modules/jsbi/dist/jsbi-umd.js
var jsbi_umd = __webpack_require__(660628);
var jsbi_umd_default = /*#__PURE__*/__webpack_require__.n(jsbi_umd);
// EXTERNAL MODULE: ../../node_modules/ms/index.js
var ms = __webpack_require__(510936);
var ms_default = /*#__PURE__*/__webpack_require__.n(ms);
// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/utils.tsx
var utils = __webpack_require__(847291);
// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
// EXTERNAL MODULE: ./src/state/multichain/useMultichainContext.tsx
var useMultichainContext = __webpack_require__(256896);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.ts
var types_and_hooks = __webpack_require__(58175);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/rest/getPools.ts + 1 modules
var getPools = __webpack_require__(571543);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/hooks/useEnabledChains.ts + 1 modules
var useEnabledChains = __webpack_require__(974077);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/hooks/useSupportedChainId.ts
var useSupportedChainId = __webpack_require__(432623);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/types.ts
var types = __webpack_require__(468799);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/utils.ts
var chains_utils = __webpack_require__(872765);
// EXTERNAL MODULE: ../../packages/utilities/src/logger/logger.ts + 1 modules
var logger = __webpack_require__(601332);
// EXTERNAL MODULE: ./src/utils/poolLiquidityChartMath.ts
var poolLiquidityChartMath = __webpack_require__(347038);
;// CONCATENATED MODULE: ./src/features/Liquidity/utils/computeSurroundingTicks.ts





const PRICE_FIXED_DIGITS = 8;
const ZERO_LIQ = jsbi_umd_default().BigInt(0);
function clampLiquidityActiveNonNegative(liq) {
    return jsbi_umd_default().lessThan(liq, ZERO_LIQ) ? ZERO_LIQ : liq;
}
function computeSurroundingTicks({ token0, token1, activeTickProcessed, sortedTickData, pivot, ascending, version }) {
    let previousTickProcessed = {
        ...activeTickProcessed,
        liquidityActive: clampLiquidityActiveNonNegative(activeTickProcessed.liquidityActive)
    };
    if (version === types_pb/* ProtocolVersion */.Qe.V3 && (token0.isNative || token1.isNative)) {
        return [];
    }
    let processedTicks = [];
    for(let i = pivot + (ascending ? 1 : -1); ascending ? i < sortedTickData.length : i >= 0; ascending ? i++ : i--){
        var _sortedTickData_i, _sortedTickData_i1;
        const tick = Number((_sortedTickData_i = sortedTickData[i]) === null || _sortedTickData_i === void 0 ? void 0 : _sortedTickData_i.tick);
        const sdkPrice = version === types_pb/* ProtocolVersion */.Qe.V3 ? (0,v3_sdk_src.tickToPrice)(token0, token1, tick) : (0,v4_sdk_esm.tickToPrice)(token0, token1, tick);
        const currentTickProcessed = {
            liquidityActive: previousTickProcessed.liquidityActive,
            tick,
            liquidityNet: jsbi_umd_default().BigInt(((_sortedTickData_i1 = sortedTickData[i]) === null || _sortedTickData_i1 === void 0 ? void 0 : _sortedTickData_i1.liquidityNet) ?? ""),
            price0: sdkPrice.toFixed(PRICE_FIXED_DIGITS),
            sdkPrice
        };
        if (ascending) {
            var _sortedTickData_i2;
            currentTickProcessed.liquidityActive = clampLiquidityActiveNonNegative(jsbi_umd_default().add(previousTickProcessed.liquidityActive, jsbi_umd_default().BigInt(((_sortedTickData_i2 = sortedTickData[i]) === null || _sortedTickData_i2 === void 0 ? void 0 : _sortedTickData_i2.liquidityNet) ?? 0)));
        } else if (jsbi_umd_default().notEqual(previousTickProcessed.liquidityNet, jsbi_umd_default().BigInt(0))) {
            currentTickProcessed.liquidityActive = clampLiquidityActiveNonNegative(jsbi_umd_default().subtract(previousTickProcessed.liquidityActive, previousTickProcessed.liquidityNet));
        }
        processedTicks.push(currentTickProcessed);
        previousTickProcessed = currentTickProcessed;
    }
    if (!ascending) {
        processedTicks = processedTicks.reverse();
    }
    return processedTicks;
}

;// CONCATENATED MODULE: ./src/features/Liquidity/hooks/usePoolTickData.ts





















const usePoolTickData_PRICE_FIXED_DIGITS = 8;
const MAX_TICK_FETCH_VALUE = 1e3;
function normalizeTickSpacing(tickSpacing) {
    return tickSpacing ? tickSpacing : void 0;
}
function usePaginatedTickQuery(poolId, version, skip = 0, chainId) {
    var _poolId;
    const { defaultChainId } = (0,useEnabledChains.useEnabledChains)();
    const supportedChainId = (0,useSupportedChainId.useSupportedChainId)(chainId);
    const v3Result = (0,types_and_hooks.useAllV3TicksQuery)({
        variables: {
            address: ((_poolId = poolId) === null || _poolId === void 0 ? void 0 : _poolId.toLowerCase()) ?? "",
            chain: (0,chains_utils.toGraphQLChain)(supportedChainId ?? defaultChainId),
            skip,
            first: MAX_TICK_FETCH_VALUE
        },
        skip: !poolId || version !== types_pb/* ProtocolVersion */.Qe.V3,
        pollInterval: ms_default()(`30s`)
    });
    const v4Result = (0,types_and_hooks.useAllV4TicksQuery)({
        variables: {
            poolId: poolId ?? "",
            chain: (0,chains_utils.toGraphQLChain)(supportedChainId ?? defaultChainId),
            skip,
            first: MAX_TICK_FETCH_VALUE
        },
        skip: !poolId || version !== types_pb/* ProtocolVersion */.Qe.V4,
        pollInterval: ms_default()(`30s`)
    });
    return (0,react.useMemo)(()=>{
        if (version === types_pb/* ProtocolVersion */.Qe.V3) {
            return v3Result;
        }
        if (version === types_pb/* ProtocolVersion */.Qe.V4) {
            return v4Result;
        }
        return {
            data: void 0,
            error: new Error("Invalid version"),
            loading: false
        };
    }, [
        v3Result,
        v4Result,
        version
    ]);
}
function useAllPoolTicks({ sdkCurrencies, feeAmount, chainId, version, tickSpacing, hooks, precalculatedPoolId }) {
    const [skipNumber, setSkipNumber] = (0,react.useState)(0);
    const [pagesBySkip, setPagesBySkip] = (0,react.useState)({});
    const poolId = (0,react.useMemo)(()=>{
        if (precalculatedPoolId) {
            return precalculatedPoolId;
        }
        const { TOKEN0, TOKEN1 } = sdkCurrencies;
        const v3PoolAddress = TOKEN0 && TOKEN1 && feeAmount && version === types_pb/* ProtocolVersion */.Qe.V3 ? v3_sdk_src.Pool.getAddress(TOKEN0.wrapped, TOKEN1.wrapped, feeAmount, void 0, src.V3_CORE_FACTORY_ADDRESSES[chainId]) : void 0;
        const v4PoolId = version === types_pb/* ProtocolVersion */.Qe.V4 && TOKEN0 && TOKEN1 && feeAmount && tickSpacing && hooks ? v4_sdk_esm.Pool.getPoolId(TOKEN0, TOKEN1, feeAmount, tickSpacing, hooks) : void 0;
        return version === types_pb/* ProtocolVersion */.Qe.V3 ? v3PoolAddress : v4PoolId;
    }, [
        chainId,
        sdkCurrencies,
        feeAmount,
        hooks,
        precalculatedPoolId,
        tickSpacing,
        version
    ]);
    const { data, error, loading: isLoading } = usePaginatedTickQuery(poolId, version, skipNumber, chainId);
    const ticks = getPoolTicksFromAllTicksQueryData(version, data);
    (0,react.useEffect)(()=>{
        if (ticks.length) {
            setPagesBySkip((prev)=>prev[skipNumber] === ticks ? prev : {
                    ...prev,
                    [skipNumber]: ticks
                });
            if (ticks.length === MAX_TICK_FETCH_VALUE) {
                setSkipNumber((prevSkip)=>prevSkip + MAX_TICK_FETCH_VALUE);
            }
        }
    }, [
        ticks,
        skipNumber
    ]);
    const tickData = (0,react.useMemo)(()=>{
        return Object.keys(pagesBySkip).map(Number).sort((a, b)=>a - b).flatMap((pageSkip)=>pagesBySkip[pageSkip] ?? []);
    }, [
        pagesBySkip
    ]);
    return {
        isLoading: isLoading || ticks.length === MAX_TICK_FETCH_VALUE,
        error,
        ticks: tickData
    };
}
function usePoolActiveLiquidity({ sdkCurrencies, feeAmount, chainId, version, tickSpacing, hooks, poolId, skip, /** When set (e.g. PDP ChartSection), skips a second ListPools request and uses this result. */ sharedPoolsQuery }) {
    var _poolData, _pool, _pool1, _pool2, _pool3;
    const multichainContext = (0,useMultichainContext/* useMultichainContext */.m)();
    const defaultChainId = multichainContext.chainId ?? types.UniverseChainId.Mainnet;
    const poolsQueryEnabled = Boolean((0,utils/* poolEnabledProtocolVersion */.vS)(version) && sdkCurrencies.TOKEN0 && sdkCurrencies.TOKEN1 && !skip);
    const listPoolsInput = {
        fee: feeAmount,
        chainId: chainId ?? defaultChainId,
        protocolVersions: [
            version
        ],
        token0: (0,utils/* getCurrencyAddressWithWrap */.I3)(sdkCurrencies.TOKEN0 ?? void 0, version),
        token1: (0,utils/* getCurrencyAddressWithWrap */.I3)(sdkCurrencies.TOKEN1 ?? void 0, version),
        hooks: hooks ?? misc/* ZERO_ADDRESS */.r_
    };
    const internalPoolsQuery = (0,getPools/* useGetPoolsByTokens */.k)(listPoolsInput, poolsQueryEnabled && sharedPoolsQuery === void 0);
    const poolsQueryResult = sharedPoolsQuery ?? internalPoolsQuery;
    const { data: poolData, isLoading: poolIsLoading } = poolsQueryResult;
    const pool = ((_poolData = poolData) === null || _poolData === void 0 ? void 0 : _poolData.pools) && poolData.pools.length > 0 ? poolData.pools[0] : void 0;
    const liquidity = (_pool = pool) === null || _pool === void 0 ? void 0 : _pool.liquidity;
    const sqrtPriceX96 = (_pool1 = pool) === null || _pool1 === void 0 ? void 0 : _pool1.sqrtPriceX96;
    const tickSpacingWithFallback = normalizeTickSpacing(tickSpacing) ?? normalizeTickSpacing((_pool2 = pool) === null || _pool2 === void 0 ? void 0 : _pool2.tickSpacing) ?? (feeAmount === void 0 ? void 0 : v3_sdk_src.TICK_SPACINGS[feeAmount]);
    const currentTick = (_pool3 = pool) === null || _pool3 === void 0 ? void 0 : _pool3.tick;
    const activeTick = (0,react.useMemo)(()=>(0,poolLiquidityChartMath/* getActiveTick */.YV)(currentTick, feeAmount, tickSpacingWithFallback), [
        currentTick,
        feeAmount,
        tickSpacingWithFallback
    ]);
    const { isLoading, error, ticks } = useAllPoolTicks({
        sdkCurrencies,
        feeAmount,
        precalculatedPoolId: poolId,
        chainId: chainId ?? defaultChainId,
        version,
        tickSpacing: tickSpacingWithFallback,
        hooks
    });
    return (0,react.useMemo)(()=>{
        var _ticksCompact_pivot, _ticksCompact_pivot1;
        const token0 = sdkCurrencies.TOKEN0;
        const token1 = sdkCurrencies.TOKEN1;
        if (!token0 || !token1 || activeTick === void 0 || !pool || !ticks || ticks.length === 0 || isLoading) {
            return {
                isLoading: isLoading || poolIsLoading,
                error,
                activeTick,
                tickSpacing: tickSpacingWithFallback,
                data: void 0
            };
        }
        const ticksCompact = ticks.filter((tick)=>tick != null);
        if (ticksCompact.length === 0) {
            return {
                isLoading: isLoading || poolIsLoading,
                error,
                activeTick,
                tickSpacing: tickSpacingWithFallback,
                data: void 0
            };
        }
        const sdkToken0 = version === types_pb/* ProtocolVersion */.Qe.V3 ? token0.wrapped : token0;
        const sdkToken1 = version === types_pb/* ProtocolVersion */.Qe.V3 ? token1.wrapped : token1;
        const pivot = (0,poolLiquidityChartMath/* findLiquidityTicksPivotIndex */.CF)(ticksCompact, activeTick);
        if (pivot < 0) {
            (0,logger.getLogger)().debug("usePoolTickData", "usePoolActiveLiquidity", "TickData pivot not found", {
                token0: sdkToken0.isToken ? sdkToken0.address : misc/* ZERO_ADDRESS */.r_,
                token1: sdkToken1.isToken ? sdkToken1.address : misc/* ZERO_ADDRESS */.r_,
                chainId: sdkToken0.chainId
            });
            return {
                isLoading,
                error,
                activeTick,
                tickSpacing: tickSpacingWithFallback,
                data: void 0
            };
        }
        let sdkPrice;
        try {
            sdkPrice = version === types_pb/* ProtocolVersion */.Qe.V3 ? (0,v3_sdk_src.tickToPrice)(sdkToken0, sdkToken1, activeTick) : (0,v4_sdk_esm.tickToPrice)(sdkToken0, sdkToken1, activeTick);
        } catch (e) {
            (0,logger.getLogger)().debug("usePoolTickData", "usePoolActiveLiquidity", "Error getting price", {
                error: e,
                token0: sdkToken0.isToken ? sdkToken0.address : misc/* ZERO_ADDRESS */.r_,
                token1: sdkToken1.isToken ? sdkToken1.address : misc/* ZERO_ADDRESS */.r_,
                chainId: sdkToken0.chainId
            });
            return {
                isLoading,
                error,
                activeTick,
                tickSpacing: tickSpacingWithFallback,
                data: void 0
            };
        }
        const activeTickProcessed = {
            liquidityActive: clampLiquidityActiveNonNegative(jsbi_umd_default().BigInt(pool.liquidity ?? 0)),
            tick: activeTick,
            // Only the pivot tick itself carries net liquidity at the active tick.
            liquidityNet: Number((_ticksCompact_pivot = ticksCompact[pivot]) === null || _ticksCompact_pivot === void 0 ? void 0 : _ticksCompact_pivot.tick) === activeTick ? jsbi_umd_default().BigInt(((_ticksCompact_pivot1 = ticksCompact[pivot]) === null || _ticksCompact_pivot1 === void 0 ? void 0 : _ticksCompact_pivot1.liquidityNet) ?? 0) : jsbi_umd_default().BigInt(0),
            price0: sdkPrice.toFixed(usePoolTickData_PRICE_FIXED_DIGITS),
            sdkPrice
        };
        const subsequentTicks = computeSurroundingTicks({
            token0: sdkToken0,
            token1: sdkToken1,
            activeTickProcessed,
            sortedTickData: ticksCompact,
            pivot,
            ascending: true,
            version
        });
        const previousTicks = computeSurroundingTicks({
            token0: sdkToken0,
            token1: sdkToken1,
            activeTickProcessed,
            sortedTickData: ticksCompact,
            pivot,
            ascending: false,
            version
        });
        const ticksProcessed = previousTicks.concat(activeTickProcessed).concat(subsequentTicks);
        return {
            isLoading,
            error,
            currentTick,
            activeTick,
            liquidity: jsbi_umd_default().BigInt(liquidity ?? 0),
            sqrtPriceX96: jsbi_umd_default().BigInt(sqrtPriceX96 ?? 0),
            tickSpacing: tickSpacingWithFallback,
            data: ticksProcessed
        };
    }, [
        sdkCurrencies,
        activeTick,
        pool,
        ticks,
        isLoading,
        version,
        error,
        currentTick,
        liquidity,
        sqrtPriceX96,
        tickSpacingWithFallback,
        poolIsLoading
    ]);
}


/***/ }),

/***/ 228512:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   B: () => (/* binding */ getBaseAndQuoteCurrencies),
/* harmony export */   C: () => (/* binding */ getCurrencyForProtocol)
/* harmony export */ });
/* harmony import */ var _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(630699);
/* harmony import */ var uniswap_src_constants_tokens__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(167759);
/* harmony import */ var uniswap_src_utils_currencyId__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(119547);




function getCurrencyForProtocol(currency, protocolVersion) {
    if (!currency) {
        return void 0;
    }
    if (protocolVersion === _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_0__/* .ProtocolVersion */ .Qe.V4) {
        const wrappedNative = uniswap_src_constants_tokens__WEBPACK_IMPORTED_MODULE_1__.WRAPPED_NATIVE_CURRENCY[currency.chainId];
        if ((0,uniswap_src_utils_currencyId__WEBPACK_IMPORTED_MODULE_2__.areCurrenciesEqual)(wrappedNative, currency)) {
            return (0,uniswap_src_constants_tokens__WEBPACK_IMPORTED_MODULE_1__.nativeOnChain)(currency.chainId);
        }
        return currency;
    }
    if (currency.isToken) {
        return currency;
    }
    return currency.wrapped;
}
function getBaseAndQuoteCurrencies(sortedCurrencies, inverted) {
    return inverted ? {
        baseCurrency: sortedCurrencies.TOKEN1,
        quoteCurrency: sortedCurrencies.TOKEN0
    } : {
        baseCurrency: sortedCurrencies.TOKEN0,
        quoteCurrency: sortedCurrencies.TOKEN1
    };
}


/***/ }),

/***/ 592507:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   Ll: () => (/* binding */ getTickToPrice),
/* harmony export */   Mt: () => (/* binding */ getDisplayPriceFromTick),
/* harmony export */   id: () => (/* binding */ getV4TickToPrice)
/* harmony export */ });
/* harmony import */ var _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(630699);
/* harmony import */ var _uniswap_v3_sdk__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(165535);
/* harmony import */ var _uniswap_v4_sdk__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(792163);




function asV3TickTokens(baseCurrency, quoteCurrency) {
    var _baseToken, _quoteToken;
    const baseToken = baseCurrency.wrapped;
    const quoteToken = quoteCurrency.wrapped;
    if (!((_baseToken = baseToken) === null || _baseToken === void 0 ? void 0 : _baseToken.isToken) || !((_quoteToken = quoteToken) === null || _quoteToken === void 0 ? void 0 : _quoteToken.isToken) || typeof baseToken.sortsBefore !== "function" || typeof quoteToken.sortsBefore !== "function") {
        return void 0;
    }
    return {
        baseToken,
        quoteToken
    };
}
function getDisplayPriceFromTick({ tick, baseCurrency, quoteCurrency, priceInverted, protocolVersion }) {
    if (tick === void 0 || !baseCurrency || !quoteCurrency) {
        return void 0;
    }
    const canonicalTick = priceInverted ? -tick : tick;
    let price;
    try {
        if (protocolVersion === _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_0__/* .ProtocolVersion */ .Qe.V3) {
            const tokens = asV3TickTokens(baseCurrency, quoteCurrency);
            if (!tokens) {
                return void 0;
            }
            price = (0,_uniswap_v3_sdk__WEBPACK_IMPORTED_MODULE_1__.tickToPrice)(tokens.baseToken, tokens.quoteToken, canonicalTick);
        } else {
            price = (0,_uniswap_v4_sdk__WEBPACK_IMPORTED_MODULE_2__.tickToPrice)(baseCurrency, quoteCurrency, canonicalTick);
        }
    } catch  {
        return void 0;
    }
    return Number(price.toSignificant(8));
}
function getTickToPrice({ baseToken, quoteToken, tick }) {
    if (!baseToken || !quoteToken || typeof tick !== "number") {
        return void 0;
    }
    const tokens = asV3TickTokens(baseToken, quoteToken);
    if (!tokens) {
        return void 0;
    }
    try {
        return (0,_uniswap_v3_sdk__WEBPACK_IMPORTED_MODULE_1__.tickToPrice)(tokens.baseToken, tokens.quoteToken, tick);
    } catch  {
        return void 0;
    }
}
function getV4TickToPrice({ baseCurrency, quoteCurrency, tick }) {
    if (!baseCurrency || !quoteCurrency || typeof tick !== "number") {
        return void 0;
    }
    try {
        return (0,_uniswap_v4_sdk__WEBPACK_IMPORTED_MODULE_2__.tickToPrice)(baseCurrency, quoteCurrency, tick);
    } catch  {
        return void 0;
    }
}


/***/ }),

/***/ 991242:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   Dm: () => (/* binding */ tryParseV4Tick),
/* harmony export */   Ur: () => (/* binding */ getTicksAtLimit),
/* harmony export */   ri: () => (/* binding */ isOutOfRange)
/* harmony export */ });
/* harmony import */ var _uniswap_v3_sdk__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(165535);
/* harmony import */ var jsbi__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(660628);
/* harmony import */ var jsbi__WEBPACK_IMPORTED_MODULE_1___default = /*#__PURE__*/__webpack_require__.n(jsbi__WEBPACK_IMPORTED_MODULE_1__);
/* harmony import */ var state_mint_v3_utils__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(172754);




function getTicksAtLimit({ lowerTick, upperTick, tickSpacing, fullRange }) {
    if (fullRange || !tickSpacing) {
        return [
            true,
            true
        ];
    }
    const minTick = (0,_uniswap_v3_sdk__WEBPACK_IMPORTED_MODULE_0__.nearestUsableTick)(_uniswap_v3_sdk__WEBPACK_IMPORTED_MODULE_0__.TickMath.MIN_TICK, tickSpacing);
    const maxTick = (0,_uniswap_v3_sdk__WEBPACK_IMPORTED_MODULE_0__.nearestUsableTick)(_uniswap_v3_sdk__WEBPACK_IMPORTED_MODULE_0__.TickMath.MAX_TICK, tickSpacing);
    return [
        lowerTick === minTick,
        upperTick === maxTick
    ];
}
function tryParseV4Tick({ baseToken, quoteToken, value, tickSpacing }) {
    if (!baseToken || !quoteToken || !value || !tickSpacing) {
        return void 0;
    }
    const price = (0,state_mint_v3_utils__WEBPACK_IMPORTED_MODULE_2__/* .tryParsePrice */ .U)(baseToken, quoteToken, value);
    if (!price) {
        return void 0;
    }
    let tick;
    const sqrtRatioX96 = (0,_uniswap_v3_sdk__WEBPACK_IMPORTED_MODULE_0__.encodeSqrtRatioX96)(price.numerator, price.denominator);
    if (jsbi__WEBPACK_IMPORTED_MODULE_1___default().greaterThanOrEqual(sqrtRatioX96, _uniswap_v3_sdk__WEBPACK_IMPORTED_MODULE_0__.TickMath.MAX_SQRT_RATIO)) {
        tick = _uniswap_v3_sdk__WEBPACK_IMPORTED_MODULE_0__.TickMath.MAX_TICK;
    } else if (jsbi__WEBPACK_IMPORTED_MODULE_1___default().lessThanOrEqual(sqrtRatioX96, _uniswap_v3_sdk__WEBPACK_IMPORTED_MODULE_0__.TickMath.MIN_SQRT_RATIO)) {
        tick = _uniswap_v3_sdk__WEBPACK_IMPORTED_MODULE_0__.TickMath.MIN_TICK;
    } else {
        tick = _uniswap_v3_sdk__WEBPACK_IMPORTED_MODULE_0__.TickMath.getTickAtSqrtRatio(sqrtRatioX96);
    }
    return (0,_uniswap_v3_sdk__WEBPACK_IMPORTED_MODULE_0__.nearestUsableTick)(tick, tickSpacing);
}
function isInvalidRange(lowerTick, upperTick) {
    return Boolean(typeof lowerTick === "number" && typeof upperTick === "number" && lowerTick >= upperTick);
}
function isOutOfRange({ poolOrPair, lowerTick, upperTick }) {
    const currentTick = poolOrPair && "tickCurrent" in poolOrPair ? poolOrPair.tickCurrent : void 0;
    if (isInvalidRange(lowerTick, upperTick) || typeof currentTick !== "number" || typeof lowerTick !== "number" || typeof upperTick !== "number") {
        return false;
    }
    return currentTick < lowerTick || currentTick > upperTick;
}


/***/ }),

/***/ 134348:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   N: () => (/* binding */ GraphQLApi)
/* harmony export */ });
/* harmony import */ var uniswap_src_data_graphql_uniswap_data_api_generated_types_and_hooks__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(58175);


const GraphQLApi = {
    Chain: uniswap_src_data_graphql_uniswap_data_api_generated_types_and_hooks__WEBPACK_IMPORTED_MODULE_0__.Chain,
    HistoryDuration: uniswap_src_data_graphql_uniswap_data_api_generated_types_and_hooks__WEBPACK_IMPORTED_MODULE_0__.HistoryDuration,
    useAllV3TicksQuery: uniswap_src_data_graphql_uniswap_data_api_generated_types_and_hooks__WEBPACK_IMPORTED_MODULE_0__.useAllV3TicksQuery,
    useAllV4TicksQuery: uniswap_src_data_graphql_uniswap_data_api_generated_types_and_hooks__WEBPACK_IMPORTED_MODULE_0__.useAllV4TicksQuery,
    usePoolPriceHistoryQuery: uniswap_src_data_graphql_uniswap_data_api_generated_types_and_hooks__WEBPACK_IMPORTED_MODULE_0__.usePoolPriceHistoryQuery
};


/***/ }),

/***/ 213310:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   E: () => (/* binding */ GRAPHQL_POOL_CHART_DUMMY_POOL_ID),
/* harmony export */   I: () => (/* binding */ GRAPHQL_POOL_CHART_DUMMY_ETHEREUM_ADDRESS)
/* harmony export */ });

const GRAPHQL_POOL_CHART_DUMMY_ETHEREUM_ADDRESS = "0x0000000000000000000000000000000000000000";
const GRAPHQL_POOL_CHART_DUMMY_POOL_ID = "0";


/***/ }),

/***/ 789192:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   L: () => (/* binding */ formatPriceWithSubscript)
/* harmony export */ });
/* harmony import */ var utilities_src_format_types__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(670070);


function formatPriceWithSubscript({ price, formatNumberOrString, numberType = utilities_src_format_types__WEBPACK_IMPORTED_MODULE_0__.NumberType.TokenNonTx }) {
    return formatNumberOrString({
        value: price,
        type: numberType
    });
}


/***/ }),

/***/ 250905:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   X: () => (/* binding */ isV4UnsupportedChain)
/* harmony export */ });
/* harmony import */ var uniswap_src_features_chains_chainInfo__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(136859);


function isV4UnsupportedChain(chainId) {
    if (!chainId) {
        return false;
    }
    return !(0,uniswap_src_features_chains_chainInfo__WEBPACK_IMPORTED_MODULE_0__.getChainInfo)(chainId).supportsV4;
}


/***/ }),

/***/ 347038:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   Bf: () => (/* binding */ resolveChartTickSpacing),
/* harmony export */   CF: () => (/* binding */ findLiquidityTicksPivotIndex),
/* harmony export */   YV: () => (/* binding */ getActiveTick),
/* harmony export */   no: () => (/* binding */ filterPlottableLiquidityBars)
/* harmony export */ });
/* unused harmony export isPlottablePoolLiquidityValue */
/* harmony import */ var _laotl5342_v3_sdk__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(165535);


function toFiniteTick(tick) {
    if (tick == null) {
        return void 0;
    }
    const n = typeof tick === "string" ? Number(tick) : tick;
    return Number.isFinite(n) ? n : void 0;
}
function getActiveTick(tickCurrent, feeAmount, tickSpacing) {
    if (tickCurrent == null || !Number.isFinite(tickCurrent) || feeAmount == null || !Number.isFinite(feeAmount) || tickSpacing == null || !Number.isFinite(tickSpacing) || tickSpacing === 0) {
        return void 0;
    }
    return Math.floor(tickCurrent / tickSpacing) * tickSpacing;
}
function findLiquidityTicksPivotIndex(ticks, activeTick) {
    const idx = ticks.findIndex((tickData)=>{
        var _tickData;
        const t = toFiniteTick((_tickData = tickData) === null || _tickData === void 0 ? void 0 : _tickData.tick);
        return t !== void 0 && t > activeTick;
    });
    return idx - 1;
}
function resolveChartTickSpacing(feeTier, poolTickSpacing) {
    if (poolTickSpacing != null && Number.isFinite(poolTickSpacing) && poolTickSpacing > 0) {
        return poolTickSpacing;
    }
    return _laotl5342_v3_sdk__WEBPACK_IMPORTED_MODULE_0__.TICK_SPACINGS[feeTier];
}
function isPlottablePoolLiquidityValue(liquidity) {
    return Number.isFinite(liquidity) && liquidity > 0;
}
function filterPlottableLiquidityBars(rows) {
    return rows.filter((row)=>isPlottablePoolLiquidityValue(row.liquidity));
}


/***/ })

}]);