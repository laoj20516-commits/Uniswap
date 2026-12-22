"use strict";
(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[7871],{

/***/ 321518:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 478205:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 112357:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 67355:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 941701:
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

/***/ 697871:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   $E: () => (/* binding */ sortAscendingAtom),
/* harmony export */   AY: () => (/* binding */ sortMethodAtom),
/* harmony export */   MS: () => (/* binding */ PoolDetailsBadge),
/* harmony export */   NE: () => (/* binding */ PoolsTable),
/* harmony export */   WM: () => (/* binding */ ExploreTopPoolTable),
/* harmony export */   vK: () => (/* binding */ TopPoolTable)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var _tanstack_react_table__WEBPACK_IMPORTED_MODULE_33__ = __webpack_require__(873705);
/* harmony import */ var uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_31__ = __webpack_require__(478350);
/* harmony import */ var uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_31___default = /*#__PURE__*/__webpack_require__.n(uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_31__);
/* harmony import */ var components_AccountDrawer_MiniPortfolio_PortfolioLogo__WEBPACK_IMPORTED_MODULE_9__ = __webpack_require__(104344);
/* harmony import */ var components_Liquidity_LPIncentiveFeeStatTooltip__WEBPACK_IMPORTED_MODULE_39__ = __webpack_require__(293575);
/* harmony import */ var components_Logo_CurrencyLogo__WEBPACK_IMPORTED_MODULE_40__ = __webpack_require__(468445);
/* harmony import */ var components_Table__WEBPACK_IMPORTED_MODULE_36__ = __webpack_require__(100700);
/* harmony import */ var components_Table_Cell__WEBPACK_IMPORTED_MODULE_34__ = __webpack_require__(839739);
/* harmony import */ var components_Table_styled__WEBPACK_IMPORTED_MODULE_10__ = __webpack_require__(106411);
/* harmony import */ var components_Tokens_state__WEBPACK_IMPORTED_MODULE_23__ = __webpack_require__(582975);
/* harmony import */ var components_Tooltip__WEBPACK_IMPORTED_MODULE_16__ = __webpack_require__(919550);
/* harmony import */ var graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_12__ = __webpack_require__(920881);
/* harmony import */ var graphql_data_types__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(427825);
/* harmony import */ var graphql_data_util__WEBPACK_IMPORTED_MODULE_8__ = __webpack_require__(153152);
/* harmony import */ var hooks_useSimplePagination__WEBPACK_IMPORTED_MODULE_20__ = __webpack_require__(417907);
/* harmony import */ var jotai__WEBPACK_IMPORTED_MODULE_13__ = __webpack_require__(677494);
/* harmony import */ var jotai__WEBPACK_IMPORTED_MODULE_13___default = /*#__PURE__*/__webpack_require__.n(jotai__WEBPACK_IMPORTED_MODULE_13__);
/* harmony import */ var jotai_utils__WEBPACK_IMPORTED_MODULE_11__ = __webpack_require__(780387);
/* harmony import */ var jotai_utils__WEBPACK_IMPORTED_MODULE_11___default = /*#__PURE__*/__webpack_require__.n(jotai_utils__WEBPACK_IMPORTED_MODULE_11__);
/* harmony import */ var pages_Explore_ProtocolFilter__WEBPACK_IMPORTED_MODULE_17__ = __webpack_require__(304062);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(566112);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(439891);
/* harmony import */ var state_explore__WEBPACK_IMPORTED_MODULE_19__ = __webpack_require__(751624);
/* harmony import */ var state_explore_topPools__WEBPACK_IMPORTED_MODULE_18__ = __webpack_require__(5672);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(56250);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(27026);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(820503);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_32__ = __webpack_require__(761321);
/* harmony import */ var ui_src_theme__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(424932);
/* harmony import */ var uniswap_src_components_text_LearnMoreLink__WEBPACK_IMPORTED_MODULE_14__ = __webpack_require__(516567);
/* harmony import */ var uniswap_src_constants_addresses__WEBPACK_IMPORTED_MODULE_27__ = __webpack_require__(58981);
/* harmony import */ var uniswap_src_constants_misc__WEBPACK_IMPORTED_MODULE_35__ = __webpack_require__(272756);
/* harmony import */ var uniswap_src_constants_tokens__WEBPACK_IMPORTED_MODULE_41__ = __webpack_require__(167759);
/* harmony import */ var uniswap_src_constants_urls__WEBPACK_IMPORTED_MODULE_15__ = __webpack_require__(796058);
/* harmony import */ var uniswap_src_data_graphql_uniswap_data_api_generated_types_and_hooks__WEBPACK_IMPORTED_MODULE_28__ = __webpack_require__(58175);
/* harmony import */ var uniswap_src_features_chains_hooks_useEnabledChains__WEBPACK_IMPORTED_MODULE_24__ = __webpack_require__(974077);
/* harmony import */ var uniswap_src_features_chains_types__WEBPACK_IMPORTED_MODULE_42__ = __webpack_require__(468799);
/* harmony import */ var uniswap_src_features_gating_flags__WEBPACK_IMPORTED_MODULE_26__ = __webpack_require__(744437);
/* harmony import */ var uniswap_src_features_gating_hooks__WEBPACK_IMPORTED_MODULE_25__ = __webpack_require__(807182);
/* harmony import */ var uniswap_src_features_language_LocalizationContext__WEBPACK_IMPORTED_MODULE_37__ = __webpack_require__(610889);
/* harmony import */ var uniswap_src_features_tokens_useCurrencyInfo__WEBPACK_IMPORTED_MODULE_38__ = __webpack_require__(195383);
/* harmony import */ var uniswap_src_utils_currencyId__WEBPACK_IMPORTED_MODULE_29__ = __webpack_require__(119547);
/* harmony import */ var utils_chainParams__WEBPACK_IMPORTED_MODULE_30__ = __webpack_require__(619887);
/* harmony import */ var utils_formatNumbers__WEBPACK_IMPORTED_MODULE_22__ = __webpack_require__(518462);
/* harmony import */ var uniswap_src_test_fixtures_testIDs__WEBPACK_IMPORTED_MODULE_21__ = __webpack_require__(481159);


const _cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _width-10037 ";
const _cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap56 _alignItems-center _maxWidth-10037 ";








































const TableWrapper = (0,ui_src__WEBPACK_IMPORTED_MODULE_3__/* .styled */ .z)(ui_src__WEBPACK_IMPORTED_MODULE_4__.Flex, {
    m: "0 auto",
    maxWidth: ui_src_theme__WEBPACK_IMPORTED_MODULE_5__/* .exploreMaxContentWidth */ .we
});
const PoolDetailsBadge = (0,ui_src__WEBPACK_IMPORTED_MODULE_3__/* .styled */ .z)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
    py: 2,
    px: 6,
    backgroundColor: "$surface2",
    color: "$neutral2",
    variants: {
        $position: {
            right: {
                borderTopRightRadius: 4,
                borderBottomRightRadius: 4
            },
            left: {
                borderTopLeftRadius: 4,
                borderBottomLeftRadius: 4
            }
        }
    }
});
function PoolDescription({ token0, token1, chainId, isGqlPool }) {
    var _token0, _token1;
    const currencies = (0,react__WEBPACK_IMPORTED_MODULE_1__.useMemo)(()=>{
        if (isGqlPool) {
            var _gqlTokenToCurrencyInfo, _gqlTokenToCurrencyInfo1;
            return [
                token0 ? (_gqlTokenToCurrencyInfo = (0,graphql_data_types__WEBPACK_IMPORTED_MODULE_7__/* .gqlTokenToCurrencyInfo */ .l)(token0)) === null || _gqlTokenToCurrencyInfo === void 0 ? void 0 : _gqlTokenToCurrencyInfo.currency : void 0,
                token1 ? (_gqlTokenToCurrencyInfo1 = (0,graphql_data_types__WEBPACK_IMPORTED_MODULE_7__/* .gqlTokenToCurrencyInfo */ .l)(token1)) === null || _gqlTokenToCurrencyInfo1 === void 0 ? void 0 : _gqlTokenToCurrencyInfo1.currency : void 0
            ];
        }
        return [
            token0 ? (0,graphql_data_util__WEBPACK_IMPORTED_MODULE_8__/* .gqlToCurrency */ .Pc)(token0) : void 0,
            token1 ? (0,graphql_data_util__WEBPACK_IMPORTED_MODULE_8__/* .gqlToCurrency */ .Pc)(token1) : void 0
        ];
    }, [
        isGqlPool,
        token0,
        token1
    ]);
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
        className: _cn,
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_AccountDrawer_MiniPortfolio_PortfolioLogo__WEBPACK_IMPORTED_MODULE_9__/* .PortfolioLogo */ .V, {
                currencies: currencies,
                chainId: chainId,
                size: 24
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(components_Table_styled__WEBPACK_IMPORTED_MODULE_10__/* .EllipsisText */ .Dd, {
                children: [
                    (_token0 = token0) === null || _token0 === void 0 ? void 0 : _token0.symbol,
                    "/",
                    (_token1 = token1) === null || _token1 === void 0 ? void 0 : _token1.symbol
                ]
            })
        ]
    });
}
const sortMethodAtom = (0,jotai_utils__WEBPACK_IMPORTED_MODULE_11__.atomWithReset)(graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_12__/* .PoolSortFields */ .ay.TVL);
const sortAscendingAtom = (0,jotai_utils__WEBPACK_IMPORTED_MODULE_11__.atomWithReset)(false);
function useSetSortMethod(newSortMethod) {
    const [sortMethod, setSortMethod] = (0,jotai__WEBPACK_IMPORTED_MODULE_13__.useAtom)(sortMethodAtom);
    const setSortAscending = (0,jotai__WEBPACK_IMPORTED_MODULE_13__.useSetAtom)(sortAscendingAtom);
    return (0,react__WEBPACK_IMPORTED_MODULE_1__.useCallback)(()=>{
        if (sortMethod === newSortMethod) {
            setSortAscending((sortAscending)=>!sortAscending);
        } else {
            setSortMethod(newSortMethod);
            setSortAscending(false);
        }
    }, [
        sortMethod,
        setSortMethod,
        setSortAscending,
        newSortMethod
    ]);
}
function PoolTableHeader({ category, isCurrentSortMethod, direction }) {
    const handleSortCategory = useSetSortMethod(category);
    const { t } = (0,react_i18next__WEBPACK_IMPORTED_MODULE_2__.useTranslation)();
    const HEADER_DESCRIPTIONS = {
        [graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_12__/* .PoolSortFields */ .ay.TVL]: t("stats.tvl"),
        [graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_12__/* .PoolSortFields */ .ay.Volume24h]: t("stats.volume.1d"),
        [graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_12__/* .PoolSortFields */ .ay.Volume30D]: t("pool.volume.thirtyDay"),
        [graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_12__/* .PoolSortFields */ .ay.VolOverTvl]: void 0,
        [graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_12__/* .PoolSortFields */ .ay.Apr]: t("pool.apr.description"),
        [graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_12__/* .PoolSortFields */ .ay.RewardApr]: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.Fragment, {
            children: [
                t("pool.incentives.merklDocs"),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(uniswap_src_components_text_LearnMoreLink__WEBPACK_IMPORTED_MODULE_14__.LearnMoreLink, {
                    textVariant: "buttonLabel4",
                    url: uniswap_src_constants_urls__WEBPACK_IMPORTED_MODULE_15__.uniswapUrls.merklDocsUrl
                })
            ]
        })
    };
    const HEADER_TEXT = {
        [graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_12__/* .PoolSortFields */ .ay.TVL]: t("common.totalValueLocked"),
        [graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_12__/* .PoolSortFields */ .ay.Volume24h]: t("stats.volume.1d.short"),
        [graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_12__/* .PoolSortFields */ .ay.Volume30D]: t("pool.volume.thirtyDay.short"),
        [graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_12__/* .PoolSortFields */ .ay.Apr]: t("pool.aprText"),
        [graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_12__/* .PoolSortFields */ .ay.VolOverTvl]: t("pool.volOverTvl"),
        [graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_12__/* .PoolSortFields */ .ay.RewardApr]: "Reward APR"
    };
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
        className: _cn2,
        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Tooltip__WEBPACK_IMPORTED_MODULE_16__/* .MouseoverTooltip */ .ud, {
            disabled: !HEADER_DESCRIPTIONS[category],
            size: components_Tooltip__WEBPACK_IMPORTED_MODULE_16__/* .TooltipSize */ .Oz.Max,
            text: HEADER_DESCRIPTIONS[category],
            placement: "top",
            children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(components_Table_styled__WEBPACK_IMPORTED_MODULE_10__/* .ClickableHeaderRow */ .d4, {
                justifyContent: "flex-end",
                onPress: handleSortCategory,
                group: true,
                children: [
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Table_styled__WEBPACK_IMPORTED_MODULE_10__/* .HeaderArrow */ .iX, {
                        orderDirection: direction,
                        size: 14,
                        opacity: isCurrentSortMethod ? 1 : 0
                    }),
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Table_styled__WEBPACK_IMPORTED_MODULE_10__/* .HeaderSortText */ .Hu, {
                        active: isCurrentSortMethod,
                        variant: "body3",
                        children: HEADER_TEXT[category]
                    })
                ]
            })
        })
    });
}
const ExploreTopPoolTable = /*#__PURE__*/ (0,react__WEBPACK_IMPORTED_MODULE_1__.memo)(function ExploreTopPoolTable2() {
    const sortMethod = (0,jotai__WEBPACK_IMPORTED_MODULE_13__.useAtomValue)(sortMethodAtom);
    const sortAscending = (0,jotai__WEBPACK_IMPORTED_MODULE_13__.useAtomValue)(sortAscendingAtom);
    const selectedProtocol = (0,jotai__WEBPACK_IMPORTED_MODULE_13__.useAtomValue)(pages_Explore_ProtocolFilter__WEBPACK_IMPORTED_MODULE_17__/* .exploreProtocolVersionFilterAtom */ .y);
    const resetSortMethod = (0,jotai_utils__WEBPACK_IMPORTED_MODULE_11__.useResetAtom)(sortMethodAtom);
    const resetSortAscending = (0,jotai_utils__WEBPACK_IMPORTED_MODULE_11__.useResetAtom)(sortAscendingAtom);
    (0,react__WEBPACK_IMPORTED_MODULE_1__.useEffect)(()=>{
        resetSortMethod();
        resetSortAscending();
    }, [
        resetSortAscending,
        resetSortMethod
    ]);
    const { topPools, isLoading, isError } = (0,state_explore_topPools__WEBPACK_IMPORTED_MODULE_18__/* .useExploreContextTopPools */ .P)({
        sortBy: sortMethod,
        sortDirection: sortAscending ? graphql_data_util__WEBPACK_IMPORTED_MODULE_8__/* .OrderDirection */ .N9.Asc : graphql_data_util__WEBPACK_IMPORTED_MODULE_8__/* .OrderDirection */ .N9.Desc
    }, selectedProtocol);
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(TopPoolTable, {
        topPoolData: {
            topPools,
            isLoading,
            isError
        }
    });
});
const TopPoolTable = /*#__PURE__*/ (0,react__WEBPACK_IMPORTED_MODULE_1__.memo)(function TopPoolTable2({ topPoolData, pageSize = state_explore__WEBPACK_IMPORTED_MODULE_19__/* .TABLE_PAGE_SIZE */ .Kw, staticSize = false, forcePinning = false }) {
    var _topPools;
    const { topPools, isLoading, isError } = topPoolData;
    const { page, loadMore } = (0,hooks_useSimplePagination__WEBPACK_IMPORTED_MODULE_20__/* ["default"] */ .Z)();
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(TableWrapper, {
        "data-testid": uniswap_src_test_fixtures_testIDs__WEBPACK_IMPORTED_MODULE_21__.TestID.ExplorePoolsTable,
        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(PoolsTable, {
            pools: (_topPools = topPools) === null || _topPools === void 0 ? void 0 : _topPools.slice(0, page * pageSize),
            loading: isLoading,
            error: isError,
            loadMore: staticSize ? void 0 : loadMore,
            maxWidth: ui_src_theme__WEBPACK_IMPORTED_MODULE_5__/* .exploreMaxContentWidthPx */ .D6,
            forcePinning: forcePinning,
            maxHeight: staticSize ? 1e3 : void 0
        })
    });
});
function PoolsTable({ pools, loading, error, loadMore, maxWidth, maxHeight, hiddenColumns, forcePinning }) {
    const { formatNumber, formatPercent } = (0,utils_formatNumbers__WEBPACK_IMPORTED_MODULE_22__/* .useFormatter */ .Gb)();
    const sortAscending = (0,jotai__WEBPACK_IMPORTED_MODULE_13__.useAtomValue)(sortAscendingAtom);
    const orderDirection = sortAscending ? graphql_data_util__WEBPACK_IMPORTED_MODULE_8__/* .OrderDirection */ .N9.Asc : graphql_data_util__WEBPACK_IMPORTED_MODULE_8__/* .OrderDirection */ .N9.Desc;
    const sortMethod = (0,jotai__WEBPACK_IMPORTED_MODULE_13__.useAtomValue)(sortMethodAtom);
    const filterString = (0,jotai__WEBPACK_IMPORTED_MODULE_13__.useAtomValue)(components_Tokens_state__WEBPACK_IMPORTED_MODULE_23__/* .exploreSearchStringAtom */ .I2);
    const { defaultChainId } = (0,uniswap_src_features_chains_hooks_useEnabledChains__WEBPACK_IMPORTED_MODULE_24__.useEnabledChains)();
    const { t } = (0,react_i18next__WEBPACK_IMPORTED_MODULE_2__.useTranslation)();
    const isLPIncentivesEnabled = (0,uniswap_src_features_gating_hooks__WEBPACK_IMPORTED_MODULE_25__.useFeatureFlag)(uniswap_src_features_gating_flags__WEBPACK_IMPORTED_MODULE_26__.FeatureFlags.LpIncentives);
    const poolTableValues = (0,react__WEBPACK_IMPORTED_MODULE_1__.useMemo)(()=>{
        var _pools;
        return ((_pools = pools) === null || _pools === void 0 ? void 0 : _pools.map((pool, index)=>{
            var _pool_token0, _pool_token01, _pool_token1, _pool_protocolVersion, _pool_totalLiquidity, _pool_volume1Day, _pool_volume30Day, _pool, _pool_token02, _pool1, _pool_token03, _pool2, _pool_token11, _pool3, _pool_token12, _pool4;
            const poolSortRank = index + 1;
            const isGqlPool = "hash" in pool;
            const chainId = (0,graphql_data_util__WEBPACK_IMPORTED_MODULE_8__/* .supportedChainIdFromGQLChain */ .Tz)((_pool_token0 = pool.token0) === null || _pool_token0 === void 0 ? void 0 : _pool_token0.chain) ?? defaultChainId;
            const token0Address = ((_pool_token01 = pool.token0) === null || _pool_token01 === void 0 ? void 0 : _pool_token01.address) || (0,uniswap_src_constants_addresses__WEBPACK_IMPORTED_MODULE_27__.getNativeAddress)(chainId);
            const token1Address = ((_pool_token1 = pool.token1) === null || _pool_token1 === void 0 ? void 0 : _pool_token1.address) || (0,uniswap_src_constants_addresses__WEBPACK_IMPORTED_MODULE_27__.getNativeAddress)(chainId);
            const currency0Id = pool.protocolVersion === uniswap_src_data_graphql_uniswap_data_api_generated_types_and_hooks__WEBPACK_IMPORTED_MODULE_28__.ProtocolVersion.V4 && token0Address ? (0,uniswap_src_utils_currencyId__WEBPACK_IMPORTED_MODULE_29__.buildCurrencyId)(chainId, token0Address) : void 0;
            const currency1Id = pool.protocolVersion === uniswap_src_data_graphql_uniswap_data_api_generated_types_and_hooks__WEBPACK_IMPORTED_MODULE_28__.ProtocolVersion.V4 && token1Address ? (0,uniswap_src_utils_currencyId__WEBPACK_IMPORTED_MODULE_29__.buildCurrencyId)(chainId, token1Address) : void 0;
            return {
                index: poolSortRank,
                poolDescription: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(PoolDescription, {
                    token0: (0,graphql_data_util__WEBPACK_IMPORTED_MODULE_8__/* .unwrapToken */ .vR)(chainId, pool.token0),
                    token1: (0,graphql_data_util__WEBPACK_IMPORTED_MODULE_8__/* .unwrapToken */ .vR)(chainId, pool.token1),
                    chainId: chainId,
                    isGqlPool: isGqlPool
                }),
                protocolVersion: (_pool_protocolVersion = pool.protocolVersion) === null || _pool_protocolVersion === void 0 ? void 0 : _pool_protocolVersion.toLowerCase(),
                feeTier: pool.feeTier,
                tvl: isGqlPool ? pool.tvl : (0,state_explore__WEBPACK_IMPORTED_MODULE_19__/* .giveExploreStatDefaultValue */ .fB)((_pool_totalLiquidity = pool.totalLiquidity) === null || _pool_totalLiquidity === void 0 ? void 0 : _pool_totalLiquidity.value),
                volume24h: isGqlPool ? pool.volume24h : (0,state_explore__WEBPACK_IMPORTED_MODULE_19__/* .giveExploreStatDefaultValue */ .fB)((_pool_volume1Day = pool.volume1Day) === null || _pool_volume1Day === void 0 ? void 0 : _pool_volume1Day.value),
                volume30d: isGqlPool ? pool.volume30d : (0,state_explore__WEBPACK_IMPORTED_MODULE_19__/* .giveExploreStatDefaultValue */ .fB)((_pool_volume30Day = pool.volume30Day) === null || _pool_volume30Day === void 0 ? void 0 : _pool_volume30Day.value),
                volOverTvl: pool.volOverTvl,
                apr: pool.apr,
                rewardApr: pool.boostedApr,
                link: `/explore/pools/${(0,utils_chainParams__WEBPACK_IMPORTED_MODULE_30__/* .getChainUrlParam */ .C)(chainId ?? defaultChainId)}/${isGqlPool ? pool.hash : pool.id}`,
                token0CurrencyId: currency0Id,
                token1CurrencyId: currency1Id,
                analytics: {
                    elementName: uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_31__.InterfaceElementName.POOLS_TABLE_ROW,
                    properties: {
                        chain_id: chainId,
                        pool_address: isGqlPool ? pool.hash : (_pool = pool) === null || _pool === void 0 ? void 0 : _pool.id,
                        token0_address: (_pool1 = pool) === null || _pool1 === void 0 ? void 0 : (_pool_token02 = _pool1.token0) === null || _pool_token02 === void 0 ? void 0 : _pool_token02.address,
                        token0_symbol: (_pool2 = pool) === null || _pool2 === void 0 ? void 0 : (_pool_token03 = _pool2.token0) === null || _pool_token03 === void 0 ? void 0 : _pool_token03.symbol,
                        token1_address: (_pool3 = pool) === null || _pool3 === void 0 ? void 0 : (_pool_token11 = _pool3.token1) === null || _pool_token11 === void 0 ? void 0 : _pool_token11.address,
                        token1_symbol: (_pool4 = pool) === null || _pool4 === void 0 ? void 0 : (_pool_token12 = _pool4.token1) === null || _pool_token12 === void 0 ? void 0 : _pool_token12.symbol,
                        pool_list_index: index,
                        pool_list_rank: poolSortRank,
                        pool_list_length: pools.length,
                        search_pool_input: filterString
                    }
                }
            };
        })) ?? [];
    }, [
        defaultChainId,
        filterString,
        pools
    ]);
    const showLoadingSkeleton = loading || !!error;
    const media = (0,ui_src__WEBPACK_IMPORTED_MODULE_32__/* .useMedia */ .GS)();
    const columns = (0,react__WEBPACK_IMPORTED_MODULE_1__.useMemo)(()=>{
        var _hiddenColumns, _hiddenColumns1, _hiddenColumns2, _hiddenColumns3, _hiddenColumns4, _hiddenColumns5;
        const columnHelper = (0,_tanstack_react_table__WEBPACK_IMPORTED_MODULE_33__/* .createColumnHelper */ .Cl)();
        const filteredColumns = [
            !media.lg ? columnHelper.accessor((row)=>row.index, {
                id: "index",
                size: 60,
                header: ()=>/*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Table_styled__WEBPACK_IMPORTED_MODULE_10__/* .HeaderCell */ .qN, {
                        justifyContent: "flex-start",
                        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
                            variant: "body3",
                            color: "$neutral2",
                            children: "#"
                        })
                    }),
                cell: (index)=>{
                    var _index_getValue, _index;
                    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Table_Cell__WEBPACK_IMPORTED_MODULE_34__/* .Cell */ .b, {
                        justifyContent: "flex-start",
                        loading: showLoadingSkeleton,
                        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Table_styled__WEBPACK_IMPORTED_MODULE_10__/* .TableText */ .cE, {
                            children: (_index_getValue = (_index = index).getValue) === null || _index_getValue === void 0 ? void 0 : _index_getValue.call(_index)
                        })
                    });
                }
            }) : null,
            columnHelper.accessor((row)=>row.poolDescription, {
                id: "poolDescription",
                size: media.lg ? 170 : 180,
                header: ()=>/*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Table_styled__WEBPACK_IMPORTED_MODULE_10__/* .HeaderCell */ .qN, {
                        justifyContent: "flex-start",
                        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
                            variant: "body3",
                            color: "$neutral2",
                            children: t("common.pool")
                        })
                    }),
                cell: (poolDescription)=>{
                    var _poolDescription_getValue, _poolDescription;
                    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Table_Cell__WEBPACK_IMPORTED_MODULE_34__/* .Cell */ .b, {
                        justifyContent: "flex-start",
                        loading: showLoadingSkeleton,
                        children: (_poolDescription_getValue = (_poolDescription = poolDescription).getValue) === null || _poolDescription_getValue === void 0 ? void 0 : _poolDescription_getValue.call(_poolDescription)
                    });
                }
            }),
            columnHelper.accessor((row)=>row.protocolVersion, {
                id: "protocolVersion",
                size: 80,
                header: ()=>/*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Table_styled__WEBPACK_IMPORTED_MODULE_10__/* .HeaderCell */ .qN, {
                        justifyContent: "flex-end",
                        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
                            variant: "body3",
                            color: "$neutral2",
                            children: t("common.protocol")
                        })
                    }),
                cell: (protocolVersion)=>{
                    var _protocolVersion_getValue, _protocolVersion;
                    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Table_Cell__WEBPACK_IMPORTED_MODULE_34__/* .Cell */ .b, {
                        justifyContent: "flex-end",
                        loading: showLoadingSkeleton,
                        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Table_styled__WEBPACK_IMPORTED_MODULE_10__/* .TableText */ .cE, {
                            children: ((_protocolVersion_getValue = (_protocolVersion = protocolVersion).getValue) === null || _protocolVersion_getValue === void 0 ? void 0 : _protocolVersion_getValue.call(_protocolVersion)) ?? "-"
                        })
                    });
                }
            }),
            columnHelper.accessor((row)=>row.feeTier, {
                id: "feeTier",
                size: 80,
                header: ()=>/*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Table_styled__WEBPACK_IMPORTED_MODULE_10__/* .HeaderCell */ .qN, {
                        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
                            variant: "body3",
                            color: "$neutral2",
                            children: t("fee.tier")
                        })
                    }),
                cell: (feeTier)=>{
                    var _feeTier_getValue, _feeTier;
                    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Table_Cell__WEBPACK_IMPORTED_MODULE_34__/* .Cell */ .b, {
                        loading: showLoadingSkeleton,
                        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Table_styled__WEBPACK_IMPORTED_MODULE_10__/* .TableText */ .cE, {
                            children: ((_feeTier_getValue = (_feeTier = feeTier).getValue) === null || _feeTier_getValue === void 0 ? void 0 : _feeTier_getValue.call(_feeTier)) ? `${(feeTier.getValue() / uniswap_src_constants_misc__WEBPACK_IMPORTED_MODULE_35__.BIPS_BASE).toFixed(2)}%` : "-"
                        })
                    });
                }
            }),
            !((_hiddenColumns = hiddenColumns) === null || _hiddenColumns === void 0 ? void 0 : _hiddenColumns.includes(graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_12__/* .PoolSortFields */ .ay.TVL)) ? columnHelper.accessor((row)=>row.tvl, {
                id: "tvl",
                size: 110,
                header: ()=>/*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Table_styled__WEBPACK_IMPORTED_MODULE_10__/* .HeaderCell */ .qN, {
                        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(PoolTableHeader, {
                            category: graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_12__/* .PoolSortFields */ .ay.TVL,
                            isCurrentSortMethod: sortMethod === graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_12__/* .PoolSortFields */ .ay.TVL,
                            direction: orderDirection
                        })
                    }),
                cell: (tvl)=>{
                    var _tvl_getValue, _tvl;
                    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Table_Cell__WEBPACK_IMPORTED_MODULE_34__/* .Cell */ .b, {
                        loading: showLoadingSkeleton,
                        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Table_styled__WEBPACK_IMPORTED_MODULE_10__/* .TableText */ .cE, {
                            children: formatNumber({
                                input: (_tvl_getValue = (_tvl = tvl).getValue) === null || _tvl_getValue === void 0 ? void 0 : _tvl_getValue.call(_tvl),
                                type: utils_formatNumbers__WEBPACK_IMPORTED_MODULE_22__/* .NumberType */ .sw.FiatTokenStats
                            })
                        })
                    });
                }
            }) : null,
            !((_hiddenColumns1 = hiddenColumns) === null || _hiddenColumns1 === void 0 ? void 0 : _hiddenColumns1.includes(graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_12__/* .PoolSortFields */ .ay.Apr)) ? columnHelper.accessor((row)=>row.apr, {
                id: "apr",
                size: 120,
                header: ()=>/*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Table_styled__WEBPACK_IMPORTED_MODULE_10__/* .HeaderCell */ .qN, {
                        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(PoolTableHeader, {
                            category: graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_12__/* .PoolSortFields */ .ay.Apr,
                            isCurrentSortMethod: sortMethod === graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_12__/* .PoolSortFields */ .ay.Apr,
                            direction: orderDirection
                        })
                    }),
                cell: (oneDayApr)=>{
                    var _oneDayApr_getValue, _oneDayApr;
                    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Table_Cell__WEBPACK_IMPORTED_MODULE_34__/* .Cell */ .b, {
                        loading: showLoadingSkeleton,
                        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Table_styled__WEBPACK_IMPORTED_MODULE_10__/* .TableText */ .cE, {
                            children: formatPercent((_oneDayApr_getValue = (_oneDayApr = oneDayApr).getValue) === null || _oneDayApr_getValue === void 0 ? void 0 : _oneDayApr_getValue.call(_oneDayApr))
                        })
                    });
                }
            }) : null,
            !((_hiddenColumns2 = hiddenColumns) === null || _hiddenColumns2 === void 0 ? void 0 : _hiddenColumns2.includes(graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_12__/* .PoolSortFields */ .ay.RewardApr)) && isLPIncentivesEnabled ? columnHelper.accessor((row)=>row.rewardApr, {
                id: graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_12__/* .PoolSortFields */ .ay.RewardApr,
                size: 130,
                header: ()=>/*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Table_styled__WEBPACK_IMPORTED_MODULE_10__/* .HeaderCell */ .qN, {
                        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(PoolTableHeader, {
                            category: graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_12__/* .PoolSortFields */ .ay.RewardApr,
                            isCurrentSortMethod: sortMethod === graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_12__/* .PoolSortFields */ .ay.RewardApr,
                            direction: orderDirection
                        })
                    }),
                sortingFn: "basic",
                cell: ({ row })=>{
                    var _row;
                    if (!((_row = row) === null || _row === void 0 ? void 0 : _row.original)) {
                        return null;
                    }
                    const { apr, token0CurrencyId, token1CurrencyId, rewardApr } = row.original;
                    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(RewardAprCell, {
                        apr: apr,
                        rewardApr: rewardApr,
                        token0CurrencyId: token0CurrencyId,
                        token1CurrencyId: token1CurrencyId,
                        isLoading: showLoadingSkeleton
                    });
                }
            }) : null,
            !((_hiddenColumns3 = hiddenColumns) === null || _hiddenColumns3 === void 0 ? void 0 : _hiddenColumns3.includes(graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_12__/* .PoolSortFields */ .ay.Volume24h)) ? columnHelper.accessor((row)=>row.volume24h, {
                id: "volume24h",
                size: 120,
                header: ()=>/*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Table_styled__WEBPACK_IMPORTED_MODULE_10__/* .HeaderCell */ .qN, {
                        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(PoolTableHeader, {
                            category: graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_12__/* .PoolSortFields */ .ay.Volume24h,
                            isCurrentSortMethod: sortMethod === graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_12__/* .PoolSortFields */ .ay.Volume24h,
                            direction: orderDirection
                        })
                    }),
                cell: (volume24h)=>{
                    var _volume24h_getValue, _volume24h;
                    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Table_Cell__WEBPACK_IMPORTED_MODULE_34__/* .Cell */ .b, {
                        loading: showLoadingSkeleton,
                        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Table_styled__WEBPACK_IMPORTED_MODULE_10__/* .TableText */ .cE, {
                            children: formatNumber({
                                input: (_volume24h_getValue = (_volume24h = volume24h).getValue) === null || _volume24h_getValue === void 0 ? void 0 : _volume24h_getValue.call(_volume24h),
                                type: utils_formatNumbers__WEBPACK_IMPORTED_MODULE_22__/* .NumberType */ .sw.FiatTokenStats
                            })
                        })
                    });
                }
            }) : null,
            !((_hiddenColumns4 = hiddenColumns) === null || _hiddenColumns4 === void 0 ? void 0 : _hiddenColumns4.includes(graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_12__/* .PoolSortFields */ .ay.Volume30D)) ? columnHelper.accessor((row)=>row.volume30d, {
                id: "volume30Day",
                size: 120,
                header: ()=>/*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Table_styled__WEBPACK_IMPORTED_MODULE_10__/* .HeaderCell */ .qN, {
                        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(PoolTableHeader, {
                            category: graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_12__/* .PoolSortFields */ .ay.Volume30D,
                            isCurrentSortMethod: sortMethod === graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_12__/* .PoolSortFields */ .ay.Volume30D,
                            direction: orderDirection
                        })
                    }),
                cell: (volumeWeek)=>{
                    var _volumeWeek_getValue, _volumeWeek;
                    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Table_Cell__WEBPACK_IMPORTED_MODULE_34__/* .Cell */ .b, {
                        loading: showLoadingSkeleton,
                        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Table_styled__WEBPACK_IMPORTED_MODULE_10__/* .TableText */ .cE, {
                            children: formatNumber({
                                input: (_volumeWeek_getValue = (_volumeWeek = volumeWeek).getValue) === null || _volumeWeek_getValue === void 0 ? void 0 : _volumeWeek_getValue.call(_volumeWeek),
                                type: utils_formatNumbers__WEBPACK_IMPORTED_MODULE_22__/* .NumberType */ .sw.FiatTokenStats
                            })
                        })
                    });
                }
            }) : null,
            !((_hiddenColumns5 = hiddenColumns) === null || _hiddenColumns5 === void 0 ? void 0 : _hiddenColumns5.includes(graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_12__/* .PoolSortFields */ .ay.VolOverTvl)) ? columnHelper.accessor((row)=>row.volOverTvl, {
                id: "volOverTvl",
                size: 120,
                header: ()=>/*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Table_styled__WEBPACK_IMPORTED_MODULE_10__/* .HeaderCell */ .qN, {
                        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(PoolTableHeader, {
                            category: graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_12__/* .PoolSortFields */ .ay.VolOverTvl,
                            isCurrentSortMethod: sortMethod === graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_12__/* .PoolSortFields */ .ay.VolOverTvl,
                            direction: orderDirection
                        })
                    }),
                cell: (volOverTvl)=>{
                    var _volOverTvl_getValue, _volOverTvl;
                    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Table_Cell__WEBPACK_IMPORTED_MODULE_34__/* .Cell */ .b, {
                        loading: showLoadingSkeleton,
                        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Table_styled__WEBPACK_IMPORTED_MODULE_10__/* .TableText */ .cE, {
                            children: formatNumber({
                                input: (_volOverTvl_getValue = (_volOverTvl = volOverTvl).getValue) === null || _volOverTvl_getValue === void 0 ? void 0 : _volOverTvl_getValue.call(_volOverTvl),
                                type: utils_formatNumbers__WEBPACK_IMPORTED_MODULE_22__/* .NumberType */ .sw.TokenQuantityStats,
                                placeholder: "-"
                            })
                        })
                    });
                }
            }) : null
        ];
        return filteredColumns.filter((column)=>Boolean(column));
    }, [
        media.lg,
        hiddenColumns,
        isLPIncentivesEnabled,
        showLoadingSkeleton,
        t,
        sortMethod,
        orderDirection,
        formatNumber,
        formatPercent
    ]);
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Table__WEBPACK_IMPORTED_MODULE_36__/* .Table */ .i, {
        columns: columns,
        data: poolTableValues ?? [],
        loading: loading,
        error: error,
        loadMore: loadMore,
        maxWidth: maxWidth,
        maxHeight: maxHeight,
        defaultPinnedColumns: [
            "index",
            "poolDescription"
        ],
        forcePinning: forcePinning
    });
}
function RewardAprCell({ apr, isLoading, rewardApr, token0CurrencyId, token1CurrencyId }) {
    const { formatPercent } = (0,uniswap_src_features_language_LocalizationContext__WEBPACK_IMPORTED_MODULE_37__.useLocalizationContext)();
    const currency0Info = (0,uniswap_src_features_tokens_useCurrencyInfo__WEBPACK_IMPORTED_MODULE_38__.useCurrencyInfo)(token0CurrencyId);
    const currency1Info = (0,uniswap_src_features_tokens_useCurrencyInfo__WEBPACK_IMPORTED_MODULE_38__.useCurrencyInfo)(token1CurrencyId);
    const poolApr = parseFloat(apr.toFixed(2));
    const totalApr = poolApr + (rewardApr ?? 0);
    if (!rewardApr) {
        return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Table_Cell__WEBPACK_IMPORTED_MODULE_34__/* .Cell */ .b, {
            loading: isLoading,
            gap: "$spacing2",
            children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Table_styled__WEBPACK_IMPORTED_MODULE_10__/* .TableText */ .cE, {
                color: "$neutral3",
                children: "-"
            })
        });
    }
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Tooltip__WEBPACK_IMPORTED_MODULE_16__/* .MouseoverTooltip */ .ud, {
        padding: 0,
        text: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Liquidity_LPIncentiveFeeStatTooltip__WEBPACK_IMPORTED_MODULE_39__/* ["default"] */ .Z, {
            currency0Info: currency0Info,
            currency1Info: currency1Info,
            poolApr: poolApr,
            lpIncentiveRewardApr: rewardApr,
            totalApr: totalApr
        }),
        size: components_Tooltip__WEBPACK_IMPORTED_MODULE_16__/* .TooltipSize */ .Oz.Small,
        placement: "top",
        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(components_Table_Cell__WEBPACK_IMPORTED_MODULE_34__/* .Cell */ .b, {
            loading: isLoading,
            gap: "$spacing2",
            children: [
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Table_styled__WEBPACK_IMPORTED_MODULE_10__/* .TableText */ .cE, {
                    color: "$neutral3",
                    children: "+"
                }),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Table_styled__WEBPACK_IMPORTED_MODULE_10__/* .TableText */ .cE, {
                    color: "$accent1",
                    mr: "$spacing4",
                    children: formatPercent(rewardApr)
                }),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Logo_CurrencyLogo__WEBPACK_IMPORTED_MODULE_40__/* ["default"] */ .Z, {
                    currency: uniswap_src_constants_tokens__WEBPACK_IMPORTED_MODULE_41__.UNI[uniswap_src_features_chains_types__WEBPACK_IMPORTED_MODULE_42__.UniverseChainId.Mainnet],
                    size: 16
                })
            ]
        })
    });
}
__webpack_require__(941701);


