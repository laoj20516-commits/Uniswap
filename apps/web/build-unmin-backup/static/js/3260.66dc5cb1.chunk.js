(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[3260],{

/***/ 148384:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

var __webpack_unused_export__;
__webpack_unused_export__ = ({value:true});__webpack_unused_export__=chartShellPlotAreaNativeTestProps;exports.iG=chartShellPlotAreaWebTestProps;exports.Tp=chartShellStaleBannerTestProps;__webpack_unused_export__=void 0;var _testIDs=__webpack_require__(481159);var chartShellTestIds=__webpack_unused_export__={plotArea:_testIDs.TestID.ChartPlotArea,staleBanner:_testIDs.TestID.ChartStaleBanner};function chartShellPlotAreaWebTestProps(){return{'data-testid':chartShellTestIds.plotArea};}function chartShellPlotAreaNativeTestProps(){return{testID:chartShellTestIds.plotArea};}function chartShellStaleBannerTestProps(){return{testID:chartShellTestIds.staleBanner,'data-testid':chartShellTestIds.staleBanner};}

/***/ }),

/***/ 926531:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 545935:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 820470:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";

// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  kL: () => (/* binding */ Chart),
  BH: () => (/* binding */ ChartModel),
  J5: () => (/* binding */ DEFAULT_BOTTOM_PRICE_SCALE_MARGIN),
  Zz: () => (/* binding */ DEFAULT_TOP_PRICE_SCALE_MARGIN),
  N: () => (/* binding */ refitChartContentAtom)
});

// EXTERNAL MODULE: ../../node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(384250);
;// CONCATENATED MODULE: ./src/components/Charts/chartStaleVisual.ts

const CHART_STALE_VISUAL_PROPS = {
    opacity: 0.6,
    filter: "grayscale(1)"
};

// EXTERNAL MODULE: ./src/components/Charts/types.ts
var types = __webpack_require__(574685);
// EXTERNAL MODULE: ./src/components/Charts/utils.tsx
var utils = __webpack_require__(712143);
// EXTERNAL MODULE: ./src/components/Table/icons.tsx
var icons = __webpack_require__(364171);
// EXTERNAL MODULE: ./src/hooks/useOnClickOutside.ts
var useOnClickOutside = __webpack_require__(403840);
// EXTERNAL MODULE: ../../node_modules/jotai/index.js
var jotai = __webpack_require__(677494);
// EXTERNAL MODULE: ../../node_modules/styled-components/dist/styled-components.browser.esm.js + 2 modules
var styled_components_browser_esm = __webpack_require__(497596);
// EXTERNAL MODULE: ../../node_modules/lightweight-charts/dist/lightweight-charts.production.mjs + 5 modules
var lightweight_charts_production = __webpack_require__(269632);
// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
// EXTERNAL MODULE: ../../node_modules/react-i18next/dist/es/index.js + 15 modules
var es = __webpack_require__(439891);
// EXTERNAL MODULE: ./src/theme/components/text.tsx
var components_text = __webpack_require__(760733);
// EXTERNAL MODULE: ../../node_modules/@tamagui/web/dist/esm/hooks/useMedia.mjs
var useMedia = __webpack_require__(761321);
// EXTERNAL MODULE: ../../packages/ui/src/utils/tamagui.ts
var tamagui = __webpack_require__(640240);
// EXTERNAL MODULE: ../../packages/ui/src/components/layout/Flex.tsx
var Flex = __webpack_require__(27026);
// EXTERNAL MODULE: ../../node_modules/@tamagui/web/dist/esm/styled.mjs + 2 modules
var styled = __webpack_require__(56250);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/charts/chartShellTestIds.ts
var chartShellTestIds = __webpack_require__(148384);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/language/hooks.tsx
var hooks = __webpack_require__(547581);
// EXTERNAL MODULE: ./src/utils/formatNumbers.ts + 1 modules
var formatNumbers = __webpack_require__(518462);
// EXTERNAL MODULE: ../../node_modules/uuid/dist/esm-browser/v4.js + 3 modules
var v4 = __webpack_require__(974991);
;// CONCATENATED MODULE: ./src/components/Charts/ChartModel.tsx


