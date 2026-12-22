(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[5906],{

/***/ 339960:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

var __webpack_unused_export__;
__webpack_unused_export__ = ({value:true});exports.$=usePositionVisibilityCheck;var _reactRedux=__webpack_require__(127201);var _selectors=__webpack_require__(226265);var _utils=__webpack_require__(202873);function usePositionVisibilityCheck(){var positionVisibilities=(0,_reactRedux.useSelector)(function(state){return(0,_selectors.selectPositionsVisibility)(state);});var isPositionVisible=function isPositionVisible(_ref){var poolId=_ref.poolId,tokenId=_ref.tokenId,chainId=_ref.chainId,_ref$isFlaggedSpam=_ref.isFlaggedSpam,isFlaggedSpam=_ref$isFlaggedSpam===void 0?false:_ref$isFlaggedSpam;var positionId=(0,_utils.getUniquePositionId)(poolId,tokenId,chainId);var positionState=positionVisibilities[positionId];if(positionState===undefined){return!isFlaggedSpam;}return positionState.isVisible;};return isPositionVisible;}

/***/ }),

/***/ 89662:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 505737:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 726870:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 588441:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 290716:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 294886:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 789467:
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

/***/ 546283:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
// ESM COMPAT FLAG
__webpack_require__.r(__webpack_exports__);

// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  "default": () => (/* binding */ Pool_Pool)
});

// EXTERNAL MODULE: ../../node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(384250);
// EXTERNAL MODULE: ../../node_modules/@uniswap/client-pools/dist/pools/v1/types_pb.js
var types_pb = __webpack_require__(630699);
;// CONCATENATED MODULE: ./src/assets/images/provideLiquidity.png
const provideLiquidity_namespaceObject = __webpack_require__.p + "static/media/provideLiquidity.683eb2157047fe63f334.png";
// EXTERNAL MODULE: ./src/assets/images/token-logo.png
var token_logo = __webpack_require__(962877);
;// CONCATENATED MODULE: ./src/assets/images/v4Hooks.png
const v4Hooks_namespaceObject = __webpack_require__.p + "static/media/v4Hooks.a1c86a193a16160daac2.png";
// EXTERNAL MODULE: ./src/components/AccountDrawer/MiniPortfolio/ExpandoRow.tsx
var ExpandoRow = __webpack_require__(577332);
// EXTERNAL MODULE: ./src/components/AccountDrawer/MiniPortfolio/hooks.ts
var hooks = __webpack_require__(501739);
// EXTERNAL MODULE: ./src/components/Icons/Pool.tsx
var Pool = __webpack_require__(257387);
// EXTERNAL MODULE: ./src/components/Liquidity/LiquidityPositionCard.tsx + 3 modules
var LiquidityPositionCard = __webpack_require__(933040);
// EXTERNAL MODULE: ./src/components/Dialog/DialogV2.tsx
var DialogV2 = __webpack_require__(309128);
// EXTERNAL MODULE: ./src/components/Liquidity/utils.tsx + 1 modules
var utils = __webpack_require__(643054);
// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
;// CONCATENATED MODULE: ./src/components/Liquidity/hooks/LpIncentiveClaim/useFormattedTokenRewards.ts



function useFormattedTokenRewards({ tokenRewards, token }) {
    return (0,react.useMemo)(()=>{
        return (0,utils/* formatTokenAmount */.LH)(tokenRewards, token.decimals);
    }, [
        tokenRewards,
        token.decimals
    ]);
}

// EXTERNAL MODULE: ./src/components/Dialog/Dialog.tsx
var Dialog = __webpack_require__(351881);
// EXTERNAL MODULE: ../../node_modules/react-i18next/dist/es/index.js + 15 modules
var es = __webpack_require__(439891);
;// CONCATENATED MODULE: ./src/components/Liquidity/hooks/LpIncentiveClaim/useLpIncentiveClaimButtonConfig.ts




function useLpIncentiveClaimButtonConfig({ isLoading, isPendingTransaction, onClaim }) {
    const { t } = (0,es.useTranslation)();
    return (0,react.useMemo)(()=>{
        if (isLoading) {
            return {
                title: t("common.confirmWallet"),
                onClick: ()=>{},
                isLoading: true
            };
        }
        if (isPendingTransaction) {
            return {
                title: t("common.transactionPending"),
                onClick: ()=>{},
                isLoading: true
            };
        }
        return {
            title: t("pool.incentives.collect"),
            type: Dialog/* DialogButtonType */.bj.Accent,
            onClick: onClaim,
            isLoading
        };
    }, [
        onClaim,
        isLoading,
        isPendingTransaction,
        t
    ]);
}

// EXTERNAL MODULE: ../../node_modules/@tanstack/react-query/build/modern/useMutation.js
var useMutation = __webpack_require__(797110);
// EXTERNAL MODULE: ./src/hooks/useAccount.ts
var useAccount = __webpack_require__(359352);
// EXTERNAL MODULE: ./src/hooks/useSelectChain.ts
var useSelectChain = __webpack_require__(969241);
// EXTERNAL MODULE: ../../node_modules/react-redux/es/index.js + 21 modules
var react_redux_es = __webpack_require__(127201);
// EXTERNAL MODULE: ./src/state/sagas/lp_incentives/lpIncentivesSaga.ts
var lpIncentivesSaga = __webpack_require__(266399);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/types.ts
var types = __webpack_require__(468799);
;// CONCATENATED MODULE: ./src/hooks/useLpIncentivesClaim.ts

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





function useLpIncentivesClaim() {
    const dispatch = (0,react_redux_es.useDispatch)();
    const selectChain = (0,useSelectChain/* default */.Z)();
    return (0,react.useCallback)((params)=>{
        const wrappedSelectChain = function() {
            var _ref = _async_to_generator(function*(targetChainId) {
                if (!(0,types.isUniverseChainId)(targetChainId)) {
                    return false;
                }
                return selectChain(targetChainId);
            });
            return function wrappedSelectChain(targetChainId) {
                return _ref.apply(this, arguments);
            };
        }();
        dispatch(lpIncentivesSaga/* lpIncentivesClaimSaga */.l.actions.trigger({
            ...params,
            selectChain: wrappedSelectChain
        }));
    }, [
        dispatch,
        selectChain
    ]);
}

// EXTERNAL MODULE: ../../packages/uniswap/src/data/apiClients/tradingApi/TradingApiClient.ts
var TradingApiClient = __webpack_require__(152119);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/smartWallet/eip7702/tradingApiChainIds.ts
var tradingApiChainIds = __webpack_require__(664734);
;// CONCATENATED MODULE: ./src/hooks/useLpIncentivesClaimData.ts

