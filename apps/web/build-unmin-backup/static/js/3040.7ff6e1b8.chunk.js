"use strict";
(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[3040],{

/***/ 360387:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 219611:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 73051:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 981892:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   Y: () => (/* binding */ LPIncentiveRewardsBadge)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var components_Logo_CurrencyLogo__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(468445);
/* harmony import */ var components_LpIncentives_constants__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(863445);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(820503);
/* harmony import */ var uniswap_src_components_badge_Badge__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(557768);


const _cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-spa94665589 _alignItems-center ";




const LPIncentiveRewardsBadge = ({ formattedRewardApr })=>{
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(uniswap_src_components_badge_Badge__WEBPACK_IMPORTED_MODULE_1__["default"], {
        width: "fit-content",
        badgeVariant: uniswap_src_components_badge_Badge__WEBPACK_IMPORTED_MODULE_1__.BadgeVariant.SOFT,
        borderRadius: "$rounded6",
        py: "$spacing2",
        pl: "$spacing4",
        pr: "$spacing4",
        mb: "$spacing1",
        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
            className: _cn,
            children: [
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(ui_src__WEBPACK_IMPORTED_MODULE_2__.Text, {
                    variant: "buttonLabel4",
                    color: "$accent1",
                    children: [
                        "+",
                        formattedRewardApr
                    ]
                }),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Logo_CurrencyLogo__WEBPACK_IMPORTED_MODULE_3__/* ["default"] */ .Z, {
                    currency: components_LpIncentives_constants__WEBPACK_IMPORTED_MODULE_4__.LP_INCENTIVES_REWARD_TOKEN,
                    size: 12
                })
            ]
        })
    });
};
__webpack_require__(73051);


/***/ }),

/***/ 933040:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {


// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  T: () => (/* binding */ LiquidityPositionCard),
  h: () => (/* binding */ LiquidityPositionCardLoader)
});

// EXTERNAL MODULE: ../../node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(384250);
// EXTERNAL MODULE: ../../node_modules/@uniswap/client-pools/dist/pools/v1/types_pb.js
var types_pb = __webpack_require__(630699);
// EXTERNAL MODULE: ./src/features/Liquidity/charts/LiquidityPositionRangeChart/LiquidityPositionRangeChart.tsx + 15 modules
var LiquidityPositionRangeChart = __webpack_require__(157490);
// EXTERNAL MODULE: ./src/types/position.ts
var position = __webpack_require__(677169);
// EXTERNAL MODULE: ./src/components/DropdownSelector/AdaptiveDropdown.tsx
var AdaptiveDropdown = __webpack_require__(117497);
// EXTERNAL MODULE: ./src/components/Liquidity/LPIncentiveFeeStatTooltip.tsx + 1 modules
var LPIncentiveFeeStatTooltip = __webpack_require__(293575);
// EXTERNAL MODULE: ./src/components/Liquidity/LPIncentiveRewardsBadge.tsx
var LPIncentiveRewardsBadge = __webpack_require__(981892);
// EXTERNAL MODULE: ./src/components/Liquidity/hooks.ts + 2 modules
var hooks = __webpack_require__(575171);
// EXTERNAL MODULE: ./src/components/Tooltip.tsx + 1 modules
var Tooltip = __webpack_require__(919550);
// EXTERNAL MODULE: ./src/pages/Pool/Positions/shared.tsx
var shared = __webpack_require__(513637);
// EXTERNAL MODULE: ../../node_modules/react-i18next/dist/es/index.js + 15 modules
var es = __webpack_require__(439891);
// EXTERNAL MODULE: ./src/theme/components/styles/clickable.tsx
var clickable = __webpack_require__(350501);
// EXTERNAL MODULE: ../../node_modules/@tamagui/constants/dist/esm/index.mjs + 1 modules
var esm = __webpack_require__(828071);
// EXTERNAL MODULE: ../../node_modules/@tamagui/web/dist/esm/styled.mjs + 2 modules
var styled = __webpack_require__(56250);
// EXTERNAL MODULE: ../../packages/ui/src/components/text/Text.tsx + 1 modules
var Text = __webpack_require__(820503);
// EXTERNAL MODULE: ../../node_modules/@tamagui/web/dist/esm/hooks/useMedia.mjs
var useMedia = __webpack_require__(761321);
// EXTERNAL MODULE: ../../packages/ui/src/components/layout/Flex.tsx
var Flex = __webpack_require__(27026);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/ArrowUpDown.tsx
var ArrowUpDown = __webpack_require__(694506);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/InfoCircleFilled.tsx
var InfoCircleFilled = __webpack_require__(35292);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/language/LocalizationContext.tsx
var LocalizationContext = __webpack_require__(610889);
// EXTERNAL MODULE: ../../node_modules/@tamagui/helpers/dist/esm/index.mjs + 7 modules
var dist_esm = __webpack_require__(54890);
;// CONCATENATED MODULE: ./src/components/Liquidity/LiquidityPositionFeeStats.tsx


const _cn15 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-spa94665591 _alignItems-center ";
const _cn14 = "  _display-flex _alignItems-stretch _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-1 _flexDirection-column _flexGrow-1--3 _flexBasis-0px  _flexBasis-_sm_auto";
const _cn13 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _flexGrow-1 _height-10037 ";
const _cn12 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap56 _alignItems-center ";
const _cn11 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap1569 _alignItems-center ";
const _cn10 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap52 _justifyContent-center _height-10037  _flexDirection-_md_row _justifyContent-_md_flex-start _gap-_md_t-space-gap1602 _width-_md_10037 _flexDirection-_sm_column _gap-_sm_t-space-gap52 _width-_sm_10037";
const _cn1 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column  _display-_md_none";
const _cn0 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _justifyContent-center ";
const _cn9 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap52 _alignItems-center ";
const _cn8 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap1598 _flexGrow-1  _flexDirection-_sm_column";
const _cn7 = " _backgroundColor-surface2";
const _cn6 = " _backgroundColor-surface2Hov3121676";
const _cn5 = " _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-space-betwe3241 _gap-t-space-gap1598 _pt-t-space-spa1360334076 _pb-t-space-spa1360334076 _pr-t-space-spa1360334047 _pl-t-space-spa1360334047 _borderBottomLeftRadius-t-radius-ro291586424 _borderBottomRightRadius-t-radius-ro291586424  ";
const _cn4 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap1598 _justifyContent-space-betwe3241 _width-5037  _width-_md_10037";
const _cn3 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap52 ";
const _cn2 = "  _display-flex _alignItems-stretch _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-1 _flexDirection-column _flexGrow-1 _flexBasis-0px  _flexBasis-_sm_auto";
const _cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap1569 ";