const _cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap56 ";

















const refitChartContentAtom = (0,jotai.atom)(void 0);
const DEFAULT_TOP_PRICE_SCALE_MARGIN = 0.32;
const DEFAULT_BOTTOM_PRICE_SCALE_MARGIN = 0.15;
class ChartModel {
    api;
    data;
    chartDiv;
    onCrosshairMove;
    _hoverData;
    _lastTooltipWidth = null;
    tooltipId = `chart-tooltip-${(0,v4/* default */.Z)()}`;
    constructor(chartDiv, params){
        this.chartDiv = chartDiv;
        this.onCrosshairMove = params.onCrosshairMove;
        this.data = params.data;
        this.api = (0,lightweight_charts_production/* createChart */.C2)(chartDiv);
        this.api.subscribeCrosshairMove((param)=>{
            var _param_point, _param_point1, _newHoverData, _prevHoverData, _newHoverData1, _prevHoverData1, _newHoverData2, _prevHoverData2, _newHoverData3, _prevHoverData3;
            let newHoverData = void 0;
            const logical = param.logical;
            const x = (_param_point = param.point) === null || _param_point === void 0 ? void 0 : _param_point.x;
            const y = (_param_point1 = param.point) === null || _param_point1 === void 0 ? void 0 : _param_point1.y;
            if (x !== void 0 && isBetween(x, 0, this.chartDiv.clientWidth) && y !== void 0 && isBetween(y, 0, this.chartDiv.clientHeight) && logical !== void 0) {
                const item = param.seriesData.get(this.series);
                if (item) {
                    newHoverData = {
                        item,
                        x,
                        y,
                        logicalIndex: logical
                    };
                }
            }
            const prevHoverData = this._hoverData;
            if (((_newHoverData = newHoverData) === null || _newHoverData === void 0 ? void 0 : _newHoverData.item.time) !== ((_prevHoverData = prevHoverData) === null || _prevHoverData === void 0 ? void 0 : _prevHoverData.item.time) || ((_newHoverData1 = newHoverData) === null || _newHoverData1 === void 0 ? void 0 : _newHoverData1.logicalIndex) !== ((_prevHoverData1 = prevHoverData) === null || _prevHoverData1 === void 0 ? void 0 : _prevHoverData1.logicalIndex) || ((_newHoverData2 = newHoverData) === null || _newHoverData2 === void 0 ? void 0 : _newHoverData2.x) !== ((_prevHoverData2 = prevHoverData) === null || _prevHoverData2 === void 0 ? void 0 : _prevHoverData2.x) || ((_newHoverData3 = newHoverData) === null || _newHoverData3 === void 0 ? void 0 : _newHoverData3.y) !== ((_prevHoverData3 = prevHoverData) === null || _prevHoverData3 === void 0 ? void 0 : _prevHoverData3.y)) {
                var _this_onSeriesHover, _this;
                this._hoverData = newHoverData;
                (_this_onSeriesHover = (_this = this).onSeriesHover) === null || _this_onSeriesHover === void 0 ? void 0 : _this_onSeriesHover.call(_this, newHoverData);
            }
        });
    }
    /**
   * Updates React state with the current crosshair data.
   * This method should be overridden in subclasses to provide specific hover functionality.
   * When overriding, call `super.onSeriesHover(data)` to maintain base functionality.
   */ onSeriesHover(hoverData) {
        var _hoverData, _hoverData1, _this_onCrosshairMove, _this;
        (_this_onCrosshairMove = (_this = this).onCrosshairMove) === null || _this_onCrosshairMove === void 0 ? void 0 : _this_onCrosshairMove.call(_this, (_hoverData = hoverData) === null || _hoverData === void 0 ? void 0 : _hoverData.item, (_hoverData1 = hoverData) === null || _hoverData1 === void 0 ? void 0 : _hoverData1.logicalIndex);
        if (!hoverData) {
            return;
        }
        const x = hoverData.x + this.api.priceScale("left").width() + 10;
        const deadzoneWidth = this._lastTooltipWidth ? Math.ceil(this._lastTooltipWidth) : 45;
        const xAdjusted = Math.min(x, this.api.paneSize().width - deadzoneWidth);
        const transformX = `calc(${xAdjusted}px)`;
        const y = hoverData.y;
        const flip = y <= 20 + 100;
        const yPx = y + (flip ? 1 : -1) * 20;
        const yPct = flip ? "" : " - 100%";
        const transformY = `calc(${yPx}px${yPct})`;
        const tooltip = document.getElementById(this.tooltipId);
        const legend = document.getElementById(types/* PROTOCOL_LEGEND_ELEMENT_ID */._);
        if (tooltip) {
            var _tooltipMeasurement;
            tooltip.style.transform = `translate(${transformX}, ${transformY})`;
            const tooltipMeasurement = tooltip.getBoundingClientRect();
            this._lastTooltipWidth = ((_tooltipMeasurement = tooltipMeasurement) === null || _tooltipMeasurement === void 0 ? void 0 : _tooltipMeasurement.width) || null;
        }
        if (legend) {
            legend.style.left = `${x}px`;
            const heroWidth = 230;
            if (x < heroWidth) {
                legend.style.top = "80px";
            } else {
                legend.style.top = "unset";
            }
            const transformOffset = 60;
            const maxXOffset = this.api.paneSize().width - 40;
            if (x < transformOffset) {
                legend.style.transform = `translateX(-${x - 4}%)`;
            } else if (x > maxXOffset) {
                legend.style.transform = `translateX(-${transformOffset + (x - maxXOffset)}%)`;
            } else {
                legend.style.transform = `translateX(-${transformOffset}%)`;
            }
        }
    }
    /** Updates the chart without re-creating it or resetting pan/zoom. */ updateOptions({ locale, theme, format, isLargeScreen, onCrosshairMove }, nonDefaultChartOptions) {
        this.onCrosshairMove = onCrosshairMove;
        const defaultOptions = {
            localization: {
                locale,
                priceFormatter: (price)=>format.formatFiatPrice({
                        price
                    })
            },
            autoSize: true,
            layout: {
                textColor: theme.neutral2,
                background: {
                    color: "transparent"
                }
            },
            timeScale: {
                tickMarkFormatter: utils/* formatTickMarks */.Kh,
                borderVisible: false,
                ticksVisible: false,
                timeVisible: true,
                fixLeftEdge: true,
                fixRightEdge: true
            },
            rightPriceScale: {
                visible: isLargeScreen,
                borderVisible: false,
                scaleMargins: {
                    top: DEFAULT_TOP_PRICE_SCALE_MARGIN,
                    bottom: DEFAULT_BOTTOM_PRICE_SCALE_MARGIN
                },
                autoScale: true
            },
            grid: {
                vertLines: {
                    visible: false
                },
                horzLines: {
                    visible: false
                }
            },
            crosshair: {
                horzLine: {
                    visible: true,
                    style: lightweight_charts_production/* LineStyle */.TD.Solid,
                    width: 1,
                    color: theme.surface3,
                    labelVisible: false
                },
                mode: lightweight_charts_production/* CrosshairMode */.rM.Magnet,
                vertLine: {
                    visible: true,
                    style: lightweight_charts_production/* LineStyle */.TD.Solid,
                    width: 1,
                    color: theme.surface3,
                    labelVisible: false
                }
            },
            // Enable scrolling vertically when onTouchMove is enabled on mobile devices (when chart is not focused)
            handleScroll: {
                horzTouchDrag: true,
                vertTouchDrag: false
            }
        };
        this.api.applyOptions({
            ...defaultOptions,
            ...nonDefaultChartOptions
        });
    }
    /** Updates visible range to fit all data from all series. */ fitContent() {
        this.api.timeScale().fitContent();
    }
    /** Removes the injected canvas from the chartDiv. */ remove() {
        this.api.remove();
    }
}
const isBetween = (num, lower, upper)=>num > lower && num < upper;
function Chart({ Model, TooltipBody, params, height, children, className, disableChartTouchPanning }) {
    var _chartModelRef_current;
    const setRefitChartContent = (0,jotai.useSetAtom)(refitChartContentAtom);
    const [chartDivElement, setChartDivElement] = (0,react.useState)(null);
    const [crosshairData, setCrosshairData] = (0,react.useState)(void 0);
    const format = (0,formatNumbers/* useFormatter */.Gb)();
    const theme = (0,styled_components_browser_esm/* useTheme */.Fg)();
    const locale = (0,hooks.useCurrentLocale)();
    const media = (0,useMedia/* useMedia */.GS)();
    const isLargeScreen = !media.lg;
    const modelParams = (0,react.useMemo)(()=>({
            ...params,
            format,
            theme,
            locale,
            isLargeScreen,
            onCrosshairMove: setCrosshairData
        }), [
        format,
        isLargeScreen,
        locale,
        params,
        theme
    ]);
    const chartModelRef = (0,react.useRef)();
    (0,react.useEffect)(()=>{
        if (chartDivElement && chartModelRef.current === void 0) {
            (0,tamagui/* assertWebElement */.l)(chartDivElement);
            chartModelRef.current = new Model(chartDivElement, modelParams);
            setRefitChartContent(()=>()=>{
                    var _chartModelRef_current;
                    return (_chartModelRef_current = chartModelRef.current) === null || _chartModelRef_current === void 0 ? void 0 : _chartModelRef_current.fitContent();
                });
        }
    }, [
        Model,
        chartDivElement,
        modelParams,
        setRefitChartContent
    ]);
    (0,react.useEffect)(()=>{
        var _chartModelRef_current;
        (_chartModelRef_current = chartModelRef.current) === null || _chartModelRef_current === void 0 ? void 0 : _chartModelRef_current.updateOptions(modelParams);
    }, [
        modelParams
    ]);
    (0,react.useEffect)(()=>{
        return ()=>{
            var _chartModelRef_current;
            (_chartModelRef_current = chartModelRef.current) === null || _chartModelRef_current === void 0 ? void 0 : _chartModelRef_current.remove();
            chartModelRef.current = void 0;
            setRefitChartContent(void 0);
        };
    }, [
        setRefitChartContent
    ]);
    (0,useOnClickOutside/* useOnClickOutside */.t)({
        current: chartDivElement
    }, ()=>setCrosshairData(void 0));
    const touchMoveHandler = disableChartTouchPanning ? (e)=>e.stopPropagation() : void 0;
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(Flex.Flex, {
        ref: setChartDivElement,
        ...(0,chartShellTestIds/* chartShellPlotAreaWebTestProps */.iG)(),
        className: className,
        width: "100%",
        position: "relative",
        height: height,
        flexDirection: "column",
        style: params.stale ? {
            opacity: CHART_STALE_VISUAL_PROPS.opacity,
            filter: CHART_STALE_VISUAL_PROPS.filter
        } : void 0,
        onTouchMove: touchMoveHandler,
        children: [
            children && children(crosshairData),
            TooltipBody && crosshairData && /*#__PURE__*/ (0,jsx_runtime.jsx)(ChartTooltip, {
                id: (_chartModelRef_current = chartModelRef.current) === null || _chartModelRef_current === void 0 ? void 0 : _chartModelRef_current.tooltipId,
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(TooltipBody, {
                    data: crosshairData
                })
            }),
            params.stale && /*#__PURE__*/ (0,jsx_runtime.jsx)(StaleBanner, {})
        ]
    });
}
const ChartTooltip = (0,styled/* styled */.z)(Flex.Flex, {
    alignItems: "center",
    position: "absolute",
    left: 0,
    top: 0,
    zIndex: "$tooltip",
    backgroundColor: "$surface5",
    backdropFilter: "blur(8px)",
    borderRadius: "$rounded8",
    borderColor: "$surface3",
    borderStyle: "solid",
    borderWidth: 1,
    p: "$spacing8"
});
const StaleBannerWrapper = (0,styled/* styled */.z)(ChartTooltip, {
    borderRadius: "$rounded16",
    left: "unset",
    top: "unset",
    right: "$spacing12",
    bottom: "$spacing40",
    p: "$spacing12",
    backgroundColor: "$surface4"
});
function StaleBanner() {
    const theme = (0,styled_components_browser_esm/* useTheme */.Fg)();
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(StaleBannerWrapper, {
        ...(0,chartShellTestIds/* chartShellStaleBannerTestProps */.Tp)(),
        children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
            className: _cn,
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsx)(icons/* MissingDataBars */.cc, {
                    color: theme.neutral1
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(components_text/* ThemedText */.T.BodySmall, {
                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                        i18nKey: "common.dataOutdated"
                    })
                })
            ]
        })
    });
}
__webpack_require__(545935);