/***/ }),

/***/ 839739:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   b: () => (/* binding */ Cell)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var components_Tokens_loading__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(738048);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(566112);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(761321);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(27026);





const Cell = /*#__PURE__*/ (0,react__WEBPACK_IMPORTED_MODULE_1__.forwardRef)(({ loading, children, testId, ...rest }, ref)=>{
    const media = (0,ui_src__WEBPACK_IMPORTED_MODULE_2__/* .useMedia */ .GS)();
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_3__.Flex, {
        row: true,
        overflow: "hidden",
        "$platform-web": {
            fontVariantNumeric: "lining-nums tabular-nums"
        },
        "data-testid": testId,
        justifyContent: rest.justifyContent ?? "flex-end",
        px: rest.px ?? 12,
        py: rest.py ?? (media.lg ? 12 : 16),
        alignItems: rest.alignItems ?? "center",
        ref: ref,
        ...rest,
        children: loading ? /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Tokens_loading__WEBPACK_IMPORTED_MODULE_4__/* .LoadingBubble */ .X, {
            height: 16,
            width: "75%",
            "data-testid": "cell-loading-bubble"
        }) : children
    });
});
Cell.displayName = "Cell";


/***/ }),

/***/ 457042:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   f: () => (/* binding */ useTableSize),
/* harmony export */   k: () => (/* binding */ TableSizeProvider)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(566112);