function useLpIncentivesClaimData_asyncGeneratorStep(gen, resolve, reject, _next, _throw, key, arg) {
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
function useLpIncentivesClaimData_async_to_generator(fn) {
    return function() {
        var self = this, args = arguments;
        return new Promise(function(resolve, reject) {
            var gen = fn.apply(self, args);
            function _next(value) {
                useLpIncentivesClaimData_asyncGeneratorStep(gen, resolve, reject, _next, _throw, "next", value);
            }
            function _throw(err) {
                useLpIncentivesClaimData_asyncGeneratorStep(gen, resolve, reject, _next, _throw, "throw", err);
            }
            _next(undefined);
        });
    };
}




function useLpIncentivesClaimData() {
    return (0,react.useCallback)(function() {
        var _ref = useLpIncentivesClaimData_async_to_generator(function*({ walletAddress, chainId, tokens, distributor }) {
            try {
                const numericChainId = Number(chainId);
                if (!(0,types.isUniverseChainId)(numericChainId)) {
                    return {
                        data: null,
                        error: new Error(`Unsupported chainId for LP incentive claim: ${chainId}`)
                    };
                }
                const response = yield (0,TradingApiClient.fetchClaimLpIncentiveRewards)({
                    walletAddress,
                    chainId: (0,tradingApiChainIds.toTradingApiChainId)(numericChainId),
                    tokens,
                    distributor,
                    simulateTransaction: true
                });
                return {
                    data: response,
                    error: null
                };
            } catch (error) {
                return {
                    data: null,
                    error: error instanceof Error ? error : new Error("Failed to fetch claim data")
                };
            }
        });
        return function(_) {
            return _ref.apply(this, arguments);
        };
    }(), []);
}

// EXTERNAL MODULE: ../../packages/uniswap/src/data/tradingApi/__generated__/index.ts
var _generated_ = __webpack_require__(686983);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/accounts/types.ts
var accounts_types = __webpack_require__(9431);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/events.ts
var events = __webpack_require__(478350);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/send.web.ts
var send_web = __webpack_require__(589795);
;// CONCATENATED MODULE: ./src/components/Liquidity/hooks/LpIncentiveClaim/useLpIncentiveClaimMutation.ts

function useLpIncentiveClaimMutation_asyncGeneratorStep(gen, resolve, reject, _next, _throw, key, arg) {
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
function useLpIncentiveClaimMutation_async_to_generator(fn) {
    return function() {
        var self = this, args = arguments;
        return new Promise(function(resolve, reject) {
            var gen = fn.apply(self, args);
            function _next(value) {
                useLpIncentiveClaimMutation_asyncGeneratorStep(gen, resolve, reject, _next, _throw, "next", value);
            }
            function _throw(err) {
                useLpIncentiveClaimMutation_asyncGeneratorStep(gen, resolve, reject, _next, _throw, "throw", err);
            }
            _next(undefined);
        });
    };
}









function useLpIncentiveClaimMutation({ token, onSuccess, onClose, onError }) {
    const account = (0,useAccount/* useAccount */.m)();
    const { address, chainId } = account;
    const lpIncentivesClaim = useLpIncentivesClaim();
    const lpIncentivesClaimData = useLpIncentivesClaimData();
    return (0,useMutation/* useMutation */.D)({
        mutationFn: /*#__PURE__*/ useLpIncentiveClaimMutation_async_to_generator(function*() {
            if (!address || chainId == null || !(0,types.isUniverseChainId)(chainId)) {
                throw new Error("No wallet address available");
            }
            if (!(0,types.isUniverseChainId)(token.chainId)) {
                throw new Error(`Unsupported token chainId for LP incentive claim: ${token.chainId}`);
            }
            const { data, error } = yield lpIncentivesClaimData({
                walletAddress: address,
                chainId: token.chainId,
                tokens: [
                    token.address
                ],
                distributor: _generated_.Distributor.MERKL
            });
            if (error) {
                (0,send_web.sendAnalyticsEvent)(events.UniswapEventName.LpIncentiveCollectRewardsErrorThrown, {
                    error: error.message ?? "Lp Incentive claim rewards error"
                });
                throw error;
            }
            if (!data) {
                throw new Error("No claim data available");
            }
            return new Promise((resolve, reject)=>{
                lpIncentivesClaim({
                    account: {
                        type: accounts_types.AccountType.SignerMnemonic,
                        address
                    },
                    claimData: data,
                    chainId,
                    tokenAddress: token.address,
                    onSuccess: ()=>{
                        resolve();
                    },
                    onFailure: (error2)=>{
                        reject(error2);
                    },
                    setCurrentStep: ()=>{}
                });
            });
        }),
        onSuccess: ()=>{
            var _onSuccess, _onClose;
            (_onSuccess = onSuccess) === null || _onSuccess === void 0 ? void 0 : _onSuccess();
            (_onClose = onClose) === null || _onClose === void 0 ? void 0 : _onClose();
        },
        onError: (error)=>{
            var _onError;
            (_onError = onError) === null || _onError === void 0 ? void 0 : _onError(error);
        }
    });
}

// EXTERNAL MODULE: ./src/components/LpIncentives/constants.ts
var constants = __webpack_require__(863445);
// EXTERNAL MODULE: ../../node_modules/@tamagui/image/dist/esm/Image.mjs
var Image = __webpack_require__(711728);
// EXTERNAL MODULE: ../../packages/ui/src/components/text/Text.tsx + 1 modules
var Text = __webpack_require__(820503);
// EXTERNAL MODULE: ../../packages/ui/src/theme/iconSizes.ts
var iconSizes = __webpack_require__(72757);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/InlineWarningCard/InlineWarningCard.tsx
var InlineWarningCard = __webpack_require__(563795);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/modals/WarningModal/types.ts
var WarningModal_types = __webpack_require__(601371);
// EXTERNAL MODULE: ../../packages/utilities/src/logger/logger.ts + 1 modules
var logger = __webpack_require__(601332);
// EXTERNAL MODULE: ../../packages/utilities/src/react/hooks.ts
var react_hooks = __webpack_require__(832047);
// EXTERNAL MODULE: ./src/utils/swapErrorToUserReadableMessage.tsx
var swapErrorToUserReadableMessage = __webpack_require__(507987);
;// CONCATENATED MODULE: ./src/components/Liquidity/LpIncentiveClaimModal.tsx


const _cn3 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _mt-t-space-spa94665591 ";
const _cn2 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _justifyContent-center _gap-t-space-spa94665589 ";
const _cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-spa94665589 ";
















function LpIncentiveClaimModal({ isOpen, onClose, onSuccess, token = constants.LP_INCENTIVES_REWARD_TOKEN, tokenRewards, isPendingTransaction = false, iconUrl }) {
    const [error, setError] = (0,react.useState)(null);
    const { t } = (0,es.useTranslation)();
    const formattedTokenRewards = useFormattedTokenRewards({
        tokenRewards,
        token
    });
    const { mutate: claim, isPending } = useLpIncentiveClaimMutation({
        token,
        onSuccess,
        onClose,
        onError: (error2)=>{
            if ((0,swapErrorToUserReadableMessage/* didUserReject */.J)(error2)) {
                return;
            }
            (0,logger.getLogger)().error(error2, {
                tags: {
                    file: "LpIncentiveClaimModal",
                    function: "useLpIncentiveClaimMutation"
                }
            });
            setError(t("pool.incentives.collectFailed"));
        }
    });
    const handleClaim = (0,react_hooks.useEvent)(({ skipAnalytics = false } = {})=>{
        if (!skipAnalytics) {
            (0,send_web.sendAnalyticsEvent)(events.UniswapEventName.LpIncentiveCollectRewardsRetry);
        }
        setError(null);
        claim();
    });
    (0,react.useEffect)(()=>{
        if (isOpen && !isPendingTransaction) {
            handleClaim({
                skipAnalytics: true
            });
        }
    }, [
        isOpen,
        isPendingTransaction,
        handleClaim
    ]);
    const buttonConfig = useLpIncentiveClaimButtonConfig({
        isLoading: isPending,
        isPendingTransaction,
        onClaim: ()=>handleClaim()
    });
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(DialogV2/* DialogV2 */.W, {
        isOpen: isOpen,
        icon: iconUrl ? /*#__PURE__*/ (0,jsx_runtime.jsx)(Image/* Image */.E, {
            src: iconUrl,
            width: iconSizes/* iconSizes */._.icon48,
            height: iconSizes/* iconSizes */._.icon48,
            objectFit: "cover"
        }) : void 0,
        title: t("pool.incentives.collectingRewards"),
        subtext: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
            className: _cn,
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                    className: _cn2,
                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                        variant: "body2",
                        children: `${formattedTokenRewards} ${token.symbol}`
                    })
                }),
                error && /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                    className: _cn3,
                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(InlineWarningCard.InlineWarningCard, {
                        severity: WarningModal_types.WarningSeverity.Medium,
                        description: t("pool.incentives.collectFailed"),
                        hideCtaIcon: true
                    })
                })
            ]
        }),
        displayHelpCTA: true,
        onClose: onClose,
        primaryButtonOnClick: buttonConfig.onClick,
        isPrimaryButtonLoading: buttonConfig.isLoading,
        modalName: events.ModalName.LpIncentiveClaimModal,
        primaryButtonText: buttonConfig.title
    });
}
__webpack_require__(588441);

;// CONCATENATED MODULE: ./src/assets/images/dotted-grid-dark.png
const dotted_grid_dark_namespaceObject = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAuQAAADACAYAAABMBnZsAAAACXBIWXMAAAsTAAALEwEAmpwYAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAATZSURBVHgB7d2hcQQwEARByUSRPHL+8Z0TEHA90JBuPAEsuJL2zJwFAAAkfhYAAJAxyAEAIGSQAwBAyCAHAIDQdZB/Pp/f9U9arVar1Wq1Wq32+3Z7ZQUAADpOVgAAIGSQAwBAyCAHAICQQQ4AACGDHAAAQgY5AACEDHIAAAgZ5AAAEDLIAQAgdB3kvjrVarVarVar1WrftHtmzgIAABJOVgAAIGSQAwBAyCAHAICQQQ4AACGDHAAAQgY5AACEDHIAAAgZ5AAAEDLIAQAgdB3kvjrVarVarVar1WrftHtmzgIAABJOVgAAIGSQAwBAyCAHAICQQQ4AACGDHAAAQgY5AACEDHIAAAgZ5AAAEDLIAQAgdB3kvjrVarVarVar1WrftHtmzgIAABJOVgAAIGSQAwBAyCAHAICQQQ4AACGDHAAAQgY5AACEDHIAAAgZ5AAAEDLIAQAgdB3kvjrVarVarVar1WrftHtmzgIAABJOVgAAIGSQAwBAyCAHAICQQQ4AACGDHAAAQgY5AACEDHIAAAgZ5AAAEDLIAQAgdB3kvjrVarVarVar1WrftHtmzgIAABJOVgAAIGSQAwBAyCAHAICQQQ4AACGDHAAAQgY5AACEDHIAAAgZ5AAAEDLIAQAgdB3kvjrVarVarVar1WrftHtmzgIAABJOVgAAIGSQAwBAyCAHAICQQQ4AACGDHAAAQgY5AACEDHIAAAgZ5AAAEDLIAQAgdB3kvjrVarVarVar1WrftHtmzgIAABJOVgAAIGSQAwBAyCAHAICQQQ4AACGDHAAAQgY5AACEDHIAAAgZ5AAAEDLIAQAgdB3kvjrVarVarVar1WrftHtmzgIAABJOVgAAIGSQAwBAyCAHAICQQQ4AACGDHAAAQgY5AACEDHIAAAgZ5AAAEDLIAQAgdB3kvjrVarVarVar1WrftHtmzgIAABJOVgAAIGSQAwBAyCAHAICQQQ4AACGDHAAAQgY5AACEDHIAAAgZ5AAAEDLIAQAgdB3kvjrVarVarVar1WrftHtmzgIAABJOVgAAIGSQAwBAyCAHAICQQQ4AACGDHAAAQgY5AACEDHIAAAgZ5AAAEDLIAQAgdB3kvjrVarVarVar1WrftHtmzgIAABJOVgAAIGSQAwBAyCAHAICQQQ4AACGDHAAAQgY5AACEDHIAAAgZ5AAAEDLIAQAgdB3kvjrVarVarVar1WrftHtmzgIAABJOVgAAIGSQAwBAyCAHAICQQQ4AACGDHAAAQgY5AACEDHIAAAgZ5AAAEDLIAQAgdB3kvjrVarVarVar1WrftHtmzgIAABJOVgAAIGSQAwBAyCAHAICQQQ4AACGDHAAAQgY5AACEDHIAAAgZ5AAAEDLIAQAgdB3kvjrVarVarVar1WrftHtmzgIAABJOVgAAIGSQAwBAyCAHAICQQQ4AACGDHAAAQgY5AACEDHIAAAgZ5AAAEDLIAQAgdB3kvjrVarVarVar1WrftHtmzgIAABJOVgAAIGSQAwBAyCAHAICQQQ4AACGDHAAAQgY5AACEDHIAAAgZ5AAAEDLIAQAgdB3kvjrVarVarVar1WrftHtmzgIAABJOVgAAIGSQAwBAyCAHAICQQQ4AACGDHAAAQgY5AACEDHIAAAgZ5AAAEDLIAQAg9AdapOUDos0ifQAAAABJRU5ErkJggg==";
;// CONCATENATED MODULE: ./src/assets/images/dotted-grid.png
const dotted_grid_namespaceObject = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAuQAAADACAYAAABMBnZsAAAACXBIWXMAAAsTAAALEwEAmpwYAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAATWSURBVHgB7d2xbQQgFAXBj2P6cP81XGOmAALrAjaZkci2gBcgWDOzBwAASPwMAACQMcgBACBkkAMAQMggBwCA0HWQfz6f3/knrVar1Wq1Wq1W+327xisrAACQcWUFAABCBjkAAIQMcgAACBnkAAAQMsgBACBkkAMAQMggBwCAkEEOAAAhgxwAAELXQe6rU61Wq9VqtVqt9k27ztkDAAAkXFkBAICQQQ4AACGDHAAAQgY5AACEDHIAAAgZ5AAAEDLIAQAgZJADAEDIIAcAgNB1kPvqVKvVarVarVarfdOuc/YAAAAJV1YAACBkkAMAQMggBwCAkEEOAAAhgxwAAEIGOQAAhAxyAAAIGeQAABAyyAEAIHQd5L461Wq1Wq1Wq9Vq37TrnD0AAEDClRUAAAgZ5AAAEDLIAQAgZJADAEDIIAcAgJBBDgAAIYMcAABCBjkAAIQMcgAACF0Hua9OtVqtVqvVarXaN+06Zw8AAJBwZQUAAEIGOQAAhAxyAAAIGeQAABAyyAEAIGSQAwBAyCAHAICQQQ4AACGDHAAAQtdB7qtTrVar1Wq1Wq32TbvO2QMAACRcWQEAgJBBDgAAIYMcAABCBjkAAIQMcgAACBnkAAAQMsgBACBkkAMAQMggBwCA0HWQ++pUq9VqtVqtVqt9065z9gAAAAlXVgAAIGSQAwBAyCAHAICQQQ4AACGDHAAAQgY5AACEDHIAAAgZ5AAAEDLIAQAgdB3kvjrVarVarVar1WrftOucPQAAQMKVFQAACBnkAAAQMsgBACBkkAMAQMggBwCAkEEOAAAhgxwAAEIGOQAAhAxyAAAIXQe5r061Wq1Wq9Vqtdo37TpnDwAAkHBlBQAAQgY5AACEDHIAAAgZ5AAAEDLIAQAgZJADAEDIIAcAgJBBDgAAIYMcAABC10Huq1OtVqvVarVarfZNu87ZAwAAJFxZAQCAkEEOAAAhgxwAAEIGOQAAhAxyAAAIGeQAABAyyAEAIGSQAwBAyCAHAIDQdZD76lSr1Wq1Wq1Wq33TrnP2AAAACVdWAAAgZJADAEDIIAcAgJBBDgAAIYMcAABCBjkAAIQMcgAACBnkAAAQMsgBACB0HeS+OtVqtVqtVqvVat+065w9AABAwpUVAAAIGeQAABAyyAEAIGSQAwBAyCAHAICQQQ4AACGDHAAAQgY5AACEDHIAAAhdB7mvTrVarVar1Wq12jftOmcPAACQcGUFAABCBjkAAIQMcgAACBnkAAAQMsgBACBkkAMAQMggBwCAkEEOAAAhgxwAAELXQe6rU61Wq9VqtVqt9k27ztkDAAAkXFkBAICQQQ4AACGDHAAAQgY5AACEDHIAAAgZ5AAAEDLIAQAgZJADAEDIIAcAgNB1kPvqVKvVarVarVarfdOuc/YAAAAJV1YAACBkkAMAQMggBwCAkEEOAAAhgxwAAEIGOQAAhAxyAAAIGeQAABAyyAEAIHQd5L461Wq1Wq1Wq9Vq37TrnD0AAEDClRUAAAgZ5AAAEDLIAQAgZJADAEDIIAcAgJBBDgAAIYMcAABCBjkAAIQMcgAACF0Hua9OtVqtVqvVarXaN+06Zw8AAJBwZQUAAEIGOQAAhAxyAAAIGeQAABAyyAEAIGSQAwBAyCAHAICQQQ4AACGDHAAAQn8TgNstrEdwkQAAAABJRU5ErkJggg==";
// EXTERNAL MODULE: ./src/state/transactions/hooks.tsx
var transactions_hooks = __webpack_require__(241403);
// EXTERNAL MODULE: ./src/state/transactions/types.ts
var transactions_types = __webpack_require__(288954);
;// CONCATENATED MODULE: ./src/hooks/useLpIncentivesTransactionState.ts




