"use strict";
(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[4275,1359,9058],{

/***/ 558656:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 600350:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 3975:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 926531:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 20096:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 199962:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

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


/***/ }),

/***/ 117497:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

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

/***/ 293575:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {


// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  Z: () => (/* binding */ Liquidity_LPIncentiveFeeStatTooltip)
});

// EXTERNAL MODULE: ../../node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(384250);
// EXTERNAL MODULE: ./src/components/Logo/CurrencyLogo.tsx
var CurrencyLogo = __webpack_require__(468445);
// EXTERNAL MODULE: ./src/components/LpIncentives/constants.ts
var constants = __webpack_require__(863445);
// EXTERNAL MODULE: ../../node_modules/react-i18next/dist/es/index.js + 15 modules
var es = __webpack_require__(439891);
// EXTERNAL MODULE: ../../packages/ui/src/components/layout/Flex.tsx
var Flex = __webpack_require__(27026);
// EXTERNAL MODULE: ../../packages/ui/src/components/text/Text.tsx + 1 modules
var Text = __webpack_require__(820503);
// EXTERNAL MODULE: ../../node_modules/react-native-svg/lib/module/index.js + 14 modules
var lib_module = __webpack_require__(7182);
// EXTERNAL MODULE: ../../packages/ui/src/components/factories/createIcon.tsx + 1 modules
var createIcon = __webpack_require__(619695);
;// CONCATENATED MODULE: ../../packages/ui/src/components/icons/Magic.tsx




const [Magic, AnimatedMagic] = (0,createIcon/* createIcon */.I)({
    name: "Magic",
    getIcon: (props)=>/*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Svg */.ny, {
            viewBox: "0 0 18 19",
            fill: "none",
            ...props,
            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Path */.y$, {
                d: "M9.01511 16.2499C8.85761 16.2499 8.7151 16.1449 8.6701 15.9949L8.1151 14.0599C7.6126 12.2824 6.22509 10.9024 4.44759 10.3999L2.50512 9.84487C2.31762 9.79237 2.2051 9.59737 2.2576 9.40987C2.2876 9.28987 2.38512 9.19987 2.50512 9.16237L4.44759 8.60736C6.22509 8.10486 7.6126 6.72486 8.1151 4.94736L8.6701 3.01237C8.7226 2.82487 8.91762 2.71237 9.11262 2.76487C9.23262 2.80237 9.32258 2.89237 9.36008 3.01237L9.91508 4.94736C10.4176 6.72486 11.8051 8.10486 13.5826 8.60736L15.5251 9.16237C15.7126 9.23737 15.8026 9.45487 15.7276 9.64237C15.6901 9.73237 15.6151 9.80737 15.5251 9.84487L13.5826 10.3999C11.8051 10.9024 10.4176 12.2899 9.91508 14.0599L9.36008 15.9949C9.31508 16.1449 9.17261 16.2499 9.01511 16.2499ZM4.38012 16.1749L4.5526 15.5899C4.7026 15.0574 5.12258 14.6449 5.65508 14.4949L6.2401 14.3299C6.3001 14.3074 6.32262 14.2399 6.30012 14.1874C6.28512 14.1574 6.2701 14.1424 6.2401 14.1274L5.65508 13.9624C5.12258 13.8124 4.7026 13.3999 4.5526 12.8674L4.38012 12.2824C4.36512 12.2224 4.30508 12.1924 4.24508 12.2074C4.20758 12.2149 4.1851 12.2449 4.1701 12.2824L4.00512 12.8674C3.85512 13.3999 3.43509 13.8124 2.90259 13.9624L2.31762 14.1274C2.25762 14.1424 2.22759 14.2024 2.24259 14.2624C2.25009 14.2999 2.28012 14.3224 2.31762 14.3374L2.90259 14.5024C3.43509 14.6524 3.85512 15.0649 4.00512 15.5974L4.1701 16.1824C4.1851 16.2424 4.24509 16.2724 4.30509 16.2574C4.34259 16.2499 4.36512 16.2199 4.38012 16.1824V16.1749ZM14.4751 5.39737L14.5876 5.00736C14.6851 4.65486 14.9626 4.37736 15.3226 4.27986L15.7126 4.16737C15.7501 4.15237 15.7651 4.10736 15.7501 4.06986C15.7426 4.05486 15.7276 4.03987 15.7126 4.03237L15.3226 3.91986C14.9701 3.82236 14.6926 3.54486 14.5876 3.19236L14.4751 2.80237C14.4676 2.76487 14.4226 2.74236 14.3851 2.75736C14.3626 2.75736 14.3476 2.77987 14.3401 2.80237L14.2276 3.19236C14.1301 3.54486 13.8526 3.82236 13.4926 3.91986L13.1026 4.03237C13.0651 4.03987 13.0426 4.08487 13.0576 4.12237C13.0576 4.14487 13.0801 4.15987 13.1026 4.16737L13.4926 4.27986C13.8451 4.37736 14.1226 4.65486 14.2276 5.00736L14.3401 5.39737C14.3476 5.43487 14.3926 5.45736 14.4301 5.44236C14.4526 5.44236 14.4676 5.41987 14.4751 5.39737Z",
                fill: "#FF37C7"
            })
        })
});

// EXTERNAL MODULE: ../../packages/uniswap/src/components/CurrencyLogo/SplitLogo.tsx
var SplitLogo = __webpack_require__(678811);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/types.ts
var types = __webpack_require__(468799);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/language/LocalizationContext.tsx
var LocalizationContext = __webpack_require__(610889);
;// CONCATENATED MODULE: ./src/components/Liquidity/LPIncentiveFeeStatTooltip.tsx


const _cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexDirection-column _pt-t-space-spa94665587 _flexShrink-0 ";








function LPIncentiveFeeStatTooltip({ currency0Info, currency1Info, poolApr, lpIncentiveRewardApr, totalApr, chainId = types.UniverseChainId.Mainnet }) {
    const { t } = (0,es.useTranslation)();
    const { formatPercent } = (0,LocalizationContext.useLocalizationContext)();
    const displayPoolApr = poolApr ? formatPercent(poolApr) : "-";
    const displayRewardApr = lpIncentiveRewardApr ? formatPercent(lpIncentiveRewardApr) : "-";
    const displayTotalApr = totalApr ? formatPercent(totalApr) : "-";
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(Flex.Flex, {
        flexDirection: "column",
        gap: "$spacing4",
        id: "boosted-apr-tooltip",
        pt: "$spacing8",
        pb: 5,
        px: "$spacing4",
        maxWidth: 256,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsxs)(TooltipRow, {
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(TooltipLabel, {
                        icon: /*#__PURE__*/ (0,jsx_runtime.jsx)(SplitLogo.SplitLogo, {
                            inputCurrencyInfo: currency0Info,
                            outputCurrencyInfo: currency1Info,
                            size: 12,
                            chainId: chainId
                        }),
                        label: t("pool.aprText")
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                        variant: "body4",
                        color: "$neutral1",
                        flexShrink: 0,
                        children: displayPoolApr
                    })
                ]
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsxs)(TooltipRow, {
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(TooltipLabel, {
                        icon: /*#__PURE__*/ (0,jsx_runtime.jsx)(CurrencyLogo/* default */.Z, {
                            currency: constants.LP_INCENTIVES_REWARD_TOKEN,
                            size: 12
                        }),
                        label: t("pool.rewardAPR")
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                        variant: "body4",
                        color: "$neutral1",
                        flexShrink: 0,
                        children: displayRewardApr
                    })
                ]
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsxs)(TooltipRow, {
                backgroundColor: "$accent2",
                borderBottomLeftRadius: "$rounded6",
                borderBottomRightRadius: "$rounded6",
                alignItems: "center",
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(TooltipLabel, {
                        icon: /*#__PURE__*/ (0,jsx_runtime.jsx)(Magic, {
                            size: "$icon.12",
                            color: "$accent1"
                        }),
                        label: t("pool.totalAPR"),
                        color: "$accent1",
                        alignItems: "center"
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                        variant: "body4",
                        color: "$accent1",
                        flexShrink: 0,
                        children: displayTotalApr
                    })
                ]
            })
        ]
    });
}
/* harmony default export */ const Liquidity_LPIncentiveFeeStatTooltip = (LPIncentiveFeeStatTooltip);
const TooltipRow = ({ children, backgroundColor, borderBottomLeftRadius, borderBottomRightRadius, alignItems = "flex-start" })=>/*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
        row: true,
        justifyContent: "space-between",
        alignItems: alignItems,
        px: "$spacing8",
        minHeight: "$spacing24",
        gap: "$spacing8",
        backgroundColor: backgroundColor,
        borderBottomLeftRadius: borderBottomLeftRadius,
        borderBottomRightRadius: borderBottomRightRadius,
        children: children
    });
const TooltipLabel = ({ icon, label, color = "$neutral2", alignItems = "flex-start" })=>/*#__PURE__*/ (0,jsx_runtime.jsxs)(Flex.Flex, {
        row: true,
        alignItems: alignItems,
        gap: "$spacing6",
        flex: 1,
        maxWidth: "80%",
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                className: _cn,
                children: icon
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                variant: "body4",
                color: color,
                flex: 1,
                numberOfLines: 0,
                children: label
            })
        ]
    });
__webpack_require__(3975);


/***/ }),

/***/ 863445:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   LP_INCENTIVES_REWARD_TOKEN: () => (/* binding */ LP_INCENTIVES_REWARD_TOKEN),
/* harmony export */   X: () => (/* binding */ LP_INCENTIVES_CHAIN_ID)
/* harmony export */ });
/* harmony import */ var uniswap_src_constants_tokens__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(167759);
/* harmony import */ var uniswap_src_features_chains_types__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(468799);



const LP_INCENTIVES_CHAIN_ID = uniswap_src_features_chains_types__WEBPACK_IMPORTED_MODULE_0__.UniverseChainId.Mainnet;
const LP_INCENTIVES_REWARD_TOKEN = uniswap_src_constants_tokens__WEBPACK_IMPORTED_MODULE_1__.UNI[LP_INCENTIVES_CHAIN_ID];


/***/ }),

/***/ 827721:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   Z: () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var components_Modal_GetHelpHeader__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(548723);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(439891);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(820503);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(725563);
/* harmony import */ var ui_src_components_icons_AlertTriangleFilled__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(364430);
/* harmony import */ var uniswap_src_components_modals_Modal__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(547314);
/* harmony import */ var uniswap_src_features_telemetry_constants__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(601743);
/* harmony import */ var uniswap_src_features_telemetry_constants__WEBPACK_IMPORTED_MODULE_3___default = /*#__PURE__*/__webpack_require__.n(uniswap_src_features_telemetry_constants__WEBPACK_IMPORTED_MODULE_3__);


const _cn2 = "  _display-flex _alignItems-center _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _justifyContent-center _backgroundColor-surface2 _borderTopLeftRadius-t-radius-ro291586453 _borderTopRightRadius-t-radius-ro291586453 _borderBottomRightRadius-t-radius-ro291586453 _borderBottomLeftRadius-t-radius-ro291586453 _pt-t-space-spa1360334080 _pr-t-space-spa1360334080 _pb-t-space-spa1360334080 _pl-t-space-spa1360334080 _mt-t-space-spa1360334076 _mb-t-space-spa94665593 ";
const _cn = "  _display-flex _alignItems-center _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _justifyContent-center _gap-t-space-gap1569 _pr-t-space-spa1360334047 _pl-t-space-spa1360334047 _pt-t-space-spa1360334047 _pb-t-space-spa1360334047 ";