const PrimaryText = (0,styled/* styled */.z)(Text.Text, {
    color: "$neutral1",
    variant: "body2"
});
const SecondaryText = (0,styled/* styled */.z)(Text.Text, {
    color: "$neutral2",
    variant: "body3",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap"
});
function WrapChildrenForMediaSize({ children }) {
    const media = (0,useMedia/* useMedia */.GS)();
    const isMobile = media.sm;
    if (isMobile) {
        return /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
            className: _cn,
            children: children
        });
    }
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(jsx_runtime.Fragment, {
        children: children
    });
}
function FeeStat({ children }) {
    return /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
        className: _cn2,
        children: children
    });
}
function FeeStatLoader() {
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
        className: _cn3,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* TextLoader */.Dj, {
                variant: "body2",
                width: 60
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* TextLoader */.Dj, {
                variant: "body3",
                width: 40
            })
        ]
    });
}
function LiquidityPositionFeeStatsLoader() {
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
        className: _cn4,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(FeeStatLoader, {}),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(FeeStatLoader, {}),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(FeeStatLoader, {})
        ]
    });
}
function LiquidityPositionFeeStats({ formattedUsdValue, formattedUsdFees, formattedLpIncentiveEarnings, priceOrdering, tickLower, tickUpper, tickSpacing, chainId, version, apr, currency0Info, currency1Info, cardHovered, pricesInverted, setPricesInverted, lpIncentiveRewardApr, totalApr, hasRewards }) {
    const { t } = (0,es.useTranslation)();
    const earningsOrFees = hasRewards ? formattedLpIncentiveEarnings : formattedUsdFees ?? "-";
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
        className: (0,dist_esm/* concatClassName */.Ej)("" + (_cn5 + (cardHovered ? _cn6 : _cn7))),
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: _cn8,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)(WrapChildrenForMediaSize, {
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsxs)(FeeStat, {
                                children: [
                                    formattedUsdValue ? /*#__PURE__*/ (0,jsx_runtime.jsx)(PrimaryText, {
                                        children: formattedUsdValue
                                    }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(Tooltip/* MouseoverTooltip */.ud, {
                                        text: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                            i18nKey: "position.valueUnavailable"
                                        }),
                                        placement: "top",
                                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(PrimaryText, {
                                            children: "-"
                                        })
                                    }),
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(SecondaryText, {
                                        children: t("pool.position")
                                    })
                                ]
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsxs)(FeeStat, {
                                children: [
                                    version === types_pb/* ProtocolVersion */.Qe.V2 ? /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                        className: _cn9,
                                        children: [
                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                variant: "body2",
                                                color: "$neutral2",
                                                children: t("common.unavailable")
                                            }),
                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Tooltip/* MouseoverTooltip */.ud, {
                                                text: t("fee.unavailable"),
                                                placement: "auto",
                                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                                    className: _cn0,
                                                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(InfoCircleFilled.InfoCircleFilled, {
                                                        color: "$neutral2",
                                                        size: "$icon.16"
                                                    })
                                                })
                                            })
                                        ]
                                    }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(PrimaryText, {
                                        children: earningsOrFees
                                    }),
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(SecondaryText, {
                                        variant: "body3",
                                        color: "$neutral2",
                                        children: hasRewards ? t("pool.earnings") : t("common.fees")
                                    })
                                ]
                            })
                        ]
                    }),
                    lpIncentiveRewardApr ? /*#__PURE__*/ (0,jsx_runtime.jsx)(LPIncentiveFeeStat, {
                        currency0Info: currency0Info,
                        currency1Info: currency1Info,
                        poolApr: apr,
                        lpIncentiveRewardApr: lpIncentiveRewardApr,
                        totalApr: totalApr
                    }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(APRFeeStat, {
                        apr: apr
                    })
                ]
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                className: _cn1,
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(MinMaxRange, {
                    priceOrdering: priceOrdering,
                    tickLower: tickLower,
                    tickUpper: tickUpper,
                    tickSpacing: tickSpacing,
                    chainId: chainId,
                    pricesInverted: pricesInverted,
                    setPricesInverted: setPricesInverted
                })
            })
        ]
    });
}
function MinMaxRange({ priceOrdering, tickLower, tickUpper, tickSpacing, chainId, pricesInverted, setPricesInverted }) {
    const { t } = (0,es.useTranslation)();
    const { maxPrice, minPrice, tokenASymbol, tokenBSymbol, isFullRange } = (0,hooks/* useGetRangeDisplay */.To)({
        priceOrdering,
        tickSpacing,
        tickLower,
        tickUpper,
        chainId,
        pricesInverted
    });
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
        group: "item",
        minWidth: 224,
        alignSelf: "flex-start",
        width: LiquidityPositionRangeChart/* CHART_WIDTH */.xx,
        $md: {
            width: "100%"
        },
        height: "100%",
        children: priceOrdering.priceLower && priceOrdering.priceUpper && !isFullRange ? /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
            className: _cn10,
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                    className: _cn11,
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(SecondaryText, {
                            flexShrink: 0,
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                i18nKey: "common.min"
                            })
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsxs)(SecondaryText, {
                            color: "$neutral1",
                            children: [
                                minPrice,
                                " ",
                                tokenASymbol,
                                " / ",
                                tokenBSymbol
                            ]
                        })
                    ]
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                    className: _cn12,
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(SecondaryText, {
                            flexShrink: 0,
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                i18nKey: "common.max"
                            })
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsxs)(SecondaryText, {
                            color: "$neutral1",
                            display: "flex",
                            alignItems: "center",
                            gap: "$gap4",
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsx)("span", {
                                    style: {
                                        whiteSpace: "nowrap",
                                        overflow: "hidden",
                                        textOverflow: "ellipsis"
                                    },
                                    children: maxPrice
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsxs)("span", {
                                    children: [
                                        tokenASymbol,
                                        " / ",
                                        tokenBSymbol
                                    ]
                                })
                            ]
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
                            height: "100%",
                            justifyContent: "center",
                            onPress: (e)=>{
                                e.preventDefault();
                                e.stopPropagation();
                                setPricesInverted((prevInverted)=>!prevInverted);
                            },
                            ...clickable/* ClickableTamaguiStyle */.G,
                            display: "none",
                            "$group-item-hover": {
                                display: "flex"
                            },
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
                                alignItems: "center",
                                justifyContent: "center",
                                style: esm/* isWeb */.$L ? {
                                    transform: "rotate(90deg)"
                                } : {
                                    transform: [
                                        {
                                            rotate: "90deg"
                                        }
                                    ]
                                },
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(ArrowUpDown/* ArrowUpDown */.O, {
                                    color: "$neutral2",
                                    size: "$icon.16"
                                })
                            })
                        })
                    ]
                })
            ]
        }) : /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
            className: _cn13,
            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(SecondaryText, {
                children: t("common.fullRange")
            })
        })
    });
}
function APRFeeStat({ apr }) {
    const { formatPercent } = (0,LocalizationContext.useLocalizationContext)();
    const { t } = (0,es.useTranslation)();
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(FeeStat, {
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(PrimaryText, {
                children: apr ? formatPercent(apr) : "-"
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(SecondaryText, {
                variant: "body3",
                color: "$neutral2",
                children: t("pool.apr")
            })
        ]
    });
}
function LPIncentiveFeeStat({ currency0Info, currency1Info, lpIncentiveRewardApr, poolApr, totalApr }) {
    const { formatPercent } = (0,LocalizationContext.useLocalizationContext)();
    const { t } = (0,es.useTranslation)();
    return /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
        className: _cn14,
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Tooltip/* MouseoverTooltip */.ud, {
            padding: 0,
            text: /*#__PURE__*/ (0,jsx_runtime.jsx)(LPIncentiveFeeStatTooltip/* default */.Z, {
                currency0Info: currency0Info,
                currency1Info: currency1Info,
                poolApr: poolApr,
                lpIncentiveRewardApr: lpIncentiveRewardApr,
                totalApr: totalApr
            }),
            size: Tooltip/* TooltipSize */.Oz.Small,
            placement: "top",
            children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: _cn15,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "body2",
                                color: "$neutral1",
                                children: poolApr ? formatPercent(poolApr) : "-"
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(LPIncentiveRewardsBadge/* LPIncentiveRewardsBadge */.Y, {
                                formattedRewardApr: formatPercent(lpIncentiveRewardApr)
                            })
                        ]
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(SecondaryText, {
                        variant: "body3",
                        color: "$neutral2",
                        children: t("pool.totalAPR")
                    })
                ]
            })
        })
    });
}

