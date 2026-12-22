"use strict";
(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[516,4068],{

/***/ 885998:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 40965:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 646112:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 36353:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 383901:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 493598:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 316359:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 437142:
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

/***/ 391492:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {


// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  u: () => (/* binding */ DropdownSelector),
  f: () => (/* binding */ InternalMenuItem)
});

// EXTERNAL MODULE: ../../node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(384250);
// EXTERNAL MODULE: ./src/components/DropdownSelector/AdaptiveDropdown.tsx
var AdaptiveDropdown = __webpack_require__(117497);
// EXTERNAL MODULE: ../../node_modules/@tamagui/web/dist/esm/styled.mjs + 2 modules
var styled = __webpack_require__(56250);
// EXTERNAL MODULE: ../../packages/ui/src/components/layout/Flex.tsx
var Flex = __webpack_require__(27026);
;// CONCATENATED MODULE: ./src/components/DropdownSelector/FilterButton.tsx


const FilterButton = (0,styled/* styled */.z)(Flex.Flex, {
    row: true,
    height: "100%",
    backgroundColor: "$surface1",
    m: 0,
    p: "$spacing2",
    pr: 6,
    pl: 14,
    borderRadius: "$rounded12",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "$surface3",
    cursor: "pointer",
    userSelect: "none",
    hoverStyle: {
        backgroundColor: "$surface2"
    },
    focusStyle: {
        backgroundColor: "$surface2"
    },
    variants: {
        active: {
            true: {
                backgroundColor: "$surface2",
                focusStyle: {
                    backgroundColor: "$surface2"
                }
            }
        }
    }
});
/* harmony default export */ const DropdownSelector_FilterButton = (FilterButton);

// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
// EXTERNAL MODULE: ../../packages/ui/src/components/text/Text.tsx + 1 modules
var Text = __webpack_require__(820503);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/RotatableChevron.tsx + 1 modules
var RotatableChevron = __webpack_require__(30354);
// EXTERNAL MODULE: ../../packages/ui/src/theme/iconSizes.ts
var iconSizes = __webpack_require__(72757);
;// CONCATENATED MODULE: ./src/components/DropdownSelector/index.tsx


const _cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-space-betwe3241 _alignItems-center _gap-t-space-gap56 _width-10037 ";






const InternalMenuItemFrame = (0,styled/* styled */.z)(Flex.Flex, {
    row: true,
    flex: 1,
    alignItems: "center",
    justifyContent: "space-between",
    px: "$spacing8",
    py: "$spacing12",
    gap: "$gap12",
    cursor: "pointer",
    borderRadius: "$rounded8",
    hoverStyle: {
        backgroundColor: "$surface3"
    },
    variants: {
        disabled: {
            true: {
                opacity: 0.6,
                cursor: "default"
            }
        }
    }
});
function normalizeMenuItemChild(child) {
    if (typeof child === "string" || typeof child === "number") {
        return /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
            variant: "body2",
            color: "$neutral1",
            children: child
        });
    }
    return child;
}
function InternalMenuItem({ children, ...props }) {
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(InternalMenuItemFrame, {
        ...props,
        children: react.Children.map(children, (child, index)=>/*#__PURE__*/ (0,jsx_runtime.jsx)(react.Fragment, {
                children: normalizeMenuItemChild(child)
            }, index))
    });
}
function DropdownSelector({ menuLabel, dataTestId, hideChevron, buttonStyle, isOpen, toggleOpen, ...rest }) {
    const Trigger = (0,react.useMemo)(()=>/*#__PURE__*/ (0,jsx_runtime.jsx)(DropdownSelector_FilterButton, {
            onPress: ()=>toggleOpen(!isOpen),
            active: isOpen,
            "aria-label": dataTestId,
            "data-testid": dataTestId,
            ...buttonStyle,
            children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: _cn,
                children: [
                    typeof menuLabel === "string" ? /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                        whiteSpace: "nowrap",
                        children: menuLabel
                    }) : menuLabel,
                    !hideChevron && /*#__PURE__*/ (0,jsx_runtime.jsx)(RotatableChevron.RotatableChevron, {
                        animation: "200ms",
                        color: "$neutral2",
                        direction: isOpen ? "up" : "down",
                        height: iconSizes/* iconSizes */._.icon20,
                        width: iconSizes/* iconSizes */._.icon20
                    })
                ]
            })
        }), [
        toggleOpen,
        isOpen,
        dataTestId,
        buttonStyle,
        menuLabel,
        hideChevron
    ]);
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(AdaptiveDropdown/* AdaptiveDropdown */.z, {
        isOpen: isOpen,
        toggleOpen: toggleOpen,
        trigger: Trigger,
        ...rest
    });
}
__webpack_require__(437142);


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

/***/ 829908:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

// ESM COMPAT FLAG
__webpack_require__.r(__webpack_exports__);

// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  "default": () => (/* binding */ NotFound)
});

// EXTERNAL MODULE: ../../node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(384250);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/events.ts
var events = __webpack_require__(478350);
;// CONCATENATED MODULE: ./src/assets/images/404-page-dark.png
const _404_page_dark_namespaceObject = __webpack_require__.p + "static/media/404-page-dark.f24684e761633ae99402.png";
;// CONCATENATED MODULE: ./src/assets/images/404-page-light.png
const _404_page_light_namespaceObject = __webpack_require__.p + "static/media/404-page-light.c448d3fd36de14609aba.png";
// EXTERNAL MODULE: ./src/hooks/screenSize/useIsMobile.ts
var useIsMobile = __webpack_require__(359106);
// EXTERNAL MODULE: ./src/lib/styled-components.ts
var styled_components = __webpack_require__(893636);
// EXTERNAL MODULE: ../../node_modules/react-i18next/dist/es/index.js + 15 modules
var es = __webpack_require__(439891);
// EXTERNAL MODULE: ../../node_modules/react-router/dist/index.js
var dist = __webpack_require__(656894);
// EXTERNAL MODULE: ./src/theme/components/text.tsx
var components_text = __webpack_require__(760733);
// EXTERNAL MODULE: ./src/theme/components/ThemeToggle.tsx + 2 modules
var ThemeToggle = __webpack_require__(456994);
// EXTERNAL MODULE: ../../packages/ui/src/components/buttons/Button/Button.tsx
var Button = __webpack_require__(725563);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/Trace.tsx
var Trace = __webpack_require__(720720);
;// CONCATENATED MODULE: ./src/pages/NotFound/index.tsx


const _cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignSelf-stretch ";











const Image = styled_components/* default */.ZP.img`
  max-width: 510px;
  width: 100%;
  padding: 0 75px;
`;
const Container = styled_components/* default */.ZP.div`
  display: flex;
  flex-direction: column;
  align-items: center;
`;
const Header = (0,styled_components/* default */.ZP)(Container)`
  gap: 30px;
`;
const PageWrapper = (0,styled_components/* default */.ZP)(Container)`
  flex: 1;
  justify-content: center;
  gap: 50px;

  @media screen and (min-width: ${({ theme })=>theme.breakpoint.lg}px) {
    justify-content: space-between;
    padding-top: 64px;
  }
`;
function NotFound({ title, subtitle, actionButton }) {
    const isDarkMode = (0,ThemeToggle/* useIsDarkMode */.Gv)();
    const isMobile = (0,useIsMobile/* useIsMobile */.d)();
    const navigate = (0,dist/* useNavigate */.s0)();
    const Title = isMobile ? components_text/* ThemedText */.T.LargeHeader : components_text/* ThemedText */.T.Hero;
    const Paragraph = isMobile ? components_text/* ThemedText */.T.HeadlineMedium : components_text/* ThemedText */.T.HeadlineLarge;
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(PageWrapper, {
        children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(Trace["default"], {
            logImpression: true,
            page: events.InterfacePageName.NOT_FOUND,
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsxs)(Header, {
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsxs)(Container, {
                            children: [
                                title ?? /*#__PURE__*/ (0,jsx_runtime.jsx)(Title, {
                                    children: "404"
                                }),
                                subtitle ?? /*#__PURE__*/ (0,jsx_runtime.jsx)(Paragraph, {
                                    color: "neutral2",
                                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                        i18nKey: "common.pageNotFound"
                                    })
                                })
                            ]
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Image, {
                            src: isDarkMode ? _404_page_dark_namespaceObject : _404_page_light_namespaceObject,
                            alt: "Liluni"
                        })
                    ]
                }),
                actionButton ?? /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                    className: _cn,
                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                        onPress: ()=>navigate("/"),
                        variant: "branded",
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                            i18nKey: "notFound.oops"
                        })
                    })
                })
            ]
        })
    });
}
__webpack_require__(316359);


/***/ }),

/***/ 670264:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

// ESM COMPAT FLAG
__webpack_require__.r(__webpack_exports__);

// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  "default": () => (/* binding */ PositionPageWrapper)
});

// EXTERNAL MODULE: ../../node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(384250);
// EXTERNAL MODULE: ../../node_modules/@ethersproject/bignumber/lib.esm/bignumber.js
var bignumber = __webpack_require__(492169);
// EXTERNAL MODULE: ../../node_modules/@uniswap/client-pools/dist/pools/v1/types_pb.js
var types_pb = __webpack_require__(630699);
// EXTERNAL MODULE: ../../packages/sdk-core/src/index.ts
var src = __webpack_require__(100760);
// EXTERNAL MODULE: ./src/components/BreadcrumbNav/index.tsx
var BreadcrumbNav = __webpack_require__(537241);
// EXTERNAL MODULE: ./src/features/Liquidity/charts/LiquidityPositionRangeChart/LiquidityPositionRangeChart.tsx + 15 modules
var LiquidityPositionRangeChart = __webpack_require__(157490);
// EXTERNAL MODULE: ./src/components/DropdownSelector/index.tsx + 1 modules
var DropdownSelector = __webpack_require__(391492);
// EXTERNAL MODULE: ./src/graphql/data/util.tsx
var util = __webpack_require__(153152);
// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
// EXTERNAL MODULE: ../../node_modules/react-router/dist/index.js
var dist = __webpack_require__(656894);
// EXTERNAL MODULE: ./src/theme/components/styles/clickable.tsx
var clickable = __webpack_require__(350501);
// EXTERNAL MODULE: ../../packages/ui/src/components/touchable/TouchableArea/TouchableArea.tsx + 4 modules
var TouchableArea = __webpack_require__(626520);
// EXTERNAL MODULE: ../../packages/ui/src/components/text/Text.tsx + 1 modules
var Text = __webpack_require__(820503);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/CurrencyLogo/CurrencyLogo.tsx
var CurrencyLogo = __webpack_require__(254425);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/types.ts
var types = __webpack_require__(468799);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/language/LocalizationContext.tsx
var LocalizationContext = __webpack_require__(610889);
// EXTERNAL MODULE: ./src/utils/formatNumbers.ts + 1 modules
var formatNumbers = __webpack_require__(518462);
// EXTERNAL MODULE: ./src/utils/chainParams.ts
var chainParams = __webpack_require__(619887);
;// CONCATENATED MODULE: ./src/components/Liquidity/LiquidityPositionAmountRows.tsx


const _cn5 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _justifyContent-flex-end _gap-t-space-gap52 ";
const _cn4 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _alignItems-flex-end _gap-t-space-gap52 ";
const _cn3 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _gap-t-space-gap1569 _maxWidth-160px ";
const _cn2 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _justifyContent-space-betwe3241 ";
const _cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap1573 ";










function LiquidityPositionAmountRows({ rows }) {
    const navigate = (0,dist/* useNavigate */.s0)();
    const { formatCurrencyAmount } = (0,LocalizationContext.useLocalizationContext)();
    const chainUrlParam = (0,chainParams/* getChainUrlParam */.C)(rows[0].currencyInfo.currency.chainId || types.UniverseChainId.Mainnet);
    const getLink = (0,react.useCallback)((currencyInfo)=>{
        return (0,util/* getTokenDetailsURL */.dG)({
            address: currencyInfo.currency.isToken ? currencyInfo.currency.address : void 0,
            // util handles native addresses
            chainUrlParam
        });
    }, [
        chainUrlParam
    ]);
    return /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
        className: _cn,
        children: rows.map((row)=>/*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: _cn2,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(TouchableArea.TouchableArea, {
                        onPress: ()=>navigate(getLink(row.currencyInfo)),
                        ...clickable/* ClickableTamaguiStyle */.G,
                        children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                            className: _cn3,
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(CurrencyLogo.CurrencyLogo, {
                                    currencyInfo: row.currencyInfo,
                                    size: 24
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                    variant: "subheading1",
                                    color: "neutral1",
                                    $lg: {
                                        variant: "subheading2"
                                    },
                                    numberOfLines: 1,
                                    children: formatCurrencyAmount({
                                        value: row.fiatValue,
                                        type: formatNumbers/* NumberType */.sw.FiatTokenPrice
                                    })
                                })
                            ]
                        })
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                        className: _cn4,
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                            className: _cn5,
                            children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(Text.Text, {
                                variant: "body2",
                                color: "$neutral2",
                                children: [
                                    formatCurrencyAmount({
                                        value: row.currencyAmount,
                                        type: formatNumbers/* NumberType */.sw.TokenNonTx
                                    }),
                                    " ",
                                    row.currencyAmount.currency.symbol
                                ]
                            })
                        })
                    })
                ]
            }, row.currencyInfo.currencyId))
    });
}
__webpack_require__(383901);

// EXTERNAL MODULE: ./src/components/Liquidity/LiquidityPositionInfo.tsx + 1 modules
var LiquidityPositionInfo = __webpack_require__(453757);
// EXTERNAL MODULE: ../../node_modules/d3/src/index.js + 178 modules
var d3_src = __webpack_require__(502874);
// EXTERNAL MODULE: ../../packages/ui/src/components/layout/Flex.tsx
var Flex = __webpack_require__(27026);
;// CONCATENATED MODULE: ./src/components/Liquidity/LiquidityPositionStackedBars.tsx


const LiquidityPositionStackedBars_cn4 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _gap-t-space-spa94665591 ";
const LiquidityPositionStackedBars_cn3 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap1569 ";
const LiquidityPositionStackedBars_cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _borderTopLeftRadius-t-radius-ro1041013639 _borderTopRightRadius-t-radius-ro1041013639 _borderBottomRightRadius-t-radius-ro1041013639 _borderBottomLeftRadius-t-radius-ro1041013639 _gap-t-space-spa94665587 _height-4px ";
const LiquidityPositionStackedBars_cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap56 ";