function NotFoundModal({ title, description, isOpen, closeModal }) {
    const { t } = (0,react_i18next__WEBPACK_IMPORTED_MODULE_1__.useTranslation)();
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(uniswap_src_components_modals_Modal__WEBPACK_IMPORTED_MODULE_2__.Modal, {
        name: uniswap_src_features_telemetry_constants__WEBPACK_IMPORTED_MODULE_3__.ModalName.NotFound,
        isModalOpen: isOpen,
        onClose: closeModal,
        padding: 0,
        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
            className: _cn,
            children: [
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Modal_GetHelpHeader__WEBPACK_IMPORTED_MODULE_4__/* .GetHelpHeader */ .f, {
                    closeModal: closeModal
                }),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
                    className: _cn2,
                    children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src_components_icons_AlertTriangleFilled__WEBPACK_IMPORTED_MODULE_5__.AlertTriangleFilled, {
                        color: "$neutral3",
                        size: "$icon.24"
                    })
                }),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
                    textAlign: "center",
                    variant: "heading3",
                    children: title
                }),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
                    color: "$neutral2",
                    textAlign: "center",
                    variant: "body2",
                    children: description
                }),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_7__/* .Button */ .z, {
                    mt: "$spacing16",
                    size: "large",
                    onPress: closeModal,
                    children: t("common.button.goBack")
                })
            ]
        })
    });
}
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = (NotFoundModal);
__webpack_require__(558656);


/***/ }),

/***/ 599058:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var components_NotFoundModal_NotFoundModal__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(827721);
/* harmony import */ var hooks_useModalState__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(101033);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(439891);
/* harmony import */ var uniswap_src_features_telemetry_constants__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(601743);
/* harmony import */ var uniswap_src_features_telemetry_constants__WEBPACK_IMPORTED_MODULE_3___default = /*#__PURE__*/__webpack_require__.n(uniswap_src_features_telemetry_constants__WEBPACK_IMPORTED_MODULE_3__);






function PoolNotFoundModal() {
    const { t } = (0,react_i18next__WEBPACK_IMPORTED_MODULE_1__.useTranslation)();
    const { isOpen, closeModal } = (0,hooks_useModalState__WEBPACK_IMPORTED_MODULE_2__/* .useModalState */ .X)(uniswap_src_features_telemetry_constants__WEBPACK_IMPORTED_MODULE_3__.ModalName.PoolNotFound);
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_NotFoundModal_NotFoundModal__WEBPACK_IMPORTED_MODULE_4__/* ["default"] */ .Z, {
        isOpen: isOpen,
        closeModal: closeModal,
        title: t("pool.notFound.title"),
        description: t("pool.notFound.description")
    });
}
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = (PoolNotFoundModal);


/***/ }),

/***/ 231359:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var components_NotFoundModal_NotFoundModal__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(827721);
/* harmony import */ var hooks_useModalState__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(101033);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(439891);
/* harmony import */ var uniswap_src_features_telemetry_constants__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(601743);
/* harmony import */ var uniswap_src_features_telemetry_constants__WEBPACK_IMPORTED_MODULE_3___default = /*#__PURE__*/__webpack_require__.n(uniswap_src_features_telemetry_constants__WEBPACK_IMPORTED_MODULE_3__);






function TokenNotFoundModal() {
    const { t } = (0,react_i18next__WEBPACK_IMPORTED_MODULE_1__.useTranslation)();
    const { isOpen, closeModal } = (0,hooks_useModalState__WEBPACK_IMPORTED_MODULE_2__/* .useModalState */ .X)(uniswap_src_features_telemetry_constants__WEBPACK_IMPORTED_MODULE_3__.ModalName.TokenNotFound);
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_NotFoundModal_NotFoundModal__WEBPACK_IMPORTED_MODULE_4__/* ["default"] */ .Z, {
        isOpen: isOpen,
        closeModal: closeModal,
        title: t("token.notFound.title"),
        description: t("token.notFound.description")
    });
}
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = (TokenNotFoundModal);


/***/ }),

/***/ 364171:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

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


/***/ }),

/***/ 968612:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   c: () => (/* binding */ useUpdateManualOutage),
/* harmony export */   r: () => (/* binding */ manualChainOutageAtom)
/* harmony export */ });
/* harmony import */ var jotai__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(677494);
/* harmony import */ var jotai__WEBPACK_IMPORTED_MODULE_2___default = /*#__PURE__*/__webpack_require__.n(jotai__WEBPACK_IMPORTED_MODULE_2__);
/* harmony import */ var jotai_utils__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(780387);
/* harmony import */ var jotai_utils__WEBPACK_IMPORTED_MODULE_1___default = /*#__PURE__*/__webpack_require__.n(jotai_utils__WEBPACK_IMPORTED_MODULE_1__);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(566112);
/* harmony import */ var uniswap_src_data_graphql_uniswap_data_api_generated_types_and_hooks__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(58175);





const manualChainOutageAtom = (0,jotai_utils__WEBPACK_IMPORTED_MODULE_1__.atomWithReset)(void 0);
function useUpdateManualOutage({ chainId, errorV3, errorV2 }) {
    const setManualOutage = (0,jotai__WEBPACK_IMPORTED_MODULE_2__.useSetAtom)(manualChainOutageAtom);
    const resetManualOutage = (0,jotai_utils__WEBPACK_IMPORTED_MODULE_1__.useResetAtom)(manualChainOutageAtom);
    (0,react__WEBPACK_IMPORTED_MODULE_0__.useEffect)(()=>{
        resetManualOutage();
        if (errorV3 && chainId) {
            setManualOutage({
                chainId
            });
        } else if (errorV2 && chainId) {
            setManualOutage({
                chainId,
                version: uniswap_src_data_graphql_uniswap_data_api_generated_types_and_hooks__WEBPACK_IMPORTED_MODULE_3__.ProtocolVersion.V2
            });
        }
    }, [
        chainId,
        errorV3,
        errorV2,
        resetManualOutage,
        setManualOutage
    ]);
}


/***/ }),

/***/ 487342:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   l: () => (/* binding */ dedupePoolTransactions)
/* harmony export */ });
/* unused harmony export poolTransactionDedupeKey */
/* harmony import */ var uniswap_src_data_graphql_uniswap_data_api_generated_types_and_hooks__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(58175);


const PROTOCOL_RANK = {
    [uniswap_src_data_graphql_uniswap_data_api_generated_types_and_hooks__WEBPACK_IMPORTED_MODULE_0__.ProtocolVersion.V2]: 2,
    [uniswap_src_data_graphql_uniswap_data_api_generated_types_and_hooks__WEBPACK_IMPORTED_MODULE_0__.ProtocolVersion.V3]: 3,
    [uniswap_src_data_graphql_uniswap_data_api_generated_types_and_hooks__WEBPACK_IMPORTED_MODULE_0__.ProtocolVersion.V4]: 4
};
function poolTransactionDedupeKey(tx) {
    var _tx_hash;
    if (tx.id) {
        return tx.id.toLowerCase();
    }
    const hash = (_tx_hash = tx.hash) === null || _tx_hash === void 0 ? void 0 : _tx_hash.toLowerCase();
    if (hash) {
        return `${tx.chain}:${hash}`;
    }
    return `${tx.chain}:${tx.timestamp}:${hash ?? "unknown"}`;
}
function dedupePoolTransactions(transactions) {
    const byKey = /* @__PURE__ */ new Map();
    for (const tx of transactions){
        const key = poolTransactionDedupeKey(tx);
        const existing = byKey.get(key);
        if (!existing) {
            byKey.set(key, tx);
            continue;
        }
        const existingRank = PROTOCOL_RANK[existing.protocolVersion] ?? 0;
        const nextRank = PROTOCOL_RANK[tx.protocolVersion] ?? 0;
        if (nextRank > existingRank) {
            byKey.set(key, tx);
        }
    }
    return Array.from(byKey.values());
}


/***/ }),

/***/ 931205:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   AL: () => (/* binding */ protocolTransactionFetchMoreConfig),
/* harmony export */   DO: () => (/* binding */ asApolloTransactionFetchMore),
/* harmony export */   p: () => (/* binding */ runMultiProtocolTransactionFetchMore)
/* harmony export */ });
/* unused harmony exports areLoadingMoreSlotsIdle, clearLoadingMoreSlot, maybeFinishPagedLoad, getLastTransactionTimestampCursor, runProtocolFetchMore */

function areLoadingMoreSlotsIdle(slots) {
    return slots.every((slot)=>!slot.current);
}
function clearLoadingMoreSlot(slot) {
    slot.current = false;
}
function maybeFinishPagedLoad(slots, onComplete) {
    if (areLoadingMoreSlotsIdle(slots)) {
        var _onComplete;
        (_onComplete = onComplete) === null || _onComplete === void 0 ? void 0 : _onComplete();
    }
}
function getLastTransactionTimestampCursor(transactions) {
    var _transactions;
    if (!((_transactions = transactions) === null || _transactions === void 0 ? void 0 : _transactions.length)) {
        return void 0;
    }
    for(let i = transactions.length - 1; i >= 0; i--){
        var _transactions_i;
        const cursor = (_transactions_i = transactions[i]) === null || _transactions_i === void 0 ? void 0 : _transactions_i.timestamp;
        if (typeof cursor === "number") {
            return cursor;
        }
    }
    return void 0;
}
function protocolTransactionFetchMoreConfig(config) {
    return config;
}
function asApolloTransactionFetchMore(fetchMore) {
    return fetchMore;
}
function runMultiProtocolTransactionFetchMore(configs, onComplete) {
    const activeSlots = [];
    for (const config of configs){
        const cursor = getLastTransactionTimestampCursor(config.transactions);
        if (cursor === void 0) {
            continue;
        }
        activeSlots.push(config.slot);
        config.slot.current = true;
        runProtocolFetchMore(config.slot, activeSlots, config.fetchMore, {
            variables: config.buildVariables(cursor),
            updateQuery: (prev, options)=>{
                const next = config.updateQuery(prev, options);
                clearLoadingMoreSlot(config.slot);
                maybeFinishPagedLoad(activeSlots, onComplete);
                return next;
            }
        }, onComplete);
    }
    if (activeSlots.length === 0) {
        var _onComplete;
        (_onComplete = onComplete) === null || _onComplete === void 0 ? void 0 : _onComplete();
        return false;
    }
    return true;
}
function runProtocolFetchMore(slot, allSlots, fetchMore, options, onComplete) {
    void fetchMore(options).catch(()=>void 0).finally(()=>{
        if (slot.current) {
            clearLoadingMoreSlot(slot);
            maybeFinishPagedLoad(allSlots, onComplete);
        }
    });
}


/***/ }),

/***/ 577747:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

// ESM COMPAT FLAG
__webpack_require__.r(__webpack_exports__);

// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  "default": () => (/* binding */ pages_Explore)
});