__webpack_require__(219611);

// EXTERNAL MODULE: ./src/components/Liquidity/LiquidityPositionInfo.tsx + 1 modules
var LiquidityPositionInfo = __webpack_require__(453757);
// EXTERNAL MODULE: ./src/hooks/useHoverProps.ts
var useHoverProps = __webpack_require__(337939);
// EXTERNAL MODULE: ./src/hooks/useLpIncentivesFormattedEarnings.ts
var useLpIncentivesFormattedEarnings = __webpack_require__(275094);
// EXTERNAL MODULE: ./src/hooks/useSwitchChain.ts
var useSwitchChain = __webpack_require__(480557);
// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/utils.tsx
var utils = __webpack_require__(847291);
// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
// EXTERNAL MODULE: ../../node_modules/react-router/dist/index.js
var dist = __webpack_require__(656894);
// EXTERNAL MODULE: ./src/state/application/reducer.ts
var reducer = __webpack_require__(226484);
// EXTERNAL MODULE: ./src/state/hooks.ts
var state_hooks = __webpack_require__(889397);
// EXTERNAL MODULE: ../../packages/ui/src/loading/Shine.web.tsx
var Shine_web = __webpack_require__(127906);
// EXTERNAL MODULE: ../../node_modules/@tamagui/web/dist/esm/hooks/useIsTouchDevice.mjs
var useIsTouchDevice = __webpack_require__(66113);
// EXTERNAL MODULE: ../../packages/ui/src/components/touchable/TouchableArea/TouchableArea.tsx + 4 modules
var TouchableArea = __webpack_require__(626520);
// EXTERNAL MODULE: ../../node_modules/react-native-svg/lib/module/index.js + 14 modules
var lib_module = __webpack_require__(7182);
// EXTERNAL MODULE: ../../packages/ui/src/components/factories/createIcon.tsx + 1 modules
var createIcon = __webpack_require__(619695);
;// CONCATENATED MODULE: ../../packages/ui/src/components/icons/ArrowsLeftRight.tsx




const [ArrowsLeftRight, AnimatedArrowsLeftRight] = (0,createIcon/* createIcon */.I)({
    name: "ArrowsLeftRight",
    getIcon: (props)=>/*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Svg */.ny, {
            viewBox: "0 0 16 16",
            fill: "none",
            ...props,
            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module.G, {
                id: "arrows-left-right",
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Path */.y$, {
                    id: "arrows-left-right_2",
                    d: "M14.2353 8.23617L11.5686 10.9028C11.5033 10.9682 11.418 11.0002 11.3326 11.0002C11.2473 11.0002 11.162 10.9675 11.0966 10.9028C10.9666 10.7728 10.9666 10.5615 11.0966 10.4315L13.194 8.33415H2.80334L4.90067 10.4315C5.03067 10.5615 5.03067 10.7728 4.90067 10.9028C4.83534 10.9682 4.75 11.0002 4.66467 11.0002C4.57934 11.0002 4.494 10.9675 4.42867 10.9028L1.762 8.23617C1.73133 8.20551 1.70656 8.16811 1.6899 8.12745C1.6559 8.04611 1.6559 7.95422 1.6899 7.87289C1.70656 7.83156 1.73133 7.79483 1.762 7.76417L4.42867 5.0975C4.55867 4.9675 4.77002 4.9675 4.90002 5.0975C5.03002 5.2275 5.03002 5.43885 4.90002 5.56885L2.80269 7.66619H13.1933L11.096 5.56885C10.966 5.43885 10.966 5.2275 11.096 5.0975C11.226 4.9675 11.4373 4.9675 11.5673 5.0975L14.234 7.76417C14.2647 7.79483 14.2893 7.83222 14.3059 7.87289C14.3399 7.95422 14.3399 8.04611 14.3059 8.12745C14.2906 8.16811 14.266 8.20551 14.2353 8.23617Z",
                    fill: "currentColor"
                })
            })
        }),
    defaultFill: "#9B9B9B"
});

