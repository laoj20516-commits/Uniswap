(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[8825,4068],{

/***/ 441746:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

var __webpack_unused_export__;
var _interopRequireDefault=__webpack_require__(704638);__webpack_unused_export__ = ({value:true});exports.c=useMigrateV3LpPositionCalldataQuery;var _asyncToGenerator2=_interopRequireDefault(__webpack_require__(679283));var _objectWithoutProperties2=_interopRequireDefault(__webpack_require__(670692));var _reactQuery=__webpack_require__(797309);var _urls=__webpack_require__(796058);var _TradingApiClient=__webpack_require__(152119);var _quoteRequestStableKey=__webpack_require__(552396);var _cache=__webpack_require__(685236);var _excluded=["params"];function useMigrateV3LpPositionCalldataQuery(_ref){var params=_ref.params,rest=(0,_objectWithoutProperties2.default)(_ref,_excluded);var queryKey=[_cache.ReactQueryCacheKey.TradingApi,_urls.uniswapUrls.tradingApiPaths.migrate,(0,_quoteRequestStableKey.tradingApiParamsKeyOrSkip)(params)];return(0,_reactQuery.useQuery)(Object.assign({queryKey:queryKey,queryFn:function(){var _queryFn=(0,_asyncToGenerator2.default)(function*(){if(!params){throw{name:'Params are required'};}return yield(0,_TradingApiClient.migrateLpPosition)(params);});function queryFn(){return _queryFn.apply(this,arguments);}return queryFn;}()},rest));}

/***/ }),

/***/ 595730:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 316359:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 474582:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 233321:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 574438:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   w: () => (/* binding */ LiquidityModalHeader)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(566112);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(439891);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(481970);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(626520);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(820503);
/* harmony import */ var ui_src_components_icons_BackArrow__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(18353);
/* harmony import */ var uniswap_src_features_transactions_swap_form_header_SwapFormSettings_SwapFormSettings__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(924348);
/* harmony import */ var uniswap_src_features_transactions_swap_form_header_SwapFormSettings_settingsConfigurations_deadline_Deadline_Deadline__WEBPACK_IMPORTED_MODULE_9__ = __webpack_require__(90696);
/* harmony import */ var uniswap_src_features_transactions_swap_form_header_SwapFormSettings_settingsConfigurations_slippage_Slippage_Slippage__WEBPACK_IMPORTED_MODULE_8__ = __webpack_require__(219047);


const _cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _position-absolute _top-0 _right-0 _pt-t-space-spa94665589 _pr-t-space-spa94665589 _pb-t-space-spa94665589 _pl-t-space-spa94665589 ";
const _cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-space-betwe3241 _alignItems-center _gap-t-space-spa94665589 _width-10037 ";







function LiquidityModalHeader({ title, closeModal, goBack }) {
    const { t } = (0,react_i18next__WEBPACK_IMPORTED_MODULE_2__.useTranslation)();
    const CloseIconComponent = (0,react__WEBPACK_IMPORTED_MODULE_1__.useMemo)(()=>/*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_3__/* .ModalCloseIcon */ .Su, {
            testId: "LiquidityModalHeader-close",
            onClose: closeModal
        }), [
        closeModal
    ]);
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
        className: _cn,
        children: [
            goBack ? /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_4__.TouchableArea, {
                onPress: goBack,
                children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src_components_icons_BackArrow__WEBPACK_IMPORTED_MODULE_5__.BackArrow, {
                    color: "$neutral1",
                    size: "$icon.24"
                })
            }) : CloseIconComponent,
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
                variant: "body2",
                flexGrow: 1,
                textAlign: "center",
                pr: 24,
                children: title
            }),
            !goBack ? /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(uniswap_src_features_transactions_swap_form_header_SwapFormSettings_SwapFormSettings__WEBPACK_IMPORTED_MODULE_7__.SwapFormSettings, {
                adjustTopAlignment: false,
                settings: [
                    uniswap_src_features_transactions_swap_form_header_SwapFormSettings_settingsConfigurations_slippage_Slippage_Slippage__WEBPACK_IMPORTED_MODULE_8__.Slippage,
                    uniswap_src_features_transactions_swap_form_header_SwapFormSettings_settingsConfigurations_deadline_Deadline_Deadline__WEBPACK_IMPORTED_MODULE_9__/* .Deadline */ .o
                ],
                defaultTitle: t("pool.positions.transaction.settings")
            }) : /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
                className: _cn2,
                children: CloseIconComponent
            })
        ]
    });
}
__webpack_require__(233321);


/***/ }),

/***/ 156912:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   s: () => (/* binding */ TokenInfo)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(630699);
/* harmony import */ var components_Logo_CurrencyLogo__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(468445);
/* harmony import */ var pages_Pool_Positions_create_utils__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(847291);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(820503);
/* harmony import */ var ui_src_theme__WEBPACK_IMPORTED_MODULE_8__ = __webpack_require__(72757);
/* harmony import */ var uniswap_src_features_language_LocalizationContext__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(610889);
/* harmony import */ var uniswap_src_utils_currency__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(642739);
/* harmony import */ var utils_formatNumbers__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(518462);


const _cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _flexGrow-1 ";
const _cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center ";