// EXTERNAL MODULE: ../../node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(384250);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/events.ts
var events = __webpack_require__(478350);
// EXTERNAL MODULE: ./src/components/NotFoundModal/PoolNotFoundModal.tsx
var PoolNotFoundModal = __webpack_require__(599058);
// EXTERNAL MODULE: ./src/components/NotFoundModal/TokenNotFoundModal.tsx
var TokenNotFoundModal = __webpack_require__(231359);
// EXTERNAL MODULE: ./src/components/Pools/PoolTable/PoolTable.tsx
var PoolTable = __webpack_require__(697871);
// EXTERNAL MODULE: ./src/components/Tokens/TokenTable/index.tsx + 12 modules
var TokenTable = __webpack_require__(231519);
// EXTERNAL MODULE: ./src/components/DropdownSelector/index.tsx + 1 modules
var DropdownSelector = __webpack_require__(391492);
// EXTERNAL MODULE: ./src/components/Logo/ChainLogo.tsx
var ChainLogo = __webpack_require__(653619);
// EXTERNAL MODULE: ../../node_modules/styled-components/dist/styled-components.browser.esm.js + 2 modules
var styled_components_browser_esm = __webpack_require__(497596);
// EXTERNAL MODULE: ./src/pages/Explore/constants.ts
var constants = __webpack_require__(395817);
// EXTERNAL MODULE: ./src/pages/Explore/redirects.tsx
var redirects = __webpack_require__(985443);
// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
// EXTERNAL MODULE: ../../node_modules/react-feather/dist/icons/check.js
var check = __webpack_require__(601495);
// EXTERNAL MODULE: ../../node_modules/react-i18next/dist/es/index.js + 15 modules
var es = __webpack_require__(439891);
// EXTERNAL MODULE: ../../node_modules/react-router/dist/index.js
var dist = __webpack_require__(656894);
// EXTERNAL MODULE: ./src/theme/components/styles/ellipsis.tsx
var ellipsis = __webpack_require__(582034);
// EXTERNAL MODULE: ../../node_modules/@tamagui/web/dist/esm/styled.mjs + 2 modules
var styled = __webpack_require__(56250);
// EXTERNAL MODULE: ../../packages/ui/src/components/layout/Flex.tsx
var Flex = __webpack_require__(27026);
// EXTERNAL MODULE: ../../node_modules/@tamagui/scroll-view/dist/esm/ScrollView.mjs
var ScrollView = __webpack_require__(65457);
// EXTERNAL MODULE: ../../packages/ui/src/components/text/ElementAfterText.tsx + 1 modules
var ElementAfterText = __webpack_require__(437017);
// EXTERNAL MODULE: ../../node_modules/@tamagui/web/dist/esm/hooks/useMedia.mjs
var useMedia = __webpack_require__(761321);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/CurrencyLogo/NetworkLogo.tsx
var NetworkLogo = __webpack_require__(357807);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/badge/Badge.tsx
var Badge = __webpack_require__(557768);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/pill/NewTag.tsx
var NewTag = __webpack_require__(477745);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/chainInfo.ts + 16 modules
var chains_chainInfo = __webpack_require__(136859);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/hooks/useEnabledChains.ts + 1 modules
var useEnabledChains = __webpack_require__(974077);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/hooks/useNewChainIds.ts
var useNewChainIds = __webpack_require__(492007);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/hooks/useOrderedChainIds.ts
var useOrderedChainIds = __webpack_require__(733458);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/hooks/useSupportedChainId.ts
var useSupportedChainId = __webpack_require__(432623);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/types.ts
var types = __webpack_require__(468799);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/utils.ts
var utils = __webpack_require__(872765);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/Trace.tsx
var Trace = __webpack_require__(720720);
// EXTERNAL MODULE: ./src/utils/chainParams.ts
var chainParams = __webpack_require__(619887);
;// CONCATENATED MODULE: ./src/components/Tokens/TokenTable/NetworkFilter.tsx


const _cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column ";


























const NetworkLabel = (0,styled/* styled */.z)(Flex.Flex, {
    flexDirection: "row",
    alignItems: "center",
    gap: "$gap8"
});
const StyledDropdown = {
    maxHeight: 350,
    minWidth: 256,
    px: 0
};
function TableNetworkFilter({ showMultichainOption = true }) {
    const [isMenuOpen, toggleMenu] = (0,react.useState)(false);
    const isSupportedChainCallback = (0,useSupportedChainId.useIsSupportedChainIdCallback)();
    const { isTestnetModeEnabled } = (0,useEnabledChains.useEnabledChains)();
    const orderedChainIds = (0,useOrderedChainIds/* useOrderedChainIds */.T)(types.ALL_CHAIN_IDS);
    const exploreParams = (0,redirects/* useExploreParams */.X)();
    const currentChainId = (0,chainParams/* useChainIdFromUrlParam */._4)();
    const tab = exploreParams.tab;
    const media = (0,useMedia/* useMedia */.GS)();
    const tableNetworkItemRenderer = (0,react.useCallback)((chainId, index)=>{
        if (!isSupportedChainCallback(chainId)) {
            return null;
        }
        const chainInfo = (0,chains_chainInfo.getChainInfo)(chainId);
        const supported = (0,utils.isBackendSupportedChainId)(chainId);
        return /*#__PURE__*/ (0,jsx_runtime.jsx)(TableNetworkItem, {
            chainInfo: chainInfo,
            toggleMenu: toggleMenu,
            tab: tab,
            unsupported: !supported
        }, `network-filter-${chainId}-${index ?? ""}`);
    }, [
        isSupportedChainCallback,
        tab
    ]);
    return /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
        className: _cn,
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Trace["default"], {
            modal: events.ModalName.NetworkSelector,
            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(DropdownSelector/* DropdownSelector */.u, {
                isOpen: isMenuOpen,
                toggleOpen: toggleMenu,
                menuLabel: /*#__PURE__*/ (0,jsx_runtime.jsx)(NetworkLabel, {
                    children: (!currentChainId || !isSupportedChainCallback(currentChainId)) && showMultichainOption ? /*#__PURE__*/ (0,jsx_runtime.jsx)(NetworkLogo.NetworkLogo, {
                        chainId: null
                    }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(ChainLogo/* ChainLogo */.E, {
                        chainId: currentChainId ?? types.UniverseChainId.Mainnet,
                        size: 20,
                        testId: "tokens-network-filter-selected"
                    })
                }),
                buttonStyle: {
                    height: 40
                },
                dropdownStyle: StyledDropdown,
                adaptToSheet: true,
                allowFlip: true,
                alignRight: !media.lg,
                children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(ScrollView/* ScrollView */.p, {
                    px: "$spacing8",
                    children: [
                        showMultichainOption && /*#__PURE__*/ (0,jsx_runtime.jsx)(TableNetworkItem, {
                            chainInfo: null,
                            toggleMenu: toggleMenu,
                            tab: tab
                        }),
                        orderedChainIds.filter(utils.isBackendSupportedChainId).filter((c)=>!(0,utils.isTestnetChain)(c)).map((chainId, index)=>tableNetworkItemRenderer(chainId, index)),
                        isTestnetModeEnabled ? orderedChainIds.filter(utils.isBackendSupportedChainId).filter(utils.isTestnetChain).map((chainId, index)=>tableNetworkItemRenderer(chainId, index)) : null,
                        orderedChainIds.filter((c)=>!(0,utils.isBackendSupportedChainId)(c) && !(0,utils.isTestnetChain)(c)).map((chainId, index)=>tableNetworkItemRenderer(chainId, index))
                    ]
                })
            })
        })
    });
}
const TableNetworkItem = /*#__PURE__*/ (0,react.memo)(function TableNetworkItem2({ chainInfo, toggleMenu, tab, unsupported }) {
    var _currentChainInfo, _currentChainInfo1, _currentChainInfo2;
    const navigate = (0,dist/* useNavigate */.s0)();
    const theme = (0,styled_components_browser_esm/* useTheme */.Fg)();
    const { t } = (0,es.useTranslation)();
    const exploreParams = (0,redirects/* useExploreParams */.X)();
    const urlChainId = (0,chainParams/* useChainIdFromUrlParam */._4)();
    const currentChainInfo = urlChainId ? (0,chains_chainInfo.getChainInfo)(urlChainId) : void 0;
    const newChains = (0,useNewChainIds.useNewChainIds)();
    const isAllNetworks = chainInfo === null;
    const chainId = isAllNetworks ? void 0 : chainInfo.id;
    const isNew = chainId && newChains.includes(chainId);
    const chainName = chainId ? (0,utils.toGraphQLChain)(chainId) : "All networks";
    const chainUrlParam = chainId ? (0,chainParams/* getChainUrlParam */.C)(chainId) : "";
    const isCurrentChain = isAllNetworks ? !currentChainInfo : ((_currentChainInfo = currentChainInfo) === null || _currentChainInfo === void 0 ? void 0 : _currentChainInfo.id) === chainId && exploreParams.chainName;
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Trace["default"], {
        logPress: true,
        page: events.InterfacePageName.EXPLORE_PAGE,
        properties: {
            tab,
            chain: chainName.toString(),
            previousConnectedChain: ((_currentChainInfo1 = currentChainInfo) === null || _currentChainInfo1 === void 0 ? void 0 : _currentChainInfo1.id) ? (0,utils.toGraphQLChain)((_currentChainInfo2 = currentChainInfo) === null || _currentChainInfo2 === void 0 ? void 0 : _currentChainInfo2.id) : "All networks"
        },
        children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(DropdownSelector/* InternalMenuItem */.f, {
            "data-testid": `tokens-network-filter-option-${chainName.toLowerCase()}`,
            disabled: unsupported,
            onPress: ()=>{
                !unsupported && navigate(`/explore/${tab ?? constants/* ExploreTab */.g.Tokens}${!isAllNetworks ? `/${chainUrlParam}` : ""}`);
                toggleMenu(false);
            },
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsxs)(NetworkLabel, {
                    children: [
                        isAllNetworks ? /*#__PURE__*/ (0,jsx_runtime.jsx)(NetworkLogo.NetworkLogo, {
                            chainId: null
                        }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(ChainLogo/* ChainLogo */.E, {
                            chainId: chainId ?? types.UniverseChainId.Mainnet,
                            size: 20
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(ElementAfterText/* ElementAfterText */.E, {
                            text: isAllNetworks ? t("transaction.network.all") : chainInfo.label,
                            textProps: {
                                variant: "body2",
                                ...ellipsis/* EllipsisTamaguiStyle */.w
                            },
                            element: isNew && !unsupported ? /*#__PURE__*/ (0,jsx_runtime.jsx)(NewTag.NewTag, {}) : void 0
                        })
                    ]
                }),
                unsupported ? /*#__PURE__*/ (0,jsx_runtime.jsx)(Badge["default"], {
                    fontSize: 10,
                    children: t("settings.setting.beta.tooltip")
                }) : isCurrentChain ? /*#__PURE__*/ (0,jsx_runtime.jsx)(check/* default */.Z, {
                    size: 16,
                    color: theme.accent1
                }) : null
            ]
        })
    });
});
__webpack_require__(20096);

// EXTERNAL MODULE: ./src/assets/svg/search.svg
var search = __webpack_require__(641942);
// EXTERNAL MODULE: ./src/components/Tokens/state.ts
var state = __webpack_require__(582975);
// EXTERNAL MODULE: ./src/hooks/useDebounce.ts
var useDebounce = __webpack_require__(855766);
// EXTERNAL MODULE: ../../node_modules/jotai/index.js
var jotai = __webpack_require__(677494);
// EXTERNAL MODULE: ./src/theme/styles.ts
var styles = __webpack_require__(250337);
// EXTERNAL MODULE: ../../packages/ui/src/hooks/useSporeColors.ts
var useSporeColors = __webpack_require__(98215);
// EXTERNAL MODULE: ../../packages/ui/src/components/input/Input.tsx + 1 modules
var Input = __webpack_require__(731009);
// EXTERNAL MODULE: ../../packages/ui/src/components/buttons/IconButton/IconButton.tsx + 1 modules
var IconButton = __webpack_require__(96841);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/X.tsx
var X = __webpack_require__(680754);
// EXTERNAL MODULE: ../../packages/ui/src/theme/zIndexes.ts
var zIndexes = __webpack_require__(473157);
// EXTERNAL MODULE: ../../packages/uniswap/src/test/fixtures/testIDs.ts
var testIDs = __webpack_require__(481159);
;// CONCATENATED MODULE: ./src/components/Tokens/TokenTable/SearchBar.tsx
