function useLpIncentivesTransactionState() {
    const [isPendingTransaction, setIsPendingTransaction] = (0,react.useState)(false);
    const pendingTransactions = (0,transactions_hooks/* usePendingTransactions */.VQ)();
    (0,react.useEffect)(()=>{
        const hasPendingClaim = pendingTransactions.some((tx)=>(0,transactions_types/* getWebTransactionType */.Kt)(tx.info) === transactions_types/* WebTransactionType */.VX.LP_INCENTIVES_CLAIM_REWARDS);
        setIsPendingTransaction(hasPendingClaim);
    }, [
        pendingTransactions
    ]);
    return isPendingTransaction;
}

// EXTERNAL MODULE: ../../node_modules/jotai/index.js
var jotai = __webpack_require__(677494);
// EXTERNAL MODULE: ../../node_modules/jotai/utils.js
var jotai_utils = __webpack_require__(780387);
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
// EXTERNAL MODULE: ../../packages/utilities/src/time/time.ts + 1 modules
var time = __webpack_require__(87602);
;// CONCATENATED MODULE: ../../packages/uniswap/src/data/rest/getPoolsRewards.ts

function getPoolsRewards_asyncGeneratorStep(gen, resolve, reject, _next, _throw, key, arg) {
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
function getPoolsRewards_async_to_generator(fn) {
    return function() {
        var self = this, args = arguments;
        return new Promise(function(resolve, reject) {
            var gen = fn.apply(self, args);
            function _next(value) {
                getPoolsRewards_asyncGeneratorStep(gen, resolve, reject, _next, _throw, "next", value);
            }
            function _throw(err) {
                getPoolsRewards_asyncGeneratorStep(gen, resolve, reject, _next, _throw, "throw", err);
            }
            _next(undefined);
        });
    };
}








function useGetPoolsRewards(input, enabled = true) {
    const liveEnabled = (0,base.restQueryEnabled)(input, enabled);
    const basename = (0,connectRestPoolsFixtureWire/* poolsFixtureBasenameGetRewards */.Pm)(input);
    const { useFixtureBranch, useLiveBranch, missingFixture, missingFixtureMessage } = (0,restFixtureBranch.usePoolsRestFixtureBranch)(basename, liveEnabled);
    const fixtureQuery = (0,useQuery/* useQuery */.a)({
        queryKey: [
            "connectRestFixture",
            "pools",
            "GetRewards",
            basename
        ],
        queryFn: ()=>(0,fetchConnectRestPoolsFixture/* fetchGetRewardsFixtureByBasename */.C5)((0,restFixtureBranch.requirePoolsFixtureBasename)(basename)),
        enabled: useFixtureBranch,
        staleTime: Number.POSITIVE_INFINITY,
        gcTime: time.REACT_QUERY_GC_TIME_FOREVER_MS,
        retry: false
    });
    const liveQuery = (0,use_query/* useQuery */.a)(api_PoolsService_connectquery/* getRewards */.rl, input, {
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
            "GetRewards",
            "missing",
            basename
        ],
        queryFn: /*#__PURE__*/ getPoolsRewards_async_to_generator(function*() {
            throw new Error(missingFixtureMessage ?? "Missing pools fixture file");
        }),
        enabled: missingFixture,
        retry: false
    });
    return useFixtureBranch ? fixtureQuery : missingFixture ? missingFixtureQuery : liveQuery;
}

;// CONCATENATED MODULE: ./src/hooks/useLpIncentives.ts