const TableSizeContext = /*#__PURE__*/ (0,react__WEBPACK_IMPORTED_MODULE_1__.createContext)({
    width: 0,
    height: 0,
    top: 0,
    left: 0
});
const useTableSize = ()=>{
    return (0,react__WEBPACK_IMPORTED_MODULE_1__.useContext)(TableSizeContext);
};
function TableSizeProvider({ children, value }) {
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(TableSizeContext.Provider, {
        value: value,
        children: children
    });
}


/***/ }),

/***/ 100700:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {


// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  i: () => (/* binding */ Table)
});

// EXTERNAL MODULE: ../../node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(384250);
// EXTERNAL MODULE: ../../node_modules/@tanstack/react-table/build/lib/index.mjs
var lib = __webpack_require__(595412);
// EXTERNAL MODULE: ../../node_modules/@tanstack/table-core/build/lib/index.mjs
var build_lib = __webpack_require__(873705);
// EXTERNAL MODULE: ../../node_modules/@visx/responsive/esm/hooks/useParentSize.js
var useParentSize = __webpack_require__(323145);
// EXTERNAL MODULE: ./src/components/Icons/LoadingSpinner.tsx
var LoadingSpinner = __webpack_require__(234);
// EXTERNAL MODULE: ./src/components/Table/icons.tsx
var icons = __webpack_require__(364171);
// EXTERNAL MODULE: ./src/lib/styled-components.ts
var styled_components = __webpack_require__(893636);
// EXTERNAL MODULE: ./src/theme/components/text.tsx
var components_text = __webpack_require__(760733);
// EXTERNAL MODULE: ../../packages/uniswap/src/test/fixtures/testIDs.ts
var testIDs = __webpack_require__(481159);
;// CONCATENATED MODULE: ./src/components/Table/ErrorBox.tsx


