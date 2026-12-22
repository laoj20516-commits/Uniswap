(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[9402],{

/***/ 339960:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

var __webpack_unused_export__;
__webpack_unused_export__ = ({value:true});exports.$=usePositionVisibilityCheck;var _reactRedux=__webpack_require__(127201);var _selectors=__webpack_require__(226265);var _utils=__webpack_require__(202873);function usePositionVisibilityCheck(){var positionVisibilities=(0,_reactRedux.useSelector)(function(state){return(0,_selectors.selectPositionsVisibility)(state);});var isPositionVisible=function isPositionVisible(_ref){var poolId=_ref.poolId,tokenId=_ref.tokenId,chainId=_ref.chainId,_ref$isFlaggedSpam=_ref.isFlaggedSpam,isFlaggedSpam=_ref$isFlaggedSpam===void 0?false:_ref$isFlaggedSpam;var positionId=(0,_utils.getUniquePositionId)(poolId,tokenId,chainId);var positionState=positionVisibilities[positionId];if(positionState===undefined){return!isFlaggedSpam;}return positionState.isVisible;};return isPositionVisible;}

/***/ }),

/***/ 24167:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 57433:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 577332:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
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

/***/ 543657:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (/* binding */ Pools)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_21__ = __webpack_require__(478350);
/* harmony import */ var uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_21___default = /*#__PURE__*/__webpack_require__.n(uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_21__);
/* harmony import */ var _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(630699);
/* harmony import */ var components_AccountDrawer_MiniPortfolio_ExpandoRow__WEBPACK_IMPORTED_MODULE_15__ = __webpack_require__(577332);
/* harmony import */ var components_AccountDrawer_MiniPortfolio_PortfolioRow__WEBPACK_IMPORTED_MODULE_12__ = __webpack_require__(550062);
/* harmony import */ var components_AccountDrawer_MiniPortfolio_hooks__WEBPACK_IMPORTED_MODULE_8__ = __webpack_require__(501739);
/* harmony import */ var components_Liquidity_LiquidityPositionCard__WEBPACK_IMPORTED_MODULE_23__ = __webpack_require__(933040);
/* harmony import */ var components_Liquidity_utils__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(643054);
/* harmony import */ var constants_misc__WEBPACK_IMPORTED_MODULE_19__ = __webpack_require__(377503);
/* harmony import */ var hooks_useAccount__WEBPACK_IMPORTED_MODULE_17__ = __webpack_require__(359352);
/* harmony import */ var hooks_useSwitchChain__WEBPACK_IMPORTED_MODULE_18__ = __webpack_require__(480557);
/* harmony import */ var nft_components_profile_view_icons__WEBPACK_IMPORTED_MODULE_9__ = __webpack_require__(706419);
/* harmony import */ var nft_components_profile_view_EmptyWalletContent__WEBPACK_IMPORTED_MODULE_13__ = __webpack_require__(953092);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(566112);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(439891);
/* harmony import */ var react_router_dom__WEBPACK_IMPORTED_MODULE_16__ = __webpack_require__(656894);
/* harmony import */ var react_router_dom__WEBPACK_IMPORTED_MODULE_22__ = __webpack_require__(679961);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_10__ = __webpack_require__(820503);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_11__ = __webpack_require__(725563);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_14__ = __webpack_require__(22405);
/* harmony import */ var uniswap_src_data_rest_getPositions__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(882244);
/* harmony import */ var uniswap_src_features_chains_hooks_useEnabledChains__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(974077);
/* harmony import */ var uniswap_src_features_telemetry_Trace__WEBPACK_IMPORTED_MODULE_20__ = __webpack_require__(720720);
/* harmony import */ var uniswap_src_features_visibility_hooks_usePositionVisibilityCheck__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(339960);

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

const _cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _mt-t-space-spa1360334051 ";
const _cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _alignItems-center _justifyContent-center _height-10037 _width-10037 _pr-t-space-spa1360334080 _pl-t-space-spa1360334080  _pt-_sm_t-space-spa94665593";




