const LiquidityPositionStackedBars = ({ bars })=>{
    const { formatPercent } = (0,LocalizationContext.useLocalizationContext)();
    const scale = (0,react.useMemo)(()=>{
        const sum = bars.reduce((acc, bar)=>acc.add(bar.value), new src.Percent(0, 100));
        const sumValue = sum.equalTo(new src.Percent(0, 100)) ? 1 : Number(sum.toFixed(2));
        return (0,d3_src/* scaleLinear */.BYU)().domain([
            0,
            sumValue
        ]).range([
            0,
            100
        ]);
    }, [
        bars
    ]);
    const safePercentToNumber = (percent)=>{
        return percent.equalTo(new src.Percent(0, 100)) ? 0 : Number(percent.toFixed(2));
    };
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
        className: LiquidityPositionStackedBars_cn,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                className: LiquidityPositionStackedBars_cn2,
                children: bars.map((bar, i)=>/*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
                        height: 4,
                        borderRadius: "$roundedFull",
                        backgroundColor: bar.color,
                        width: `${scale(safePercentToNumber(bar.value))}%`
                    }, i))
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                className: LiquidityPositionStackedBars_cn3,
                children: bars.map((bar, i)=>/*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: LiquidityPositionStackedBars_cn4,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(CurrencyLogo.CurrencyLogo, {
                                currencyInfo: bar.currencyInfo,
                                size: 16
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "body3",
                                color: "$neutral1",
                                children: bar.value.equalTo(new src.Percent(0, 100)) ? "0%" : formatPercent(scale(safePercentToNumber(bar.value)))
                            })
                        ]
                    }, i))
            })
        ]
    });
};
__webpack_require__(493598);

// EXTERNAL MODULE: ../../node_modules/styled-components/dist/styled-components.browser.esm.js + 2 modules
var styled_components_browser_esm = __webpack_require__(497596);
;// CONCATENATED MODULE: ./src/components/Liquidity/PositionNFT.tsx




function getSnapshot(src, canvas, targetHeight) {
    const context = canvas.getContext("2d");
    if (context) {
        let { width, height } = src;
        const ratio = width / height;
        height = targetHeight;
        width = Math.round(ratio * targetHeight);
        canvas.width = width * devicePixelRatio;
        canvas.height = height * devicePixelRatio;
        canvas.style.width = width + "px";
        canvas.style.height = height + "px";
        context.scale(devicePixelRatio, devicePixelRatio);
        context.clearRect(0, 0, width, height);
        context.drawImage(src, 0, 0, width, height);
    }
}
const NFTGrid = styled_components_browser_esm/* default */.ZP.div.withConfig({
    displayName: "D:\\my-uniswap-interface-main\\apps\\web\\src\\components\\Liquidity\\PositionNFT__NFTGrid",
    componentId: "sc-e3830f96-0"
})`
  display: grid;
  grid-template: 'overlap';
  min-height: 400px;
`;
const NFTCanvas = styled_components_browser_esm/* default */.ZP.canvas.withConfig({
    displayName: "D:\\my-uniswap-interface-main\\apps\\web\\src\\components\\Liquidity\\PositionNFT__NFTCanvas",
    componentId: "sc-e3830f96-1"
})`
  grid-area: overlap;
`;
const NFTImage = styled_components_browser_esm/* default */.ZP.img.withConfig({
    displayName: "D:\\my-uniswap-interface-main\\apps\\web\\src\\components\\Liquidity\\PositionNFT__NFTImage",
    componentId: "sc-e3830f96-2"
})`
  grid-area: overlap;
  height: 400px;
  /* Ensures SVG appears on top of canvas. */
  z-index: 1;
`;
function PositionNFT({ image, height: targetHeight }) {
    const [animate, setAnimate] = (0,react.useState)(false);
    const canvasRef = (0,react.useRef)(null);
    const imageRef = (0,react.useRef)(null);
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(NFTGrid, {
        onMouseEnter: ()=>{
            setAnimate(true);
        },
        onMouseLeave: ()=>{
            if (imageRef.current && canvasRef.current) {
                getSnapshot(imageRef.current, canvasRef.current, targetHeight);
            }
            setAnimate(false);
        },
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(NFTCanvas, {
                ref: canvasRef
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(NFTImage, {
                ref: imageRef,
                src: image,
                hidden: !animate,
                onLoad: ()=>{
                    if (imageRef.current && canvasRef.current) {
                        getSnapshot(imageRef.current, canvasRef.current, targetHeight);
                    }
                }
            })
        ]
    });
}

// EXTERNAL MODULE: ./src/components/Liquidity/hooks.ts + 2 modules
var hooks = __webpack_require__(575171);
// EXTERNAL MODULE: ./src/components/Liquidity/utils.tsx + 1 modules
var utils = __webpack_require__(643054);
// EXTERNAL MODULE: ./src/components/Loader/styled.tsx
var styled = __webpack_require__(15535);
// EXTERNAL MODULE: ./src/components/LpIncentives/constants.ts
var constants = __webpack_require__(863445);
// EXTERNAL MODULE: ./src/components/Tooltip.tsx + 1 modules
var Tooltip = __webpack_require__(919550);
// EXTERNAL MODULE: ./src/constants/misc.ts
var misc = __webpack_require__(377503);
// EXTERNAL MODULE: ./src/hooks/Tokens.ts
var Tokens = __webpack_require__(846608);
// EXTERNAL MODULE: ./src/hooks/useColor.ts
var useColor = __webpack_require__(703470);
// EXTERNAL MODULE: ./src/hooks/useLpIncentivesFormattedEarnings.ts
var useLpIncentivesFormattedEarnings = __webpack_require__(275094);
// EXTERNAL MODULE: ../../node_modules/@tanstack/react-query/build/modern/useQuery.js
var useQuery = __webpack_require__(493014);
// EXTERNAL MODULE: ./src/hooks/useContract.ts + 2 modules
var useContract = __webpack_require__(86514);
// EXTERNAL MODULE: ../../packages/utilities/src/reactQuery/cache.ts
var cache = __webpack_require__(685236);
;// CONCATENATED MODULE: ./src/hooks/usePositionTokenURI.ts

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






const POSITION_TOKEN_URI_JSON_PREFIX = "data:application/json;base64,";
const STARTS_WITH = (/* unused pure expression or super */ null && (POSITION_TOKEN_URI_JSON_PREFIX));
function positionTokenUriQueryInputHex(tokenId) {
    if (tokenId === void 0) {
        return null;
    }
    if (tokenId instanceof bignumber/* BigNumber */.O$) {
        return tokenId.toHexString();
    }
    return tokenId.toString(16);
}
function getPositionTokenUriQueryKey(tokenId, chainId, version) {
    const tokenKey = tokenId !== void 0 ? positionTokenUriQueryInputHex(tokenId) ?? void 0 : void 0;
    return [
        cache.ReactQueryCacheKey.PositionTokenURI,
        tokenKey,
        chainId,
        version
    ];
}
function parseOnchainPositionTokenURI(data) {
    if (!data) {
        return {
            valid: false
        };
    }
    if (!data.startsWith(POSITION_TOKEN_URI_JSON_PREFIX)) {
        return {
            valid: false
        };
    }
    try {
        const json = JSON.parse(atob(data.slice(POSITION_TOKEN_URI_JSON_PREFIX.length)));
        return {
            valid: true,
            result: json
        };
    } catch  {
        return {
            valid: false
        };
    }
}
function useNFTPositionManagerContract(version, chainId) {
    const v3Contract = (0,useContract/* useV3NFTPositionManagerContract */.GL)(false, chainId);
    const v4Contract = (0,useContract/* useV4NFTPositionManagerContract */.en)(false, chainId);
    return version === types_pb/* ProtocolVersion */.Qe.V3 ? v3Contract : v4Contract;
}
function usePositionTokenURI(tokenId, chainId, version) {
    const contract = useNFTPositionManagerContract(version ?? types_pb/* ProtocolVersion */.Qe.V3, chainId);
    const { data, isLoading, error } = (0,useQuery/* useQuery */.a)({
        queryKey: getPositionTokenUriQueryKey(tokenId, chainId, version),
        enabled: tokenId !== void 0 && Boolean(contract),
        queryFn: /*#__PURE__*/ _async_to_generator(function*() {
            const input = positionTokenUriQueryInputHex(tokenId);
            if (!input || !contract) {
                return null;
            }
            const uri = yield contract.tokenURI(input);
            return uri ?? null;
        })
    });
    return (0,react.useMemo)(()=>{
        if (error || tokenId === void 0) {
            return {
                valid: false,
                loading: false
            };
        }
        if (isLoading) {
            return {
                valid: true,
                loading: true
            };
        }
        if (!data) {
            return {
                valid: false,
                loading: false
            };
        }
        const parsed = parseOnchainPositionTokenURI(data);
        if (!parsed.valid) {
            return {
                valid: false,
                loading: false
            };
        }
        return {
            valid: true,
            loading: false,
            result: parsed.result
        };
    }, [
        error,
        isLoading,
        data,
        tokenId
    ]);
}

// EXTERNAL MODULE: ./src/pages/NotFound/index.tsx + 2 modules
var NotFound = __webpack_require__(829908);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/chainInfo.ts + 16 modules
var chains_chainInfo = __webpack_require__(136859);
;// CONCATENATED MODULE: ./src/components/Liquidity/LiquidityPositionAmountsTile.tsx


const LiquidityPositionAmountsTile_cn4 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _gap-t-space-gap56 ";
const LiquidityPositionAmountsTile_cn3 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _gap-t-space-gap1573 ";
const LiquidityPositionAmountsTile_cn2 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _justifyContent-space-betwe3241 ";
const LiquidityPositionAmountsTile_cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _borderTopLeftRadius-t-radius-ro291586453 _borderTopRightRadius-t-radius-ro291586453 _borderBottomRightRadius-t-radius-ro291586453 _borderBottomLeftRadius-t-radius-ro291586453 _gap-t-space-gap1569 _backgroundColor-surface3 _pt-t-space-pad1331704925 _pr-t-space-pad1331704925 _pb-t-space-pad1331704925 _pl-t-space-pad1331704925 ";











function LiquidityPositionAmountsTile({ currency0Amount, currency1Amount, fiatValue0, fiatValue1 }) {
    var _fiatValue0, _currencyInfo0, _currencyInfo01, _currencyInfo02, _currencyInfo1, _currencyInfo11, _fiatValue01, _totalFiatValue, _fiatValue1, _totalFiatValue1;
    const navigate = (0,dist/* useNavigate */.s0)();
    const currencyInfo0 = (0,Tokens/* useCurrencyInfo */.J3)(currency0Amount.currency);
    const currencyInfo1 = (0,Tokens/* useCurrencyInfo */.J3)(currency1Amount.currency);
    const { formatCurrencyAmount, formatPercent } = (0,LocalizationContext.useLocalizationContext)();
    const totalFiatValue = (_fiatValue0 = fiatValue0) === null || _fiatValue0 === void 0 ? void 0 : _fiatValue0.add(fiatValue1 ?? src.CurrencyAmount.fromRawAmount(fiatValue0.currency, 0));
    const chainUrlParam = (0,chains_chainInfo.getChainInfo)(((_currencyInfo0 = currencyInfo0) === null || _currencyInfo0 === void 0 ? void 0 : _currencyInfo0.currency.chainId) || types.UniverseChainId.Mainnet).urlParam;
    const currency0Link = (0,util/* getTokenDetailsURL */.dG)({
        address: ((_currencyInfo01 = currencyInfo0) === null || _currencyInfo01 === void 0 ? void 0 : _currencyInfo01.currency.isToken) ? (_currencyInfo02 = currencyInfo0) === null || _currencyInfo02 === void 0 ? void 0 : _currencyInfo02.currency.address : void 0,
        // util handles native addresses
        chainUrlParam
    });
    const currency1Link = (0,util/* getTokenDetailsURL */.dG)({
        address: ((_currencyInfo1 = currencyInfo1) === null || _currencyInfo1 === void 0 ? void 0 : _currencyInfo1.currency.isToken) ? (_currencyInfo11 = currencyInfo1) === null || _currencyInfo11 === void 0 ? void 0 : _currencyInfo11.currency.address : void 0,
        // util handles native addresses
        chainUrlParam
    });
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
        className: LiquidityPositionAmountsTile_cn,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: LiquidityPositionAmountsTile_cn2,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(TouchableArea.TouchableArea, {
                        onPress: ()=>navigate(currency0Link),
                        ...clickable/* ClickableTamaguiStyle */.G,
                        children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                            className: LiquidityPositionAmountsTile_cn3,
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(CurrencyLogo.CurrencyLogo, {
                                    currencyInfo: currencyInfo0,
                                    size: 20
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                    variant: "body2",
                                    color: "neutral1",
                                    children: currency0Amount.currency.symbol
                                })
                            ]
                        })
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: LiquidityPositionAmountsTile_cn4,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "body2",
                                color: "$neutral1",
                                children: formatCurrencyAmount({
                                    value: currency0Amount
                                })
                            }),
                            ((_fiatValue01 = fiatValue0) === null || _fiatValue01 === void 0 ? void 0 : _fiatValue01.greaterThan(0)) && /*#__PURE__*/ (0,jsx_runtime.jsxs)(Text.Text, {
                                variant: "body2",
                                color: "$neutral2",
                                children: [
                                    "(",
                                    formatCurrencyAmount({
                                        value: fiatValue0,
                                        type: formatNumbers/* NumberType */.sw.FiatTokenPrice
                                    }),
                                    ")"
                                ]
                            }),
                            totalFiatValue && ((_totalFiatValue = totalFiatValue) === null || _totalFiatValue === void 0 ? void 0 : _totalFiatValue.toExact()) !== "0" && fiatValue0 && /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "body2",
                                color: "$neutral1",
                                children: formatPercent(new src.Percent(fiatValue0.quotient, totalFiatValue.quotient).toFixed(6))
                            })
                        ]
                    })
                ]
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: LiquidityPositionAmountsTile_cn2,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(TouchableArea.TouchableArea, {
                        onPress: ()=>navigate(currency1Link),
                        ...clickable/* ClickableTamaguiStyle */.G,
                        children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                            className: LiquidityPositionAmountsTile_cn3,
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(CurrencyLogo.CurrencyLogo, {
                                    currencyInfo: currencyInfo1,
                                    size: 20
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                    variant: "body2",
                                    color: "$neutral1",
                                    children: currency1Amount.currency.symbol
                                })
                            ]
                        })
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: LiquidityPositionAmountsTile_cn4,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "body2",
                                color: "neutral1",
                                children: formatCurrencyAmount({
                                    value: currency1Amount
                                })
                            }),
                            ((_fiatValue1 = fiatValue1) === null || _fiatValue1 === void 0 ? void 0 : _fiatValue1.greaterThan(0)) && /*#__PURE__*/ (0,jsx_runtime.jsxs)(Text.Text, {
                                variant: "body2",
                                color: "$neutral2",
                                children: [
                                    "(",
                                    formatCurrencyAmount({
                                        value: fiatValue1,
                                        type: formatNumbers/* NumberType */.sw.FiatTokenPrice
                                    }),
                                    ")"
                                ]
                            }),
                            totalFiatValue && ((_totalFiatValue1 = totalFiatValue) === null || _totalFiatValue1 === void 0 ? void 0 : _totalFiatValue1.toExact()) !== "0" && fiatValue1 && /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "body2",
                                color: "$neutral1",
                                children: formatPercent(new src.Percent(fiatValue1.quotient, totalFiatValue.quotient).toFixed(6))
                            })
                        ]
                    })
                ]
            })
        ]
    });
}
__webpack_require__(646112);

