"use strict";
(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[8103],{

/***/ 443730:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 537241:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   f3: () => (/* binding */ CurrentPageBreadcrumb),
/* harmony export */   yY: () => (/* binding */ BreadcrumbNavLink),
/* harmony export */   zG: () => (/* binding */ BreadcrumbNavContainer)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var components_Tooltip__WEBPACK_IMPORTED_MODULE_10__ = __webpack_require__(919550);
/* harmony import */ var hooks_useCopyClipboard__WEBPACK_IMPORTED_MODULE_8__ = __webpack_require__(588641);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(566112);
/* harmony import */ var react_feather__WEBPACK_IMPORTED_MODULE_12__ = __webpack_require__(916016);
/* harmony import */ var react_feather__WEBPACK_IMPORTED_MODULE_13__ = __webpack_require__(397688);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(439891);
/* harmony import */ var react_router_dom__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(679961);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(56250);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(27026);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(820503);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(98215);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_9__ = __webpack_require__(761321);
/* harmony import */ var utilities_src_addresses__WEBPACK_IMPORTED_MODULE_11__ = __webpack_require__(588851);










const BreadcrumbNavContainer = (0,ui_src__WEBPACK_IMPORTED_MODULE_3__/* .styled */ .z)(ui_src__WEBPACK_IMPORTED_MODULE_4__.Flex, {
    row: true,
    alignItems: "center",
    gap: "$gap4",
    mb: 20,
    width: "fit-content"
});
const BreadcrumbNavLink = ({ to, children, ...rest })=>{
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_router_dom__WEBPACK_IMPORTED_MODULE_5__.Link, {
        to: to,
        style: {
            textDecoration: "none"
        },
        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
            display: "flex",
            alignItems: "center",
            animation: "fast",
            color: "$neutral2",
            "$platform-web": {
                textDecoration: "none"
            },
            hoverStyle: {
                color: "$neutral2Hovered"
            },
            ...rest,
            children: children
        })
    });
};
const CurrentPageBreadcrumbContainer = (0,ui_src__WEBPACK_IMPORTED_MODULE_3__/* .styled */ .z)(ui_src__WEBPACK_IMPORTED_MODULE_4__.Flex, {
    row: true,
    gap: 6
});
const PageTitleText = (0,ui_src__WEBPACK_IMPORTED_MODULE_3__/* .styled */ .z)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
    tag: "h1",
    fontWeight: "inherit",
    fontSize: "inherit",
    lineHeight: "inherit",
    color: "$neutral1",
    whiteSpace: "nowrap",
    m: 0
});
const TokenAddressHoverContainer = (0,ui_src__WEBPACK_IMPORTED_MODULE_3__/* .styled */ .z)(ui_src__WEBPACK_IMPORTED_MODULE_4__.Flex, {
    row: true,
    gap: 10,
    "$platform-web": {
        color: "$neutral2",
        whiteSpace: "nowrap"
    },
    variants: {
        isDisabled: {
            true: {
                cursor: "default"
            },
            false: {
                cursor: "pointer"
            }
        }
    }
});
const CurrentPageBreadcrumb = ({ address, currency, poolName })=>{
    var _currency, _currency1;
    const { t } = (0,react_i18next__WEBPACK_IMPORTED_MODULE_2__.useTranslation)();
    const { neutral2, statusSuccess } = (0,ui_src__WEBPACK_IMPORTED_MODULE_7__.useSporeColors)();
    const [hover, setHover] = (0,react__WEBPACK_IMPORTED_MODULE_1__.useState)(false);
    const [isCopied, setCopied] = (0,hooks_useCopyClipboard__WEBPACK_IMPORTED_MODULE_8__/* ["default"] */ .Z)();
    const copy = (0,react__WEBPACK_IMPORTED_MODULE_1__.useCallback)(()=>{
        setCopied(address);
    }, [
        address,
        setCopied
    ]);
    const isNative = (_currency = currency) === null || _currency === void 0 ? void 0 : _currency.isNative;
    const tokenSymbolName = ((_currency1 = currency) === null || _currency1 === void 0 ? void 0 : _currency1.symbol) ?? t("tdp.symbolNotFound");
    const media = (0,ui_src__WEBPACK_IMPORTED_MODULE_9__/* .useMedia */ .GS)();
    const shouldEnableCopy = !media.md;
    const shouldShowActions = shouldEnableCopy && hover;
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(CurrentPageBreadcrumbContainer, {
        "aria-current": "page",
        "data-testid": "current-breadcrumb",
        onMouseEnter: ()=>setHover(true),
        onMouseLeave: ()=>setHover(false),
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(PageTitleText, {
                children: currency ? tokenSymbolName : poolName
            }),
            (!currency || currency && !isNative) && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(TokenAddressHoverContainer, {
                "data-testid": "breadcrumb-token-address",
                isDisabled: !shouldEnableCopy,
                onPress: shouldEnableCopy ? copy : void 0,
                children: [
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Tooltip__WEBPACK_IMPORTED_MODULE_10__/* .MouseoverTooltip */ .ud, {
                        placement: "bottom",
                        size: components_Tooltip__WEBPACK_IMPORTED_MODULE_10__/* .TooltipSize */ .Oz.Max,
                        forceShow: isCopied,
                        text: t("common.copied"),
                        disabled: true,
                        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
                            color: "$neutral2",
                            fontSize: 14,
                            fontWeight: "500",
                            children: (0,utilities_src_addresses__WEBPACK_IMPORTED_MODULE_11__.shortenAddress)(address)
                        })
                    }),
                    shouldShowActions && (isCopied ? /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_feather__WEBPACK_IMPORTED_MODULE_12__/* ["default"] */ .Z, {
                        size: 16,
                        color: statusSuccess.val
                    }) : /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_feather__WEBPACK_IMPORTED_MODULE_13__/* ["default"] */ .Z, {
                        "data-testid": "breadcrumb-hover-copy",
                        width: 16,
                        height: 16,
                        color: neutral2.val
                    }))
                ]
            })
        ]
    });
};


