"use strict";
(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[9315],{

/***/ 451244:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 57433:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 577332:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   MX: () => (/* binding */ ExpandoRowHeader),
/* harmony export */   pU: () => (/* binding */ EXPANDO_ROW_HEADER_HEIGHT),
/* harmony export */   tw: () => (/* binding */ ExpandoRow)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(566112);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(439891);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(27026);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(820503);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(725563);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_8__ = __webpack_require__(429697);
/* harmony import */ var ui_src_components_icons_RotatableChevron__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(30354);
/* harmony import */ var utilities_src_time_timing__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(711246);







const EXPANDO_ROW_HEADER_HEIGHT = 56;
function ExpandoRowHeader({ title, numItems, isExpanded, toggle }) {
    const { t } = (0,react_i18next__WEBPACK_IMPORTED_MODULE_2__.useTranslation)();
    const titleWithFallback = title ?? t("common.hidden");
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(ui_src__WEBPACK_IMPORTED_MODULE_3__.Flex, {
        row: true,
        justifyContent: "space-between",
        alignItems: "center",
        height: EXPANDO_ROW_HEADER_HEIGHT,
        px: "$spacing16",
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_4__.Text, {
                variant: "subheading2",
                color: "$neutral2",
                children: `${titleWithFallback} (${numItems})`
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_5__/* .Button */ .z, {
                fill: false,
                icon: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src_components_icons_RotatableChevron__WEBPACK_IMPORTED_MODULE_6__.RotatableChevron, {
                    color: "$neutral2",
                    animation: "200ms",
                    direction: isExpanded ? "up" : "down"
                }),
                iconPosition: "after",
                size: "small",
                emphasis: "secondary",
                onPress: toggle,
                children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_5__/* .Button */ .z.Text, {
                    color: "$neutral2",
                    children: isExpanded ? t("common.hide.button") : t("common.show.button")
                })
            })
        ]
    });
}
function ExpandoRow({ title, numItems, isExpanded, toggle, children, enableOverflow = false }) {
    const [allowOverflow, setAllowOverflow] = (0,react__WEBPACK_IMPORTED_MODULE_1__.useState)(false);
    (0,utilities_src_time_timing__WEBPACK_IMPORTED_MODULE_7__.useTimeout)(()=>{
        if (enableOverflow && isExpanded) {
            setAllowOverflow(true);
        }
    }, enableOverflow && isExpanded ? 300 : void 0);
    (0,react__WEBPACK_IMPORTED_MODULE_1__.useEffect)(()=>{
        if (!isExpanded) {
            setAllowOverflow(false);
        }
    }, [
        isExpanded
    ]);
    if (numItems === 0) {
        return null;
    }
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.Fragment, {
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ExpandoRowHeader, {
                title: title,
                numItems: numItems,
                isExpanded: isExpanded,
                toggle: toggle
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_8__/* .HeightAnimator */ .I, {
                open: isExpanded,
                overflow: allowOverflow ? "visible" : "hidden",
                children: children
            })
        ]
    });
}


/***/ }),

/***/ 579315:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

// ESM COMPAT FLAG
__webpack_require__.r(__webpack_exports__);

// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  "default": () => (/* binding */ Tokens)
});

// EXTERNAL MODULE: ../../node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(384250);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/events.ts
var events = __webpack_require__(478350);
// EXTERNAL MODULE: ./src/components/AccountDrawer/MiniPortfolio/ExpandoRow.tsx
var ExpandoRow = __webpack_require__(577332);
// EXTERNAL MODULE: ./src/components/AccountDrawer/MiniPortfolio/PortfolioLogo.tsx + 1 modules
var PortfolioLogo = __webpack_require__(104344);
// EXTERNAL MODULE: ./src/components/AccountDrawer/MiniPortfolio/PortfolioRow.tsx
var PortfolioRow = __webpack_require__(550062);
// EXTERNAL MODULE: ./src/components/AccountDrawer/MiniPortfolio/hooks.ts
var hooks = __webpack_require__(501739);
;// CONCATENATED MODULE: ./src/components/AccountDrawer/MiniPortfolio/Tokens/tokensTabListItems.ts

function buildTokensTabListItems({ visibleBalances, hiddenBalances, showHiddenTokens }) {
    const items = visibleBalances.map((tokenBalance)=>({
            kind: "token",
            tokenBalance,
            key: tokenBalance.id
        }));
    if (hiddenBalances.length === 0) {
        return items;
    }
    items.push({
        kind: "hiddenHeader",
        numItems: hiddenBalances.length,
        key: "hidden-header"
    });
    if (showHiddenTokens) {
        for (const tokenBalance of hiddenBalances){
            items.push({
                kind: "token",
                tokenBalance,
                key: tokenBalance.id
            });
        }
    }
    return items;
}