// EXTERNAL MODULE: ../../node_modules/react-i18next/dist/es/index.js + 15 modules
var es = __webpack_require__(439891);
// EXTERNAL MODULE: ../../node_modules/@tamagui/web/dist/esm/styled.mjs + 2 modules
var esm_styled = __webpack_require__(56250);
// EXTERNAL MODULE: ../../packages/ui/src/components/SegmentedControl/SegmentedControl.tsx
var SegmentedControl = __webpack_require__(64362);
;// CONCATENATED MODULE: ./src/components/Liquidity/LiquidityPositionPriceRangeTile.tsx


const LiquidityPositionPriceRangeTile_cn4 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _width-10037 _gap-t-space-gap1569  _flexDirection-_lg_column";
const LiquidityPositionPriceRangeTile_cn3 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _gap-t-space-gap1569 ";
const LiquidityPositionPriceRangeTile_cn2 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _width-10037 _justifyContent-space-betwe3241 _alignItems-center ";
const LiquidityPositionPriceRangeTile_cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _backgroundColor-surface2 _borderTopLeftRadius-t-radius-ro291586453 _borderTopRightRadius-t-radius-ro291586453 _borderBottomRightRadius-t-radius-ro291586453 _borderBottomLeftRadius-t-radius-ro291586453 _pt-t-space-pad1331704929 _pr-t-space-pad1331704929 _pb-t-space-pad1331704929 _pl-t-space-pad1331704929 _width-10037 _gap-t-space-gap1569 ";





const InnerTile = (0,esm_styled/* styled */.z)(Flex.Flex, {
    grow: true,
    alignItems: "center",
    gap: "$gap8",
    borderRadius: "$rounded12",
    backgroundColor: "$surface3",
    p: "$padding16"
});
function LiquidityPositionPriceRangeTile({ token1, priceOrdering, token0CurrentPrice, token1CurrentPrice, tickSpacing, tickLower, tickUpper, chainId }) {
    const { formatPrice } = (0,formatNumbers/* useFormatter */.Gb)();
    const [pricesInverted, setPricesInverted] = (0,react.useState)(false);
    const currencyASymbol = token0CurrentPrice.baseCurrency.symbol;
    const currencyBSymbol = token0CurrentPrice.quoteCurrency.symbol;
    const controlOptions = (0,react.useMemo)(()=>{
        return [
            {
                value: currencyASymbol ?? "",
                display: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                    variant: "buttonLabel3",
                    children: currencyASymbol
                })
            },
            {
                value: currencyBSymbol ?? "",
                display: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                    variant: "buttonLabel3",
                    children: currencyBSymbol
                })
            }
        ];
    }, [
        currencyASymbol,
        currencyBSymbol
    ]);
    if (!currencyASymbol || !currencyBSymbol) {
        throw new Error("LiquidityPositionPriceRangeTile: Currency symbols are required");
    }
    const { minPrice, maxPrice, tokenASymbol, tokenBSymbol } = (0,hooks/* useGetRangeDisplay */.To)({
        priceOrdering,
        tickSpacing,
        tickLower,
        tickUpper,
        chainId,
        pricesInverted
    });
    const currentPrice = (0,react.useMemo)(()=>{
        var _base;
        const { base } = priceOrdering;
        if (!base) {
            return void 0;
        }
        if (!pricesInverted) {
            var _base1;
            return ((_base1 = base) === null || _base1 === void 0 ? void 0 : _base1.equals(token1)) ? token1CurrentPrice : token0CurrentPrice;
        }
        return ((_base = base) === null || _base === void 0 ? void 0 : _base.equals(token1)) ? token0CurrentPrice : token1CurrentPrice;
    }, [
        priceOrdering,
        token0CurrentPrice,
        token1CurrentPrice,
        token1,
        pricesInverted
    ]);
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
        className: LiquidityPositionPriceRangeTile_cn,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: LiquidityPositionPriceRangeTile_cn2,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                        className: LiquidityPositionPriceRangeTile_cn3,
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                            variant: "subheading1",
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                i18nKey: "pool.priceRange"
                            })
                        })
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(SegmentedControl/* SegmentedControl */.s, {
                        size: "large",
                        options: controlOptions,
                        selectedOption: pricesInverted ? currencyBSymbol : currencyASymbol,
                        onSelectOption: (selected)=>{
                            setPricesInverted(selected !== currencyASymbol);
                        }
                    })
                ]
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: LiquidityPositionPriceRangeTile_cn4,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)(InnerTile, {
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "subheading2",
                                color: "$neutral2",
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                    i18nKey: "pool.minPrice"
                                })
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "heading2",
                                color: "$neutral1",
                                children: minPrice
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "subheading2",
                                color: "$neutral2",
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                    i18nKey: "common.feesEarnedPerBase",
                                    values: {
                                        symbolA: tokenASymbol,
                                        symbolB: tokenBSymbol
                                    }
                                })
                            })
                        ]
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)(InnerTile, {
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "subheading2",
                                color: "$neutral2",
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                    i18nKey: "pool.maxPrice"
                                })
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "heading2",
                                color: "$neutral1",
                                children: maxPrice
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "subheading2",
                                color: "$neutral2",
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                    i18nKey: "common.feesEarnedPerBase",
                                    values: {
                                        symbolA: tokenASymbol,
                                        symbolB: tokenBSymbol
                                    }
                                })
                            })
                        ]
                    })
                ]
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsxs)(InnerTile, {
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                        variant: "subheading2",
                        color: "$neutral2",
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                            i18nKey: "common.marketPrice"
                        })
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                        variant: "heading2",
                        color: "$neutral1",
                        children: formatPrice({
                            price: currentPrice,
                            type: formatNumbers/* NumberType */.sw.TokenTx
                        })
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                        variant: "subheading2",
                        color: "$neutral2",
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                            i18nKey: "common.feesEarnedPerBase",
                            values: {
                                symbolA: tokenASymbol,
                                symbolB: tokenBSymbol
                            }
                        })
                    })
                ]
            })
        ]
    });
}
__webpack_require__(36353);

// EXTERNAL MODULE: ./src/pages/Pool/Positions/shared.tsx
var shared = __webpack_require__(513637);
// EXTERNAL MODULE: ../../node_modules/react-feather/dist/icons/arrow-left.js
var arrow_left = __webpack_require__(191769);
// EXTERNAL MODULE: ../../node_modules/react-helmet-async/lib/index.js
var lib = __webpack_require__(2011);
// EXTERNAL MODULE: ./src/state/application/reducer.ts
var reducer = __webpack_require__(226484);
// EXTERNAL MODULE: ./src/state/hooks.ts
var state_hooks = __webpack_require__(889397);
// EXTERNAL MODULE: ./src/state/transactions/hooks.tsx
var transactions_hooks = __webpack_require__(241403);
// EXTERNAL MODULE: ../../node_modules/@tamagui/elements/dist/esm/index.mjs
var esm = __webpack_require__(886539);
// EXTERNAL MODULE: ../../packages/ui/src/components/buttons/Button/Button.tsx
var Button = __webpack_require__(725563);
// EXTERNAL MODULE: ../../packages/ui/src/theme/layout.ts
var layout = __webpack_require__(424932);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/InfoCircleFilled.tsx
var InfoCircleFilled = __webpack_require__(35292);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/rest/getPosition.ts + 1 modules
var getPosition = __webpack_require__(229616);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/hooks/useSupportedChainId.ts
var useSupportedChainId = __webpack_require__(432623);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/Trace.tsx
var Trace = __webpack_require__(720720);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/events.ts
var events = __webpack_require__(478350);
// EXTERNAL MODULE: ../../packages/uniswap/src/utils/currencyId.ts
var currencyId = __webpack_require__(119547);
// EXTERNAL MODULE: ./src/utils/addressesAreEquivalent.ts
var addressesAreEquivalent = __webpack_require__(214787);
// EXTERNAL MODULE: ./src/utils/networkSupportsV4.ts
var networkSupportsV4 = __webpack_require__(250905);
// EXTERNAL MODULE: ../../node_modules/wagmi/dist/esm/hooks/useAccount.js + 1 modules
var useAccount = __webpack_require__(558082);
;// CONCATENATED MODULE: ./src/pages/Pool/Positions/LegacyPositionPage.tsx


const _cn11 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _width-10037 _justifyContent-space-betwe3241 _alignItems-center ";
const _cn10 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _pt-t-space-pad1331704929 _pr-t-space-pad1331704929 _pb-t-space-pad1331704929 _pl-t-space-pad1331704929 _backgroundColor-surface2 _borderTopLeftRadius-t-radius-ro291586449 _borderTopRightRadius-t-radius-ro291586449 _borderBottomRightRadius-t-radius-ro291586449 _borderBottomLeftRadius-t-radius-ro291586449 ";
const _cn1 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _gap-t-space-gap56 ";
const _cn0 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap56 ";
const _cn9 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _borderTopLeftRadius-t-radius-ro291586449 _borderTopRightRadius-t-radius-ro291586449 _borderBottomRightRadius-t-radius-ro291586449 _borderBottomLeftRadius-t-radius-ro291586449 _backgroundColor-surface2 _pt-t-space-pad1331704929 _pr-t-space-pad1331704929 _pb-t-space-pad1331704929 _pl-t-space-pad1331704929 _gap-t-space-gap1573 ";
const _cn8 = "  _display-flex _alignItems-stretch _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _flexGrow-1 _gap-t-space-gap1569 _flexBasis-5037 ";
const _cn7 = "  _display-flex _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _flexGrow-1 _backgroundColor-surface2 _borderTopLeftRadius-t-radius-ro291586453 _borderTopRightRadius-t-radius-ro291586453 _borderBottomRightRadius-t-radius-ro291586453 _borderBottomLeftRadius-t-radius-ro291586453 _justifyContent-center _alignItems-center _flexBasis-5037 ";
const _cn6 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _width-10037 _gap-t-space-gap1573  _flexDirection-_lg_column";
const LegacyPositionPage_cn5 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row ";
const LegacyPositionPage_cn4 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap1569 _alignItems-center _flexWrap-wrap ";
const LegacyPositionPage_cn3 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-space-betwe3241 _alignItems-center  _flexDirection-_lg_column _alignItems-_lg_flex-start _gap-_lg_t-space-gap1573";
const LegacyPositionPage_cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap1598 ";
const LegacyPositionPage_cn = "  _display-flex _alignItems-center _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _justifyContent-center _maxWidth-7537 _mt-t-space-spa1360334051 ";





