/***/ }),

/***/ 574685:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   _: () => (/* binding */ PROTOCOL_LEGEND_ELEMENT_ID)
/* harmony export */ });

const PROTOCOL_LEGEND_ELEMENT_ID = "protocolGraphLegend";


/***/ }),

/***/ 712143:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   Dk: () => (/* binding */ roundRect),
/* harmony export */   E4: () => (/* binding */ PriceChartType),
/* harmony export */   Kh: () => (/* binding */ formatTickMarks),
/* harmony export */   lU: () => (/* binding */ CHART_TYPE_LABELS),
/* harmony export */   oX: () => (/* binding */ ChartType),
/* harmony export */   x1: () => (/* binding */ DataQuality)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var lightweight_charts__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(269632);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(439891);




var PriceChartType = /* @__PURE__ */ ((PriceChartType2)=>{
    PriceChartType2["LINE"] = "Line chart";
    PriceChartType2["CANDLESTICK"] = "Candlestick";
    return PriceChartType2;
})(PriceChartType || {});
var ChartType = /* @__PURE__ */ ((ChartType2)=>{
    ChartType2["PRICE"] = "Price";
    ChartType2["VOLUME"] = "Volume";
    ChartType2["TVL"] = "TVL";
    ChartType2["LIQUIDITY"] = "Liquidity";
    return ChartType2;
})(ChartType || {});
var DataQuality = /* @__PURE__ */ ((DataQuality2)=>{
    DataQuality2[DataQuality2["VALID"] = 0] = "VALID";
    DataQuality2[DataQuality2["INVALID"] = 1] = "INVALID";
    DataQuality2[DataQuality2["STALE"] = 2] = "STALE";
    return DataQuality2;
})(DataQuality || {});
const CHART_TYPE_LABELS = {
    ["Price" /* PRICE */ ]: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
        i18nKey: "common.price"
    }),
    ["Volume" /* VOLUME */ ]: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
        i18nKey: "common.volume"
    }),
    ["TVL" /* TVL */ ]: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
        i18nKey: "common.totalValueLocked"
    }),
    ["Liquidity" /* LIQUIDITY */ ]: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
        i18nKey: "common.liquidity"
    }),
    ["Line chart" /* LINE */ ]: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
        i18nKey: "chart.line"
    }),
    ["Candlestick" /* CANDLESTICK */ ]: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
        i18nKey: "chart.candlestick"
    })
};
function formatTickMarks(time, tickMarkType, locale) {
    const date = new Date(time.valueOf() * 1e3);
    switch(tickMarkType){
        case lightweight_charts__WEBPACK_IMPORTED_MODULE_1__/* .TickMarkType */ .lh.Year:
            return date.toLocaleString(locale, {
                year: "numeric"
            });
        case lightweight_charts__WEBPACK_IMPORTED_MODULE_1__/* .TickMarkType */ .lh.Month:
            return date.toLocaleString(locale, {
                month: "short",
                year: "numeric"
            });
        case lightweight_charts__WEBPACK_IMPORTED_MODULE_1__/* .TickMarkType */ .lh.DayOfMonth:
            return date.toLocaleString(locale, {
                month: "short",
                day: "numeric"
            });
        case lightweight_charts__WEBPACK_IMPORTED_MODULE_1__/* .TickMarkType */ .lh.Time:
            return date.toLocaleString(locale, {
                hour: "numeric",
                minute: "numeric"
            });
        case lightweight_charts__WEBPACK_IMPORTED_MODULE_1__/* .TickMarkType */ .lh.TimeWithSeconds:
            return date.toLocaleString(locale, {
                hour: "numeric",
                minute: "numeric",
                second: "2-digit"
            });
    }
}
function roundRect(ctx, x, y, w, h, radii) {
    if (ctx.roundRect) {
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, radii);
        ctx.fill();
    } else {
        ctx.fillRect(x, y, w, h);
    }
}