// EXTERNAL MODULE: ./src/components/Tokens/TokenDetails/Delta.tsx + 1 modules
var Delta = __webpack_require__(574478);
// EXTERNAL MODULE: ./src/graphql/data/apollo/AdaptiveTokenBalancesProvider.tsx
var AdaptiveTokenBalancesProvider = __webpack_require__(312521);
// EXTERNAL MODULE: ./src/hooks/useAccount.ts
var useAccount = __webpack_require__(359352);
// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
// EXTERNAL MODULE: ../../node_modules/react-i18next/dist/es/index.js + 15 modules
var es = __webpack_require__(439891);
// EXTERNAL MODULE: ../../node_modules/react-redux/es/index.js + 21 modules
var react_redux_es = __webpack_require__(127201);
// EXTERNAL MODULE: ../../node_modules/react-router/dist/index.js
var dist = __webpack_require__(656894);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/CheckCircleFilled.tsx
var CheckCircleFilled = __webpack_require__(118389);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/CoinConvert.tsx
var CoinConvert = __webpack_require__(490872);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/CopyAlt.tsx
var CopyAlt = __webpack_require__(768361);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/Eye.tsx
var Eye = __webpack_require__(35381);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/EyeOff.tsx
var EyeOff = __webpack_require__(325257);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/InfoCircleFilled.tsx
var InfoCircleFilled = __webpack_require__(35292);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/SendAction.tsx
var SendAction = __webpack_require__(816500);
// EXTERNAL MODULE: ../../packages/uniswap/src/constants/addresses.ts
var addresses = __webpack_require__(58981);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/hooks/useEnabledChains.ts + 1 modules
var useEnabledChains = __webpack_require__(974077);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/dataApi/balances.ts
var balances = __webpack_require__(332729);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/visibility/slice.ts
var slice = __webpack_require__(110455);
// EXTERNAL MODULE: ../../packages/uniswap/src/utils/clipboard.web.ts
var clipboard_web = __webpack_require__(991422);
// EXTERNAL MODULE: ../../packages/uniswap/src/utils/linking.ts
var linking = __webpack_require__(724505);
// EXTERNAL MODULE: ./src/utils/chainParams.ts
var chainParams = __webpack_require__(619887);
;// CONCATENATED MODULE: ./src/hooks/useTokenContextMenu.ts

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



















function useTokenContextMenu({ tokenBalance }) {
    const { t } = (0,es.useTranslation)();
    const dispatch = (0,react_redux_es.useDispatch)();
    const navigate = (0,dist/* useNavigate */.s0)();
    const account = (0,useAccount/* useAccount */.m)();
    const { isTestnetModeEnabled } = (0,useEnabledChains.useEnabledChains)();
    const [copied, setCopied] = (0,react.useState)(false);
    const updateCache = (0,balances.usePortfolioCacheUpdater)(account.address);
    const onUpdateCache = (0,react.useCallback)((isVisible2, tokenBalance2)=>{
        if (account.address) {
            updateCache(isVisible2, tokenBalance2);
        }
    }, [
        account.address,
        updateCache
    ]);
    const { balanceUSD, quantity, isHidden, currencyInfo } = tokenBalance;
    const { chainId, isNative } = currencyInfo.currency;
    const tokenAddress = isNative ? addresses.NATIVE_TOKEN_PLACEHOLDER : currencyInfo.currency.address;
    const chainUrlParam = (0,chainParams/* getChainUrlParam */.C)(chainId);
    const isVisible = !isHidden;
    const hasTokenBalance = quantity > 0 && !!balanceUSD && balanceUSD > 0;
    const onCopyAddress = (0,react.useCallback)(/*#__PURE__*/ _async_to_generator(function*() {
        yield (0,clipboard_web.setClipboard)(tokenAddress);
        setCopied(true);
        setTimeout(()=>{
            setCopied(false);
        }, 400);
    }), [
        tokenAddress
    ]);
    const onNavigateToSend = (0,react.useCallback)(()=>{
        navigate(`/send?chain=${chainUrlParam}&inputCurrency=${tokenAddress}`);
    }, [
        navigate,
        tokenAddress,
        chainUrlParam
    ]);
    const onNavigateToSwap = (0,react.useCallback)(()=>{
        navigate(`/swap?chain=${chainUrlParam}&inputCurrency=${tokenAddress}`);
    }, [
        navigate,
        tokenAddress,
        chainUrlParam
    ]);
    const onNavigateToTokenDetails = (0,react.useCallback)(()=>{
        if (isTestnetModeEnabled) {
            return;
        }
        const url = (0,linking.getTokenDetailsURL)({
            chainUrlParam,
            chain: chainId,
            address: tokenAddress
        });
        navigate(url);
    }, [
        isTestnetModeEnabled,
        navigate,
        tokenAddress,
        chainId,
        chainUrlParam
    ]);
    const onToggleTokenVisibility = (0,react.useCallback)(()=>{
        onUpdateCache(isVisible, tokenBalance);
        dispatch((0,slice.setTokenVisibility)({
            currencyId: currencyInfo.currencyId.toLowerCase(),
            isVisible: !isVisible
        }));
    }, [
        onUpdateCache,
        isVisible,
        tokenBalance,
        dispatch,
        currencyInfo.currencyId
    ]);
    return (0,react.useMemo)(()=>{
        const actions = [
            {
                onPress: onCopyAddress,
                label: copied ? t("notification.copied.address") : t("common.copy.address"),
                Icon: copied ? CheckCircleFilled.CheckCircleFilled : CopyAlt.CopyAlt,
                disabled: isNative,
                closeDelay: 400,
                iconColor: copied ? "$statusSuccess" : "$neutral2"
            },
            {
                label: t("common.button.swap"),
                onPress: onNavigateToSwap,
                Icon: CoinConvert.CoinConvert
            },
            {
                label: t("common.button.send"),
                onPress: onNavigateToSend,
                Icon: SendAction.SendAction
            },
            {
                label: t("token.details"),
                onPress: onNavigateToTokenDetails,
                Icon: InfoCircleFilled.InfoCircleFilled
            }
        ];
        if (hasTokenBalance) {
            actions.push({
                label: isVisible ? t("tokens.action.hide") : t("tokens.action.unhide"),
                onPress: onToggleTokenVisibility,
                Icon: isVisible ? EyeOff.EyeOff : Eye.Eye,
                showDivider: true
            });
        }
        return actions;
    }, [
        onCopyAddress,
        copied,
        t,
        isNative,
        onNavigateToSwap,
        onNavigateToSend,
        onNavigateToTokenDetails,
        hasTokenBalance,
        isVisible,
        onToggleTokenVisibility
    ]);
}