const BodyWrapper = (0,esm_styled/* styled */.z)(esm/* Main */.or, {
    backgroundColor: "$surface1",
    display: "flex",
    flexDirection: "column",
    gap: "$spacing32",
    width: "100%",
    maxWidth: layout/* exploreMaxContentWidthPx */.D6,
    zIndex: "$default",
    py: "$spacing24",
    px: "$spacing40",
    $lg: {
        px: "$padding20"
    }
});
function parseTokenId(tokenId) {
    if (!tokenId) {
        return void 0;
    }
    try {
        return bignumber/* BigNumber */.O$.from(tokenId);
    } catch (error) {
        return void 0;
    }
}
function LegacyPositionPage() {
    var _account, _data, _chainInfo, _positionInfo, _feeValue0, _feeValue1, _account1;
    const { tokenId: tokenIdFromUrl } = (0,dist/* useParams */.UO)();
    const tokenId = parseTokenId(tokenIdFromUrl);
    const chainId = (0,chainParams/* useChainIdFromUrlParam */._4)();
    const chainInfo = chainId ? (0,chains_chainInfo.getChainInfo)(chainId) : void 0;
    const account = (0,useAccount/* useAccount */.m)();
    const supportedAccountChainId = (0,useSupportedChainId.useSupportedChainId)(account.chainId);
    const { pathname } = (0,dist/* useLocation */.TH)();
    const { data, isLoading: positionLoading, refetch } = (0,getPosition/* useGetPositionQuery */.m)({
        owner: ((_account = account) === null || _account === void 0 ? void 0 : _account.address) ?? misc/* ZERO_ADDRESS */.r_,
        protocolVersion: pathname.includes("v3") ? types_pb/* ProtocolVersion */.Qe.V3 : pathname.includes("v4") ? types_pb/* ProtocolVersion */.Qe.V4 : types_pb/* ProtocolVersion */.Qe.UNSPECIFIED,
        tokenId: tokenIdFromUrl,
        chainId: chainId ?? supportedAccountChainId
    });
    const position = (_data = data) === null || _data === void 0 ? void 0 : _data.position;
    const positionInfo = (0,react.useMemo)(()=>(0,utils/* parseRestPosition */.tS)(position), [
        position
    ]);
    const metadata = usePositionTokenURI(tokenId, (_chainInfo = chainInfo) === null || _chainInfo === void 0 ? void 0 : _chainInfo.id, (_positionInfo = positionInfo) === null || _positionInfo === void 0 ? void 0 : _positionInfo.version);
    (0,transactions_hooks/* usePendingLPTransactionsChangeListener */.Op)(refetch);
    const dispatch = (0,state_hooks/* useAppDispatch */.T)();
    const { formatCurrencyAmount } = (0,formatNumbers/* useFormatter */.Gb)();
    const navigate = (0,dist/* useNavigate */.s0)();
    const { t } = (0,es.useTranslation)();
    const { currency0Amount, currency1Amount, status } = positionInfo ?? {};
    const { feeValue0, feeValue1, fiatFeeValue0, fiatFeeValue1, token0CurrentPrice, token1CurrentPrice, fiatValue0, fiatValue1, priceOrdering } = (0,hooks/* usePositionDerivedInfo */.rZ)(positionInfo);
    if (positionLoading) {
        return /*#__PURE__*/ (0,jsx_runtime.jsx)(BodyWrapper, {
            children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(styled/* LoadingRows */.pr, {
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* LoadingRow */.PI, {}),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* LoadingRow */.PI, {}),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* LoadingRow */.PI, {}),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* LoadingRow */.PI, {}),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* LoadingRow */.PI, {}),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* LoadingRow */.PI, {}),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* LoadingRow */.PI, {}),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* LoadingRow */.PI, {}),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* LoadingRow */.PI, {}),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* LoadingRow */.PI, {}),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* LoadingRow */.PI, {})
                ]
            })
        });
    }
    if (!position || !positionInfo || !currency0Amount || !currency1Amount) {
        return /*#__PURE__*/ (0,jsx_runtime.jsx)(NotFound["default"], {
            title: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                variant: "heading2",
                children: t("position.notFound")
            }),
            subtitle: /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                className: LegacyPositionPage_cn,
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                    color: "$neutral2",
                    variant: "heading3",
                    textAlign: "center",
                    children: t("position.notFound.description")
                })
            }),
            actionButton: /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                onPress: ()=>navigate("/positions"),
                children: t("common.backToPositions")
            })
        });
    }
    const hasFees = ((_feeValue0 = feeValue0) === null || _feeValue0 === void 0 ? void 0 : _feeValue0.greaterThan(0)) || ((_feeValue1 = feeValue1) === null || _feeValue1 === void 0 ? void 0 : _feeValue1.greaterThan(0)) || false;
    const isOwner = (0,addressesAreEquivalent/* addressesAreEquivalent */.K)(positionInfo.owner, (_account1 = account) === null || _account1 === void 0 ? void 0 : _account1.address);
    const showV4UnsupportedTooltip = (0,networkSupportsV4/* isV4UnsupportedChain */.X)(positionInfo.chainId);
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(Trace["default"], {
        logImpression: true,
        page: events.InterfacePageNameLocal.PositionDetails,
        properties: {
            pool_address: positionInfo.poolId,
            label: [
                currency0Amount.currency.symbol,
                currency1Amount.currency.symbol
            ].join("/"),
            type: positionInfo.version,
            fee_tier: typeof positionInfo.feeTier === "string" ? parseInt(positionInfo.feeTier) : positionInfo.feeTier,
            baseCurrencyId: (0,currencyId.currencyIdToAddress)((0,currencyId.currencyId)(currency0Amount.currency)),
            quoteCurrencyId: (0,currencyId.currencyIdToAddress)((0,currencyId.currencyId)(currency1Amount.currency))
        },
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(lib.Helmet, {
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)("title", {
                    children: t(`liquidityPool.positions.page.title`, {
                        quoteSymbol: currency1Amount.currency.symbol,
                        baseSymbol: currency0Amount.currency.symbol
                    })
                })
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsxs)(BodyWrapper, {
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: LegacyPositionPage_cn2,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(BreadcrumbNav/* BreadcrumbNavContainer */.zG, {
                                "aria-label": "breadcrumb-nav",
                                children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(BreadcrumbNav/* BreadcrumbNavLink */.yY, {
                                    style: {
                                        gap: "8px"
                                    },
                                    to: "/positions",
                                    children: [
                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(arrow_left/* default */.Z, {
                                            size: 14
                                        }),
                                        " ",
                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                            i18nKey: "pool.positions.title"
                                        })
                                    ]
                                })
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                className: LegacyPositionPage_cn3,
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(LiquidityPositionInfo/* LiquidityPositionInfo */.U, {
                                        positionInfo: positionInfo,
                                        linkToPool: true
                                    }),
                                    isOwner && /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                        className: LegacyPositionPage_cn4,
                                        children: [
                                            positionInfo.version === types_pb/* ProtocolVersion */.Qe.V3 && status !== types_pb/* PositionStatus */.H6.CLOSED && /*#__PURE__*/ (0,jsx_runtime.jsx)(Tooltip/* MouseoverTooltip */.ud, {
                                                text: t("pool.migrateLiquidityDisabledTooltip"),
                                                disabled: !showV4UnsupportedTooltip,
                                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                                    className: LegacyPositionPage_cn5,
                                                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                                                        size: "small",
                                                        emphasis: "secondary",
                                                        isDisabled: showV4UnsupportedTooltip,
                                                        opacity: showV4UnsupportedTooltip ? 0.5 : 1,
                                                        onPress: ()=>{
                                                            var _chainInfo;
                                                            navigate(`/migrate/v3/${(_chainInfo = chainInfo) === null || _chainInfo === void 0 ? void 0 : _chainInfo.urlParam}/${tokenIdFromUrl}`);
                                                        },
                                                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                                            i18nKey: "pool.migrateToV4"
                                                        })
                                                    })
                                                })
                                            }),
                                            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                                className: LegacyPositionPage_cn5,
                                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                                                    size: "small",
                                                    emphasis: "secondary",
                                                    onPress: ()=>{
                                                        dispatch((0,reducer/* setOpenModal */.i3)({
                                                            name: events.ModalName.AddLiquidity,
                                                            initialState: positionInfo
                                                        }));
                                                    },
                                                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                                        i18nKey: "common.addLiquidity"
                                                    })
                                                })
                                            }),
                                            status !== types_pb/* PositionStatus */.H6.CLOSED && /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                                className: LegacyPositionPage_cn5,
                                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                                                    size: "small",
                                                    emphasis: "primary",
                                                    onPress: ()=>{
                                                        dispatch((0,reducer/* setOpenModal */.i3)({
                                                            name: events.ModalName.RemoveLiquidity,
                                                            initialState: positionInfo
                                                        }));
                                                    },
                                                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                                        i18nKey: "pool.removeLiquidity"
                                                    })
                                                })
                                            })
                                        ]
                                    })
                                ]
                            })
                        ]
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: _cn6,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                className: _cn7,
                                children: "result" in metadata ? /*#__PURE__*/ (0,jsx_runtime.jsx)(PositionNFT, {
                                    image: metadata.result.image,
                                    height: 400
                                }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* LoadingFullscreen */.tG, {
                                    style: {
                                        borderRadius: 12,
                                        backgroundColor: "transparent"
                                    }
                                })
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                className: _cn8,
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                        className: _cn9,
                                        children: [
                                            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                                className: _cn0,
                                                children: [
                                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                        variant: "subheading1",
                                                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                                            i18nKey: "common.liquidity"
                                                        })
                                                    }),
                                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                        variant: "heading2",
                                                        children: fiatValue0 && fiatValue1 ? formatCurrencyAmount({
                                                            amount: fiatValue0.add(fiatValue1),
                                                            type: formatNumbers/* NumberType */.sw.FiatTokenPrice
                                                        }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(Tooltip/* MouseoverTooltip */.ud, {
                                                            text: t("pool.positions.usdValueUnavailable.tooltip"),
                                                            placement: "right",
                                                            children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                                                className: _cn1,
                                                                children: [
                                                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                                        variant: "body1",
                                                                        color: "$neutral2",
                                                                        children: t("pool.positions.usdValueUnavailable")
                                                                    }),
                                                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(InfoCircleFilled.InfoCircleFilled, {
                                                                        color: "$neutral2",
                                                                        size: "$icon.16"
                                                                    })
                                                                ]
                                                            })
                                                        })
                                                    })
                                                ]
                                            }),
                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(LiquidityPositionAmountsTile, {
                                                currency0Amount: currency0Amount,
                                                currency1Amount: currency1Amount,
                                                fiatValue0: fiatValue0,
                                                fiatValue1: fiatValue1
                                            })
                                        ]
                                    }),
                                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                        className: _cn10,
                                        children: [
                                            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                                className: _cn11,
                                                children: [
                                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                        variant: "subheading1",
                                                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                                            i18nKey: "pool.uncollectedFees"
                                                        })
                                                    }),
                                                    hasFees && isOwner && /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                                        className: LegacyPositionPage_cn5,
                                                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                                                            size: "xsmall",
                                                            emphasis: "primary",
                                                            onPress: ()=>{
                                                                if (hasFees) {
                                                                    dispatch((0,reducer/* setOpenModal */.i3)({
                                                                        name: events.ModalName.ClaimFee,
                                                                        initialState: positionInfo
                                                                    }));
                                                                }
                                                            },
                                                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                                                i18nKey: "pool.collectFees"
                                                            })
                                                        })
                                                    })
                                                ]
                                            }),
                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                variant: "heading2",
                                                mt: "$spacing8",
                                                mb: "$spacing16",
                                                children: fiatFeeValue0 && fiatFeeValue1 ? formatCurrencyAmount({
                                                    amount: fiatFeeValue0.add(fiatFeeValue1),
                                                    type: formatNumbers/* NumberType */.sw.FiatTokenPrice
                                                }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(Tooltip/* MouseoverTooltip */.ud, {
                                                    text: t("pool.positions.usdValueUnavailable.tooltip"),
                                                    placement: "right",
                                                    children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                                        className: _cn1,
                                                        children: [
                                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                                variant: "body1",
                                                                color: "$neutral2",
                                                                children: t("pool.positions.usdValueUnavailable")
                                                            }),
                                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(InfoCircleFilled.InfoCircleFilled, {
                                                                color: "$neutral2",
                                                                size: "$icon.16"
                                                            })
                                                        ]
                                                    })
                                                })
                                            }),
                                            feeValue0 && feeValue1 && /*#__PURE__*/ (0,jsx_runtime.jsx)(LiquidityPositionAmountsTile, {
                                                currency0Amount: feeValue0,
                                                currency1Amount: feeValue1,
                                                fiatValue0: fiatFeeValue0,
                                                fiatValue1: fiatFeeValue1
                                            })
                                        ]
                                    })
                                ]
                            })
                        ]
                    }),
                    priceOrdering && token0CurrentPrice && token1CurrentPrice && /*#__PURE__*/ (0,jsx_runtime.jsx)(LiquidityPositionPriceRangeTile, {
                        token1: positionInfo.currency1Amount.currency,
                        priceOrdering: priceOrdering,
                        chainId: positionInfo.chainId,
                        tickSpacing: positionInfo.tickSpacing,
                        tickLower: positionInfo.tickLower,
                        tickUpper: positionInfo.tickUpper,
                        token0CurrentPrice: token0CurrentPrice,
                        token1CurrentPrice: token1CurrentPrice
                    })
                ]
            })
        ]
    });
}
__webpack_require__(885998);

// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/BaseQuoteFiatAmount.tsx
var BaseQuoteFiatAmount = __webpack_require__(695055);
// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/utils.tsx
var create_utils = __webpack_require__(847291);
// EXTERNAL MODULE: ./src/state/multichain/MultichainContext.tsx
var MultichainContext = __webpack_require__(535682);
// EXTERNAL MODULE: ../../node_modules/@tamagui/web/dist/esm/hooks/useMedia.mjs
var useMedia = __webpack_require__(761321);
// EXTERNAL MODULE: ../../packages/ui/src/hooks/useSporeColors.ts
var useSporeColors = __webpack_require__(98215);
// EXTERNAL MODULE: ../../node_modules/react-native-svg/lib/module/index.js + 14 modules
var lib_module = __webpack_require__(7182);
// EXTERNAL MODULE: ../../packages/ui/src/components/factories/createIcon.tsx + 1 modules
var createIcon = __webpack_require__(619695);
;// CONCATENATED MODULE: ../../packages/ui/src/components/icons/ExchangeHorizontal.tsx




const [ExchangeHorizontal, AnimatedExchangeHorizontal] = (0,createIcon/* createIcon */.I)({
    name: "ExchangeHorizontal",
    getIcon: (props)=>/*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Svg */.ny, {
            viewBox: "0 0 16 16",
            fill: "none",
            ...props,
            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Path */.y$, {
                d: "M14.3532 9.68654L11.0198 13.0199C10.9225 13.1172 10.7945 13.1665 10.6665 13.1665C10.5385 13.1665 10.4105 13.1179 10.3131 13.0199C10.1178 12.8245 10.1178 12.5078 10.3131 12.3125L12.7931 9.83254H3.99982C3.72382 9.83254 3.49982 9.60854 3.49982 9.33254C3.49982 9.05654 3.72382 8.83254 3.99982 8.83254H13.9998C14.2025 8.83254 14.3846 8.95446 14.4619 9.14113C14.5392 9.32846 14.4965 9.54387 14.3532 9.68654ZM12.4998 5.99985C12.4998 5.72385 12.2758 5.49985 11.9998 5.49985H3.20717L5.68715 3.01987C5.88249 2.82454 5.88249 2.50785 5.68715 2.31252C5.49182 2.11718 5.17513 2.11718 4.9798 2.31252L1.64646 5.64585C1.50313 5.78852 1.46107 6.00378 1.53774 6.19045C1.61507 6.37711 1.79782 6.4992 1.99982 6.4992H11.9998C12.2758 6.49987 12.4998 6.27585 12.4998 5.99985Z",
                fill: "currentColor"
            })
        }),
    defaultFill: "#9B9B9B"
});

// EXTERNAL MODULE: ../../packages/ui/src/components/icons/RotatableChevron.tsx + 1 modules
var RotatableChevron = __webpack_require__(30354);
// EXTERNAL MODULE: ../../packages/ui/src/hooks/useDeviceDimensions/useDeviceDimensions.web.ts
var useDeviceDimensions_web = __webpack_require__(272583);
// EXTERNAL MODULE: ../../packages/ui/src/theme/breakpoints.ts
var breakpoints = __webpack_require__(15935);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.ts
var types_and_hooks = __webpack_require__(58175);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/gating/flags.ts
var flags = __webpack_require__(744437);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/gating/hooks.ts
var gating_hooks = __webpack_require__(807182);
// EXTERNAL MODULE: ../../packages/uniswap/src/test/fixtures/testIDs.ts
var testIDs = __webpack_require__(481159);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/tokens/useCurrencyInfo.ts
var useCurrencyInfo = __webpack_require__(195383);
// EXTERNAL MODULE: ../../packages/utilities/src/platform/index.web.ts
var index_web = __webpack_require__(980933);
;// CONCATENATED MODULE: ./src/pages/Pool/Positions/PositionPage.tsx


const _cn19 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-spa1360334047 ";
const _cn18 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap52 ";
const _cn17 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-spa94665591 _alignItems-center ";
const _cn16 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-space-betwe3241 ";
const _cn15 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _justifyContent-space-betwe3241 _gap-t-space-gap56 ";
const _cn14 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _mb-t-space-spa1360334047 ";
const _cn13 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _gap-t-space-gap56 ";
const _cn12 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap56 ";
const PositionPage_cn11 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-spa1360334051 ";
const PositionPage_cn10 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _mt-t-space-spa1360334047 ";
const PositionPage_cn1 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _width-10037 _height-32px _alignItems-center _justifyContent-flex-start _pt-t-space-pad1331704929 _pr-t-space-pad1331704929 _pb-t-space-pad1331704929 _pl-t-space-pad1331704929 ";
const PositionPage_cn0 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row-reverse _alignItems-center _justifyContent-space-betwe3241 _width-10037 ";
const PositionPage_cn9 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _width-10037 _height-10037 _justifyContent-center _alignItems-center _pt-t-space-spa1360334051 _pb-t-space-spa1360334051 _backgroundColor-surface2 _borderTopLeftRadius-t-radius-ro291586424 _borderTopRightRadius-t-radius-ro291586424 _borderBottomRightRadius-t-radius-ro291586424 _borderBottomLeftRadius-t-radius-ro291586424 ";
const PositionPage_cn8 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap56 _alignItems-center ";
const PositionPage_cn7 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-space-betwe3241 _pt-t-space-pad1331704900  _flexDirection-_lg_column _gap-_lg_t-space-gap1602";
const PositionPage_cn6 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap1569 _alignItems-center _flexWrap-wrap ";
const PositionPage_cn5 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-space-betwe3241 _alignItems-center _borderBottomWidth-1px _borderTopColor-surface3 _borderRightColor-surface3 _borderBottomColor-surface3 _borderLeftColor-surface3 _pb-t-space-pad1331704925 _borderBottomStyle-solid  _flexDirection-_lg_column _alignItems-_lg_flex-start _gap-_lg_t-space-gap1573";
const PositionPage_cn4 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap1598 ";
const PositionPage_cn3 = "  _display-flex _alignItems-center _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-center ";
const PositionPage_cn2 = "  _display-flex _alignItems-center _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _justifyContent-center _maxWidth-7537 _mt-t-space-spa1360334051 ";
const PositionPage_cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column ";





























































