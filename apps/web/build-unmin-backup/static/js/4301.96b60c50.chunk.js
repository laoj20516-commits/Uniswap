"use strict";
(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[4301],{

/***/ 687435:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 474582:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 124487:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 233321:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 505330:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   p: () => (/* binding */ ErrorCallout)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(439891);
/* harmony import */ var theme_components_styles__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(350501);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(820503);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(626520);
/* harmony import */ var ui_src_components_icons_AlertTriangleFilled__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(364430);
/* harmony import */ var ui_src_components_icons_RotateLeft__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(131800);
/* harmony import */ var _tamagui_helpers__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(54890);


const _cn6 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap52 ";
const _cn5 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexDirection-column _alignItems-flex-start _flexWrap-wrap _flexShrink-1 _gap-t-space-gap52 ";
const _cn4 = " _backgroundColor-statusCriti3045924";
const _cn3 = " _backgroundColor-statusWarni108953";
const _cn2 = " _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _pt-t-space-pad1331704929 _pr-t-space-pad1331704929 _pb-t-space-pad1331704929 _pl-t-space-pad1331704929 _borderTopLeftRadius-t-radius-ro291586453 _borderTopRightRadius-t-radius-ro291586453 _borderBottomRightRadius-t-radius-ro291586453 _borderBottomLeftRadius-t-radius-ro291586453 _alignSelf-flex-start  ";
const _cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-spa1360334080 _backgroundColor-surface2 _borderTopLeftRadius-t-radius-ro291586449 _borderTopRightRadius-t-radius-ro291586449 _borderBottomRightRadius-t-radius-ro291586449 _borderBottomLeftRadius-t-radius-ro291586449 _pt-t-space-pad1331704929 _pr-t-space-pad1331704929 _pb-t-space-pad1331704929 _pl-t-space-pad1331704929 ";





function ErrorCallout({ errorMessage, description, title, isWarning = false, action, pressIcon = /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src_components_icons_RotateLeft__WEBPACK_IMPORTED_MODULE_2__/* .RotateLeft */ .C, {
    size: "$icon.16",
    color: "$neutral1"
}), onPress }) {
    const { t } = (0,react_i18next__WEBPACK_IMPORTED_MODULE_1__.useTranslation)();
    if (!errorMessage) {
        return null;
    }
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
        className: _cn,
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
                className: (0,_tamagui_helpers__WEBPACK_IMPORTED_MODULE_3__/* .concatClassName */ .Ej)("" + (_cn2 + (isWarning ? _cn3 : _cn4))),
                children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src_components_icons_AlertTriangleFilled__WEBPACK_IMPORTED_MODULE_4__.AlertTriangleFilled, {
                    color: isWarning ? "$statusWarning" : "$statusCritical",
                    size: "$icon.20"
                })
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                className: _cn5,
                children: [
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_5__.Text, {
                        color: isWarning ? "$statusWarning" : "$statusCritical",
                        variant: "body3",
                        children: title || t("common.card.error.description")
                    }),
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_5__.Text, {
                        variant: "body3",
                        color: "$neutral2",
                        children: description || t("pool.liquidity.data.error.message")
                    }),
                    errorMessage !== true && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(ui_src__WEBPACK_IMPORTED_MODULE_5__.Text, {
                        variant: "body3",
                        color: "$neutral3",
                        children: [
                            t("common.error.label"),
                            ": ",
                            errorMessage
                        ]
                    }),
                    Boolean(onPress) && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__.TouchableArea, {
                        ...theme_components_styles__WEBPACK_IMPORTED_MODULE_7__/* .ClickableTamaguiStyle */ .G,
                        onPress: onPress,
                        mt: "$spacing2",
                        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                            className: _cn6,
                            children: [
                                pressIcon,
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_5__.Text, {
                                    variant: "buttonLabel3",
                                    children: action || t("common.button.tryAgain")
                                })
                            ]
                        })
                    })
                ]
            })
        ]
    });
}

__webpack_require__(687435);


/***/ }),