// EXTERNAL MODULE: ./src/nft/components/profile/view/EmptyWalletContent.tsx
var EmptyWalletContent = __webpack_require__(953092);
// EXTERNAL MODULE: ../../node_modules/react-virtualized-auto-sizer/dist/react-virtualized-auto-sizer.esm.js
var react_virtualized_auto_sizer_esm = __webpack_require__(429797);
// EXTERNAL MODULE: ../../node_modules/react-window/dist/index.esm.js + 1 modules
var index_esm = __webpack_require__(492572);
// EXTERNAL MODULE: ./src/theme/components/text.tsx
var components_text = __webpack_require__(760733);
// EXTERNAL MODULE: ./src/theme/components/styles/ellipsis.tsx
var ellipsis = __webpack_require__(582034);
// EXTERNAL MODULE: ../../packages/ui/src/components/layout/Flex.tsx
var Flex = __webpack_require__(27026);
// EXTERNAL MODULE: ../../packages/ui/src/components/text/Text.tsx + 1 modules
var Text = __webpack_require__(820503);
// EXTERNAL MODULE: ../../packages/ui/src/components/tooltip/Tooltip.web.tsx
var Tooltip_web = __webpack_require__(28805);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/menus/ContextMenuV2.web.tsx
var ContextMenuV2_web = __webpack_require__(756045);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/menus/types.ts
var types = __webpack_require__(654201);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/Trace.tsx
var Trace = __webpack_require__(720720);
// EXTERNAL MODULE: ../../packages/uniswap/src/test/fixtures/testIDs.ts
var testIDs = __webpack_require__(481159);
// EXTERNAL MODULE: ../../packages/utilities/src/react/useBooleanState.ts
var useBooleanState = __webpack_require__(296439);
// EXTERNAL MODULE: ./src/utils/formatNumbers.ts + 1 modules
var formatNumbers = __webpack_require__(518462);
;// CONCATENATED MODULE: ./src/components/AccountDrawer/MiniPortfolio/Tokens/TokensTab.tsx