const _cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column ";




const ErrorModalContainer = styled_components/* default */.ZP.div`
  display: flex;
  align-items: flex-start;
  justify-content: flex-start;

  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);

  width: 320px;
  padding: 12px;
  gap: 12px;

  background-color: ${({ theme })=>theme.surface5};
  backdrop-filter: blur(24px);
  box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);

  border: 1px ${({ theme })=>theme.surface3} solid;
  border-radius: 20px;
`;
const ErrorModal = ({ header, subtitle })=>/*#__PURE__*/ (0,jsx_runtime.jsxs)(ErrorModalContainer, {
        "data-testid": testIDs.TestID.TableErrorModal,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                className: _cn,
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(icons/* MissingDataIcon */.f$, {})
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: _cn,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(components_text/* ThemedText */.T.SubHeader, {
                        children: header
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(components_text/* ThemedText */.T.LabelSmall, {
                        children: subtitle
                    })
                ]
            })
        ]
    });
__webpack_require__(478205);

// EXTERNAL MODULE: ../../packages/ui/src/components/touchable/TouchableArea/TouchableArea.tsx + 4 modules
var TouchableArea = __webpack_require__(626520);
// EXTERNAL MODULE: ../../packages/ui/src/components/layout/Flex.tsx
var Flex = __webpack_require__(27026);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/ArrowRight.tsx
var ArrowRight = __webpack_require__(849581);
;// CONCATENATED MODULE: ./src/components/Table/ScrollButton.tsx




const ScrollButton = ({ onPress, opacity, direction })=>/*#__PURE__*/ (0,jsx_runtime.jsx)(TouchableArea.TouchableArea, {
        onPress: onPress,
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
            boxShadow: "0 0 20px 0 rgba(0, 0, 0, 0.1)",
            borderRadius: "$roundedFull",
            transform: "translateY(-50%)",
            backgroundColor: "$surface2",
            hoverStyle: {
                backgroundColor: "$surface2Hovered"
            },
            p: "$spacing12",
            borderWidth: 1,
            borderStyle: "solid",
            borderColor: "$surface3",
            "$platform-web": {
                backdropFilter: "blur(2px)"
            },
            opacity: opacity,
            transition: "opacity 0.2s ease-in-out",
            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(ArrowRight/* ArrowRight */.o, {
                color: "$neutral1",
                size: "$icon.12",
                transform: direction === "left" ? "rotate(180deg)" : void 0
            })
        })
    });

// EXTERNAL MODULE: ./src/components/Table/TableSizeProvider.tsx
var TableSizeProvider = __webpack_require__(457042);
// EXTERNAL MODULE: ./src/components/Table/styled.tsx
var styled = __webpack_require__(106411);
// EXTERNAL MODULE: ./src/components/Table/utils.ts
var utils = __webpack_require__(708424);
// EXTERNAL MODULE: ./src/hooks/useDebounce.ts
var useDebounce = __webpack_require__(855766);
// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
// EXTERNAL MODULE: ../../node_modules/react-i18next/dist/es/index.js + 15 modules
var es = __webpack_require__(439891);
// EXTERNAL MODULE: ../../node_modules/react-scroll-sync/dist/index.js
var dist = __webpack_require__(708290);
// EXTERNAL MODULE: ../../packages/ui/src/hooks/useSporeColors.ts
var useSporeColors = __webpack_require__(98215);
// EXTERNAL MODULE: ../../packages/ui/src/theme/breakpoints.ts
var breakpoints = __webpack_require__(15935);
// EXTERNAL MODULE: ../../packages/ui/src/theme/heights.ts
var heights = __webpack_require__(241574);
// EXTERNAL MODULE: ../../packages/ui/src/theme/zIndexes.ts
var zIndexes = __webpack_require__(473157);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/Trace.tsx
var Trace = __webpack_require__(720720);
// EXTERNAL MODULE: ../../packages/utilities/src/telemetry/trace/TraceContext.tsx
var TraceContext = __webpack_require__(672429);
;// CONCATENATED MODULE: ./src/components/Table/index.tsx


const Table_cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _position-relative ";


















const ROW_HEIGHT_DESKTOP = 56;
const ROW_HEIGHT_MOBILE_WEB = 48;
const TableCell = /*#__PURE__*/ (0,react.memo)(({ cell, colors })=>{
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* CellContainer */.vQ, {
        style: (0,utils/* getCommonPinningStyles */.D)(cell.column, colors),
        children: (0,lib/* flexRender */.ie)(cell.column.columnDef.cell, cell.getContext())
    });
});
TableCell.displayName = "TableCell";
const TableRow = ({ row })=>{
    var _rowOriginal_analytics, _rowOriginal_analytics1;
    const analyticsContext = (0,TraceContext.useTrace)();
    const rowOriginal = row.original;
    const linkState = rowOriginal.linkState;
    const rowTestId = rowOriginal.testId;
    const colors = (0,useSporeColors.useSporeColors)();
    const { width: tableWidth } = (0,TableSizeProvider/* useTableSize */.f)();
    const rowHeight = (0,react.useMemo)(()=>tableWidth <= breakpoints/* breakpoints */.AV.lg ? ROW_HEIGHT_MOBILE_WEB : ROW_HEIGHT_DESKTOP, [
        tableWidth
    ]);
    const cells = row.getVisibleCells().map((cell)=>/*#__PURE__*/ (0,jsx_runtime.jsx)(TableCell, {
            cell: cell,
            colors: colors
        }, cell.id));
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Trace["default"], {
        logPress: true,
        element: (_rowOriginal_analytics = rowOriginal.analytics) === null || _rowOriginal_analytics === void 0 ? void 0 : _rowOriginal_analytics.elementName,
        properties: {
            ...(_rowOriginal_analytics1 = rowOriginal.analytics) === null || _rowOriginal_analytics1 === void 0 ? void 0 : _rowOriginal_analytics1.properties,
            ...analyticsContext
        },
        children: "link" in rowOriginal && typeof rowOriginal.link === "string" ? /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* TableRowLink */.fQ, {
            to: rowOriginal.link,
            state: linkState,
            "data-testid": rowTestId,
            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* DataRow */.QJ, {
                height: rowHeight,
                children: cells
            })
        }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* DataRow */.QJ, {
            height: rowHeight,
            "data-testid": rowTestId,
            children: cells
        })
    });
};
const TableBody = /*#__PURE__*/ (0,react.forwardRef)(({ table, loading, error }, ref)=>{
    const rows = table.getRowModel().rows;
    if (loading || error) {
        return /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
            children: [
                Array.from({
                    length: 20
                }, (_, rowIndex)=>/*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* DataRow */.QJ, {
                        children: table.getAllColumns().map((column, columnIndex)=>/*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* CellContainer */.vQ, {
                                children: (0,lib/* flexRender */.ie)(column.columnDef.cell, {})
                            }, `skeleton-row-${rowIndex}-column-${columnIndex}`))
                    }, `skeleton-row-${rowIndex}`)),
                error && /*#__PURE__*/ (0,jsx_runtime.jsx)(ErrorModal, {
                    header: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                        i18nKey: "common.errorLoadingData.error"
                    }),
                    subtitle: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                        i18nKey: "error.dataUnavailable"
                    })
                })
            ]
        });
    }
    if (!rows.length) {
        return /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* NoDataFoundTableRow */.dv, {
            py: "$spacing20",
            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(components_text/* ThemedText */.T.BodySecondary, {
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                    i18nKey: "error.noData"
                })
            })
        });
    }
    return /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
        ref: ref,
        className: Table_cn,
        children: rows.map((row)=>/*#__PURE__*/ (0,jsx_runtime.jsx)(TableRow, {
                row: row
            }, row.id))
    });
});
TableBody.displayName = "TableBody";
function Table({ columns, data, loading, error, loadMore, maxWidth, maxHeight, defaultPinnedColumns = [], forcePinning = false }) {
    var _data;
    const [loadingMore, setLoadingMore] = (0,react.useState)(false);
    const [showScrollRightButton, setShowScrollRightButton] = (0,react.useState)(false);
    const [showScrollLeftButton, setShowScrollLeftButton] = (0,react.useState)(false);
    const colors = (0,useSporeColors.useSporeColors)();
    const [pinnedColumns, setPinnedColumns] = (0,react.useState)([]);
    const [scrollPosition, setScrollPosition] = (0,react.useState)({
        distanceFromTop: 0,
        distanceToBottom: styled/* LOAD_MORE_BOTTOM_OFFSET */.tx
    });
    const { distanceFromTop, distanceToBottom } = (0,useDebounce/* default */.Z)(scrollPosition, 125);
    const tableBodyRef = (0,react.useRef)(null);
    const lastLoadedLengthRef = (0,react.useRef)(0);
    const canLoadMore = (0,react.useRef)(true);
    const isSticky = (0,react.useMemo)(()=>!maxHeight, [
        maxHeight
    ]);
    const { parentRef, width, height, top, left } = (0,useParentSize/* default */.Z)();
    (0,react.useEffect)(()=>{
        const scrollableElement = maxHeight ? tableBodyRef.current : window;
        if (scrollableElement === null) {
            return void 0;
        }
        const updateScrollPosition = ()=>{
            if (scrollableElement instanceof HTMLDivElement) {
                const { scrollTop, scrollHeight, clientHeight } = scrollableElement;
                setScrollPosition({
                    distanceFromTop: scrollTop,
                    distanceToBottom: scrollHeight - scrollTop - clientHeight
                });
            } else {
                setScrollPosition({
                    distanceFromTop: scrollableElement.scrollY,
                    distanceToBottom: document.body.scrollHeight - scrollableElement.scrollY - scrollableElement.innerHeight
                });
            }
        };
        scrollableElement.addEventListener("scroll", updateScrollPosition);
        return ()=>scrollableElement.removeEventListener("scroll", updateScrollPosition);
    }, [
        loadMore,
        maxHeight,
        loadingMore,
        tableBodyRef
    ]);
    (0,react.useEffect)(()=>{
        if (distanceToBottom < styled/* LOAD_MORE_BOTTOM_OFFSET */.tx && !loadingMore && loadMore && canLoadMore.current && !error) {
            setLoadingMore(true);
            setScrollPosition({
                distanceFromTop: styled/* SHOW_RETURN_TO_TOP_OFFSET */.Li,
                distanceToBottom: styled/* LOAD_MORE_BOTTOM_OFFSET */.tx
            });
            loadMore({
                onComplete: ()=>{
                    var _data;
                    setLoadingMore(false);
                    if (((_data = data) === null || _data === void 0 ? void 0 : _data.length) === lastLoadedLengthRef.current) {
                        canLoadMore.current = false;
                    } else {
                        var _data1;
                        lastLoadedLengthRef.current = ((_data1 = data) === null || _data1 === void 0 ? void 0 : _data1.length) ?? 0;
                    }
                }
            });
        }
    }, [
        (_data = data) === null || _data === void 0 ? void 0 : _data.length,
        distanceFromTop,
        distanceToBottom,
        error,
        loadMore,
        loading,
        loadingMore
    ]);
    const table = (0,lib/* useReactTable */.b7)({
        columns,
        data,
        state: {
            columnPinning: {
                left: pinnedColumns
            }
        },
        getCoreRowModel: (0,build_lib/* getCoreRowModel */.sC)()
    });
    (0,react.useEffect)(()=>{
        const resizeHandler = ()=>{
            if (!defaultPinnedColumns.length) {
                return;
            }
            if (maxWidth && window.innerWidth < maxWidth || forcePinning) {
                setPinnedColumns(defaultPinnedColumns);
            } else {
                setPinnedColumns([]);
            }
        };
        resizeHandler();
        window.addEventListener("resize", resizeHandler);
        return ()=>{
            window.removeEventListener("resize", resizeHandler);
        };
    }, [
        maxWidth,
        defaultPinnedColumns,
        forcePinning,
        table
    ]);
    (0,react.useEffect)(()=>{
        var _tableBodyRef_current;
        const container = (_tableBodyRef_current = tableBodyRef.current) === null || _tableBodyRef_current === void 0 ? void 0 : _tableBodyRef_current.parentElement;
        if (!container || loading) {
            return void 0;
        }
        const horizontalScrollHandler = ()=>{
            const maxScrollLeft = container.scrollWidth - container.clientWidth;
            const nextShowScrollRightButton = container.scrollLeft < maxScrollLeft;
            if (showScrollRightButton !== nextShowScrollRightButton) {
                setShowScrollRightButton(nextShowScrollRightButton);
            }
            const nextShowScrollLeftButton = container.scrollLeft > 0;
            if (showScrollLeftButton !== nextShowScrollLeftButton) {
                setShowScrollLeftButton(nextShowScrollLeftButton);
            }
        };
        horizontalScrollHandler();
        container.addEventListener("scroll", horizontalScrollHandler);
        return ()=>{
            container.removeEventListener("scroll", horizontalScrollHandler);
        };
    }, [
        loading,
        showScrollLeftButton,
        showScrollRightButton,
        tableBodyRef
    ]);
    const headerHeight = (0,react.useMemo)(()=>{
        var _header;
        const header = document.getElementById("AppHeader");
        return ((_header = header) === null || _header === void 0 ? void 0 : _header.clientHeight) || heights/* INTERFACE_NAV_HEIGHT */.d;
    }, []);
    const scrollButtonTop = (0,react.useMemo)(()=>{
        if (maxHeight) {
            return height / 2;
        } else if (isSticky) {
            return (window.innerHeight - (headerHeight + 12)) / 2;
        }
        return 0;
    }, [
        headerHeight,
        height,
        isSticky,
        maxHeight
    ]);
    const onScrollButtonPress = (0,react.useCallback)((direction)=>()=>{
            var _tableBodyRef_current;
            const container = (_tableBodyRef_current = tableBodyRef.current) === null || _tableBodyRef_current === void 0 ? void 0 : _tableBodyRef_current.parentElement;
            if (!container) {
                return;
            }
            const numPinnedVisibleColumns = table.getLeftVisibleLeafColumns().length;
            const regularColumns = table.getAllColumns().slice(numPinnedVisibleColumns);
            const widths = regularColumns.map((column)=>column.getSize());
            const cumulativeWidths = widths.reduce((acc, current)=>{
                const lastSum = acc.length > 0 ? acc[acc.length - 1] : 0;
                return [
                    ...acc,
                    lastSum + current
                ];
            }, [
                0
            ]);
            if (direction === "left") {
                cumulativeWidths.reverse();
            }
            const nextScrollLeft = cumulativeWidths.find((width2)=>{
                if (direction === "left") {
                    return width2 < container.scrollLeft;
                }
                return width2 > container.scrollLeft;
            });
            container.scrollTo({
                left: nextScrollLeft,
                behavior: "smooth"
            });
        }, [
        table
    ]);
    const hasPinnedColumns = (0,react.useMemo)(()=>pinnedColumns.length > 0, [
        pinnedColumns
    ]);
    const tableSize = (0,react.useMemo)(()=>({
            width,
            height,
            top,
            left
        }), [
        width,
        height,
        top,
        left
    ]);
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(TableSizeProvider/* TableSizeProvider */.k, {
        value: tableSize,
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(dist.ScrollSync, {
            horizontal: true,
            children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(styled/* TableContainer */.xJ, {
                maxWidth: maxWidth,
                maxHeight: maxHeight,
                position: "relative",
                ref: parentRef,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)(styled/* TableHead */.ss, {
                        $isSticky: isSticky,
                        $top: headerHeight,
                        children: [
                            hasPinnedColumns && /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
                                        position: "absolute",
                                        top: scrollButtonTop,
                                        left: table.getLeftTotalSize(),
                                        pl: "$spacing12",
                                        zIndex: zIndexes/* zIndexes */.U.default,
                                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(ScrollButton, {
                                            onPress: onScrollButtonPress("left"),
                                            opacity: showScrollLeftButton ? 1 : 0,
                                            direction: "left"
                                        })
                                    }),
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
                                        position: "absolute",
                                        top: scrollButtonTop,
                                        right: 0,
                                        pr: "$spacing12",
                                        zIndex: zIndexes/* zIndexes */.U.default,
                                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(ScrollButton, {
                                            onPress: onScrollButtonPress("right"),
                                            opacity: showScrollRightButton ? 1 : 0,
                                            direction: "right"
                                        })
                                    }),
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* TableScrollMask */.hh, {
                                        top: isSticky ? "$spacing12" : 0,
                                        zIndex: zIndexes/* zIndexes */.U.dropdown - 1,
                                        borderTopRightRadius: "$rounded20"
                                    })
                                ]
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(dist.ScrollSyncPane, {
                                group: "table-sync",
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* HeaderRow */.VJ, {
                                    dimmed: !!error,
                                    children: table.getFlatHeaders().map((header)=>/*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* CellContainer */.vQ, {
                                            style: (0,utils/* getCommonPinningStyles */.D)(header.column, colors),
                                            children: (0,lib/* flexRender */.ie)(header.column.columnDef.header, header.getContext())
                                        }, header.id))
                                })
                            })
                        ]
                    }),
                    hasPinnedColumns && /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* TableScrollMask */.hh, {
                        zIndex: zIndexes/* zIndexes */.U.default,
                        borderBottomRightRadius: "$rounded20"
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(dist.ScrollSyncPane, {
                        group: "table-sync",
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* TableBodyContainer */.Y3, {
                            maxHeight: maxHeight ? maxHeight - headerHeight : "unset",
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(TableBody, {
                                loading: loading,
                                error: error,
                                table: table,
                                ref: tableBodyRef
                            })
                        })
                    }),
                    loadingMore && /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* LoadingIndicatorContainer */.Lw, {
                        children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(styled/* LoadingIndicator */.TF, {
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(LoadingSpinner/* default */.ZP, {}),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                    i18nKey: "common.loading"
                                })
                            ]
                        })
                    })
                ]
            })
        })
    });
}
__webpack_require__(321518);