function PositionPage_parseTokenId(tokenId) {
    if (!tokenId) {
        return void 0;
    }
    try {
        return bignumber/* BigNumber */.O$.from(tokenId);
    } catch (error) {
        return void 0;
    }
}
function PositionPageWrapper() {
    const chainId = (0,chainParams/* useChainIdFromUrlParam */._4)();
    const isNewPositionPageEnabled = (0,gating_hooks.useFeatureFlag)(flags.FeatureFlags.PositionPageV2);
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(MultichainContext/* MultichainContextProvider */.f, {
        initialChainId: chainId,
        children: isNewPositionPageEnabled ? /*#__PURE__*/ (0,jsx_runtime.jsx)(PositionPage, {}) : /*#__PURE__*/ (0,jsx_runtime.jsx)(LegacyPositionPage, {})
    });
}
function PositionPage() {
    var _account, _data, _chainInfo, _positionInfo, _positionInfo1, _positionInfo2, _positionInfo3, _positionInfo4, _currency0Amount, _currency1Amount, _feeValue0, _feeValue1, _account1, _priceOrdering_priceUpper, _priceOrdering_priceLower, _mainViewOptions_find, _timePeriodOptions_options_find, _positionInfo5;
    const { tokenId: tokenIdFromUrl } = (0,dist/* useParams */.UO)();
    const tokenId = PositionPage_parseTokenId(tokenIdFromUrl);
    const chainId = (0,chainParams/* useChainIdFromUrlParam */._4)();
    const chainInfo = chainId ? (0,chains_chainInfo.getChainInfo)(chainId) : void 0;
    const account = (0,useAccount/* useAccount */.m)();
    const supportedAccountChainId = (0,useSupportedChainId.useSupportedChainId)(account.chainId);
    const { pathname } = (0,dist/* useLocation */.TH)();
    const { data, isLoading: positionLoading, refetch } = (0,getPosition/* useGetPositionQuery */.m)({
        owner: ((_account = account) === null || _account === void 0 ? void 0 : _account.address) ?? misc/* ZERO_ADDRESS */.r_,
        protocolVersion: pathname.includes("v3") ? types_pb/* ProtocolVersion */.Qe.V3 : pathname.includes("v4") ? types_pb/* ProtocolVersion */.Qe.V4 : types_pb/* ProtocolVersion */.Qe.UNSPECIFIED,
        tokenId: tokenIdFromUrl,
        chainId: chainId ?? supportedAccountChainId
    });
    const position = (_data = data) === null || _data === void 0 ? void 0 : _data.position;
    const positionInfo = (0,react.useMemo)(()=>(0,utils/* parseRestPosition */.tS)(position), [
        position
    ]);
    const metadata = usePositionTokenURI(tokenId, (_chainInfo = chainInfo) === null || _chainInfo === void 0 ? void 0 : _chainInfo.id, (_positionInfo = positionInfo) === null || _positionInfo === void 0 ? void 0 : _positionInfo.version);
    (0,transactions_hooks/* usePendingLPTransactionsChangeListener */.Op)(refetch);
    const dispatch = (0,state_hooks/* useAppDispatch */.T)();
    const isLpIncentivesEnabled = (0,gating_hooks.useFeatureFlag)(flags.FeatureFlags.LpIncentives);
    const navigate = (0,dist/* useNavigate */.s0)();
    const { t } = (0,es.useTranslation)();
    const media = (0,useMedia/* useMedia */.GS)();
    const { currency0Amount, currency1Amount, status } = positionInfo ?? {};
    const { feeValue0, feeValue1, fiatFeeValue0, fiatFeeValue1, token0CurrentPrice, token1CurrentPrice, fiatValue0, fiatValue1, priceOrdering } = (0,hooks/* usePositionDerivedInfo */.rZ)(positionInfo);
    const [priceInverted, setPriceInverted] = (0,react.useState)(false);
    const { maxPrice, minPrice, tokenASymbol, tokenBSymbol, isFullRange } = (0,hooks/* useGetRangeDisplay */.To)({
        priceOrdering,
        tickSpacing: (_positionInfo1 = positionInfo) === null || _positionInfo1 === void 0 ? void 0 : _positionInfo1.tickSpacing,
        tickLower: (_positionInfo2 = positionInfo) === null || _positionInfo2 === void 0 ? void 0 : _positionInfo2.tickLower,
        tickUpper: (_positionInfo3 = positionInfo) === null || _positionInfo3 === void 0 ? void 0 : _positionInfo3.tickUpper,
        chainId: (_positionInfo4 = positionInfo) === null || _positionInfo4 === void 0 ? void 0 : _positionInfo4.chainId,
        pricesInverted: priceInverted
    });
    const [baseCurrency, quoteCurrency] = (0,create_utils/* getInvertedTuple */.$2)([
        (_currency0Amount = currency0Amount) === null || _currency0Amount === void 0 ? void 0 : _currency0Amount.currency,
        (_currency1Amount = currency1Amount) === null || _currency1Amount === void 0 ? void 0 : _currency1Amount.currency
    ], priceInverted);
    const [selectedHistoryDuration, setSelectedHistoryDuration] = (0,react.useState)(types_and_hooks.HistoryDuration.Month);
    const [timePeriodDropdownOpen, setTimePeriodDropdownOpen] = (0,react.useState)(false);
    const [mainViewDropdownOpen, setMainViewDropdownOpen] = (0,react.useState)(false);
    const timePeriodOptions = (0,react.useMemo)(()=>{
        const options = [
            [
                types_and_hooks.HistoryDuration.Day,
                t("token.priceExplorer.timeRangeLabel.day"),
                t("token.priceExplorer.timeRangeLabel.day.verbose")
            ],
            [
                types_and_hooks.HistoryDuration.Week,
                t("token.priceExplorer.timeRangeLabel.week"),
                t("token.priceExplorer.timeRangeLabel.week.verbose")
            ],
            [
                types_and_hooks.HistoryDuration.Month,
                t("token.priceExplorer.timeRangeLabel.month"),
                t("token.priceExplorer.timeRangeLabel.month.verbose")
            ],
            [
                types_and_hooks.HistoryDuration.Year,
                t("token.priceExplorer.timeRangeLabel.year"),
                t("token.priceExplorer.timeRangeLabel.year.verbose")
            ],
            [
                types_and_hooks.HistoryDuration.Max,
                t("token.priceExplorer.timeRangeLabel.all")
            ]
        ].map((timePeriod)=>({
                value: timePeriod[0],
                display: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                    variant: "buttonLabel3",
                    children: timePeriod[1]
                }),
                verboseDisplay: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                    variant: "buttonLabel3",
                    children: timePeriod[2] ?? timePeriod[1]
                })
            }));
        return {
            options,
            selected: selectedHistoryDuration
        };
    }, [
        selectedHistoryDuration,
        t
    ]);
    const [mainView, setMainView] = (0,react.useState)("chart");
    const mainViewOptions = (0,react.useMemo)(()=>{
        return [
            {
                value: "chart",
                display: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                    variant: "buttonLabel3",
                    children: t("common.chart")
                })
            },
            {
                value: "nft",
                display: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                    variant: "buttonLabel3",
                    children: t("common.nft")
                })
            }
        ];
    }, [
        t
    ]);
    const { fullWidth: screenWidth } = (0,useDeviceDimensions_web/* useDeviceDimensions */.F)();
    const chartWidth = (0,react.useMemo)(()=>{
        if (screenWidth && screenWidth < breakpoints/* breakpoints */.AV.lg) {
            return screenWidth - 64;
        }
        if (screenWidth && screenWidth < breakpoints/* breakpoints */.AV.xxl) {
            return Math.min((screenWidth - 32) / 2, 620);
        }
        return 620;
    }, [
        screenWidth
    ]);
    if (positionLoading) {
        return /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* BodyWrapper */.ef, {
            "data-testid": testIDs.TestID.PositionPageLoading,
            children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(styled/* LoadingRows */.pr, {
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* LoadingRow */.PI, {}),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* LoadingRow */.PI, {}),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* LoadingRow */.PI, {}),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* LoadingRow */.PI, {}),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* LoadingRow */.PI, {}),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* LoadingRow */.PI, {}),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* LoadingRow */.PI, {}),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* LoadingRow */.PI, {}),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* LoadingRow */.PI, {}),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* LoadingRow */.PI, {}),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* LoadingRow */.PI, {})
                ]
            })
        });
    }
    if (!position || !positionInfo || !currency0Amount || !currency1Amount || !baseCurrency || !quoteCurrency) {
        return /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
            "data-testid": testIDs.TestID.PositionPageNotFound,
            className: PositionPage_cn,
            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(NotFound["default"], {
                title: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                    variant: "heading2",
                    children: t("position.notFound")
                }),
                subtitle: /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                    className: PositionPage_cn2,
                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                        color: "$neutral2",
                        variant: "heading3",
                        textAlign: "center",
                        children: t("position.notFound.description")
                    })
                }),
                actionButton: /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                    className: PositionPage_cn3,
                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                        width: "fit-content",
                        variant: "branded",
                        onPress: ()=>navigate("/positions"),
                        children: t("common.backToPositions")
                    })
                })
            })
        });
    }
    const hasFees = ((_feeValue0 = feeValue0) === null || _feeValue0 === void 0 ? void 0 : _feeValue0.greaterThan(0)) || ((_feeValue1 = feeValue1) === null || _feeValue1 === void 0 ? void 0 : _feeValue1.greaterThan(0)) || false;
    const isOwner = (0,addressesAreEquivalent/* addressesAreEquivalent */.K)(positionInfo.owner, (_account1 = account) === null || _account1 === void 0 ? void 0 : _account1.address);
    const showV4UnsupportedTooltip = (0,networkSupportsV4/* isV4UnsupportedChain */.X)(positionInfo.chainId);
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(Trace["default"], {
        logImpression: true,
        page: events.InterfacePageNameLocal.PositionDetails,
        properties: {
            pool_address: positionInfo.poolId,
            label: [
                currency0Amount.currency.symbol,
                currency1Amount.currency.symbol
            ].join("/"),
            type: positionInfo.version,
            fee_tier: typeof positionInfo.feeTier === "string" ? parseInt(positionInfo.feeTier) : positionInfo.feeTier,
            baseCurrencyId: (0,currencyId.currencyIdToAddress)((0,currencyId.currencyId)(currency0Amount.currency)),
            quoteCurrencyId: (0,currencyId.currencyIdToAddress)((0,currencyId.currencyId)(currency1Amount.currency))
        },
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(lib.Helmet, {
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)("title", {
                    children: t(`liquidityPool.positions.page.title`, {
                        quoteSymbol: currency1Amount.currency.symbol,
                        baseSymbol: currency0Amount.currency.symbol
                    })
                })
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsxs)(shared/* BodyWrapper */.ef, {
                mb: 100,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: PositionPage_cn4,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(BreadcrumbNav/* BreadcrumbNavContainer */.zG, {
                                "aria-label": "breadcrumb-nav",
                                children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(BreadcrumbNav/* BreadcrumbNavLink */.yY, {
                                    style: {
                                        gap: "8px"
                                    },
                                    to: "/positions",
                                    children: [
                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(arrow_left/* default */.Z, {
                                            size: 14
                                        }),
                                        " ",
                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                            i18nKey: "pool.positions.title"
                                        })
                                    ]
                                })
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                className: PositionPage_cn5,
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(LiquidityPositionInfo/* LiquidityPositionInfo */.U, {
                                        positionInfo: positionInfo,
                                        linkToPool: true,
                                        includeNetwork: true,
                                        includeLpIncentives: isLpIncentivesEnabled
                                    }),
                                    isOwner && /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                        className: PositionPage_cn6,
                                        children: [
                                            positionInfo.version === types_pb/* ProtocolVersion */.Qe.V3 && status !== types_pb/* PositionStatus */.H6.CLOSED && /*#__PURE__*/ (0,jsx_runtime.jsx)(Tooltip/* MouseoverTooltip */.ud, {
                                                text: t("pool.migrateLiquidityDisabledTooltip"),
                                                disabled: !showV4UnsupportedTooltip,
                                                style: media.sm ? {
                                                    width: "100%",
                                                    display: "block"
                                                } : {},
                                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                                                    size: "small",
                                                    emphasis: "secondary",
                                                    $sm: {
                                                        width: "100%"
                                                    },
                                                    fill: false,
                                                    isDisabled: showV4UnsupportedTooltip,
                                                    opacity: showV4UnsupportedTooltip ? 0.5 : 1,
                                                    onPress: ()=>{
                                                        var _chainInfo;
                                                        navigate(`/migrate/v3/${(_chainInfo = chainInfo) === null || _chainInfo === void 0 ? void 0 : _chainInfo.urlParam}/${tokenIdFromUrl}`);
                                                    },
                                                    children: t("pool.migrateToV4")
                                                })
                                            }),
                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                                                size: "small",
                                                emphasis: "secondary",
                                                $sm: {
                                                    width: "100%"
                                                },
                                                fill: false,
                                                onPress: ()=>{
                                                    dispatch((0,reducer/* setOpenModal */.i3)({
                                                        name: events.ModalName.AddLiquidity,
                                                        initialState: positionInfo
                                                    }));
                                                },
                                                children: t("common.addLiquidity")
                                            }),
                                            status !== types_pb/* PositionStatus */.H6.CLOSED && /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                                                size: "small",
                                                emphasis: "secondary",
                                                fill: false,
                                                $sm: {
                                                    width: "100%"
                                                },
                                                onPress: ()=>{
                                                    dispatch((0,reducer/* setOpenModal */.i3)({
                                                        name: events.ModalName.RemoveLiquidity,
                                                        initialState: positionInfo
                                                    }));
                                                },
                                                children: t("pool.removeLiquidity")
                                            }),
                                            hasFees && isOwner && /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                                                size: "small",
                                                maxWidth: "fit-content",
                                                fill: false,
                                                onPress: ()=>{
                                                    if (hasFees) {
                                                        dispatch((0,reducer/* setOpenModal */.i3)({
                                                            name: events.ModalName.ClaimFee,
                                                            initialState: positionInfo
                                                        }));
                                                    }
                                                },
                                                children: t("pool.collectFees")
                                            })
                                        ]
                                    })
                                ]
                            })
                        ]
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: PositionPage_cn7,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsxs)(Flex.Flex, {
                                gap: "$gap12",
                                width: chartWidth,
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                        className: PositionPage_cn8,
                                        children: [
                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(BaseQuoteFiatAmount/* BaseQuoteFiatAmount */.V, {
                                                price: priceInverted ? token1CurrentPrice : token0CurrentPrice,
                                                base: priceInverted ? currency1Amount.currency : currency0Amount.currency,
                                                quote: priceInverted ? currency0Amount.currency : currency1Amount.currency,
                                                variant: "heading3"
                                            }),
                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(TouchableArea.TouchableArea, {
                                                onPress: ()=>{
                                                    setPriceInverted((prev)=>!prev);
                                                },
                                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(ExchangeHorizontal, {
                                                    size: "$icon.16"
                                                })
                                            })
                                        ]
                                    }),
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
                                        animation: "fast",
                                        height: "auto",
                                        width: "100%",
                                        $lg: {
                                            width: "100%"
                                        },
                                        borderWidth: 0,
                                        borderColor: "$surface3",
                                        pb: "$padding12",
                                        children: mainView === "chart" ? /*#__PURE__*/ (0,jsx_runtime.jsx)(LiquidityPositionRangeChart/* WrappedLiquidityPositionRangeChart */.L3, {
                                            version: positionInfo.version,
                                            quoteCurrency: quoteCurrency,
                                            baseCurrency: baseCurrency,
                                            priceInverted: priceInverted,
                                            sdkCurrencies: {
                                                TOKEN0: currency0Amount.currency,
                                                TOKEN1: currency1Amount.currency
                                            },
                                            poolAddressOrId: positionInfo.poolId,
                                            chainId: positionInfo.chainId,
                                            tickSpacing: positionInfo.tickSpacing,
                                            feeTier: positionInfo.feeTier,
                                            hook: positionInfo.v4hook,
                                            positionStatus: status,
                                            priceOrdering: priceInverted ? {
                                                base: priceOrdering.quote,
                                                priceLower: (_priceOrdering_priceUpper = priceOrdering.priceUpper) === null || _priceOrdering_priceUpper === void 0 ? void 0 : _priceOrdering_priceUpper.invert(),
                                                priceUpper: (_priceOrdering_priceLower = priceOrdering.priceLower) === null || _priceOrdering_priceLower === void 0 ? void 0 : _priceOrdering_priceLower.invert()
                                            } : priceOrdering,
                                            duration: selectedHistoryDuration,
                                            width: chartWidth,
                                            height: 440,
                                            showXAxis: true,
                                            showYAxis: true,
                                            showLiquidityBars: true,
                                            showChartBorder: true,
                                            crosshairEnabled: false
                                        }) : /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                            className: PositionPage_cn9,
                                            children: "result" in metadata ? /*#__PURE__*/ (0,jsx_runtime.jsx)(PositionNFT, {
                                                image: metadata.result.image,
                                                height: 400
                                            }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* LoadingFullscreen */.tG, {
                                                style: {
                                                    borderRadius: 12,
                                                    backgroundColor: "transparent"
                                                }
                                            })
                                        })
                                    }),
                                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                        className: PositionPage_cn0,
                                        children: [
                                            index_web.isMobileWeb ? /*#__PURE__*/ (0,jsx_runtime.jsx)(DropdownSelector/* DropdownSelector */.u, {
                                                containerStyle: {
                                                    width: "auto"
                                                },
                                                menuLabel: /*#__PURE__*/ (0,jsx_runtime.jsxs)(Flex.Flex, {
                                                    borderRadius: "$rounded16",
                                                    backgroundColor: "transparent",
                                                    row: true,
                                                    centered: true,
                                                    p: "$padding8",
                                                    pl: "$padding12",
                                                    borderColor: "$surface3",
                                                    borderWidth: "$spacing1",
                                                    gap: "$gap6",
                                                    ...clickable/* ClickableTamaguiStyle */.G,
                                                    children: [
                                                        (_mainViewOptions_find = mainViewOptions.find((p)=>p.value === mainView)) === null || _mainViewOptions_find === void 0 ? void 0 : _mainViewOptions_find.display,
                                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(RotatableChevron.RotatableChevron, {
                                                            direction: "down",
                                                            height: 16,
                                                            width: 16,
                                                            color: "$neutral2"
                                                        })
                                                    ]
                                                }),
                                                buttonStyle: {
                                                    borderWidth: 0,
                                                    p: 0
                                                },
                                                dropdownStyle: {
                                                    width: 160
                                                },
                                                hideChevron: true,
                                                isOpen: mainViewDropdownOpen,
                                                toggleOpen: ()=>{
                                                    setMainViewDropdownOpen((prev)=>!prev);
                                                },
                                                children: mainViewOptions.map((p)=>/*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                                        onClick: ()=>{
                                                            setMainView(p.value);
                                                        },
                                                        className: PositionPage_cn1,
                                                        children: p.display
                                                    }, p.value))
                                            }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(SegmentedControl/* SegmentedControl */.s, {
                                                options: mainViewOptions,
                                                selectedOption: mainView,
                                                onSelectOption: (option)=>{
                                                    setMainView(option);
                                                }
                                            }),
                                            mainView === "chart" && (index_web.isMobileWeb ? /*#__PURE__*/ (0,jsx_runtime.jsx)(DropdownSelector/* DropdownSelector */.u, {
                                                containerStyle: {
                                                    width: "auto"
                                                },
                                                menuLabel: /*#__PURE__*/ (0,jsx_runtime.jsxs)(Flex.Flex, {
                                                    borderRadius: "$rounded16",
                                                    backgroundColor: "transparent",
                                                    row: true,
                                                    centered: true,
                                                    p: "$padding8",
                                                    pl: "$padding12",
                                                    borderColor: "$surface3",
                                                    borderWidth: "$spacing1",
                                                    gap: "$gap6",
                                                    ...clickable/* ClickableTamaguiStyle */.G,
                                                    children: [
                                                        (_timePeriodOptions_options_find = timePeriodOptions.options.find((p)=>p.value === timePeriodOptions.selected)) === null || _timePeriodOptions_options_find === void 0 ? void 0 : _timePeriodOptions_options_find.display,
                                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(RotatableChevron.RotatableChevron, {
                                                            direction: "down",
                                                            height: 16,
                                                            width: 16,
                                                            color: "$neutral2"
                                                        })
                                                    ]
                                                }),
                                                buttonStyle: {
                                                    borderWidth: 0,
                                                    p: 0
                                                },
                                                dropdownStyle: {
                                                    width: 160,
                                                    left: 0
                                                },
                                                hideChevron: true,
                                                isOpen: timePeriodDropdownOpen,
                                                toggleOpen: ()=>{
                                                    setTimePeriodDropdownOpen((prev)=>!prev);
                                                },
                                                children: timePeriodOptions.options.map((p)=>/*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                                        onClick: ()=>{
                                                            setSelectedHistoryDuration(p.value);
                                                        },
                                                        className: PositionPage_cn1,
                                                        children: p.verboseDisplay
                                                    }, p.value))
                                            }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(SegmentedControl/* SegmentedControl */.s, {
                                                options: timePeriodOptions.options,
                                                selectedOption: timePeriodOptions.selected,
                                                onSelectOption: (option)=>{
                                                    setSelectedHistoryDuration(option);
                                                }
                                            }))
                                        ]
                                    }),
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                        className: PositionPage_cn10,
                                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(PriceRangeSection, {
                                            maxPrice: maxPrice,
                                            minPrice: minPrice,
                                            tokenASymbol: tokenASymbol,
                                            tokenBSymbol: tokenBSymbol,
                                            isFullRange: isFullRange,
                                            token0CurrentPrice: token0CurrentPrice,
                                            token1CurrentPrice: token1CurrentPrice,
                                            priceInverted: priceInverted,
                                            setPriceInverted: setPriceInverted
                                        })
                                    })
                                ]
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                className: PositionPage_cn11,
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(PositionSection, {
                                        position: position,
                                        currency0Amount: currency0Amount,
                                        currency1Amount: currency1Amount,
                                        fiatValue0: fiatValue0,
                                        fiatValue1: fiatValue1
                                    }),
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(EarningsSection, {
                                        positionInfo: positionInfo,
                                        currency0Amount: currency0Amount,
                                        currency1Amount: currency1Amount,
                                        fiatValue0: fiatValue0,
                                        fiatValue1: fiatValue1,
                                        fiatFeeValue0: fiatFeeValue0,
                                        fiatFeeValue1: fiatFeeValue1,
                                        feeValue0: feeValue0,
                                        feeValue1: feeValue1
                                    }),
                                    isLpIncentivesEnabled && ((_positionInfo5 = positionInfo) === null || _positionInfo5 === void 0 ? void 0 : _positionInfo5.version) === types_pb/* ProtocolVersion */.Qe.V4 && Boolean(positionInfo.boostedApr) && /*#__PURE__*/ (0,jsx_runtime.jsx)(APRSection, {
                                        poolApr: positionInfo.apr,
                                        lpIncentiveRewardApr: positionInfo.boostedApr,
                                        totalApr: positionInfo.totalApr
                                    })
                                ]
                            })
                        ]
                    })
                ]
            })
        ]
    });
}
const SectionContainer = ({ children })=>{
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
        p: "$spacing20",
        backgroundColor: "$surface2",
        width: 380,
        $lg: {
            width: "100%"
        },
        borderRadius: "$rounded16",
        gap: "$spacing24",
        "$platform-web": {
            height: "min-content"
        },
        children: children
    });
};
const PositionSection = ({ position, currency0Amount, currency1Amount, fiatValue0, fiatValue1 })=>{
    var _currencyInfo0, _currencyInfo01, _currencyInfo1, _currencyInfo11, _fiatValue0;
    const { formatCurrencyAmount } = (0,formatNumbers/* useFormatter */.Gb)();
    const { t } = (0,es.useTranslation)();
    const colors = (0,useSporeColors.useSporeColors)();
    const currencyInfo0 = (0,Tokens/* useCurrencyInfo */.J3)(currency0Amount.currency);
    const currencyInfo1 = (0,Tokens/* useCurrencyInfo */.J3)(currency1Amount.currency);
    const token0Color = (0,useColor/* useSrcColor */.HX)(((_currencyInfo0 = currencyInfo0) === null || _currencyInfo0 === void 0 ? void 0 : _currencyInfo0.logoUrl) ?? void 0, (_currencyInfo01 = currencyInfo0) === null || _currencyInfo01 === void 0 ? void 0 : _currencyInfo01.currency.name, colors.surface2.val).tokenColor;
    const token1Color = (0,useColor/* useSrcColor */.HX)(((_currencyInfo1 = currencyInfo1) === null || _currencyInfo1 === void 0 ? void 0 : _currencyInfo1.logoUrl) ?? void 0, (_currencyInfo11 = currencyInfo1) === null || _currencyInfo11 === void 0 ? void 0 : _currencyInfo11.currency.name, colors.surface2.val).tokenColor;
    const totalFiatValue = (_fiatValue0 = fiatValue0) === null || _fiatValue0 === void 0 ? void 0 : _fiatValue0.add(fiatValue1 ?? src.CurrencyAmount.fromRawAmount(fiatValue0.currency, 0));
    const bars = (0,react.useMemo)(()=>{
        var _totalFiatValue, _totalFiatValue1;
        const percent0 = ((_totalFiatValue = totalFiatValue) === null || _totalFiatValue === void 0 ? void 0 : _totalFiatValue.greaterThan(0)) && fiatValue0 ? new src.Percent(fiatValue0.quotient, totalFiatValue.quotient) : void 0;
        const percent1 = ((_totalFiatValue1 = totalFiatValue) === null || _totalFiatValue1 === void 0 ? void 0 : _totalFiatValue1.greaterThan(0)) && fiatValue1 ? new src.Percent(fiatValue1.quotient, totalFiatValue.quotient) : void 0;
        if (!percent0 || !percent1 || !token0Color || !token1Color || !currencyInfo0 || !currencyInfo1) {
            return [];
        }
        return [
            {
                value: percent0,
                color: token0Color,
                currencyInfo: currencyInfo0
            },
            {
                value: percent1,
                color: token1Color,
                currencyInfo: currencyInfo1
            }
        ];
    }, [
        currencyInfo0,
        currencyInfo1,
        fiatValue0,
        fiatValue1,
        token0Color,
        token1Color,
        totalFiatValue
    ]);
    const rows = (0,react.useMemo)(()=>{
        if (!currencyInfo0 || !currencyInfo1) {
            return [];
        }
        return [
            {
                currencyInfo: currencyInfo0,
                currencyAmount: currency0Amount,
                fiatValue: fiatValue0
            },
            {
                currencyInfo: currencyInfo1,
                currencyAmount: currency1Amount,
                fiatValue: fiatValue1
            }
        ];
    }, [
        currencyInfo0,
        currencyInfo1,
        currency0Amount,
        currency1Amount,
        fiatValue0,
        fiatValue1
    ]);
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(SectionContainer, {
        children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
            className: _cn12,
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                    color: "$neutral2",
                    variant: "body2",
                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                        i18nKey: "pool.position"
                    })
                }),
                position.status === types_pb/* PositionStatus */.H6.CLOSED ? /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                    variant: "heading2",
                    $lg: {
                        variant: "heading3"
                    },
                    children: formatCurrencyAmount({
                        amount: src.CurrencyAmount.fromRawAmount(currency0Amount.currency, 0),
                        type: formatNumbers/* NumberType */.sw.FiatTokenPrice
                    })
                }) : /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                            variant: "heading2",
                            mb: "$spacing12",
                            children: fiatValue0 && fiatValue1 ? formatCurrencyAmount({
                                amount: fiatValue0.add(fiatValue1),
                                type: formatNumbers/* NumberType */.sw.FiatTokenPrice
                            }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(Tooltip/* MouseoverTooltip */.ud, {
                                text: t("pool.positions.usdValueUnavailable.tooltip"),
                                placement: "right",
                                children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                    className: _cn13,
                                    children: [
                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                            variant: "body1",
                                            color: "$neutral2",
                                            children: t("pool.positions.usdValueUnavailable")
                                        }),
                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(InfoCircleFilled.InfoCircleFilled, {
                                            color: "$neutral2",
                                            size: "$icon.16"
                                        })
                                    ]
                                })
                            })
                        }),
                        bars.length > 0 && /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                            className: _cn14,
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(LiquidityPositionStackedBars, {
                                bars: bars
                            })
                        }),
                        rows.length > 0 && /*#__PURE__*/ (0,jsx_runtime.jsx)(LiquidityPositionAmountRows, {
                            rows: rows
                        })
                    ]
                })
            ]
        })
    });
};
const APRSection = ({ poolApr, lpIncentiveRewardApr, totalApr })=>{
    const { address, chainId, symbol } = constants.LP_INCENTIVES_REWARD_TOKEN;
    const currencyInfo = (0,Tokens/* useCurrencyInfo */.J3)(address, chainId);
    const { t } = (0,es.useTranslation)();
    const { formatPercent } = (0,LocalizationContext.useLocalizationContext)();
    const displayPoolApr = poolApr ? formatPercent(poolApr) : "-";
    const displayRewardApr = lpIncentiveRewardApr ? formatPercent(lpIncentiveRewardApr) : "-";
    const displayTotalApr = totalApr ? formatPercent(totalApr) : "-";
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(SectionContainer, {
        children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
            className: _cn15,
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                    color: "$neutral2",
                    variant: "body2",
                    children: t("pool.totalAPR")
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                    color: "$neutral1",
                    variant: "heading2",
                    pb: "$spacing4",
                    children: displayTotalApr
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                    className: _cn16,
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                            color: "$neutral2",
                            variant: "body3",
                            children: t("pool.aprText")
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                            color: "$neutral1",
                            variant: "body3",
                            children: displayPoolApr
                        })
                    ]
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                    className: _cn16,
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                            color: "$neutral2",
                            variant: "body3",
                            children: t("pool.rewardAPR")
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                            className: _cn17,
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(CurrencyLogo.CurrencyLogo, {
                                    currencyInfo: currencyInfo,
                                    size: 16
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsxs)(Text.Text, {
                                    color: "$accent1",
                                    variant: "body3",
                                    children: [
                                        displayRewardApr,
                                        " ",
                                        symbol
                                    ]
                                })
                            ]
                        })
                    ]
                })
            ]
        })
    });
};
const EarningsSection = ({ positionInfo, currency0Amount, currency1Amount, fiatFeeValue0, fiatFeeValue1, feeValue0, feeValue1 })=>{
    var _currencyInfo0, _currencyInfo01, _currencyInfo1, _currencyInfo11, _rewardCurrencyInfo, _rewardCurrencyInfo1;
    const { formatCurrencyAmount } = (0,formatNumbers/* useFormatter */.Gb)();
    const { t } = (0,es.useTranslation)();
    const colors = (0,useSporeColors.useSporeColors)();
    const isLpIncentivesEnabled = (0,gating_hooks.useFeatureFlag)(flags.FeatureFlags.LpIncentives);
    const { uniLpRewardsCurrencyAmount, uniLpRewardsFiatValue, totalEarningsFiatValue, hasRewards, hasFees } = (0,useLpIncentivesFormattedEarnings/* useLpIncentivesFormattedEarnings */.F)({
        liquidityPosition: positionInfo,
        fiatFeeValue0,
        fiatFeeValue1
    });
    const [currencyInfo0, currencyInfo1, rewardCurrencyInfo] = (0,useCurrencyInfo.useCurrencyInfos)([
        (0,currencyId.currencyId)(currency0Amount.currency),
        (0,currencyId.currencyId)(currency1Amount.currency),
        (0,currencyId.buildCurrencyId)(types.UniverseChainId.Mainnet, constants.LP_INCENTIVES_REWARD_TOKEN.address)
    ]);
    const token0Color = (0,useColor/* useSrcColor */.HX)(((_currencyInfo0 = currencyInfo0) === null || _currencyInfo0 === void 0 ? void 0 : _currencyInfo0.logoUrl) ?? void 0, (_currencyInfo01 = currencyInfo0) === null || _currencyInfo01 === void 0 ? void 0 : _currencyInfo01.currency.name, colors.surface2.val).tokenColor;
    const token1Color = (0,useColor/* useSrcColor */.HX)(((_currencyInfo1 = currencyInfo1) === null || _currencyInfo1 === void 0 ? void 0 : _currencyInfo1.logoUrl) ?? void 0, (_currencyInfo11 = currencyInfo1) === null || _currencyInfo11 === void 0 ? void 0 : _currencyInfo11.currency.name, colors.surface2.val).tokenColor;
    const rewardTokenColor = (0,useColor/* useSrcColor */.HX)(((_rewardCurrencyInfo = rewardCurrencyInfo) === null || _rewardCurrencyInfo === void 0 ? void 0 : _rewardCurrencyInfo.logoUrl) ?? void 0, (_rewardCurrencyInfo1 = rewardCurrencyInfo) === null || _rewardCurrencyInfo1 === void 0 ? void 0 : _rewardCurrencyInfo1.currency.name, colors.surface2.val).tokenColor;
    const bars = (0,react.useMemo)(()=>{
        var _totalEarningsFiatValue, _totalEarningsFiatValue1, _uniLpRewardsFiatValue, _totalEarningsFiatValue2;
        const percent0 = ((_totalEarningsFiatValue = totalEarningsFiatValue) === null || _totalEarningsFiatValue === void 0 ? void 0 : _totalEarningsFiatValue.greaterThan(0)) && fiatFeeValue0 ? new src.Percent(fiatFeeValue0.quotient, totalEarningsFiatValue.quotient) : void 0;
        const percent1 = ((_totalEarningsFiatValue1 = totalEarningsFiatValue) === null || _totalEarningsFiatValue1 === void 0 ? void 0 : _totalEarningsFiatValue1.greaterThan(0)) && fiatFeeValue1 ? new src.Percent(fiatFeeValue1.quotient, totalEarningsFiatValue.quotient) : void 0;
        if (!percent0 || !percent1 || !token0Color || !token1Color || !currencyInfo0 || !currencyInfo1) {
            return [];
        }
        const rewards = isLpIncentivesEnabled && rewardTokenColor && ((_uniLpRewardsFiatValue = uniLpRewardsFiatValue) === null || _uniLpRewardsFiatValue === void 0 ? void 0 : _uniLpRewardsFiatValue.greaterThan(0)) && ((_totalEarningsFiatValue2 = totalEarningsFiatValue) === null || _totalEarningsFiatValue2 === void 0 ? void 0 : _totalEarningsFiatValue2.greaterThan(0)) && hasRewards ? [
            {
                value: new src.Percent(uniLpRewardsFiatValue.quotient, totalEarningsFiatValue.quotient),
                color: rewardTokenColor,
                currencyInfo: rewardCurrencyInfo
            }
        ] : [];
        return [
            {
                value: percent0,
                color: token0Color,
                currencyInfo: currencyInfo0
            },
            {
                value: percent1,
                color: token1Color,
                currencyInfo: currencyInfo1
            },
            ...rewards
        ];
    }, [
        totalEarningsFiatValue,
        fiatFeeValue0,
        fiatFeeValue1,
        token0Color,
        token1Color,
        currencyInfo0,
        currencyInfo1,
        isLpIncentivesEnabled,
        rewardTokenColor,
        uniLpRewardsFiatValue,
        hasRewards,
        rewardCurrencyInfo
    ]);
    const feeRows = (0,react.useMemo)(()=>{
        if (!currencyInfo0 || !currencyInfo1 || !feeValue0 || !feeValue1) {
            return [];
        }
        return [
            {
                currencyInfo: currencyInfo0,
                currencyAmount: feeValue0,
                fiatValue: fiatFeeValue0
            },
            {
                currencyInfo: currencyInfo1,
                currencyAmount: feeValue1,
                fiatValue: fiatFeeValue1
            }
        ];
    }, [
        currencyInfo0,
        currencyInfo1,
        feeValue0,
        feeValue1,
        fiatFeeValue0,
        fiatFeeValue1
    ]);
    const rewardRows = (0,react.useMemo)(()=>{
        if (!isLpIncentivesEnabled || !rewardCurrencyInfo || !hasRewards) {
            return [];
        }
        return [
            {
                currencyInfo: rewardCurrencyInfo,
                currencyAmount: uniLpRewardsCurrencyAmount || src.CurrencyAmount.fromRawAmount(rewardCurrencyInfo.currency, 0),
                fiatValue: uniLpRewardsFiatValue
            }
        ];
    }, [
        isLpIncentivesEnabled,
        rewardCurrencyInfo,
        uniLpRewardsCurrencyAmount,
        uniLpRewardsFiatValue,
        hasRewards
    ]);
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(SectionContainer, {
        children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
            className: _cn12,
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                    color: "$neutral2",
                    variant: "body2",
                    children: isLpIncentivesEnabled && hasRewards ? t("pool.earnings") : t("common.feesEarned")
                }),
                positionInfo.status === types_pb/* PositionStatus */.H6.CLOSED ? /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                    variant: "heading2",
                    children: formatCurrencyAmount({
                        amount: src.CurrencyAmount.fromRawAmount(currency0Amount.currency, 0),
                        type: formatNumbers/* NumberType */.sw.FiatRewards
                    })
                }) : /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                            variant: "heading2",
                            mb: "$spacing12",
                            children: totalEarningsFiatValue ? formatCurrencyAmount({
                                amount: totalEarningsFiatValue,
                                type: formatNumbers/* NumberType */.sw.FiatRewards
                            }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(Tooltip/* MouseoverTooltip */.ud, {
                                text: t("pool.positions.usdValueUnavailable.tooltip"),
                                placement: "right",
                                children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                    className: _cn13,
                                    children: [
                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                            variant: "body1",
                                            color: "$neutral2",
                                            children: t("pool.positions.usdValueUnavailable")
                                        }),
                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(InfoCircleFilled.InfoCircleFilled, {
                                            color: "$neutral2",
                                            size: "$icon.16"
                                        })
                                    ]
                                })
                            })
                        }),
                        bars.length > 0 && /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                            className: _cn14,
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(LiquidityPositionStackedBars, {
                                bars: bars
                            })
                        }),
                        isLpIncentivesEnabled ? /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
                            children: [
                                hasRewards && rewardRows.length > 0 && /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
                                    children: [
                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                            color: "$neutral2",
                                            variant: "body2",
                                            mb: "$spacing12",
                                            children: t("pool.rewards")
                                        }),
                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(LiquidityPositionAmountRows, {
                                            rows: rewardRows
                                        })
                                    ]
                                }),
                                hasFees && feeRows.length > 0 && /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
                                    children: [
                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                            color: "$neutral2",
                                            variant: "body2",
                                            mb: "$spacing12",
                                            mt: hasRewards ? "$spacing24" : "$none",
                                            children: t("common.fees")
                                        }),
                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(LiquidityPositionAmountRows, {
                                            rows: feeRows
                                        })
                                    ]
                                })
                            ]
                        }) : feeRows.length > 0 && /*#__PURE__*/ (0,jsx_runtime.jsx)(LiquidityPositionAmountRows, {
                            rows: feeRows
                        }),
                        (!totalEarningsFiatValue || totalEarningsFiatValue.equalTo(0)) && /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                            variant: "body3",
                            color: "$neutral3",
                            children: t("pool.earnings.empty")
                        })
                    ]
                })
            ]
        })
    });
};
const PriceDisplay = ({ labelText, price, tokenASymbol, tokenBSymbol, setPriceInverted })=>{
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
        className: _cn18,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                variant: "subheading2",
                color: "$neutral2",
                children: labelText
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                variant: "subheading1",
                children: price
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
                group: true,
                row: true,
                children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                    className: PositionPage_cn8,
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsxs)(Text.Text, {
                            variant: "body4",
                            color: "$neutral2",
                            children: [
                                tokenASymbol,
                                " = 1 ",
                                tokenBSymbol
                            ]
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(TouchableArea.TouchableArea, {
                            "$group-hover": {
                                opacity: 1
                            },
                            opacity: 0,
                            onPress: ()=>{
                                setPriceInverted((prev)=>!prev);
                            },
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(ExchangeHorizontal, {
                                color: "$neutral2",
                                size: "$icon.16"
                            })
                        })
                    ]
                })
            })
        ]
    });
};
const PriceRangeSection = ({ maxPrice, minPrice, tokenASymbol, tokenBSymbol, token0CurrentPrice, token1CurrentPrice, isFullRange, priceInverted, setPriceInverted })=>{
    const { t } = (0,es.useTranslation)();
    const { formatPrice } = (0,formatNumbers/* useFormatter */.Gb)();
    const formattedMarketPrice = (0,react.useMemo)(()=>{
        return formatPrice({
            price: priceInverted ? token1CurrentPrice : token0CurrentPrice,
            type: formatNumbers/* NumberType */.sw.TokenTx
        });
    }, [
        priceInverted,
        token0CurrentPrice,
        token1CurrentPrice,
        formatPrice
    ]);
    if (isFullRange) {
        return null;
    }
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
        className: _cn19,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                variant: "heading3",
                color: "$neutral1",
                children: "Price Range"
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: _cn16,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(PriceDisplay, {
                        labelText: t("pool.minPrice"),
                        price: minPrice,
                        tokenASymbol: tokenASymbol,
                        tokenBSymbol: tokenBSymbol,
                        setPriceInverted: setPriceInverted
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(PriceDisplay, {
                        labelText: t("pool.maxPrice"),
                        price: maxPrice,
                        tokenASymbol: tokenASymbol,
                        tokenBSymbol: tokenBSymbol,
                        setPriceInverted: setPriceInverted
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(PriceDisplay, {
                        labelText: t("common.marketPrice"),
                        price: formattedMarketPrice,
                        tokenASymbol: tokenASymbol,
                        tokenBSymbol: tokenBSymbol,
                        setPriceInverted: setPriceInverted
                    })
                ]
            })
        ]
    });
};
__webpack_require__(40965);


