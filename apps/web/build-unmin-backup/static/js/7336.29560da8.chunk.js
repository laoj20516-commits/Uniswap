"use strict";
(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[7336],{

/***/ 3975:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 110225:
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

/***/ 561595:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   i: () => (/* binding */ LpIncentivesAprDisplay)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var components_Liquidity_LPIncentiveFeeStatTooltip__WEBPACK_IMPORTED_MODULE_11__ = __webpack_require__(293575);
/* harmony import */ var components_LpIncentives_constants__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(863445);
/* harmony import */ var components_Tooltip__WEBPACK_IMPORTED_MODULE_10__ = __webpack_require__(919550);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(439891);
/* harmony import */ var theme_components_styles__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(350501);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(27026);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_9__ = __webpack_require__(820503);
/* harmony import */ var uniswap_src_components_CurrencyLogo_CurrencyLogo__WEBPACK_IMPORTED_MODULE_8__ = __webpack_require__(254425);
/* harmony import */ var uniswap_src_features_language_LocalizationContext__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(610889);
/* harmony import */ var uniswap_src_features_tokens_useCurrencyInfo__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(195383);
/* harmony import */ var uniswap_src_utils_currencyId__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(119547);












function LpIncentivesAprDisplay({ lpIncentiveRewardApr, isSmall, hideBackground, showTokenSymbol, tooltipProps, ...rest }) {
    const { t } = (0,react_i18next__WEBPACK_IMPORTED_MODULE_1__.useTranslation)();
    const { formatPercent } = (0,uniswap_src_features_language_LocalizationContext__WEBPACK_IMPORTED_MODULE_2__.useLocalizationContext)();
    const rewardCurrencyInfo = (0,uniswap_src_features_tokens_useCurrencyInfo__WEBPACK_IMPORTED_MODULE_3__.useCurrencyInfo)((0,uniswap_src_utils_currencyId__WEBPACK_IMPORTED_MODULE_4__.buildCurrencyId)(components_LpIncentives_constants__WEBPACK_IMPORTED_MODULE_5__/* .LP_INCENTIVES_CHAIN_ID */ .X, components_LpIncentives_constants__WEBPACK_IMPORTED_MODULE_5__.LP_INCENTIVES_REWARD_TOKEN.address));
    const content = /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Flex, {
        row: true,
        backgroundColor: hideBackground ? void 0 : "$accent2",
        px: hideBackground ? void 0 : "$spacing6",
        borderRadius: hideBackground ? void 0 : "$rounded6",
        gap: "$spacing6",
        alignItems: "center",
        width: "fit-content",
        ...tooltipProps ? theme_components_styles__WEBPACK_IMPORTED_MODULE_7__/* .ClickableTamaguiStyle */ .G : {},
        ...rest,
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(uniswap_src_components_CurrencyLogo_CurrencyLogo__WEBPACK_IMPORTED_MODULE_8__.CurrencyLogo, {
                currencyInfo: rewardCurrencyInfo,
                size: isSmall ? 12 : 16
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_9__.Text, {
                variant: isSmall ? "body4" : "body3",
                color: "$accent1",
                children: showTokenSymbol ? `${formatPercent(lpIncentiveRewardApr)} ${components_LpIncentives_constants__WEBPACK_IMPORTED_MODULE_5__.LP_INCENTIVES_REWARD_TOKEN.symbol}` : t("pool.rewardAPR.percent", {
                    pct: formatPercent(lpIncentiveRewardApr)
                })
            })
        ]
    });
    if (tooltipProps) {
        return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Tooltip__WEBPACK_IMPORTED_MODULE_10__/* .MouseoverTooltip */ .ud, {
            padding: 0,
            text: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Liquidity_LPIncentiveFeeStatTooltip__WEBPACK_IMPORTED_MODULE_11__/* ["default"] */ .Z, {
                currency0Info: tooltipProps.currency0Info,
                currency1Info: tooltipProps.currency1Info,
                chainId: components_LpIncentives_constants__WEBPACK_IMPORTED_MODULE_5__/* .LP_INCENTIVES_CHAIN_ID */ .X,
                poolApr: tooltipProps.poolApr,
                lpIncentiveRewardApr: lpIncentiveRewardApr,
                totalApr: tooltipProps.totalApr
            }),
            size: components_Tooltip__WEBPACK_IMPORTED_MODULE_10__/* .TooltipSize */ .Oz.Small,
            placement: "top",
            children: content
        });
    }
    return content;
}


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