function SearchBar({ tab }) {
    const { t } = (0,es.useTranslation)();
    const currentString = (0,jotai.useAtomValue)(state/* exploreSearchStringAtom */.I2);
    const [localFilterString, setLocalFilterString] = (0,react.useState)(currentString);
    const setFilterString = (0,jotai.useSetAtom)(state/* exploreSearchStringAtom */.I2);
    const debouncedLocalFilterString = (0,useDebounce/* default */.Z)(localFilterString, 300);
    const [isOpen, setIsOpen] = (0,react.useState)(false);
    const colors = (0,useSporeColors.useSporeColors)();
    (0,react.useEffect)(()=>{
        setLocalFilterString(currentString);
        if (currentString) {
            setIsOpen(true);
        }
    }, [
        currentString
    ]);
    (0,react.useEffect)(()=>{
        setFilterString(debouncedLocalFilterString);
    }, [
        debouncedLocalFilterString,
        setFilterString
    ]);
    const handleFocus = ()=>setIsOpen(true);
    const handleBlur = ()=>{
        if (localFilterString === "") {
            setIsOpen(false);
        }
    };
    const handleClose = ()=>{
        setIsOpen(false);
    };
    const placeholdersText = {
        [constants/* ExploreTab */.g.Tokens]: t("tokens.table.search.placeholder.tokens"),
        [constants/* ExploreTab */.g.Pools]: t("tokens.table.search.placeholder.pools"),
        [constants/* ExploreTab */.g.Transactions]: t("tokens.table.search.placeholder.transactions")
    };
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Trace["default"], {
        logFocus: true,
        eventOnTrigger: events.InterfaceEventName.EXPLORE_SEARCH_SELECTED,
        element: events.InterfaceElementName.EXPLORE_SEARCH_INPUT,
        children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(Flex.Flex, {
            $md: {
                position: isOpen ? "absolute" : "relative",
                width: isOpen ? "100%" : "auto",
                left: 0,
                right: 0,
                zIndex: zIndexes/* zIndexes */.U.mask,
                height: 40
            },
            centered: true,
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsx)(search/* ReactComponent */.r, {
                    fill: colors.neutral1.val,
                    style: {
                        position: "absolute",
                        left: "12px"
                    },
                    width: 20,
                    height: 20,
                    pointerEvents: "none"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(Input/* Input */.I, {
                    "data-testid": testIDs.TestID.ExploreTokensSearchInput,
                    placeholder: placeholdersText[tab ?? constants/* ExploreTab */.g.Tokens],
                    placeholderTextColor: "$neutral3",
                    id: "searchBar",
                    autoComplete: "off",
                    value: localFilterString,
                    onChangeText: (value)=>setLocalFilterString(value),
                    backgroundColor: "$surface1",
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: isOpen ? "$accent1" : "$surface3",
                    height: "100%",
                    width: isOpen ? 230 : 0,
                    pl: 34,
                    color: "$neutral2",
                    textOverflow: "ellipsis",
                    onFocus: handleFocus,
                    onBlur: handleBlur,
                    "$platform-web": {
                        transitionDuration: styles/* transitions */.pB.duration.fast
                    },
                    focusStyle: {
                        backgroundColor: "$surface1",
                        borderColor: "$accent1",
                        color: "$neutral1"
                    },
                    hoverStyle: {
                        backgroundColor: "$surface1"
                    },
                    $md: {
                        "$platform-web": {
                            transitionDuration: "initial"
                        },
                        width: isOpen ? "100%" : 0
                    }
                }),
                isOpen && /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
                    row: true,
                    centered: true,
                    position: "absolute",
                    right: 6,
                    zIndex: zIndexes/* zIndexes */.U.mask,
                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(IconButton/* IconButton */.h, {
                        size: "xxsmall",
                        emphasis: "secondary",
                        onPress: handleClose,
                        icon: /*#__PURE__*/ (0,jsx_runtime.jsx)(X.X, {}),
                        p: 3,
                        scale: 0.8
                    })
                })
            ]
        })
    });
}

// EXTERNAL MODULE: ./src/components/Tokens/TokenTable/VolumeTimeFrameSelector.tsx
var VolumeTimeFrameSelector = __webpack_require__(799615);
// EXTERNAL MODULE: ./src/featureFlags/flags/outageBanner.ts
var outageBanner = __webpack_require__(968612);
// EXTERNAL MODULE: ./src/graphql/data/util.tsx
var util = __webpack_require__(153152);
// EXTERNAL MODULE: ./src/hooks/useAccount.ts
var useAccount = __webpack_require__(359352);
// EXTERNAL MODULE: ./src/state/hooks.ts
var hooks = __webpack_require__(889397);
;// CONCATENATED MODULE: ./src/hooks/useGlobalChainSwitch.ts





const useOnGlobalChainSwitch = (callback)=>{
    const { chainId } = (0,useAccount/* useAccount */.m)();
    const isSupportedChain = (0,useSupportedChainId.useIsSupportedChainId)(chainId);
    const switchingChain = (0,hooks/* useAppSelector */.C)((state)=>state.wallets.switchingChain);
    (0,react.useEffect)(()=>{
        if (isSupportedChain && chainId === switchingChain) {
            callback(chainId);
        }
    }, [
        callback,
        chainId,
        isSupportedChain,
        switchingChain
    ]);
};

// EXTERNAL MODULE: ../../node_modules/jotai/utils.js
var jotai_utils = __webpack_require__(780387);
// EXTERNAL MODULE: ./src/components/Tokens/TokenDetails/Delta.tsx + 1 modules
var Delta = __webpack_require__(574478);
// EXTERNAL MODULE: ./src/components/Tokens/loading.tsx
var loading = __webpack_require__(738048);
// EXTERNAL MODULE: ./src/state/explore/index.tsx + 1 modules
var explore = __webpack_require__(751624);
;// CONCATENATED MODULE: ./src/state/explore/protocolStats.ts



function mapDataByTimestamp(v2Data, v3Data, v4Data) {
    var _v2Data, _v3Data, _v4Data;
    const dataByTime = {};
    (_v2Data = v2Data) === null || _v2Data === void 0 ? void 0 : _v2Data.forEach((v2Point)=>{
        const timestamp = Number(v2Point.timestamp);
        dataByTime[timestamp] = {
            ["v2"]: Number(v2Point.value),
            ["v3"]: 0,
            ["v4"]: 0
        };
    });
    (_v3Data = v3Data) === null || _v3Data === void 0 ? void 0 : _v3Data.forEach((v3Point)=>{
        const timestamp = Number(v3Point.timestamp);
        if (!dataByTime[timestamp]) {
            dataByTime[timestamp] = {
                ["v2"]: 0,
                ["v3"]: Number(v3Point.value),
                ["v4"]: 0
            };
        } else {
            dataByTime[timestamp]["v3"] = Number(v3Point.value);
        }
    });
    (_v4Data = v4Data) === null || _v4Data === void 0 ? void 0 : _v4Data.forEach((v4Point)=>{
        const timestamp = Number(v4Point.timestamp);
        if (!dataByTime[timestamp]) {
            dataByTime[timestamp] = {
                ["v2"]: 0,
                ["v3"]: 0,
                ["v4"]: Number(v4Point.value)
            };
        } else {
            dataByTime[timestamp]["v4"] = Number(v4Point.value);
        }
    });
    return dataByTime;
}
function use24hProtocolVolume() {
    var _data_historicalProtocolVolume_Month, _data_historicalProtocolVolume, _data, _data_historicalProtocolVolume_Month1, _data_historicalProtocolVolume1, _data1, _data_historicalProtocolVolume_Month2, _data_historicalProtocolVolume2, _data2;
    const { protocolStats: { data, isLoading } } = (0,react.useContext)(explore/* ExploreContext */.QP);
    const v2Data = (_data = data) === null || _data === void 0 ? void 0 : (_data_historicalProtocolVolume = _data.historicalProtocolVolume) === null || _data_historicalProtocolVolume === void 0 ? void 0 : (_data_historicalProtocolVolume_Month = _data_historicalProtocolVolume.Month) === null || _data_historicalProtocolVolume_Month === void 0 ? void 0 : _data_historicalProtocolVolume_Month.v2;
    const v3Data = (_data1 = data) === null || _data1 === void 0 ? void 0 : (_data_historicalProtocolVolume1 = _data1.historicalProtocolVolume) === null || _data_historicalProtocolVolume1 === void 0 ? void 0 : (_data_historicalProtocolVolume_Month1 = _data_historicalProtocolVolume1.Month) === null || _data_historicalProtocolVolume_Month1 === void 0 ? void 0 : _data_historicalProtocolVolume_Month1.v3;
    const v4Data = (_data2 = data) === null || _data2 === void 0 ? void 0 : (_data_historicalProtocolVolume2 = _data2.historicalProtocolVolume) === null || _data_historicalProtocolVolume2 === void 0 ? void 0 : (_data_historicalProtocolVolume_Month2 = _data_historicalProtocolVolume2.Month) === null || _data_historicalProtocolVolume_Month2 === void 0 ? void 0 : _data_historicalProtocolVolume_Month2.v4;
    const dataByTime = mapDataByTimestamp(v2Data, v3Data, v4Data);
    const sortedTimestamps = Object.keys(dataByTime).map(Number).sort((a, b)=>b - a);
    const latestTimestamp = sortedTimestamps[0];
    const previousTimestamp = sortedTimestamps[1];
    const latestVolumes = (0,react.useMemo)(()=>dataByTime[latestTimestamp] || {
            v2: 0,
            v3: 0,
            v4: 0
        }, [
        dataByTime,
        latestTimestamp
    ]);
    const previousVolumes = (0,react.useMemo)(()=>dataByTime[previousTimestamp] || {
            v2: 0,
            v3: 0,
            v4: 0
        }, [
        dataByTime,
        previousTimestamp
    ]);
    const totalLatest = (latestVolumes.v2 || 0) + (latestVolumes.v3 || 0) + (latestVolumes.v4 || 0);
    const totalPrevious = (previousVolumes.v2 || 0) + (previousVolumes.v3 || 0) + (previousVolumes.v4 || 0);
    const computeChangePercent = (latest, previous)=>{
        if (previous === 0) {
            return 0;
        }
        return (latest - previous) / previous * 100;
    };
    const totalChangePercent = computeChangePercent(totalLatest, totalPrevious);
    return (0,react.useMemo)(()=>({
            isLoading,
            totalVolume: totalLatest,
            totalChangePercent,
            protocolVolumes: {
                v2: latestVolumes.v2,
                v3: latestVolumes.v3,
                v4: latestVolumes.v4
            }
        }), [
        isLoading,
        totalLatest,
        latestVolumes,
        totalChangePercent
    ]);
}
function useDailyTVLWithChange() {
    var _data_dailyProtocolTvl, _data, _data_dailyProtocolTvl1, _data1, _data_dailyProtocolTvl2, _data2;
    const { protocolStats: { data, isLoading } } = (0,react.useContext)(explore/* ExploreContext */.QP);
    const v2Data = (_data = data) === null || _data === void 0 ? void 0 : (_data_dailyProtocolTvl = _data.dailyProtocolTvl) === null || _data_dailyProtocolTvl === void 0 ? void 0 : _data_dailyProtocolTvl.v2;
    const v3Data = (_data1 = data) === null || _data1 === void 0 ? void 0 : (_data_dailyProtocolTvl1 = _data1.dailyProtocolTvl) === null || _data_dailyProtocolTvl1 === void 0 ? void 0 : _data_dailyProtocolTvl1.v3;
    const v4Data = (_data2 = data) === null || _data2 === void 0 ? void 0 : (_data_dailyProtocolTvl2 = _data2.dailyProtocolTvl) === null || _data_dailyProtocolTvl2 === void 0 ? void 0 : _data_dailyProtocolTvl2.v4;
    return (0,react.useMemo)(()=>{
        const dataByTime = mapDataByTimestamp(v2Data, v3Data, v4Data);
        const sortedTimestamps = Object.keys(dataByTime).map(Number).sort((a, b)=>b - a);
        if (sortedTimestamps.length === 0) {
            return {
                isLoading,
                totalTVL: 0,
                totalChangePercent: 0,
                protocolTVL: {
                    v2: 0,
                    v3: 0,
                    v4: 0
                },
                protocolChangePercent: {
                    v2: 0,
                    v3: 0,
                    v4: 0
                }
            };
        }
        const latestTimestamp = sortedTimestamps[0];
        const latest = dataByTime[latestTimestamp];
        const previousTimestamp = sortedTimestamps.length > 1 ? sortedTimestamps[1] : null;
        const previous = previousTimestamp ? dataByTime[previousTimestamp] : {
            v2: 0,
            v3: 0,
            v4: 0
        };
        const protocolTVL = {
            v2: latest.v2,
            v3: latest.v3,
            v4: latest.v4
        };
        const totalTVL = latest.v2 + latest.v3 + latest.v4;
        const previousTotal = previous.v2 + previous.v3 + previous.v4;
        const computeChangePercent = (latestVal, previousVal)=>previousVal === 0 ? 0 : (latestVal - previousVal) / previousVal * 100;
        const totalChangePercent = computeChangePercent(totalTVL, previousTotal);
        const v2Change = computeChangePercent(latest.v2, previous.v2);
        const v3Change = computeChangePercent(latest.v3, previous.v3);
        const v4Change = computeChangePercent(latest.v4, previous.v4);
        return {
            isLoading,
            totalTVL,
            protocolTVL,
            totalChangePercent,
            protocolChangePercent: {
                v2: v2Change,
                v3: v3Change,
                v4: v4Change
            }
        };
    }, [
        isLoading,
        v2Data,
        v3Data,
        v4Data
    ]);
}