/***/ 124241:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   V: () => (/* binding */ LiquidityModalDetailRows)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var components_swap_DetailLineItem__WEBPACK_IMPORTED_MODULE_10__ = __webpack_require__(330424);
/* harmony import */ var hooks_Tokens__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(846608);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(566112);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(439891);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(820503);
/* harmony import */ var ui_src_theme__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(72757);
/* harmony import */ var uniswap_src_components_CurrencyLogo_CurrencyLogo__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(254425);
/* harmony import */ var uniswap_src_components_CurrencyLogo_NetworkLogo__WEBPACK_IMPORTED_MODULE_9__ = __webpack_require__(357807);
/* harmony import */ var uniswap_src_features_language_LocalizationContext__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(610889);
/* harmony import */ var utils_formatNumbers__WEBPACK_IMPORTED_MODULE_8__ = __webpack_require__(518462);


const _cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _pr-t-space-pad1331704925 _pl-t-space-pad1331704925 _gap-t-space-gap56 ";
const _cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap52 _alignItems-center ";










function LiquidityModalDetailRows({ currency0Amount, currency1Amount, networkCost }) {
    var _currency0Amount, _currency1Amount;
    const { formatCurrencyAmount } = (0,uniswap_src_features_language_LocalizationContext__WEBPACK_IMPORTED_MODULE_3__.useLocalizationContext)();
    const currency0Info = (0,hooks_Tokens__WEBPACK_IMPORTED_MODULE_4__/* .useCurrencyInfo */ .J3)((_currency0Amount = currency0Amount) === null || _currency0Amount === void 0 ? void 0 : _currency0Amount.currency);
    const currency1Info = (0,hooks_Tokens__WEBPACK_IMPORTED_MODULE_4__/* .useCurrencyInfo */ .J3)((_currency1Amount = currency1Amount) === null || _currency1Amount === void 0 ? void 0 : _currency1Amount.currency);
    const lineItem0 = (0,react__WEBPACK_IMPORTED_MODULE_1__.useMemo)(()=>({
            Label: ()=>{
                var _currency0Amount;
                return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_5__.Text, {
                    variant: "body3",
                    color: "$neutral2",
                    children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
                        i18nKey: "pool.specificPosition",
                        values: {
                            symbol: (_currency0Amount = currency0Amount) === null || _currency0Amount === void 0 ? void 0 : _currency0Amount.currency.symbol
                        }
                    })
                });
            },
            Value: ()=>{
                var _currency0Amount;
                return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                    className: _cn,
                    children: [
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(uniswap_src_components_CurrencyLogo_CurrencyLogo__WEBPACK_IMPORTED_MODULE_6__.CurrencyLogo, {
                            currencyInfo: currency0Info,
                            size: ui_src_theme__WEBPACK_IMPORTED_MODULE_7__/* .iconSizes */ ._.icon16
                        }),
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(ui_src__WEBPACK_IMPORTED_MODULE_5__.Text, {
                            variant: "body3",
                            color: "$neutral1",
                            children: [
                                formatCurrencyAmount({
                                    value: currency0Amount,
                                    type: utils_formatNumbers__WEBPACK_IMPORTED_MODULE_8__/* .NumberType */ .sw.TokenNonTx
                                }),
                                " ",
                                (_currency0Amount = currency0Amount) === null || _currency0Amount === void 0 ? void 0 : _currency0Amount.currency.symbol
                            ]
                        })
                    ]
                });
            }
        }), [
        currency0Amount,
        currency0Info,
        formatCurrencyAmount
    ]);
    const lineItem1 = (0,react__WEBPACK_IMPORTED_MODULE_1__.useMemo)(()=>({
            Label: ()=>{
                var _currency1Amount;
                return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_5__.Text, {
                    variant: "body3",
                    color: "$neutral2",
                    children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
                        i18nKey: "pool.specificPosition",
                        values: {
                            symbol: (_currency1Amount = currency1Amount) === null || _currency1Amount === void 0 ? void 0 : _currency1Amount.currency.symbol
                        }
                    })
                });
            },
            Value: ()=>{
                var _currency1Amount;
                return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                    className: _cn,
                    children: [
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(uniswap_src_components_CurrencyLogo_CurrencyLogo__WEBPACK_IMPORTED_MODULE_6__.CurrencyLogo, {
                            currencyInfo: currency1Info,
                            size: ui_src_theme__WEBPACK_IMPORTED_MODULE_7__/* .iconSizes */ ._.icon16
                        }),
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(ui_src__WEBPACK_IMPORTED_MODULE_5__.Text, {
                            variant: "body3",
                            color: "$neutral1",
                            children: [
                                formatCurrencyAmount({
                                    value: currency1Amount,
                                    type: utils_formatNumbers__WEBPACK_IMPORTED_MODULE_8__/* .NumberType */ .sw.TokenNonTx
                                }),
                                " ",
                                (_currency1Amount = currency1Amount) === null || _currency1Amount === void 0 ? void 0 : _currency1Amount.currency.symbol
                            ]
                        })
                    ]
                });
            }
        }), [
        currency1Amount,
        currency1Info,
        formatCurrencyAmount
    ]);
    const networkCostLineItem = (0,react__WEBPACK_IMPORTED_MODULE_1__.useMemo)(()=>currency0Amount ? {
            Label: ()=>/*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_5__.Text, {
                    variant: "body3",
                    color: "$neutral2",
                    children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
                        i18nKey: "common.networkCost"
                    })
                }),
            Value: ()=>/*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                    className: _cn,
                    children: [
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(uniswap_src_components_CurrencyLogo_NetworkLogo__WEBPACK_IMPORTED_MODULE_9__.NetworkLogo, {
                            chainId: currency0Amount.currency.chainId,
                            size: ui_src_theme__WEBPACK_IMPORTED_MODULE_7__/* .iconSizes */ ._.icon16,
                            shape: "square"
                        }),
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_5__.Text, {
                            variant: "body3",
                            color: "$neutral1",
                            children: formatCurrencyAmount({
                                value: networkCost,
                                type: utils_formatNumbers__WEBPACK_IMPORTED_MODULE_8__/* .NumberType */ .sw.FiatGasPrice
                            })
                        })
                    ]
                })
        } : {
            Label: ()=>null,
            Value: ()=>null
        }, [
        currency0Amount,
        networkCost,
        formatCurrencyAmount
    ]);
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
        className: _cn2,
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_swap_DetailLineItem__WEBPACK_IMPORTED_MODULE_10__/* .DetailLineItem */ .O, {
                LineItem: lineItem0
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_swap_DetailLineItem__WEBPACK_IMPORTED_MODULE_10__/* .DetailLineItem */ .O, {
                LineItem: lineItem1
            }),
            Boolean(networkCost) && !!currency0Amount && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_swap_DetailLineItem__WEBPACK_IMPORTED_MODULE_10__/* .DetailLineItem */ .O, {
                LineItem: networkCostLineItem
            })
        ]
    });
}
__webpack_require__(124487);