function TokenInfo({ currencyAmount, currencyUSDAmount, isMigrating = false }) {
    var _currencyAmount, _currencyAmount1, _currency;
    const { formatCurrencyAmount } = (0,uniswap_src_features_language_LocalizationContext__WEBPACK_IMPORTED_MODULE_2__.useLocalizationContext)();
    const currency = isMigrating ? (0,pages_Pool_Positions_create_utils__WEBPACK_IMPORTED_MODULE_3__/* .getCurrencyForProtocol */ .Ct)((_currencyAmount = currencyAmount) === null || _currencyAmount === void 0 ? void 0 : _currencyAmount.currency, _uniswap_client_pools_dist_pools_v1_types_pb__WEBPACK_IMPORTED_MODULE_1__/* .ProtocolVersion */ .Qe.V4) : (_currencyAmount1 = currencyAmount) === null || _currencyAmount1 === void 0 ? void 0 : _currencyAmount1.currency;
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
        className: _cn,
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                className: _cn2,
                children: [
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(ui_src__WEBPACK_IMPORTED_MODULE_4__.Text, {
                        variant: "heading2",
                        children: [
                            formatCurrencyAmount({
                                value: currencyAmount,
                                type: utils_formatNumbers__WEBPACK_IMPORTED_MODULE_5__/* .NumberType */ .sw.TokenNonTx
                            }),
                            " ",
                            (0,uniswap_src_utils_currency__WEBPACK_IMPORTED_MODULE_6__.getSymbolDisplayText)((_currency = currency) === null || _currency === void 0 ? void 0 : _currency.symbol)
                        ]
                    }),
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_4__.Text, {
                        variant: "body3",
                        color: "$neutral2",
                        children: formatCurrencyAmount({
                            value: currencyUSDAmount,
                            type: utils_formatNumbers__WEBPACK_IMPORTED_MODULE_5__/* .NumberType */ .sw.FiatStandard
                        })
                    })
                ]
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Logo_CurrencyLogo__WEBPACK_IMPORTED_MODULE_7__/* ["default"] */ .Z, {
                currency: currency,
                size: ui_src_theme__WEBPACK_IMPORTED_MODULE_8__/* .iconSizes */ ._.icon36
            })
        ]
    });
}
__webpack_require__(474582);


/***/ }),

/***/ 121009:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
// ESM COMPAT FLAG
__webpack_require__.r(__webpack_exports__);

// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  "default": () => (/* binding */ MigrateV3)
});

// EXTERNAL MODULE: ../../node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(384250);
// EXTERNAL MODULE: ../../node_modules/@uniswap/client-pools/dist/pools/v1/types_pb.js
var types_pb = __webpack_require__(630699);
// EXTERNAL MODULE: ./src/components/BreadcrumbNav/index.tsx
var BreadcrumbNav = __webpack_require__(537241);
// EXTERNAL MODULE: ./src/components/ErrorCallout/index.tsx
var ErrorCallout = __webpack_require__(505330);
// EXTERNAL MODULE: ./src/components/Liquidity/LiquidityModalHeader.tsx
var LiquidityModalHeader = __webpack_require__(574438);
// EXTERNAL MODULE: ./src/components/Liquidity/LiquidityPositionCard.tsx + 3 modules
var LiquidityPositionCard = __webpack_require__(933040);
// EXTERNAL MODULE: ./src/components/Liquidity/TokenInfo.tsx
var TokenInfo = __webpack_require__(156912);
// EXTERNAL MODULE: ./src/components/Liquidity/analytics.ts
var analytics = __webpack_require__(906442);
// EXTERNAL MODULE: ./src/components/Liquidity/utils.tsx + 1 modules
var utils = __webpack_require__(643054);
// EXTERNAL MODULE: ./src/components/Loader/styled.tsx
var styled = __webpack_require__(15535);
// EXTERNAL MODULE: ./src/pages/NotFound/index.tsx + 2 modules
var NotFound = __webpack_require__(829908);
// EXTERNAL MODULE: ./src/components/PoolProgressIndicator/PoolProgressIndicator.tsx
var PoolProgressIndicator = __webpack_require__(376836);
// EXTERNAL MODULE: ./src/hooks/useSelectChain.ts
var useSelectChain = __webpack_require__(969241);
// EXTERNAL MODULE: ../../packages/sdk-core/src/index.ts
var src = __webpack_require__(100760);
// EXTERNAL MODULE: ./src/components/Liquidity/hooks.ts + 2 modules
var hooks = __webpack_require__(575171);
// EXTERNAL MODULE: ./src/constants/misc.ts
var misc = __webpack_require__(377503);
// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/CreatePositionContext.tsx
var CreatePositionContext = __webpack_require__(690011);
// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/utils.tsx
var create_utils = __webpack_require__(847291);
// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
// EXTERNAL MODULE: ../../packages/uniswap/src/contexts/UniswapContext.tsx
var UniswapContext = __webpack_require__(973245);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/apiClients/tradingApi/useCheckLpApprovalQuery.ts
var useCheckLpApprovalQuery = __webpack_require__(5815);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/apiClients/tradingApi/useMigrateV3LpPositionCalldataQuery.ts
var useMigrateV3LpPositionCalldataQuery = __webpack_require__(441746);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/tradingApi/__generated__/index.ts
var _generated_ = __webpack_require__(686983);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/events.ts
var events = __webpack_require__(478350);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/send.web.ts
var send_web = __webpack_require__(589795);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/transactions/liquidity/types.ts
var types = __webpack_require__(376882);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/transactions/liquidity/utils.ts
var liquidity_utils = __webpack_require__(116840);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/transactions/steps/types.ts
var steps_types = __webpack_require__(371116);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/transactions/swap/types/swapTxAndGasInfo.ts
var swapTxAndGasInfo = __webpack_require__(12363);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/transactions/swap/utils/trade.ts
var trade = __webpack_require__(989866);
// EXTERNAL MODULE: ../../packages/utilities/src/logger/logger.ts + 1 modules
var logger = __webpack_require__(601332);
// EXTERNAL MODULE: ../../packages/utilities/src/time/time.ts + 1 modules
var time = __webpack_require__(87602);
// EXTERNAL MODULE: ../../node_modules/wagmi/dist/esm/hooks/useAccount.js + 1 modules
var useAccount = __webpack_require__(558082);
;// CONCATENATED MODULE: ./src/pages/MigrateV3/MigrateV3LiquidityTxContext.tsx