function useLpIncentives_asyncGeneratorStep(gen, resolve, reject, _next, _throw, key, arg) {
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
function useLpIncentives_async_to_generator(fn) {
    return function() {
        var self = this, args = arguments;
        return new Promise(function(resolve, reject) {
            var gen = fn.apply(self, args);
            function _next(value) {
                useLpIncentives_asyncGeneratorStep(gen, resolve, reject, _next, _throw, "next", value);
            }
            function _throw(err) {
                useLpIncentives_asyncGeneratorStep(gen, resolve, reject, _next, _throw, "throw", err);
            }
            _next(undefined);
        });
    };
}







const lpIncentivesLastClaimedAtom = (0,jotai_utils.atomWithStorage)("lpIncentivesLastClaimed", null);
function useLpIncentives() {
    var _account, _account1;
    const isPendingTransaction = useLpIncentivesTransactionState();
    const [isModalOpen, setIsModalOpen] = (0,react.useState)(false);
    const [tokenRewards, setTokenRewards] = (0,react.useState)("0");
    const [hasCollectedRewards, setHasCollectedRewards] = (0,react.useState)(false);
    const account = (0,useAccount/* useAccount */.m)();
    const [, setLastClaimed] = (0,jotai.useAtom)(lpIncentivesLastClaimedAtom);
    const { refetch } = useGetPoolsRewards({
        walletAddress: (_account = account) === null || _account === void 0 ? void 0 : _account.address,
        chainIds: [
            types.UniverseChainId.Mainnet
        ],
        reload: true
    }, false);
    const onTransactionSuccess = (0,react.useCallback)(/*#__PURE__*/ useLpIncentives_async_to_generator(function*() {
        var _account;
        setIsModalOpen(false);
        setHasCollectedRewards(true);
        if ((_account = account) === null || _account === void 0 ? void 0 : _account.address) {
            try {
                var _rewardsData;
                const { data: rewardsData } = yield refetch();
                const rewardsAmount = (_rewardsData = rewardsData) === null || _rewardsData === void 0 ? void 0 : _rewardsData.totalUnclaimedAmountUni;
                if (rewardsAmount && rewardsAmount !== "0") {
                    setLastClaimed({
                        timestamp: Date.now(),
                        amount: rewardsAmount
                    });
                } else {
                    setLastClaimed(null);
                }
            } catch (error) {
                setLastClaimed(null);
            }
        }
    }), [
        refetch,
        (_account1 = account) === null || _account1 === void 0 ? void 0 : _account1.address,
        setLastClaimed
    ]);
    const openModal = (0,react.useCallback)(()=>{
        setIsModalOpen(true);
    }, []);
    const closeModal = (0,react.useCallback)(()=>{
        setIsModalOpen(false);
    }, []);
    return {
        isPendingTransaction,
        isModalOpen,
        tokenRewards,
        openModal,
        closeModal,
        setTokenRewards,
        onTransactionSuccess,
        hasCollectedRewards
    };
}

// EXTERNAL MODULE: ../../node_modules/ms/index.js
var ms = __webpack_require__(510936);
var ms_default = /*#__PURE__*/__webpack_require__.n(ms);
;// CONCATENATED MODULE: ./src/hooks/useLpIncentiveRewardsCard.ts









const FIVE_MINUTES_MS = ms_default()("5m");
function useLpIncentiveRewardsCard({ walletAddress, chainIds = [
    types.UniverseChainId.Mainnet
], token, initialHasCollectedRewards, setTokenRewards }) {
    var _rewardsData, _rewardsData1, _rewardsData2, _rewardsData3;
    const { data: rewardsData, isLoading, error } = useGetPoolsRewards({
        walletAddress,
        chainIds
    }, Boolean(walletAddress));
    const [lastClaimed, setLastClaimed] = (0,jotai.useAtom)(lpIncentivesLastClaimedAtom);
    const effectivelyClaimed = (0,react.useMemo)(()=>{
        var _rewardsData;
        if (initialHasCollectedRewards) {
            return true;
        }
        if (!lastClaimed || !((_rewardsData = rewardsData) === null || _rewardsData === void 0 ? void 0 : _rewardsData.totalUnclaimedAmountUni)) {
            return false;
        }
        const timeDiff = Date.now() - lastClaimed.timestamp;
        return timeDiff < FIVE_MINUTES_MS && rewardsData.totalUnclaimedAmountUni === lastClaimed.amount;
    }, [
        initialHasCollectedRewards,
        lastClaimed,
        (_rewardsData = rewardsData) === null || _rewardsData === void 0 ? void 0 : _rewardsData.totalUnclaimedAmountUni
    ]);
    const { lpIncentiveRewards, userHasRewards, isParseRewardsError } = (0,react.useMemo)(()=>{
        if (effectivelyClaimed) {
            return {
                lpIncentiveRewards: "0",
                userHasRewards: false,
                isParseRewardsError: false
            };
        }
        try {
            var _rewardsData;
            const threshold = BigInt(10) ** BigInt(token.decimals - 3);
            const rewards = ((_rewardsData = rewardsData) === null || _rewardsData === void 0 ? void 0 : _rewardsData.totalUnclaimedAmountUni) ?? "0";
            return {
                lpIncentiveRewards: (0,utils/* formatTokenAmount */.LH)(rewards, token.decimals),
                userHasRewards: BigInt(rewards) >= threshold,
                isParseRewardsError: false
            };
        } catch (e) {
            (0,logger.getLogger)().error(e, {
                tags: {
                    file: "useLpIncentiveRewardsCard.ts",
                    function: "lpIncentiveRewards"
                }
            });
            return {
                lpIncentiveRewards: "-",
                userHasRewards: false,
                isParseRewardsError: true
            };
        }
    }, [
        effectivelyClaimed,
        (_rewardsData1 = rewardsData) === null || _rewardsData1 === void 0 ? void 0 : _rewardsData1.totalUnclaimedAmountUni,
        token.decimals
    ]);
    const isCollectButtonDisabled = (0,react.useMemo)(()=>Boolean(!userHasRewards || error), [
        userHasRewards,
        error
    ]);
    (0,react.useEffect)(()=>{
        var _rewardsData;
        if (effectivelyClaimed) {
            setTokenRewards("0");
            return;
        }
        const rewards = ((_rewardsData = rewardsData) === null || _rewardsData === void 0 ? void 0 : _rewardsData.totalUnclaimedAmountUni) ?? "0";
        setTokenRewards(rewards);
    }, [
        (_rewardsData2 = rewardsData) === null || _rewardsData2 === void 0 ? void 0 : _rewardsData2.totalUnclaimedAmountUni,
        setTokenRewards,
        effectivelyClaimed
    ]);
    (0,react.useEffect)(()=>{
        if (lastClaimed && Date.now() - lastClaimed.timestamp > FIVE_MINUTES_MS) {
            setLastClaimed(null);
        }
    }, [
        lastClaimed,
        setLastClaimed
    ]);
    const rewardsError = (0,react.useMemo)(()=>Boolean(error) || isParseRewardsError, [
        error,
        isParseRewardsError
    ]);
    return {
        totalUnclaimedAmountUni: (_rewardsData3 = rewardsData) === null || _rewardsData3 === void 0 ? void 0 : _rewardsData3.totalUnclaimedAmountUni,
        isLoading,
        error,
        effectivelyClaimed,
        lpIncentiveRewards,
        userHasRewards,
        isParseRewardsError,
        isCollectButtonDisabled,
        rewardsError
    };
}

// EXTERNAL MODULE: ../../node_modules/react-router/dist/index.js
var dist = __webpack_require__(656894);
// EXTERNAL MODULE: ../../packages/ui/src/theme/shadows.ts
var shadows = __webpack_require__(623795);
// EXTERNAL MODULE: ../../packages/ui/src/hooks/useIsDarkMode.tsx
var useIsDarkMode = __webpack_require__(107164);
// EXTERNAL MODULE: ../../node_modules/@tamagui/web/dist/esm/hooks/useMedia.mjs
var useMedia = __webpack_require__(761321);
// EXTERNAL MODULE: ../../packages/ui/src/loading/Skeleton.web.tsx
var Skeleton_web = __webpack_require__(295374);
// EXTERNAL MODULE: ../../packages/ui/src/loading/FlexLoader.tsx
var FlexLoader = __webpack_require__(939589);
// EXTERNAL MODULE: ../../packages/ui/src/components/layout/Flex.tsx
var Flex = __webpack_require__(27026);
// EXTERNAL MODULE: ../../packages/ui/src/components/buttons/Button/Button.tsx
var Button = __webpack_require__(725563);
// EXTERNAL MODULE: ../../packages/ui/src/components/touchable/TouchableArea/TouchableArea.tsx + 4 modules
var TouchableArea = __webpack_require__(626520);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/ArrowRight.tsx
var ArrowRight = __webpack_require__(849581);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/InfoCircleFilled.tsx
var InfoCircleFilled = __webpack_require__(35292);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/text/LearnMoreLink.tsx
var LearnMoreLink = __webpack_require__(516567);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/tooltip/InfoTooltip.web.tsx
var InfoTooltip_web = __webpack_require__(764446);
// EXTERNAL MODULE: ../../packages/uniswap/src/constants/urls.ts
var urls = __webpack_require__(796058);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/Trace.tsx
var Trace = __webpack_require__(720720);
// EXTERNAL MODULE: ../../packages/utilities/src/platform/index.web.ts
var index_web = __webpack_require__(980933);
;// CONCATENATED MODULE: ./src/components/Liquidity/LpIncentiveRewardsCard.tsx


const _cn6 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-spa94665587 ";
const _cn5 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-spa94665589 ";
const _cn4 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-spa94665591 ";
const LpIncentiveRewardsCard_cn3 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-spa94665593 _alignItems-center ";
const LpIncentiveRewardsCard_cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _width-10037 _gap-t-space-spa94665587 ";
const LpIncentiveRewardsCard_cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-space-betwe3241 ";


















function LpIncentiveRewardsCard({ onCollectRewards, token = constants.LP_INCENTIVES_REWARD_TOKEN, walletAddress, chainIds = [
    types.UniverseChainId.Mainnet
], setTokenRewards, initialHasCollectedRewards }) {
    const { t } = (0,es.useTranslation)();
    const navigate = (0,dist/* useNavigate */.s0)();
    const shadowPropsShort = (0,shadows/* useShadowPropsShort */.Y6)();
    const shadowPropsMedium = (0,shadows/* useShadowPropsMedium */.TZ)();
    const isDarkMode = (0,useIsDarkMode.useIsDarkMode)();
    const media = (0,useMedia/* useMedia */.GS)();
    const isSmallScreen = media.sm;
    const { isLoading, lpIncentiveRewards, userHasRewards, isCollectButtonDisabled, rewardsError } = useLpIncentiveRewardsCard({
        walletAddress,
        chainIds,
        token,
        initialHasCollectedRewards,
        setTokenRewards
    });
    const renderRewardsAmount = ()=>{
        if (isLoading) {
            return /*#__PURE__*/ (0,jsx_runtime.jsx)(Skeleton_web.Skeleton, {
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(FlexLoader/* FlexLoader */.O, {
                    borderRadius: "$rounded4",
                    height: isSmallScreen ? 20 : 36,
                    opacity: 0.4,
                    width: isSmallScreen ? 46 : 100,
                    mb: "$spacing4"
                })
            });
        }
        if (rewardsError) {
            return /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                variant: isSmallScreen ? "subheading1" : "heading2",
                color: "$neutral1",
                children: "-"
            });
        }
        return /*#__PURE__*/ (0,jsx_runtime.jsxs)(Text.Text, {
            variant: isSmallScreen ? "subheading1" : "heading2",
            color: userHasRewards ? "$accent1" : "$neutral1",
            children: [
                lpIncentiveRewards,
                " ",
                token.symbol
            ]
        });
    };
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
        group: true,
        cursor: "default",
        children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(Flex.Flex, {
            height: isSmallScreen ? 142 : 192,
            p: isSmallScreen ? "$spacing16" : "$spacing24",
            justifyContent: "space-between",
            backgroundColor: "$surface2",
            borderWidth: 1,
            borderColor: "$surface3",
            borderRadius: "$rounded20",
            overflow: "hidden",
            transition: "all 0.2s ease-out",
            "$group-hover": shadowPropsMedium["$platform-web"],
            ...shadowPropsShort,
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
                    position: "absolute",
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    background: `url(${isDarkMode ? dotted_grid_namespaceObject : dotted_grid_dark_namespaceObject})`,
                    backgroundPosition: "center",
                    backgroundSize: "100% 100%",
                    backgroundRepeat: "no-repeat",
                    transition: "transform 0.2s ease-out",
                    "$group-hover": {
                        transform: [
                            {
                                scale: 1.2
                            }
                        ]
                    }
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                    className: LpIncentiveRewardsCard_cn,
                    children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: LpIncentiveRewardsCard_cn2,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                className: LpIncentiveRewardsCard_cn,
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                        className: LpIncentiveRewardsCard_cn3,
                                        children: [
                                            renderRewardsAmount(),
                                            !rewardsError && /*#__PURE__*/ (0,jsx_runtime.jsx)(Image/* Image */.E, {
                                                src: token_logo,
                                                width: isSmallScreen ? 24 : 28,
                                                height: isSmallScreen ? 24 : 28,
                                                objectFit: "cover"
                                            })
                                        ]
                                    }),
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                                        emphasis: "primary",
                                        size: isSmallScreen ? "xxsmall" : "small",
                                        maxWidth: "fit-content",
                                        onPress: onCollectRewards,
                                        borderColor: isCollectButtonDisabled ? "$neutral3" : "unset",
                                        isDisabled: isCollectButtonDisabled,
                                        children: t("pool.incentives.collectRewards")
                                    })
                                ]
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                className: _cn4,
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                        variant: isSmallScreen ? "body4" : "body3",
                                        color: "$neutral2",
                                        children: rewardsError ? t("pool.incentives.yourRewards.error") : t("pool.incentives.rewardsEarned")
                                    }),
                                    !index_web.isMobileWeb && /*#__PURE__*/ (0,jsx_runtime.jsx)(InfoTooltip_web.InfoTooltip, {
                                        placement: "top",
                                        trigger: /*#__PURE__*/ (0,jsx_runtime.jsx)(TouchableArea.TouchableArea, {
                                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(InfoCircleFilled.InfoCircleFilled, {
                                                color: "$neutral3",
                                                size: "$icon.16"
                                            })
                                        }),
                                        text: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                            className: _cn5,
                                            children: [
                                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                    variant: "body4",
                                                    color: "$neutral1",
                                                    children: rewardsError ? t("pool.incentives.yourRewards.error.description") : t("pool.incentives.administeredRewards")
                                                }),
                                                !rewardsError && /*#__PURE__*/ (0,jsx_runtime.jsx)(Trace.Trace, {
                                                    logPress: true,
                                                    eventOnTrigger: events.UniswapEventName.LpIncentiveLearnMoreCtaClicked,
                                                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(LearnMoreLink.LearnMoreLink, {
                                                        textVariant: "buttonLabel4",
                                                        url: urls.uniswapUrls.helpArticleUrls.lpIncentiveInfo
                                                    })
                                                })
                                            ]
                                        })
                                    })
                                ]
                            })
                        ]
                    })
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                    className: _cn6,
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Trace.Trace, {
                            logPress: true,
                            eventOnTrigger: events.UniswapEventName.LpIncentiveLearnMoreCtaClicked,
                            children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(TouchableArea.TouchableArea, {
                                group: "item",
                                row: true,
                                gap: "$spacing6",
                                alignItems: "center",
                                hoverStyle: {
                                    opacity: 0.8
                                },
                                onPress: ()=>navigate("/explore/pools"),
                                alignSelf: "flex-start",
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                        variant: isSmallScreen ? "body4" : "body3",
                                        color: "$neutral1",
                                        children: t("pool.incentives.uni.findMore")
                                    }),
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
                                        animation: "simple",
                                        enterStyle: {
                                            x: 0
                                        },
                                        x: 0,
                                        "$group-item-hover": {
                                            x: 4
                                        },
                                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(ArrowRight/* ArrowRight */.o, {
                                            color: "$neutral1",
                                            size: isSmallScreen ? iconSizes/* iconSizes */._.icon12 : iconSizes/* iconSizes */._.icon16
                                        })
                                    })
                                ]
                            })
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                            variant: isSmallScreen ? "body4" : "body3",
                            color: "$neutral2",
                            children: t("pool.incentives.eligible")
                        })
                    ]
                })
            ]
        })
    });
}
/* harmony default export */ const Liquidity_LpIncentiveRewardsCard = (LpIncentiveRewardsCard);
__webpack_require__(290716);

