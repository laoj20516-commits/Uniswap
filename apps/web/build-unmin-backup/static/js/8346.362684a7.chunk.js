"use strict";
(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[8346,4068],{

/***/ 316359:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 104583:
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

/***/ 289471:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   $: () => (/* binding */ usePositionOwnerV2)
/* harmony export */ });
/* harmony import */ var utils_wagmi__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(360665);
/* harmony import */ var viem__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(599192);
/* harmony import */ var wagmi__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(733178);




function usePositionOwnerV2(account, address, chainId) {
    const resultBalance = (0,wagmi__WEBPACK_IMPORTED_MODULE_0__/* .useReadContract */ .u)({
        address: (0,utils_wagmi__WEBPACK_IMPORTED_MODULE_1__/* .assume0xAddress */ .c)(address),
        chainId,
        abi: viem__WEBPACK_IMPORTED_MODULE_2__/* .erc20Abi */ .Wo,
        functionName: "balanceOf",
        args: account ? [
            account
        ] : void 0,
        query: {
            enabled: !!account
        }
    }).data;
    return resultBalance ? resultBalance > 0 : false;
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

/***/ 570915:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (/* binding */ V2PositionPageWrapper)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(630699);
/* harmony import */ var components_BreadcrumbNav__WEBPACK_IMPORTED_MODULE_27__ = __webpack_require__(537241);
/* harmony import */ var components_Liquidity_LiquidityPositionInfo__WEBPACK_IMPORTED_MODULE_31__ = __webpack_require__(453757);
/* harmony import */ var components_Liquidity_hooks__WEBPACK_IMPORTED_MODULE_21__ = __webpack_require__(575171);
/* harmony import */ var components_Liquidity_utils__WEBPACK_IMPORTED_MODULE_14__ = __webpack_require__(643054);
/* harmony import */ var components_Logo_DoubleLogo__WEBPACK_IMPORTED_MODULE_35__ = __webpack_require__(577837);
/* harmony import */ var constants_misc__WEBPACK_IMPORTED_MODULE_13__ = __webpack_require__(377503);
/* harmony import */ var hooks_usePositionOwnerV2__WEBPACK_IMPORTED_MODULE_22__ = __webpack_require__(289471);
/* harmony import */ var hooks_useV2Pairs__WEBPACK_IMPORTED_MODULE_17__ = __webpack_require__(307992);
/* harmony import */ var pages_NotFound__WEBPACK_IMPORTED_MODULE_23__ = __webpack_require__(829908);
/* harmony import */ var pages_Pool_Positions_shared__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(513637);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(566112);
/* harmony import */ var react_feather__WEBPACK_IMPORTED_MODULE_28__ = __webpack_require__(233900);
/* harmony import */ var react_helmet_async_lib_index__WEBPACK_IMPORTED_MODULE_26__ = __webpack_require__(2011);
/* harmony import */ var react_helmet_async_lib_index__WEBPACK_IMPORTED_MODULE_26___default = /*#__PURE__*/__webpack_require__.n(react_helmet_async_lib_index__WEBPACK_IMPORTED_MODULE_26__);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(439891);
/* harmony import */ var react_router_dom__WEBPACK_IMPORTED_MODULE_9__ = __webpack_require__(656894);
/* harmony import */ var state_application_reducer__WEBPACK_IMPORTED_MODULE_32__ = __webpack_require__(226484);
/* harmony import */ var state_hooks__WEBPACK_IMPORTED_MODULE_15__ = __webpack_require__(889397);
/* harmony import */ var state_multichain_MultichainContext__WEBPACK_IMPORTED_MODULE_8__ = __webpack_require__(535682);
/* harmony import */ var state_transactions_hooks__WEBPACK_IMPORTED_MODULE_19__ = __webpack_require__(241403);
/* harmony import */ var state_user_hooks__WEBPACK_IMPORTED_MODULE_18__ = __webpack_require__(119511);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(56250);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(886539);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_24__ = __webpack_require__(820503);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_25__ = __webpack_require__(725563);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_30__ = __webpack_require__(127906);
/* harmony import */ var uniswap_src_data_rest_getPosition__WEBPACK_IMPORTED_MODULE_12__ = __webpack_require__(229616);
/* harmony import */ var uniswap_src_features_chains_hooks_useSupportedChainId__WEBPACK_IMPORTED_MODULE_11__ = __webpack_require__(432623);
/* harmony import */ var uniswap_src_features_language_LocalizationContext__WEBPACK_IMPORTED_MODULE_16__ = __webpack_require__(610889);
/* harmony import */ var uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_33__ = __webpack_require__(478350);
/* harmony import */ var uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_33___default = /*#__PURE__*/__webpack_require__.n(uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_33__);
/* harmony import */ var uniswap_src_features_transactions_hooks_useUSDCPrice__WEBPACK_IMPORTED_MODULE_20__ = __webpack_require__(826003);
/* harmony import */ var utilities_src_addresses__WEBPACK_IMPORTED_MODULE_29__ = __webpack_require__(588851);
/* harmony import */ var utils_formatNumbers__WEBPACK_IMPORTED_MODULE_34__ = __webpack_require__(518462);
/* harmony import */ var utils_chainParams__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(619887);
/* harmony import */ var wagmi__WEBPACK_IMPORTED_MODULE_10__ = __webpack_require__(558082);


const _cn1 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap56 ";
const _cn0 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap1569 ";
const _cn9 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _borderTopColor-surface3 _borderRightColor-surface3 _borderBottomColor-surface3 _borderLeftColor-surface3 _borderTopWidth-t-space-spa94665586 _borderRightWidth-t-space-spa94665586 _borderBottomWidth-t-space-spa94665586 _borderLeftWidth-t-space-spa94665586 _pt-t-space-spa1360334047 _pr-t-space-spa1360334047 _pb-t-space-spa1360334047 _pl-t-space-spa1360334047 _gap-t-space-gap1569 _borderTopLeftRadius-t-radius-ro291586424 _borderTopRightRadius-t-radius-ro291586424 _borderBottomRightRadius-t-radius-ro291586424 _borderBottomLeftRadius-t-radius-ro291586424 _borderBottomStyle-solid _borderTopStyle-solid _borderLeftStyle-solid _borderRightStyle-solid ";
const _cn8 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap1569 _alignItems-center _maxWidth-10037 _flexWrap-wrap ";
const _cn7 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _width-10037 _justifyContent-flex-start _alignItems-center ";
const _cn6 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap1598 _width-10037 ";
const _cn5 = "  _display-flex _alignItems-center _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-center ";
const _cn4 = "  _display-flex _alignItems-center _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _justifyContent-center _maxWidth-7537 _mt-t-space-spa1360334051 ";
const _cn3 = "  is_Circle _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-24px _minWidth-24px _flexShrink-0 _flexDirection-column _alignItems-center _justifyContent-center _borderTopLeftRadius-100000px _borderTopRightRadius-100000px _borderBottomRightRadius-100000px _borderBottomLeftRadius-100000px _pt-0px _pr-0px _pb-0px _pl-0px _width-24px _height-24px _maxWidth-24px _maxHeight-24px _backgroundColor-surface3 ";
const _cn2 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _gap-t-space-gap52 ";
const _cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _width-10037 _justifyContent-space-betwe3241 ";































const BodyWrapper = (0,ui_src__WEBPACK_IMPORTED_MODULE_4__/* .styled */ .z)(ui_src__WEBPACK_IMPORTED_MODULE_5__/* .Main */ .or, {
    backgroundColor: "$surface1",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    width: "100%",
    maxWidth: 600,
    // intentionally less than the other LP screens
    zIndex: "$default",
    py: "$spacing24",
    px: "$spacing40",
    $lg: {
        px: "$padding20"
    }
});
function RowLoader({ withIcon }) {
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
        className: _cn,
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(pages_Pool_Positions_shared__WEBPACK_IMPORTED_MODULE_6__/* .TextLoader */ .Dj, {
                variant: "subheading2",
                width: 120
            }),
            withIcon ? /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                className: _cn2,
                children: [
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(pages_Pool_Positions_shared__WEBPACK_IMPORTED_MODULE_6__/* .TextLoader */ .Dj, {
                        variant: "body2",
                        width: 78
                    }),
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
                        className: _cn3
                    })
                ]
            }) : /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(pages_Pool_Positions_shared__WEBPACK_IMPORTED_MODULE_6__/* .TextLoader */ .Dj, {
                variant: "body2",
                width: 72
            })
        ]
    });
}
function V2PositionPageWrapper() {
    const chainId = (0,utils_chainParams__WEBPACK_IMPORTED_MODULE_7__/* .useChainIdFromUrlParam */ ._4)();
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(state_multichain_MultichainContext__WEBPACK_IMPORTED_MODULE_8__/* .MultichainContextProvider */ .f, {
        initialChainId: chainId,
        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(V2PositionPage, {})
    });
}
function V2PositionPage() {
    var _account, _data, _positionInfo, _positionInfo1, _positionInfo_liquidityToken, _positionInfo2, _account1, _positionInfo3, _currency1Amount, _currency0Amount, _currency0Amount1, _currency1Amount1, _currency0Amount2, _currency1Amount2, _poolTokenPercentage;
    const { pairAddress } = (0,react_router_dom__WEBPACK_IMPORTED_MODULE_9__/* .useParams */ .UO)();
    const chainId = (0,utils_chainParams__WEBPACK_IMPORTED_MODULE_7__/* .useChainIdFromUrlParam */ ._4)();
    const account = (0,wagmi__WEBPACK_IMPORTED_MODULE_10__/* .useAccount */ .m)();
    const supportedAccountChainId = (0,uniswap_src_features_chains_hooks_useSupportedChainId__WEBPACK_IMPORTED_MODULE_11__.useSupportedChainId)(account.chainId);
    const { data, isLoading: positionLoading, refetch } = (0,uniswap_src_data_rest_getPosition__WEBPACK_IMPORTED_MODULE_12__/* .useGetPositionQuery */ .m)({
        owner: ((_account = account) === null || _account === void 0 ? void 0 : _account.address) ?? constants_misc__WEBPACK_IMPORTED_MODULE_13__/* .ZERO_ADDRESS */ .r_,
        protocolVersion: _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_1__/* .ProtocolVersion */ .Qe.V2,
        pairAddress,
        chainId: chainId ?? supportedAccountChainId
    });
    const position = (_data = data) === null || _data === void 0 ? void 0 : _data.position;
    const positionInfo = (0,react__WEBPACK_IMPORTED_MODULE_2__.useMemo)(()=>(0,components_Liquidity_utils__WEBPACK_IMPORTED_MODULE_14__/* .parseRestPosition */ .tS)(position), [
        position
    ]);
    const dispatch = (0,state_hooks__WEBPACK_IMPORTED_MODULE_15__/* .useAppDispatch */ .T)();
    const navigate = (0,react_router_dom__WEBPACK_IMPORTED_MODULE_9__/* .useNavigate */ .s0)();
    const location = (0,react_router_dom__WEBPACK_IMPORTED_MODULE_9__/* .useLocation */ .TH)();
    const { formatCurrencyAmount, formatPercent } = (0,uniswap_src_features_language_LocalizationContext__WEBPACK_IMPORTED_MODULE_16__.useLocalizationContext)();
    const { t } = (0,react_i18next__WEBPACK_IMPORTED_MODULE_3__.useTranslation)();
    const savedSerializedPairs = (0,state_hooks__WEBPACK_IMPORTED_MODULE_15__/* .useAppSelector */ .C)(({ user: { pairs } })=>pairs);
    const [, pair] = (0,hooks_useV2Pairs__WEBPACK_IMPORTED_MODULE_17__/* .useV2Pair */ .Oo)((_positionInfo = positionInfo) === null || _positionInfo === void 0 ? void 0 : _positionInfo.currency0Amount.currency, (_positionInfo1 = positionInfo) === null || _positionInfo1 === void 0 ? void 0 : _positionInfo1.currency1Amount.currency);
    const addPair = (0,state_user_hooks__WEBPACK_IMPORTED_MODULE_18__/* .usePairAdder */ .uB)();
    (0,state_transactions_hooks__WEBPACK_IMPORTED_MODULE_19__/* .usePendingLPTransactionsChangeListener */ .Op)(refetch);
    const { currency0Amount, currency1Amount, liquidityAmount } = positionInfo ?? {};
    const token0USDValue = (0,uniswap_src_features_transactions_hooks_useUSDCPrice__WEBPACK_IMPORTED_MODULE_20__.useUSDCValue)(currency0Amount);
    const token1USDValue = (0,uniswap_src_features_transactions_hooks_useUSDCPrice__WEBPACK_IMPORTED_MODULE_20__.useUSDCValue)(currency1Amount);
    const poolTokenPercentage = (0,components_Liquidity_hooks__WEBPACK_IMPORTED_MODULE_21__/* .useGetPoolTokenPercentage */ .qz)(positionInfo);
    const liquidityTokenAddress = ((_positionInfo2 = positionInfo) === null || _positionInfo2 === void 0 ? void 0 : (_positionInfo_liquidityToken = _positionInfo2.liquidityToken) === null || _positionInfo_liquidityToken === void 0 ? void 0 : _positionInfo_liquidityToken.isToken) ? positionInfo.liquidityToken.address : void 0;
    const isOwner = (0,hooks_usePositionOwnerV2__WEBPACK_IMPORTED_MODULE_22__/* .usePositionOwnerV2 */ .$)((_account1 = account) === null || _account1 === void 0 ? void 0 : _account1.address, liquidityTokenAddress, (_positionInfo3 = positionInfo) === null || _positionInfo3 === void 0 ? void 0 : _positionInfo3.chainId);
    if (!positionLoading && (!positionInfo || !liquidityAmount || !currency0Amount || !currency1Amount)) {
        return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(pages_NotFound__WEBPACK_IMPORTED_MODULE_23__["default"], {
            title: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_24__.Text, {
                variant: "heading2",
                children: t("position.notFound")
            }),
            subtitle: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
                className: _cn4,
                children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_24__.Text, {
                    color: "$neutral2",
                    variant: "heading3",
                    textAlign: "center",
                    children: t("position.notFound.description")
                })
            }),
            actionButton: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
                className: _cn5,
                children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_25__/* .Button */ .z, {
                    width: "fit-content",
                    variant: "branded",
                    onPress: ()=>navigate("/positions"),
                    children: t("common.backToPositions")
                })
            })
        });
    }
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.Fragment, {
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_helmet_async_lib_index__WEBPACK_IMPORTED_MODULE_26__.Helmet, {
                children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("title", {
                    children: t(`liquidityPool.positions.page.title`, {
                        quoteSymbol: (_currency1Amount = currency1Amount) === null || _currency1Amount === void 0 ? void 0 : _currency1Amount.currency.symbol,
                        baseSymbol: (_currency0Amount = currency0Amount) === null || _currency0Amount === void 0 ? void 0 : _currency0Amount.currency.symbol
                    })
                })
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(BodyWrapper, {
                children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                    className: _cn6,
                    children: [
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
                            className: _cn7,
                            children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(components_BreadcrumbNav__WEBPACK_IMPORTED_MODULE_27__/* .BreadcrumbNavContainer */ .zG, {
                                "aria-label": "breadcrumb-nav",
                                children: [
                                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(components_BreadcrumbNav__WEBPACK_IMPORTED_MODULE_27__/* .BreadcrumbNavLink */ .yY, {
                                        to: "/positions",
                                        children: [
                                            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_3__.Trans, {
                                                i18nKey: "pool.positions.title"
                                            }),
                                            " ",
                                            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_feather__WEBPACK_IMPORTED_MODULE_28__/* ["default"] */ .Z, {
                                                size: 14
                                            })
                                        ]
                                    }),
                                    positionInfo && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_24__.Text, {
                                        variant: "subheading2",
                                        children: (0,utilities_src_addresses__WEBPACK_IMPORTED_MODULE_29__.shortenAddress)(positionInfo.poolId)
                                    })
                                ]
                            })
                        }),
                        positionLoading || !positionInfo ? /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_30__/* .Shine */ .Z, {
                            children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Liquidity_LiquidityPositionInfo__WEBPACK_IMPORTED_MODULE_31__/* .LiquidityPositionInfoLoader */ .O, {
                                hideStatus: true
                            })
                        }) : /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Liquidity_LiquidityPositionInfo__WEBPACK_IMPORTED_MODULE_31__/* .LiquidityPositionInfo */ .U, {
                            positionInfo: positionInfo
                        }),
                        isOwner && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                            className: _cn8,
                            children: [
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_25__/* .Button */ .z, {
                                    size: "small",
                                    emphasis: "secondary",
                                    $sm: {
                                        width: "100%"
                                    },
                                    isDisabled: positionLoading,
                                    onPress: ()=>{
                                        var _savedSerializedPairs_chainId;
                                        if (pair && chainId && pairAddress && !((_savedSerializedPairs_chainId = savedSerializedPairs[chainId]) === null || _savedSerializedPairs_chainId === void 0 ? void 0 : _savedSerializedPairs_chainId[pairAddress])) {
                                            addPair(pair);
                                        }
                                        navigate("/migrate/v2", {
                                            state: {
                                                from: location.pathname
                                            }
                                        });
                                    },
                                    children: t("common.migrate.v3")
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_25__/* .Button */ .z, {
                                    size: "small",
                                    emphasis: "secondary",
                                    $sm: {
                                        width: "100%"
                                    },
                                    isDisabled: positionLoading,
                                    onPress: ()=>{
                                        dispatch((0,state_application_reducer__WEBPACK_IMPORTED_MODULE_32__/* .setOpenModal */ .i3)({
                                            name: uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_33__.ModalName.AddLiquidity,
                                            initialState: positionInfo
                                        }));
                                    },
                                    children: t("common.addLiquidity")
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_25__/* .Button */ .z, {
                                    size: "small",
                                    $sm: {
                                        width: "100%"
                                    },
                                    isDisabled: positionLoading,
                                    onPress: ()=>{
                                        dispatch((0,state_application_reducer__WEBPACK_IMPORTED_MODULE_32__/* .setOpenModal */ .i3)({
                                            name: uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_33__.ModalName.RemoveLiquidity,
                                            initialState: positionInfo
                                        }));
                                    },
                                    children: t("pool.removeLiquidity")
                                })
                            ]
                        }),
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
                            className: _cn9,
                            children: positionLoading || !currency0Amount || !currency1Amount ? /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_30__/* .Shine */ .Z, {
                                children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                                    className: _cn0,
                                    children: [
                                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(RowLoader, {}),
                                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(RowLoader, {
                                            withIcon: true
                                        }),
                                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(RowLoader, {
                                            withIcon: true
                                        }),
                                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(RowLoader, {
                                            withIcon: true
                                        }),
                                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(RowLoader, {})
                                    ]
                                })
                            }) : /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.Fragment, {
                                children: [
                                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                                        className: _cn,
                                        children: [
                                            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_24__.Text, {
                                                variant: "subheading2",
                                                color: "$neutral2",
                                                children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_3__.Trans, {
                                                    i18nKey: "position.currentValue"
                                                })
                                            }),
                                            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_24__.Text, {
                                                variant: "body2",
                                                children: token0USDValue && token1USDValue ? formatCurrencyAmount({
                                                    value: token0USDValue.add(token1USDValue),
                                                    type: utils_formatNumbers__WEBPACK_IMPORTED_MODULE_34__/* .NumberType */ .sw.FiatStandard
                                                }) : "-"
                                            })
                                        ]
                                    }),
                                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                                        className: _cn,
                                        children: [
                                            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_24__.Text, {
                                                variant: "subheading2",
                                                color: "$neutral2",
                                                children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_3__.Trans, {
                                                    i18nKey: "pool.totalTokens"
                                                })
                                            }),
                                            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                                                className: _cn1,
                                                children: [
                                                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_24__.Text, {
                                                        variant: "body2",
                                                        children: formatCurrencyAmount({
                                                            value: liquidityAmount,
                                                            type: utils_formatNumbers__WEBPACK_IMPORTED_MODULE_34__/* .NumberType */ .sw.TokenNonTx
                                                        })
                                                    }),
                                                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Logo_DoubleLogo__WEBPACK_IMPORTED_MODULE_35__/* .DoubleCurrencyLogo */ .g, {
                                                        currencies: [
                                                            (_currency0Amount1 = currency0Amount) === null || _currency0Amount1 === void 0 ? void 0 : _currency0Amount1.currency,
                                                            (_currency1Amount1 = currency1Amount) === null || _currency1Amount1 === void 0 ? void 0 : _currency1Amount1.currency
                                                        ],
                                                        size: 24
                                                    })
                                                ]
                                            })
                                        ]
                                    }),
                                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                                        className: _cn,
                                        children: [
                                            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_24__.Text, {
                                                variant: "subheading2",
                                                color: "$neutral2",
                                                children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_3__.Trans, {
                                                    i18nKey: "position.depositedCurrency",
                                                    values: {
                                                        currencySymbol: currency0Amount.currency.symbol
                                                    }
                                                })
                                            }),
                                            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                                                className: _cn1,
                                                children: [
                                                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_24__.Text, {
                                                        variant: "body2",
                                                        children: formatCurrencyAmount({
                                                            value: currency0Amount,
                                                            type: utils_formatNumbers__WEBPACK_IMPORTED_MODULE_34__/* .NumberType */ .sw.TokenNonTx
                                                        })
                                                    }),
                                                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Logo_DoubleLogo__WEBPACK_IMPORTED_MODULE_35__/* .DoubleCurrencyLogo */ .g, {
                                                        currencies: [
                                                            (_currency0Amount2 = currency0Amount) === null || _currency0Amount2 === void 0 ? void 0 : _currency0Amount2.currency
                                                        ],
                                                        size: 24
                                                    })
                                                ]
                                            })
                                        ]
                                    }),
                                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                                        className: _cn,
                                        children: [
                                            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_24__.Text, {
                                                variant: "subheading2",
                                                color: "$neutral2",
                                                children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_3__.Trans, {
                                                    i18nKey: "position.depositedCurrency",
                                                    values: {
                                                        currencySymbol: currency1Amount.currency.symbol
                                                    }
                                                })
                                            }),
                                            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                                                className: _cn1,
                                                children: [
                                                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_24__.Text, {
                                                        variant: "body2",
                                                        children: formatCurrencyAmount({
                                                            value: currency1Amount,
                                                            type: utils_formatNumbers__WEBPACK_IMPORTED_MODULE_34__/* .NumberType */ .sw.TokenNonTx
                                                        })
                                                    }),
                                                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Logo_DoubleLogo__WEBPACK_IMPORTED_MODULE_35__/* .DoubleCurrencyLogo */ .g, {
                                                        currencies: [
                                                            (_currency1Amount2 = currency1Amount) === null || _currency1Amount2 === void 0 ? void 0 : _currency1Amount2.currency
                                                        ],
                                                        size: 24
                                                    })
                                                ]
                                            })
                                        ]
                                    }),
                                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                                        className: _cn,
                                        children: [
                                            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_24__.Text, {
                                                variant: "subheading2",
                                                color: "$neutral2",
                                                children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_3__.Trans, {
                                                    i18nKey: "addLiquidity.shareOfPool"
                                                })
                                            }),
                                            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_24__.Text, {
                                                variant: "body2",
                                                children: formatPercent((_poolTokenPercentage = poolTokenPercentage) === null || _poolTokenPercentage === void 0 ? void 0 : _poolTokenPercentage.toSignificant(6))
                                            })
                                        ]
                                    })
                                ]
                            })
                        })
                    ]
                })
            })
        ]
    });
}
__webpack_require__(104583);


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