// EXTERNAL MODULE: ../../node_modules/@tamagui/constants/dist/esm/index.mjs + 1 modules
var esm = __webpack_require__(828071);
// EXTERNAL MODULE: ../../packages/ui/src/components/text/Text.tsx + 1 modules
var Text = __webpack_require__(820503);
// EXTERNAL MODULE: ../../packages/ui/src/theme/shadows.ts
var shadows = __webpack_require__(623795);
// EXTERNAL MODULE: ../../node_modules/@tamagui/popover/dist/esm/Popover.mjs + 2 modules
var Popover = __webpack_require__(481185);
// EXTERNAL MODULE: ./src/utils/formatNumbers.ts + 1 modules
var formatNumbers = __webpack_require__(518462);
// EXTERNAL MODULE: ../../node_modules/@tamagui/helpers/dist/esm/index.mjs + 7 modules
var dist_esm = __webpack_require__(54890);
;// CONCATENATED MODULE: ./src/pages/Explore/ExploreStatsSection.tsx


const _cn10 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-space-betwe3241 ";
const _cn1 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-spa94665593 _pr-t-space-spa94665589 _pl-t-space-spa94665589 _pt-t-space-spa94665591 _pb-t-space-spa94665591 _width-180px ";
const _cn0 = " _display-flex";
const _cn9 = " _display-none";
const _cn8 = " _cursor-default";
const _cn7 = " _cursor-pointer";
const _cn6 = " _pl-t-space-spa1360334047";
const _cn5 = " _pl-0px";
const _cn4 = " _borderLeftWidth-t-space-spa94665586 _borderLeftStyle-solid";
const _cn3 = " _borderLeftWidth-0px _borderLeftStyle-solid";
const _cn2 = " _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-1 _flexDirection-column _borderTopColor-surface3 _borderRightColor-surface3 _borderBottomColor-surface3 _borderLeftColor-surface3 _flexGrow-1 _transition-opacity0--3se464443531  ";
const ExploreStatsSection_cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _width-10037 ";







const ExploreStatsSection = ()=>{
    const media = (0,useMedia/* useMedia */.GS)();
    const { t } = (0,es.useTranslation)();
    const { formatFiatPrice } = (0,formatNumbers/* useFormatter */.Gb)();
    const { protocolVolumes, totalVolume, totalChangePercent: volume24hChangePercent, isLoading: isVolumeLoading } = use24hProtocolVolume();
    const { totalTVL, protocolTVL, totalChangePercent: totalTVL24hrChangePercent, protocolChangePercent, isLoading: isTVLLoading } = useDailyTVLWithChange();
    const isStatDataLoading = isVolumeLoading || isTVLLoading;
    const exploreStatsSectionData = (0,react.useMemo)(()=>{
        const formatPrice = (price)=>formatFiatPrice({
                price,
                type: formatNumbers/* NumberType */.sw.ChartFiatValue
            });
        const stats = [
            {
                label: t("stats.volume.1d.long"),
                value: formatPrice(totalVolume),
                change: volume24hChangePercent,
                protocolPopoverFormattedData: [
                    {
                        label: t("common.protocol.v4"),
                        value: protocolVolumes.v4
                    },
                    {
                        label: t("common.protocol.v3"),
                        value: protocolVolumes.v3
                    },
                    {
                        label: t("common.protocol.v2"),
                        value: protocolVolumes.v2
                    }
                ]
            },
            {
                label: t("common.totalUniswapTVL"),
                value: formatPrice(totalTVL),
                change: totalTVL24hrChangePercent
            },
            {
                label: t("explore.v2TVL"),
                value: formatPrice(protocolTVL.v2),
                change: protocolChangePercent.v2
            },
            {
                label: t("explore.v3TVL"),
                value: formatPrice(protocolTVL.v3),
                change: protocolChangePercent.v3
            },
            {
                label: t("explore.v4TVL"),
                value: formatPrice(protocolTVL.v4),
                change: protocolChangePercent.v4
            }
        ];
        return stats.filter((state)=>state !== null);
    }, [
        t,
        formatFiatPrice,
        totalVolume,
        volume24hChangePercent,
        protocolVolumes.v4,
        protocolVolumes.v3,
        protocolVolumes.v2,
        totalTVL,
        totalTVL24hrChangePercent,
        protocolTVL.v2,
        protocolTVL.v3,
        protocolTVL.v4,
        protocolChangePercent.v2,
        protocolChangePercent.v3,
        protocolChangePercent.v4
    ]);
    return /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
        className: ExploreStatsSection_cn,
        children: exploreStatsSectionData.map((data, index)=>/*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                className: (0,dist_esm/* concatClassName */.Ej)("" + (_cn2 + (index === 0 ? _cn3 : _cn4) + (" " + (index == 0 ? _cn5 : _cn6)) + (" " + (data.protocolPopoverFormattedData ? _cn7 : _cn8)) + (" " + (media.md && index > 1 ? _cn9 : _cn0)))),
                children: esm/* isTouchable */.wT || !data.protocolPopoverFormattedData ? /*#__PURE__*/ (0,jsx_runtime.jsx)(StatDisplay, {
                    data: data,
                    isLoading: isStatDataLoading
                }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(StatDisplayWithPopover, {
                    data: data,
                    isLoading: isStatDataLoading
                })
            }, data.label))
    });
};
/* harmony default export */ const Explore_ExploreStatsSection = (ExploreStatsSection);
const StatDisplay = /*#__PURE__*/ (0,react.memo)(({ data, isLoading, isHoverable })=>{
    const { formatDelta } = (0,formatNumbers/* useFormatter */.Gb)();
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(Flex.Flex, {
        group: true,
        gap: "$spacing4",
        animation: "simple",
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                variant: "body4",
                color: "$neutral2",
                "$group-hover": {
                    color: isHoverable ? "$neutral2Hovered" : "$neutral2"
                },
                children: data.label
            }),
            isLoading ? /*#__PURE__*/ (0,jsx_runtime.jsx)(loading/* LoadingBubble */.X, {
                height: "20px",
                width: "52px"
            }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                variant: "subheading1",
                color: "$neutral1",
                children: data.value
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
                row: true,
                alignItems: "center",
                gap: "$spacing2",
                style: {
                    fontSize: 12
                },
                children: isLoading ? /*#__PURE__*/ (0,jsx_runtime.jsx)(loading/* LoadingBubble */.X, {
                    height: "12px",
                    width: "30px"
                }) : /*#__PURE__*/ (0,jsx_runtime.jsxs)(react.Fragment, {
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Delta/* DeltaArrow */.Kx, {
                            delta: data.change,
                            formattedDelta: formatDelta(data.change),
                            size: 12
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                            variant: "body4",
                            color: "$neutral1",
                            children: formatDelta(data.change)
                        })
                    ]
                })
            })
        ]
    });
});
StatDisplay.displayName = "StatDisplay";
const StatDisplayWithPopover = /*#__PURE__*/ (0,react.memo)(({ data, isLoading })=>{
    var _data_protocolPopoverFormattedData;
    const shadowProps = (0,shadows/* useShadowPropsMedium */.TZ)();
    const { formatFiatPrice } = (0,formatNumbers/* useFormatter */.Gb)();
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(Popover/* Popover */.J2, {
        hoverable: true,
        placement: "bottom-start",
        offset: {
            mainAxis: 10
        },
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(Popover/* Popover */.J2.Trigger, {
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(StatDisplay, {
                    data: data,
                    isLoading: isLoading,
                    isHoverable: true
                })
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(Popover/* Popover */.J2.Content, {
                borderColor: "$surface2",
                borderRadius: "$rounded16",
                borderWidth: "$spacing1",
                enterStyle: {
                    y: -10,
                    opacity: 0
                },
                exitStyle: {
                    y: -10,
                    opacity: 0
                },
                animation: "simple",
                ...shadowProps,
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                    className: _cn1,
                    children: (_data_protocolPopoverFormattedData = data.protocolPopoverFormattedData) === null || _data_protocolPopoverFormattedData === void 0 ? void 0 : _data_protocolPopoverFormattedData.map((item)=>{
                        return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                            className: _cn10,
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                    variant: "body4",
                                    color: "neutral2",
                                    children: item.label
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                    variant: "body4",
                                    children: formatFiatPrice({
                                        price: item.value ?? 0,
                                        type: formatNumbers/* NumberType */.sw.ChartFiatValue
                                    })
                                })
                            ]
                        }, item.label);
                    })
                })
            })
        ]
    });
});
StatDisplayWithPopover.displayName = "StatDisplayWithPopover";

__webpack_require__(199962);

// EXTERNAL MODULE: ./src/pages/Explore/ProtocolFilter.tsx
var ProtocolFilter = __webpack_require__(304062);
// EXTERNAL MODULE: ../../node_modules/@apollo/client/errors/index.js
var errors = __webpack_require__(342038);
// EXTERNAL MODULE: ../../node_modules/@tanstack/table-core/build/lib/index.mjs
var lib = __webpack_require__(873705);
// EXTERNAL MODULE: ./src/components/AccountDrawer/MiniPortfolio/PortfolioLogo.tsx + 1 modules
var PortfolioLogo = __webpack_require__(104344);
// EXTERNAL MODULE: ./src/components/Table/index.tsx + 2 modules
var Table = __webpack_require__(100700);
// EXTERNAL MODULE: ./src/components/Table/Cell.tsx
var Cell = __webpack_require__(839739);
// EXTERNAL MODULE: ./src/components/Table/Filter.tsx
var Filter = __webpack_require__(838142);
// EXTERNAL MODULE: ./src/components/Table/styled.tsx
var Table_styled = __webpack_require__(106411);
// EXTERNAL MODULE: ./src/hooks/useIsWindowVisible.ts
var useIsWindowVisible = __webpack_require__(830316);
// EXTERNAL MODULE: ./src/graphql/data/transactionLoadMore.ts
var transactionLoadMore = __webpack_require__(931205);
// EXTERNAL MODULE: ./src/graphql/data/mergePoolTransactions.ts
var mergePoolTransactions = __webpack_require__(487342);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.ts
var types_and_hooks = __webpack_require__(58175);
;// CONCATENATED MODULE: ./src/graphql/data/useAllTransactions.ts