const MigrateV3PositionTxContext = /*#__PURE__*/ (0,react.createContext)(void 0);
function useMigrateV3TxContext() {
    const context = (0,react.useContext)(MigrateV3PositionTxContext);
    if (!context) {
        throw new Error("useMigrateV3TxContext must be used within a MigrateV3PositionTxContextProvider");
    }
    return context;
}
function MigrateV3PositionTxContextProvider({ children, positionInfo }) {
    var _positionInfo, _useUniswapContext_getGeneratePermitAsTransaction, _useUniswapContext, _feeValue0, _feeValue1, _currentTransactionStep, _currentTransactionStep1;
    const account = (0,useAccount/* useAccount */.m)();
    const [hasMigrateErrorResponse, setHasMigrateErrorResponse] = (0,react.useState)(false);
    const { derivedPositionInfo, positionState, currentTransactionStep } = (0,CreatePositionContext/* useCreatePositionContext */.kU)();
    const { feeValue0, feeValue1 } = (0,hooks/* usePositionDerivedInfo */.rZ)(positionInfo);
    const { derivedPriceRangeInfo, priceRangeState: { fullRange } } = (0,CreatePositionContext/* usePriceRangeContext */.$s)();
    const generatePermitAsTransaction = (_useUniswapContext_getGeneratePermitAsTransaction = (_useUniswapContext = (0,UniswapContext.useUniswapContext)()).getGeneratePermitAsTransaction) === null || _useUniswapContext_getGeneratePermitAsTransaction === void 0 ? void 0 : _useUniswapContext_getGeneratePermitAsTransaction.call(_useUniswapContext, (_positionInfo = positionInfo) === null || _positionInfo === void 0 ? void 0 : _positionInfo.chainId);
    const increaseLiquidityApprovalParams = (0,react.useMemo)(()=>{
        if (!positionInfo || !account.address) {
            return void 0;
        }
        return {
            simulateTransaction: true,
            walletAddress: account.address,
            chainId: positionInfo.currency0Amount.currency.chainId,
            protocol: _generated_.ProtocolItems.V3,
            positionToken: positionInfo.tokenId,
            generatePermitAsTransaction
        };
    }, [
        positionInfo,
        account.address,
        generatePermitAsTransaction
    ]);
    const { data: migrateTokenApprovals, isLoading: approvalLoading, error: approvalError, refetch: approvalRefetch } = (0,useCheckLpApprovalQuery/* useCheckLpApprovalQuery */.F)({
        params: increaseLiquidityApprovalParams,
        headers: {
            "x-universal-router-version": _generated_.UniversalRouterVersion._2_0
        },
        staleTime: 5 * time.ONE_SECOND_MS,
        enabled: Boolean(increaseLiquidityApprovalParams)
    });
    if (approvalError) {
        const message = (0,liquidity_utils.parseErrorMessageTitle)(approvalError, {
            defaultTitle: "unknown CheckLpApprovalQuery"
        });
        (0,logger.getLogger)().error(message, {
            tags: {
                file: "MigrateV3LiquidityTxContext",
                function: "useEffect"
            }
        });
    }
    const { permitData, positionTokenPermitTransaction } = migrateTokenApprovals ?? {};
    const approvalsNeeded = !approvalLoading && Boolean(permitData || positionTokenPermitTransaction);
    const migratePositionRequestArgs = (0,react.useMemo)(()=>{
        var _account, _derivedPriceRangeInfo_ticks, _derivedPriceRangeInfo_ticks1, _positionInfo, _positionInfo1, _positionInfo_pool_sqrtRatioX96, _feeValue0, _feeValue1;
        if (!derivedPositionInfo || !positionInfo || !positionInfo.tokenId || !((_account = account) === null || _account === void 0 ? void 0 : _account.address) || !derivedPriceRangeInfo || derivedPositionInfo.protocolVersion !== types_pb/* ProtocolVersion */.Qe.V4 || derivedPriceRangeInfo.protocolVersion !== types_pb/* ProtocolVersion */.Qe.V4 || !positionInfo.pool || !positionInfo.liquidity) {
            return void 0;
        }
        const destinationPool = derivedPositionInfo.pool ?? derivedPriceRangeInfo.mockPool;
        if (!destinationPool) {
            return void 0;
        }
        const tickLower = fullRange ? derivedPriceRangeInfo.tickSpaceLimits[0] : (_derivedPriceRangeInfo_ticks = derivedPriceRangeInfo.ticks) === null || _derivedPriceRangeInfo_ticks === void 0 ? void 0 : _derivedPriceRangeInfo_ticks[0];
        const tickUpper = fullRange ? derivedPriceRangeInfo.tickSpaceLimits[1] : (_derivedPriceRangeInfo_ticks1 = derivedPriceRangeInfo.ticks) === null || _derivedPriceRangeInfo_ticks1 === void 0 ? void 0 : _derivedPriceRangeInfo_ticks1[1];
        if (tickLower === void 0 || tickUpper === void 0 || !positionInfo.pool || !positionInfo.liquidity) {
            return void 0;
        }
        return {
            simulateTransaction: !approvalsNeeded,
            inputProtocol: _generated_.ProtocolItems.V3,
            tokenId: Number(positionInfo.tokenId),
            inputPosition: {
                pool: {
                    token0: positionInfo.currency0Amount.currency.isNative ? misc/* ZERO_ADDRESS */.r_ : positionInfo.currency0Amount.currency.address,
                    token1: positionInfo.currency1Amount.currency.isNative ? misc/* ZERO_ADDRESS */.r_ : positionInfo.currency1Amount.currency.address,
                    fee: positionInfo.feeTier ? Number(positionInfo.feeTier) : void 0,
                    tickSpacing: ((_positionInfo = positionInfo) === null || _positionInfo === void 0 ? void 0 : _positionInfo.tickSpacing) ? Number((_positionInfo1 = positionInfo) === null || _positionInfo1 === void 0 ? void 0 : _positionInfo1.tickSpacing) : void 0
                },
                tickLower: positionInfo.tickLower ? Number(positionInfo.tickLower) : void 0,
                tickUpper: positionInfo.tickUpper ? Number(positionInfo.tickUpper) : void 0
            },
            inputPoolLiquidity: positionInfo.pool.liquidity.toString(),
            inputCurrentTick: positionInfo.pool.tickCurrent,
            inputSqrtRatioX96: (_positionInfo_pool_sqrtRatioX96 = positionInfo.pool.sqrtRatioX96) === null || _positionInfo_pool_sqrtRatioX96 === void 0 ? void 0 : _positionInfo_pool_sqrtRatioX96.toString(),
            inputPositionLiquidity: positionInfo.liquidity,
            outputProtocol: _generated_.ProtocolItems.V4,
            outputPosition: {
                pool: {
                    token0: (0,create_utils/* getCurrencyAddressForTradingApi */.d2)(destinationPool.currency0),
                    token1: (0,create_utils/* getCurrencyAddressForTradingApi */.d2)(destinationPool.currency1),
                    fee: positionState.fee.feeAmount,
                    hooks: positionState.hook,
                    tickSpacing: destinationPool.tickSpacing
                },
                tickLower,
                tickUpper
            },
            outputPoolLiquidity: derivedPositionInfo.creatingPoolOrPair ? void 0 : destinationPool.liquidity.toString(),
            outputSqrtRatioX96: derivedPositionInfo.creatingPoolOrPair ? void 0 : destinationPool.sqrtRatioX96.toString(),
            outputCurrentTick: derivedPositionInfo.creatingPoolOrPair ? void 0 : destinationPool.tickCurrent,
            initialPrice: derivedPositionInfo.creatingPoolOrPair ? destinationPool.sqrtRatioX96.toString() : void 0,
            chainId: positionInfo.currency0Amount.currency.chainId,
            walletAddress: account.address,
            expectedTokenOwed0RawAmount: ((_feeValue0 = feeValue0) === null || _feeValue0 === void 0 ? void 0 : _feeValue0.quotient.toString()) ?? "0",
            expectedTokenOwed1RawAmount: ((_feeValue1 = feeValue1) === null || _feeValue1 === void 0 ? void 0 : _feeValue1.quotient.toString()) ?? "0",
            amount0: positionInfo.currency0Amount.quotient.toString(),
            amount1: positionInfo.currency1Amount.quotient.toString()
        };
    }, [
        derivedPositionInfo,
        positionInfo,
        account,
        derivedPriceRangeInfo,
        fullRange,
        positionState.fee.feeAmount,
        positionState.hook,
        (_feeValue0 = feeValue0) === null || _feeValue0 === void 0 ? void 0 : _feeValue0.quotient,
        (_feeValue1 = feeValue1) === null || _feeValue1 === void 0 ? void 0 : _feeValue1.quotient,
        approvalsNeeded
    ]);
    const isRangeValid = derivedPriceRangeInfo.protocolVersion !== types_pb/* ProtocolVersion */.Qe.V2 && !derivedPriceRangeInfo.invalidPrice && !derivedPriceRangeInfo.invalidRange;
    const isUserCommitedToMigrate = ((_currentTransactionStep = currentTransactionStep) === null || _currentTransactionStep === void 0 ? void 0 : _currentTransactionStep.step.type) === steps_types.TransactionStepType.MigratePositionTransaction || ((_currentTransactionStep1 = currentTransactionStep) === null || _currentTransactionStep1 === void 0 ? void 0 : _currentTransactionStep1.step.type) === steps_types.TransactionStepType.MigratePositionTransactionAsync;
    const isQueryEnabled = !isUserCommitedToMigrate && !approvalLoading && !approvalError && Boolean(migratePositionRequestArgs) && isRangeValid;
    const { data: migrateCalldata, error: migrateError, refetch: migrateRefetch } = (0,useMigrateV3LpPositionCalldataQuery/* useMigrateV3LpPositionCalldataQuery */.c)({
        params: migratePositionRequestArgs,
        refetchInterval: hasMigrateErrorResponse ? false : 5 * time.ONE_SECOND_MS,
        retry: false,
        enabled: isQueryEnabled
    });
    (0,react.useEffect)(()=>{
        setHasMigrateErrorResponse(!!migrateError);
    }, [
        migrateError,
        migratePositionRequestArgs
    ]);
    if (migrateError) {
        const message = (0,liquidity_utils.parseErrorMessageTitle)(migrateError, {
            defaultTitle: "unknown MigrateLpPositionCalldataQuery"
        });
        (0,logger.getLogger)().error(message, {
            tags: {
                file: "MigrateV3LiquidityTxContext",
                function: "useEffect"
            }
        });
        (0,send_web.sendAnalyticsEvent)(events.InterfaceEventNameLocal.MigrateLiquidityFailed, {
            message
        });
    }
    const validatedValue = (0,react.useMemo)(()=>{
        var _migrateTokenApprovals, _migrateTokenApprovals1, _migrateTokenApprovals2, _migrateTokenApprovals3, _migrateTokenApprovals4;
        if (!migrateCalldata) {
            return void 0;
        }
        const validatedPermitRequest = (0,trade.validatePermit)((_migrateTokenApprovals = migrateTokenApprovals) === null || _migrateTokenApprovals === void 0 ? void 0 : _migrateTokenApprovals.permitData);
        if (((_migrateTokenApprovals1 = migrateTokenApprovals) === null || _migrateTokenApprovals1 === void 0 ? void 0 : _migrateTokenApprovals1.permitData) && !validatedPermitRequest) {
            return void 0;
        }
        const validatedPositionTokenPermitTransaction = (0,trade.validateTransactionRequest)((_migrateTokenApprovals2 = migrateTokenApprovals) === null || _migrateTokenApprovals2 === void 0 ? void 0 : _migrateTokenApprovals2.positionTokenPermitTransaction);
        if (((_migrateTokenApprovals3 = migrateTokenApprovals) === null || _migrateTokenApprovals3 === void 0 ? void 0 : _migrateTokenApprovals3.positionTokenPermitTransaction) && !validatedPositionTokenPermitTransaction) {
            return void 0;
        }
        const txRequest = (0,trade.validateTransactionRequest)(migrateCalldata.migrate);
        if (!txRequest) {
            return void 0;
        }
        const outputAmount0 = src.CurrencyAmount.fromRawAmount((0,create_utils/* getCurrencyForProtocol */.Ct)(positionInfo.currency0Amount.currency, types_pb/* ProtocolVersion */.Qe.V4), positionInfo.currency0Amount.quotient);
        const outputAmount1 = src.CurrencyAmount.fromRawAmount((0,create_utils/* getCurrencyForProtocol */.Ct)(positionInfo.currency1Amount.currency, types_pb/* ProtocolVersion */.Qe.V4), positionInfo.currency1Amount.quotient);
        return {
            type: types.LiquidityTransactionType.Migrate,
            unsigned: Boolean((_migrateTokenApprovals4 = migrateTokenApprovals) === null || _migrateTokenApprovals4 === void 0 ? void 0 : _migrateTokenApprovals4.permitData),
            migratePositionRequestArgs,
            approveToken0Request: void 0,
            approveToken1Request: void 0,
            permit: validatedPermitRequest ? {
                method: swapTxAndGasInfo.PermitMethod.TypedData,
                typedData: validatedPermitRequest
            } : void 0,
            protocolVersion: types_pb/* ProtocolVersion */.Qe.V3,
            approvePositionTokenRequest: void 0,
            revokeToken0Request: void 0,
            revokeToken1Request: void 0,
            token0PermitTransaction: void 0,
            token1PermitTransaction: void 0,
            positionTokenPermitTransaction: validatedPositionTokenPermitTransaction,
            txRequest,
            action: {
                type: types.LiquidityTransactionType.Migrate,
                currency0Amount: outputAmount0,
                currency1Amount: outputAmount1
            }
        };
    }, [
        migrateCalldata,
        migratePositionRequestArgs,
        migrateTokenApprovals,
        positionInfo.currency0Amount,
        positionInfo.currency1Amount
    ]);
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(MigrateV3PositionTxContext.Provider, {
        value: {
            txInfo: validatedValue,
            error: (0,liquidity_utils.getErrorMessageToDisplay)({
                approvalError,
                calldataError: migrateError
            }),
            refetch: approvalError ? approvalRefetch : migrateError ? migrateRefetch : void 0
        },
        children: children
    });
}