function TokensTab_asyncGeneratorStep(gen, resolve, reject, _next, _throw, key, arg) {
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
function TokensTab_async_to_generator(fn) {
    return function() {
        var self = this, args = arguments;
        return new Promise(function(resolve, reject) {
            var gen = fn.apply(self, args);
            function _next(value) {
                TokensTab_asyncGeneratorStep(gen, resolve, reject, _next, _throw, "next", value);
            }
            function _throw(err) {
                TokensTab_asyncGeneratorStep(gen, resolve, reject, _next, _throw, "throw", err);
            }
            _next(undefined);
        });
    };
}

const _cn2 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-flex-end _alignItems-center ";
const _cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minWidth-0px _flexShrink-1 _flexDirection-column _flexGrow-1 _width-10037 _height-10037 _minHeight-0px ";





























function getTokensTabItemSize(item) {
    return item.kind === "hiddenHeader" ? ExpandoRow/* EXPANDO_ROW_HEADER_HEIGHT */.pU : PortfolioRow/* PORTFOLIO_TOKEN_ROW_HEIGHT */.aW;
}
const TokensTabVirtualRow = /*#__PURE__*/ (0,react.memo)(function TokensTabVirtualRow2({ index, style, data }) {
    const item = data.items[index];
    if (!item) {
        return null;
    }
    if (item.kind === "hiddenHeader") {
        return /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
            style: style,
            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(ExpandoRow/* ExpandoRowHeader */.MX, {
                numItems: item.numItems,
                isExpanded: data.showHiddenTokens,
                toggle: data.toggleHiddenTokens
            })
        });
    }
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
        style: style,
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(TokenRow, {
            tokenBalance: item.tokenBalance
        })
    });
}, index_esm.areEqual);
function Tokens() {
    const accountDrawer = (0,hooks/* useAccountDrawer */.Q)();
    const { isTestnetModeEnabled } = (0,useEnabledChains.useEnabledChains)();
    const [showHiddenTokens, setShowHiddenTokens] = (0,react.useState)(false);
    const adaptiveBalancesQuery = (0,AdaptiveTokenBalancesProvider/* useTokenBalancesQuery */.vv)({
        cacheOnly: true
    });
    const sortedPortfolioBalances = (0,react.useMemo)(()=>(0,balances.buildSortedPortfolioBalancesFromQueryData)(adaptiveBalancesQuery.data, isTestnetModeEnabled), [
        adaptiveBalancesQuery.data,
        isTestnetModeEnabled
    ]);
    const { balances: visibleBalances, hiddenBalances } = sortedPortfolioBalances;
    const isLoading = Boolean(adaptiveBalancesQuery.loading) && !adaptiveBalancesQuery.data && visibleBalances.length === 0 && hiddenBalances.length === 0;
    const toggleHiddenTokens = (0,react.useCallback)(()=>{
        setShowHiddenTokens((prev)=>!prev);
    }, []);
    const listItems = (0,react.useMemo)(()=>buildTokensTabListItems({
            visibleBalances,
            hiddenBalances,
            showHiddenTokens
        }), [
        visibleBalances,
        hiddenBalances,
        showHiddenTokens
    ]);
    const listData = (0,react.useMemo)(()=>({
            items: listItems,
            showHiddenTokens,
            toggleHiddenTokens
        }), [
        listItems,
        showHiddenTokens,
        toggleHiddenTokens
    ]);
    const listRef = (0,react.useRef)(null);
    const getItemSize = (0,react.useCallback)((index)=>{
        const item = listItems[index];
        return item ? getTokensTabItemSize(item) : PortfolioRow/* PORTFOLIO_TOKEN_ROW_HEIGHT */.aW;
    }, [
        listItems
    ]);
    (0,react.useEffect)(()=>{
        var _listRef_current;
        (_listRef_current = listRef.current) === null || _listRef_current === void 0 ? void 0 : _listRef_current.resetAfterIndex(0, true);
    }, [
        listItems
    ]);
    if (isLoading) {
        return /*#__PURE__*/ (0,jsx_runtime.jsx)(PortfolioRow/* PortfolioSkeleton */.r7, {});
    }
    if (hiddenBalances.length === 0 && visibleBalances.length === 0) {
        return /*#__PURE__*/ (0,jsx_runtime.jsx)(EmptyWalletContent/* EmptyWalletModule */.f, {
            type: "token",
            onNavigateClick: accountDrawer.close,
            tokenEmptyActions: {
                primary: {
                    label: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                        i18nKey: "tokens.selector.empty.buy.title"
                    }),
                    path: "/buy"
                },
                secondary: {
                    label: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                        i18nKey: "common.exploreTokens"
                    }),
                    path: "/tokens"
                }
            }
        });
    }
    return /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
        "data-testid": testIDs.TestID.MiniPortfolioTokensList,
        className: _cn,
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(react_virtualized_auto_sizer_esm["default"], {
            disableWidth: true,
            children: ({ height })=>/*#__PURE__*/ (0,jsx_runtime.jsx)(index_esm.VariableSizeList, {
                    ref: listRef,
                    height: height,
                    width: "100%",
                    itemCount: listItems.length,
                    itemSize: getItemSize,
                    itemData: listData,
                    itemKey: (index, data)=>{
                        var _data_items_index;
                        return ((_data_items_index = data.items[index]) === null || _data_items_index === void 0 ? void 0 : _data_items_index.key) ?? String(index);
                    },
                    overscanCount: 6,
                    children: TokensTabVirtualRow
                })
        })
    });
}
function TokenRow({ tokenBalance }) {
    const { t } = (0,es.useTranslation)();
    const { formatDelta, formatNumber } = (0,formatNumbers/* useFormatter */.Gb)();
    const { isTestnetModeEnabled } = (0,useEnabledChains.useEnabledChains)();
    const navigate = (0,dist/* useNavigate */.s0)();
    const accountDrawer = (0,hooks/* useAccountDrawer */.Q)();
    const { value: contextMenuIsOpen, setTrue: openContextMenu, setFalse: closeContextMenu } = (0,useBooleanState.useBooleanState)(false);
    const menuItems = useTokenContextMenu({
        tokenBalance
    });
    const currency = tokenBalance.currencyInfo.currency;
    const { chainId, name, symbol, isNative } = currency;
    const percentChange24 = tokenBalance.relativeChange24 ?? 0;
    const tokenAddress = isNative ? addresses.NATIVE_TOKEN_PLACEHOLDER : currency.address;
    const navigateToTokenDetails = (0,react.useCallback)(/*#__PURE__*/ TokensTab_async_to_generator(function*() {
        if (isTestnetModeEnabled) {
            return;
        }
        navigate((0,linking.getTokenDetailsURL)({
            address: tokenAddress,
            chain: chainId,
            chainUrlParam: (0,chainParams/* getChainUrlParam */.C)(chainId),
            inputAddress: tokenAddress
        }));
        accountDrawer.close();
    }), [
        accountDrawer,
        isTestnetModeEnabled,
        navigate,
        tokenAddress,
        chainId
    ]);
    const portfolioRow = /*#__PURE__*/ (0,jsx_runtime.jsx)(PortfolioRow/* default */.ZP, {
        testID: (0,testIDs.portfolioTokenRowTestId)(chainId, tokenAddress),
        left: /*#__PURE__*/ (0,jsx_runtime.jsx)(PortfolioLogo/* PortfolioLogo */.V, {
            chainId: chainId,
            currencies: [
                currency
            ],
            size: 40
        }),
        title: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
            variant: "subheading2",
            ...ellipsis/* EllipsisTamaguiStyle */.w,
            children: name
        }),
        descriptor: /*#__PURE__*/ (0,jsx_runtime.jsxs)(Text.Text, {
            variant: "body2",
            color: "$neutral2",
            ...ellipsis/* EllipsisTamaguiStyle */.w,
            children: [
                formatNumber({
                    input: tokenBalance.quantity,
                    type: formatNumbers/* NumberType */.sw.TokenNonTx
                }),
                " ",
                symbol
            ]
        }),
        onClick: navigateToTokenDetails,
        right: tokenBalance.balanceUSD && /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsx)(components_text/* ThemedText */.T.SubHeader, {
                    children: formatNumber({
                        input: tokenBalance.balanceUSD,
                        type: formatNumbers/* NumberType */.sw.PortfolioBalance
                    })
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                    className: _cn2,
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Delta/* DeltaArrow */.Kx, {
                            delta: percentChange24,
                            formattedDelta: formatDelta(percentChange24)
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(components_text/* ThemedText */.T.BodySecondary, {
                            children: formatDelta(percentChange24)
                        })
                    ]
                })
            ]
        })
    });
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Trace["default"], {
        logPress: true,
        element: events.InterfaceElementName.MINI_PORTFOLIO_TOKEN_ROW,
        properties: {
            chain_id: chainId,
            token_name: name,
            address: tokenAddress
        },
        children: isTestnetModeEnabled ? /*#__PURE__*/ (0,jsx_runtime.jsxs)(Tooltip_web/* Tooltip */.u, {
            placement: "right",
            delay: {
                open: 2e3
            },
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsxs)(Tooltip_web/* Tooltip */.u.Content, {
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                            variant: "body4",
                            children: t("token.details.testnet.unsupported")
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Tooltip_web/* Tooltip */.u.Arrow, {})
                    ]
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(Tooltip_web/* Tooltip */.u.Trigger, {
                    children: portfolioRow
                })
            ]
        }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(ContextMenuV2_web.ContextMenu, {
            menuItems: menuItems,
            triggerMode: types.ContextMenuTriggerMode.Secondary,
            isOpen: contextMenuIsOpen,
            closeMenu: closeContextMenu,
            openMenu: openContextMenu,
            children: portfolioRow
        })
    });
}
__webpack_require__(451244);