/***/ 416344:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   A: () => (/* binding */ V2Unsupported)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var components_deprecated_Column__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(675941);
/* harmony import */ var lib_styled_components__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(893636);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(439891);
/* harmony import */ var theme_components__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(760733);






const TextWrapper = lib_styled_components__WEBPACK_IMPORTED_MODULE_2__/* ["default"] */ .ZP.div`
  border: 1px solid ${({ theme })=>theme.neutral3};
  padding: 16px 12px;
  border-radius: 12px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
`;
function V2Unsupported() {
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_deprecated_Column__WEBPACK_IMPORTED_MODULE_3__/* .AutoColumn */ .Tz, {
        gap: "lg",
        justify: "center",
        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_deprecated_Column__WEBPACK_IMPORTED_MODULE_3__/* .AutoColumn */ .Tz, {
            gap: "md",
            style: {
                width: "100%"
            },
            children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(TextWrapper, {
                children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(theme_components__WEBPACK_IMPORTED_MODULE_4__/* .ThemedText */ .T.BodySecondary, {
                    color: "neutral2",
                    textAlign: "center",
                    children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_1__.Trans, {
                        i18nKey: "v2.notAvailable"
                    })
                })
            })
        })
    });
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

/***/ 21421:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   A: () => (/* binding */ useTotalSupply)
/* harmony export */ });
/* harmony import */ var _uniswap_sdk_core__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(100760);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(566112);
/* harmony import */ var utils_wagmi__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(360665);
/* harmony import */ var viem__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(599192);
/* harmony import */ var wagmi__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(733178);






function useTotalSupply(token) {
    var _token, _token1;
    const address = ((_token = token) === null || _token === void 0 ? void 0 : _token.isToken) ? (0,utils_wagmi__WEBPACK_IMPORTED_MODULE_2__/* .assume0xAddress */ .c)(token.address) : void 0;
    const { data } = (0,wagmi__WEBPACK_IMPORTED_MODULE_3__/* .useReadContract */ .u)({
        address,
        chainId: (_token1 = token) === null || _token1 === void 0 ? void 0 : _token1.chainId,
        abi: viem__WEBPACK_IMPORTED_MODULE_4__/* .erc20Abi */ .Wo,
        functionName: "totalSupply"
    });
    return (0,react__WEBPACK_IMPORTED_MODULE_1__.useMemo)(()=>{
        var _token, _data;
        return ((_token = token) === null || _token === void 0 ? void 0 : _token.isToken) && data ? _uniswap_sdk_core__WEBPACK_IMPORTED_MODULE_0__.CurrencyAmount.fromRawAmount(token, (_data = data) === null || _data === void 0 ? void 0 : _data.toString()) : void 0;
    }, [
        token,
        data
    ]);
}


/***/ }),