/***/ }),

/***/ 695055:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   V: () => (/* binding */ BaseQuoteFiatAmount)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var lib_utils_tryParseCurrencyAmount__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(678225);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(820503);
/* harmony import */ var uniswap_src_features_transactions_hooks_useUSDCPrice__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(826003);
/* harmony import */ var utils_formatNumbers__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(518462);






function BaseQuoteFiatAmount({ price, base, quote, variant }) {
    var _price, _price1, _quote, _base;
    const { formatCurrencyAmount, formatPrice } = (0,utils_formatNumbers__WEBPACK_IMPORTED_MODULE_1__/* .useFormatter */ .Gb)();
    const quoteCurrencyAmount = (0,lib_utils_tryParseCurrencyAmount__WEBPACK_IMPORTED_MODULE_2__/* ["default"] */ .Z)((_price = price) === null || _price === void 0 ? void 0 : _price.toFixed(), (_price1 = price) === null || _price1 === void 0 ? void 0 : _price1.quoteCurrency);
    const usdPrice = (0,uniswap_src_features_transactions_hooks_useUSDCPrice__WEBPACK_IMPORTED_MODULE_3__.useUSDCValue)(quoteCurrencyAmount);
    if (!price || !base || !quote) {
        return null;
    }
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.Fragment, {
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(ui_src__WEBPACK_IMPORTED_MODULE_4__.Text, {
                variant: variant ?? "body3",
                color: "$neutral1",
                children: [
                    formatPrice({
                        price,
                        type: utils_formatNumbers__WEBPACK_IMPORTED_MODULE_1__/* .NumberType */ .sw.TokenTx
                    }),
                    " ",
                    (_quote = quote) === null || _quote === void 0 ? void 0 : _quote.symbol,
                    " = 1 ",
                    (_base = base) === null || _base === void 0 ? void 0 : _base.symbol
                ]
            }),
            usdPrice != null ? /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.Fragment, {
                children: [
                    " ",
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(ui_src__WEBPACK_IMPORTED_MODULE_4__.Text, {
                        variant: variant ?? "body3",
                        color: "$neutral2",
                        children: [
                            "(",
                            formatCurrencyAmount({
                                amount: usdPrice,
                                type: utils_formatNumbers__WEBPACK_IMPORTED_MODULE_1__/* .NumberType */ .sw.FiatTokenPrice
                            }),
                            ")"
                        ]
                    })
                ]
            }) : null
        ]
    });
}