function isPositionInfo(position) {
    return !!position;
}
function getPositionKey(position) {
    const { chainId } = position;
    if (position.version === _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_1__/* .ProtocolVersion */ .Qe.V2) {
        return `${position.liquidityToken.address}-${chainId}`;
    }
    return `${position.tokenId}-${chainId}`;
}
function Pools({ account }) {
    var _data, _closedData, _openPositions, _closedPositions;
    const { t } = (0,react_i18next__WEBPACK_IMPORTED_MODULE_3__.useTranslation)();
    const { chains } = (0,uniswap_src_features_chains_hooks_useEnabledChains__WEBPACK_IMPORTED_MODULE_4__.useEnabledChains)();
    const isPositionVisible = (0,uniswap_src_features_visibility_hooks_usePositionVisibilityCheck__WEBPACK_IMPORTED_MODULE_5__/* .usePositionVisibilityCheck */ .$)();
    const positionsInput = account ? {
        address: account,
        chainIds: chains,
        positionStatuses: [
            _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_1__/* .PositionStatus */ .H6.IN_RANGE,
            _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_1__/* .PositionStatus */ .H6.OUT_OF_RANGE
        ],
        protocolVersions: [
            _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_1__/* .ProtocolVersion */ .Qe.V2,
            _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_1__/* .ProtocolVersion */ .Qe.V3,
            _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_1__/* .ProtocolVersion */ .Qe.V4
        ],
        includeHidden: true
    } : void 0;
    const { data, isLoading } = (0,uniswap_src_data_rest_getPositions__WEBPACK_IMPORTED_MODULE_6__/* .useGetPositionsQuery */ .Yw)(positionsInput, false);
    const closedInput = account ? {
        address: account,
        chainIds: chains,
        positionStatuses: [
            _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_1__/* .PositionStatus */ .H6.CLOSED
        ],
        protocolVersions: [
            _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_1__/* .ProtocolVersion */ .Qe.V2,
            _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_1__/* .ProtocolVersion */ .Qe.V3,
            _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_1__/* .ProtocolVersion */ .Qe.V4
        ],
        includeHidden: true
    } : void 0;
    const { data: closedData, isLoading: isClosedLoading } = (0,uniswap_src_data_rest_getPositions__WEBPACK_IMPORTED_MODULE_6__/* .useGetPositionsQuery */ .Yw)(closedInput, false);
    const openPositions = (0,react__WEBPACK_IMPORTED_MODULE_2__.useMemo)(()=>{
        var _data;
        return (_data = data) === null || _data === void 0 ? void 0 : _data.positions.map(components_Liquidity_utils__WEBPACK_IMPORTED_MODULE_7__/* .parseRestPosition */ .tS).filter(isPositionInfo);
    }, [
        (_data = data) === null || _data === void 0 ? void 0 : _data.positions
    ]);
    const closedPositions = (0,react__WEBPACK_IMPORTED_MODULE_2__.useMemo)(()=>{
        var _closedData;
        return (_closedData = closedData) === null || _closedData === void 0 ? void 0 : _closedData.positions.map(components_Liquidity_utils__WEBPACK_IMPORTED_MODULE_7__/* .parseRestPosition */ .tS).filter(isPositionInfo);
    }, [
        (_closedData = closedData) === null || _closedData === void 0 ? void 0 : _closedData.positions
    ]);
    const [showClosed, toggleShowClosed] = (0,react__WEBPACK_IMPORTED_MODULE_2__.useReducer)((showClosed2)=>!showClosed2, false);
    const [showHidden, setShowHidden] = (0,react__WEBPACK_IMPORTED_MODULE_2__.useState)(false);
    const { visibleOpenPositions, visibleClosedPositions, hiddenPositions } = (0,react__WEBPACK_IMPORTED_MODULE_2__.useMemo)(()=>{
        function splitByVisibility(positions = []) {
            const visible = [];
            const hidden = [];
            positions.forEach((pos)=>{
                if (isPositionVisible({
                    poolId: pos.poolId,
                    tokenId: pos.tokenId,
                    chainId: pos.chainId,
                    isFlaggedSpam: pos.isHidden
                })) {
                    visible.push(pos);
                } else {
                    hidden.push(pos);
                }
            });
            return {
                visible,
                hidden
            };
        }
        const { visible: visibleOpenPositions2, hidden: hiddenOpenPositions } = splitByVisibility(openPositions);
        const { visible: visibleClosedPositions2, hidden: hiddenClosedPositions } = splitByVisibility(closedPositions);
        return {
            visibleOpenPositions: visibleOpenPositions2,
            visibleClosedPositions: visibleClosedPositions2,
            hiddenPositions: [
                ...hiddenOpenPositions,
                ...hiddenClosedPositions
            ]
        };
    }, [
        openPositions,
        closedPositions,
        isPositionVisible
    ]);
    const accountDrawer = (0,components_AccountDrawer_MiniPortfolio_hooks__WEBPACK_IMPORTED_MODULE_8__/* .useAccountDrawer */ .Q)();
    if (!account) {
        return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
            className: _cn,
            children: [
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(nft_components_profile_view_icons__WEBPACK_IMPORTED_MODULE_9__/* .EmptyPoolsIcon */ .LT, {}),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_10__.Text, {
                    variant: "subheading2",
                    textAlign: "center",
                    mt: "$spacing12",
                    children: t("positions.welcome")
                }),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_10__.Text, {
                    variant: "body3",
                    textAlign: "center",
                    mt: "$spacing8",
                    color: "$neutral2",
                    children: t("positions.welcome.connect")
                }),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
                    className: _cn2,
                    children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_11__/* .Button */ .z, {
                        variant: "branded",
                        onPress: accountDrawer.open,
                        children: t("common.connectWallet.button")
                    })
                })
            ]
        });
    }
    const isPositionsLoading = isLoading || isClosedLoading;
    if (isPositionsLoading && (!openPositions || !closedPositions)) {
        return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_AccountDrawer_MiniPortfolio_PortfolioRow__WEBPACK_IMPORTED_MODULE_12__/* .PortfolioSkeleton */ .r7, {});
    }
    if ((((_openPositions = openPositions) === null || _openPositions === void 0 ? void 0 : _openPositions.length) ?? 0) === 0 && (((_closedPositions = closedPositions) === null || _closedPositions === void 0 ? void 0 : _closedPositions.length) ?? 0) === 0) {
        return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(nft_components_profile_view_EmptyWalletContent__WEBPACK_IMPORTED_MODULE_13__/* .EmptyWalletModule */ .f, {
            type: "pool",
            onNavigateClick: accountDrawer.close
        });
    }
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(ui_src__WEBPACK_IMPORTED_MODULE_14__/* .AnimatePresence */ .M, {
        children: [
            visibleOpenPositions.map((positionInfo)=>/*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(PositionListItem, {
                    positionInfo: positionInfo
                }, getPositionKey(positionInfo))),
            visibleClosedPositions && visibleClosedPositions.length > 0 && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_AccountDrawer_MiniPortfolio_ExpandoRow__WEBPACK_IMPORTED_MODULE_15__/* .ExpandoRow */ .tw, {
                title: t("liquidityPool.positions.closed.title"),
                isExpanded: showClosed,
                toggle: toggleShowClosed,
                numItems: visibleClosedPositions.length,
                children: visibleClosedPositions.map((positionInfo)=>/*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(PositionListItem, {
                        positionInfo: positionInfo
                    }, getPositionKey(positionInfo)))
            }),
            hiddenPositions.length > 0 && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_AccountDrawer_MiniPortfolio_ExpandoRow__WEBPACK_IMPORTED_MODULE_15__/* .ExpandoRow */ .tw, {
                title: t("common.hidden"),
                isExpanded: showHidden,
                toggle: ()=>setShowHidden((prev)=>!prev),
                numItems: hiddenPositions.length,
                children: hiddenPositions.map((position)=>/*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(PositionListItem, {
                        positionInfo: position,
                        isVisible: false
                    }, getPositionKey(position)))
            })
        ]
    });
}
function PositionListItem({ positionInfo, isVisible = true }) {
    const { chainId, currency0Amount, currency1Amount } = positionInfo;
    const token0 = currency0Amount.currency;
    const token1 = currency1Amount.currency;
    const navigate = (0,react_router_dom__WEBPACK_IMPORTED_MODULE_16__/* .useNavigate */ .s0)();
    const accountDrawer = (0,components_AccountDrawer_MiniPortfolio_hooks__WEBPACK_IMPORTED_MODULE_8__/* .useAccountDrawer */ .Q)();
    const account = (0,hooks_useAccount__WEBPACK_IMPORTED_MODULE_17__/* .useAccount */ .m)();
    const switchChain = (0,hooks_useSwitchChain__WEBPACK_IMPORTED_MODULE_18__/* .useSwitchChain */ .o)();
    const positionUrl = (0,components_Liquidity_utils__WEBPACK_IMPORTED_MODULE_7__/* .getPositionUrl */ .$B)(positionInfo);
    const handleClick = (0,react__WEBPACK_IMPORTED_MODULE_2__.useCallback)(function() {
        var _ref = _async_to_generator(function*(event) {
            event.preventDefault();
            if (account.chainId !== chainId) {
                yield switchChain(chainId);
            }
            accountDrawer.close();
            navigate(positionUrl);
        });
        return function(event) {
            return _ref.apply(this, arguments);
        };
    }(), [
        account.chainId,
        chainId,
        accountDrawer,
        navigate,
        positionUrl,
        switchChain
    ]);
    const analyticsEventProperties = (0,react__WEBPACK_IMPORTED_MODULE_2__.useMemo)(()=>({
            chain_id: chainId,
            pool_token_0_symbol: token0.symbol,
            pool_token_1_symbol: token1.symbol,
            pool_token_0_address: token0.isToken ? token0.wrapped.address : constants_misc__WEBPACK_IMPORTED_MODULE_19__/* .ZERO_ADDRESS */ .r_,
            pool_token_1_address: token1.isToken ? token1.wrapped.address : constants_misc__WEBPACK_IMPORTED_MODULE_19__/* .ZERO_ADDRESS */ .r_
        }), [
        chainId,
        token0,
        token1
    ]);
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(uniswap_src_features_telemetry_Trace__WEBPACK_IMPORTED_MODULE_20__["default"], {
        logPress: true,
        element: uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_21__.InterfaceElementName.MINI_PORTFOLIO_POOLS_ROW,
        properties: analyticsEventProperties,
        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_router_dom__WEBPACK_IMPORTED_MODULE_22__.Link, {
            to: positionUrl,
            onClick: handleClick,
            style: {
                textDecoration: "none",
                display: "block",
                margin: "16px"
            },
            children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Liquidity_LiquidityPositionCard__WEBPACK_IMPORTED_MODULE_23__/* .LiquidityPositionCard */ .T, {
                isMiniVersion: true,
                liquidityPosition: positionInfo,
                showVisibilityOption: true,
                isVisible: isVisible
            })
        })
    });
}
__webpack_require__(24167);


/***/ }),

/***/ 953092:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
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

"use strict";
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