/***/ 231141:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (/* binding */ PoolFinder)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_19__ = __webpack_require__(478350);
/* harmony import */ var uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_19___default = /*#__PURE__*/__webpack_require__.n(uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_19__);
/* harmony import */ var components_AccountDrawer_MiniPortfolio_hooks__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(501739);
/* harmony import */ var components_BreadcrumbNav__WEBPACK_IMPORTED_MODULE_20__ = __webpack_require__(537241);
/* harmony import */ var components_Logo_DoubleLogo__WEBPACK_IMPORTED_MODULE_25__ = __webpack_require__(577837);
/* harmony import */ var components_SearchModal_CurrencySearchModal__WEBPACK_IMPORTED_MODULE_27__ = __webpack_require__(707339);
/* harmony import */ var components_V2Unsupported__WEBPACK_IMPORTED_MODULE_17__ = __webpack_require__(416344);
/* harmony import */ var hooks_useAccount__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(359352);
/* harmony import */ var hooks_useNetworkSupportsV2__WEBPACK_IMPORTED_MODULE_16__ = __webpack_require__(499384);
/* harmony import */ var hooks_useTotalSupply__WEBPACK_IMPORTED_MODULE_12__ = __webpack_require__(21421);
/* harmony import */ var hooks_useV2Pairs__WEBPACK_IMPORTED_MODULE_9__ = __webpack_require__(307992);
/* harmony import */ var jsbi__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(660628);
/* harmony import */ var jsbi__WEBPACK_IMPORTED_MODULE_1___default = /*#__PURE__*/__webpack_require__.n(jsbi__WEBPACK_IMPORTED_MODULE_1__);
/* harmony import */ var ms__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(510936);
/* harmony import */ var ms__WEBPACK_IMPORTED_MODULE_2___default = /*#__PURE__*/__webpack_require__.n(ms__WEBPACK_IMPORTED_MODULE_2__);
/* harmony import */ var pages_Pool_Positions_create_SelectTokenStep__WEBPACK_IMPORTED_MODULE_23__ = __webpack_require__(145084);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(566112);
/* harmony import */ var react_feather__WEBPACK_IMPORTED_MODULE_21__ = __webpack_require__(191769);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(439891);
/* harmony import */ var state_connection_hooks__WEBPACK_IMPORTED_MODULE_11__ = __webpack_require__(456210);
/* harmony import */ var state_user_hooks__WEBPACK_IMPORTED_MODULE_10__ = __webpack_require__(119511);
/* harmony import */ var types_position__WEBPACK_IMPORTED_MODULE_24__ = __webpack_require__(677169);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_22__ = __webpack_require__(820503);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_26__ = __webpack_require__(725563);
/* harmony import */ var uniswap_src_constants_tokens__WEBPACK_IMPORTED_MODULE_8__ = __webpack_require__(167759);
/* harmony import */ var uniswap_src_features_telemetry_Trace__WEBPACK_IMPORTED_MODULE_18__ = __webpack_require__(720720);
/* harmony import */ var uniswap_src_features_tokens_useCurrencyInfo__WEBPACK_IMPORTED_MODULE_14__ = __webpack_require__(195383);
/* harmony import */ var uniswap_src_features_transactions_hooks_useUSDCPrice__WEBPACK_IMPORTED_MODULE_13__ = __webpack_require__(826003);
/* harmony import */ var uniswap_src_utils_currencyId__WEBPACK_IMPORTED_MODULE_15__ = __webpack_require__(119547);
/* harmony import */ var utils_formatNumbers__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(518462);