/***/ }),

/***/ 117497:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   z: () => (/* binding */ AdaptiveDropdown)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var components_Tooltip__WEBPACK_IMPORTED_MODULE_10__ = __webpack_require__(919550);
/* harmony import */ var hooks_useOnClickOutside__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(403840);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(566112);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(56250);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(27026);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(293520);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(623795);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_8__ = __webpack_require__(761321);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_9__ = __webpack_require__(817860);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_11__ = __webpack_require__(22405);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_12__ = __webpack_require__(93601);
/* harmony import */ var ui_src_theme__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(473157);
/* harmony import */ var ui_src_theme__WEBPACK_IMPORTED_MODULE_13__ = __webpack_require__(241574);


const _cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column ";





const DropdownContent = (0,ui_src__WEBPACK_IMPORTED_MODULE_2__/* .styled */ .z)(ui_src__WEBPACK_IMPORTED_MODULE_3__.Flex, {
    minWidth: 150,
    backgroundColor: "$surface1",
    borderWidth: 0.5,
    borderStyle: "solid",
    borderColor: "$surface3",
    borderRadius: "$rounded12",
    p: "$spacing8",
    zIndex: ui_src_theme__WEBPACK_IMPORTED_MODULE_4__/* .zIndexes */ .U.dropdown,
    animation: "fastHeavy",
    "$platform-web": {
        overflow: "auto"
    },
    variants: {
        positionRight: {
            true: {
                right: 0,
                left: "unset"
            },
            false: {
                right: "unset",
                left: 0
            }
        },
        positionTop: {
            true: {
                top: "unset",
                bottom: "calc(100% + 10px)",
                enterStyle: {
                    opacity: 0,
                    y: 20
                },
                exitStyle: {
                    opacity: 0,
                    y: 20
                }
            },
            false: {
                bottom: "unset",
                top: "calc(100% + 10px)",
                enterStyle: {
                    opacity: 0,
                    y: -20
                },
                exitStyle: {
                    opacity: 0,
                    y: -20
                }
            }
        }
    }
});
const DropdownContainer = (0,ui_src__WEBPACK_IMPORTED_MODULE_2__/* .styled */ .z)(ui_src__WEBPACK_IMPORTED_MODULE_3__.Flex, {
    display: "inline-flex",
    justifyContent: "center",
    alignItems: "center",
    position: "relative",
    borderWidth: "$none",
    width: "100%"
});
function AdaptiveDropdown({ isOpen, toggleOpen, trigger, dropdownTestId, tooltipText, adaptToSheet, dropdownStyle, containerStyle, alignRight, allowFlip, positionFixed, children }) {
    const node = (0,react__WEBPACK_IMPORTED_MODULE_1__.useRef)(null);
    const dropdownNode = (0,react__WEBPACK_IMPORTED_MODULE_1__.useRef)(null);
    (0,hooks_useOnClickOutside__WEBPACK_IMPORTED_MODULE_5__/* .useOnClickOutside */ .t)(node, ()=>isOpen && toggleOpen(false));
    const scrollbarStyles = (0,ui_src__WEBPACK_IMPORTED_MODULE_6__/* .useScrollbarStyles */ .H)();
    const shadowProps = (0,ui_src__WEBPACK_IMPORTED_MODULE_7__/* .useShadowPropsMedium */ .TZ)();
    const media = (0,ui_src__WEBPACK_IMPORTED_MODULE_8__/* .useMedia */ .GS)();
    const isSheet = !!adaptToSheet && media.sm;
    const [flipVertical, setFlipVertical] = (0,react__WEBPACK_IMPORTED_MODULE_1__.useState)(false);
    (0,react__WEBPACK_IMPORTED_MODULE_1__.useEffect)(()=>{
        if (isOpen && allowFlip && !isSheet) {
            if (dropdownNode.current && node.current) {
                const rect = node.current.getBoundingClientRect();
                const verticalPageOffset = rect.height + rect.top + 15;
                const dropdownContainerHeight = positionFixed ? window.innerHeight : document.body.offsetHeight;
                setFlipVertical(dropdownNode.current.offsetHeight + verticalPageOffset > dropdownContainerHeight);
            }
        }
    }, [
        isOpen,
        allowFlip,
        dropdownNode,
        node,
        positionFixed,
        isSheet
    ]);
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.Fragment, {
        children: [
            !isSheet && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_9__/* .VisuallyHidden */ .T, {
                "aria-hidden": true,
                children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
                    ref: dropdownNode,
                    className: _cn,
                    children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(DropdownContent, {
                        animation: "fastHeavy",
                        ...dropdownStyle,
                        ...shadowProps,
                        style: scrollbarStyles,
                        positionRight: alignRight,
                        positionTop: false,
                        children: children
                    })
                })
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_3__.Flex, {
                ref: node,
                width: "100%",
                style: containerStyle,
                children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(DropdownContainer, {
                    children: [
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Tooltip__WEBPACK_IMPORTED_MODULE_10__/* .MouseoverTooltip */ .ud, {
                            disabled: !tooltipText || isOpen,
                            text: tooltipText,
                            size: components_Tooltip__WEBPACK_IMPORTED_MODULE_10__/* .TooltipSize */ .Oz.Max,
                            placement: "top",
                            style: {
                                width: "100%"
                            },
                            children: trigger
                        }),
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_11__/* .AnimatePresence */ .M, {
                            children: isOpen && !isSheet && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(DropdownContent, {
                                "data-testid": dropdownTestId,
                                animation: "fastHeavy",
                                ...dropdownStyle,
                                ...shadowProps,
                                style: scrollbarStyles,
                                positionRight: alignRight,
                                positionTop: flipVertical,
                                position: "absolute",
                                children: children
                            })
                        })
                    ]
                })
            }),
            isSheet && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_12__/* .WebBottomSheet */ .L, {
                isOpen: isOpen,
                onClose: ()=>toggleOpen(false),
                maxHeight: `calc(100dvh - ${ui_src_theme__WEBPACK_IMPORTED_MODULE_13__/* .INTERFACE_NAV_HEIGHT */ .d}px)`,
                children: children
            })
        ]
    });
}
__webpack_require__(926531);