/***/ }),

/***/ 106411:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   Bq: () => (/* binding */ StyledExternalLink),
/* harmony export */   Dd: () => (/* binding */ EllipsisText),
/* harmony export */   Hu: () => (/* binding */ HeaderSortText),
/* harmony export */   Jn: () => (/* binding */ TokenLinkCell),
/* harmony export */   Li: () => (/* binding */ SHOW_RETURN_TO_TOP_OFFSET),
/* harmony export */   Lw: () => (/* binding */ LoadingIndicatorContainer),
/* harmony export */   QJ: () => (/* binding */ DataRow),
/* harmony export */   TF: () => (/* binding */ LoadingIndicator),
/* harmony export */   VJ: () => (/* binding */ HeaderRow),
/* harmony export */   Y3: () => (/* binding */ TableBodyContainer),
/* harmony export */   _q: () => (/* binding */ TimestampCell),
/* harmony export */   cE: () => (/* binding */ TableText),
/* harmony export */   d4: () => (/* binding */ ClickableHeaderRow),
/* harmony export */   dv: () => (/* binding */ NoDataFoundTableRow),
/* harmony export */   fQ: () => (/* binding */ TableRowLink),
/* harmony export */   hh: () => (/* binding */ TableScrollMask),
/* harmony export */   iX: () => (/* binding */ HeaderArrow),
/* harmony export */   j4: () => (/* binding */ FilterHeaderRow),
/* harmony export */   qN: () => (/* binding */ HeaderCell),
/* harmony export */   ss: () => (/* binding */ TableHead),
/* harmony export */   tx: () => (/* binding */ LOAD_MORE_BOTTOM_OFFSET),
/* harmony export */   vQ: () => (/* binding */ CellContainer),
/* harmony export */   xJ: () => (/* binding */ TableContainer)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var components_AccountDrawer_MiniPortfolio_PortfolioLogo__WEBPACK_IMPORTED_MODULE_23__ = __webpack_require__(104344);
/* harmony import */ var components_Table_Cell__WEBPACK_IMPORTED_MODULE_14__ = __webpack_require__(839739);
/* harmony import */ var components_Table_TableSizeProvider__WEBPACK_IMPORTED_MODULE_12__ = __webpack_require__(457042);
/* harmony import */ var components_Table_utils__WEBPACK_IMPORTED_MODULE_16__ = __webpack_require__(708424);
/* harmony import */ var components_Tooltip__WEBPACK_IMPORTED_MODULE_17__ = __webpack_require__(919550);
/* harmony import */ var constants_tokens__WEBPACK_IMPORTED_MODULE_21__ = __webpack_require__(463690);
/* harmony import */ var graphql_data_util__WEBPACK_IMPORTED_MODULE_20__ = __webpack_require__(153152);
/* harmony import */ var hooks_Tokens__WEBPACK_IMPORTED_MODULE_22__ = __webpack_require__(846608);
/* harmony import */ var lib_styled_components__WEBPACK_IMPORTED_MODULE_8__ = __webpack_require__(893636);
/* harmony import */ var react_feather__WEBPACK_IMPORTED_MODULE_10__ = __webpack_require__(813840);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(439891);
/* harmony import */ var react_router_dom__WEBPACK_IMPORTED_MODULE_9__ = __webpack_require__(679961);
/* harmony import */ var theme_components_styles__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(350501);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(56250);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(27026);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(968781);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(920449);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_11__ = __webpack_require__(820503);
/* harmony import */ var ui_src_theme__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(473157);
/* harmony import */ var ui_src_theme__WEBPACK_IMPORTED_MODULE_13__ = __webpack_require__(15935);
/* harmony import */ var uniswap_src_features_chains_hooks_useEnabledChains__WEBPACK_IMPORTED_MODULE_18__ = __webpack_require__(974077);
/* harmony import */ var uniswap_src_features_chains_utils__WEBPACK_IMPORTED_MODULE_19__ = __webpack_require__(872765);
/* harmony import */ var uniswap_src_features_language_hooks__WEBPACK_IMPORTED_MODULE_15__ = __webpack_require__(547581);


const _cn2 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap56 _maxWidth-100px _alignItems-center ";
const _cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _height-12px ";


















const SHOW_RETURN_TO_TOP_OFFSET = 500;
const LOAD_MORE_BOTTOM_OFFSET = 50;
const TableContainer = (0,ui_src__WEBPACK_IMPORTED_MODULE_2__/* .styled */ .z)(ui_src__WEBPACK_IMPORTED_MODULE_3__.Flex, {
    centered: true,
    m: "0 auto 24px auto",
    className: "scrollbar-hidden"
});
const TableHead = (props)=>/*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(ui_src__WEBPACK_IMPORTED_MODULE_3__.Flex, {
        width: "100%",
        zIndex: ui_src_theme__WEBPACK_IMPORTED_MODULE_4__/* .zIndexes */ .U.dropdown - 2,
        top: props.$isSticky ? props.$top : "unset",
        justifyContent: "flex-end",
        backgroundColor: "$surface1",
        className: "scrollbar-hidden",
        "$platform-web": props.$isSticky ? {
            position: "sticky"
        } : {},
        children: [
            props.$isSticky && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
                className: _cn
            }),
            props.children
        ]
    });