const _cn7 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row ";
const _cn6 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column  _flexDirection-_md_row-reverse _gap-_md_t-space-gap56 _alignItems-_md_center _justifyContent-_md_space-betwe3241";
const _cn5 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _gap-t-space-gap1573  _justifyContent-_md_space-betwe3241";
const _cn4 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _mt-t-space-gap1569 _width-10037 _alignItems-center _justifyContent-space-betwe3241 _pt-t-space-pad1331704925 _pr-t-space-pad1331704925 _pb-t-space-pad1331704925 _pl-t-space-pad1331704925 _borderTopLeftRadius-t-radius-ro291586449 _borderTopRightRadius-t-radius-ro291586449 _borderBottomRightRadius-t-radius-ro291586449 _borderBottomLeftRadius-t-radius-ro291586449 _borderTopWidth-t-space-spa94665586 _borderRightWidth-t-space-spa94665586 _borderBottomWidth-t-space-spa94665586 _borderLeftWidth-t-space-spa94665586 _borderTopColor-surface3 _borderRightColor-surface3 _borderBottomColor-surface3 _borderLeftColor-surface3 _borderBottomStyle-solid _borderTopStyle-solid _borderLeftStyle-solid _borderRightStyle-solid  _flexDirection-_md_column _gap-_md_t-space-gap1573 _alignItems-_md_flex-start";
const _cn3 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap1573 _mt-t-space-spa1360334080  _flexDirection-_md_column";
const _cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _mt-t-space-spa1360333989 _borderTopLeftRadius-t-radius-ro291586424 _borderTopRightRadius-t-radius-ro291586424 _borderBottomRightRadius-t-radius-ro291586424 _borderBottomLeftRadius-t-radius-ro291586424 _borderTopColor-surface3 _borderRightColor-surface3 _borderBottomColor-surface3 _borderLeftColor-surface3 _borderTopWidth-t-space-spa94665586 _borderRightWidth-t-space-spa94665586 _borderBottomWidth-t-space-spa94665586 _borderLeftWidth-t-space-spa94665586 _pt-t-space-spa1360334047 _pr-t-space-spa1360334047 _pb-t-space-spa1360334047 _pl-t-space-spa1360334047 _borderBottomStyle-solid _borderTopStyle-solid _borderLeftStyle-solid _borderRightStyle-solid ";
const _cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _width-10037 _pt-t-space-spa1360333981 _pb-t-space-spa1360333981 _pr-t-space-spa1360333989 _pl-t-space-spa1360333989 _maxWidth-650px ";


