/***/ }),

/***/ 683630:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   M: () => (/* binding */ ChartSkeleton)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var components_Charts_utils__WEBPACK_IMPORTED_MODULE_8__ = __webpack_require__(712143);
/* harmony import */ var components_Table_icons__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(364171);
/* harmony import */ var lib_styled_components__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(893636);
/* harmony import */ var lib_styled_components__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(497596);
/* harmony import */ var polished__WEBPACK_IMPORTED_MODULE_9__ = __webpack_require__(580679);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(439891);
/* harmony import */ var theme_components__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(760733);
/* harmony import */ var theme_styles__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(250337);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(27026);
/* harmony import */ var ui_src_theme__WEBPACK_IMPORTED_MODULE_10__ = __webpack_require__(123600);


const _cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _position-relative ";
const _cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column ";









const ChartErrorContainer = lib_styled_components__WEBPACK_IMPORTED_MODULE_2__/* ["default"] */ .ZP.div`
  display: flex;
  flex-direction: row;
  align-items: flex-start;
  position: absolute;
  width: max-content;
  max-width: 320px;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  border-radius: 20px;
  border: 1.3px solid ${({ theme })=>theme.surface3};
  background-color: ${({ theme })=>theme.surface1};
  padding: 12px 20px 12px 12px;
  gap: 12px;
  ${theme_styles__WEBPACK_IMPORTED_MODULE_3__/* .textFadeIn */ .Sj};
  z-index: 1;
`;
function ChartErrorView({ children }) {
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(ChartErrorContainer, {
        "data-cy": "chart-error-view",
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
                className: _cn,
                children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Table_icons__WEBPACK_IMPORTED_MODULE_4__/* .MissingDataIcon */ .f$, {})
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(ui_src__WEBPACK_IMPORTED_MODULE_5__.Flex, {
                flexDirection: "column",
                gap: "$gap4",
                style: {
                    whiteSpace: "normal"
                },
                children: [
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(theme_components__WEBPACK_IMPORTED_MODULE_6__/* .ThemedText */ .T.SubHeader, {
                        color: "neutral1",
                        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_1__.Trans, {
                            i18nKey: "chart.missingData"
                        })
                    }),
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(theme_components__WEBPACK_IMPORTED_MODULE_6__/* .ThemedText */ .T.BodySmall, {
                        color: "neutral2",
                        children: children
                    })
                ]
            })
        ]
    });
}
function ChartSkeletonAxes({ height, fillColor, tickColor, hideYAxis }) {
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("g", {
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("rect", {
                width: "180",
                height: "32",
                rx: "4",
                y: "0",
                fill: fillColor
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("rect", {
                width: "80",
                height: "13",
                rx: "4",
                y: "48",
                fill: fillColor
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("g", {
                transform: `translate(0, ${height - 14})`,
                children: [
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("rect", {
                        width: "7%",
                        height: "6",
                        rx: "3",
                        x: "10%",
                        fill: tickColor
                    }),
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("rect", {
                        width: "7%",
                        height: "6",
                        rx: "3",
                        x: "28.25%",
                        fill: tickColor
                    }),
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("rect", {
                        width: "7%",
                        height: "6",
                        rx: "3",
                        x: "46.5%",
                        fill: tickColor
                    }),
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("rect", {
                        width: "7%",
                        height: "6",
                        rx: "3",
                        x: "64.75%",
                        fill: tickColor
                    }),
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("rect", {
                        width: "7%",
                        height: "6",
                        rx: "3",
                        x: "83%",
                        fill: tickColor
                    })
                ]
            }),
            !hideYAxis && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("g", {
                transform: "translate(0, 10)",
                children: [
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("rect", {
                        width: "24",
                        height: "6",
                        rx: "3",
                        y: 0 * height / 5,
                        x: "96%",
                        fill: tickColor
                    }),
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("rect", {
                        width: "24",
                        height: "6",
                        rx: "3",
                        y: 1 * height / 5,
                        x: "96%",
                        fill: tickColor
                    }),
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("rect", {
                        width: "24",
                        height: "6",
                        rx: "3",
                        y: 2 * height / 5,
                        x: "96%",
                        fill: tickColor
                    }),
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("rect", {
                        width: "24",
                        height: "6",
                        rx: "3",
                        y: 3 * height / 5,
                        x: "96%",
                        fill: tickColor
                    }),
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("rect", {
                        width: "24",
                        height: "6",
                        rx: "3",
                        y: 4 * height / 5,
                        x: "96%",
                        fill: tickColor
                    })
                ]
            })
        ]
    });
}
function ChartLoadingStateMask({ type, height, id }) {
    const theme = (0,lib_styled_components__WEBPACK_IMPORTED_MODULE_7__/* .useTheme */ .Fg)();
    switch(type){
        case components_Charts_utils__WEBPACK_IMPORTED_MODULE_8__/* .ChartType */ .oX.TVL:
        case components_Charts_utils__WEBPACK_IMPORTED_MODULE_8__/* .ChartType */ .oX.PRICE:
            return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.Fragment, {
                children: [
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("defs", {
                        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("linearGradient", {
                            id: `${id}-gradient`,
                            x1: "0%",
                            y1: "0%",
                            x2: "100%",
                            y2: "0%",
                            children: [
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("stop", {
                                    offset: "0",
                                    stopColor: theme.neutral3,
                                    children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("animate", {
                                        attributeName: "offset",
                                        values: "-1;3",
                                        dur: "1.3s",
                                        repeatCount: "indefinite"
                                    })
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("stop", {
                                    offset: "0.5",
                                    stopColor: (0,polished__WEBPACK_IMPORTED_MODULE_9__/* .lighten */ .$n)(0.24, theme.neutral3),
                                    children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("animate", {
                                        attributeName: "offset",
                                        values: "-0.5;3.5",
                                        dur: "1.3s",
                                        repeatCount: "indefinite"
                                    })
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("stop", {
                                    offset: "1",
                                    stopColor: theme.neutral3,
                                    children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("animate", {
                                        attributeName: "offset",
                                        values: "0;4",
                                        dur: "1.3s",
                                        repeatCount: "indefinite"
                                    })
                                })
                            ]
                        })
                    }),
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("mask", {
                        id: id,
                        style: {
                            maskType: "alpha"
                        },
                        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("path", {
                            transform: "translate(5, 75)",
                            d: "M0 122.5L7.26 116.158L14.52 109.916L21.78 103.873L29.04 98.1233L36.3 92.7582L43.56 87.862L50.82 83.5121L58.08 79.7771L65.34 76.7159L72.6 74.3767L79.86 72.7964L87.12 72H94.38L101.64 72.7964L108.9 74.3767L116.16 76.7159L123.42 79.7771L130.68 83.5121L137.94 87.862L145.2 92.7582L152.46 98.1233L159.72 103.873L166.98 109.916L174.24 116.158L181.5 122.5L188.76 128.842L196.02 135.084L203.28 141.127L210.54 146.877L217.8 152.242L225.06 157.138L232.32 161.488L239.58 165.223L246.84 168.284L254.1 170.623L261.36 172.204L268.62 173H275.88L283.14 172.204L290.4 170.623L297.66 168.284L304.92 165.223L312.18 161.488L319.44 157.138L326.7 152.242L333.96 146.877L341.22 141.127L348.48 135.084L355.74 128.842L363 122.5L370.26 116.158L377.52 109.916L384.78 103.873L392.04 98.1233L399.3 92.7582L406.56 87.862L413.82 83.5121L421.08 79.7771L428.34 76.7159L435.6 74.3767L442.86 72.7964L450.12 72L457.38 72L464.64 72.7964L471.9 74.3767L479.16 76.7159L486.42 79.7771L493.68 83.5121L500.94 87.862L508.2 92.7582L515.46 98.1233L522.72 103.873L529.98 109.916L537.24 116.158L544.5 122.5L551.76 128.842L559.02 135.084L566.28 141.127L573.54 146.877L580.8 152.242L588.06 157.138L595.32 161.488L602.58 165.223L609.84 168.284L617.1 170.623L624.36 172.204L631.62 173H638.88L646.14 172.204L653.4 170.623L660.66 168.284L667.92 165.223L675.18 161.488L682.44 157.138L689.7 152.242L696.96 146.877L704.22 141.127L711.48 135.084L718.74 128.842L726 122.5",
                            stroke: "white",
                            strokeWidth: "4",
                            strokeLinecap: "round"
                        })
                    })
                ]
            });
        case components_Charts_utils__WEBPACK_IMPORTED_MODULE_8__/* .ChartType */ .oX.VOLUME:
            return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.Fragment, {
                children: [
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("defs", {
                        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("linearGradient", {
                            id: `${id}-gradient`,
                            x1: "0%",
                            y1: "0%",
                            x2: "100%",
                            y2: "0%",
                            children: [
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("stop", {
                                    offset: "0",
                                    stopColor: theme.neutral3,
                                    children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("animate", {
                                        attributeName: "offset",
                                        values: "-0.2;3.3",
                                        dur: "1.3s",
                                        repeatCount: "indefinite"
                                    })
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("stop", {
                                    offset: "0.1",
                                    stopColor: (0,polished__WEBPACK_IMPORTED_MODULE_9__/* .lighten */ .$n)(0.05, theme.neutral3),
                                    children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("animate", {
                                        attributeName: "offset",
                                        values: "-0.1;3.4",
                                        dur: "1.3s",
                                        repeatCount: "indefinite"
                                    })
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("stop", {
                                    offset: "0.2",
                                    stopColor: theme.neutral3,
                                    children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("animate", {
                                        attributeName: "offset",
                                        values: "0;3.5",
                                        dur: "1.3s",
                                        repeatCount: "indefinite"
                                    })
                                })
                            ]
                        })
                    }),
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("mask", {
                        id: id,
                        style: {
                            maskType: "alpha"
                        },
                        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("g", {
                            transform: `translate(0, ${height - 30}) scale(1,-1)`,
                            children: [
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("rect", {
                                    rx: "3",
                                    width: "9%",
                                    height: "15%",
                                    x: "0.0%",
                                    fill: "white"
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("rect", {
                                    rx: "3",
                                    width: "9%",
                                    height: "30%",
                                    x: "9.2%",
                                    fill: "white"
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("rect", {
                                    rx: "3",
                                    width: "9%",
                                    height: "45%",
                                    x: "18.4%",
                                    fill: "white"
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("rect", {
                                    rx: "3",
                                    width: "9%",
                                    height: "60%",
                                    x: "27.6%",
                                    fill: "white"
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("rect", {
                                    rx: "3",
                                    width: "9%",
                                    height: "45%",
                                    x: "36.8%",
                                    fill: "white"
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("rect", {
                                    rx: "3",
                                    width: "9%",
                                    height: "30%",
                                    x: "46.0%",
                                    fill: "white"
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("rect", {
                                    rx: "3",
                                    width: "9%",
                                    height: "15%",
                                    x: "55.2%",
                                    fill: "white"
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("rect", {
                                    rx: "3",
                                    width: "9%",
                                    height: "30%",
                                    x: "64.4%",
                                    fill: "white"
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("rect", {
                                    rx: "3",
                                    width: "9%",
                                    height: "45%",
                                    x: "73.6%",
                                    fill: "white"
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("rect", {
                                    rx: "3",
                                    width: "9%",
                                    height: "60%",
                                    x: "82.8%",
                                    fill: "white"
                                })
                            ]
                        })
                    })
                ]
            });
        default:
            return null;
    }
}
function ChartSkeleton({ errorText, height, type, dim, hideYAxis }) {
    const theme = (0,lib_styled_components__WEBPACK_IMPORTED_MODULE_7__/* .useTheme */ .Fg)();
    const neutral3Opacified = theme.neutral3;
    const fillColor = errorText || dim ? neutral3Opacified : theme.neutral3;
    const tickColor = errorText ? (0,ui_src_theme__WEBPACK_IMPORTED_MODULE_10__/* .opacify */ .j)(12.5, theme.neutral3) : neutral3Opacified;
    const maskId = `mask-${type}-${height}`;
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
        className: _cn2,
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("svg", {
                width: "100%",
                height: height,
                xmlns: "http://www.w3.org/2000/svg",
                fill: "none",
                children: [
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ChartSkeletonAxes, {
                        height: height,
                        fillColor: fillColor,
                        tickColor: tickColor,
                        hideYAxis: hideYAxis
                    }),
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ChartLoadingStateMask, {
                        id: maskId,
                        type: type,
                        height: height
                    }),
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("g", {
                        mask: `url(#${maskId})`,
                        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("rect", {
                            width: "94%",
                            height: height,
                            rx: "4",
                            fill: errorText ? fillColor : `url(#${maskId}-gradient)`
                        })
                    })
                ]
            }),
            errorText && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ChartErrorView, {
                children: errorText
            })
        ]
    });
}
__webpack_require__(443730);


/***/ }),

/***/ 835209:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   V: () => (/* binding */ getPriceBounds),
/* harmony export */   x: () => (/* binding */ getCandlestickPriceBounds)
/* harmony export */ });

function getPriceBounds(prices) {
    if (!prices.length) {
        return {
            min: 0,
            max: 0
        };
    }
    let min = prices[0].value;
    let max = prices[0].value;
    for (const pricePoint of prices){
        if (pricePoint.value < min) {
            min = pricePoint.value;
        }
        if (pricePoint.value > max) {
            max = pricePoint.value;
        }
    }
    return {
        min,
        max
    };
}
function getCandlestickPriceBounds(data) {
    if (!data.length) {
        return {
            min: 0,
            max: 0
        };
    }
    let min = data[0].low;
    let max = data[0].high;
    for (const dataPoint of data){
        if (dataPoint.low < min) {
            min = dataPoint.low;
        }
        if (dataPoint.high > max) {
            max = dataPoint.high;
        }
    }
    return {
        min,
        max
    };
}


/***/ })

}]);