/***/ }),

/***/ 214787:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   K: () => (/* binding */ addressesAreEquivalent)
/* harmony export */ });

function addressesAreEquivalent(a, b) {
    if (!a || !b) {
        return false;
    }
    return a === b || a.toLowerCase() === b.toLowerCase();
}


/***/ }),

/***/ 229616:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {


// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  m: () => (/* binding */ useGetPositionQuery)
});

// EXTERNAL MODULE: ../../node_modules/@connectrpc/connect-query/dist/esm/use-query.js
var use_query = __webpack_require__(40622);
// EXTERNAL MODULE: ../../node_modules/@tanstack/react-query/build/modern/useQuery.js
var useQuery = __webpack_require__(493014);
// EXTERNAL MODULE: ../../node_modules/@uniswap/client-pools/dist/pools/v1/api-PoolsService_connectquery.js
var api_PoolsService_connectquery = __webpack_require__(785394);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/rest/base.ts
var base = __webpack_require__(331571);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/rest/fixtures/connectRestPoolsFixtureWire.ts
var connectRestPoolsFixtureWire = __webpack_require__(987169);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/rest/fixtures/fetchConnectRestPoolsFixture.ts
var fetchConnectRestPoolsFixture = __webpack_require__(491909);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/rest/restFixtureBranch.ts + 1 modules
var restFixtureBranch = __webpack_require__(602114);
// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/rest/restE2eTrace.ts
var restE2eTrace = __webpack_require__(549138);
// EXTERNAL MODULE: ../../packages/utilities/src/e2e/restForensics.ts
var restForensics = __webpack_require__(767326);
// EXTERNAL MODULE: ../../packages/utilities/src/environment/env.web.ts
var env_web = __webpack_require__(194490);
;// CONCATENATED MODULE: ../../packages/uniswap/src/data/rest/useGetPositionE2eTrace.ts