// EXTERNAL MODULE: ./src/components/Pools/PoolTable/PoolTable.tsx
var PoolTable = __webpack_require__(697871);
// EXTERNAL MODULE: ./src/graphql/data/util.tsx
var util = __webpack_require__(153152);
// EXTERNAL MODULE: ./src/lib/styled-components.ts
var styled_components = __webpack_require__(893636);
// EXTERNAL MODULE: ./src/components/DropdownSelector/index.tsx + 1 modules
var DropdownSelector = __webpack_require__(391492);
// EXTERNAL MODULE: ./src/components/Liquidity/constants.ts
var Liquidity_constants = __webpack_require__(434914);
// EXTERNAL MODULE: ./src/theme/components/styles/clickable.tsx
var clickable = __webpack_require__(350501);
// EXTERNAL MODULE: ../../packages/ui/src/components/checkbox/LabeledCheckbox.tsx
var LabeledCheckbox = __webpack_require__(847469);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/Plus.tsx
var Plus = __webpack_require__(594514);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/RotatableChevron.tsx + 1 modules
var RotatableChevron = __webpack_require__(30354);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/StatusIndicatorCircle.tsx
var StatusIndicatorCircle = __webpack_require__(209003);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/network/NetworkFilter.tsx
var NetworkFilter = __webpack_require__(495954);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/hooks/useEnabledChains.ts + 1 modules
var useEnabledChains = __webpack_require__(974077);
;// CONCATENATED MODULE: ./src/pages/Pool/Positions/PositionsHeader.tsx


const PositionsHeader_cn5 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-1 _flexDirection-row _alignItems-center _height-10037 _gap-t-space-gap52 ";
const PositionsHeader_cn4 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-spa94665586 ";
const PositionsHeader_cn3 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap56  _flexDirection-_sm_column";
const PositionsHeader_cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-16px ";
const PositionsHeader_cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-spa94665593 _width-10037 _justifyContent-space-betwe3241 _alignItems-center ";














const StyledDropdownButton = {
    borderRadius: "$rounded16",
    py: "$padding8",
    px: "$padding12",
    backgroundColor: "$surface3",
    borderWidth: 0,
    hoverStyle: {
        ...clickable/* ClickableTamaguiStyle */.G.hoverStyle,
        backgroundColor: "none"
    }
};
const PROTOCOL_VERSIONS = [
    types_pb/* ProtocolVersion */.Qe.V4,
    types_pb/* ProtocolVersion */.Qe.V3,
    types_pb/* ProtocolVersion */.Qe.V2
];
function PositionsHeader({ showFilters = true, selectedChain, selectedVersions, selectedStatus, onChainChange, onVersionChange, onStatusChange }) {
    const { t } = (0,es.useTranslation)();
    const { chains } = (0,useEnabledChains.useEnabledChains)();
    const navigate = (0,dist/* useNavigate */.s0)();
    const media = (0,useMedia/* useMedia */.GS)();
    const statusFilterOptions = (0,react.useMemo)(()=>{
        return [
            types_pb/* PositionStatus */.H6.IN_RANGE,
            types_pb/* PositionStatus */.H6.OUT_OF_RANGE,
            types_pb/* PositionStatus */.H6.CLOSED
        ].map((status)=>{
            var _selectedStatus;
            const config = Liquidity_constants/* lpStatusConfig */.o[status];
            if (!config) {
                return /*#__PURE__*/ (0,jsx_runtime.jsx)(jsx_runtime.Fragment, {});
            }
            return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: PositionsHeader_cn,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(StatusIndicatorCircle/* StatusIndicatorCircle */.z, {
                        color: config.color
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(LabeledCheckbox/* LabeledCheckbox */.f, {
                        py: "$spacing4",
                        size: "$icon.18",
                        hoverStyle: {
                            opacity: 0.8,
                            backgroundColor: "unset"
                        },
                        containerStyle: {
                            flex: 1
                        },
                        checkboxPosition: "end",
                        checked: ((_selectedStatus = selectedStatus) === null || _selectedStatus === void 0 ? void 0 : _selectedStatus.includes(status)) ?? false,
                        text: (0,utils/* getProtocolStatusLabel */.Qr)(status, t),
                        onCheckPressed: ()=>onStatusChange(status)
                    })
                ]
            }, `PositionsHeader-status-${status}`);
        });
    }, [
        selectedStatus,
        onStatusChange,
        t
    ]);
    const versionFilterOptions = (0,react.useMemo)(()=>{
        return PROTOCOL_VERSIONS.map((version)=>{
            var _selectedVersions;
            return /*#__PURE__*/ (0,jsx_runtime.jsx)(LabeledCheckbox/* LabeledCheckbox */.f, {
                py: "$spacing4",
                hoverStyle: {
                    opacity: 0.8,
                    backgroundColor: "unset"
                },
                checkboxPosition: "end",
                checked: ((_selectedVersions = selectedVersions) === null || _selectedVersions === void 0 ? void 0 : _selectedVersions.includes(version)) ?? false,
                text: (0,utils/* getProtocolVersionLabel */.uR)(version),
                onCheckPressed: ()=>onVersionChange(version)
            }, `PositionsHeader-version-${version}`);
        });
    }, [
        selectedVersions,
        onVersionChange
    ]);
    const createOptions = (0,react.useMemo)(()=>PROTOCOL_VERSIONS.map((version)=>{
            const protocolVersionLabel = (0,utils/* getProtocolVersionLabel */.uR)(version);
            return /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
                p: "$spacing8",
                ...clickable/* ClickableTamaguiStyle */.G,
                onPress: ()=>{
                    navigate(`/positions/create/${protocolVersionLabel}`);
                },
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                    variant: "body2",
                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                        i18nKey: "position.new.protocol",
                        values: {
                            protocol: protocolVersionLabel
                        }
                    })
                })
            }, `PositionsHeader-create-${protocolVersionLabel}`);
        }), [
        navigate
    ]);
    const [createDropdownOpen, setCreateDropdownOpen] = (0,react.useState)(false);
    const [protocolDropdownOpen, setProtocolDropdownOpen] = (0,react.useState)(false);
    const [statusDropdownOpen, setStatusDropdownOpen] = (0,react.useState)(false);
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
        className: PositionsHeader_cn2,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                variant: "heading3",
                children: t("pool.positions.title")
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: PositionsHeader_cn3,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: PositionsHeader_cn4,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsxs)(Flex.Flex, {
                                row: true,
                                gap: "$gap8",
                                px: "$padding16",
                                backgroundColor: "$neutral1",
                                borderTopLeftRadius: "$rounded16",
                                borderBottomLeftRadius: "$rounded16",
                                alignItems: "center",
                                $sm: {
                                    justifyContent: "center"
                                },
                                justifyContent: "flex-start",
                                flexGrow: 1,
                                ...clickable/* ClickableTamaguiStyle */.G,
                                onPress: ()=>{
                                    navigate("/positions/create/v4");
                                },
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Plus/* Plus */.v, {
                                        size: 20,
                                        color: "$surface1"
                                    }),
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                        color: "$surface1",
                                        variant: "buttonLabel3",
                                        children: t("common.new")
                                    })
                                ]
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(DropdownSelector/* DropdownSelector */.u, {
                                containerStyle: {
                                    width: "auto"
                                },
                                menuLabel: /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
                                    borderTopRightRadius: "$rounded16",
                                    borderBottomRightRadius: "$rounded16",
                                    backgroundColor: "$neutral1",
                                    justifyContent: "center",
                                    alignItems: "center",
                                    p: "$padding8",
                                    ...clickable/* ClickableTamaguiStyle */.G,
                                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(RotatableChevron.RotatableChevron, {
                                        direction: "down",
                                        height: 20,
                                        width: 20,
                                        color: "$surface1"
                                    })
                                }),
                                buttonStyle: {
                                    borderWidth: 0,
                                    p: 0
                                },
                                dropdownStyle: {
                                    width: 160
                                },
                                hideChevron: true,
                                isOpen: createDropdownOpen,
                                toggleOpen: ()=>{
                                    setCreateDropdownOpen((prev)=>!prev);
                                },
                                alignRight: media.sm,
                                children: createOptions
                            })
                        ]
                    }),
                    showFilters && /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: PositionsHeader_cn5,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(DropdownSelector/* DropdownSelector */.u, {
                                isOpen: protocolDropdownOpen,
                                toggleOpen: ()=>{
                                    setProtocolDropdownOpen((prev)=>!prev);
                                },
                                menuLabel: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                    variant: "buttonLabel3",
                                    children: t("common.status")
                                }),
                                dropdownStyle: {
                                    width: 240
                                },
                                buttonStyle: StyledDropdownButton,
                                children: statusFilterOptions
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(DropdownSelector/* DropdownSelector */.u, {
                                isOpen: statusDropdownOpen,
                                toggleOpen: ()=>setStatusDropdownOpen((prev)=>!prev),
                                menuLabel: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                    variant: "buttonLabel3",
                                    children: t("common.protocol")
                                }),
                                dropdownStyle: {
                                    width: 160
                                },
                                buttonStyle: StyledDropdownButton,
                                children: versionFilterOptions
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
                                alignItems: "center",
                                justifyContent: "center",
                                backgroundColor: "$surface3",
                                borderRadius: "$rounded16",
                                px: "$padding12",
                                height: "100%",
                                ...clickable/* ClickableTamaguiStyle */.G,
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(NetworkFilter.NetworkFilter, {
                                    includeAllNetworks: true,
                                    selectedChain: selectedChain,
                                    onPressChain: onChainChange,
                                    chainIds: chains,
                                    styles: {
                                        buttonPaddingY: "$spacing8"
                                    }
                                })
                            })
                        ]
                    })
                ]
            })
        ]
    });
}
__webpack_require__(789467);