const TableBodyContainer = (0,ui_src__WEBPACK_IMPORTED_MODULE_2__/* .styled */ .z)(ui_src__WEBPACK_IMPORTED_MODULE_5__/* .View */ .G7, {
    width: "100%",
    position: "relative",
    className: "scrollbar-hidden",
    justifyContent: "flex-start",
    borderColor: "$surface3",
    borderStyle: "solid",
    borderWidth: 1,
    borderTopWidth: 0,
    borderBottomRightRadius: "$rounded20",
    borderBottomLeftRadius: "$rounded20",
    "$platform-web": {
        overscrollBehaviorX: "none",
        overflowX: "auto",
        overflowY: "scroll"
    }
});
const LoadingIndicatorContainer = (0,ui_src__WEBPACK_IMPORTED_MODULE_2__/* .styled */ .z)(ui_src__WEBPACK_IMPORTED_MODULE_3__.Flex, {
    row: true,
    alignItems: "center",
    justifyContent: "center",
    mt: -48,
    "$platform-web": {
        position: "sticky"
    }
});
const LoadingIndicator = (0,ui_src__WEBPACK_IMPORTED_MODULE_2__/* .styled */ .z)(ui_src__WEBPACK_IMPORTED_MODULE_3__.Flex, {
    row: true,
    backgroundColor: "$accent2",
    borderRadius: "$rounded8",
    width: "fit-content",
    p: "$padding8",
    gap: "$gap8",
    height: 34,
    zIndex: ui_src_theme__WEBPACK_IMPORTED_MODULE_4__/* .zIndexes */ .U.dropdown - 10
});
const TableRow = (0,ui_src__WEBPACK_IMPORTED_MODULE_2__/* .styled */ .z)(ui_src__WEBPACK_IMPORTED_MODULE_3__.Flex, {
    row: true,
    alignItems: "center",
    width: "fit-content",
    minWidth: "100%",
    height: "100%"
});
const DataRow = (0,ui_src__WEBPACK_IMPORTED_MODULE_2__/* .styled */ .z)(TableRow, {
    hoverStyle: {
        backgroundColor: "$surface1Hovered"
    }
});
const NoDataFoundTableRow = (0,ui_src__WEBPACK_IMPORTED_MODULE_2__/* .styled */ .z)(TableRow, {
    justifyContent: "center"
});
const TableScrollMask = (0,ui_src__WEBPACK_IMPORTED_MODULE_2__/* .styled */ .z)(ui_src__WEBPACK_IMPORTED_MODULE_5__/* .View */ .G7, {
    position: "absolute",
    zIndex: ui_src_theme__WEBPACK_IMPORTED_MODULE_4__/* .zIndexes */ .U.default,
    top: 0,
    bottom: 0,
    right: 1,
    width: 20,
    pointerEvents: "none",
    background: `linear-gradient(to right, transparent, var(--surface1))`
});
const HeaderRow = (0,ui_src__WEBPACK_IMPORTED_MODULE_2__/* .styled */ .z)(TableRow, {
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "$surface3",
    borderTopRightRadius: "$rounded20",
    borderTopLeftRadius: "$rounded20",
    width: "unset",
    backgroundColor: "$surface1Hovered",
    scrollbarWidth: "none",
    className: "scrollbar-hidden",
    "$platform-web": {
        overscrollBehavior: "none",
        overflow: "auto"
    },
    variants: {
        dimmed: {
            true: {
                opacity: 0.4
            }
        }
    }
});
const CellContainer = (0,ui_src__WEBPACK_IMPORTED_MODULE_2__/* .styled */ .z)(ui_src__WEBPACK_IMPORTED_MODULE_3__.Flex, {
    grow: true,
    className: "first-child-flex-grow-0 last-child-flex-end"
});
const StyledExternalLink = (0,ui_src__WEBPACK_IMPORTED_MODULE_2__/* .styled */ .z)(ui_src__WEBPACK_IMPORTED_MODULE_6__/* .Anchor */ .e, {
    textDecorationLine: "none",
    ...theme_components_styles__WEBPACK_IMPORTED_MODULE_7__/* .ClickableTamaguiStyle */ .G,
    color: "$neutral1",
    target: "_blank",
    rel: "noopener noreferrer"
});
const StyledInternalLink = (0,lib_styled_components__WEBPACK_IMPORTED_MODULE_8__/* ["default"] */ .ZP)((0,react_router_dom__WEBPACK_IMPORTED_MODULE_9__.Link))`
  text-decoration: none;
  cursor: pointer;
  transition-duration: ${({ theme })=>theme.transition.duration.fast};
  color: ${({ theme })=>theme.neutral1};
  :hover {
    opacity: ${({ theme })=>theme.opacity.hover};
  }
  :active {
    opacity: ${({ theme })=>theme.opacity.click};
  }
`;
const TableRowLink = (0,lib_styled_components__WEBPACK_IMPORTED_MODULE_8__/* ["default"] */ .ZP)((0,react_router_dom__WEBPACK_IMPORTED_MODULE_9__.Link))`
  color: none;
  text-decoration: none;
  cursor: pointer;
`;
const ClickableHeaderRow = (0,ui_src__WEBPACK_IMPORTED_MODULE_2__/* .styled */ .z)(ui_src__WEBPACK_IMPORTED_MODULE_3__.Flex, {
    row: true,
    alignItems: "center",
    justifyContent: "flex-end",
    width: "100%",
    gap: "$gap4",
    ...theme_components_styles__WEBPACK_IMPORTED_MODULE_7__/* .ClickableTamaguiStyle */ .G
});
const HeaderArrow = (0,ui_src__WEBPACK_IMPORTED_MODULE_2__/* .styled */ .z)(react_feather__WEBPACK_IMPORTED_MODULE_10__/* ["default"] */ .Z, {
    height: 14,
    width: 14,
    color: "$neutral1",
    transform: "rotate(0deg)",
    transition: "opacity 0.08s ease-in-out",
    "$group-hover": {
        opacity: 0.5
    },
    variants: {
        orderDirection: {
            asc: {
                transform: "rotate(180deg)"
            },
            desc: {
                transform: "rotate(0deg)"
            }
        }
    }
});
const HeaderSortText = (0,ui_src__WEBPACK_IMPORTED_MODULE_2__/* .styled */ .z)(ui_src__WEBPACK_IMPORTED_MODULE_11__.Text, {
    variant: "body3",
    color: "$neutral2",
    whiteSpace: "nowrap",
    variants: {
        active: {
            true: {
                color: "$neutral1"
            }
        }
    }
});
const FilterHeaderRow = (0,ui_src__WEBPACK_IMPORTED_MODULE_2__/* .styled */ .z)(ui_src__WEBPACK_IMPORTED_MODULE_3__.Flex, {
    row: true,
    alignItems: "center",
    userSelect: "none",
    gap: "$gap4",
    animation: "fast",
    ...theme_components_styles__WEBPACK_IMPORTED_MODULE_7__/* .ClickableTamaguiStyle */ .G,
    variants: {
        clickable: {
            true: theme_components_styles__WEBPACK_IMPORTED_MODULE_7__/* .ClickableTamaguiStyle */ .G
        }
    }
});
const StyledTimestampRow = (0,ui_src__WEBPACK_IMPORTED_MODULE_2__/* .styled */ .z)(StyledExternalLink, {
    group: true,
    display: "flex",
    flexDirection: "row",
    alignItems: "center",
    gap: "$gap8",
    width: "100%",
    whiteSpace: "nowrap",
    hoverStyle: {
        opacity: 1
    }
});
const TableText = ({ children, ...props })=>{
    const { width: tableWidth } = (0,components_Table_TableSizeProvider__WEBPACK_IMPORTED_MODULE_12__/* .useTableSize */ .f)();
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_11__.Text, {
        color: "$neutral1",
        variant: tableWidth <= ui_src_theme__WEBPACK_IMPORTED_MODULE_13__/* .breakpoints */ .AV.lg ? "body3" : "body2",
        ...props,
        children: children
    });
};
const EllipsisText = ({ children, ...props })=>{
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(TableText, {
        ...props,
        whiteSpace: "nowrap",
        overflow: "hidden",
        textOverflow: "ellipsis",
        children: children
    });
};
const HeaderCell = (0,ui_src__WEBPACK_IMPORTED_MODULE_2__/* .styled */ .z)(components_Table_Cell__WEBPACK_IMPORTED_MODULE_14__/* .Cell */ .b, {
    py: "$spacing12"
});
const TimestampCell = ({ timestamp, link })=>{
    const locale = (0,uniswap_src_features_language_hooks__WEBPACK_IMPORTED_MODULE_15__.useCurrentLocale)();
    const options = {
        year: "2-digit",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit"
    };
    const fullDate = new Date(timestamp * 1e3).toLocaleString(locale, options).toLocaleLowerCase(locale).replace(/\s(am|pm)/, "$1");
    const abbreviatedTime = (0,components_Table_utils__WEBPACK_IMPORTED_MODULE_16__/* .useAbbreviatedTimeString */ .x)(timestamp * 1e3);
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(StyledTimestampRow, {
        href: link,
        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Tooltip__WEBPACK_IMPORTED_MODULE_17__/* .MouseoverTooltip */ .ud, {
            text: fullDate,
            placement: "top",
            size: components_Tooltip__WEBPACK_IMPORTED_MODULE_17__/* .TooltipSize */ .Oz.Max,
            children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(TableText, {
                children: abbreviatedTime
            })
        })
    });
};
const TokenLinkCell = ({ token, hideLogo })=>{
    var _unwrappedToken, _token_project_logo, _token_project;
    const { t } = (0,react_i18next__WEBPACK_IMPORTED_MODULE_1__.useTranslation)();
    const { defaultChainId } = (0,uniswap_src_features_chains_hooks_useEnabledChains__WEBPACK_IMPORTED_MODULE_18__.useEnabledChains)();
    const chainId = (0,uniswap_src_features_chains_utils__WEBPACK_IMPORTED_MODULE_19__.fromGraphQLChain)(token.chain) ?? defaultChainId;
    const unwrappedToken = (0,graphql_data_util__WEBPACK_IMPORTED_MODULE_20__/* .unwrapToken */ .vR)(chainId, token);
    const isNative = unwrappedToken.address === constants_tokens__WEBPACK_IMPORTED_MODULE_21__/* .NATIVE_CHAIN_ID */ .dt;
    const nativeCurrency = (0,hooks_Tokens__WEBPACK_IMPORTED_MODULE_22__/* .useCurrency */ .U8)(constants_tokens__WEBPACK_IMPORTED_MODULE_21__/* .NATIVE_CHAIN_ID */ .dt, chainId);
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(StyledInternalLink, {
        to: (0,graphql_data_util__WEBPACK_IMPORTED_MODULE_20__/* .getTokenDetailsURL */ .dG)({
            address: unwrappedToken.address,
            chain: token.chain
        }),
        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
            className: _cn2,
            children: [
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(EllipsisText, {
                    children: ((_unwrappedToken = unwrappedToken) === null || _unwrappedToken === void 0 ? void 0 : _unwrappedToken.symbol) ?? t("common.unknown").toUpperCase()
                }),
                !hideLogo && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_AccountDrawer_MiniPortfolio_PortfolioLogo__WEBPACK_IMPORTED_MODULE_23__/* .PortfolioLogo */ .V, {
                    chainId: chainId,
                    size: 20,
                    images: isNative ? void 0 : [
                        (_token_project = token.project) === null || _token_project === void 0 ? void 0 : (_token_project_logo = _token_project.logo) === null || _token_project_logo === void 0 ? void 0 : _token_project_logo.url
                    ],
                    currencies: isNative ? [
                        nativeCurrency
                    ] : void 0
                })
            ]
        })
    });
};
__webpack_require__(67355);


/***/ }),

/***/ 708424:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   D: () => (/* binding */ getCommonPinningStyles),
/* harmony export */   x: () => (/* binding */ useAbbreviatedTimeString)
/* harmony export */ });
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(439891);
/* harmony import */ var ui_src_theme__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(473157);
/* harmony import */ var ui_src_theme__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(423926);



function useAbbreviatedTimeString(timestamp) {
    const { t } = (0,react_i18next__WEBPACK_IMPORTED_MODULE_0__.useTranslation)();
    const now = Date.now();
    const timeSince = now - timestamp;
    const secondsPassed = Math.floor(timeSince / 1e3);
    const minutesPassed = Math.floor(secondsPassed / 60);
    const hoursPassed = Math.floor(minutesPassed / 60);
    const daysPassed = Math.floor(hoursPassed / 24);
    const monthsPassed = Math.floor(daysPassed / 30);
    if (monthsPassed > 0) {
        return t(`common.time.past.months.short`, {
            months: monthsPassed
        });
    } else if (daysPassed > 0) {
        return t(`common.time.past.days.short`, {
            days: daysPassed
        });
    } else if (hoursPassed > 0) {
        return t(`common.time.past.hours.short`, {
            hours: hoursPassed
        });
    } else if (minutesPassed > 0) {
        return t(`common.time.past.minutes.short`, {
            minutes: minutesPassed
        });
    } else {
        return t(`common.time.past.seconds.short`, {
            seconds: secondsPassed
        });
    }
}
function getCommonPinningStyles(column, colors) {
    const isPinned = column.getIsPinned();
    const isLastPinnedColumn = column.getIsLastColumn("left");
    return {
        left: isPinned === "left" ? `${column.getStart("left")}px` : 0,
        position: isPinned ? "sticky" : "relative",
        zIndex: isPinned ? ui_src_theme__WEBPACK_IMPORTED_MODULE_1__/* .zIndexes */ .U.default : ui_src_theme__WEBPACK_IMPORTED_MODULE_1__/* .zIndexes */ .U.background,
        background: isPinned ? `${colors.surface2.val}F2` : "transparent",
        // F2 = 95% opacity
        width: column.getSize(),
        minWidth: column.getSize(),
        maxWidth: column.getSize(),
        flexShrink: 0,
        flexGrow: 0,
        borderRight: isLastPinnedColumn ? `1px solid ${colors.surface3.val}` : void 0,
        paddingLeft: column.getIsFirstColumn() ? `${ui_src_theme__WEBPACK_IMPORTED_MODULE_2__/* .padding */ .o3.padding8}px` : 0,
        paddingRight: column.getIsLastColumn() || isLastPinnedColumn ? `${ui_src_theme__WEBPACK_IMPORTED_MODULE_2__/* .padding */ .o3.padding8}px` : 0,
        height: "100%",
        display: "flex",
        justifyContent: "center"
    };
}


/***/ }),

/***/ 582975:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   $E: () => (/* binding */ sortAscendingAtom),
/* harmony export */   AY: () => (/* binding */ sortMethodAtom),
/* harmony export */   I2: () => (/* binding */ exploreSearchStringAtom),
/* harmony export */   OX: () => (/* binding */ useSetSortMethod),
/* harmony export */   PU: () => (/* binding */ TokenSortMethod),
/* harmony export */   X3: () => (/* binding */ filterTimeAtom)
/* harmony export */ });
/* harmony import */ var graphql_data_util__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(153152);
/* harmony import */ var jotai__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(677494);
/* harmony import */ var jotai__WEBPACK_IMPORTED_MODULE_2___default = /*#__PURE__*/__webpack_require__.n(jotai__WEBPACK_IMPORTED_MODULE_2__);
/* harmony import */ var jotai_utils__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(780387);
/* harmony import */ var jotai_utils__WEBPACK_IMPORTED_MODULE_1___default = /*#__PURE__*/__webpack_require__.n(jotai_utils__WEBPACK_IMPORTED_MODULE_1__);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(566112);






var TokenSortMethod = /* @__PURE__ */ ((TokenSortMethod2)=>{
    TokenSortMethod2["FULLY_DILUTED_VALUATION"] = "FDV";
    TokenSortMethod2["PRICE"] = "Price";
    TokenSortMethod2["VOLUME"] = "Volume";
    TokenSortMethod2["HOUR_CHANGE"] = "1 hour";
    TokenSortMethod2["DAY_CHANGE"] = "1 day";
    return TokenSortMethod2;
})(TokenSortMethod || {});
const exploreSearchStringAtom = (0,jotai_utils__WEBPACK_IMPORTED_MODULE_1__.atomWithReset)("");
const filterTimeAtom = (0,jotai__WEBPACK_IMPORTED_MODULE_2__.atom)(graphql_data_util__WEBPACK_IMPORTED_MODULE_3__/* .TimePeriod */ .XH.DAY);
const sortMethodAtom = (0,jotai__WEBPACK_IMPORTED_MODULE_2__.atom)("Volume" /* VOLUME */ );
const sortAscendingAtom = (0,jotai__WEBPACK_IMPORTED_MODULE_2__.atom)(false);
function useSetSortMethod(newSortMethod) {
    const [sortMethod, setSortMethod] = (0,jotai__WEBPACK_IMPORTED_MODULE_2__.useAtom)(sortMethodAtom);
    const setSortAscending = (0,jotai__WEBPACK_IMPORTED_MODULE_2__.useSetAtom)(sortAscendingAtom);
    return (0,react__WEBPACK_IMPORTED_MODULE_0__.useCallback)(()=>{
        if (sortMethod === newSortMethod) {
            setSortAscending((sortAscending)=>!sortAscending);
        } else {
            setSortMethod(newSortMethod);
            setSortAscending(false);
        }
    }, [
        sortMethod,
        setSortMethod,
        setSortAscending,
        newSortMethod
    ]);
}


/***/ }),

/***/ 920881:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   DF: () => (/* binding */ calculate1DVolOverTvl),
/* harmony export */   ay: () => (/* binding */ PoolSortFields),
/* harmony export */   r6: () => (/* binding */ calculateApr),
/* harmony export */   s$: () => (/* binding */ sortPools),
/* harmony export */   y9: () => (/* binding */ V2_BIPS)
/* harmony export */ });
/* harmony import */ var _uniswap_sdk_core__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(100760);
/* harmony import */ var graphql_data_util__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(153152);
/* harmony import */ var uniswap_src_constants_misc__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(272756);