/***/ }),

/***/ 953092:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   f: () => (/* binding */ EmptyWalletModule)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var nft_components_profile_view_icons__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(706419);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(566112);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(439891);
/* harmony import */ var react_router_dom__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(656894);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(725563);
/* harmony import */ var ui_src_components_text__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(820503);


const _cn2 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _mt-t-space-spa1360334051 _gap-t-space-spa1360334080 _flexDirection-column _alignItems-stretch ";
const _cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _alignItems-center _justifyContent-center _height-10037 _width-10037 _pr-t-space-spa1360334080 _pl-t-space-spa1360334080  _pt-_sm_t-space-spa94665593";






const EMPTY_WALLET_CONTENT = {
    nft: {
        title: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
            i18nKey: "nfts.noneYet"
        }),
        subtitle: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
            i18nKey: "nft.buyTransferNFTToStart"
        }),
        actionText: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
            i18nKey: "nft.explore"
        }),
        urlPath: "/nfts",
        icon: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(nft_components_profile_view_icons__WEBPACK_IMPORTED_MODULE_3__/* .EmptyNftsIcon */ .js, {})
    },
    token: {
        title: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
            i18nKey: "tokens.selector.empty.title"
        }),
        subtitle: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
            i18nKey: "nft.buyTransferTokensToStart"
        }),
        actionText: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
            i18nKey: "common.exploreTokens"
        }),
        urlPath: "/tokens",
        icon: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(nft_components_profile_view_icons__WEBPACK_IMPORTED_MODULE_3__/* .EmptyTokensIcon */ .sD, {})
    },
    activity: {
        title: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
            i18nKey: "common.noActivity"
        }),
        subtitle: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
            i18nKey: "nft.willAppearHere"
        }),
        icon: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(nft_components_profile_view_icons__WEBPACK_IMPORTED_MODULE_3__/* .EmptyActivityIcon */ .pW, {})
    },
    pool: {
        title: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
            i18nKey: "nft.noPools"
        }),
        subtitle: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
            i18nKey: "pool.openToStart"
        }),
        actionText: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
            i18nKey: "pool.newPosition.plus"
        }),
        urlPath: "/pool",
        icon: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(nft_components_profile_view_icons__WEBPACK_IMPORTED_MODULE_3__/* .EmptyPoolsIcon */ .LT, {})
    }
};
const EmptyWalletModule = ({ type = "nft", onNavigateClick, tokenEmptyActions })=>{
    const navigate = (0,react_router_dom__WEBPACK_IMPORTED_MODULE_4__/* .useNavigate */ .s0)();
    const content = EMPTY_WALLET_CONTENT[type];
    const actionButtonClick = (0,react__WEBPACK_IMPORTED_MODULE_1__.useCallback)((path)=>{
        var _onNavigateClick;
        (_onNavigateClick = onNavigateClick) === null || _onNavigateClick === void 0 ? void 0 : _onNavigateClick();
        navigate(path);
    }, [
        navigate,
        onNavigateClick
    ]);
    const showTokenActions = type === "token" && tokenEmptyActions != null;
    const primaryClick = (0,react__WEBPACK_IMPORTED_MODULE_1__.useCallback)(()=>actionButtonClick(showTokenActions ? tokenEmptyActions.primary.path : content.urlPath ?? ""), [
        showTokenActions,
        tokenEmptyActions,
        content.urlPath,
        actionButtonClick
    ]);
    const secondaryClick = (0,react__WEBPACK_IMPORTED_MODULE_1__.useCallback)(()=>showTokenActions ? actionButtonClick(tokenEmptyActions.secondary.path) : void 0, [
        showTokenActions,
        tokenEmptyActions,
        actionButtonClick
    ]);
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
        className: _cn,
        children: [
            content.icon,
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src_components_text__WEBPACK_IMPORTED_MODULE_5__.Text, {
                variant: "subheading2",
                textAlign: "center",
                mt: "$spacing12",
                children: content.title
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src_components_text__WEBPACK_IMPORTED_MODULE_5__.Text, {
                variant: "body3",
                textAlign: "center",
                mt: "$spacing8",
                color: "$neutral2",
                children: content.subtitle
            }),
            (content.actionText || showTokenActions) && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
                className: _cn2,
                children: showTokenActions ? /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.Fragment, {
                    children: [
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__/* .Button */ .z, {
                            testID: "empty-wallet-buy-crypto-button",
                            variant: "branded",
                            onPress: primaryClick,
                            children: tokenEmptyActions.primary.label
                        }),
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__/* .Button */ .z, {
                            testID: "empty-wallet-explore-tokens-button",
                            emphasis: "secondary",
                            onPress: secondaryClick,
                            children: tokenEmptyActions.secondary.label
                        })
                    ]
                }) : content.urlPath && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__/* .Button */ .z, {
                    testID: "nft-explore-nfts-button",
                    variant: "branded",
                    onPress: primaryClick,
                    children: content.actionText
                })
            })
        ]
    });
};
__webpack_require__(57433);