;// CONCATENATED MODULE: ../../packages/ui/src/components/icons/Dollar.tsx




const [Dollar, AnimatedDollar] = (0,createIcon/* createIcon */.I)({
    name: "Dollar",
    getIcon: (props)=>/*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Svg */.ny, {
            viewBox: "0 0 24 24",
            fill: "none",
            ...props,
            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Path */.y$, {
                d: "M17 15.63C17 13.627 15.641 11.884 13.691 11.389L10.795 10.671C10.274 10.539 9.826 10.2469 9.494 9.81995C9.175 9.41695 8.99899 8.902 8.99899 8.37C8.99899 7.06299 10.062 6 11.369 6H12.629C13.837 6 14.85 6.90806 14.985 8.11206C15.047 8.66106 15.543 9.05802 16.09 8.99402C16.639 8.93202 17.034 8.43704 16.972 7.88904C16.736 5.78404 15.035 4.18898 12.958 4.03198V3C12.958 2.45 12.508 2 11.958 2C11.408 2 10.958 2.45 10.958 3V4.04199C8.74299 4.25199 6.998 6.10097 6.998 8.37097C6.998 9.34997 7.327 10.306 7.918 11.054C8.511 11.819 9.35801 12.3711 10.307 12.6121L13.203 13.33C14.26 13.598 14.998 14.544 14.998 15.631C14.998 16.26 14.75 16.854 14.3 17.304C13.851 17.754 13.257 18.001 12.628 18.001H11.368C10.16 18.001 9.14699 17.093 9.01199 15.889C8.94999 15.34 8.451 14.945 7.907 15.007C7.358 15.069 6.963 15.5641 7.025 16.1121C7.258 18.1901 8.919 19.769 10.959 19.962V21C10.959 21.55 11.409 22 11.959 22C12.509 22 12.959 21.55 12.959 21V19.968C13.998 19.889 14.969 19.465 15.716 18.718C16.544 17.89 17 16.794 17 15.63Z",
                fill: "currentColor"
            })
        })
});

// EXTERNAL MODULE: ../../packages/ui/src/components/icons/Eye.tsx
var Eye = __webpack_require__(35381);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/EyeOff.tsx
var EyeOff = __webpack_require__(325257);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/Minus.tsx
var Minus = __webpack_require__(95811);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/MoreHorizontal.tsx
var MoreHorizontal = __webpack_require__(206917);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/Plus.tsx
var Plus = __webpack_require__(594514);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/RightArrow.tsx
var RightArrow = __webpack_require__(593337);
// EXTERNAL MODULE: ../../packages/ui/src/theme/zIndexes.ts
var zIndexes = __webpack_require__(473157);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/menus/ContextMenuContent.web.tsx
var ContextMenuContent_web = __webpack_require__(459227);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/menus/ContextMenuV2.web.tsx
var ContextMenuV2_web = __webpack_require__(756045);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/menus/types.ts
var types = __webpack_require__(654201);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/chainInfo.ts + 16 modules
var chains_chainInfo = __webpack_require__(136859);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/gating/flags.ts
var flags = __webpack_require__(744437);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/gating/hooks.ts
var gating_hooks = __webpack_require__(807182);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/events.ts
var events = __webpack_require__(478350);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/tokens/useCurrencyInfo.ts
var useCurrencyInfo = __webpack_require__(195383);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/visibility/slice.ts
var slice = __webpack_require__(110455);
// EXTERNAL MODULE: ../../packages/uniswap/src/utils/currencyId.ts
var currencyId = __webpack_require__(119547);
// EXTERNAL MODULE: ../../packages/uniswap/src/utils/linking.ts
var linking = __webpack_require__(724505);
// EXTERNAL MODULE: ./src/utils/formatNumbers.ts + 1 modules
var formatNumbers = __webpack_require__(518462);
// EXTERNAL MODULE: ../../packages/utilities/src/react/useBooleanState.ts
var useBooleanState = __webpack_require__(296439);
// EXTERNAL MODULE: ./src/utils/networkSupportsV4.ts
var networkSupportsV4 = __webpack_require__(250905);
// EXTERNAL MODULE: ../../node_modules/wagmi/dist/esm/hooks/useAccount.js + 1 modules
var useAccount = __webpack_require__(558082);
;// CONCATENATED MODULE: ./src/components/Liquidity/LiquidityPositionCard.tsx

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

const LiquidityPositionCard_cn8 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _position-absolute _top-t-space-spa1360334076 _right-t-space-spa1360334076 ";
const LiquidityPositionCard_cn7 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-10px ";
const LiquidityPositionCard_cn6 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column ";
const LiquidityPositionCard_cn5 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap1569 ";
const LiquidityPositionCard_cn4 = "  _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _display-none _width-10037  _display-_md_block";
const LiquidityPositionCard_cn3 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _pt-t-space-spa1360334047 _pr-t-space-spa1360334047 _pl-t-space-spa1360334047 _alignItems-center _justifyContent-space-betwe3241 _overflowX-hidden _overflowY-hidden  _flexDirection-_md_column _alignItems-_md_flex-start _gap-_md_t-space-gap1598";
const LiquidityPositionCard_cn2 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _justifyContent-space-betwe3241  _flexDirection-_md_column _alignItems-_md_flex-start _gap-_md_t-space-gap1598";
const LiquidityPositionCard_cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _pt-t-space-spa1360334047 _pr-t-space-spa1360334047 _pb-t-space-spa1360334047 _pl-t-space-spa1360334047 _gap-t-space-spa1360334047 _borderTopWidth-t-space-spa94665586 _borderRightWidth-t-space-spa94665586 _borderBottomWidth-t-space-spa94665586 _borderLeftWidth-t-space-spa94665586 _borderTopLeftRadius-t-radius-ro291586424 _borderTopRightRadius-t-radius-ro291586424 _borderBottomRightRadius-t-radius-ro291586424 _borderBottomLeftRadius-t-radius-ro291586424 _borderTopColor-surface3 _borderRightColor-surface3 _borderBottomColor-surface3 _borderLeftColor-surface3 _width-10037 _overflowX-hidden _overflowY-hidden _borderBottomStyle-solid _borderTopStyle-solid _borderLeftStyle-solid _borderRightStyle-solid  _gap-_md_t-space-gap1598";













