// EXTERNAL MODULE: ./src/utils/unwrappedToken.ts
var unwrappedToken = __webpack_require__(477689);
;// CONCATENATED MODULE: ./src/pages/MigrateV3/hooks/useInitialPosition.ts




function useInitialPosition(positionInfo) {
    return (0,react.useMemo)(()=>{
        if (!positionInfo) {
            return void 0;
        }
        if (positionInfo.status !== types_pb/* PositionStatus */.H6.OUT_OF_RANGE) {
            return void 0;
        }
        if (positionInfo.version !== types_pb/* ProtocolVersion */.Qe.V3) {
            return void 0;
        }
        if (!positionInfo.pool) {
            return void 0;
        }
        const tickLower = Number(positionInfo.tickLower);
        const tickUpper = Number(positionInfo.tickUpper);
        const shouldFlip = (0,unwrappedToken/* unwrappedToken */.B)(positionInfo.pool.token1).isNative;
        return {
            tickLower: shouldFlip ? -tickUpper : tickLower,
            tickUpper: shouldFlip ? -tickLower : tickUpper,
            isOutOfRange: positionInfo.status === types_pb/* PositionStatus */.H6.OUT_OF_RANGE
        };
    }, [
        positionInfo
    ]);
}

// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/ContextProviders.tsx + 7 modules
var ContextProviders = __webpack_require__(115539);
// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/EditStep.tsx + 1 modules
var EditStep = __webpack_require__(15169);
// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/RangeSelectionStep.tsx + 67 modules
var RangeSelectionStep = __webpack_require__(574847);
// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/SelectTokenStep.tsx + 6 modules
var SelectTokenStep = __webpack_require__(145084);
// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/hooks/useLPSlippageValues.ts
var useLPSlippageValues = __webpack_require__(81296);
// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/shared.tsx
var shared = __webpack_require__(981264);
// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/types.ts
var create_types = __webpack_require__(92148);
// EXTERNAL MODULE: ./src/pages/Pool/Positions/shared.tsx
var Positions_shared = __webpack_require__(513637);
// EXTERNAL MODULE: ../../node_modules/react-feather/dist/icons/chevron-right.js
var chevron_right = __webpack_require__(233900);
// EXTERNAL MODULE: ../../node_modules/react-i18next/dist/es/index.js + 15 modules
var es = __webpack_require__(439891);
// EXTERNAL MODULE: ../../node_modules/react-redux/es/index.js + 21 modules
var react_redux_es = __webpack_require__(127201);
// EXTERNAL MODULE: ../../node_modules/react-router/dist/index.js
var dist = __webpack_require__(656894);
// EXTERNAL MODULE: ./src/state/multichain/MultichainContext.tsx
var MultichainContext = __webpack_require__(535682);
// EXTERNAL MODULE: ./src/state/sagas/liquidity/liquiditySaga.ts
var liquiditySaga = __webpack_require__(681651);
// EXTERNAL MODULE: ./src/theme/components/styles/clickable.tsx
var clickable = __webpack_require__(350501);
// EXTERNAL MODULE: ./src/types/position.ts
var types_position = __webpack_require__(677169);
// EXTERNAL MODULE: ../../node_modules/@tamagui/web/dist/esm/styled.mjs + 2 modules
var esm_styled = __webpack_require__(56250);
// EXTERNAL MODULE: ../../node_modules/@tamagui/elements/dist/esm/index.mjs
var esm = __webpack_require__(886539);
// EXTERNAL MODULE: ../../node_modules/@tamagui/web/dist/esm/hooks/useMedia.mjs
var useMedia = __webpack_require__(761321);
// EXTERNAL MODULE: ../../packages/ui/src/components/text/Text.tsx + 1 modules
var Text = __webpack_require__(820503);
// EXTERNAL MODULE: ../../packages/ui/src/components/layout/Flex.tsx
var Flex = __webpack_require__(27026);
// EXTERNAL MODULE: ../../packages/ui/src/components/buttons/Button/Button.tsx
var Button = __webpack_require__(725563);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/ArrowDown.tsx
var ArrowDown = __webpack_require__(897474);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/RotateLeft.tsx
var RotateLeft = __webpack_require__(131800);
// EXTERNAL MODULE: ../../packages/ui/src/theme/heights.ts
var heights = __webpack_require__(241574);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/ConfirmSwapModal/ProgressIndicator.tsx
var ProgressIndicator = __webpack_require__(915782);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/modals/Modal.web.tsx
var Modal_web = __webpack_require__(547314);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/rest/getPosition.ts + 1 modules
var getPosition = __webpack_require__(229616);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/accounts/types.ts
var accounts_types = __webpack_require__(9431);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/Trace.tsx
var Trace = __webpack_require__(720720);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/transactions/components/settings/contexts/TransactionSettingsContext.tsx
var TransactionSettingsContext = __webpack_require__(896286);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/transactions/components/settings/slice.ts
var slice = __webpack_require__(681499);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/transactions/hooks/useUSDCPrice.ts
var useUSDCPrice = __webpack_require__(826003);
// EXTERNAL MODULE: ../../packages/uniswap/src/utils/currencyId.ts
var currencyId = __webpack_require__(119547);
// EXTERNAL MODULE: ../../packages/utilities/src/addresses/index.ts
var addresses = __webpack_require__(588851);
// EXTERNAL MODULE: ../../packages/utilities/src/telemetry/trace/TraceContext.tsx
var TraceContext = __webpack_require__(672429);
// EXTERNAL MODULE: ./src/utils/chainParams.ts
var chainParams = __webpack_require__(619887);
;// CONCATENATED MODULE: ./src/pages/MigrateV3/index.tsx