function requestKey(input) {
    var _input, _input1, _input2, _input3, _input4;
    return [
        ((_input = input) === null || _input === void 0 ? void 0 : _input.owner) ?? "",
        ((_input1 = input) === null || _input1 === void 0 ? void 0 : _input1.chainId) ?? "",
        ((_input2 = input) === null || _input2 === void 0 ? void 0 : _input2.protocolVersion) ?? "",
        ((_input3 = input) === null || _input3 === void 0 ? void 0 : _input3.tokenId) ?? "",
        ((_input4 = input) === null || _input4 === void 0 ? void 0 : _input4.pairAddress) ?? ""
    ].join("|");
}
function requestContext(input, branch) {
    var _input, _input1, _input2, _input3, _input4;
    return (0,restForensics/* buildRestGetPositionRequestE2eContext */.yT)({
        owner: typeof ((_input = input) === null || _input === void 0 ? void 0 : _input.owner) === "string" ? input.owner : void 0,
        chainId: typeof ((_input1 = input) === null || _input1 === void 0 ? void 0 : _input1.chainId) === "number" ? input.chainId : void 0,
        protocolVersion: (_input2 = input) === null || _input2 === void 0 ? void 0 : _input2.protocolVersion,
        tokenId: typeof ((_input3 = input) === null || _input3 === void 0 ? void 0 : _input3.tokenId) === "string" ? input.tokenId : void 0,
        pairAddress: typeof ((_input4 = input) === null || _input4 === void 0 ? void 0 : _input4.pairAddress) === "string" ? input.pairAddress : void 0,
        branch
    });
}
function positionResultFields(data) {
    var _data_position, _data;
    const nested = (_data = data) === null || _data === void 0 ? void 0 : (_data_position = _data.position) === null || _data_position === void 0 ? void 0 : _data_position.position;
    if (!nested || nested.case === void 0) {
        return {
            hasPosition: false
        };
    }
    if (nested.case === "v4Position") {
        var _pool, _pool1, _pool2, _pool3;
        const pool = nested.value.poolPosition;
        return {
            hasPosition: true,
            ...((_pool = pool) === null || _pool === void 0 ? void 0 : _pool.tokenId) ? {
                positionTokenId: pool.tokenId
            } : {},
            ...((_pool1 = pool) === null || _pool1 === void 0 ? void 0 : _pool1.feeTier) ? {
                feeTier: pool.feeTier
            } : {},
            ...((_pool2 = pool) === null || _pool2 === void 0 ? void 0 : _pool2.tickSpacing) ? {
                tickSpacing: pool.tickSpacing
            } : {},
            ...((_pool3 = pool) === null || _pool3 === void 0 ? void 0 : _pool3.liquidity) ? {
                liquidity: pool.liquidity
            } : {}
        };
    }
    if (nested.case === "v3Position") {
        const pool = nested.value;
        return {
            hasPosition: true,
            ...pool.tokenId ? {
                positionTokenId: pool.tokenId
            } : {},
            ...pool.feeTier ? {
                feeTier: pool.feeTier
            } : {},
            ...pool.tickSpacing ? {
                tickSpacing: pool.tickSpacing
            } : {},
            ...pool.liquidity ? {
                liquidity: pool.liquidity
            } : {}
        };
    }
    return {
        hasPosition: true
    };
}
function emitGetPositionStarted(baseContext) {
    (0,restE2eTrace/* recordRestE2eDiagnostic */.Qm)("rest.getPosition.started", baseContext);
    (0,restE2eTrace/* recordRestE2eTraceIssue */.XC)({
        severity: "warn",
        code: restForensics/* RestE2eIssueCode */.QM.GetPositionStarted,
        message: "GetPosition request started",
        context: baseContext
    });
}
function emitGetPositionFailed(input, branch, latencyMs, error) {
    var _input, _input1, _input2, _input3, _input4;
    const context = (0,restForensics/* buildRestGetPositionResultE2eContext */.ZX)({
        owner: typeof ((_input = input) === null || _input === void 0 ? void 0 : _input.owner) === "string" ? input.owner : void 0,
        chainId: typeof ((_input1 = input) === null || _input1 === void 0 ? void 0 : _input1.chainId) === "number" ? input.chainId : void 0,
        protocolVersion: (_input2 = input) === null || _input2 === void 0 ? void 0 : _input2.protocolVersion,
        tokenId: typeof ((_input3 = input) === null || _input3 === void 0 ? void 0 : _input3.tokenId) === "string" ? input.tokenId : void 0,
        pairAddress: typeof ((_input4 = input) === null || _input4 === void 0 ? void 0 : _input4.pairAddress) === "string" ? input.pairAddress : void 0,
        branch,
        hasPosition: false,
        latencyMs,
        errorMessage: error instanceof Error ? error.message : String(error)
    });
    (0,restE2eTrace/* recordRestE2eDiagnostic */.Qm)("rest.getPosition.failed", context);
    (0,restE2eTrace/* recordRestE2eTraceIssue */.XC)({
        severity: "error",
        code: restForensics/* RestE2eIssueCode */.QM.GetPositionFailed,
        message: "GetPosition request failed",
        context
    });
    (0,restE2eTrace/* recordRestE2eTraceSpan */.wo)({
        name: "GetPosition failed",
        op: "rest.get_position",
        durationMs: latencyMs ?? 0,
        data: context
    });
}
function emitGetPositionSuccess(input, branch, latencyMs, data) {
    var _input, _input1, _input2, _input3, _input4;
    const fields = positionResultFields(data);
    const context = (0,restForensics/* buildRestGetPositionResultE2eContext */.ZX)({
        owner: typeof ((_input = input) === null || _input === void 0 ? void 0 : _input.owner) === "string" ? input.owner : void 0,
        chainId: typeof ((_input1 = input) === null || _input1 === void 0 ? void 0 : _input1.chainId) === "number" ? input.chainId : void 0,
        protocolVersion: (_input2 = input) === null || _input2 === void 0 ? void 0 : _input2.protocolVersion,
        tokenId: typeof ((_input3 = input) === null || _input3 === void 0 ? void 0 : _input3.tokenId) === "string" ? input.tokenId : void 0,
        pairAddress: typeof ((_input4 = input) === null || _input4 === void 0 ? void 0 : _input4.pairAddress) === "string" ? input.pairAddress : void 0,
        branch,
        hasPosition: fields.hasPosition,
        positionTokenId: fields.positionTokenId,
        feeTier: fields.feeTier,
        tickSpacing: fields.tickSpacing,
        liquidity: fields.liquidity,
        latencyMs
    });
    if (!fields.hasPosition) {
        (0,restE2eTrace/* recordRestE2eDiagnostic */.Qm)("rest.getPosition.empty", context);
        (0,restE2eTrace/* recordRestE2eTraceIssue */.XC)({
            severity: "warn",
            code: restForensics/* RestE2eIssueCode */.QM.GetPositionEmpty,
            message: "GetPosition returned no position payload",
            context
        });
    } else {
        (0,restE2eTrace/* recordRestE2eDiagnostic */.Qm)("rest.getPosition.completed", context);
        (0,restE2eTrace/* recordRestE2eTraceIssue */.XC)({
            severity: "warn",
            code: restForensics/* RestE2eIssueCode */.QM.GetPositionCompleted,
            message: fields.positionTokenId ? `GetPosition returned tokenId=${fields.positionTokenId}` : "GetPosition returned position",
            context
        });
    }
    (0,restE2eTrace/* recordRestE2eTraceSpan */.wo)({
        name: "GetPosition",
        op: "rest.get_position",
        durationMs: latencyMs ?? 0,
        data: context
    });
}
function useGetPositionE2eTrace(params) {
    const { input, branch, enabled, query } = params;
    const startedAtRef = (0,react.useRef)(null);
    const lastPhaseKeyRef = (0,react.useRef)("");
    (0,react.useEffect)(()=>{
        if (!(0,env_web.isPlaywrightEnv)() || !enabled) {
            return;
        }
        const key = requestKey(input);
        const baseContext = requestContext(input, branch);
        if (query.isFetching) {
            const phaseKey2 = `${key}|started`;
            if (lastPhaseKeyRef.current !== phaseKey2) {
                lastPhaseKeyRef.current = phaseKey2;
                startedAtRef.current = Date.now();
                emitGetPositionStarted(baseContext);
            }
            return;
        }
        const latencyMs = startedAtRef.current !== null ? Date.now() - startedAtRef.current : void 0;
        if (query.isError) {
            const phaseKey2 = `${key}|failed|${query.errorUpdatedAt}`;
            if (lastPhaseKeyRef.current === phaseKey2) {
                return;
            }
            lastPhaseKeyRef.current = phaseKey2;
            emitGetPositionFailed(input, branch, latencyMs, query.error);
            return;
        }
        if (!query.isSuccess || !query.data) {
            return;
        }
        const phaseKey = `${key}|success|${query.dataUpdatedAt}`;
        if (lastPhaseKeyRef.current === phaseKey) {
            return;
        }
        lastPhaseKeyRef.current = phaseKey;
        emitGetPositionSuccess(input, branch, latencyMs, query.data);
    }, [
        branch,
        enabled,
        input,
        query.data,
        query.dataUpdatedAt,
        query.error,
        query.errorUpdatedAt,
        query.isError,
        query.isFetching,
        query.isSuccess
    ]);
}

// EXTERNAL MODULE: ../../packages/utilities/src/time/time.ts + 1 modules
var time = __webpack_require__(87602);
;// CONCATENATED MODULE: ../../packages/uniswap/src/data/rest/getPosition.ts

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









function useGetPositionQuery(input, enabled = true) {
    const liveEnabled = (0,base.restQueryEnabled)(input, enabled);
    const basename = (0,connectRestPoolsFixtureWire/* poolsFixtureBasenameGetPosition */.SZ)(input);
    const { useFixtureBranch, useLiveBranch, missingFixture, missingFixtureMessage } = (0,restFixtureBranch.usePoolsRestFixtureBranch)(basename, liveEnabled);
    const fixtureQuery = (0,useQuery/* useQuery */.a)({
        queryKey: [
            "connectRestFixture",
            "pools",
            "GetPosition",
            basename
        ],
        queryFn: ()=>(0,fetchConnectRestPoolsFixture/* fetchGetPositionFixtureByBasename */.UJ)((0,restFixtureBranch.requirePoolsFixtureBasename)(basename)),
        enabled: useFixtureBranch,
        staleTime: Number.POSITIVE_INFINITY,
        gcTime: time.REACT_QUERY_GC_TIME_FOREVER_MS,
        retry: false
    });
    const liveQuery = (0,use_query/* useQuery */.a)(api_PoolsService_connectquery/* getPosition */.bt, input, {
        transport: base.uniswapGetTransport,
        enabled: useLiveBranch,
        callOptions: {
            timeoutMs: time.CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS
        }
    });
    const missingFixtureQuery = (0,useQuery/* useQuery */.a)({
        queryKey: [
            "connectRestFixture",
            "pools",
            "GetPosition",
            "missing",
            basename
        ],
        queryFn: /*#__PURE__*/ _async_to_generator(function*() {
            throw new Error(missingFixtureMessage ?? "Missing pools fixture file");
        }),
        enabled: missingFixture,
        retry: false
    });
    const result = useFixtureBranch ? fixtureQuery : missingFixture ? missingFixtureQuery : liveQuery;
    useGetPositionE2eTrace({
        input,
        enabled: liveEnabled,
        branch: useFixtureBranch ? "fixture" : missingFixture ? "missing_fixture" : "live",
        query: result
    });
    return result;
}


/***/ })

}]);