function sortPools(pools, sortState) {
    return pools.sort((a, b)=>{
        switch(sortState.sortBy){
            case "1 day volume/TVL" /* VolOverTvl */ :
                return sortState.sortDirection === graphql_data_util__WEBPACK_IMPORTED_MODULE_1__/* .OrderDirection */ .N9.Desc ? b.volOverTvl - a.volOverTvl : a.volOverTvl - b.volOverTvl;
            case "1 day volume" /* Volume24h */ :
                return sortState.sortDirection === graphql_data_util__WEBPACK_IMPORTED_MODULE_1__/* .OrderDirection */ .N9.Desc ? b.volume24h - a.volume24h : a.volume24h - b.volume24h;
            case "30 day volume" /* Volume30D */ :
                return sortState.sortDirection === graphql_data_util__WEBPACK_IMPORTED_MODULE_1__/* .OrderDirection */ .N9.Desc ? b.volume30d - a.volume30d : a.volume30d - b.volume30d;
            case "APR" /* Apr */ :
                return sortState.sortDirection === graphql_data_util__WEBPACK_IMPORTED_MODULE_1__/* .OrderDirection */ .N9.Desc ? b.apr.greaterThan(a.apr) ? 1 : -1 : a.apr.greaterThan(b.apr) ? 1 : -1;
            default:
                return sortState.sortDirection === graphql_data_util__WEBPACK_IMPORTED_MODULE_1__/* .OrderDirection */ .N9.Desc ? b.tvl - a.tvl : a.tvl - b.tvl;
        }
    });
}
function calculate1DVolOverTvl(volume24h, tvl) {
    if (!volume24h || !tvl) {
        return void 0;
    }
    return volume24h / tvl;
}
function calculateApr(volume24h, tvl, feeTier) {
    if (!volume24h || !feeTier || !tvl || !Math.round(tvl)) {
        return new _uniswap_sdk_core__WEBPACK_IMPORTED_MODULE_0__.Percent(0);
    }
    return new _uniswap_sdk_core__WEBPACK_IMPORTED_MODULE_0__.Percent(Math.round(volume24h * (feeTier / (uniswap_src_constants_misc__WEBPACK_IMPORTED_MODULE_2__.BIPS_BASE * 100)) * 365), Math.round(tvl));
}
const V2_BIPS = 3e3;
var PoolSortFields = /* @__PURE__ */ ((PoolSortFields2)=>{
    PoolSortFields2["TVL"] = "TVL";
    PoolSortFields2["Apr"] = "APR";
    PoolSortFields2["RewardApr"] = "Reward APR";
    PoolSortFields2["Volume24h"] = "1 day volume";
    PoolSortFields2["Volume30D"] = "30 day volume";
    PoolSortFields2["VolOverTvl"] = "1 day volume/TVL";
    return PoolSortFields2;
})(PoolSortFields || {});


/***/ }),

/***/ 417907:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   Z: () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(566112);


const useSimplePagination = ()=>{
    const [page, incrementPage] = (0,react__WEBPACK_IMPORTED_MODULE_0__.useReducer)((current)=>current + 1, 1);
    const loadMore = (0,react__WEBPACK_IMPORTED_MODULE_0__.useCallback)(({ onComplete })=>{
        var _onComplete;
        incrementPage();
        (_onComplete = onComplete) === null || _onComplete === void 0 ? void 0 : _onComplete();
    }, []);
    return {
        page,
        loadMore
    };
};
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = (useSimplePagination);


/***/ }),

/***/ 304062:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   Z: () => (__WEBPACK_DEFAULT_EXPORT__),
/* harmony export */   y: () => (/* binding */ exploreProtocolVersionFilterAtom)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(630699);
/* harmony import */ var components_DropdownSelector__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(391492);
/* harmony import */ var components_Liquidity_utils__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(643054);
/* harmony import */ var jotai__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(677494);
/* harmony import */ var jotai__WEBPACK_IMPORTED_MODULE_4___default = /*#__PURE__*/__webpack_require__.n(jotai__WEBPACK_IMPORTED_MODULE_4__);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(566112);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(439891);
/* harmony import */ var ui_src_components_icons_Check__WEBPACK_IMPORTED_MODULE_8__ = __webpack_require__(666778);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(761321);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_11__ = __webpack_require__(820503);
/* harmony import */ var uniswap_src_features_telemetry_Trace__WEBPACK_IMPORTED_MODULE_9__ = __webpack_require__(720720);
/* harmony import */ var uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_10__ = __webpack_require__(478350);
/* harmony import */ var uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_10___default = /*#__PURE__*/__webpack_require__.n(uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_10__);


const _cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column ";










const exploreProtocolVersionFilterAtom = (0,jotai__WEBPACK_IMPORTED_MODULE_4__.atom)(_uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_1__/* .ProtocolVersion */ .Qe.UNSPECIFIED);
const PROTOCOL_VERSIONS = [
    _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_1__/* .ProtocolVersion */ .Qe.UNSPECIFIED,
    _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_1__/* .ProtocolVersion */ .Qe.V4,
    _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_1__/* .ProtocolVersion */ .Qe.V3,
    _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_1__/* .ProtocolVersion */ .Qe.V2
];
function ProtocolFilter() {
    const { t } = (0,react_i18next__WEBPACK_IMPORTED_MODULE_3__.useTranslation)();
    const [open, setOpen] = (0,react__WEBPACK_IMPORTED_MODULE_2__.useState)(false);
    const [selectedProtocol, setSelectedProtocol] = (0,jotai__WEBPACK_IMPORTED_MODULE_4__.useAtom)(exploreProtocolVersionFilterAtom);
    const media = (0,ui_src__WEBPACK_IMPORTED_MODULE_5__/* .useMedia */ .GS)();
    const onVersionChange = (0,react__WEBPACK_IMPORTED_MODULE_2__.useCallback)((protocol)=>{
        setSelectedProtocol(protocol);
        setOpen(false);
    }, [
        setSelectedProtocol
    ]);
    const versionFilterOptions = (0,react__WEBPACK_IMPORTED_MODULE_2__.useMemo)(()=>{
        return PROTOCOL_VERSIONS.map((option)=>/*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(components_DropdownSelector__WEBPACK_IMPORTED_MODULE_6__/* .InternalMenuItem */ .f, {
                onPress: ()=>onVersionChange(option),
                children: [
                    option === _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_1__/* .ProtocolVersion */ .Qe.UNSPECIFIED ? t("common.all") : (0,components_Liquidity_utils__WEBPACK_IMPORTED_MODULE_7__/* .getProtocolVersionLabel */ .uR)(option),
                    selectedProtocol === option && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src_components_icons_Check__WEBPACK_IMPORTED_MODULE_8__.Check, {
                        size: 16,
                        color: "$accent1"
                    })
                ]
            }, `ExplorePools-version-${option}`));
    }, [
        selectedProtocol,
        onVersionChange,
        t
    ]);
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
        className: _cn,
        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(uniswap_src_features_telemetry_Trace__WEBPACK_IMPORTED_MODULE_9__["default"], {
            modal: uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_10__.ModalName.ExploreProtocolFilter,
            children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_DropdownSelector__WEBPACK_IMPORTED_MODULE_6__/* .DropdownSelector */ .u, {
                isOpen: open,
                toggleOpen: ()=>setOpen((prev)=>!prev),
                menuLabel: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_11__.Text, {
                    variant: "buttonLabel3",
                    width: "max-content",
                    children: selectedProtocol === _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_1__/* .ProtocolVersion */ .Qe.UNSPECIFIED ? t("common.protocol") : (0,components_Liquidity_utils__WEBPACK_IMPORTED_MODULE_7__/* .getProtocolVersionLabel */ .uR)(selectedProtocol)
                }),
                dropdownStyle: {
                    width: 160
                },
                buttonStyle: {
                    height: 40,
                    width: "max-content"
                },
                allowFlip: true,
                alignRight: !media.lg,
                children: versionFilterOptions
            })
        })
    });
}
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = (ProtocolFilter);
__webpack_require__(112357);


/***/ }),

/***/ 751624:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {


// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  QP: () => (/* binding */ ExploreContext),
  $O: () => (/* binding */ ExploreContextProvider),
  Kw: () => (/* binding */ TABLE_PAGE_SIZE),
  fB: () => (/* binding */ giveExploreStatDefaultValue)
});

// EXTERNAL MODULE: ../../node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(384250);
// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/rest/base.ts
var base = __webpack_require__(331571);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/rest/exploreStats.ts
var exploreStats = __webpack_require__(555227);
// EXTERNAL MODULE: ../../node_modules/@connectrpc/connect-query/dist/esm/use-query.js
var use_query = __webpack_require__(40622);
// EXTERNAL MODULE: ../../node_modules/@tanstack/react-query/build/modern/useQuery.js
var useQuery = __webpack_require__(493014);
// EXTERNAL MODULE: ../../node_modules/@uniswap/client-explore/dist/uniswap/explore/v1/service-ExploreStatsService_connectquery.js
var service_ExploreStatsService_connectquery = __webpack_require__(982244);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/rest/fixtures/fetchConnectRestExploreFixture.ts + 1 modules
var fetchConnectRestExploreFixture = __webpack_require__(142384);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/rest/restFixtureBranch.ts + 1 modules
var restFixtureBranch = __webpack_require__(602114);
// EXTERNAL MODULE: ../../packages/utilities/src/time/time.ts + 1 modules
var time = __webpack_require__(87602);
;// CONCATENATED MODULE: ../../packages/uniswap/src/data/rest/protocolStats.ts








function useProtocolStatsQuery(input, enabled = true) {
    var _input, _input1;
    const chainKey = ((_input = input) === null || _input === void 0 ? void 0 : _input.chainId) ?? "";
    const chainIdForFixture = ((_input1 = input) === null || _input1 === void 0 ? void 0 : _input1.chainId) !== void 0 && input.chainId !== null ? String(input.chainId) : void 0;
    const liveEnabled = (0,base.restQueryEnabled)(input, enabled);
    const { useFixtureBranch, useLiveBranch } = (0,restFixtureBranch.useExploreRestFixtureBranch)(chainIdForFixture, liveEnabled);
    const fixtureQuery = (0,useQuery/* useQuery */.a)({
        queryKey: [
            "connectRestFixture",
            "ProtocolStats",
            chainKey
        ],
        queryFn: ()=>{
            var _input;
            return (0,fetchConnectRestExploreFixture/* fetchProtocolStatsFixture */.df)((_input = input) === null || _input === void 0 ? void 0 : _input.chainId);
        },
        enabled: useFixtureBranch && liveEnabled,
        staleTime: Number.POSITIVE_INFINITY,
        gcTime: time.REACT_QUERY_GC_TIME_FOREVER_MS,
        retry: false
    });
    const liveQuery = (0,use_query/* useQuery */.a)(service_ExploreStatsService_connectquery/* protocolStats */.yr, input, {
        transport: base.uniswapGetTransport,
        enabled: useLiveBranch,
        callOptions: {
            timeoutMs: time.CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS
        }
    });
    return useFixtureBranch ? fixtureQuery : liveQuery;
}

// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/hooks/useSupportedChainId.ts
var useSupportedChainId = __webpack_require__(432623);
;// CONCATENATED MODULE: ./src/state/explore/index.tsx







const giveExploreStatDefaultValue = (value, defaultValue = 0)=>{
    return value ?? defaultValue;
};
const ExploreContext = /*#__PURE__*/ (0,react.createContext)({
    exploreStats: {
        data: void 0,
        isLoading: false,
        error: false
    },
    protocolStats: {
        data: void 0,
        isLoading: false,
        error: false
    }
});
const TABLE_PAGE_SIZE = 20;
function ExploreContextProvider({ chainId, children }) {
    var _chainId, _chainId1;
    const isSupportedChain = (0,useSupportedChainId.useIsSupportedChainId)(chainId);
    const { data: exploreStatsData, isLoading: exploreStatsLoading, error: exploreStatsError } = (0,exploreStats.useExploreStatsQuery)({
        chainId: isSupportedChain ? (_chainId = chainId) === null || _chainId === void 0 ? void 0 : _chainId.toString() : base.ALL_NETWORKS_ARG
    });
    const { data: protocolStatsData, isLoading: protocolStatsLoading, error: protocolStatsError } = useProtocolStatsQuery({
        chainId: isSupportedChain ? (_chainId1 = chainId) === null || _chainId1 === void 0 ? void 0 : _chainId1.toString() : base.ALL_NETWORKS_ARG
    });
    const exploreContext = (0,react.useMemo)(()=>{
        return {
            exploreStats: {
                data: exploreStatsData,
                isLoading: exploreStatsLoading,
                error: !!exploreStatsError
            },
            protocolStats: {
                data: protocolStatsData,
                isLoading: protocolStatsLoading,
                error: !!protocolStatsError
            }
        };
    }, [
        exploreStatsData,
        exploreStatsError,
        exploreStatsLoading,
        protocolStatsData,
        protocolStatsError,
        protocolStatsLoading
    ]);
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(ExploreContext.Provider, {
        value: exploreContext,
        children: children
    });
}


/***/ }),

/***/ 5672:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   P: () => (/* binding */ useExploreContextTopPools),
/* harmony export */   v: () => (/* binding */ useTopPools)
/* harmony export */ });
/* harmony import */ var _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(630699);
/* harmony import */ var components_Tokens_state__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(582975);
/* harmony import */ var graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(920881);
/* harmony import */ var graphql_data_util__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(153152);
/* harmony import */ var jotai__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(677494);
/* harmony import */ var jotai__WEBPACK_IMPORTED_MODULE_2___default = /*#__PURE__*/__webpack_require__.n(jotai__WEBPACK_IMPORTED_MODULE_2__);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(566112);
/* harmony import */ var state_explore__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(751624);