/***/ }),

/***/ 364171:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   K: () => (/* binding */ DropdownIcon),
/* harmony export */   cc: () => (/* binding */ MissingDataBars),
/* harmony export */   f$: () => (/* binding */ MissingDataIcon)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);


const DropdownIcon = (props)=>/*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("svg", {
        width: "16",
        height: "17",
        viewBox: "0 0 16 17",
        fill: "none",
        xmlns: "http://www.w3.org/2000/svg",
        ...props,
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("path", {
                d: "M7.99954 13.1667C7.82887 13.1667 7.65818 13.1014 7.52818 12.9714L4.86152 10.3047C4.60085 10.044 4.60085 9.62267 4.86152 9.362C5.12218 9.10134 5.54356 9.10134 5.80422 9.362L7.99954 11.5573L10.1948 9.362C10.4555 9.10134 10.8769 9.10134 11.1376 9.362C11.3982 9.62267 11.3982 10.044 11.1376 10.3047L8.47089 12.9714C8.34089 13.1014 8.1702 13.1667 7.99954 13.1667Z",
                fill: "#9B9B9B"
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("path", {
                d: "M10.6662 7.83336C10.4955 7.83336 10.3248 7.76805 10.1948 7.63805L7.99954 5.44274L5.80422 7.63805C5.54356 7.89872 5.12218 7.89872 4.86152 7.63805C4.60085 7.37738 4.60085 6.95601 4.86152 6.69534L7.52818 4.02868C7.78885 3.76801 8.21022 3.76801 8.47089 4.02868L11.1376 6.69534C11.3982 6.95601 11.3982 7.37738 11.1376 7.63805C11.0076 7.76805 10.8369 7.83336 10.6662 7.83336Z",
                fill: "#9B9B9B"
            })
        ]
    });
const MissingDataBars = ({ color })=>/*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("svg", {
        fill: "none",
        height: "18",
        viewBox: "10 10 20 20",
        width: "18",
        xmlns: "http://www.w3.org/2000/svg",
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("path", {
                clipRule: "evenodd",
                d: "m19.5833 27.5h.8334c.8333 0 1.25-.4167 1.25-1.25v-2.2203l-3.3326 2.2802c.0197.7934.4361 1.1901 1.2492 1.1901zm-1.25-8.4596v-5.2904c0-.8333.4167-1.25 1.25-1.25h.8334c.8333 0 1.25.4167 1.25 1.25v3.0097zm5.8334 3.2788 3.3333-2.2807v6.2115c0 .8333-.4167 1.25-1.25 1.25h-.8333c-.8334 0-1.25-.4167-1.25-1.25zm-8.3866-1.5318-3.2801 2.2443v-1.7817c0-.8333.4167-1.25 1.25-1.25h.8333c.6614 0 1.0603.2625 1.1968.7874zm-2.862 6.4904-.3496-.511c.0672.2197.1837.39.3496.511z",
                fill: color,
                fillRule: "evenodd"
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("path", {
                d: "m12.5 26.6667 15.8333-10.8333",
                stroke: color,
                strokeLinecap: "round",
                strokeWidth: "2"
            })
        ]
    });
const MissingDataIcon = (props)=>/*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("svg", {
        fill: "none",
        height: "40",
        viewBox: "0 0 40 40",
        width: "40",
        xmlns: "http://www.w3.org/2000/svg",
        ...props,
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("rect", {
                fill: "#fff",
                fillOpacity: ".12",
                height: "40",
                rx: "12",
                width: "40"
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("path", {
                clipRule: "evenodd",
                d: "m19.5833 27.5h.8334c.8333 0 1.25-.4167 1.25-1.25v-2.2203l-3.3326 2.2802c.0197.7934.4361 1.1901 1.2492 1.1901zm-1.25-8.4596v-5.2904c0-.8333.4167-1.25 1.25-1.25h.8334c.8333 0 1.25.4167 1.25 1.25v3.0097zm5.8334 3.2788 3.3333-2.2807v6.2115c0 .8333-.4167 1.25-1.25 1.25h-.8333c-.8334 0-1.25-.4167-1.25-1.25zm-8.3866-1.5318-3.2801 2.2443v-1.7817c0-.8333.4167-1.25 1.25-1.25h.8333c.6614 0 1.0603.2625 1.1968.7874zm-2.862 6.4904-.3496-.511c.0672.2197.1837.39.3496.511z",
                fill: "#9b9b9b",
                fillRule: "evenodd"
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("path", {
                d: "m12.5 26.6667 15.8333-10.8333",
                stroke: "#9b9b9b",
                strokeLinecap: "round",
                strokeWidth: "2"
            })
        ]
    });


/***/ })

}]);