var TransactionType = /* @__PURE__ */ ((TransactionType2)=>{
    TransactionType2["SWAP"] = "Swap";
    TransactionType2["ADD"] = "Add";
    TransactionType2["REMOVE"] = "Remove";
    return TransactionType2;
})(TransactionType || {});
const BETypeToTransactionType = {
    [types_and_hooks.PoolTransactionType.Swap]: "Swap" /* SWAP */ ,
    [types_and_hooks.PoolTransactionType.Remove]: "Remove" /* REMOVE */ ,
    [types_and_hooks.PoolTransactionType.Add]: "Add" /* ADD */ 
};
const ALL_TX_DEFAULT_QUERY_SIZE = 20;
function useAllTransactions(chain, filter = [
    "Swap" /* SWAP */ ,
    "Add" /* ADD */ ,
    "Remove" /* REMOVE */ 
], orderBy, asc) {
    var _dataV2, _dataV3, _dataV4, _dataV21, _dataV31, _dataV41;
    const isWindowVisible = (0,useIsWindowVisible/* default */.Z)();
    const { data: dataV4, loading: loadingV4, error: errorV4, fetchMore: fetchMoreV4 } = (0,types_and_hooks.useV4TransactionsQuery)({
        variables: {
            chain,
            first: ALL_TX_DEFAULT_QUERY_SIZE,
            orderBy: orderBy ?? void 0,
            asc: asc ?? void 0
        },
        skip: !isWindowVisible
    });
    const { data: dataV3, loading: loadingV3, error: errorV3, fetchMore: fetchMoreV3 } = (0,types_and_hooks.useV3TransactionsQuery)({
        variables: {
            chain,
            first: ALL_TX_DEFAULT_QUERY_SIZE,
            orderBy: orderBy ?? void 0,
            asc: asc ?? void 0
        },
        skip: !isWindowVisible
    });
    const { data: dataV2, loading: loadingV2, error: errorV2, fetchMore: fetchMoreV2 } = (0,types_and_hooks.useV2TransactionsQuery)({
        variables: {
            chain,
            first: ALL_TX_DEFAULT_QUERY_SIZE,
            orderBy: orderBy ?? void 0,
            asc: asc ?? void 0
        },
        skip: !isWindowVisible
    });
    const loadingMoreV4 = (0,react.useRef)(false);
    const loadingMoreV3 = (0,react.useRef)(false);
    const loadingMoreV2 = (0,react.useRef)(false);
    const querySizeRef = (0,react.useRef)(ALL_TX_DEFAULT_QUERY_SIZE);
    const loadMore = (0,react.useCallback)(({ onComplete })=>{
        var _dataV4, _dataV3, _dataV2;
        if (loadingMoreV4.current || loadingMoreV3.current || loadingMoreV2.current) {
            return;
        }
        if (!isWindowVisible) {
            var _onComplete;
            (_onComplete = onComplete) === null || _onComplete === void 0 ? void 0 : _onComplete();
            return;
        }
        querySizeRef.current += ALL_TX_DEFAULT_QUERY_SIZE;
        (0,transactionLoadMore/* runMultiProtocolTransactionFetchMore */.p)([
            (0,transactionLoadMore/* protocolTransactionFetchMoreConfig */.AL)({
                slot: loadingMoreV4,
                transactions: (_dataV4 = dataV4) === null || _dataV4 === void 0 ? void 0 : _dataV4.v4Transactions,
                fetchMore: (0,transactionLoadMore/* asApolloTransactionFetchMore */.DO)(fetchMoreV4),
                buildVariables: (cursor)=>({
                        cursor
                    }),
                updateQuery: (prev, { fetchMoreResult })=>{
                    if (!fetchMoreResult) {
                        return prev;
                    }
                    return {
                        v4Transactions: [
                            ...prev.v4Transactions ?? [],
                            ...fetchMoreResult.v4Transactions ?? []
                        ]
                    };
                }
            }),
            (0,transactionLoadMore/* protocolTransactionFetchMoreConfig */.AL)({
                slot: loadingMoreV3,
                transactions: (_dataV3 = dataV3) === null || _dataV3 === void 0 ? void 0 : _dataV3.v3Transactions,
                fetchMore: (0,transactionLoadMore/* asApolloTransactionFetchMore */.DO)(fetchMoreV3),
                buildVariables: (cursor)=>({
                        cursor
                    }),
                updateQuery: (prev, { fetchMoreResult })=>{
                    if (!fetchMoreResult) {
                        return prev;
                    }
                    return {
                        v3Transactions: [
                            ...prev.v3Transactions ?? [],
                            ...fetchMoreResult.v3Transactions ?? []
                        ]
                    };
                }
            }),
            (0,transactionLoadMore/* protocolTransactionFetchMoreConfig */.AL)({
                slot: loadingMoreV2,
                transactions: (_dataV2 = dataV2) === null || _dataV2 === void 0 ? void 0 : _dataV2.v2Transactions,
                fetchMore: (0,transactionLoadMore/* asApolloTransactionFetchMore */.DO)(fetchMoreV2),
                buildVariables: (cursor)=>({
                        cursor
                    }),
                updateQuery: (prev, { fetchMoreResult })=>{
                    if (!fetchMoreResult) {
                        return prev;
                    }
                    return {
                        v2Transactions: [
                            ...prev.v2Transactions ?? [],
                            ...fetchMoreResult.v2Transactions ?? []
                        ]
                    };
                }
            })
        ], onComplete);
    }, [
        (_dataV2 = dataV2) === null || _dataV2 === void 0 ? void 0 : _dataV2.v2Transactions,
        (_dataV3 = dataV3) === null || _dataV3 === void 0 ? void 0 : _dataV3.v3Transactions,
        (_dataV4 = dataV4) === null || _dataV4 === void 0 ? void 0 : _dataV4.v4Transactions,
        fetchMoreV2,
        fetchMoreV3,
        fetchMoreV4,
        isWindowVisible
    ]);
    const filterTransaction = (0,react.useCallback)((tx)=>{
        var _tx;
        return !!((_tx = tx) === null || _tx === void 0 ? void 0 : _tx.type) && filter.includes(BETypeToTransactionType[tx.type]);
    }, [
        filter
    ]);
    const transactions = (0,react.useMemo)(()=>{
        var _dataV4, _dataV3, _dataV2;
        const merged = (0,mergePoolTransactions/* dedupePoolTransactions */.l)([
            ...((_dataV4 = dataV4) === null || _dataV4 === void 0 ? void 0 : _dataV4.v4Transactions) ?? [],
            ...((_dataV3 = dataV3) === null || _dataV3 === void 0 ? void 0 : _dataV3.v3Transactions) ?? [],
            ...((_dataV2 = dataV2) === null || _dataV2 === void 0 ? void 0 : _dataV2.v2Transactions) ?? []
        ].filter(filterTransaction));
        const sortField = orderBy ?? types_and_hooks.PoolTransactionSortableField.Timestamp;
        const sortAsc = asc ?? false;
        merged.sort((a, b)=>{
            let va;
            let vb;
            switch(sortField){
                case types_and_hooks.PoolTransactionSortableField.UsdValue:
                    var _a_usdValue, _b_usdValue;
                    va = parseFloat(String(((_a_usdValue = a.usdValue) === null || _a_usdValue === void 0 ? void 0 : _a_usdValue.value) ?? 0)) || 0;
                    vb = parseFloat(String(((_b_usdValue = b.usdValue) === null || _b_usdValue === void 0 ? void 0 : _b_usdValue.value) ?? 0)) || 0;
                    break;
                case types_and_hooks.PoolTransactionSortableField.Token0Quantity:
                    va = Math.abs(parseFloat(String(a.token0Quantity ?? 0)) || 0);
                    vb = Math.abs(parseFloat(String(b.token0Quantity ?? 0)) || 0);
                    break;
                case types_and_hooks.PoolTransactionSortableField.Token1Quantity:
                    va = Math.abs(parseFloat(String(a.token1Quantity ?? 0)) || 0);
                    vb = Math.abs(parseFloat(String(b.token1Quantity ?? 0)) || 0);
                    break;
                case types_and_hooks.PoolTransactionSortableField.Timestamp:
                default:
                    va = a.timestamp ?? 0;
                    vb = b.timestamp ?? 0;
                    break;
            }
            const diff = va - vb;
            return sortAsc ? diff : -diff;
        });
        return merged.slice(0, querySizeRef.current);
    }, [
        (_dataV21 = dataV2) === null || _dataV21 === void 0 ? void 0 : _dataV21.v2Transactions,
        (_dataV31 = dataV3) === null || _dataV31 === void 0 ? void 0 : _dataV31.v3Transactions,
        (_dataV41 = dataV4) === null || _dataV41 === void 0 ? void 0 : _dataV41.v4Transactions,
        filterTransaction,
        orderBy,
        asc
    ]);
    return (0,react.useMemo)(()=>{
        return {
            transactions,
            loading: loadingV2 || loadingV3 || loadingV4 || !isWindowVisible,
            errorV2,
            errorV3,
            errorV4,
            loadMore
        };
    }, [
        transactions,
        loadingV2,
        loadingV3,
        loadingV4,
        isWindowVisible,
        errorV2,
        errorV3,
        errorV4,
        loadMore
    ]);
}

;// CONCATENATED MODULE: ./src/pages/Explore/tables/useFilterTransaction.ts




function useFilteredTransactions(transactions) {
    const filterString = (0,jotai.useAtomValue)(state/* exploreSearchStringAtom */.I2);
    const lowercaseFilterString = (0,react.useMemo)(()=>filterString.toLowerCase(), [
        filterString
    ]);
    return (0,react.useMemo)(()=>{
        var _transactions;
        return (_transactions = transactions) === null || _transactions === void 0 ? void 0 : _transactions.filter((tx)=>{
            var _tx_token0_symbol, _tx_token0, _tx_token1_symbol, _tx_token1, _tx_token0_address, _tx_token01, _tx_token1_address, _tx_token11, _tx_token0_address1, _tx_token02, _tx_token1_address1, _tx_token12;
            const hashIncludesFilterString = tx.hash.toLowerCase().includes(lowercaseFilterString);
            const token0IncludesFilterString = (_tx_token0 = tx.token0) === null || _tx_token0 === void 0 ? void 0 : (_tx_token0_symbol = _tx_token0.symbol) === null || _tx_token0_symbol === void 0 ? void 0 : _tx_token0_symbol.toLowerCase().includes(lowercaseFilterString);
            const token1IncludesFilterString = (_tx_token1 = tx.token1) === null || _tx_token1 === void 0 ? void 0 : (_tx_token1_symbol = _tx_token1.symbol) === null || _tx_token1_symbol === void 0 ? void 0 : _tx_token1_symbol.toLowerCase().includes(lowercaseFilterString);
            const token0HashIncludesFilterString = (_tx_token01 = tx.token0) === null || _tx_token01 === void 0 ? void 0 : (_tx_token0_address = _tx_token01.address) === null || _tx_token0_address === void 0 ? void 0 : _tx_token0_address.toLowerCase().includes(lowercaseFilterString);
            const token1HashIncludesFilterString = (_tx_token11 = tx.token1) === null || _tx_token11 === void 0 ? void 0 : (_tx_token1_address = _tx_token11.address) === null || _tx_token1_address === void 0 ? void 0 : _tx_token1_address.toLowerCase().includes(lowercaseFilterString);
            const token0AddressIncludesFilterString = (_tx_token02 = tx.token0) === null || _tx_token02 === void 0 ? void 0 : (_tx_token0_address1 = _tx_token02.address) === null || _tx_token0_address1 === void 0 ? void 0 : _tx_token0_address1.toLowerCase().includes(lowercaseFilterString);
            const token1AddressIncludesFilterString = (_tx_token12 = tx.token1) === null || _tx_token12 === void 0 ? void 0 : (_tx_token1_address1 = _tx_token12.address) === null || _tx_token1_address1 === void 0 ? void 0 : _tx_token1_address1.toLowerCase().includes(lowercaseFilterString);
            return hashIncludesFilterString || token0IncludesFilterString || token1IncludesFilterString || token0HashIncludesFilterString || token1HashIncludesFilterString || token0AddressIncludesFilterString || token1AddressIncludesFilterString;
        });
    }, [
        lowercaseFilterString,
        transactions
    ]);
}

// EXTERNAL MODULE: ../../packages/ui/src/theme/layout.ts
var layout = __webpack_require__(424932);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/fiatCurrency/hooks.ts
var fiatCurrency_hooks = __webpack_require__(678987);
// EXTERNAL MODULE: ../../packages/uniswap/src/utils/linking.ts
var linking = __webpack_require__(724505);
// EXTERNAL MODULE: ../../packages/utilities/src/addresses/index.ts
var addresses = __webpack_require__(588851);
;// CONCATENATED MODULE: ./src/pages/Explore/tables/RecentTransactions.tsx
