/***/ }),

/***/ 574438:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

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

/***/ 131800:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   C: () => (/* binding */ RotateLeft)
/* harmony export */ });
/* unused harmony export AnimatedRotateLeft */
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var react_native_svg__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(7182);
/* harmony import */ var _factories_createIcon__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(619695);




const [RotateLeft, AnimatedRotateLeft] = (0,_factories_createIcon__WEBPACK_IMPORTED_MODULE_2__/* .createIcon */ .I)({
    name: "RotateLeft",
    getIcon: (props)=>/*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_native_svg__WEBPACK_IMPORTED_MODULE_1__/* .Svg */ .ny, {
            viewBox: "0 0 16 16",
            fill: "none",
            ...props,
            children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_native_svg__WEBPACK_IMPORTED_MODULE_1__/* .Path */ .y$, {
                d: "M14.6667 8C14.6667 11.676 11.676 14.6667 8.00004 14.6667C5.45204 14.6667 3.16399 13.248 2.02999 10.9634C1.86599 10.6334 2.00077 10.2333 2.33077 10.07C2.65944 9.90532 3.06067 10.0413 3.224 10.3706C4.13133 12.1986 5.96137 13.334 8.00004 13.334C10.9407 13.334 13.3334 10.9413 13.3334 8.00065C13.3334 5.05998 10.9407 2.66732 8.00004 2.66732C6.07537 2.66732 4.33143 3.71065 3.39343 5.33398H5.33337C5.70204 5.33398 6.00004 5.63265 6.00004 6.00065C6.00004 6.36865 5.70204 6.66732 5.33337 6.66732H2.00004C1.63137 6.66732 1.33337 6.36865 1.33337 6.00065V2.66732C1.33337 2.29932 1.63137 2.00065 2.00004 2.00065C2.36871 2.00065 2.66671 2.29932 2.66671 2.66732V4.00602C3.90204 2.35736 5.86471 1.33398 8.00004 1.33398C11.676 1.33332 14.6667 4.324 14.6667 8Z",
                fill: "currentColor"
            })
        })
});


/***/ })

}]);