function PoolFinder() {
    var _pair, _pair1, _pair2, _currency0, _currency1;
    const account = (0,hooks_useAccount__WEBPACK_IMPORTED_MODULE_5__/* .useAccount */ .m)();
    const { t } = (0,react_i18next__WEBPACK_IMPORTED_MODULE_4__.useTranslation)();
    const accountDrawer = (0,components_AccountDrawer_MiniPortfolio_hooks__WEBPACK_IMPORTED_MODULE_6__/* .useAccountDrawer */ .Q)();
    const { formatCurrencyAmount } = (0,utils_formatNumbers__WEBPACK_IMPORTED_MODULE_7__/* .useFormatter */ .Gb)();
    const [success, setSuccess] = (0,react__WEBPACK_IMPORTED_MODULE_3__.useState)(false);
    const [currency0, setCurrency0] = (0,react__WEBPACK_IMPORTED_MODULE_3__.useState)(()=>account.chainId ? (0,uniswap_src_constants_tokens__WEBPACK_IMPORTED_MODULE_8__.nativeOnChain)(account.chainId) : void 0);
    const [currency1, setCurrency1] = (0,react__WEBPACK_IMPORTED_MODULE_3__.useState)();
    const [currencySearchInputState, setCurrencySearchInputState] = (0,react__WEBPACK_IMPORTED_MODULE_3__.useState)(void 0);
    const [, pair] = (0,hooks_useV2Pairs__WEBPACK_IMPORTED_MODULE_9__/* .useV2Pair */ .Oo)(currency0, currency1);
    const addPair = (0,state_user_hooks__WEBPACK_IMPORTED_MODULE_10__/* .usePairAdder */ .uB)();
    (0,react__WEBPACK_IMPORTED_MODULE_3__.useEffect)(()=>{
        if (pair) {
            addPair(pair);
        }
    }, [
        pair,
        addPair
    ]);
    const position = (0,state_connection_hooks__WEBPACK_IMPORTED_MODULE_11__/* .useTokenBalance */ .mM)(account.address, (_pair = pair) === null || _pair === void 0 ? void 0 : _pair.liquidityToken);
    const hasPosition = Boolean(position && jsbi__WEBPACK_IMPORTED_MODULE_1___default().greaterThan(position.quotient, jsbi__WEBPACK_IMPORTED_MODULE_1___default().BigInt(0)));
    const userPoolBalance = (0,state_connection_hooks__WEBPACK_IMPORTED_MODULE_11__/* .useTokenBalance */ .mM)(account.address, (_pair1 = pair) === null || _pair1 === void 0 ? void 0 : _pair1.liquidityToken);
    const totalPoolTokens = (0,hooks_useTotalSupply__WEBPACK_IMPORTED_MODULE_12__/* .useTotalSupply */ .A)((_pair2 = pair) === null || _pair2 === void 0 ? void 0 : _pair2.liquidityToken);
    const [token0Deposited, token1Deposited] = !!pair && !!totalPoolTokens && !!userPoolBalance && // this condition is a short-circuit in the case where useTokenBalance updates sooner than useTotalSupply
    jsbi__WEBPACK_IMPORTED_MODULE_1___default().greaterThanOrEqual(totalPoolTokens.quotient, userPoolBalance.quotient) ? [
        pair.getLiquidityValue(pair.token0, totalPoolTokens, userPoolBalance, false),
        pair.getLiquidityValue(pair.token1, totalPoolTokens, userPoolBalance, false)
    ] : [
        void 0,
        void 0
    ];
    const token0UsdValue = (0,uniswap_src_features_transactions_hooks_useUSDCPrice__WEBPACK_IMPORTED_MODULE_13__.useUSDCValue)(token0Deposited);
    const token1UsdValue = (0,uniswap_src_features_transactions_hooks_useUSDCPrice__WEBPACK_IMPORTED_MODULE_13__.useUSDCValue)(token1Deposited);
    const currency0CurrencyInfo = (0,uniswap_src_features_tokens_useCurrencyInfo__WEBPACK_IMPORTED_MODULE_14__.useCurrencyInfo)((0,uniswap_src_utils_currencyId__WEBPACK_IMPORTED_MODULE_15__.currencyId)(currency0));
    const currency1CurrencyInfo = (0,uniswap_src_features_tokens_useCurrencyInfo__WEBPACK_IMPORTED_MODULE_14__.useCurrencyInfo)((0,uniswap_src_utils_currencyId__WEBPACK_IMPORTED_MODULE_15__.currencyId)(currency1));
    const networkSupportsV2 = (0,hooks_useNetworkSupportsV2__WEBPACK_IMPORTED_MODULE_16__/* .useNetworkSupportsV2 */ .G)();
    if (!networkSupportsV2) {
        return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_V2Unsupported__WEBPACK_IMPORTED_MODULE_17__/* .V2Unsupported */ .A, {});
    }
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(uniswap_src_features_telemetry_Trace__WEBPACK_IMPORTED_MODULE_18__["default"], {
        logImpression: true,
        page: uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_19__.InterfacePageName.POOL_PAGE,
        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
            className: _cn,
            children: [
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_BreadcrumbNav__WEBPACK_IMPORTED_MODULE_20__/* .BreadcrumbNavContainer */ .zG, {
                    "aria-label": "breadcrumb-nav",
                    children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(components_BreadcrumbNav__WEBPACK_IMPORTED_MODULE_20__/* .BreadcrumbNavLink */ .yY, {
                        style: {
                            gap: "8px"
                        },
                        to: "/positions",
                        children: [
                            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_feather__WEBPACK_IMPORTED_MODULE_21__/* ["default"] */ .Z, {
                                size: 14
                            }),
                            " ",
                            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_4__.Trans, {
                                i18nKey: "pool.positions.title"
                            })
                        ]
                    })
                }),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_22__.Text, {
                    variant: "heading2",
                    children: t("pool.import.positions.v2")
                }),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                    className: _cn2,
                    children: [
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_22__.Text, {
                            variant: "subheading1",
                            children: t("pool.selectPair")
                        }),
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_22__.Text, {
                            variant: "body3",
                            mt: "$gap4",
                            children: t("pool.import.positions.v2.selectPair.description")
                        }),
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                            className: _cn3,
                            children: [
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(pages_Pool_Positions_create_SelectTokenStep__WEBPACK_IMPORTED_MODULE_23__/* .CurrencySelector */ .v, {
                                    currencyInfo: currency0CurrencyInfo,
                                    onPress: ()=>setCurrencySearchInputState(types_position__WEBPACK_IMPORTED_MODULE_24__/* .PositionField */ .R.TOKEN0)
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(pages_Pool_Positions_create_SelectTokenStep__WEBPACK_IMPORTED_MODULE_23__/* .CurrencySelector */ .v, {
                                    currencyInfo: currency1CurrencyInfo,
                                    onPress: ()=>setCurrencySearchInputState(types_position__WEBPACK_IMPORTED_MODULE_24__/* .PositionField */ .R.TOKEN1)
                                })
                            ]
                        }),
                        currency0 && currency1 && account.isConnected ? /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.Fragment, {
                            children: [
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_22__.Text, {
                                    variant: "subheading1",
                                    mt: "$gap32",
                                    children: t("poolFinder.availablePools")
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_22__.Text, {
                                    variant: "body3",
                                    mt: "$gap4",
                                    children: hasPosition ? t("poolFinder.availablePools.found.description") : t("poolFinder.availablePools.notFound.description")
                                })
                            ]
                        }) : null,
                        hasPosition && pair && token0UsdValue && token1UsdValue && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                            className: _cn4,
                            children: [
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                                    className: _cn5,
                                    children: [
                                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Logo_DoubleLogo__WEBPACK_IMPORTED_MODULE_25__/* .DoubleCurrencyLogo */ .g, {
                                            currencies: [
                                                currency0,
                                                currency1
                                            ],
                                            size: 40
                                        }),
                                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(ui_src__WEBPACK_IMPORTED_MODULE_22__.Text, {
                                            variant: "subheading1",
                                            children: [
                                                (_currency0 = currency0) === null || _currency0 === void 0 ? void 0 : _currency0.symbol,
                                                "/",
                                                (_currency1 = currency1) === null || _currency1 === void 0 ? void 0 : _currency1.symbol
                                            ]
                                        })
                                    ]
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                                    className: _cn6,
                                    children: [
                                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_22__.Text, {
                                            variant: "body2",
                                            textAlign: "right",
                                            children: formatCurrencyAmount({
                                                amount: token0UsdValue.add(token1UsdValue),
                                                type: utils_formatNumbers__WEBPACK_IMPORTED_MODULE_7__/* .NumberType */ .sw.FiatTokenQuantity
                                            })
                                        }),
                                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_22__.Text, {
                                            variant: "body3",
                                            color: "$neutral2",
                                            children: t("position.value")
                                        })
                                    ]
                                })
                            ]
                        }),
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
                            className: _cn7,
                            children: !account.isConnected ? /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_26__/* .Button */ .z, {
                                size: "large",
                                emphasis: "secondary",
                                mt: "$gap32",
                                onPress: accountDrawer.open,
                                children: t("common.connectWallet.button")
                            }) : /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_26__/* .Button */ .z, {
                                size: "large",
                                emphasis: "secondary",
                                mt: "$gap32",
                                isDisabled: !hasPosition || success,
                                onPress: ()=>{
                                    if (hasPosition && pair) {
                                        addPair(pair);
                                        setSuccess(true);
                                        setTimeout(()=>{
                                            setSuccess(false);
                                        }, ms__WEBPACK_IMPORTED_MODULE_2___default()("3s"));
                                    }
                                },
                                children: hasPosition ? success ? t("pool.import.success") : t("pool.import") : t("common.button.continue")
                            })
                        })
                    ]
                }),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_SearchModal_CurrencySearchModal__WEBPACK_IMPORTED_MODULE_27__/* ["default"] */ .Z, {
                    isOpen: currencySearchInputState !== void 0,
                    onDismiss: ()=>setCurrencySearchInputState(void 0),
                    onCurrencySelect: (currency)=>{
                        if (currencySearchInputState === types_position__WEBPACK_IMPORTED_MODULE_24__/* .PositionField */ .R.TOKEN0) {
                            setCurrency0(currency);
                        } else if (currencySearchInputState === types_position__WEBPACK_IMPORTED_MODULE_24__/* .PositionField */ .R.TOKEN1) {
                            setCurrency1(currency);
                        }
                        setCurrencySearchInputState(void 0);
                    }
                })
            ]
        })
    });
}
__webpack_require__(110225);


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