const TableRow = (0,styled/* styled */.z)(Flex.Flex, {
    row: true,
    gap: "$gap4",
    alignItems: "center"
});
const RecentTransactions = /*#__PURE__*/ (0,react.memo)(function RecentTransactions2() {
    const activeLocalCurrency = (0,fiatCurrency_hooks.useAppFiatCurrency)();
    const { formatNumber, formatFiatPrice } = (0,formatNumbers/* useFormatter */.Gb)();
    const [filterModalIsOpen, toggleFilterModal] = (0,react.useReducer)((s)=>!s, false);
    const filterAnchorRef = (0,react.useRef)(null);
    const [filter, setFilters] = (0,react.useState)([
        TransactionType.SWAP,
        TransactionType.REMOVE,
        TransactionType.ADD
    ]);
    const [orderBy, setOrderBy] = (0,react.useState)(types_and_hooks.PoolTransactionSortableField.Timestamp);
    const [asc, setAsc] = (0,react.useState)(false);
    const chainInfo = (0,chains_chainInfo.getChainInfo)((0,chainParams/* useChainIdFromUrlParam */._4)() ?? types.UniverseChainId.Mainnet);
    const { t } = (0,es.useTranslation)();
    const handleSort = (0,react.useCallback)((field)=>{
        setOrderBy(field);
        setAsc((prev)=>orderBy === field ? !prev : false);
    }, [
        orderBy
    ]);
    const { transactions, loading, loadMore, errorV2, errorV3 } = useAllTransactions(chainInfo.backendChain.chain, filter, orderBy, asc);
    const filteredTransactions = useFilteredTransactions(transactions);
    const combinedError = errorV2 && errorV3 ? new errors/* ApolloError */.cA({
        errorMessage: `Could not retrieve V2 and V3 Transactions for chain: ${chainInfo.id}`
    }) : void 0;
    const allDataStillLoading = loading && !transactions.length;
    const showLoadingSkeleton = allDataStillLoading || !!combinedError;
    (0,outageBanner/* useUpdateManualOutage */.c)({
        chainId: chainInfo.id,
        errorV3,
        errorV2
    });
    const media = (0,useMedia/* useMedia */.GS)();
    const columns = (0,react.useMemo)(()=>{
        const columnHelper = (0,lib/* createColumnHelper */.Cl)();
        const filteredColumns = [
            !media.lg ? columnHelper.accessor((transaction)=>transaction, {
                id: "timestamp",
                size: media.lg ? 60 : 80,
                header: ()=>/*#__PURE__*/ (0,jsx_runtime.jsx)(Table_styled/* HeaderCell */.qN, {
                        justifyContent: "flex-start",
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(TableRow, {
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "body3",
                                color: "$neutral2",
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                    i18nKey: "common.time"
                                })
                            })
                        })
                    }),
                cell: (transaction)=>{
                    var _transaction_getValue, _transaction, _transaction_getValue1, _transaction1;
                    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Cell/* Cell */.b, {
                        loading: showLoadingSkeleton,
                        justifyContent: "flex-start",
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Table_styled/* TimestampCell */._q, {
                            timestamp: Number((_transaction_getValue = (_transaction = transaction).getValue) === null || _transaction_getValue === void 0 ? void 0 : _transaction_getValue.call(_transaction).timestamp),
                            link: (0,linking.getExplorerLink)(chainInfo.id, (_transaction_getValue1 = (_transaction1 = transaction).getValue) === null || _transaction_getValue1 === void 0 ? void 0 : _transaction_getValue1.call(_transaction1).hash, linking.ExplorerDataType.TRANSACTION)
                        })
                    });
                }
            }) : null,
            columnHelper.accessor((transaction)=>transaction, {
                id: "swap-type",
                size: media.lg ? 180 : 320,
                header: ()=>/*#__PURE__*/ (0,jsx_runtime.jsx)(Table_styled/* HeaderCell */.qN, {
                        justifyContent: "flex-start",
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Table_styled/* FilterHeaderRow */.j4, {
                            clickable: filterModalIsOpen,
                            onPress: ()=>toggleFilterModal(),
                            ref: filterAnchorRef,
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Filter/* Filter */.w, {
                                    allFilters: Object.values(TransactionType),
                                    activeFilter: filter,
                                    setFilters: setFilters,
                                    isOpen: filterModalIsOpen,
                                    toggleFilterModal: toggleFilterModal,
                                    anchorRef: filterAnchorRef
                                }, "explore-tx-filter"),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                    variant: "body3",
                                    color: "$neutral2",
                                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                        i18nKey: "common.type.label"
                                    })
                                }, "explore-tx-type-label")
                            ]
                        })
                    }),
                cell: (transaction)=>{
                    var _transaction_getValue_token0_project_logo, _transaction_getValue_token0_project, _transaction_getValue, _transaction, _transaction_getValue_token1_project_logo, _transaction_getValue_token1_project, _transaction_getValue1, _transaction1, _transaction_getValue2, _transaction2, _transaction_getValue3, _transaction3, _transaction_getValue4, _transaction4, _transaction_getValue5, _transaction5;
                    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Cell/* Cell */.b, {
                        loading: showLoadingSkeleton,
                        justifyContent: "flex-start",
                        children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(Text.Text, {
                            variant: "body2",
                            display: "flex",
                            flexDirection: "row",
                            gap: "$spacing8",
                            alignItems: "center",
                            children: [
                                media.lg && /*#__PURE__*/ (0,jsx_runtime.jsx)(PortfolioLogo/* PortfolioLogo */.V, {
                                    chainId: chainInfo.id,
                                    images: [
                                        (_transaction_getValue = (_transaction = transaction).getValue) === null || _transaction_getValue === void 0 ? void 0 : (_transaction_getValue_token0_project = _transaction_getValue.call(_transaction).token0.project) === null || _transaction_getValue_token0_project === void 0 ? void 0 : (_transaction_getValue_token0_project_logo = _transaction_getValue_token0_project.logo) === null || _transaction_getValue_token0_project_logo === void 0 ? void 0 : _transaction_getValue_token0_project_logo.url,
                                        (_transaction_getValue1 = (_transaction1 = transaction).getValue) === null || _transaction_getValue1 === void 0 ? void 0 : (_transaction_getValue_token1_project = _transaction_getValue1.call(_transaction1).token1.project) === null || _transaction_getValue_token1_project === void 0 ? void 0 : (_transaction_getValue_token1_project_logo = _transaction_getValue_token1_project.logo) === null || _transaction_getValue_token1_project_logo === void 0 ? void 0 : _transaction_getValue_token1_project_logo.url
                                    ],
                                    size: 20
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Table_styled/* TableText */.cE, {
                                    color: "$neutral2",
                                    $lg: {
                                        display: "none"
                                    },
                                    children: BETypeToTransactionType[(_transaction_getValue2 = (_transaction2 = transaction).getValue) === null || _transaction_getValue2 === void 0 ? void 0 : _transaction_getValue2.call(_transaction2).type]
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Table_styled/* TokenLinkCell */.Jn, {
                                    token: (_transaction_getValue3 = (_transaction3 = transaction).getValue) === null || _transaction_getValue3 === void 0 ? void 0 : _transaction_getValue3.call(_transaction3).token0,
                                    hideLogo: media.lg
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                    color: "$neutral2",
                                    children: ((_transaction_getValue4 = (_transaction4 = transaction).getValue) === null || _transaction_getValue4 === void 0 ? void 0 : _transaction_getValue4.call(_transaction4).type) === types_and_hooks.PoolTransactionType.Swap ? t("common.for").toLowerCase() : t("common.and").toLowerCase()
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Table_styled/* TokenLinkCell */.Jn, {
                                    token: (_transaction_getValue5 = (_transaction5 = transaction).getValue) === null || _transaction_getValue5 === void 0 ? void 0 : _transaction_getValue5.call(_transaction5).token1,
                                    hideLogo: media.lg
                                })
                            ]
                        })
                    });
                }
            }),
            columnHelper.accessor((transaction)=>transaction.usdValue.value, {
                id: "fiat-value",
                maxSize: 125,
                header: ()=>/*#__PURE__*/ (0,jsx_runtime.jsx)(Table_styled/* HeaderCell */.qN, {
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Table_styled/* FilterHeaderRow */.j4, {
                            clickable: true,
                            onPress: ()=>handleSort(types_and_hooks.PoolTransactionSortableField.UsdValue),
                            children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(Text.Text, {
                                variant: "body3",
                                color: "$neutral2",
                                children: [
                                    activeLocalCurrency,
                                    orderBy === types_and_hooks.PoolTransactionSortableField.UsdValue && (asc ? " ↑" : " ↓")
                                ]
                            })
                        })
                    }),
                cell: (fiat)=>{
                    var _fiat_getValue, _fiat;
                    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Cell/* Cell */.b, {
                        loading: showLoadingSkeleton,
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Table_styled/* TableText */.cE, {
                            children: formatFiatPrice({
                                price: (_fiat_getValue = (_fiat = fiat).getValue) === null || _fiat_getValue === void 0 ? void 0 : _fiat_getValue.call(_fiat)
                            })
                        })
                    });
                }
            }),
            columnHelper.accessor((transaction)=>transaction, {
                id: "token-amount-0",
                size: 200,
                header: ()=>/*#__PURE__*/ (0,jsx_runtime.jsx)(Table_styled/* HeaderCell */.qN, {
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Table_styled/* FilterHeaderRow */.j4, {
                            clickable: true,
                            onPress: ()=>handleSort(types_and_hooks.PoolTransactionSortableField.Token0Quantity),
                            children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(Text.Text, {
                                variant: "body3",
                                color: "$neutral2",
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                        i18nKey: "common.tokenAmount"
                                    }),
                                    orderBy === types_and_hooks.PoolTransactionSortableField.Token0Quantity && (asc ? " ↑" : " ↓")
                                ]
                            })
                        })
                    }),
                cell: (transaction)=>{
                    var _transaction_getValue, _transaction, _transaction_getValue1, _transaction1;
                    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Cell/* Cell */.b, {
                        loading: showLoadingSkeleton,
                        children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(TableRow, {
                            justifyContent: "flex-end",
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Table_styled/* TableText */.cE, {
                                    variant: "body2",
                                    color: "$neutral1",
                                    children: formatNumber({
                                        input: Math.abs(parseFloat((_transaction_getValue = (_transaction = transaction).getValue) === null || _transaction_getValue === void 0 ? void 0 : _transaction_getValue.call(_transaction).token0Quantity)) || 0,
                                        type: formatNumbers/* NumberType */.sw.TokenQuantityStats
                                    })
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Table_styled/* TokenLinkCell */.Jn, {
                                    token: (_transaction_getValue1 = (_transaction1 = transaction).getValue) === null || _transaction_getValue1 === void 0 ? void 0 : _transaction_getValue1.call(_transaction1).token0
                                })
                            ]
                        })
                    });
                }
            }),
            columnHelper.accessor((transaction)=>transaction, {
                id: "token-amount-1",
                size: 200,
                header: ()=>/*#__PURE__*/ (0,jsx_runtime.jsx)(Table_styled/* HeaderCell */.qN, {
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Table_styled/* FilterHeaderRow */.j4, {
                            clickable: true,
                            onPress: ()=>handleSort(types_and_hooks.PoolTransactionSortableField.Token1Quantity),
                            children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(Text.Text, {
                                variant: "body3",
                                color: "$neutral2",
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                        i18nKey: "common.tokenAmount"
                                    }),
                                    orderBy === types_and_hooks.PoolTransactionSortableField.Token1Quantity && (asc ? " ↑" : " ↓")
                                ]
                            })
                        })
                    }),
                cell: (transaction)=>{
                    var _transaction_getValue, _transaction, _transaction_getValue1, _transaction1;
                    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Cell/* Cell */.b, {
                        loading: showLoadingSkeleton,
                        children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(TableRow, {
                            justifyContent: "flex-end",
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Table_styled/* TableText */.cE, {
                                    variant: "body2",
                                    color: "$neutral1",
                                    children: formatNumber({
                                        input: Math.abs(parseFloat((_transaction_getValue = (_transaction = transaction).getValue) === null || _transaction_getValue === void 0 ? void 0 : _transaction_getValue.call(_transaction).token1Quantity)) || 0,
                                        type: formatNumbers/* NumberType */.sw.TokenQuantityStats
                                    })
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Table_styled/* TokenLinkCell */.Jn, {
                                    token: (_transaction_getValue1 = (_transaction1 = transaction).getValue) === null || _transaction_getValue1 === void 0 ? void 0 : _transaction_getValue1.call(_transaction1).token1
                                })
                            ]
                        })
                    });
                }
            }),
            columnHelper.accessor((transaction)=>transaction.account, {
                id: "maker-address",
                maxSize: 150,
                header: ()=>/*#__PURE__*/ (0,jsx_runtime.jsx)(Table_styled/* HeaderCell */.qN, {
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                            variant: "body3",
                            color: "$neutral2",
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                i18nKey: "common.wallet.label"
                            })
                        })
                    }),
                cell: (makerAddress)=>{
                    var _makerAddress_getValue, _makerAddress, _makerAddress_getValue1, _makerAddress1;
                    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Cell/* Cell */.b, {
                        loading: showLoadingSkeleton,
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Table_styled/* StyledExternalLink */.Bq, {
                            href: (0,linking.getExplorerLink)(chainInfo.id, (_makerAddress_getValue = (_makerAddress = makerAddress).getValue) === null || _makerAddress_getValue === void 0 ? void 0 : _makerAddress_getValue.call(_makerAddress), linking.ExplorerDataType.ADDRESS),
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Table_styled/* TableText */.cE, {
                                children: (0,addresses.shortenAddress)((_makerAddress_getValue1 = (_makerAddress1 = makerAddress).getValue) === null || _makerAddress_getValue1 === void 0 ? void 0 : _makerAddress_getValue1.call(_makerAddress1))
                            })
                        })
                    });
                }
            })
        ];
        return filteredColumns.filter((column)=>Boolean(column));
    }, [
        activeLocalCurrency,
        chainInfo.id,
        media.lg,
        filter,
        filterModalIsOpen,
        formatFiatPrice,
        formatNumber,
        showLoadingSkeleton,
        t,
        orderBy,
        asc,
        handleSort
    ]);
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Table/* Table */.i, {
        columns: columns,
        data: filteredTransactions,
        loading: allDataStillLoading,
        error: combinedError,
        loadMore: loadMore,
        maxWidth: layout/* exploreMaxContentWidthPx */.D6,
        defaultPinnedColumns: [
            "timestamp",
            "swap-type"
        ]
    });
});
/* harmony default export */ const tables_RecentTransactions = (RecentTransactions);