/***/ }),

/***/ 706419:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   LT: () => (/* binding */ EmptyPoolsIcon),
/* harmony export */   js: () => (/* binding */ EmptyNftsIcon),
/* harmony export */   pW: () => (/* binding */ EmptyActivityIcon),
/* harmony export */   sD: () => (/* binding */ EmptyTokensIcon)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var lib_styled_components__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(497596);
/* harmony import */ var theme_colors__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(978413);




const useEmptyStateIconColors = ()=>{
    const theme = (0,lib_styled_components__WEBPACK_IMPORTED_MODULE_1__/* .useTheme */ .Fg)();
    const primary = theme.darkMode ? theme_colors__WEBPACK_IMPORTED_MODULE_2__/* .colors */ .O9.gray150 : theme_colors__WEBPACK_IMPORTED_MODULE_2__/* .colors */ .O9.gray600;
    const secondary = theme.darkMode ? theme_colors__WEBPACK_IMPORTED_MODULE_2__/* .colors */ .O9.gray600 : theme_colors__WEBPACK_IMPORTED_MODULE_2__/* .colors */ .O9.gray300;
    return {
        primary,
        secondary
    };
};
const EmptyActivityIcon = (props)=>{
    const { primary, secondary } = useEmptyStateIconColors();
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("svg", {
        ...props,
        width: "102",
        height: "94",
        viewBox: "0 0 102 94",
        fill: "none",
        xmlns: "http://www.w3.org/2000/svg",
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("path", {
                fillRule: "evenodd",
                clipRule: "evenodd",
                d: "M20.4998 9.00098L5.22859 13.3799C1.51236 14.4455 -0.636389 18.322 0.429224 22.0382L13.6352 68.093C14.7008 71.8092 18.5773 73.958 22.2935 72.8924L56.7921 63H31.4998C25.4246 63 20.4998 58.0752 20.4998 52V9.00098Z",
                fill: secondary
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("path", {
                fillRule: "evenodd",
                clipRule: "evenodd",
                d: "M31.5 0C27.634 0 24.5 3.13401 24.5 7V52C24.5 55.866 27.634 59 31.5 59H56.7364C60.5936 51.6192 67.8907 46.3207 76.5 45.2321V7C76.5 3.13401 73.366 0 69.5 0H31.5ZM37 19C38.3807 19 39.5 17.8807 39.5 16.5C39.5 15.1193 38.3807 14 37 14C35.6193 14 34.5 15.1193 34.5 16.5C34.5 17.8807 35.6193 19 37 19ZM39.5 29.5C39.5 30.8807 38.3807 32 37 32C35.6193 32 34.5 30.8807 34.5 29.5C34.5 28.1193 35.6193 27 37 27C38.3807 27 39.5 28.1193 39.5 29.5ZM37 45C38.3807 45 39.5 43.8807 39.5 42.5C39.5 41.1193 38.3807 40 37 40C35.6193 40 34.5 41.1193 34.5 42.5C34.5 43.8807 35.6193 45 37 45ZM44.5 16.5C44.5 15.1193 45.6193 14 47 14H64C65.3807 14 66.5 15.1193 66.5 16.5C66.5 17.8807 65.3807 19 64 19H47C45.6193 19 44.5 17.8807 44.5 16.5ZM47 27C45.6193 27 44.5 28.1193 44.5 29.5C44.5 30.8807 45.6193 32 47 32H64C65.3807 32 66.5 30.8807 66.5 29.5C66.5 28.1193 65.3807 27 64 27H47ZM44.5 42.5C44.5 41.1193 45.6193 40 47 40H64C65.3807 40 66.5 41.1193 66.5 42.5C66.5 43.8807 65.3807 45 64 45H47C45.6193 45 44.5 43.8807 44.5 42.5Z",
                fill: secondary
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("path", {
                fillRule: "evenodd",
                clipRule: "evenodd",
                d: "M79.7939 93.0254C91.9442 93.0254 101.794 83.1757 101.794 71.0254C101.794 58.8751 91.9442 49.0254 79.7939 49.0254C67.6437 49.0254 57.7939 58.8751 57.7939 71.0254C57.7939 83.1757 67.6437 93.0254 79.7939 93.0254ZM88.0433 71.0251L79.7936 62.7754L71.544 71.0251L79.7936 79.2748L88.0433 71.0251Z",
                fill: primary
            })
        ]
    });
};
const EmptyNftsIcon = (props)=>{
    const { primary } = useEmptyStateIconColors();
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("svg", {
        ...props,
        width: "116",
        height: "116",
        viewBox: "0 0 116 116",
        fill: "none",
        xmlns: "http://www.w3.org/2000/svg",
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("path", {
                fillRule: "evenodd",
                clipRule: "evenodd",
                d: "M106.673 12.4027C110.616 13.5333 112.895 17.6462 111.765 21.5891L97.7533 70.4529C96.8931 73.4525 94.307 75.4896 91.3828 75.7948C91.4046 75.5034 91.4157 75.2091 91.4157 74.9121V27.1674C91.4157 20.7217 86.1904 15.4965 79.7447 15.4965H56.1167L58.7303 6.38172C59.8609 2.43883 63.9738 0.159015 67.9167 1.28962L106.673 12.4027Z",
                fill: primary
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("path", {
                fillRule: "evenodd",
                clipRule: "evenodd",
                d: "M32 27.7402C32 23.322 35.5817 19.7402 40 19.7402H79.1717C83.59 19.7402 87.1717 23.322 87.1717 27.7402V74.3389C87.1717 78.7572 83.59 82.3389 79.1717 82.3389H40C35.5817 82.3389 32 78.7572 32 74.3389V27.7402ZM57.1717 42.7402C57.1717 46.6062 53.8138 49.7402 49.6717 49.7402C45.5296 49.7402 42.1717 46.6062 42.1717 42.7402C42.1717 38.8742 45.5296 35.7402 49.6717 35.7402C53.8138 35.7402 57.1717 38.8742 57.1717 42.7402ZM36.1717 60.8153C37.2808 58.3975 40.7688 54.8201 45.7381 54.3677C51.977 53.7997 55.3044 57.8295 56.5522 60.0094C59.8797 55.4423 67.0336 46.8724 72.3575 45.9053C77.6814 44.9381 81.7853 48.4574 83.1717 50.338V72.6975C83.1717 75.4825 80.914 77.7402 78.1289 77.7402H41.2144C38.4294 77.7402 36.1717 75.4825 36.1717 72.6975V60.8153Z",
                fill: primary
            })
        ]
    });
};
const EmptyPoolsIcon = (props)=>{
    const { primary, secondary } = useEmptyStateIconColors();
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("svg", {
        ...props,
        width: "81",
        height: "97",
        viewBox: "0 0 81 85",
        fill: "none",
        xmlns: "http://www.w3.org/2000/svg",
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("path", {
                fillRule: "evenodd",
                clipRule: "evenodd",
                d: "M40.98 44C53.1302 44 62.98 34.1503 62.98 22C62.98 9.84974 53.1302 0 40.98 0C28.8297 0 18.98 9.84974 18.98 22C18.98 34.1503 28.8297 44 40.98 44ZM49.23 22L40.98 13.75L32.73 22L40.98 30.25L49.23 22Z",
                fill: primary
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("path", {
                d: "M2.5 63.1986C12.9105 63.1986 20.7173 53.0581 20.7173 53.0581C20.7173 53.0581 28.5241 63.1986 38.9346 63.1986C49.3409 63.1986 59.7514 53.0581 59.7514 53.0581C59.7514 53.0581 70.1619 63.1986 77.9687 63.1986M2.5 82.2504C12.9105 82.2504 20.7173 72.1099 20.7173 72.1099C20.7173 72.1099 28.5241 82.2504 38.9346 82.2504C49.3409 82.2504 59.7514 72.1099 59.7514 72.1099C59.7514 72.1099 70.1619 82.2504 77.9687 82.2504",
                stroke: secondary,
                strokeWidth: "5",
                strokeLinecap: "round",
                strokeLinejoin: "round"
            })
        ]
    });
};
const EmptyTokensIcon = (props)=>{
    const { primary, secondary } = useEmptyStateIconColors();
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("svg", {
        ...props,
        width: "91",
        height: "80",
        viewBox: "0 0 91 80",
        fill: "none",
        xmlns: "http://www.w3.org/2000/svg",
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("path", {
                fillRule: "evenodd",
                clipRule: "evenodd",
                d: "M3 0C1.61929 0 0.5 1.11929 0.5 2.5C0.5 3.88071 1.61929 5 3 5L57 5C58.3807 5.00001 59.5 3.88072 59.5 2.50001C59.5 1.11929 58.3807 5.06009e-06 57 4.93939e-06L3 0ZM7.51953 11.1055H10.5143C13.5091 11.1055 15.0065 12.6029 15.0065 15.5977V18.5924C15.0065 21.5872 13.5091 23.0846 10.5143 23.0846H7.51953C4.52474 23.0846 3.02734 21.5872 3.02734 18.5924V15.5977C3.02734 12.6029 4.52474 11.1055 7.51953 11.1055ZM31.4779 11.1055H28.4831C25.4883 11.1055 23.9909 12.6029 23.9909 15.5977V18.5924C23.9909 21.5872 25.4883 23.0846 28.4831 23.0846H31.4779C34.4726 23.0846 35.97 21.5872 35.97 18.5924V15.5977C35.97 12.6029 34.4726 11.1055 31.4779 11.1055ZM49.4466 11.1055H52.4414C55.4362 11.1055 56.9336 12.6029 56.9336 15.5977V18.5924C56.9336 21.5872 55.4362 23.0846 52.4414 23.0846H49.4466C46.4518 23.0846 44.9544 21.5872 44.9544 18.5924V15.5977C44.9544 12.6029 46.4518 11.1055 49.4466 11.1055ZM10.5143 31.47H7.51953C4.52474 31.47 3.02734 32.9674 3.02734 35.9622V38.957C3.02734 41.9518 4.52474 43.4492 7.51953 43.4492H10.5143C13.5091 43.4492 15.0065 41.9518 15.0065 38.957V35.9622C15.0065 32.9674 13.5091 31.47 10.5143 31.47ZM28.4831 31.47H31.4779C34.4726 31.47 35.97 32.9674 35.97 35.9622V38.957C35.97 41.9518 34.4726 43.4492 31.4779 43.4492H28.4831C25.4883 43.4492 23.9909 41.9518 23.9909 38.957V35.9622C23.9909 32.9674 25.4883 31.47 28.4831 31.47ZM52.4414 31.47H49.4466C46.4518 31.47 44.9544 32.9674 44.9544 35.9622V38.957C44.9544 41.1067 45.726 42.4849 47.2691 43.0915C49.7015 39.5566 52.9858 36.6532 56.8257 34.6779C56.4335 32.5393 54.9721 31.47 52.4414 31.47Z",
                fill: secondary
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("path", {
                fillRule: "evenodd",
                clipRule: "evenodd",
                d: "M68.7031 79.8125C80.8534 79.8125 90.7031 69.9628 90.7031 57.8125C90.7031 45.6622 80.8534 35.8125 68.7031 35.8125C56.5529 35.8125 46.7031 45.6622 46.7031 57.8125C46.7031 69.9628 56.5529 79.8125 68.7031 79.8125ZM76.9524 57.8122L68.7027 49.5625L60.4531 57.8122L68.7027 66.0619L76.9524 57.8122Z",
                fill: primary
            })
        ]
    });
};


/***/ })

}]);