function useFilteredPools(pools) {
    const filterString = (0,jotai__WEBPACK_IMPORTED_MODULE_2__.useAtomValue)(components_Tokens_state__WEBPACK_IMPORTED_MODULE_3__/* .exploreSearchStringAtom */ .I2);
    const lowercaseFilterString = (0,react__WEBPACK_IMPORTED_MODULE_1__.useMemo)(()=>filterString.toLowerCase(), [
        filterString
    ]);
    return (0,react__WEBPACK_IMPORTED_MODULE_1__.useMemo)(()=>{
        var _pools;
        return (_pools = pools) === null || _pools === void 0 ? void 0 : _pools.filter((pool)=>{
            var _pool_token0_symbol, _pool_token0, _pool_token1_symbol, _pool_token1, _pool_token0_address, _pool_token01, _pool_token1_address, _pool_token11, _pool_token02, _pool_token12;
            const addressIncludesFilterString = pool.id.toLowerCase().includes(lowercaseFilterString);
            const token0IncludesFilterString = (_pool_token0 = pool.token0) === null || _pool_token0 === void 0 ? void 0 : (_pool_token0_symbol = _pool_token0.symbol) === null || _pool_token0_symbol === void 0 ? void 0 : _pool_token0_symbol.toLowerCase().includes(lowercaseFilterString);
            const token1IncludesFilterString = (_pool_token1 = pool.token1) === null || _pool_token1 === void 0 ? void 0 : (_pool_token1_symbol = _pool_token1.symbol) === null || _pool_token1_symbol === void 0 ? void 0 : _pool_token1_symbol.toLowerCase().includes(lowercaseFilterString);
            const token0HashIncludesFilterString = (_pool_token01 = pool.token0) === null || _pool_token01 === void 0 ? void 0 : (_pool_token0_address = _pool_token01.address) === null || _pool_token0_address === void 0 ? void 0 : _pool_token0_address.toLowerCase().includes(lowercaseFilterString);
            const token1HashIncludesFilterString = (_pool_token11 = pool.token1) === null || _pool_token11 === void 0 ? void 0 : (_pool_token1_address = _pool_token11.address) === null || _pool_token1_address === void 0 ? void 0 : _pool_token1_address.toLowerCase().includes(lowercaseFilterString);
            const poolName = `${(_pool_token02 = pool.token0) === null || _pool_token02 === void 0 ? void 0 : _pool_token02.symbol}/${(_pool_token12 = pool.token1) === null || _pool_token12 === void 0 ? void 0 : _pool_token12.symbol}`.toLowerCase();
            const poolNameIncludesFilterString = poolName.includes(lowercaseFilterString);
            return token0IncludesFilterString || token1IncludesFilterString || addressIncludesFilterString || token0HashIncludesFilterString || token1HashIncludesFilterString || poolNameIncludesFilterString;
        });
    }, [
        lowercaseFilterString,
        pools
    ]);
}
function sortPools(sortState, pools) {
    var _pools;
    return (_pools = pools) === null || _pools === void 0 ? void 0 : _pools.sort((a, b)=>{
        switch(sortState.sortBy){
            case graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_4__/* .PoolSortFields */ .ay.VolOverTvl:
                var _b, _a, _a1, _b1;
                return sortState.sortDirection === graphql_data_util__WEBPACK_IMPORTED_MODULE_5__/* .OrderDirection */ .N9.Desc ? (((_b = b) === null || _b === void 0 ? void 0 : _b.volOverTvl) ?? 0) - (((_a = a) === null || _a === void 0 ? void 0 : _a.volOverTvl) ?? 0) : (((_a1 = a) === null || _a1 === void 0 ? void 0 : _a1.volOverTvl) ?? 0) - (((_b1 = b) === null || _b1 === void 0 ? void 0 : _b1.volOverTvl) ?? 0);
            case graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_4__/* .PoolSortFields */ .ay.Volume24h:
                var _b_volume1Day, _b2, _a_volume1Day, _a2, _a_volume1Day1, _a3, _b_volume1Day1, _b3;
                return sortState.sortDirection === graphql_data_util__WEBPACK_IMPORTED_MODULE_5__/* .OrderDirection */ .N9.Desc ? (0,state_explore__WEBPACK_IMPORTED_MODULE_6__/* .giveExploreStatDefaultValue */ .fB)((_b2 = b) === null || _b2 === void 0 ? void 0 : (_b_volume1Day = _b2.volume1Day) === null || _b_volume1Day === void 0 ? void 0 : _b_volume1Day.value) - (0,state_explore__WEBPACK_IMPORTED_MODULE_6__/* .giveExploreStatDefaultValue */ .fB)((_a2 = a) === null || _a2 === void 0 ? void 0 : (_a_volume1Day = _a2.volume1Day) === null || _a_volume1Day === void 0 ? void 0 : _a_volume1Day.value) : (0,state_explore__WEBPACK_IMPORTED_MODULE_6__/* .giveExploreStatDefaultValue */ .fB)((_a3 = a) === null || _a3 === void 0 ? void 0 : (_a_volume1Day1 = _a3.volume1Day) === null || _a_volume1Day1 === void 0 ? void 0 : _a_volume1Day1.value) - (0,state_explore__WEBPACK_IMPORTED_MODULE_6__/* .giveExploreStatDefaultValue */ .fB)((_b3 = b) === null || _b3 === void 0 ? void 0 : (_b_volume1Day1 = _b3.volume1Day) === null || _b_volume1Day1 === void 0 ? void 0 : _b_volume1Day1.value);
            case graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_4__/* .PoolSortFields */ .ay.Volume30D:
                var _b_volume30Day, _a_volume30Day, _a_volume30Day1, _b_volume30Day1;
                return sortState.sortDirection === graphql_data_util__WEBPACK_IMPORTED_MODULE_5__/* .OrderDirection */ .N9.Desc ? (0,state_explore__WEBPACK_IMPORTED_MODULE_6__/* .giveExploreStatDefaultValue */ .fB)((_b_volume30Day = b.volume30Day) === null || _b_volume30Day === void 0 ? void 0 : _b_volume30Day.value) - (0,state_explore__WEBPACK_IMPORTED_MODULE_6__/* .giveExploreStatDefaultValue */ .fB)((_a_volume30Day = a.volume30Day) === null || _a_volume30Day === void 0 ? void 0 : _a_volume30Day.value) : (0,state_explore__WEBPACK_IMPORTED_MODULE_6__/* .giveExploreStatDefaultValue */ .fB)((_a_volume30Day1 = a.volume30Day) === null || _a_volume30Day1 === void 0 ? void 0 : _a_volume30Day1.value) - (0,state_explore__WEBPACK_IMPORTED_MODULE_6__/* .giveExploreStatDefaultValue */ .fB)((_b_volume30Day1 = b.volume30Day) === null || _b_volume30Day1 === void 0 ? void 0 : _b_volume30Day1.value);
            case graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_4__/* .PoolSortFields */ .ay.Apr:
                return sortState.sortDirection === graphql_data_util__WEBPACK_IMPORTED_MODULE_5__/* .OrderDirection */ .N9.Desc ? b.apr.greaterThan(a.apr) ? 1 : -1 : a.apr.greaterThan(b.apr) ? 1 : -1;
            case graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_4__/* .PoolSortFields */ .ay.RewardApr:
                return sortState.sortDirection === graphql_data_util__WEBPACK_IMPORTED_MODULE_5__/* .OrderDirection */ .N9.Desc ? (b.boostedApr ?? 0) - (a.boostedApr ?? 0) : (a.boostedApr ?? 0) - (b.boostedApr ?? 0);
            default:
                var _b_totalLiquidity, _b4, _a_totalLiquidity, _a4, _a_totalLiquidity1, _a5, _b_totalLiquidity1, _b5;
                return sortState.sortDirection === graphql_data_util__WEBPACK_IMPORTED_MODULE_5__/* .OrderDirection */ .N9.Desc ? (0,state_explore__WEBPACK_IMPORTED_MODULE_6__/* .giveExploreStatDefaultValue */ .fB)((_b4 = b) === null || _b4 === void 0 ? void 0 : (_b_totalLiquidity = _b4.totalLiquidity) === null || _b_totalLiquidity === void 0 ? void 0 : _b_totalLiquidity.value) - (0,state_explore__WEBPACK_IMPORTED_MODULE_6__/* .giveExploreStatDefaultValue */ .fB)((_a4 = a) === null || _a4 === void 0 ? void 0 : (_a_totalLiquidity = _a4.totalLiquidity) === null || _a_totalLiquidity === void 0 ? void 0 : _a_totalLiquidity.value) : (0,state_explore__WEBPACK_IMPORTED_MODULE_6__/* .giveExploreStatDefaultValue */ .fB)((_a5 = a) === null || _a5 === void 0 ? void 0 : (_a_totalLiquidity1 = _a5.totalLiquidity) === null || _a_totalLiquidity1 === void 0 ? void 0 : _a_totalLiquidity1.value) - (0,state_explore__WEBPACK_IMPORTED_MODULE_6__/* .giveExploreStatDefaultValue */ .fB)((_b5 = b) === null || _b5 === void 0 ? void 0 : (_b_totalLiquidity1 = _b5.totalLiquidity) === null || _b_totalLiquidity1 === void 0 ? void 0 : _b_totalLiquidity1.value);
        }
    });
}
function convertPoolStatsToPoolStat(poolStats) {
    var _poolStats_volume1Day, _poolStats_totalLiquidity, _poolStats_volume1Day1, _poolStats_totalLiquidity1, _poolStats_hook;
    return {
        ...poolStats,
        apr: (0,graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_4__/* .calculateApr */ .r6)((0,state_explore__WEBPACK_IMPORTED_MODULE_6__/* .giveExploreStatDefaultValue */ .fB)((_poolStats_volume1Day = poolStats.volume1Day) === null || _poolStats_volume1Day === void 0 ? void 0 : _poolStats_volume1Day.value), (0,state_explore__WEBPACK_IMPORTED_MODULE_6__/* .giveExploreStatDefaultValue */ .fB)((_poolStats_totalLiquidity = poolStats.totalLiquidity) === null || _poolStats_totalLiquidity === void 0 ? void 0 : _poolStats_totalLiquidity.value), poolStats.feeTier ?? graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_4__/* .V2_BIPS */ .y9),
        boostedApr: poolStats.boostedApr,
        feeTier: poolStats.feeTier ?? graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_4__/* .V2_BIPS */ .y9,
        volOverTvl: (0,graphql_data_pools_useTopPools__WEBPACK_IMPORTED_MODULE_4__/* .calculate1DVolOverTvl */ .DF)((_poolStats_volume1Day1 = poolStats.volume1Day) === null || _poolStats_volume1Day1 === void 0 ? void 0 : _poolStats_volume1Day1.value, (_poolStats_totalLiquidity1 = poolStats.totalLiquidity) === null || _poolStats_totalLiquidity1 === void 0 ? void 0 : _poolStats_totalLiquidity1.value),
        hookAddress: (_poolStats_hook = poolStats.hook) === null || _poolStats_hook === void 0 ? void 0 : _poolStats_hook.address
    };
}
function getPoolDataByProtocol(data, protocol) {
    switch(protocol){
        case _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_0__/* .ProtocolVersion */ .Qe.V2:
            var _data_stats, _data;
            return (_data = data) === null || _data === void 0 ? void 0 : (_data_stats = _data.stats) === null || _data_stats === void 0 ? void 0 : _data_stats.poolStatsV2;
        case _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_0__/* .ProtocolVersion */ .Qe.V3:
            var _data_stats1, _data1;
            return (_data1 = data) === null || _data1 === void 0 ? void 0 : (_data_stats1 = _data1.stats) === null || _data_stats1 === void 0 ? void 0 : _data_stats1.poolStatsV3;
        case _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_0__/* .ProtocolVersion */ .Qe.V4:
            var _data_stats2, _data2;
            return (_data2 = data) === null || _data2 === void 0 ? void 0 : (_data_stats2 = _data2.stats) === null || _data_stats2 === void 0 ? void 0 : _data_stats2.poolStatsV4;
        default:
            var _data_stats3, _data3;
            return (_data3 = data) === null || _data3 === void 0 ? void 0 : (_data_stats3 = _data3.stats) === null || _data_stats3 === void 0 ? void 0 : _data_stats3.poolStats;
    }
}
function useExploreContextTopPools(sortState, protocol) {
    const { exploreStats: { data, isLoading, error: isError } } = (0,react__WEBPACK_IMPORTED_MODULE_1__.useContext)(state_explore__WEBPACK_IMPORTED_MODULE_6__/* .ExploreContext */ .QP);
    return useTopPools({
        data,
        isLoading,
        isError
    }, sortState, protocol);
}
function useTopPools(topPoolData, sortState, protocol) {
    const { data, isLoading, isError } = topPoolData;
    const poolStatsByProtocol = getPoolDataByProtocol(data, protocol);
    const { sortedPoolStats, boostedPoolStats } = (0,react__WEBPACK_IMPORTED_MODULE_1__.useMemo)(()=>{
        var _poolStatsByProtocol, _sortedPools;
        const poolStats = (_poolStatsByProtocol = poolStatsByProtocol) === null || _poolStatsByProtocol === void 0 ? void 0 : _poolStatsByProtocol.map((poolStat)=>convertPoolStatsToPoolStat(poolStat));
        const sortedPools = sortPools(sortState, poolStats);
        const boostedPools = (_sortedPools = sortedPools) === null || _sortedPools === void 0 ? void 0 : _sortedPools.filter((pool)=>typeof pool.boostedApr === "number" && pool.boostedApr > 0).sort((a, b)=>(b.boostedApr ?? 0) - (a.boostedApr ?? 0));
        return {
            sortedPoolStats: sortedPools,
            boostedPoolStats: boostedPools
        };
    }, [
        poolStatsByProtocol,
        sortState
    ]);
    const filteredPoolStats = useFilteredPools(sortedPoolStats);
    return {
        topPools: filteredPoolStats,
        topBoostedPools: boostedPoolStats,
        isLoading,
        isError
    };
}


/***/ }),

/***/ 849581:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   o: () => (/* binding */ ArrowRight)
/* harmony export */ });
/* unused harmony export AnimatedArrowRight */
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var react_native_svg__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(7182);
/* harmony import */ var _factories_createIcon__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(619695);




const [ArrowRight, AnimatedArrowRight] = (0,_factories_createIcon__WEBPACK_IMPORTED_MODULE_2__/* .createIcon */ .I)({
    name: "ArrowRight",
    getIcon: (props)=>/*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_native_svg__WEBPACK_IMPORTED_MODULE_1__/* .Svg */ .ny, {
            viewBox: "0 0 18 18",
            fill: "none",
            ...props,
            children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_native_svg__WEBPACK_IMPORTED_MODULE_1__/* .Path */ .y$, {
                d: "M9.79261 16.1108L17.5398 8.36364L9.79261 0.616477L8.25852 2.15057L13.3807 7.25568H0V9.47159H13.3807L8.25852 14.5852L9.79261 16.1108Z",
                fill: "currentColor"
            })
        }),
    defaultFill: "#333639"
});


/***/ })

}]);