// EXTERNAL MODULE: ../../node_modules/react-redux/es/index.js + 21 modules
var react_redux_es = __webpack_require__(127201);
// EXTERNAL MODULE: ../../node_modules/react-router-dom/dist/index.js
var react_router_dom_dist = __webpack_require__(679961);
// EXTERNAL MODULE: ./src/state/application/reducer.ts
var reducer = __webpack_require__(226484);
// EXTERNAL MODULE: ./src/theme/components/styles/clickable.tsx
var clickable = __webpack_require__(350501);
// EXTERNAL MODULE: ../../packages/ui/src/components/buttons/Button/Button.tsx
var Button = __webpack_require__(725563);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/Plus.tsx
var Plus = __webpack_require__(594514);
;// CONCATENATED MODULE: ./src/pages/Explore/index.tsx


const Explore_cn4 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row ";
const Explore_cn3 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-spa94665593 _justifyContent-flex-start  _width-_md_10037";
const Explore_cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-spa1360334047 _flexWrap-wrap _justifyContent-flex-start  _gap-_md_t-space-spa1360334076";
const Explore_cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _flexShrink-0 _flexDirection-column _width-10037 _minWidth-320px _pt-t-space-spa1360334047 _pb-t-space-spa1360333981 _pr-t-space-spa1360333989 _pl-t-space-spa1360333989  _pt-_md_t-space-spa1360334076 _pr-_md_t-space-spa1360334076 _pb-_md_t-space-spa1360334076 _pl-_md_t-space-spa1360334076";































function usePages() {
    const { t } = (0,es.useTranslation)();
    return [
        {
            title: t("common.tokens"),
            key: constants/* ExploreTab */.g.Tokens,
            component: TokenTable/* TopTokensTable */.Bt,
            loggingElementName: events.InterfaceElementName.EXPLORE_TOKENS_TAB
        },
        {
            title: t("common.pools"),
            key: constants/* ExploreTab */.g.Pools,
            component: PoolTable/* ExploreTopPoolTable */.WM,
            loggingElementName: events.InterfaceElementName.EXPLORE_POOLS_TAB
        },
        {
            title: t("common.transactions"),
            key: constants/* ExploreTab */.g.Transactions,
            component: tables_RecentTransactions,
            loggingElementName: events.InterfaceElementName.EXPLORE_TRANSACTIONS_TAB
        }
    ];
}
const HeaderTab = (0,styled/* styled */.z)(Text.Text, {
    ...clickable/* ClickableTamaguiStyle */.G,
    variant: "heading3",
    userSelect: "none",
    color: "$neutral2",
    variants: {
        large: {
            true: {
                fontSize: 24,
                lineHeight: 32
            }
        },
        active: {
            true: {
                color: "$neutral1",
                hoverStyle: {
                    opacity: 1
                }
            }
        },
        disabled: {
            true: {
                color: "$neutral3",
                cursor: "default",
                hoverStyle: {
                    opacity: 1
                }
            }
        }
    }
});
const Explore = ({ initialTab })=>{
    var _chainInfo, _chainInfo1;
    const { t } = (0,es.useTranslation)();
    const media = (0,useMedia/* useMedia */.GS)();
    const tabNavRef = (0,react.useRef)(null);
    const resetManualOutage = (0,jotai_utils.useResetAtom)(outageBanner/* manualChainOutageAtom */.r);
    const Pages = usePages();
    const [params] = (0,react_router_dom_dist.useSearchParams)();
    const dispatch = (0,react_redux_es.useDispatch)();
    const navigate = (0,dist/* useNavigate */.s0)();
    const location = (0,dist/* useLocation */.TH)();
    const initialKey = (0,react.useMemo)(()=>{
        const key = initialTab && Pages.findIndex((page)=>page.key === initialTab);
        if (!key || key === -1) {
            return 0;
        }
        return key;
    }, [
        initialTab,
        Pages
    ]);
    (0,react.useEffect)(()=>{
        if (tabNavRef.current && initialTab) {
            const offsetTop = tabNavRef.current.getBoundingClientRect().top + window.scrollY;
            window.scrollTo({
                top: offsetTop - 90,
                behavior: "smooth"
            });
        }
    }, []);
    (0,react.useEffect)(()=>{
        const notFound = params.get("result") === events.ModalName.NotFound;
        const type = params.get("type");
        if (notFound) {
            switch(type){
                case constants/* ExploreTab */.g.Tokens:
                    dispatch((0,reducer/* setOpenModal */.i3)({
                        name: events.ModalName.TokenNotFound
                    }));
                    break;
                case constants/* ExploreTab */.g.Pools:
                    dispatch((0,reducer/* setOpenModal */.i3)({
                        name: events.ModalName.PoolNotFound
                    }));
                    break;
            }
            navigate(location.pathname, {
                replace: true
            });
        }
    }, [
        params,
        dispatch,
        navigate,
        location
    ]);
    const [currentTab, setCurrentTab] = (0,react.useState)(initialKey);
    const { tab: tabName } = (0,redirects/* useExploreParams */.X)();
    const tab = tabName ?? constants/* ExploreTab */.g.Tokens;
    const urlChainId = (0,chainParams/* useChainIdFromUrlParam */._4)();
    const chainInfo = (0,react.useMemo)(()=>{
        return urlChainId ? (0,chains_chainInfo.getChainInfo)(urlChainId) : void 0;
    }, [
        urlChainId
    ]);
    (0,react.useEffect)(()=>{
        const tabIndex = Pages.findIndex((page)=>page.key === tab);
        if (tabIndex !== -1) {
            setCurrentTab(tabIndex);
        }
        resetManualOutage();
    }, [
        resetManualOutage,
        tab,
        Pages
    ]);
    const { component: Page, key: currentKey } = Pages[currentTab];
    useOnGlobalChainSwitch((0,react.useCallback)((chain)=>{
        const chainName = chain && (0,utils.toGraphQLChain)(chain);
        if (chainName && (0,utils.isBackendSupportedChain)(chainName)) {
            navigate((0,util/* getTokenExploreURL */.Ow)({
                tab,
                chainUrlParam: (0,chainParams/* getChainUrlParam */.C)(chain)
            }), {
                replace: true
            });
        }
    }, [
        navigate,
        tab
    ]));
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(Trace["default"], {
        logImpression: true,
        page: events.InterfacePageName.EXPLORE_PAGE,
        properties: {
            chainName: (_chainInfo = chainInfo) === null || _chainInfo === void 0 ? void 0 : _chainInfo.backendChain.chain
        },
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(explore/* ExploreContextProvider */.$O, {
                chainId: (_chainInfo1 = chainInfo) === null || _chainInfo1 === void 0 ? void 0 : _chainInfo1.id,
                children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                    className: Explore_cn,
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Explore_ExploreStatsSection, {}),
                        /*#__PURE__*/ (0,jsx_runtime.jsxs)(Flex.Flex, {
                            ref: tabNavRef,
                            row: true,
                            maxWidth: layout/* exploreMaxContentWidth */.we,
                            mt: 80,
                            mx: "auto",
                            mb: "$spacing4",
                            alignItems: "center",
                            justifyContent: "space-between",
                            width: "100%",
                            $lg: {
                                row: false,
                                flexDirection: "column",
                                mx: "unset",
                                alignItems: "flex-start",
                                gap: "$spacing16"
                            },
                            ...currentKey === constants/* ExploreTab */.g.Pools && {
                                $lg: {},
                                $xl: {
                                    row: false,
                                    flexDirection: "column",
                                    mx: "unset",
                                    alignItems: "flex-start",
                                    gap: "$spacing16"
                                }
                            },
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                    "data-testid": "explore-navbar",
                                    className: Explore_cn2,
                                    children: Pages.map(({ title, loggingElementName, key }, index)=>{
                                        const url = (0,util/* getTokenExploreURL */.Ow)({
                                            tab: key,
                                            chainUrlParam: chainInfo ? (0,chainParams/* getChainUrlParam */.C)(chainInfo.id) : ""
                                        });
                                        return /*#__PURE__*/ (0,jsx_runtime.jsx)(Trace["default"], {
                                            logPress: true,
                                            eventOnTrigger: events.SharedEventName.NAVBAR_CLICKED,
                                            element: loggingElementName,
                                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(HeaderTab, {
                                                onPress: ()=>navigate(url),
                                                active: currentTab === index,
                                                children: title
                                            }, key)
                                        }, index);
                                    })
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                    className: Explore_cn3,
                                    children: [
                                        currentKey === constants/* ExploreTab */.g.Pools && /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                            className: Explore_cn4,
                                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                                                size: "small",
                                                icon: /*#__PURE__*/ (0,jsx_runtime.jsx)(Plus/* Plus */.v, {}),
                                                onPress: ()=>navigate("/positions/create"),
                                                children: media.sm ? t("common.add.label") : t("common.addLiquidity")
                                            })
                                        }),
                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(TableNetworkFilter, {
                                            showMultichainOption: currentKey !== constants/* ExploreTab */.g.Transactions
                                        }),
                                        currentKey === constants/* ExploreTab */.g.Tokens && /*#__PURE__*/ (0,jsx_runtime.jsx)(VolumeTimeFrameSelector/* default */.ZP, {}),
                                        currentKey === constants/* ExploreTab */.g.Pools && /*#__PURE__*/ (0,jsx_runtime.jsx)(ProtocolFilter/* default */.Z, {}),
                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(SearchBar, {
                                            tab: currentKey
                                        })
                                    ]
                                })
                            ]
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Page, {})
                    ]
                })
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(TokenNotFoundModal["default"], {}),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(PoolNotFoundModal["default"], {})
        ]
    });
};
/* harmony default export */ const pages_Explore = (Explore);
__webpack_require__(600350);


/***/ })

}]);