/***/ 990359:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   R: () => (/* binding */ DocumentList)
/* harmony export */ });
/* unused harmony export AnimatedDocumentList */
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var react_native_svg__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(7182);
/* harmony import */ var _factories_createIcon__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(619695);




const [DocumentList, AnimatedDocumentList] = (0,_factories_createIcon__WEBPACK_IMPORTED_MODULE_2__/* .createIcon */ .I)({
    name: "DocumentList",
    getIcon: (props)=>/*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_native_svg__WEBPACK_IMPORTED_MODULE_1__/* .Svg */ .ny, {
            viewBox: "0 0 29 28",
            fill: "none",
            ...props,
            children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_native_svg__WEBPACK_IMPORTED_MODULE_1__/* .Path */ .y$, {
                d: "M25 13.4167V21.2917C25 22.0967 24.3467 22.75 23.5417 22.75C22.7367 22.75 22.0833 22.0967 22.0833 21.2917V11.6667H23.25C24.216 11.6667 25 12.4507 25 13.4167ZM20.3333 22.1667V7C20.3333 4.66667 19.1667 3.5 16.8333 3.5H7.5C5.16667 3.5 4 4.66667 4 7V21C4 23.3333 5.16667 24.5 7.5 24.5H22.6667C21.3787 24.5 20.3333 23.4558 20.3333 22.1667ZM8.08333 19.5417C7.60033 19.5417 7.20833 19.1497 7.20833 18.6667C7.20833 18.1837 7.60033 17.7917 8.08333 17.7917C8.56633 17.7917 8.95833 18.1837 8.95833 18.6667C8.95833 19.1497 8.56633 19.5417 8.08333 19.5417ZM8.08333 14.875C7.60033 14.875 7.20833 14.483 7.20833 14C7.20833 13.517 7.60033 13.125 8.08333 13.125C8.56633 13.125 8.95833 13.517 8.95833 14C8.95833 14.483 8.56633 14.875 8.08333 14.875ZM8.08333 10.2083C7.60033 10.2083 7.20833 9.81633 7.20833 9.33333C7.20833 8.85033 7.60033 8.45833 8.08333 8.45833C8.56633 8.45833 8.95833 8.85033 8.95833 9.33333C8.95833 9.81633 8.56633 10.2083 8.08333 10.2083ZM16.25 19.5417H11C10.517 19.5417 10.125 19.1497 10.125 18.6667C10.125 18.1837 10.517 17.7917 11 17.7917H16.25C16.733 17.7917 17.125 18.1837 17.125 18.6667C17.125 19.1497 16.733 19.5417 16.25 19.5417ZM16.25 14.875H11C10.517 14.875 10.125 14.483 10.125 14C10.125 13.517 10.517 13.125 11 13.125H16.25C16.733 13.125 17.125 13.517 17.125 14C17.125 14.483 16.733 14.875 16.25 14.875ZM16.25 10.2083H11C10.517 10.2083 10.125 9.81633 10.125 9.33333C10.125 8.85033 10.517 8.45833 11 8.45833H16.25C16.733 8.45833 17.125 8.85033 17.125 9.33333C17.125 9.81633 16.733 10.2083 16.25 10.2083Z",
                fill: "currentColor"
            })
        }),
    defaultFill: "#7D7D7D"
});


/***/ })

}]);