// EXTERNAL MODULE: ./src/graphql/data/pools/useTopPools.ts
var useTopPools = __webpack_require__(920881);
// EXTERNAL MODULE: ./src/pages/Pool/Positions/shared.tsx
var shared = __webpack_require__(513637);
// EXTERNAL MODULE: ./src/components/Loader/styled.tsx
var styled = __webpack_require__(15535);
// EXTERNAL MODULE: ./src/components/Liquidity/LiquidityPositionInfoBadges.tsx
var LiquidityPositionInfoBadges = __webpack_require__(887197);
// EXTERNAL MODULE: ./src/components/Liquidity/LPIncentiveRewardsBadge.tsx
var LPIncentiveRewardsBadge = __webpack_require__(981892);
// EXTERNAL MODULE: ./src/components/Logo/DoubleLogo.tsx
var DoubleLogo = __webpack_require__(577837);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/utils.ts
var chains_utils = __webpack_require__(872765);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/language/LocalizationContext.tsx
var LocalizationContext = __webpack_require__(610889);
;// CONCATENATED MODULE: ./src/pages/Pool/Positions/TopPoolsCard.tsx


const TopPoolsCard_cn5 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _alignItems-flex-end _gap-t-space-gap52 ";
const TopPoolsCard_cn4 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-spa94665587 _alignItems-center ";
const TopPoolsCard_cn3 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap52 ";
const TopPoolsCard_cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap1573 ";
const TopPoolsCard_cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _pt-t-space-pad1331704925 _pr-t-space-pad1331704925 _pb-t-space-pad1331704925 _pl-t-space-pad1331704925 _borderTopLeftRadius-t-radius-ro291586424 _borderTopRightRadius-t-radius-ro291586424 _borderBottomRightRadius-t-radius-ro291586424 _borderBottomLeftRadius-t-radius-ro291586424 _borderTopColor-surface3 _borderRightColor-surface3 _borderBottomColor-surface3 _borderLeftColor-surface3 _borderTopWidth-t-space-spa94665586 _borderRightWidth-t-space-spa94665586 _borderBottomWidth-t-space-spa94665586 _borderLeftWidth-t-space-spa94665586 _justifyContent-space-betwe3241 _cursor-pointer _borderBottomStyle-solid _borderTopStyle-solid _borderLeftStyle-solid _borderRightStyle-solid _backgroundColor-0hover-surface1Hov3121676 _borderTopColor-0hover-surface3Hov3121676 _borderRightColor-0hover-surface3Hov3121676 _borderBottomColor-0hover-surface3Hov3121676 _borderLeftColor-0hover-surface3Hov3121676 ";










function TopPoolsCard({ pool }) {
    var _token0, _token1, _pool_protocolVersion;
    const navigate = (0,dist/* useNavigate */.s0)();
    const { defaultChainId } = (0,useEnabledChains.useEnabledChains)();
    const { formatPercent } = (0,LocalizationContext.useLocalizationContext)();
    const chainId = (0,util/* supportedChainIdFromGQLChain */.Tz)(pool.chain) ?? defaultChainId;
    const token0 = pool.token0 ? (0,util/* gqlToCurrency */.Pc)((0,util/* unwrapToken */.vR)(chainId, pool.token0)) : void 0;
    const token1 = pool.token1 ? (0,util/* gqlToCurrency */.Pc)((0,util/* unwrapToken */.vR)(chainId, pool.token1)) : void 0;
    const formattedApr = pool.boostedApr ? formatPercent(pool.boostedApr) : null;
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
        onClick: ()=>navigate(`/explore/pools/${(0,chains_utils.toGraphQLChain)(chainId ?? defaultChainId).toLowerCase()}/${pool.id}`),
        className: TopPoolsCard_cn,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: TopPoolsCard_cn2,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(DoubleLogo/* DoubleCurrencyLogo */.g, {
                        currencies: [
                            token0,
                            token1
                        ],
                        size: 44
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: TopPoolsCard_cn3,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsxs)(Text.Text, {
                                variant: "subheading2",
                                children: [
                                    (_token0 = token0) === null || _token0 === void 0 ? void 0 : _token0.symbol,
                                    " / ",
                                    (_token1 = token1) === null || _token1 === void 0 ? void 0 : _token1.symbol
                                ]
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                className: TopPoolsCard_cn4,
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(LiquidityPositionInfoBadges/* LiquidityPositionInfoBadges */.x, {
                                    size: "small",
                                    versionLabel: (_pool_protocolVersion = pool.protocolVersion) === null || _pool_protocolVersion === void 0 ? void 0 : _pool_protocolVersion.toLowerCase(),
                                    feeTier: pool.feeTier
                                })
                            })
                        ]
                    })
                ]
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: TopPoolsCard_cn5,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)(Text.Text, {
                        variant: "body2",
                        color: "$neutral2",
                        children: [
                            formatPercent(pool.apr.toFixed(3)),
                            " ",
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                i18nKey: "pool.apr"
                            })
                        ]
                    }),
                    formattedApr && /*#__PURE__*/ (0,jsx_runtime.jsx)(LPIncentiveRewardsBadge/* LPIncentiveRewardsBadge */.Y, {
                        formattedRewardApr: formattedApr
                    })
                ]
            })
        ]
    });
}
__webpack_require__(294886);

;// CONCATENATED MODULE: ./src/pages/Pool/Positions/TopPoolsSection.tsx


const TopPoolsSection_cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap1569 ";
const TopPoolsSection_cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap1598 ";




function TopPoolsSection({ pools, title, isLoading }) {
    if (isLoading) {
        return /*#__PURE__*/ (0,jsx_runtime.jsxs)(styled/* LoadingRows */.pr, {
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* LoadingRow */.PI, {}),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* LoadingRow */.PI, {}),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* LoadingRow */.PI, {}),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* LoadingRow */.PI, {}),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* LoadingRow */.PI, {}),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* LoadingRow */.PI, {})
            ]
        });
    }
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
        className: TopPoolsSection_cn,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                variant: "subheading1",
                children: title
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                className: TopPoolsSection_cn2,
                children: pools.slice(0, 6).map((pool)=>{
                    return /*#__PURE__*/ (0,jsx_runtime.jsx)(TopPoolsCard, {
                        pool: pool
                    }, pool.id);
                })
            })
        ]
    });
}
__webpack_require__(505737);

// EXTERNAL MODULE: ./src/state/explore/topPools.ts
var explore_topPools = __webpack_require__(5672);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/rest/exploreStats.ts
var exploreStats = __webpack_require__(555227);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/gating/flags.ts
var flags = __webpack_require__(744437);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/gating/hooks.ts
var gating_hooks = __webpack_require__(807182);
// EXTERNAL MODULE: ../../node_modules/wagmi/dist/esm/hooks/useAccount.js + 1 modules
var hooks_useAccount = __webpack_require__(558082);
;// CONCATENATED MODULE: ./src/pages/Pool/Positions/TopPools.tsx


const TopPools_cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap1598 ";
const TopPools_cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-48px ";












const MAX_BOOSTED_POOLS = 3;
function TopPools({ chainId }) {
    const account = (0,hooks_useAccount/* useAccount */.m)();
    const { t } = (0,es.useTranslation)();
    const isLPIncentivesEnabled = (0,gating_hooks.useFeatureFlag)(flags.FeatureFlags.LpIncentives);
    const media = (0,useMedia/* useMedia */.GS)();
    const isBelowXlScreen = !media.xl;
    const { data: exploreStatsData, isLoading: exploreStatsLoading, error: exploreStatsError } = (0,exploreStats.useExploreStatsQuery)({
        chainId: chainId ? chainId.toString() : base.ALL_NETWORKS_ARG
    });
    const { topPools, topBoostedPools } = (0,explore_topPools/* useTopPools */.v)({
        data: exploreStatsData,
        isLoading: exploreStatsLoading,
        isError: !!exploreStatsError
    }, {
        sortDirection: util/* OrderDirection */.N9.Desc,
        sortBy: useTopPools/* PoolSortFields */.ay.TVL
    });
    const displayBoostedPools = topBoostedPools && topBoostedPools.length > 0 && Boolean(account.address) && isLPIncentivesEnabled;
    const displayTopPools = topPools && topPools.length > 0;
    if (!isBelowXlScreen) {
        return null;
    }
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
        className: TopPools_cn,
        children: [
            displayBoostedPools && /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: TopPools_cn2,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(TopPoolsSection, {
                        title: t("pool.top.rewards"),
                        pools: topBoostedPools.slice(0, MAX_BOOSTED_POOLS),
                        isLoading: exploreStatsLoading
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* ExternalArrowLink */.xB, {
                        href: "/explore/pools",
                        openInNewTab: false,
                        children: t("explore.more.unichain")
                    })
                ]
            }),
            displayTopPools && /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: TopPools_cn2,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(TopPoolsSection, {
                        title: t("pool.top.tvl"),
                        pools: topPools,
                        isLoading: exploreStatsLoading
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* ExternalArrowLink */.xB, {
                        href: "/explore/pools",
                        openInNewTab: false,
                        children: t("explore.more.pools")
                    })
                ]
            })
        ]
    });
}
__webpack_require__(89662);

// EXTERNAL MODULE: ../../node_modules/react-router-dom/dist/index.js
var react_router_dom_dist = __webpack_require__(679961);
// EXTERNAL MODULE: ./src/state/user/hooks.tsx + 1 modules
var user_hooks = __webpack_require__(119511);
// EXTERNAL MODULE: ../../packages/ui/src/hooks/useSporeColors.ts
var useSporeColors = __webpack_require__(98215);
// EXTERNAL MODULE: ../../node_modules/tamagui/dist/esm/views/Anchor.mjs
var Anchor = __webpack_require__(920449);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/CloseIconWithHover.tsx
var CloseIconWithHover = __webpack_require__(667851);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/rest/getPositions.ts + 1 modules
var getPositions = __webpack_require__(882244);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/visibility/hooks/usePositionVisibilityCheck.ts
var usePositionVisibilityCheck = __webpack_require__(339960);
// EXTERNAL MODULE: ../../node_modules/@tamagui/helpers/dist/esm/index.mjs + 7 modules
var esm = __webpack_require__(54890);
;// CONCATENATED MODULE: ./src/pages/Pool/index.tsx