function LiquidityPositionCardLoader() {
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Shine_web/* Shine */.Z, {
        children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
            className: LiquidityPositionCard_cn,
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                    className: LiquidityPositionCard_cn2,
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(LiquidityPositionInfo/* LiquidityPositionInfoLoader */.O, {}),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(LiquidityPositionRangeChart/* LiquidityPositionRangeChartLoader */.M, {
                            height: LiquidityPositionRangeChart/* CHART_HEIGHT */.Fh,
                            width: LiquidityPositionRangeChart/* CHART_WIDTH */.xx,
                            position: "relative"
                        })
                    ]
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(LiquidityPositionFeeStatsLoader, {})
            ]
        })
    });
}
function useDropdownOptions(liquidityPosition, showVisibilityOption, isVisible) {
    const { t } = (0,es.useTranslation)();
    const isOpenLiquidityPosition = liquidityPosition.status !== types_pb/* PositionStatus */.H6.CLOSED;
    const dispatch = (0,state_hooks/* useAppDispatch */.T)();
    const navigate = (0,dist/* useNavigate */.s0)();
    const account = (0,useAccount/* useAccount */.m)();
    const switchChain = (0,useSwitchChain/* useSwitchChain */.o)();
    return (0,react.useMemo)(()=>{
        const chainInfo = (0,chains_chainInfo.getChainInfo)(liquidityPosition.chainId);
        const addLiquidityOption = {
            onPress: ()=>{
                dispatch((0,reducer/* setOpenModal */.i3)({
                    name: events.ModalName.AddLiquidity,
                    initialState: liquidityPosition
                }));
            },
            label: t("common.addLiquidity"),
            Icon: Plus/* Plus */.v
        };
        const removeLiquidityOption = isOpenLiquidityPosition ? {
            onPress: ()=>{
                dispatch((0,reducer/* setOpenModal */.i3)({
                    name: events.ModalName.RemoveLiquidity,
                    initialState: liquidityPosition
                }));
            },
            label: t("pool.removeLiquidity"),
            Icon: Minus/* Minus */.W
        } : void 0;
        const poolInfoOption = {
            onPress: ()=>{
                if (!liquidityPosition.poolId) {
                    return;
                }
                navigate((0,linking.getPoolDetailsURL)(liquidityPosition.poolId, liquidityPosition.chainId));
            },
            label: t("pool.info"),
            Icon: InfoCircleFilled.InfoCircleFilled
        };
        const hideOption = showVisibilityOption ? {
            onPress: ()=>{
                dispatch((0,slice.togglePositionVisibility)({
                    poolId: liquidityPosition.poolId,
                    tokenId: liquidityPosition.tokenId,
                    chainId: liquidityPosition.chainId
                }));
            },
            label: isVisible ? t("common.hide.button") : t("common.unhide"),
            Icon: isVisible ? EyeOff.EyeOff : Eye.Eye,
            showDivider: true
        } : void 0;
        if (liquidityPosition.version === types_pb/* ProtocolVersion */.Qe.V2) {
            const migrateV2Option = isOpenLiquidityPosition ? {
                onPress: /*#__PURE__*/ _async_to_generator(function*() {
                    var _liquidityPosition_liquidityToken;
                    if (chainInfo.id !== account.chainId) {
                        yield switchChain(chainInfo.id);
                    }
                    navigate(`/migrate/v2/${((_liquidityPosition_liquidityToken = liquidityPosition.liquidityToken) === null || _liquidityPosition_liquidityToken === void 0 ? void 0 : _liquidityPosition_liquidityToken.address) ?? ""}`);
                }),
                label: t("pool.migrateLiquidity"),
                Icon: RightArrow/* RightArrow */.U
            } : void 0;
            return [
                isOpenLiquidityPosition ? addLiquidityOption : void 0,
                // closed v2 positions cannot re-add liquidity since the erc20 liquidity token is permanently burned when closed. whereas v3 positions can be re-opened
                removeLiquidityOption,
                migrateV2Option,
                poolInfoOption,
                hideOption
            ].filter((o)=>o !== void 0);
        }
        const collectFeesOption = isOpenLiquidityPosition ? {
            onPress: ()=>{
                dispatch((0,reducer/* setOpenModal */.i3)({
                    name: events.ModalName.ClaimFee,
                    initialState: liquidityPosition
                }));
            },
            label: t("pool.collectFees"),
            Icon: Dollar
        } : void 0;
        const showMigrateV3Option = isOpenLiquidityPosition && !(0,networkSupportsV4/* isV4UnsupportedChain */.X)(liquidityPosition.chainId) && liquidityPosition.version !== types_pb/* ProtocolVersion */.Qe.V4;
        const migrateV3Option = showMigrateV3Option ? {
            onPress: ()=>{
                navigate(`/migrate/v3/${chainInfo.urlParam}/${liquidityPosition.tokenId}`);
            },
            label: t("pool.migrateLiquidity"),
            Icon: RightArrow/* RightArrow */.U
        } : void 0;
        return [
            collectFeesOption,
            addLiquidityOption,
            removeLiquidityOption,
            migrateV3Option,
            poolInfoOption,
            hideOption
        ].filter((o)=>o !== void 0);
    }, [
        account.chainId,
        dispatch,
        isOpenLiquidityPosition,
        isVisible,
        liquidityPosition,
        navigate,
        showVisibilityOption,
        switchChain,
        t
    ]);
}
function LiquidityPositionCard({ liquidityPosition, isMiniVersion, showVisibilityOption, showMigrateButton = false, isVisible = true, disabled = false }) {
    var _liquidityPosition, _liquidityPosition1;
    const { value: isOpenContextMenu, setTrue: openContextMenu, setFalse: closeContextMenu } = (0,useBooleanState.useBooleanState)(false);
    const { formatCurrencyAmount } = (0,LocalizationContext.useLocalizationContext)();
    const isTouchDevice = (0,useIsTouchDevice/* useIsTouchDevice */.Y)();
    const [pricesInverted, setPricesInverted] = (0,react.useState)(false);
    const isLPIncentivesEnabled = (0,gating_hooks.useFeatureFlag)(flags.FeatureFlags.LpIncentives);
    const [hover, hoverProps] = (0,useHoverProps/* default */.Z)();
    const media = (0,useMedia/* useMedia */.GS)();
    const isSmallScreen = media.sm;
    const { fiatFeeValue0, fiatFeeValue1, fiatValue0, fiatValue1, priceOrdering, apr } = (0,hooks/* usePositionDerivedInfo */.rZ)(liquidityPosition);
    const [baseCurrency, quoteCurrency] = (0,utils/* getInvertedTuple */.$2)([
        liquidityPosition.currency0Amount.currency,
        liquidityPosition.currency1Amount.currency
    ], pricesInverted);
    const formattedUsdValue = fiatValue0 && fiatValue1 ? formatCurrencyAmount({
        value: fiatValue0.add(fiatValue1),
        type: formatNumbers/* NumberType */.sw.FiatStandard
    }) : void 0;
    const { totalFormattedEarnings, hasRewards, formattedFeesValue } = (0,useLpIncentivesFormattedEarnings/* useLpIncentivesFormattedEarnings */.F)({
        liquidityPosition,
        fiatFeeValue0,
        fiatFeeValue1
    });
    const currency0Id = ((_liquidityPosition = liquidityPosition) === null || _liquidityPosition === void 0 ? void 0 : _liquidityPosition.version) === types_pb/* ProtocolVersion */.Qe.V4 ? (0,currencyId.buildCurrencyId)(liquidityPosition.chainId, (0,currencyId.currencyAddress)(liquidityPosition.currency0Amount.currency)) : void 0;
    const currency1Id = ((_liquidityPosition1 = liquidityPosition) === null || _liquidityPosition1 === void 0 ? void 0 : _liquidityPosition1.version) === types_pb/* ProtocolVersion */.Qe.V4 ? (0,currencyId.buildCurrencyId)(liquidityPosition.chainId, (0,currencyId.currencyAddress)(liquidityPosition.currency1Amount.currency)) : void 0;
    const currency0Info = (0,useCurrencyInfo.useCurrencyInfo)(currency0Id);
    const currency1Info = (0,useCurrencyInfo.useCurrencyInfo)(currency1Id);
    const dropdownOptions = useDropdownOptions(liquidityPosition, showVisibilityOption, isVisible);
    const priceOrderingForChart = (0,react.useMemo)(()=>{
        var _liquidityPosition, _liquidityPosition1;
        if (((_liquidityPosition = liquidityPosition) === null || _liquidityPosition === void 0 ? void 0 : _liquidityPosition.version) !== types_pb/* ProtocolVersion */.Qe.V3 && ((_liquidityPosition1 = liquidityPosition) === null || _liquidityPosition1 === void 0 ? void 0 : _liquidityPosition1.version) !== types_pb/* ProtocolVersion */.Qe.V4 || !liquidityPosition.position || !liquidityPosition.liquidity || !liquidityPosition.tickLower || !liquidityPosition.tickUpper) {
            return {};
        }
        return {
            base: baseCurrency,
            priceLower: pricesInverted ? liquidityPosition.position.token0PriceUpper.invert() : liquidityPosition.position.token0PriceLower,
            priceUpper: pricesInverted ? liquidityPosition.position.token0PriceLower.invert() : liquidityPosition.position.token0PriceUpper
        };
    }, [
        liquidityPosition,
        baseCurrency,
        pricesInverted
    ]);
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(ContextMenuV2_web.ContextMenu, {
        menuItems: dropdownOptions,
        isPlacementRight: !isMiniVersion,
        disabled: disabled,
        triggerMode: types.ContextMenuTriggerMode.Secondary,
        isOpen: isOpenContextMenu,
        openMenu: openContextMenu,
        closeMenu: closeContextMenu,
        children: isMiniVersion ? /*#__PURE__*/ (0,jsx_runtime.jsx)(MiniPositionCard, {
            menuOptions: dropdownOptions,
            disabled: disabled,
            positionInfo: liquidityPosition,
            formattedUsdValue: formattedUsdValue,
            formattedUsdFees: formattedFeesValue,
            priceOrdering: priceOrdering,
            tickSpacing: liquidityPosition.tickSpacing,
            tickLower: liquidityPosition.tickLower,
            tickUpper: liquidityPosition.tickUpper,
            chainId: liquidityPosition.chainId
        }) : /*#__PURE__*/ (0,jsx_runtime.jsxs)(Flex.Flex, {
            ...hoverProps,
            group: true,
            position: "relative",
            gap: "$spacing16",
            borderWidth: "$spacing1",
            borderRadius: "$rounded20",
            borderColor: "$surface3",
            width: "100%",
            hoverStyle: !disabled ? {
                borderColor: "$surface3Hovered",
                backgroundColor: "$surface1Hovered"
            } : {},
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                    className: LiquidityPositionCard_cn3,
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(LiquidityPositionInfo/* LiquidityPositionInfo */.U, {
                            positionInfo: liquidityPosition,
                            isMiniVersion: isSmallScreen,
                            showMigrateButton: showMigrateButton
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(LiquidityPositionRangeChart/* WrappedLiquidityPositionRangeChart */.L3, {
                            version: liquidityPosition.version,
                            chainId: liquidityPosition.chainId,
                            quoteCurrency: quoteCurrency,
                            baseCurrency: baseCurrency,
                            priceInverted: pricesInverted,
                            sdkCurrencies: {
                                [position/* PositionField */.R.TOKEN0]: liquidityPosition.currency0Amount.currency,
                                [position/* PositionField */.R.TOKEN1]: liquidityPosition.currency1Amount.currency
                            },
                            positionStatus: liquidityPosition.status,
                            poolAddressOrId: liquidityPosition.poolId,
                            priceOrdering: priceOrderingForChart
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                            className: LiquidityPositionCard_cn4,
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(MinMaxRange, {
                                priceOrdering: priceOrdering,
                                tickLower: liquidityPosition.tickLower,
                                tickUpper: liquidityPosition.tickUpper,
                                tickSpacing: liquidityPosition.tickSpacing,
                                chainId: liquidityPosition.chainId,
                                pricesInverted: pricesInverted,
                                setPricesInverted: setPricesInverted
                            })
                        })
                    ]
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(LiquidityPositionFeeStats, {
                    formattedUsdValue: formattedUsdValue,
                    formattedUsdFees: formattedFeesValue,
                    formattedLpIncentiveEarnings: totalFormattedEarnings,
                    hasRewards: hasRewards,
                    priceOrdering: priceOrdering,
                    tickSpacing: liquidityPosition.tickSpacing,
                    tickLower: liquidityPosition.tickLower,
                    tickUpper: liquidityPosition.tickUpper,
                    chainId: liquidityPosition.chainId,
                    version: liquidityPosition.version,
                    currency0Info: currency0Info,
                    currency1Info: currency1Info,
                    apr: apr,
                    cardHovered: hover && !disabled,
                    pricesInverted: pricesInverted,
                    setPricesInverted: setPricesInverted,
                    lpIncentiveRewardApr: isLPIncentivesEnabled && liquidityPosition.version === types_pb/* ProtocolVersion */.Qe.V4 ? liquidityPosition.boostedApr : void 0,
                    totalApr: isLPIncentivesEnabled && liquidityPosition.version === types_pb/* ProtocolVersion */.Qe.V4 ? liquidityPosition.totalApr : void 0
                }),
                !isTouchDevice && !disabled && /*#__PURE__*/ (0,jsx_runtime.jsx)(PositionDropdownMoreMenu, {
                    menuOptions: dropdownOptions
                })
            ]
        })
    });
}
function MiniPositionCard({ positionInfo, menuOptions, formattedUsdFees, formattedUsdValue, priceOrdering, tickSpacing, tickLower, tickUpper, chainId, disabled }) {
    const { t } = (0,es.useTranslation)();
    const [pricesInverted, setPricesInverted] = (0,react.useState)(false);
    const { maxPrice, minPrice, tokenASymbol, tokenBSymbol, isFullRange } = (0,hooks/* useGetRangeDisplay */.To)({
        priceOrdering,
        tickSpacing,
        tickLower,
        tickUpper,
        chainId,
        pricesInverted
    });
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(Flex.Flex, {
        gap: "$gap20",
        p: "$padding16",
        borderRadius: "$rounded20",
        borderColor: "$surface3",
        borderWidth: "$spacing1",
        position: "relative",
        group: true,
        hoverStyle: !disabled ? {
            backgroundColor: "$surface1Hovered",
            borderColor: "$surface3Hovered"
        } : {},
        pressStyle: !disabled ? {
            backgroundColor: "$surface1Pressed",
            borderColor: "$surface3Pressed"
        } : {},
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(LiquidityPositionInfo/* LiquidityPositionInfo */.U, {
                hideStatusIndicator: true,
                positionInfo: positionInfo,
                currencyLogoSize: 32,
                isMiniVersion: true
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: LiquidityPositionCard_cn5,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: LiquidityPositionCard_cn6,
                        children: [
                            formattedUsdValue ? /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "body2",
                                children: formattedUsdValue
                            }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(Tooltip/* MouseoverTooltip */.ud, {
                                text: t("position.valueUnavailable"),
                                placement: "top",
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                    variant: "body2",
                                    children: "-"
                                })
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "body4",
                                color: "$neutral2",
                                children: t("pool.position")
                            })
                        ]
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: LiquidityPositionCard_cn6,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "body2",
                                children: formattedUsdFees || t("common.unavailable")
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "body4",
                                color: "$neutral2",
                                children: t("common.fees")
                            })
                        ]
                    })
                ]
            }),
            priceOrdering.priceLower && priceOrdering.priceUpper && !isFullRange ? /*#__PURE__*/ (0,jsx_runtime.jsx)(TouchableArea.TouchableArea, {
                ...clickable/* ClickableTamaguiStyle */.G,
                onPress: (e)=>{
                    e.preventDefault();
                    e.stopPropagation();
                    setPricesInverted((prevInverted)=>!prevInverted);
                },
                children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                    className: LiquidityPositionCard_cn7,
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsxs)(Text.Text, {
                            variant: "body4",
                            children: [
                                minPrice,
                                " ",
                                tokenASymbol,
                                " / ",
                                tokenBSymbol
                            ]
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(ArrowsLeftRight, {
                            color: "$neutral2",
                            size: "$icon.16"
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsxs)(Text.Text, {
                            variant: "body4",
                            children: [
                                maxPrice,
                                " ",
                                tokenASymbol,
                                " / ",
                                tokenBSymbol
                            ]
                        })
                    ]
                })
            }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                variant: "body4",
                children: t("common.fullRange")
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(PositionDropdownMoreMenu, {
                menuOptions: menuOptions
            })
        ]
    });
}
const activeStyle = {
    opacity: 1,
    pointerEvents: "auto",
    backgroundColor: "$scrim"
};
const PositionDetailsMenuButton = (0,styled/* styled */.z)(Flex.Flex, {
    animation: "fast",
    opacity: 0,
    borderRadius: "$rounded12",
    p: "$spacing8",
    variants: {
        open: {
            true: activeStyle
        }
    }
});
function PositionDropdownMoreMenu({ menuOptions }) {
    const [isOpen, setIsOpen] = (0,react.useState)(false);
    const dropdownTrigger = /*#__PURE__*/ (0,jsx_runtime.jsx)(TouchableArea.TouchableArea, {
        zIndex: zIndexes/* zIndexes */.U.mask,
        onPress: (event)=>{
            event.preventDefault();
            event.stopPropagation();
            setIsOpen(!isOpen);
        },
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(PositionDetailsMenuButton, {
            "$group-hover": activeStyle,
            open: isOpen,
            onPress: ()=>{},
            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(MoreHorizontal.MoreHorizontal, {
                size: "$icon.16",
                color: "white"
            })
        })
    });
    return /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
        className: LiquidityPositionCard_cn8,
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(AdaptiveDropdown/* AdaptiveDropdown */.z, {
            alignRight: true,
            allowFlip: true,
            positionFixed: true,
            isOpen: isOpen,
            toggleOpen: setIsOpen,
            trigger: dropdownTrigger,
            dropdownStyle: {
                p: 0,
                backgroundColor: "transparent",
                borderRadius: "$rounded20",
                minWidth: "max-content",
                borderWidth: 0
            },
            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(ContextMenuContent_web.MenuContent, {
                items: menuOptions,
                handleCloseMenu: ()=>setIsOpen(false)
            })
        })
    });
}
__webpack_require__(360387);