const _cn1 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap1573 _maxWidth-480px ";
const _cn0 = "  _display-flex _alignItems-center _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-center ";
const _cn9 = "  _display-flex _alignItems-center _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _justifyContent-center _maxWidth-7537 _mt-t-space-spa1360334051 ";
const _cn8 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap1573 _pr-t-space-pad1331704925 _pl-t-space-pad1331704925 _mt-t-space-spa94665593 _mb-t-space-spa94665593 ";
const _cn7 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _mb-t-space-spa1360334051 ";
const _cn6 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-1 _flexDirection-column _backgroundColor-surface2 _borderTopLeftRadius-t-radius-ro291586453 _borderTopRightRadius-t-radius-ro291586453 _borderBottomRightRadius-t-radius-ro291586453 _borderBottomLeftRadius-t-radius-ro291586453 _pt-t-space-pad1331704929 _pr-t-space-pad1331704929 _pb-t-space-pad1331704929 _pl-t-space-pad1331704929 ";
const _cn5 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _justifyContent-center _alignItems-center ";
const _cn4 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap1573 _maxWidth-calcmin580p890974940 ";
const _cn3 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-32px _width-10037 ";
const _cn2 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-space-betwe3241 _alignItems-center _gap-t-space-gap1598 _width-10037 ";
const _cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _mt-t-space-spa1360333981 _gap-t-space-gap1635 ";





















