const _cn28 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap1569 ";
const _cn27 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap1598 _mb-t-space-spa1360334047 ";
const _cn26 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap1631 ";
const _cn25 = "  _display-flex _alignItems-center _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-center _mb-t-space-spa1360334047 _gap-t-space-gap52  _flexDirection-_sm_column _alignItems-_sm_flex-start";
const _cn24 = "  _display-flex _alignItems-stretch _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _flexGrow-1 _flexBasis-0px ";
const _cn23 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _height-10037 ";
const _cn22 = "  _display-flex _alignItems-center _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _borderTopWidth-t-space-spa94665586 _borderRightWidth-t-space-spa94665586 _borderBottomWidth-t-space-spa94665586 _borderLeftWidth-t-space-spa94665586 _borderTopColor-surface3 _borderRightColor-surface3 _borderBottomColor-surface3 _borderLeftColor-surface3 _borderTopLeftRadius-t-radius-ro291586453 _borderTopRightRadius-t-radius-ro291586453 _borderBottomRightRadius-t-radius-ro291586453 _borderBottomLeftRadius-t-radius-ro291586453 _mb-t-space-spa1360334047 _pt-t-space-pad1331704929 _pr-t-space-pad1331704929 _pb-t-space-pad1331704929 _pl-t-space-pad1331704929 _gap-t-space-gap1569 _justifyContent-center _borderBottomStyle-solid _borderTopStyle-solid _borderLeftStyle-solid _borderRightStyle-solid ";
const _cn21 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _mr-auto _ml-auto ";
const _cn20 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap1573 ";
const _cn19 = " _opacity-1";
const _cn18 = " _opacity-0--6";
const _cn17 = " _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap1573 _mb-t-space-spa1360334076  ";
const _cn16 = " _mt-0px";
const _cn15 = " _mt-t-space-spa1360334043";
const _cn14 = " _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-space-betwe3241 _alignItems-center  ";
const _cn13 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-1 _flexDirection-column _flexGrow-1 _gap-t-space-spa1360334047 _maxWidth-700px  _maxWidth-_xl_10037";
const _cn12 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-space-betwe3241 _width-10037 _gap-20px _pt-t-space-spa1360334047 _pb-t-space-spa1360334047 _pr-t-space-spa1360333989 _pl-t-space-spa1360333989  _flexDirection-_xl_column _gap-_xl_t-space-gap1573 _pr-_lg_t-space-spa1360334051 _pl-_lg_t-space-spa1360334051";
const _cn11 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _width-344px _borderTopLeftRadius-t-radius-ro291586424 _borderTopRightRadius-t-radius-ro291586424 _borderBottomRightRadius-t-radius-ro291586424 _borderBottomLeftRadius-t-radius-ro291586424 _borderTopColor-surface3 _borderRightColor-surface3 _borderBottomColor-surface3 _borderLeftColor-surface3 _borderTopWidth-t-space-spa94665586 _borderRightWidth-t-space-spa94665586 _borderBottomWidth-t-space-spa94665586 _borderLeftWidth-t-space-spa94665586 _borderTopStyle-solid _borderRightStyle-solid _borderBottomStyle-solid _borderLeftStyle-solid _alignItems-center _gap-t-space-gap1573 _overflowX-hidden _overflowY-hidden ";
const _cn10 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap1602 ";
const _cn1 = "  _display-flex _alignItems-center _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-center  _width-_md_10037";
const _cn0 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-1 _flexDirection-column ";
const _cn9 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _pt-t-space-pad95589114 _pr-t-space-pad95589114 _pb-t-space-pad95589114 _pl-t-space-pad95589114 _borderTopLeftRadius-t-radius-ro291586453 _borderTopRightRadius-t-radius-ro291586453 _borderBottomRightRadius-t-radius-ro291586453 _borderBottomLeftRadius-t-radius-ro291586453 _backgroundColor-accent2 ";
const _cn8 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _gap-t-space-gap56 ";
const _cn7 = "  _alignItems-_md_flex-start";
const Pool_cn6 = "  _gap-_md_t-space-gap1573";
const Pool_cn5 = "  _flexDirection-_md_column";
const Pool_cn4 = " _cursor-pointer";
const Pool_cn3 = " _cursor-auto";
const Pool_cn2 = " _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _justifyContent-space-betwe3241 _borderTopLeftRadius-t-radius-ro291586424 _borderTopRightRadius-t-radius-ro291586424 _borderBottomRightRadius-t-radius-ro291586424 _borderBottomLeftRadius-t-radius-ro291586424 _borderTopColor-surface3 _borderRightColor-surface3 _borderBottomColor-surface3 _borderLeftColor-surface3 _borderTopWidth-t-space-spa94665586 _borderRightWidth-t-space-spa94665586 _borderBottomWidth-t-space-spa94665586 _borderLeftWidth-t-space-spa94665586 _borderTopStyle-solid _borderRightStyle-solid _borderBottomStyle-solid _borderLeftStyle-solid _pt-t-space-pad1331704925 _pr-t-space-pad1331704925 _pb-t-space-pad1331704925 _pl-t-space-pad1331704925 _overflowX-hidden _overflowY-hidden  ";
const Pool_cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-spa1360334018 ";












