/***/ }),

/***/ 275094:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   F: () => (/* binding */ useLpIncentivesFormattedEarnings)
/* harmony export */ });
/* harmony import */ var _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(630699);
/* harmony import */ var _uniswap_sdk_core__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(100760);
/* harmony import */ var components_LpIncentives_constants__WEBPACK_IMPORTED_MODULE_8__ = __webpack_require__(863445);
/* harmony import */ var jsbi__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(660628);
/* harmony import */ var jsbi__WEBPACK_IMPORTED_MODULE_2___default = /*#__PURE__*/__webpack_require__.n(jsbi__WEBPACK_IMPORTED_MODULE_2__);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(566112);
/* harmony import */ var uniswap_src_features_gating_flags__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(744437);
/* harmony import */ var uniswap_src_features_gating_hooks__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(807182);
/* harmony import */ var uniswap_src_features_language_LocalizationContext__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(610889);
/* harmony import */ var uniswap_src_features_transactions_hooks_useUSDCPrice__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(826003);
/* harmony import */ var utils_formatNumbers__WEBPACK_IMPORTED_MODULE_9__ = __webpack_require__(518462);











function useLpIncentivesFormattedEarnings({ liquidityPosition, fiatFeeValue0, fiatFeeValue1 }) {
    const { formatCurrencyAmount } = (0,uniswap_src_features_language_LocalizationContext__WEBPACK_IMPORTED_MODULE_4__.useLocalizationContext)();
    const isLPIncentivesEnabled = (0,uniswap_src_features_gating_hooks__WEBPACK_IMPORTED_MODULE_5__.useFeatureFlag)(uniswap_src_features_gating_flags__WEBPACK_IMPORTED_MODULE_6__.FeatureFlags.LpIncentives);
    const { price: uniPrice } = (0,uniswap_src_features_transactions_hooks_useUSDCPrice__WEBPACK_IMPORTED_MODULE_7__.useUSDCPrice)(components_LpIncentives_constants__WEBPACK_IMPORTED_MODULE_8__.LP_INCENTIVES_REWARD_TOKEN);
    return (0,react__WEBPACK_IMPORTED_MODULE_3__.useMemo)(()=>{
        const formatCurrency = (value)=>{
            return formatCurrencyAmount({
                value,
                type: utils_formatNumbers__WEBPACK_IMPORTED_MODULE_9__/* .NumberType */ .sw.FiatStandard
            });
        };
        const result = {
            uniLpRewardsCurrencyAmount: void 0,
            uniLpRewardsFiatValue: void 0,
            totalFeesFiatValue: void 0,
            formattedFeesValue: void 0,
            formattedRewardsValue: void 0,
            hasRewards: false,
            hasFees: false,
            totalEarningsFiatValue: void 0,
            totalFormattedEarnings: void 0
        };
        if (fiatFeeValue0 && fiatFeeValue1) {
            result.totalFeesFiatValue = fiatFeeValue0.add(fiatFeeValue1);
            result.formattedFeesValue = formatCurrency(result.totalFeesFiatValue);
            result.hasFees = result.totalFeesFiatValue.greaterThan(0);
        } else if (fiatFeeValue0) {
            result.totalFeesFiatValue = fiatFeeValue0;
            result.formattedFeesValue = formatCurrency(result.totalFeesFiatValue);
            result.hasFees = result.totalFeesFiatValue.greaterThan(0);
        } else if (fiatFeeValue1) {
            result.totalFeesFiatValue = fiatFeeValue1;
            result.formattedFeesValue = formatCurrency(result.totalFeesFiatValue);
            result.hasFees = result.totalFeesFiatValue.greaterThan(0);
        }
        const shouldIncludeRewards = liquidityPosition.version === _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_0__/* .ProtocolVersion */ .Qe.V4 && liquidityPosition.unclaimedRewardsAmountUni && liquidityPosition.unclaimedRewardsAmountUni !== "0" && isLPIncentivesEnabled;
        result.totalEarningsFiatValue = result.totalFeesFiatValue;
        result.totalFormattedEarnings = result.formattedFeesValue;
        if (!shouldIncludeRewards) {
            return result;
        }
        const uniLpRewardsCurrencyAmount = _uniswap_sdk_core__WEBPACK_IMPORTED_MODULE_1__.CurrencyAmount.fromRawAmount(components_LpIncentives_constants__WEBPACK_IMPORTED_MODULE_8__.LP_INCENTIVES_REWARD_TOKEN, liquidityPosition.unclaimedRewardsAmountUni);
        result.uniLpRewardsCurrencyAmount = uniLpRewardsCurrencyAmount;
        result.hasRewards = uniLpRewardsCurrencyAmount.greaterThan(0);
        const uniLpRewardsFiatValue = uniPrice ? uniPrice.quote(uniLpRewardsCurrencyAmount) : void 0;
        result.uniLpRewardsFiatValue = uniLpRewardsFiatValue;
        if (uniLpRewardsFiatValue) {
            result.formattedRewardsValue = formatCurrency(uniLpRewardsFiatValue);
            result.totalEarningsFiatValue = _uniswap_sdk_core__WEBPACK_IMPORTED_MODULE_1__.CurrencyAmount.fromRawAmount(uniLpRewardsFiatValue.currency, result.totalFeesFiatValue ? jsbi__WEBPACK_IMPORTED_MODULE_2___default().add(result.totalFeesFiatValue.quotient, uniLpRewardsFiatValue.quotient) : uniLpRewardsFiatValue.quotient);
            result.totalFormattedEarnings = formatCurrency(result.totalEarningsFiatValue);
        }
        return result;
    }, [
        fiatFeeValue0,
        fiatFeeValue1,
        liquidityPosition,
        isLPIncentivesEnabled,
        uniPrice,
        formatCurrencyAmount
    ]);
}


/***/ }),

/***/ 95811:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   W: () => (/* binding */ Minus)
/* harmony export */ });
/* unused harmony export AnimatedMinus */
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var react_native_svg__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(7182);
/* harmony import */ var _factories_createIcon__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(619695);




const [Minus, AnimatedMinus] = (0,_factories_createIcon__WEBPACK_IMPORTED_MODULE_2__/* .createIcon */ .I)({
    name: "Minus",
    getIcon: (props)=>/*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_native_svg__WEBPACK_IMPORTED_MODULE_1__/* .Svg */ .ny, {
            viewBox: "0 0 20 20",
            fill: "none",
            ...props,
            children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_native_svg__WEBPACK_IMPORTED_MODULE_1__/* .Path */ .y$, {
                d: "M15.8333 10.8337H4.16659C3.70659 10.8337 3.33325 10.4603 3.33325 10.0003C3.33325 9.54033 3.70659 9.16699 4.16659 9.16699H15.8333C16.2933 9.16699 16.6666 9.54033 16.6666 10.0003C16.6666 10.4603 16.2933 10.8337 15.8333 10.8337Z",
                fill: "currentColor"
            })
        })
});


/***/ })

}]);