const BodyWrapper = (0,esm_styled/* styled */.z)(esm/* Main */.or, {
    backgroundColor: "$surface1",
    display: "flex",
    flexDirection: "row",
    gap: 60,
    mt: "1rem",
    mx: "auto",
    width: "100%",
    zIndex: "$default",
    p: 24
});
function MigrateV3Inner({ positionInfo }) {
    var _account;
    const { chainName, tokenId } = (0,dist/* useParams */.UO)();
    const trace = (0,TraceContext.useTrace)();
    const { t } = (0,es.useTranslation)();
    const { positionState, setPositionState, setStep, step, currentTransactionStep, setCurrentTransactionStep } = (0,CreatePositionContext/* useCreatePositionContext */.kU)();
    const { protocolVersion } = positionState;
    const { setPriceRangeState } = (0,CreatePositionContext/* usePriceRangeContext */.$s)();
    const { setDepositState } = (0,CreatePositionContext/* useDepositContext */.EY)();
    const [transactionSteps, setTransactionSteps] = (0,react.useState)([]);
    const selectChain = (0,useSelectChain/* default */.Z)();
    const connectedAccount = (0,useAccount/* useAccount */.m)();
    const startChainId = connectedAccount.chainId;
    const account = (0,UniswapContext.useAccountMeta)();
    const dispatch = (0,react_redux_es.useDispatch)();
    const { txInfo, error, refetch } = useMigrateV3TxContext();
    const media = (0,useMedia/* useMedia */.GS)();
    const navigate = (0,dist/* useNavigate */.s0)();
    const onClose = ()=>{
        setCurrentTransactionStep(void 0);
    };
    const { currency0Amount, currency1Amount, owner } = positionInfo;
    const currency0FiatAmount = (0,useUSDCPrice.useUSDCValue)(currency0Amount) ?? void 0;
    const currency1FiatAmount = (0,useUSDCPrice.useUSDCValue)(currency1Amount) ?? void 0;
    if (!(0,addresses.isSameAddress)((_account = account) === null || _account === void 0 ? void 0 : _account.address, owner)) {
        navigate("/positions");
    }
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: _cn,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)(BreadcrumbNav/* BreadcrumbNavContainer */.zG, {
                        "aria-label": "breadcrumb-nav",
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsxs)(BreadcrumbNav/* BreadcrumbNavLink */.yY, {
                                to: "/positions",
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                        i18nKey: "pool.positions.title"
                                    }),
                                    " ",
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(chevron_right/* default */.Z, {
                                        size: 14
                                    })
                                ]
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsxs)(BreadcrumbNav/* BreadcrumbNavLink */.yY, {
                                to: `/positions/v3/${chainName}/${tokenId}`,
                                children: [
                                    currency0Amount.currency.symbol,
                                    " / ",
                                    currency1Amount.currency.symbol,
                                    " ",
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(chevron_right/* default */.Z, {
                                        size: 14
                                    })
                                ]
                            })
                        ]
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: _cn2,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                width: "100%",
                                variant: "heading2",
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                    i18nKey: "common.migrate.position"
                                })
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsxs)(Flex.Flex, {
                                row: true,
                                backgroundColor: "$surface2",
                                borderRadius: "$rounded12",
                                alignItems: "center",
                                justifyContent: "center",
                                gap: "$gap4",
                                py: "$padding8",
                                px: "$padding12",
                                ...clickable/* ClickableTamaguiStyle */.G,
                                onPress: ()=>{
                                    setPositionState({
                                        ...create_types/* DEFAULT_POSITION_STATE */.vF,
                                        protocolVersion,
                                        currencyInputs: {
                                            [types_position/* PositionField */.R.TOKEN0]: (0,create_utils/* getCurrencyForProtocol */.Ct)(currency0Amount.currency, protocolVersion),
                                            [types_position/* PositionField */.R.TOKEN1]: (0,create_utils/* getCurrencyForProtocol */.Ct)(currency1Amount.currency, protocolVersion)
                                        }
                                    });
                                    setPriceRangeState(CreatePositionContext/* DEFAULT_PRICE_RANGE_STATE */.be);
                                    setDepositState(CreatePositionContext/* DEFAULT_DEPOSIT_STATE */.gr);
                                    setStep(create_types/* PositionFlowStep */.bC.SELECT_TOKENS_AND_FEE_TIER);
                                },
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(RotateLeft/* RotateLeft */.C, {
                                        color: "$neutral1",
                                        size: 16
                                    }),
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                        variant: "buttonLabel4",
                                        color: "$neutral2",
                                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                            i18nKey: "common.button.reset"
                                        })
                                    })
                                ]
                            })
                        ]
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: _cn3,
                        children: [
                            !media.xl && /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
                                width: 360,
                                alignSelf: "flex-start",
                                "$platform-web": {
                                    position: "sticky",
                                    top: heights/* INTERFACE_NAV_HEIGHT */.d + 25
                                },
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(PoolProgressIndicator/* PoolProgressIndicator */.y, {
                                    steps: [
                                        {
                                            label: t("migrate.selectFeeTier"),
                                            active: step === create_types/* PositionFlowStep */.bC.SELECT_TOKENS_AND_FEE_TIER
                                        },
                                        {
                                            label: t("migrate.setRange"),
                                            active: step === create_types/* PositionFlowStep */.bC.PRICE_RANGE
                                        }
                                    ]
                                })
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                className: _cn4,
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(LiquidityPositionCard/* LiquidityPositionCard */.T, {
                                        liquidityPosition: positionInfo,
                                        disabled: true
                                    }),
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                        className: _cn5,
                                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                            className: _cn6,
                                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(ArrowDown.ArrowDown, {
                                                size: 20,
                                                color: "$neutral1"
                                            })
                                        })
                                    }),
                                    step === create_types/* PositionFlowStep */.bC.SELECT_TOKENS_AND_FEE_TIER ? /*#__PURE__*/ (0,jsx_runtime.jsx)(SelectTokenStep/* SelectTokensStep */.H, {
                                        width: "100%",
                                        maxWidth: "unset",
                                        tokensLocked: true,
                                        onContinue: ()=>{
                                            setStep(create_types/* PositionFlowStep */.bC.PRICE_RANGE);
                                        }
                                    }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(EditStep/* EditSelectTokensStep */.o, {
                                        width: "100%",
                                        maxWidth: "unset"
                                    }),
                                    step === create_types/* PositionFlowStep */.bC.PRICE_RANGE && /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
                                        children: [
                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* Container */.W2, {
                                                width: "100%",
                                                maxWidth: "unset",
                                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(RangeSelectionStep/* SelectPriceRangeStep */.u, {
                                                    positionInfo: positionInfo,
                                                    onDisableContinue: !txInfo || Boolean(error),
                                                    onContinue: ()=>{
                                                        var _account;
                                                        const isValidTx = (0,types.isValidLiquidityTxContext)(txInfo);
                                                        if (!account || ((_account = account) === null || _account === void 0 ? void 0 : _account.type) !== accounts_types.AccountType.SignerMnemonic || !isValidTx) {
                                                            return;
                                                        }
                                                        dispatch(liquiditySaga/* liquiditySaga */.h.actions.trigger({
                                                            selectChain,
                                                            startChainId,
                                                            account,
                                                            liquidityTxContext: txInfo,
                                                            setCurrentStep: setCurrentTransactionStep,
                                                            setSteps: setTransactionSteps,
                                                            onSuccess: ()=>{
                                                                onClose();
                                                                navigate("/positions");
                                                            },
                                                            onFailure: onClose,
                                                            analytics: {
                                                                ...(0,analytics/* getLPBaseAnalyticsProperties */.l)({
                                                                    trace,
                                                                    fee: positionInfo.feeTier,
                                                                    currency0: currency0Amount.currency,
                                                                    currency1: currency1Amount.currency,
                                                                    currency0AmountUsd: currency0FiatAmount,
                                                                    currency1AmountUsd: currency1FiatAmount,
                                                                    poolId: positionInfo.poolId,
                                                                    version: types_pb/* ProtocolVersion */.Qe.V3
                                                                }),
                                                                action: "V3->V4"
                                                            }
                                                        }));
                                                    }
                                                })
                                            }),
                                            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                                className: _cn7,
                                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(ErrorCallout/* ErrorCallout */.p, {
                                                    errorMessage: error,
                                                    onPress: refetch
                                                })
                                            })
                                        ]
                                    })
                                ]
                            })
                        ]
                    })
                ]
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsxs)(Modal_web.Modal, {
                name: events.ModalName.MigrateLiquidity,
                onClose: onClose,
                isDismissible: true,
                isModalOpen: Boolean(currentTransactionStep),
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(LiquidityModalHeader/* LiquidityModalHeader */.w, {
                        title: t("pool.migrateLiquidity"),
                        closeModal: onClose
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: _cn8,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(TokenInfo/* TokenInfo */.s, {
                                currencyAmount: currency0Amount,
                                currencyUSDAmount: currency0FiatAmount,
                                isMigrating: true
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "body3",
                                color: "$neutral2",
                                children: t("common.and")
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(TokenInfo/* TokenInfo */.s, {
                                currencyAmount: currency1Amount,
                                currencyUSDAmount: currency1FiatAmount,
                                isMigrating: true
                            })
                        ]
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(ProgressIndicator.ProgressIndicator, {
                        steps: transactionSteps,
                        currentStep: currentTransactionStep
                    })
                ]
            })
        ]
    });
}
function MigrateV3LoadingShell() {
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(BodyWrapper, {
        "data-testid": "migrate-v3-page-loading",
        children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(styled/* LoadingRows */.pr, {
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsx)(Positions_shared/* LoadingRow */.PI, {}),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(Positions_shared/* LoadingRow */.PI, {}),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(Positions_shared/* LoadingRow */.PI, {}),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(Positions_shared/* LoadingRow */.PI, {}),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(Positions_shared/* LoadingRow */.PI, {}),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(Positions_shared/* LoadingRow */.PI, {}),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(Positions_shared/* LoadingRow */.PI, {}),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(Positions_shared/* LoadingRow */.PI, {}),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(Positions_shared/* LoadingRow */.PI, {}),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(Positions_shared/* LoadingRow */.PI, {}),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(Positions_shared/* LoadingRow */.PI, {})
            ]
        })
    });
}
function MigrateV3() {
    var _data;
    const { tokenId, chainName } = (0,dist/* useParams */.UO)();
    const chainId = (0,chainParams/* useChainIdFromUrlParam */._4)();
    const account = (0,useAccount/* useAccount */.m)();
    const navigate = (0,dist/* useNavigate */.s0)();
    const { t } = (0,es.useTranslation)();
    const autoSlippageTolerance = (0,useLPSlippageValues/* useLPSlippageValue */.F)(types_pb/* ProtocolVersion */.Qe.V3);
    const { data, isLoading: positionLoading, isError: positionError, error, refetch } = (0,getPosition/* useGetPositionQuery */.m)(account.address ? {
        owner: account.address,
        protocolVersion: types_pb/* ProtocolVersion */.Qe.V3,
        tokenId,
        chainId: chainId ?? account.chainId
    } : void 0);
    const position = (_data = data) === null || _data === void 0 ? void 0 : _data.position;
    const positionInfo = (0,react.useMemo)(()=>(0,utils/* parseRestPosition */.tS)(position), [
        position
    ]);
    const initialPosition = useInitialPosition(positionInfo);
    if (positionLoading) {
        return /*#__PURE__*/ (0,jsx_runtime.jsx)(MigrateV3LoadingShell, {});
    }
    if (positionError) {
        var _error;
        return /*#__PURE__*/ (0,jsx_runtime.jsx)(BodyWrapper, {
            "data-testid": "migrate-v3-page-error",
            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(ErrorCallout/* ErrorCallout */.p, {
                errorMessage: (_error = error) === null || _error === void 0 ? void 0 : _error.message,
                onPress: ()=>refetch()
            })
        });
    }
    if (!position || !positionInfo) {
        return /*#__PURE__*/ (0,jsx_runtime.jsx)(BodyWrapper, {
            "data-testid": "migrate-v3-page-not-found",
            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(NotFound["default"], {
                title: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                    variant: "heading2",
                    children: t("position.notFound")
                }),
                subtitle: /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                    className: _cn9,
                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                        color: "$neutral2",
                        variant: "heading3",
                        textAlign: "center",
                        children: t("position.notFound.description")
                    })
                }),
                actionButton: /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                    className: _cn0,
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
    if (positionInfo.version !== types_pb/* ProtocolVersion */.Qe.V3) {
        return /*#__PURE__*/ (0,jsx_runtime.jsx)(BodyWrapper, {
            "data-testid": "migrate-v3-page-unsupported-version",
            children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: _cn1,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                        variant: "heading2",
                        children: t("position.migrate.unsupported.title")
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                        variant: "body1",
                        color: "$neutral2",
                        children: t("position.migrate.unsupported.description")
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                        width: "fit-content",
                        variant: "branded",
                        onPress: ()=>navigate(`/positions/v2/${chainName}/${tokenId}`),
                        children: t("position.migrate.viewPosition")
                    })
                ]
            })
        });
    }
    const { currency0Amount, currency1Amount, feeTier } = positionInfo;
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Trace["default"], {
        logImpression: true,
        page: events.InterfacePageNameLocal.MigrateV3,
        properties: {
            pool_address: positionInfo.poolId,
            chain_id: chainId ?? account.chainId,
            label: [
                currency0Amount.currency.symbol,
                currency1Amount.currency.symbol
            ].join("/"),
            fee_tier: feeTier,
            token0Address: (0,currencyId.currencyIdToAddress)((0,currencyId.currencyId)(currency0Amount.currency)),
            token1Address: (0,currencyId.currencyIdToAddress)((0,currencyId.currencyId)(currency1Amount.currency))
        },
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(MultichainContext/* MultichainContextProvider */.f, {
            initialChainId: chainId,
            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(TransactionSettingsContext.TransactionSettingsContextProvider, {
                settingKey: slice.TransactionSettingKey.LP,
                autoSlippageTolerance: autoSlippageTolerance,
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(ContextProviders/* CreatePositionContextProvider */.gv, {
                    initialState: {
                        initialPosition,
                        currencyInputs: {
                            [types_position/* PositionField */.R.TOKEN0]: (0,create_utils/* getCurrencyForProtocol */.Ct)(currency0Amount.currency, types_pb/* ProtocolVersion */.Qe.V4),
                            [types_position/* PositionField */.R.TOKEN1]: (0,create_utils/* getCurrencyForProtocol */.Ct)(currency1Amount.currency, types_pb/* ProtocolVersion */.Qe.V4)
                        }
                    },
                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(ContextProviders/* PriceRangeContextProvider */.g_, {
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(ContextProviders/* DepositContextProvider */.MJ, {
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(MigrateV3PositionTxContextProvider, {
                                positionInfo: positionInfo,
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(MigrateV3Inner, {
                                    positionInfo: positionInfo
                                })
                            })
                        })
                    })
                })
            })
        })
    });
}
__webpack_require__(595730);


/***/ }),

/***/ 829908:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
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

/***/ 477689:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   B: () => (/* binding */ unwrappedToken)
/* harmony export */ });
/* harmony import */ var uniswap_src_constants_tokens__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(167759);


function unwrappedToken(currency) {
    var _WRAPPED_NATIVE_CURRENCY_currency_chainId;
    if (currency.isNative) {
        return currency;
    }
    if ((_WRAPPED_NATIVE_CURRENCY_currency_chainId = uniswap_src_constants_tokens__WEBPACK_IMPORTED_MODULE_0__.WRAPPED_NATIVE_CURRENCY[currency.chainId]) === null || _WRAPPED_NATIVE_CURRENCY_currency_chainId === void 0 ? void 0 : _WRAPPED_NATIVE_CURRENCY_currency_chainId.equals(currency)) {
        return (0,uniswap_src_constants_tokens__WEBPACK_IMPORTED_MODULE_0__.nativeOnChain)(currency.chainId);
    }
    return currency;
}


/***/ }),

/***/ 229616:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";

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