const PAGE_SIZE = 25;
function EmptyPositionsView({ chainId, isConnected }) {
    const colors = (0,useSporeColors.useSporeColors)();
    const { t } = (0,es.useTranslation)();
    const navigate = (0,dist/* useNavigate */.s0)();
    const accountDrawer = (0,hooks/* useAccountDrawer */.Q)();
    const sortMethod = (0,jotai.useAtomValue)(PoolTable/* sortMethodAtom */.AY);
    const sortAscending = (0,jotai.useAtomValue)(PoolTable/* sortAscendingAtom */.$E);
    const resetSortMethod = (0,jotai_utils.useResetAtom)(PoolTable/* sortMethodAtom */.AY);
    const resetSortAscending = (0,jotai_utils.useResetAtom)(PoolTable/* sortAscendingAtom */.$E);
    (0,react.useEffect)(()=>{
        resetSortMethod();
        resetSortAscending();
    }, [
        resetSortAscending,
        resetSortMethod
    ]);
    const { data: exploreStatsData, isLoading: exploreStatsLoading, error: exploreStatsError } = (0,exploreStats.useExploreStatsQuery)({
        chainId: chainId ? chainId.toString() : base.ALL_NETWORKS_ARG
    });
    const { topPools } = (0,explore_topPools/* useTopPools */.v)({
        data: exploreStatsData,
        isLoading: exploreStatsLoading,
        isError: !!exploreStatsError
    }, {
        sortBy: sortMethod,
        sortDirection: sortAscending ? util/* OrderDirection */.N9.Asc : util/* OrderDirection */.N9.Desc
    });
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
        className: Pool_cn,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                onClick: isConnected ? void 0 : ()=>{
                    accountDrawer.toggle();
                },
                className: (0,esm/* concatClassName */.Ej)("" + (Pool_cn2 + (isConnected ? Pool_cn3 : Pool_cn4) + Pool_cn5 + Pool_cn6 + _cn7)),
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: _cn8,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                className: _cn9,
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Pool/* Pool */.K, {
                                    width: iconSizes/* iconSizes */._.icon24,
                                    height: iconSizes/* iconSizes */._.icon24,
                                    color: colors.accent1.val
                                })
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                className: _cn0,
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                        variant: "subheading2",
                                        children: isConnected ? t("pool.openPosition") : t("positions.welcome")
                                    }),
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                        variant: "body2",
                                        color: "$neutral2",
                                        children: isConnected ? t("pool.openPosition.cta") : t("positions.welcome.connect")
                                    })
                                ]
                            })
                        ]
                    }),
                    isConnected && /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                        className: _cn1,
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                            size: "small",
                            emphasis: "secondary",
                            onPress: ()=>navigate("/explore/pools"),
                            children: t("pools.explore")
                        })
                    })
                ]
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: _cn10,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                        variant: "subheading1",
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                            i18nKey: "pool.top.tvl"
                        })
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(PoolTable/* TopPoolTable */.vK, {
                        topPoolData: {
                            topPools,
                            isLoading: exploreStatsLoading,
                            isError: !!exploreStatsError
                        },
                        pageSize: 10,
                        staticSize: true,
                        forcePinning: true
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* ExternalArrowLink */.xB, {
                        href: "/explore/pools",
                        openInNewTab: false,
                        children: t("explore.more.pools")
                    })
                ]
            })
        ]
    });
}
function LearnMoreTile({ img, text, link }) {
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Anchor/* Anchor */.e, {
        href: link,
        textDecorationLine: "none",
        target: "_blank",
        rel: "noopener noreferrer",
        ...clickable/* ClickableTamaguiStyle */.G,
        hoverStyle: {
            backgroundColor: "$surface1Hovered",
            borderColor: "$surface3Hovered"
        },
        children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
            className: _cn11,
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsx)(PoolImg, {
                    src: img,
                    alt: "池子图片"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                    variant: "subheading2",
                    children: text
                })
            ]
        })
    });
}
const chainFilterAtom = (0,jotai.atom)(null);
const versionFilterAtom = (0,jotai.atom)([
    types_pb/* ProtocolVersion */.Qe.V4,
    types_pb/* ProtocolVersion */.Qe.V3,
    types_pb/* ProtocolVersion */.Qe.V2
]);
const statusFilterAtom = (0,jotai.atom)([
    types_pb/* PositionStatus */.H6.IN_RANGE,
    types_pb/* PositionStatus */.H6.OUT_OF_RANGE
]);
function Pool_Pool() {
    const { t } = (0,es.useTranslation)();
    const isLPIncentivesEnabled = (0,gating_hooks.useFeatureFlag)(flags.FeatureFlags.LpIncentives);
    const [chainFilter, setChainFilter] = (0,jotai.useAtom)(chainFilterAtom);
    const { chains: currentModeChains } = (0,useEnabledChains.useEnabledChains)();
    const [versionFilter, setVersionFilter] = (0,jotai.useAtom)(versionFilterAtom);
    const [statusFilter, setStatusFilter] = (0,jotai.useAtom)(statusFilterAtom);
    const [closedCTADismissed, setClosedCTADismissed] = (0,react.useState)(false);
    const account = (0,useAccount/* useAccount */.m)();
    const { address, isConnected } = account;
    const isPositionVisible = (0,usePositionVisibilityCheck/* usePositionVisibilityCheck */.$)();
    const [showHiddenPositions, setShowHiddenPositions] = (0,react.useState)(false);
    const { isPendingTransaction, isModalOpen, tokenRewards, openModal, closeModal, setTokenRewards, onTransactionSuccess, hasCollectedRewards } = useLpIncentives();
    const { data, isPlaceholderData, refetch, isLoading, fetchNextPage, hasNextPage, isFetching } = (0,getPositions/* useGetPositionsInfiniteQuery */.P2)({
        address,
        chainIds: chainFilter ? [
            chainFilter
        ] : currentModeChains,
        positionStatuses: statusFilter,
        protocolVersions: versionFilter,
        pageSize: PAGE_SIZE,
        pageToken: "",
        includeHidden: true
    }, !isConnected);
    const loadedPositions = (0,react.useMemo)(()=>{
        var _data;
        return ((_data = data) === null || _data === void 0 ? void 0 : _data.pages.flatMap((positionsResponse)=>positionsResponse.positions)) || [];
    }, [
        data
    ]);
    const savedPositions = (0,user_hooks/* useRequestPositionsForSavedPairs */.xU)();
    const isLoadingPositions = !!account.address && (isLoading || !data);
    const combinedPositions = (0,react.useMemo)(()=>{
        return [
            ...loadedPositions,
            ...savedPositions.filter((position)=>{
                var _position_data_position, _position_data, _position_data_position1, _position_data1, _position_data_position2, _position_data2, _position_data_position3, _position_data3, _position_data_position4, _position_data4;
                const matchesChain = !chainFilter || ((_position_data = position.data) === null || _position_data === void 0 ? void 0 : (_position_data_position = _position_data.position) === null || _position_data_position === void 0 ? void 0 : _position_data_position.chainId) === chainFilter;
                const matchesStatus = ((_position_data1 = position.data) === null || _position_data1 === void 0 ? void 0 : (_position_data_position1 = _position_data1.position) === null || _position_data_position1 === void 0 ? void 0 : _position_data_position1.status) && statusFilter.includes((_position_data2 = position.data) === null || _position_data2 === void 0 ? void 0 : (_position_data_position2 = _position_data2.position) === null || _position_data_position2 === void 0 ? void 0 : _position_data_position2.status);
                const matchesVersion = ((_position_data3 = position.data) === null || _position_data3 === void 0 ? void 0 : (_position_data_position3 = _position_data3.position) === null || _position_data_position3 === void 0 ? void 0 : _position_data_position3.protocolVersion) && versionFilter.includes((_position_data4 = position.data) === null || _position_data4 === void 0 ? void 0 : (_position_data_position4 = _position_data4.position) === null || _position_data_position4 === void 0 ? void 0 : _position_data_position4.protocolVersion);
                return matchesChain && matchesStatus && matchesVersion;
            }).map((p)=>{
                var _p_data;
                return (_p_data = p.data) === null || _p_data === void 0 ? void 0 : _p_data.position;
            }) ?? []
        ].map(utils/* parseRestPosition */.tS).filter((position)=>!!position).reduce((unique, position)=>{
            const positionId = `${position.poolId}-${position.tokenId}-${position.chainId}`;
            const exists = unique.some((p)=>`${p.poolId}-${p.tokenId}-${p.chainId}` === positionId);
            if (!exists) {
                unique.push(position);
            }
            return unique;
        }, []);
    }, [
        loadedPositions,
        savedPositions,
        chainFilter,
        statusFilter,
        versionFilter
    ]);
    const { visiblePositions, hiddenPositions } = (0,react.useMemo)(()=>{
        const visiblePositions2 = [];
        const hiddenPositions2 = [];
        combinedPositions.forEach((position)=>{
            const isVisible = isPositionVisible({
                poolId: position.poolId,
                tokenId: position.tokenId,
                chainId: position.chainId,
                isFlaggedSpam: position.isHidden
            });
            if (isVisible) {
                visiblePositions2.push(position);
            } else {
                hiddenPositions2.push(position);
            }
        });
        return {
            visiblePositions: visiblePositions2,
            hiddenPositions: hiddenPositions2
        };
    }, [
        combinedPositions,
        isPositionVisible
    ]);
    (0,transactions_hooks/* usePendingLPTransactionsChangeListener */.Op)(refetch);
    const loadMorePositions = ()=>{
        if (hasNextPage && !isFetching) {
            fetchNextPage();
        }
    };
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(Trace["default"], {
        logImpression: true,
        page: events.InterfacePageNameLocal.Positions,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: _cn12,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: _cn13,
                        children: [
                            isLPIncentivesEnabled && /*#__PURE__*/ (0,jsx_runtime.jsx)(Liquidity_LpIncentiveRewardsCard, {
                                walletAddress: account.address,
                                onCollectRewards: ()=>{
                                    (0,send_web.sendAnalyticsEvent)(events.UniswapEventName.LpIncentiveCollectRewardsButtonClicked);
                                    openModal();
                                },
                                setTokenRewards: setTokenRewards,
                                initialHasCollectedRewards: hasCollectedRewards
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                className: (0,esm/* concatClassName */.Ej)("" + (_cn14 + (isLPIncentivesEnabled ? _cn15 : _cn16))),
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(PositionsHeader, {
                                    showFilters: account.isConnected,
                                    selectedChain: chainFilter,
                                    selectedVersions: versionFilter,
                                    selectedStatus: statusFilter,
                                    onChainChange: (selectedChain)=>{
                                        setChainFilter(selectedChain ?? null);
                                    },
                                    onVersionChange: (toggledVersion)=>{
                                        setVersionFilter((prevVersionFilter)=>{
                                            if (prevVersionFilter.includes(toggledVersion)) {
                                                return prevVersionFilter.filter((v)=>v !== toggledVersion);
                                            } else {
                                                return [
                                                    ...prevVersionFilter,
                                                    toggledVersion
                                                ];
                                            }
                                        });
                                    },
                                    onStatusChange: (toggledStatus)=>{
                                        setStatusFilter((prevStatusFilter)=>{
                                            var _prevStatusFilter;
                                            if ((_prevStatusFilter = prevStatusFilter) === null || _prevStatusFilter === void 0 ? void 0 : _prevStatusFilter.includes(toggledStatus)) {
                                                return prevStatusFilter.filter((s)=>s !== toggledStatus);
                                            } else {
                                                return [
                                                    ...prevStatusFilter,
                                                    toggledStatus
                                                ];
                                            }
                                        });
                                    }
                                })
                            }),
                            !isLoadingPositions ? combinedPositions.length > 0 ? /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                className: (0,esm/* concatClassName */.Ej)("" + (_cn17 + (isPlaceholderData ? _cn18 : _cn19))),
                                children: [
                                    visiblePositions.map((position)=>/*#__PURE__*/ (0,jsx_runtime.jsx)(react_router_dom_dist.Link, {
                                            style: {
                                                textDecoration: "none"
                                            },
                                            to: (0,utils/* getPositionUrl */.$B)(position),
                                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(LiquidityPositionCard/* LiquidityPositionCard */.T, {
                                                showVisibilityOption: true,
                                                liquidityPosition: position,
                                                showMigrateButton: true
                                            })
                                        }, `${position.poolId}-${position.tokenId}-${position.chainId}`)),
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(HiddenPositions, {
                                        showHiddenPositions: showHiddenPositions,
                                        setShowHiddenPositions: setShowHiddenPositions,
                                        hiddenPositions: hiddenPositions
                                    })
                                ]
                            }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(EmptyPositionsView, {
                                chainId: chainFilter,
                                isConnected: isConnected
                            }) : /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                className: _cn20,
                                children: Array.from({
                                    length: 5
                                }, (_, index)=>/*#__PURE__*/ (0,jsx_runtime.jsx)(LiquidityPositionCard/* LiquidityPositionCardLoader */.h, {}, index))
                            }),
                            hasNextPage && /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                className: _cn21,
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                                    emphasis: "tertiary",
                                    size: "small",
                                    onPress: loadMorePositions,
                                    isDisabled: isFetching,
                                    children: t("common.loadMore")
                                })
                            }),
                            !statusFilter.includes(types_pb/* PositionStatus */.H6.CLOSED) && !closedCTADismissed && account.address && /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                className: _cn22,
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                        className: _cn23,
                                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(InfoCircleFilled.InfoCircleFilled, {
                                            color: "$neutral2",
                                            size: "$icon.20"
                                        })
                                    }),
                                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                        className: _cn24,
                                        children: [
                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                variant: "body3",
                                                color: "$neutral1",
                                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                                    i18nKey: "pool.closedCTA.title"
                                                })
                                            }),
                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                variant: "body3",
                                                color: "$neutral2",
                                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                                    i18nKey: "pool.closedCTA.description"
                                                })
                                            })
                                        ]
                                    }),
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(CloseIconWithHover/* CloseIconWithHover */.g, {
                                        onClose: ()=>setClosedCTADismissed(true),
                                        size: "$icon.20"
                                    })
                                ]
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                className: _cn25,
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                        variant: "body3",
                                        color: "$neutral2",
                                        children: t("pool.import.link.description")
                                    }),
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Anchor/* Anchor */.e, {
                                        href: "/pools/v2/find",
                                        textDecorationLine: "none",
                                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                            variant: "body3",
                                            color: "$neutral1",
                                            ...clickable/* ClickableTamaguiStyle */.G,
                                            children: t("pool.import.positions.v2")
                                        })
                                    })
                                ]
                            })
                        ]
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: _cn26,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(TopPools, {
                                chainId: chainFilter
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                className: _cn27,
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                        variant: "subheading1",
                                        children: t("liquidity.learnMoreLabel")
                                    }),
                                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                        className: _cn28,
                                        children: [
                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(LearnMoreTile, {
                                                img: provideLiquidity_namespaceObject,
                                                text: t("liquidity.provideOnProtocols"),
                                                link: urls.uniswapUrls.helpArticleUrls.providingLiquidityInfo
                                            }),
                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(LearnMoreTile, {
                                                img: v4Hooks_namespaceObject,
                                                text: t("liquidity.hooks"),
                                                link: urls.uniswapUrls.helpArticleUrls.v4HooksInfo
                                            })
                                        ]
                                    }),
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* ExternalArrowLink */.xB, {
                                        href: urls.uniswapUrls.helpArticleUrls.positionsLearnMore,
                                        children: t("common.button.learn")
                                    })
                                ]
                            })
                        ]
                    })
                ]
            }),
            isLPIncentivesEnabled && /*#__PURE__*/ (0,jsx_runtime.jsx)(LpIncentiveClaimModal, {
                isOpen: isModalOpen,
                onClose: ()=>closeModal(),
                onSuccess: ()=>{
                    (0,send_web.sendAnalyticsEvent)(events.UniswapEventName.LpIncentiveCollectRewardsSuccess, {
                        token_rewards: tokenRewards
                    });
                    onTransactionSuccess();
                },
                tokenRewards: tokenRewards,
                isPendingTransaction: isPendingTransaction,
                iconUrl: token_logo
            })
        ]
    });
}
function HiddenPositions({ showHiddenPositions, setShowHiddenPositions, hiddenPositions }) {
    const { t } = (0,es.useTranslation)();
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(ExpandoRow/* ExpandoRow */.tw, {
        isExpanded: showHiddenPositions,
        toggle: ()=>setShowHiddenPositions(!showHiddenPositions),
        numItems: hiddenPositions.length,
        title: t("common.hidden"),
        enableOverflow: true,
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
            className: _cn20,
            children: hiddenPositions.map((position)=>/*#__PURE__*/ (0,jsx_runtime.jsx)(react_router_dom_dist.Link, {
                    style: {
                        textDecoration: "none"
                    },
                    to: (0,utils/* getPositionUrl */.$B)(position),
                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(LiquidityPositionCard/* LiquidityPositionCard */.T, {
                        showVisibilityOption: true,
                        liquidityPosition: position,
                        isVisible: false
                    })
                }, `${position.poolId}-${position.tokenId}-${position.chainId}`))
        })
    });
}
const PoolImg = styled_components/* default */.ZP.img`
  object-fit: cover;
  width: 72px;
  height: 72px;
`;

__webpack_require__(726870);


/***/ }),

/***/ 962877:
/***/ ((module) => {

"use strict";
module.exports = "data:image/png;base64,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";

/***/ })

}]);