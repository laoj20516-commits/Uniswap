"use strict";
(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[4616],{

/***/ 3975:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 632846:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 87498:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 854276:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 982157:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 986626:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 688753:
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

/***/ 887279:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   C: () => (/* binding */ DepositInputForm)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var hooks_Tokens__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(846608);
/* harmony import */ var pages_Pool_Positions_create_hooks__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(48657);
/* harmony import */ var pages_Pool_Positions_create_hooks_useNativeTokenPercentageBufferExperiment__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(384153);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(566112);
/* harmony import */ var types_position__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(677169);
/* harmony import */ var uniswap_src_components_CurrencyInputPanel_CurrencyInputPanel__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(699594);
/* harmony import */ var uniswap_src_types_currency__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(530269);


const _cn3 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-2px ";
const _cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap52 ";
const _cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _backgroundColor-surface2 _borderBottomLeftRadius-t-radius-ro291586424 _borderBottomRightRadius-t-radius-ro291586424 _pt-t-space-spa94665593 _pb-t-space-spa94665593 _pr-t-space-spa1360334076 _pl-t-space-spa1360334076 ";







function UnderCardComponent({ children }) {
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
        className: _cn,
        children: children
    });
}
function DepositInputForm({ token0, token1, currencyAmounts, currencyBalances, currencyAmountsUSDValue, formattedAmounts, onUserInput, onSetMax, deposit0Disabled, deposit1Disabled, token0UnderCardComponent, token1UnderCardComponent, amount0Loading, amount1Loading, autofocus = true }) {
    var _currencyBalances, _currencyBalances1, _currencyAmounts, _currencyAmountsUSDValue, _formattedAmounts, _currencyAmounts1, _currencyAmountsUSDValue1, _formattedAmounts1;
    const bufferPercentage = (0,pages_Pool_Positions_create_hooks_useNativeTokenPercentageBufferExperiment__WEBPACK_IMPORTED_MODULE_2__/* .useNativeTokenPercentageBufferExperiment */ .J)();
    const [focusedInputField, setFocusedInputField] = (0,react__WEBPACK_IMPORTED_MODULE_1__.useState)(autofocus ? types_position__WEBPACK_IMPORTED_MODULE_3__/* .PositionField */ .R.TOKEN0 : void 0);
    const token0BalanceWithBuffer = (0,pages_Pool_Positions_create_hooks__WEBPACK_IMPORTED_MODULE_4__/* .useTokenBalanceWithBuffer */ .Cf)((_currencyBalances = currencyBalances) === null || _currencyBalances === void 0 ? void 0 : _currencyBalances[types_position__WEBPACK_IMPORTED_MODULE_3__/* .PositionField */ .R.TOKEN0], bufferPercentage);
    const token1BalanceWithBuffer = (0,pages_Pool_Positions_create_hooks__WEBPACK_IMPORTED_MODULE_4__/* .useTokenBalanceWithBuffer */ .Cf)((_currencyBalances1 = currencyBalances) === null || _currencyBalances1 === void 0 ? void 0 : _currencyBalances1[types_position__WEBPACK_IMPORTED_MODULE_3__/* .PositionField */ .R.TOKEN1], bufferPercentage);
    const token0CurrencyInfo = (0,hooks_Tokens__WEBPACK_IMPORTED_MODULE_5__/* .useCurrencyInfo */ .J3)(token0);
    const token1CurrencyInfo = (0,hooks_Tokens__WEBPACK_IMPORTED_MODULE_5__/* .useCurrencyInfo */ .J3)(token1);
    const handleUserInput = (field)=>{
        return (newValue)=>{
            onUserInput(field, newValue);
        };
    };
    const handleOnSetMax = (field)=>{
        return (amount)=>{
            setFocusedInputField(field);
            onSetMax(field, amount);
        };
    };
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
        className: _cn2,
        children: [
            !deposit0Disabled && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                className: _cn3,
                children: [
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(uniswap_src_components_CurrencyInputPanel_CurrencyInputPanel__WEBPACK_IMPORTED_MODULE_6__.CurrencyInputPanel, {
                        focus: focusedInputField === types_position__WEBPACK_IMPORTED_MODULE_3__/* .PositionField */ .R.TOKEN0,
                        borderTopLeftRadius: "$rounded20",
                        borderTopRightRadius: "$rounded20",
                        borderBottomLeftRadius: token0UnderCardComponent ? "$rounded0" : "$rounded20",
                        borderBottomRightRadius: token0UnderCardComponent ? "$rounded0" : "$rounded20",
                        backgroundColor: "$surface2",
                        currencyInfo: token0CurrencyInfo,
                        currencyField: uniswap_src_types_currency__WEBPACK_IMPORTED_MODULE_7__.CurrencyField.INPUT,
                        currencyAmount: (_currencyAmounts = currencyAmounts) === null || _currencyAmounts === void 0 ? void 0 : _currencyAmounts[types_position__WEBPACK_IMPORTED_MODULE_3__/* .PositionField */ .R.TOKEN0],
                        currencyBalance: token0BalanceWithBuffer,
                        onSetExactAmount: handleUserInput(types_position__WEBPACK_IMPORTED_MODULE_3__/* .PositionField */ .R.TOKEN0),
                        onToggleIsFiatMode: ()=>void 0,
                        usdValue: (_currencyAmountsUSDValue = currencyAmountsUSDValue) === null || _currencyAmountsUSDValue === void 0 ? void 0 : _currencyAmountsUSDValue[types_position__WEBPACK_IMPORTED_MODULE_3__/* .PositionField */ .R.TOKEN0],
                        onSetPresetValue: handleOnSetMax(types_position__WEBPACK_IMPORTED_MODULE_3__/* .PositionField */ .R.TOKEN0),
                        value: (_formattedAmounts = formattedAmounts) === null || _formattedAmounts === void 0 ? void 0 : _formattedAmounts[types_position__WEBPACK_IMPORTED_MODULE_3__/* .PositionField */ .R.TOKEN0],
                        onPressIn: ()=>setFocusedInputField(types_position__WEBPACK_IMPORTED_MODULE_3__/* .PositionField */ .R.TOKEN0),
                        isLoading: amount0Loading
                    }),
                    token0UnderCardComponent && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(UnderCardComponent, {
                        children: token0UnderCardComponent
                    })
                ]
            }),
            !deposit1Disabled && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                className: _cn3,
                children: [
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(uniswap_src_components_CurrencyInputPanel_CurrencyInputPanel__WEBPACK_IMPORTED_MODULE_6__.CurrencyInputPanel, {
                        focus: focusedInputField === types_position__WEBPACK_IMPORTED_MODULE_3__/* .PositionField */ .R.TOKEN1,
                        py: "$spacing16",
                        borderTopLeftRadius: "$rounded20",
                        borderTopRightRadius: "$rounded20",
                        borderBottomLeftRadius: token1UnderCardComponent ? "$rounded0" : "$rounded20",
                        borderBottomRightRadius: token1UnderCardComponent ? "$rounded0" : "$rounded20",
                        backgroundColor: "$surface2",
                        currencyInfo: token1CurrencyInfo,
                        currencyField: uniswap_src_types_currency__WEBPACK_IMPORTED_MODULE_7__.CurrencyField.INPUT,
                        currencyAmount: (_currencyAmounts1 = currencyAmounts) === null || _currencyAmounts1 === void 0 ? void 0 : _currencyAmounts1[types_position__WEBPACK_IMPORTED_MODULE_3__/* .PositionField */ .R.TOKEN1],
                        currencyBalance: token1BalanceWithBuffer,
                        onSetExactAmount: handleUserInput(types_position__WEBPACK_IMPORTED_MODULE_3__/* .PositionField */ .R.TOKEN1),
                        onToggleIsFiatMode: ()=>void 0,
                        usdValue: (_currencyAmountsUSDValue1 = currencyAmountsUSDValue) === null || _currencyAmountsUSDValue1 === void 0 ? void 0 : _currencyAmountsUSDValue1[types_position__WEBPACK_IMPORTED_MODULE_3__/* .PositionField */ .R.TOKEN1],
                        onSetPresetValue: handleOnSetMax(types_position__WEBPACK_IMPORTED_MODULE_3__/* .PositionField */ .R.TOKEN1),
                        value: (_formattedAmounts1 = formattedAmounts) === null || _formattedAmounts1 === void 0 ? void 0 : _formattedAmounts1[types_position__WEBPACK_IMPORTED_MODULE_3__/* .PositionField */ .R.TOKEN1],
                        onPressIn: ()=>setFocusedInputField(types_position__WEBPACK_IMPORTED_MODULE_3__/* .PositionField */ .R.TOKEN1),
                        isLoading: amount1Loading
                    }),
                    token1UnderCardComponent && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(UnderCardComponent, {
                        children: token1UnderCardComponent
                    })
                ]
            })
        ]
    });
}
__webpack_require__(632846);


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

/***/ 887197:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   x: () => (/* binding */ LiquidityPositionInfoBadges)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var components_Liquidity_utils__WEBPACK_IMPORTED_MODULE_8__ = __webpack_require__(643054);
/* harmony import */ var constants_misc__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(377503);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(566112);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(439891);
/* harmony import */ var theme_components_CopyHelper__WEBPACK_IMPORTED_MODULE_10__ = __webpack_require__(103978);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(56250);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(27026);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(820503);
/* harmony import */ var ui_src_components_icons_DocumentList__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(990359);
/* harmony import */ var utilities_src_addresses__WEBPACK_IMPORTED_MODULE_9__ = __webpack_require__(588851);










const PositionInfoBadge = (0,ui_src__WEBPACK_IMPORTED_MODULE_3__/* .styled */ .z)(ui_src__WEBPACK_IMPORTED_MODULE_4__.Flex, {
    row: true,
    alignItems: "center",
    gap: "$spacing2",
    backgroundColor: "$surface3",
    py: "$spacing2",
    px: "$padding6",
    variants: {
        placement: {
            start: {
                borderTopLeftRadius: "$rounded4",
                borderBottomLeftRadius: "$rounded4"
            },
            middle: {},
            end: {
                borderTopRightRadius: "$rounded4",
                borderBottomRightRadius: "$rounded4"
            },
            only: {
                borderRadius: "$rounded4"
            }
        }
    }
});
const PositionInfoBadgeText = (0,ui_src__WEBPACK_IMPORTED_MODULE_3__/* .styled */ .z)(ui_src__WEBPACK_IMPORTED_MODULE_5__.Text, {
    color: "$neutral2",
    variants: {
        size: {
            default: {
                variant: "body3"
            },
            small: {
                variant: "body4"
            }
        }
    }
});
function getPlacement(index, length) {
    return length === 1 ? "only" : index === 0 ? "start" : index === length - 1 ? "end" : "middle";
}
function LiquidityPositionInfoBadges({ versionLabel, v4hook, feeTier, size = "default" }) {
    const { t } = (0,react_i18next__WEBPACK_IMPORTED_MODULE_2__.useTranslation)();
    const badges = (0,react__WEBPACK_IMPORTED_MODULE_1__.useMemo)(()=>{
        return [
            versionLabel ? {
                label: versionLabel
            } : void 0,
            v4hook && v4hook !== constants_misc__WEBPACK_IMPORTED_MODULE_6__/* .ZERO_ADDRESS */ .r_ ? {
                label: v4hook,
                copyable: true,
                icon: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src_components_icons_DocumentList__WEBPACK_IMPORTED_MODULE_7__/* .DocumentList */ .R, {
                    color: "$neutral2",
                    size: 16
                })
            } : void 0,
            feeTier !== void 0 && feeTier !== "" && (typeof feeTier === "number" || !isNaN(Number(feeTier))) ? (0,components_Liquidity_utils__WEBPACK_IMPORTED_MODULE_8__/* .isDynamicFeeTierAmount */ .Ou)(feeTier) ? {
                label: t("common.dynamic")
            } : {
                label: `${Number(feeTier) / 1e4}%`
            } : void 0
        ].filter(Boolean);
    }, [
        versionLabel,
        v4hook,
        feeTier,
        t
    ]);
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.Fragment, {
        children: badges.map(({ label, copyable, icon }, index)=>{
            const displayLabel = (0,utilities_src_addresses__WEBPACK_IMPORTED_MODULE_9__.isAddress)(label) ? (0,utilities_src_addresses__WEBPACK_IMPORTED_MODULE_9__.shortenAddress)(label) : label;
            return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(PositionInfoBadge, {
                cursor: copyable ? "pointer" : "unset",
                placement: getPlacement(index, badges.length),
                children: [
                    icon,
                    copyable ? /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(theme_components_CopyHelper__WEBPACK_IMPORTED_MODULE_10__/* .CopyHelper */ .W, {
                        toCopy: label,
                        iconSize: 12,
                        iconPosition: "right",
                        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(PositionInfoBadgeText, {
                            size: size,
                            children: displayLabel
                        })
                    }) : /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(PositionInfoBadgeText, {
                        size: size,
                        children: displayLabel
                    })
                ]
            }, label + index);
        })
    });
}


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

/***/ 277607:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

// ESM COMPAT FLAG
__webpack_require__.r(__webpack_exports__);

// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  "default": () => (/* binding */ CreatePosition)
});

// EXTERNAL MODULE: ../../node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(384250);
// EXTERNAL MODULE: ../../node_modules/@uniswap/client-pools/dist/pools/v1/types_pb.js
var types_pb = __webpack_require__(630699);
// EXTERNAL MODULE: ./src/components/BreadcrumbNav/index.tsx
var BreadcrumbNav = __webpack_require__(537241);
// EXTERNAL MODULE: ./src/components/DropdownSelector/index.tsx + 1 modules
var DropdownSelector = __webpack_require__(391492);
// EXTERNAL MODULE: ./src/components/ErrorCallout/index.tsx
var ErrorCallout = __webpack_require__(505330);
// EXTERNAL MODULE: ./src/components/Liquidity/utils.tsx + 1 modules
var utils = __webpack_require__(643054);
// EXTERNAL MODULE: ./src/components/PoolProgressIndicator/PoolProgressIndicator.tsx
var PoolProgressIndicator = __webpack_require__(376836);
// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/ContextProviders.tsx + 7 modules
var ContextProviders = __webpack_require__(115539);
// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/CreatePositionContext.tsx
var CreatePositionContext = __webpack_require__(690011);
// EXTERNAL MODULE: ./src/components/AccountDrawer/MiniPortfolio/hooks.ts
var hooks = __webpack_require__(501739);
// EXTERNAL MODULE: ./src/components/Liquidity/DepositInputForm.tsx
var DepositInputForm = __webpack_require__(887279);
// EXTERNAL MODULE: ./src/components/Liquidity/hooks/useDependentAmountFallback.ts
var useDependentAmountFallback = __webpack_require__(820740);
// EXTERNAL MODULE: ./src/hooks/useAccount.ts
var useAccount = __webpack_require__(359352);
// EXTERNAL MODULE: ./src/components/Modal/GetHelpHeader.tsx
var GetHelpHeader = __webpack_require__(548723);
// EXTERNAL MODULE: ../../node_modules/react-i18next/dist/es/index.js + 15 modules
var es = __webpack_require__(439891);
// EXTERNAL MODULE: ../../packages/ui/src/components/text/Text.tsx + 1 modules
var Text = __webpack_require__(820503);
// EXTERNAL MODULE: ../../packages/ui/src/components/buttons/Button/Button.tsx
var Button = __webpack_require__(725563);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/AlertTriangleFilled.tsx
var AlertTriangleFilled = __webpack_require__(364430);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/modals/Modal.web.tsx
var Modal_web = __webpack_require__(547314);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/events.ts
var events = __webpack_require__(478350);
;// CONCATENATED MODULE: ./src/pages/Pool/Positions/create/ConfirmCreatePositionModal.tsx


const _cn5 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-spa94665593 _width-10037 _mt-t-space-spa94665593 ";
const _cn4 = "  _display-flex _alignItems-center _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _justifyContent-center _rowGap-t-space-spa94665593 ";
const _cn3 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap1573 _backgroundColor-statusCriti3045924 _borderTopLeftRadius-t-radius-ro291586453 _borderTopRightRadius-t-radius-ro291586453 _borderBottomRightRadius-t-radius-ro291586453 _borderBottomLeftRadius-t-radius-ro291586453 _pt-t-space-spa1360334080 _pr-t-space-spa1360334080 _pb-t-space-spa1360334080 _pl-t-space-spa1360334080 ";
const _cn2 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _alignItems-center _gap-t-space-spa1360334076 ";
const _cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-flex-end _alignItems-center _gap-t-space-spa94665593 _width-10037 ";






function ConfirmCreatePositionModal({ isOpen, onClose, onContinue, priceDifference }) {
    const { t } = (0,es.useTranslation)();
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(Modal_web.Modal, {
        name: events.ModalName.ConfirmCreatePosition,
        onClose: onClose,
        isDismissible: true,
        gap: "$gap24",
        padding: "$padding16",
        isModalOpen: isOpen,
        maxWidth: 420,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                className: _cn,
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(GetHelpHeader/* GetHelpHeader */.f, {
                    closeModal: onClose
                })
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: _cn2,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                        className: _cn3,
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(AlertTriangleFilled.AlertTriangleFilled, {
                            size: 20,
                            color: "$statusCritical"
                        })
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: _cn4,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "subheading1",
                                children: t("position.deposit.confirm.create.title")
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "body2",
                                color: "$neutral2",
                                px: "$spacing8",
                                textAlign: "center",
                                children: priceDifference.value < 0 ? t("position.deposit.confirm.create.description.less", {
                                    value: priceDifference.absoluteValue
                                }) : t("position.deposit.confirm.create.description.more", {
                                    value: priceDifference.absoluteValue
                                })
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                                emphasis: "text-only",
                                children: t("common.button.learn")
                            })
                        ]
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: _cn5,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                                emphasis: "secondary",
                                onPress: onClose,
                                children: t("common.button.cancel")
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                                onPress: onContinue,
                                variant: "critical",
                                children: t("common.button.proceed")
                            })
                        ]
                    })
                ]
            })
        ]
    });
}
__webpack_require__(986626);

// EXTERNAL MODULE: ./src/features/Liquidity/charts/LiquidityPositionRangeChart/LiquidityPositionRangeChart.tsx + 15 modules
var LiquidityPositionRangeChart = __webpack_require__(157490);
// EXTERNAL MODULE: ./src/types/position.ts
var position = __webpack_require__(677169);
// EXTERNAL MODULE: ./src/components/Liquidity/LiquidityPositionInfoBadges.tsx
var LiquidityPositionInfoBadges = __webpack_require__(887197);
// EXTERNAL MODULE: ./src/components/Liquidity/analytics.ts
var analytics = __webpack_require__(906442);
// EXTERNAL MODULE: ./src/components/Logo/DoubleLogo.tsx
var DoubleLogo = __webpack_require__(577837);
// EXTERNAL MODULE: ./src/components/swap/DetailLineItem.tsx
var DetailLineItem = __webpack_require__(330424);
// EXTERNAL MODULE: ./src/hooks/Tokens.ts
var Tokens = __webpack_require__(846608);
// EXTERNAL MODULE: ./src/hooks/useSelectChain.ts
var useSelectChain = __webpack_require__(969241);
// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/BaseQuoteFiatAmount.tsx
var BaseQuoteFiatAmount = __webpack_require__(695055);
// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/PoolOutOfSyncError.tsx
var PoolOutOfSyncError = __webpack_require__(249573);
// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/shared.tsx
var shared = __webpack_require__(981264);
// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/utils.tsx
var create_utils = __webpack_require__(847291);
// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
// EXTERNAL MODULE: ../../node_modules/react-redux/es/index.js + 21 modules
var react_redux_es = __webpack_require__(127201);
// EXTERNAL MODULE: ../../node_modules/react-router/dist/index.js
var dist = __webpack_require__(656894);
// EXTERNAL MODULE: ./src/state/sagas/liquidity/liquiditySaga.ts
var liquiditySaga = __webpack_require__(681651);
// EXTERNAL MODULE: ../../packages/ui/src/theme/iconSizes.ts
var iconSizes = __webpack_require__(72757);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/ConfirmSwapModal/ProgressIndicator.tsx
var ProgressIndicator = __webpack_require__(915782);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/CurrencyLogo/NetworkLogo.tsx
var NetworkLogo = __webpack_require__(357807);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/CurrencyLogo/TokenLogo.tsx
var TokenLogo = __webpack_require__(901976);
// EXTERNAL MODULE: ../../packages/uniswap/src/contexts/UniswapContext.tsx
var UniswapContext = __webpack_require__(973245);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/accounts/types.ts
var types = __webpack_require__(9431);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/types.ts
var chains_types = __webpack_require__(468799);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/language/LocalizationContext.tsx
var LocalizationContext = __webpack_require__(610889);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/transactions/liquidity/types.ts
var liquidity_types = __webpack_require__(376882);
// EXTERNAL MODULE: ./src/utils/formatNumbers.ts + 1 modules
var formatNumbers = __webpack_require__(518462);
// EXTERNAL MODULE: ../../packages/utilities/src/telemetry/trace/TraceContext.tsx
var TraceContext = __webpack_require__(672429);
// EXTERNAL MODULE: ../../node_modules/wagmi/dist/esm/hooks/useAccount.js + 1 modules
var hooks_useAccount = __webpack_require__(558082);
;// CONCATENATED MODULE: ./src/pages/Pool/Positions/create/CreatePositionModal.tsx


const _cn14 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap52 _alignItems-center ";
const _cn13 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _mr-t-space-pad1331704929 _ml-t-space-pad1331704929 ";
const _cn12 = "  is_Separator _display-flex _alignItems-stretch _flexDirection-column _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _borderTopColor-surface3 _borderRightColor-surface3 _borderBottomColor-surface3 _borderLeftColor-surface3 _flexShrink-1 _borderTopWidth-0px _borderRightWidth-0px _borderBottomWidth-1px _borderLeftWidth-0px _flexGrow-1 _height-0px _maxHeight-0px _mr-t-space-pad1331704929 _ml-t-space-pad1331704929 _borderBottomStyle-solid _borderTopStyle-solid _borderLeftStyle-solid _borderRightStyle-solid ";
const _cn11 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap52 ";
const _cn10 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-space-betwe3241 ";
const _cn1 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-spa1360334080 _pb-t-space-spa94665593 _mt-t-space-spa1360334018 ";
const _cn0 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-spa1360334080 _mt-t-space-spa1360334018 ";
const _cn9 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-1 _flexDirection-column _flexGrow-1 _gap-t-space-gap52 ";
const _cn8 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row ";
const _cn7 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-2px _alignItems-center ";
const _cn6 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap56 ";
const CreatePositionModal_cn5 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column ";
const CreatePositionModal_cn4 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _justifyContent-space-betwe3241 ";
const CreatePositionModal_cn3 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _pt-t-space-spa1360334080 _pb-t-space-spa1360334080 _gap-t-space-spa1360334080 _mt-t-space-spa1360334076 ";
const CreatePositionModal_cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _pr-t-space-spa1360334080 _pl-t-space-spa1360334080 ";
const CreatePositionModal_cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _pr-t-space-spa94665593 _pl-t-space-spa94665593 _pt-t-space-spa1360334080 _pb-t-space-spa94665593 _gap-t-space-spa1360334047 ";






































function CreatePositionModal({ isOpen, onClose }) {
    var _currencyAmounts_TOKEN0, _currencyAmounts, _currencyAmounts_TOKEN1, _currencyAmounts1, _currencyAmounts2, _currencyAmounts3, _currencyAmountsUSDValue, _currencyAmountsUSDValue1, _currencyAmounts_TOKEN0_currency, _currencyAmounts_TOKEN01, _currencyAmounts4, _currencyAmounts_TOKEN1_currency, _currencyAmounts_TOKEN11, _currencyAmounts5, _currencyAmounts_TOKEN02, _currencyAmounts6, _currencyAmounts_TOKEN12, _currencyAmounts7, _quoteCurrency, _baseCurrency, _quoteCurrency1, _baseCurrency1, _derivedPriceRangeInfo_price, _updatedFormattedAmounts, _currencyAmounts_TOKEN03, _currencyAmounts8, _updatedUSDAmounts, _currencyAmounts_TOKEN0_currency1, _currencyAmounts_TOKEN04, _currencyAmounts9, _currencyAmounts_TOKEN0_currency2, _currencyAmounts_TOKEN05, _currencyAmounts10, _currencyAmounts_TOKEN0_currency3, _currencyAmounts_TOKEN06, _currencyAmounts11, _token0CurrencyInfo, _updatedFormattedAmounts1, _currencyAmounts_TOKEN13, _currencyAmounts12, _updatedUSDAmounts1, _currencyAmounts_TOKEN1_currency1, _currencyAmounts_TOKEN14, _currencyAmounts13, _currencyAmounts_TOKEN1_currency2, _currencyAmounts_TOKEN15, _currencyAmounts14, _currencyAmounts_TOKEN1_currency3, _currencyAmounts_TOKEN16, _currencyAmounts15, _token1CurrencyInfo;
    const { positionState: { fee, hook }, derivedPositionInfo, currentTransactionStep, setCurrentTransactionStep } = (0,CreatePositionContext/* useCreatePositionContext */.kU)();
    const { derivedPriceRangeInfo, priceRangeState: { priceInverted } } = (0,CreatePositionContext/* usePriceRangeContext */.$s)();
    const { derivedDepositInfo, depositState: { exactField } } = (0,CreatePositionContext/* useDepositContext */.EY)();
    const { t } = (0,es.useTranslation)();
    const { currencies, protocolVersion, creatingPoolOrPair } = derivedPositionInfo;
    const { formattedAmounts, currencyAmounts, currencyAmountsUSDValue } = derivedDepositInfo;
    const token0CurrencyInfo = (0,Tokens/* useCurrencyInfo */.J3)((_currencyAmounts = currencyAmounts) === null || _currencyAmounts === void 0 ? void 0 : (_currencyAmounts_TOKEN0 = _currencyAmounts.TOKEN0) === null || _currencyAmounts_TOKEN0 === void 0 ? void 0 : _currencyAmounts_TOKEN0.currency);
    const token1CurrencyInfo = (0,Tokens/* useCurrencyInfo */.J3)((_currencyAmounts1 = currencyAmounts) === null || _currencyAmounts1 === void 0 ? void 0 : (_currencyAmounts_TOKEN1 = _currencyAmounts1.TOKEN1) === null || _currencyAmounts_TOKEN1 === void 0 ? void 0 : _currencyAmounts_TOKEN1.currency);
    const { formatNumberOrString, formatCurrencyAmount } = (0,LocalizationContext.useLocalizationContext)();
    const [baseCurrency, quoteCurrency] = (0,create_utils/* getInvertedTuple */.$2)(currencies, priceInverted);
    const { formattedPrices } = (0,react.useMemo)(()=>{
        return (0,shared/* formatPrices */.eQ)(derivedPriceRangeInfo, formatNumberOrString);
    }, [
        formatNumberOrString,
        derivedPriceRangeInfo
    ]);
    const versionLabel = (0,utils/* getProtocolVersionLabel */.uR)(protocolVersion);
    const [steps, setSteps] = (0,react.useState)([]);
    const dispatch = (0,react_redux_es.useDispatch)();
    const { txInfo, gasFeeEstimateUSD, error, refetch, dependentAmount } = (0,CreatePositionContext/* useCreateTxContext */.RN)();
    const account = (0,UniswapContext.useAccountMeta)();
    const selectChain = (0,useSelectChain/* default */.Z)();
    const connectedAccount = (0,hooks_useAccount/* useAccount */.m)();
    const startChainId = connectedAccount.chainId;
    const navigate = (0,dist/* useNavigate */.s0)();
    const trace = (0,TraceContext.useTrace)();
    const onSuccess = (0,react.useCallback)(()=>{
        setSteps([]);
        setCurrentTransactionStep(void 0);
        onClose();
        navigate("/positions");
    }, [
        setCurrentTransactionStep,
        onClose,
        navigate
    ]);
    const liquidityRangeChartProps = (0,react.useMemo)(()=>{
        const sdkCurrencies = {
            [position/* PositionField */.R.TOKEN0]: (0,create_utils/* getCurrencyWithWrap */.EE)(currencies[0], derivedPositionInfo.protocolVersion),
            [position/* PositionField */.R.TOKEN1]: (0,create_utils/* getCurrencyWithWrap */.EE)(currencies[1], derivedPositionInfo.protocolVersion)
        };
        if (derivedPositionInfo.protocolVersion === types_pb/* ProtocolVersion */.Qe.V2 || derivedPriceRangeInfo.protocolVersion === types_pb/* ProtocolVersion */.Qe.V2) {
            return (0,LiquidityPositionRangeChart/* getLiquidityRangeChartProps */.uh)({
                protocolVersion: types_pb/* ProtocolVersion */.Qe.V2,
                sdkCurrencies,
                priceInverted,
                poolOrPair: derivedPositionInfo.protocolVersion === types_pb/* ProtocolVersion */.Qe.V2 ? derivedPositionInfo.pair : void 0,
                ticks: [
                    void 0,
                    void 0
                ],
                pricesAtTicks: [
                    void 0,
                    void 0
                ]
            });
        }
        return (0,LiquidityPositionRangeChart/* getLiquidityRangeChartProps */.uh)({
            protocolVersion: derivedPriceRangeInfo.protocolVersion,
            sdkCurrencies,
            priceInverted,
            poolOrPair: derivedPositionInfo.protocolVersion === types_pb/* ProtocolVersion */.Qe.V3 || derivedPositionInfo.protocolVersion === types_pb/* ProtocolVersion */.Qe.V4 ? derivedPositionInfo.pool : void 0,
            ticks: derivedPriceRangeInfo.ticks,
            pricesAtTicks: derivedPriceRangeInfo.pricesAtTicks
        });
    }, [
        currencies,
        derivedPositionInfo,
        derivedPriceRangeInfo,
        priceInverted
    ]);
    const handleCreate = (0,react.useCallback)(()=>{
        var _account, _currencyAmounts, _currencyAmounts1, _currencyAmountsUSDValue, _currencyAmountsUSDValue1, _currencyAmounts_TOKEN0_quotient, _currencyAmounts_TOKEN1_quotient;
        const isValidTx = (0,liquidity_types.isValidLiquidityTxContext)(txInfo);
        if (!account || ((_account = account) === null || _account === void 0 ? void 0 : _account.type) !== types.AccountType.SignerMnemonic || !isValidTx || !((_currencyAmounts = currencyAmounts) === null || _currencyAmounts === void 0 ? void 0 : _currencyAmounts.TOKEN0) || !((_currencyAmounts1 = currencyAmounts) === null || _currencyAmounts1 === void 0 ? void 0 : _currencyAmounts1.TOKEN1)) {
            return;
        }
        dispatch(liquiditySaga/* liquiditySaga */.h.actions.trigger({
            selectChain,
            startChainId,
            account,
            liquidityTxContext: txInfo,
            setCurrentStep: setCurrentTransactionStep,
            setSteps,
            onSuccess,
            onFailure: ()=>{
                setCurrentTransactionStep(void 0);
            },
            analytics: {
                ...(0,analytics/* getLPBaseAnalyticsProperties */.l)({
                    trace,
                    version: protocolVersion,
                    fee: fee.feeAmount,
                    currency0: currencyAmounts.TOKEN0.currency,
                    currency1: currencyAmounts.TOKEN1.currency,
                    currency0AmountUsd: (_currencyAmountsUSDValue = currencyAmountsUSDValue) === null || _currencyAmountsUSDValue === void 0 ? void 0 : _currencyAmountsUSDValue.TOKEN0,
                    currency1AmountUsd: (_currencyAmountsUSDValue1 = currencyAmountsUSDValue) === null || _currencyAmountsUSDValue1 === void 0 ? void 0 : _currencyAmountsUSDValue1.TOKEN1,
                    poolId: (0,create_utils/* getPoolIdOrAddressFromCreatePositionInfo */.cd)(derivedPositionInfo)
                }),
                expectedAmountBaseRaw: ((_currencyAmounts_TOKEN0_quotient = currencyAmounts.TOKEN0.quotient) === null || _currencyAmounts_TOKEN0_quotient === void 0 ? void 0 : _currencyAmounts_TOKEN0_quotient.toString()) ?? "0",
                expectedAmountQuoteRaw: ((_currencyAmounts_TOKEN1_quotient = currencyAmounts.TOKEN1.quotient) === null || _currencyAmounts_TOKEN1_quotient === void 0 ? void 0 : _currencyAmounts_TOKEN1_quotient.toString()) ?? "0",
                createPool: creatingPoolOrPair,
                createPosition: true
            }
        }));
    }, [
        txInfo,
        account,
        (_currencyAmounts2 = currencyAmounts) === null || _currencyAmounts2 === void 0 ? void 0 : _currencyAmounts2.TOKEN0,
        (_currencyAmounts3 = currencyAmounts) === null || _currencyAmounts3 === void 0 ? void 0 : _currencyAmounts3.TOKEN1,
        dispatch,
        selectChain,
        startChainId,
        setCurrentTransactionStep,
        onSuccess,
        trace,
        protocolVersion,
        fee.feeAmount,
        (_currencyAmountsUSDValue = currencyAmountsUSDValue) === null || _currencyAmountsUSDValue === void 0 ? void 0 : _currencyAmountsUSDValue.TOKEN0,
        (_currencyAmountsUSDValue1 = currencyAmountsUSDValue) === null || _currencyAmountsUSDValue1 === void 0 ? void 0 : _currencyAmountsUSDValue1.TOKEN1,
        derivedPositionInfo,
        creatingPoolOrPair
    ]);
    const [token0, token1] = currencies;
    const { updatedFormattedAmounts, updatedUSDAmounts } = (0,useDependentAmountFallback/* useUpdatedAmountsFromDependentAmount */.sV)({
        token0,
        token1,
        dependentAmount,
        exactField,
        currencyAmounts,
        currencyAmountsUSDValue,
        formattedAmounts,
        deposit0Disabled: derivedPriceRangeInfo.deposit0Disabled,
        deposit1Disabled: derivedPriceRangeInfo.deposit1Disabled
    });
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Modal_web.Modal, {
        name: events.ModalName.CreatePosition,
        padding: "$none",
        onClose: onClose,
        isDismissible: true,
        isModalOpen: isOpen,
        children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
            className: CreatePositionModal_cn,
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                    className: CreatePositionModal_cn2,
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(GetHelpHeader/* GetHelpHeader */.f, {
                            title: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "subheading2",
                                color: "$neutral2",
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                    i18nKey: "position.create.modal.header"
                                })
                            }),
                            closeModal: ()=>onClose()
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                            className: CreatePositionModal_cn3,
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                    className: CreatePositionModal_cn4,
                                    children: [
                                        /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                            className: CreatePositionModal_cn5,
                                            children: [
                                                /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                                    className: _cn6,
                                                    children: [
                                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                            variant: "heading3",
                                                            children: (_currencyAmounts4 = currencyAmounts) === null || _currencyAmounts4 === void 0 ? void 0 : (_currencyAmounts_TOKEN01 = _currencyAmounts4.TOKEN0) === null || _currencyAmounts_TOKEN01 === void 0 ? void 0 : (_currencyAmounts_TOKEN0_currency = _currencyAmounts_TOKEN01.currency) === null || _currencyAmounts_TOKEN0_currency === void 0 ? void 0 : _currencyAmounts_TOKEN0_currency.symbol
                                                        }),
                                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                            variant: "heading3",
                                                            children: "/"
                                                        }),
                                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                            variant: "heading3",
                                                            children: (_currencyAmounts5 = currencyAmounts) === null || _currencyAmounts5 === void 0 ? void 0 : (_currencyAmounts_TOKEN11 = _currencyAmounts5.TOKEN1) === null || _currencyAmounts_TOKEN11 === void 0 ? void 0 : (_currencyAmounts_TOKEN1_currency = _currencyAmounts_TOKEN11.currency) === null || _currencyAmounts_TOKEN1_currency === void 0 ? void 0 : _currencyAmounts_TOKEN1_currency.symbol
                                                        })
                                                    ]
                                                }),
                                                /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                                    className: _cn7,
                                                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(LiquidityPositionInfoBadges/* LiquidityPositionInfoBadges */.x, {
                                                        size: "small",
                                                        versionLabel: versionLabel,
                                                        v4hook: hook,
                                                        feeTier: fee.feeAmount
                                                    })
                                                })
                                            ]
                                        }),
                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(DoubleLogo/* DoubleCurrencyLogo */.g, {
                                            currencies: [
                                                (_currencyAmounts6 = currencyAmounts) === null || _currencyAmounts6 === void 0 ? void 0 : (_currencyAmounts_TOKEN02 = _currencyAmounts6.TOKEN0) === null || _currencyAmounts_TOKEN02 === void 0 ? void 0 : _currencyAmounts_TOKEN02.currency,
                                                (_currencyAmounts7 = currencyAmounts) === null || _currencyAmounts7 === void 0 ? void 0 : (_currencyAmounts_TOKEN12 = _currencyAmounts7.TOKEN1) === null || _currencyAmounts_TOKEN12 === void 0 ? void 0 : _currencyAmounts_TOKEN12.currency
                                            ],
                                            size: iconSizes/* iconSizes */._.icon36
                                        })
                                    ]
                                }),
                                (protocolVersion === types_pb/* ProtocolVersion */.Qe.V3 || protocolVersion === types_pb/* ProtocolVersion */.Qe.V4) && /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
                                    children: [
                                        !creatingPoolOrPair && !!liquidityRangeChartProps && /*#__PURE__*/ (0,jsx_runtime.jsx)(LiquidityPositionRangeChart/* WrappedLiquidityPositionRangeChart */.L3, {
                                            width: "100%",
                                            ...liquidityRangeChartProps
                                        }),
                                        /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                            className: _cn8,
                                            children: [
                                                /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                                    className: _cn9,
                                                    children: [
                                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                            variant: "body3",
                                                            color: "$neutral2",
                                                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                                                i18nKey: "common.min"
                                                            })
                                                        }),
                                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                            variant: "body3",
                                                            children: `${formattedPrices[0]} ${((_quoteCurrency = quoteCurrency) === null || _quoteCurrency === void 0 ? void 0 : _quoteCurrency.symbol) + "/" + ((_baseCurrency = baseCurrency) === null || _baseCurrency === void 0 ? void 0 : _baseCurrency.symbol)}`
                                                        })
                                                    ]
                                                }),
                                                /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                                    className: _cn9,
                                                    children: [
                                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                            variant: "body3",
                                                            color: "$neutral2",
                                                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                                                i18nKey: "common.max"
                                                            })
                                                        }),
                                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                            variant: "body3",
                                                            children: `${formattedPrices[1]} ${((_quoteCurrency1 = quoteCurrency) === null || _quoteCurrency1 === void 0 ? void 0 : _quoteCurrency1.symbol) + "/" + ((_baseCurrency1 = baseCurrency) === null || _baseCurrency1 === void 0 ? void 0 : _baseCurrency1.symbol)}`
                                                        })
                                                    ]
                                                })
                                            ]
                                        })
                                    ]
                                })
                            ]
                        }),
                        creatingPoolOrPair && /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                            className: _cn0,
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                    variant: "body3",
                                    color: "$neutral2",
                                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                        i18nKey: "position.initialPrice"
                                    })
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(BaseQuoteFiatAmount/* BaseQuoteFiatAmount */.V, {
                                    variant: "body1",
                                    price: derivedPriceRangeInfo.invertPrice ? (_derivedPriceRangeInfo_price = derivedPriceRangeInfo.price) === null || _derivedPriceRangeInfo_price === void 0 ? void 0 : _derivedPriceRangeInfo_price.invert() : derivedPriceRangeInfo.price,
                                    base: baseCurrency,
                                    quote: quoteCurrency
                                })
                            ]
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                            className: _cn1,
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                    variant: "body3",
                                    color: "$neutral2",
                                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                        i18nKey: "common.depositing"
                                    })
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                    className: _cn10,
                                    children: [
                                        /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                            className: _cn11,
                                            children: [
                                                /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                                    className: _cn6,
                                                    children: [
                                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                            variant: "body1",
                                                            children: (_updatedFormattedAmounts = updatedFormattedAmounts) === null || _updatedFormattedAmounts === void 0 ? void 0 : _updatedFormattedAmounts.TOKEN0
                                                        }),
                                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                            variant: "body1",
                                                            children: (_currencyAmounts8 = currencyAmounts) === null || _currencyAmounts8 === void 0 ? void 0 : (_currencyAmounts_TOKEN03 = _currencyAmounts8.TOKEN0) === null || _currencyAmounts_TOKEN03 === void 0 ? void 0 : _currencyAmounts_TOKEN03.currency.symbol
                                                        })
                                                    ]
                                                }),
                                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                    variant: "body3",
                                                    color: "$neutral2",
                                                    children: formatCurrencyAmount({
                                                        value: (_updatedUSDAmounts = updatedUSDAmounts) === null || _updatedUSDAmounts === void 0 ? void 0 : _updatedUSDAmounts.TOKEN0,
                                                        type: formatNumbers/* NumberType */.sw.FiatTokenPrice
                                                    })
                                                })
                                            ]
                                        }),
                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(TokenLogo.TokenLogo, {
                                            size: iconSizes/* iconSizes */._.icon36,
                                            chainId: (_currencyAmounts9 = currencyAmounts) === null || _currencyAmounts9 === void 0 ? void 0 : (_currencyAmounts_TOKEN04 = _currencyAmounts9.TOKEN0) === null || _currencyAmounts_TOKEN04 === void 0 ? void 0 : (_currencyAmounts_TOKEN0_currency1 = _currencyAmounts_TOKEN04.currency) === null || _currencyAmounts_TOKEN0_currency1 === void 0 ? void 0 : _currencyAmounts_TOKEN0_currency1.chainId,
                                            name: (_currencyAmounts10 = currencyAmounts) === null || _currencyAmounts10 === void 0 ? void 0 : (_currencyAmounts_TOKEN05 = _currencyAmounts10.TOKEN0) === null || _currencyAmounts_TOKEN05 === void 0 ? void 0 : (_currencyAmounts_TOKEN0_currency2 = _currencyAmounts_TOKEN05.currency) === null || _currencyAmounts_TOKEN0_currency2 === void 0 ? void 0 : _currencyAmounts_TOKEN0_currency2.name,
                                            symbol: (_currencyAmounts11 = currencyAmounts) === null || _currencyAmounts11 === void 0 ? void 0 : (_currencyAmounts_TOKEN06 = _currencyAmounts11.TOKEN0) === null || _currencyAmounts_TOKEN06 === void 0 ? void 0 : (_currencyAmounts_TOKEN0_currency3 = _currencyAmounts_TOKEN06.currency) === null || _currencyAmounts_TOKEN0_currency3 === void 0 ? void 0 : _currencyAmounts_TOKEN0_currency3.symbol,
                                            url: (_token0CurrencyInfo = token0CurrencyInfo) === null || _token0CurrencyInfo === void 0 ? void 0 : _token0CurrencyInfo.logoUrl
                                        })
                                    ]
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                    className: _cn10,
                                    children: [
                                        /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                            className: _cn11,
                                            children: [
                                                /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                                    className: _cn6,
                                                    children: [
                                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                            variant: "body1",
                                                            children: (_updatedFormattedAmounts1 = updatedFormattedAmounts) === null || _updatedFormattedAmounts1 === void 0 ? void 0 : _updatedFormattedAmounts1.TOKEN1
                                                        }),
                                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                            variant: "body1",
                                                            children: (_currencyAmounts12 = currencyAmounts) === null || _currencyAmounts12 === void 0 ? void 0 : (_currencyAmounts_TOKEN13 = _currencyAmounts12.TOKEN1) === null || _currencyAmounts_TOKEN13 === void 0 ? void 0 : _currencyAmounts_TOKEN13.currency.symbol
                                                        })
                                                    ]
                                                }),
                                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                    variant: "body3",
                                                    color: "$neutral2",
                                                    children: formatCurrencyAmount({
                                                        value: (_updatedUSDAmounts1 = updatedUSDAmounts) === null || _updatedUSDAmounts1 === void 0 ? void 0 : _updatedUSDAmounts1.TOKEN1,
                                                        type: formatNumbers/* NumberType */.sw.FiatTokenPrice
                                                    })
                                                })
                                            ]
                                        }),
                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(TokenLogo.TokenLogo, {
                                            size: iconSizes/* iconSizes */._.icon36,
                                            chainId: (_currencyAmounts13 = currencyAmounts) === null || _currencyAmounts13 === void 0 ? void 0 : (_currencyAmounts_TOKEN14 = _currencyAmounts13.TOKEN1) === null || _currencyAmounts_TOKEN14 === void 0 ? void 0 : (_currencyAmounts_TOKEN1_currency1 = _currencyAmounts_TOKEN14.currency) === null || _currencyAmounts_TOKEN1_currency1 === void 0 ? void 0 : _currencyAmounts_TOKEN1_currency1.chainId,
                                            name: (_currencyAmounts14 = currencyAmounts) === null || _currencyAmounts14 === void 0 ? void 0 : (_currencyAmounts_TOKEN15 = _currencyAmounts14.TOKEN1) === null || _currencyAmounts_TOKEN15 === void 0 ? void 0 : (_currencyAmounts_TOKEN1_currency2 = _currencyAmounts_TOKEN15.currency) === null || _currencyAmounts_TOKEN1_currency2 === void 0 ? void 0 : _currencyAmounts_TOKEN1_currency2.name,
                                            symbol: (_currencyAmounts15 = currencyAmounts) === null || _currencyAmounts15 === void 0 ? void 0 : (_currencyAmounts_TOKEN16 = _currencyAmounts15.TOKEN1) === null || _currencyAmounts_TOKEN16 === void 0 ? void 0 : (_currencyAmounts_TOKEN1_currency3 = _currencyAmounts_TOKEN16.currency) === null || _currencyAmounts_TOKEN1_currency3 === void 0 ? void 0 : _currencyAmounts_TOKEN1_currency3.symbol,
                                            url: (_token1CurrencyInfo = token1CurrencyInfo) === null || _token1CurrencyInfo === void 0 ? void 0 : _token1CurrencyInfo.logoUrl
                                        })
                                    ]
                                })
                            ]
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(ErrorCallout/* ErrorCallout */.p, {
                            errorMessage: error,
                            onPress: refetch
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(PoolOutOfSyncError/* PoolOutOfSyncError */.F, {})
                    ]
                }),
                currentTransactionStep && steps.length > 1 ? /*#__PURE__*/ (0,jsx_runtime.jsx)(ProgressIndicator.ProgressIndicator, {
                    steps: steps,
                    currentStep: currentTransactionStep
                }) : /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                            className: _cn12
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                            className: _cn13,
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(DetailLineItem/* DetailLineItem */.O, {
                                LineItem: {
                                    Label: ()=>/*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                            variant: "body3",
                                            color: "$neutral2",
                                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                                i18nKey: "common.networkCost"
                                            })
                                        }),
                                    Value: ()=>{
                                        var _baseCurrency;
                                        return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                            className: _cn14,
                                            children: [
                                                /*#__PURE__*/ (0,jsx_runtime.jsx)(NetworkLogo.NetworkLogo, {
                                                    chainId: ((_baseCurrency = baseCurrency) === null || _baseCurrency === void 0 ? void 0 : _baseCurrency.chainId) || chains_types.UniverseChainId.Mainnet,
                                                    size: iconSizes/* iconSizes */._.icon16,
                                                    shape: "square"
                                                }),
                                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                    variant: "body3",
                                                    children: formatCurrencyAmount({
                                                        value: gasFeeEstimateUSD,
                                                        type: formatNumbers/* NumberType */.sw.FiatGasPrice
                                                    })
                                                })
                                            ]
                                        });
                                    }
                                }
                            })
                        }),
                        currentTransactionStep ? /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                            size: "large",
                            variant: "branded",
                            loading: true,
                            fill: false,
                            children: t("common.confirmWallet")
                        }, "create-position-confirm") : /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                            size: "large",
                            variant: "branded",
                            onPress: handleCreate,
                            isDisabled: !(0,liquidity_types.isValidLiquidityTxContext)(txInfo),
                            fill: false,
                            children: t("common.button.create")
                        })
                    ]
                })
            ]
        })
    });
}
__webpack_require__(854276);

// EXTERNAL MODULE: ../../packages/uniswap/src/components/modals/WarningModal/types.ts
var WarningModal_types = __webpack_require__(601371);
// EXTERNAL MODULE: ../../packages/uniswap/src/test/fixtures/testIDs.ts
var testIDs = __webpack_require__(481159);
;// CONCATENATED MODULE: ./src/pages/Pool/Positions/create/Deposit.tsx


const Deposit_cn3 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row ";
const Deposit_cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-spa94665589 ";
const Deposit_cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-32px ";














const DepositStep = ()=>{
    var _priceDifference, _txInfo, _txInfo1, _currencyAmounts, _priceDifference1;
    const { derivedPositionInfo: { currencies } } = (0,CreatePositionContext/* useCreatePositionContext */.kU)();
    const { t } = (0,es.useTranslation)();
    const account = (0,useAccount/* useAccount */.m)();
    const accountDrawer = (0,hooks/* useAccountDrawer */.Q)();
    const { derivedPriceRangeInfo } = (0,CreatePositionContext/* usePriceRangeContext */.$s)();
    const { depositState: { exactField }, setDepositState, derivedDepositInfo: { formattedAmounts, currencyAmounts, currencyAmountsUSDValue, currencyBalances, error: inputError } } = (0,CreatePositionContext/* useDepositContext */.EY)();
    const { txInfo, error: dataFetchingError, dependentAmount } = (0,CreatePositionContext/* useCreateTxContext */.RN)();
    const { deposit0Disabled, deposit1Disabled, priceDifference } = derivedPriceRangeInfo;
    const [isReviewModalOpen, setIsReviewModalOpen] = (0,react.useState)(false);
    const [isConfirmModalOpen, setIsConfirmModalOpen] = (0,react.useState)(false);
    const handleUserInput = (field, newValue)=>{
        setDepositState((prev)=>({
                exactField: field,
                exactAmounts: {
                    ...prev.exactAmounts,
                    [field]: newValue
                }
            }));
    };
    const handleOnSetMax = (field, amount)=>{
        setDepositState((prev)=>({
                exactField: field,
                exactAmounts: {
                    ...prev.exactAmounts,
                    [field]: amount
                }
            }));
    };
    const handleReview = (0,react.useCallback)(()=>{
        var _priceDifference;
        if (((_priceDifference = priceDifference) === null || _priceDifference === void 0 ? void 0 : _priceDifference.warning) === WarningModal_types.WarningSeverity.High) {
            setIsConfirmModalOpen(true);
            return;
        }
        setIsReviewModalOpen(true);
    }, [
        (_priceDifference = priceDifference) === null || _priceDifference === void 0 ? void 0 : _priceDifference.warning
    ]);
    const handleDepositButtonPress = (0,react.useCallback)(()=>{
        if (!account.isConnected) {
            accountDrawer.open();
            return;
        }
        handleReview();
    }, [
        account.isConnected,
        accountDrawer,
        handleReview
    ]);
    const [token0, token1] = currencies;
    const { updatedFormattedAmounts, updatedUSDAmounts, updatedDeposit0Disabled, updatedDeposit1Disabled } = (0,useDependentAmountFallback/* useUpdatedAmountsFromDependentAmount */.sV)({
        token0,
        token1,
        dependentAmount,
        exactField,
        currencyAmounts,
        currencyAmountsUSDValue,
        formattedAmounts,
        deposit0Disabled,
        deposit1Disabled
    });
    if (!token0 || !token1) {
        return null;
    }
    const disabled = account.isConnected && (!!inputError || !((_txInfo = txInfo) === null || _txInfo === void 0 ? void 0 : _txInfo.txRequest));
    const invalidRange = derivedPriceRangeInfo.protocolVersion !== types_pb/* ProtocolVersion */.Qe.V2 && derivedPriceRangeInfo.invalidRange;
    const requestLoading = Boolean(account.isConnected && !dataFetchingError && !inputError && !((_txInfo1 = txInfo) === null || _txInfo1 === void 0 ? void 0 : _txInfo1.txRequest) && ((_currencyAmounts = currencyAmounts) === null || _currencyAmounts === void 0 ? void 0 : _currencyAmounts.TOKEN0) && currencyAmounts.TOKEN1 && !invalidRange);
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
        children: [
            invalidRange ? null : /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                className: Deposit_cn,
                children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                    className: Deposit_cn2,
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                            variant: "subheading1",
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                i18nKey: "common.depositTokens"
                            })
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                            variant: "body3",
                            color: "$neutral2",
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                i18nKey: "position.deposit.description"
                            })
                        })
                    ]
                })
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(DepositInputForm/* DepositInputForm */.C, {
                autofocus: false,
                token0: token0,
                token1: token1,
                formattedAmounts: updatedFormattedAmounts,
                currencyAmounts: currencyAmounts,
                currencyAmountsUSDValue: updatedUSDAmounts,
                currencyBalances: currencyBalances,
                onUserInput: handleUserInput,
                onSetMax: handleOnSetMax,
                deposit0Disabled: updatedDeposit0Disabled,
                deposit1Disabled: updatedDeposit1Disabled,
                amount0Loading: requestLoading && exactField === position/* PositionField */.R.TOKEN1,
                amount1Loading: requestLoading && exactField === position/* PositionField */.R.TOKEN0
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                className: Deposit_cn3,
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                    size: "large",
                    variant: "branded",
                    emphasis: account.isConnected ? "primary" : "secondary",
                    onPress: handleDepositButtonPress,
                    isDisabled: disabled,
                    testID: testIDs.TestID.CreatePositionDepositButton,
                    loading: requestLoading,
                    children: inputError ? inputError : t("swap.button.review")
                })
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(CreatePositionModal, {
                isOpen: isReviewModalOpen,
                onClose: ()=>setIsReviewModalOpen(false)
            }),
            ((_priceDifference1 = priceDifference) === null || _priceDifference1 === void 0 ? void 0 : _priceDifference1.warning) === WarningModal_types.WarningSeverity.High && /*#__PURE__*/ (0,jsx_runtime.jsx)(ConfirmCreatePositionModal, {
                isOpen: isConfirmModalOpen,
                onClose: ()=>setIsConfirmModalOpen(false),
                onContinue: ()=>{
                    setIsConfirmModalOpen(false);
                    setIsReviewModalOpen(true);
                },
                priceDifference: priceDifference
            })
        ]
    });
};
__webpack_require__(87498);

// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/EditStep.tsx + 1 modules
var EditStep = __webpack_require__(15169);
// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/RangeSelectionStep.tsx + 67 modules
var RangeSelectionStep = __webpack_require__(574847);
// EXTERNAL MODULE: ../../node_modules/react-native-svg/lib/module/index.js + 14 modules
var lib_module = __webpack_require__(7182);
// EXTERNAL MODULE: ../../packages/ui/src/components/factories/createIcon.tsx + 1 modules
var createIcon = __webpack_require__(619695);
;// CONCATENATED MODULE: ../../packages/ui/src/components/icons/QuestionInCircle.tsx




const [QuestionInCircle, AnimatedQuestionInCircle] = (0,createIcon/* createIcon */.I)({
    name: "QuestionInCircle",
    getIcon: (props)=>/*#__PURE__*/ (0,jsx_runtime.jsxs)(lib_module/* Svg */.ny, {
            viewBox: "0 0 24 24",
            fill: "none",
            ...props,
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Path */.y$, {
                    d: "M12 22C17.5228 22 22 17.5228 22 12C22 6.47715 17.5228 2 12 2C6.47715 2 2 6.47715 2 12C2 17.5228 6.47715 22 12 22Z",
                    stroke: "currentColor",
                    strokeWidth: "1.5",
                    strokeLinecap: "round",
                    strokeLinejoin: "round"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Path */.y$, {
                    d: "M9.08997 9.00001C9.32507 8.33167 9.78912 7.76811 10.3999 7.40914C11.0107 7.05016 11.7289 6.91894 12.4271 7.03872C13.1254 7.15849 13.7588 7.52153 14.215 8.06353C14.6713 8.60554 14.921 9.29153 14.92 10C14.92 12 11.92 13 11.92 13",
                    stroke: "currentColor",
                    strokeWidth: "1.5",
                    strokeLinecap: "round",
                    strokeLinejoin: "round"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Path */.y$, {
                    d: "M12 17H12.01",
                    stroke: "currentColor",
                    strokeWidth: "1.5",
                    strokeLinecap: "round",
                    strokeLinejoin: "round"
                })
            ]
        })
});

// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/constants/index.ts
var constants = __webpack_require__(601743);
;// CONCATENATED MODULE: ./src/pages/Pool/Positions/create/ResetCreatePositionsFormModal.tsx


const ResetCreatePositionsFormModal_cn5 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-spa94665593 _width-10037 _mt-t-space-spa94665593 ";
const ResetCreatePositionsFormModal_cn4 = "  _display-flex _alignItems-center _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _justifyContent-center _rowGap-t-space-spa94665587 ";
const ResetCreatePositionsFormModal_cn3 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap1573 _backgroundColor-surface3 _borderTopLeftRadius-t-radius-ro291586453 _borderTopRightRadius-t-radius-ro291586453 _borderBottomRightRadius-t-radius-ro291586453 _borderBottomLeftRadius-t-radius-ro291586453 _pt-t-space-spa1360334080 _pr-t-space-spa1360334080 _pb-t-space-spa1360334080 _pl-t-space-spa1360334080 ";
const ResetCreatePositionsFormModal_cn2 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _alignItems-center _gap-t-space-spa1360334076 ";
const ResetCreatePositionsFormModal_cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-flex-end _alignItems-center _gap-t-space-spa94665593 _width-10037 ";






function ResetCreatePositionFormModal({ isOpen, onClose, onHandleReset }) {
    const { t } = (0,es.useTranslation)();
    const handleReset = ()=>{
        onHandleReset();
        onClose();
    };
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(Modal_web.Modal, {
        name: constants.ModalName.ResetCreatePositionsForm,
        onClose: onClose,
        isDismissible: true,
        gap: "$gap24",
        padding: "$padding16",
        isModalOpen: isOpen,
        maxWidth: 420,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                className: ResetCreatePositionsFormModal_cn,
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(GetHelpHeader/* GetHelpHeader */.f, {
                    closeModal: onClose
                })
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: ResetCreatePositionsFormModal_cn2,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                        className: ResetCreatePositionsFormModal_cn3,
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(QuestionInCircle, {
                            size: 20,
                            color: "$neutral1"
                        })
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: ResetCreatePositionsFormModal_cn4,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "subheading1",
                                children: t("common.areYouSure")
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "body2",
                                color: "$neutral2",
                                px: "$spacing8",
                                textAlign: "center",
                                children: t("position.resetDescription")
                            })
                        ]
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: ResetCreatePositionsFormModal_cn5,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                                size: "small",
                                emphasis: "secondary",
                                onPress: onClose,
                                children: t("common.button.cancel")
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                                size: "small",
                                onPress: handleReset,
                                children: t("common.button.reset")
                            })
                        ]
                    })
                ]
            })
        ]
    });
}
__webpack_require__(688753);

// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/SelectTokenStep.tsx + 6 modules
var SelectTokenStep = __webpack_require__(145084);
// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/hooks.tsx + 3 modules
var create_hooks = __webpack_require__(48657);
// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/hooks/useLPSlippageValues.ts
var useLPSlippageValues = __webpack_require__(81296);
// EXTERNAL MODULE: ./src/pages/Pool/Positions/create/types.ts
var create_types = __webpack_require__(92148);
// EXTERNAL MODULE: ../../node_modules/react-feather/dist/icons/chevron-right.js
var chevron_right = __webpack_require__(233900);
// EXTERNAL MODULE: ./src/state/multichain/MultichainContext.tsx
var MultichainContext = __webpack_require__(535682);
// EXTERNAL MODULE: ./src/state/multichain/useMultichainContext.tsx
var useMultichainContext = __webpack_require__(256896);
// EXTERNAL MODULE: ../../packages/ui/src/components/layout/Flex.tsx
var Flex = __webpack_require__(27026);
// EXTERNAL MODULE: ../../node_modules/@tamagui/web/dist/esm/styled.mjs + 2 modules
var styled = __webpack_require__(56250);
// EXTERNAL MODULE: ../../packages/ui/src/components/touchable/TouchableArea/TouchableArea.tsx + 4 modules
var TouchableArea = __webpack_require__(626520);
// EXTERNAL MODULE: ../../node_modules/@tamagui/web/dist/esm/hooks/useMedia.mjs
var useMedia = __webpack_require__(761321);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/RotateLeft.tsx
var RotateLeft = __webpack_require__(131800);
// EXTERNAL MODULE: ../../packages/ui/src/theme/heights.ts
var heights = __webpack_require__(241574);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/hooks/useEnabledChains.ts + 1 modules
var useEnabledChains = __webpack_require__(974077);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/Trace.tsx
var Trace = __webpack_require__(720720);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/transactions/components/settings/contexts/TransactionSettingsContext.tsx
var TransactionSettingsContext = __webpack_require__(896286);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/transactions/components/settings/slice.ts
var slice = __webpack_require__(681499);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/transactions/swap/form/header/SwapFormSettings/SwapFormSettings.tsx
var SwapFormSettings = __webpack_require__(924348);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/transactions/swap/form/header/SwapFormSettings/settingsConfigurations/deadline/Deadline/Deadline.web.tsx
var Deadline_web = __webpack_require__(90696);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/transactions/swap/form/header/SwapFormSettings/settingsConfigurations/slippage/Slippage/Slippage.web.tsx
var Slippage_web = __webpack_require__(219047);
// EXTERNAL MODULE: ../../packages/utilities/src/react/hooks.ts
var react_hooks = __webpack_require__(832047);
// EXTERNAL MODULE: ../../node_modules/@tamagui/helpers/dist/esm/index.mjs + 7 modules
var esm = __webpack_require__(54890);
;// CONCATENATED MODULE: ./src/pages/Pool/Positions/create/CreatePosition.tsx


const CreatePosition_cn9 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-spa1360334051 _justifyContent-space-betwe3241 _width-10037 ";
const CreatePosition_cn8 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignSelf-flex-end _alignItems-center _gap-t-space-gap1598 _width-10037 _justifyContent-space-betwe3241 _mr-auto _mb-t-space-spa1360334018  _flexDirection-_md_column _alignItems-_md_stretch";
const CreatePosition_cn7 = " _pr-t-space-gap56 _pl-t-space-gap56";
const CreatePosition_cn6 = " _pr-t-space-gap52 _pl-t-space-gap52";
const CreatePosition_cn5 = " _borderTopWidth-t-space-spa94665586 _borderRightWidth-t-space-spa94665586 _borderBottomWidth-t-space-spa94665586 _borderLeftWidth-t-space-spa94665586 _borderBottomStyle-solid _borderTopStyle-solid _borderLeftStyle-solid _borderRightStyle-solid";
const CreatePosition_cn4 = " _borderTopWidth-t-space-non101 _borderRightWidth-t-space-non101 _borderBottomWidth-t-space-non101 _borderLeftWidth-t-space-non101 _borderBottomStyle-solid _borderTopStyle-solid _borderLeftStyle-solid _borderRightStyle-solid";
const CreatePosition_cn3 = " _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _borderTopLeftRadius-t-radius-ro291586453 _borderTopRightRadius-t-radius-ro291586453 _borderBottomRightRadius-t-radius-ro291586453 _borderBottomLeftRadius-t-radius-ro291586453 _borderTopColor-surface3 _borderRightColor-surface3 _borderBottomColor-surface3 _borderLeftColor-surface3 _height-38px _alignItems-center _pt-t-space-spa94665587  ";
const CreatePosition_cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column ";
const CreatePosition_cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _pt-t-space-spa94665593 _pr-t-space-spa94665593 _pb-t-space-spa94665593 _pl-t-space-spa94665593 _borderTopLeftRadius-t-radius-ro840690002 _borderTopRightRadius-t-radius-ro840690002 _borderBottomRightRadius-t-radius-ro840690002 _borderBottomLeftRadius-t-radius-ro840690002 _backgroundColor-0hover-surface2 ";




































const WIDTH = {
    positionCard: 600,
    sidebar: 360
};
function CreatePositionInner() {
    const { positionState: { protocolVersion }, derivedPositionInfo: { creatingPoolOrPair }, step, setStep } = (0,CreatePositionContext/* useCreatePositionContext */.kU)();
    const v2Selected = protocolVersion === types_pb/* ProtocolVersion */.Qe.V2;
    const { error, refetch } = (0,CreatePositionContext/* useCreateTxContext */.RN)();
    const handleContinue = (0,react.useCallback)(()=>{
        if (v2Selected) {
            if (step === create_types/* PositionFlowStep */.bC.SELECT_TOKENS_AND_FEE_TIER && creatingPoolOrPair) {
                setStep(create_types/* PositionFlowStep */.bC.PRICE_RANGE);
            } else {
                setStep(create_types/* PositionFlowStep */.bC.DEPOSIT);
            }
        } else {
            setStep((prevStep)=>prevStep + 1);
        }
    }, [
        creatingPoolOrPair,
        setStep,
        step,
        v2Selected
    ]);
    if (step === create_types/* PositionFlowStep */.bC.SELECT_TOKENS_AND_FEE_TIER) {
        return /*#__PURE__*/ (0,jsx_runtime.jsx)(Trace["default"], {
            logImpression: true,
            section: events.SectionName.CreatePositionSelectTokensStep,
            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(SelectTokenStep/* SelectTokensStep */.H, {
                onContinue: handleContinue
            })
        });
    }
    if (step === create_types/* PositionFlowStep */.bC.PRICE_RANGE) {
        return /*#__PURE__*/ (0,jsx_runtime.jsxs)(Trace["default"], {
            logImpression: true,
            section: events.SectionName.CreatePositionPriceRangeStep,
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsx)(EditStep/* EditSelectTokensStep */.o, {}),
                /*#__PURE__*/ (0,jsx_runtime.jsxs)(shared/* Container */.W2, {
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(RangeSelectionStep/* SelectPriceRangeStep */.u, {}),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(DepositStep, {}),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(ErrorCallout/* ErrorCallout */.p, {
                            errorMessage: error,
                            onPress: refetch
                        })
                    ]
                })
            ]
        });
    }
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(Trace["default"], {
        logImpression: true,
        section: events.SectionName.CreatePositionDepositStep,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(EditStep/* EditSelectTokensStep */.o, {}),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(shared/* Container */.W2, {
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(DepositStep, {})
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(ErrorCallout/* ErrorCallout */.p, {
                errorMessage: error,
                onPress: refetch
            })
        ]
    });
}
const Sidebar = ()=>{
    const { t } = (0,es.useTranslation)();
    const { positionState: { protocolVersion }, derivedPositionInfo: { creatingPoolOrPair }, step, setStep } = (0,CreatePositionContext/* useCreatePositionContext */.kU)();
    const PoolProgressSteps = (0,react.useMemo)(()=>{
        const createStep = (label, stepEnum)=>({
                label,
                active: step === stepEnum,
                // This relies on the ordering of PositionFlowStep enum values matching the actual order in the form.
                onPress: stepEnum < step ? ()=>setStep(stepEnum) : void 0
            });
        if (protocolVersion === types_pb/* ProtocolVersion */.Qe.V2) {
            if (creatingPoolOrPair) {
                return [
                    createStep(t(`position.step.select`), create_types/* PositionFlowStep */.bC.SELECT_TOKENS_AND_FEE_TIER),
                    createStep(t("position.step.price"), create_types/* PositionFlowStep */.bC.PRICE_RANGE)
                ];
            }
            return [
                createStep(t("position.step.select"), create_types/* PositionFlowStep */.bC.SELECT_TOKENS_AND_FEE_TIER),
                createStep(t("position.step.deposit"), create_types/* PositionFlowStep */.bC.DEPOSIT)
            ];
        }
        return [
            createStep(t("position.step.select"), create_types/* PositionFlowStep */.bC.SELECT_TOKENS_AND_FEE_TIER),
            createStep(t("position.step.range"), create_types/* PositionFlowStep */.bC.PRICE_RANGE)
        ];
    }, [
        creatingPoolOrPair,
        protocolVersion,
        setStep,
        step,
        t
    ]);
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
        width: WIDTH.sidebar,
        alignSelf: "flex-start",
        "$platform-web": {
            position: "sticky",
            top: heights/* INTERFACE_NAV_HEIGHT */.d + 25
        },
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(PoolProgressIndicator/* PoolProgressIndicator */.y, {
            steps: PoolProgressSteps
        })
    });
};
const ResetButton = ({ onClickReset, isDisabled })=>{
    const { t } = (0,es.useTranslation)();
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
        size: "small",
        emphasis: "tertiary",
        onPress: onClickReset,
        isDisabled: isDisabled,
        icon: /*#__PURE__*/ (0,jsx_runtime.jsx)(RotateLeft/* RotateLeft */.C, {}),
        children: t("common.button.reset")
    });
};
const ToolbarContainer = (0,styled/* styled */.z)(Flex.Flex, {
    row: true,
    centered: true,
    gap: "$gap8",
    $md: {
        "$platform-web": {
            display: "grid",
            gridTemplateColumns: "1fr 1fr auto",
            gridColumnGap: "8px"
        }
    }
});
const Toolbar = ({ defaultInitialToken })=>{
    const navigate = (0,dist/* useNavigate */.s0)();
    const { t } = (0,es.useTranslation)();
    const { positionState, setPositionState, setStep, reset: resetCreatePositionState } = (0,CreatePositionContext/* useCreatePositionContext */.kU)();
    const { protocolVersion } = positionState;
    const { setPriceRangeState } = (0,CreatePositionContext/* usePriceRangeContext */.$s)();
    const { customSlippageTolerance } = (0,TransactionSettingsContext.useTransactionSettingsContext)();
    const [versionDropdownOpen, setVersionDropdownOpen] = (0,react.useState)(false);
    const [showResetModal, setShowResetModal] = (0,react.useState)(false);
    const { priceRangeState, reset: resetPriceRangeState } = (0,CreatePositionContext/* usePriceRangeContext */.$s)();
    const { depositState, reset: resetDepositState } = (0,CreatePositionContext/* useDepositContext */.EY)();
    const { reset: resetMultichainState } = (0,useMultichainContext/* useMultichainContext */.m)();
    const { isTestnetModeEnabled } = (0,useEnabledChains.useEnabledChains)();
    const prevIsTestnetModeEnabled = (0,react_hooks.usePrevious)(isTestnetModeEnabled) ?? false;
    const isFormUnchanged = (0,react.useMemo)(()=>{
        return positionState.currencyInputs.TOKEN0 === defaultInitialToken && !positionState.currencyInputs.TOKEN1 && positionState.fee === create_types/* DEFAULT_POSITION_STATE */.vF.fee && positionState.hook === create_types/* DEFAULT_POSITION_STATE */.vF.hook && priceRangeState.initialPrice === CreatePositionContext/* DEFAULT_PRICE_RANGE_STATE */.be.initialPrice && depositState === CreatePositionContext/* DEFAULT_DEPOSIT_STATE */.gr;
    }, [
        positionState.currencyInputs,
        positionState.fee,
        positionState.hook,
        priceRangeState,
        depositState,
        defaultInitialToken
    ]);
    const handleReset = (0,react.useCallback)(()=>{
        resetCreatePositionState();
        resetPriceRangeState();
        resetMultichainState();
        resetDepositState();
    }, [
        resetDepositState,
        resetCreatePositionState,
        resetMultichainState,
        resetPriceRangeState
    ]);
    (0,react.useEffect)(()=>{
        if (isTestnetModeEnabled !== prevIsTestnetModeEnabled) {
            handleReset();
        }
    }, [
        handleReset,
        isTestnetModeEnabled,
        prevIsTestnetModeEnabled
    ]);
    const handleVersionChange = (0,react.useCallback)((version)=>{
        const versionUrl = (0,utils/* getProtocolVersionLabel */.uR)(version);
        if (versionUrl) {
            navigate(`/positions/create/${versionUrl}`);
        }
        setPositionState((prevState)=>({
                ...create_types/* DEFAULT_POSITION_STATE */.vF,
                currencyInputs: prevState.currencyInputs,
                protocolVersion: version
            }));
        setPriceRangeState(CreatePositionContext/* DEFAULT_PRICE_RANGE_STATE */.be);
        setStep(create_types/* PositionFlowStep */.bC.SELECT_TOKENS_AND_FEE_TIER);
        setVersionDropdownOpen(false);
    }, [
        setPositionState,
        setPriceRangeState,
        setStep,
        navigate,
        setVersionDropdownOpen
    ]);
    const versionOptions = (0,react.useMemo)(()=>[
            types_pb/* ProtocolVersion */.Qe.V4,
            types_pb/* ProtocolVersion */.Qe.V3,
            types_pb/* ProtocolVersion */.Qe.V2
        ].filter((version)=>version != protocolVersion).map((version)=>/*#__PURE__*/ (0,jsx_runtime.jsx)(TouchableArea.TouchableArea, {
                onPress: ()=>handleVersionChange(version),
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                    className: CreatePosition_cn,
                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                        variant: "body2",
                        children: t("position.new.protocol", {
                            protocol: (0,utils/* getProtocolVersionLabel */.uR)(version)
                        })
                    })
                })
            }, `version-${version}`)), [
        handleVersionChange,
        protocolVersion,
        t
    ]);
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
        className: CreatePosition_cn2,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(ResetCreatePositionFormModal, {
                isOpen: showResetModal,
                onClose: ()=>setShowResetModal(false),
                onHandleReset: handleReset
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsxs)(ToolbarContainer, {
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(ResetButton, {
                        onClickReset: ()=>setShowResetModal(true),
                        isDisabled: isFormUnchanged
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(DropdownSelector/* DropdownSelector */.u, {
                        containerStyle: {
                            width: "auto"
                        },
                        buttonStyle: {
                            py: "$spacing8",
                            px: "$spacing12"
                        },
                        dropdownStyle: {
                            width: 200,
                            borderRadius: "$rounded16"
                        },
                        menuLabel: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                            variant: "buttonLabel3",
                            lineHeight: "16px",
                            children: t("position.protocol", {
                                protocol: (0,utils/* getProtocolVersionLabel */.uR)(protocolVersion)
                            })
                        }),
                        isOpen: versionDropdownOpen,
                        toggleOpen: ()=>setVersionDropdownOpen(!versionDropdownOpen),
                        alignRight: true,
                        children: versionOptions
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                        className: (0,esm/* concatClassName */.Ej)("" + (CreatePosition_cn3 + (customSlippageTolerance ? CreatePosition_cn4 : CreatePosition_cn5) + (" " + (customSlippageTolerance ? CreatePosition_cn6 : CreatePosition_cn7)))),
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(SwapFormSettings.SwapFormSettings, {
                            position: "relative",
                            adjustRightAlignment: false,
                            adjustTopAlignment: false,
                            settings: [
                                Slippage_web.Slippage,
                                Deadline_web/* Deadline */.o
                            ],
                            iconColor: "$neutral1",
                            iconSize: "$icon.16"
                        })
                    })
                ]
            })
        ]
    });
};
function CreatePosition() {
    const media = (0,useMedia/* useMedia */.GS)();
    const { t } = (0,es.useTranslation)();
    const { protocolVersion } = (0,dist/* useParams */.UO)();
    const paramsProtocolVersion = (0,utils/* parseProtocolVersion */.$u)(protocolVersion);
    const autoSlippageTolerance = (0,useLPSlippageValues/* useLPSlippageValue */.F)(paramsProtocolVersion);
    const initialInputs = (0,create_hooks/* useInitialPoolInputs */.Ws)();
    const initialProtocolVersion = paramsProtocolVersion ?? types_pb/* ProtocolVersion */.Qe.V4;
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Trace["default"], {
        logImpression: true,
        page: events.InterfacePageNameLocal.CreatePosition,
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(MultichainContext/* MultichainContextProvider */.f, {
            initialChainId: initialInputs[position/* PositionField */.R.TOKEN0].chainId,
            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(TransactionSettingsContext.TransactionSettingsContextProvider, {
                autoSlippageTolerance: autoSlippageTolerance,
                settingKey: slice.TransactionSettingKey.LP,
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(ContextProviders/* CreatePositionContextProvider */.gv, {
                    initialState: {
                        currencyInputs: {
                            [position/* PositionField */.R.TOKEN0]: initialInputs[position/* PositionField */.R.TOKEN0],
                            [position/* PositionField */.R.TOKEN1]: initialInputs[position/* PositionField */.R.TOKEN1]
                        },
                        protocolVersion: initialProtocolVersion,
                        hook: initialInputs.hook
                    },
                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(ContextProviders/* PriceRangeContextProvider */.g_, {
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(ContextProviders/* DepositContextProvider */.MJ, {
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(ContextProviders/* CreateTxContextProvider */.PO, {
                                children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(Flex.Flex, {
                                    mt: "$spacing24",
                                    width: "100%",
                                    px: "$spacing40",
                                    maxWidth: WIDTH.positionCard + WIDTH.sidebar + 80,
                                    $xl: {
                                        px: "$spacing12",
                                        maxWidth: WIDTH.positionCard,
                                        mx: "auto"
                                    },
                                    children: [
                                        /*#__PURE__*/ (0,jsx_runtime.jsxs)(BreadcrumbNav/* BreadcrumbNavContainer */.zG, {
                                            "aria-label": "breadcrumb-nav",
                                            children: [
                                                /*#__PURE__*/ (0,jsx_runtime.jsxs)(BreadcrumbNav/* BreadcrumbNavLink */.yY, {
                                                    to: "/positions",
                                                    children: [
                                                        t("pool.positions.title"),
                                                        " ",
                                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(chevron_right/* default */.Z, {
                                                            size: 14
                                                        })
                                                    ]
                                                }),
                                                /*#__PURE__*/ (0,jsx_runtime.jsx)(BreadcrumbNav/* BreadcrumbNavLink */.yY, {
                                                    to: "/positions/create",
                                                    children: t("pool.newPosition.title")
                                                })
                                            ]
                                        }),
                                        /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                            className: CreatePosition_cn8,
                                            children: [
                                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                    variant: "heading2",
                                                    children: t("position.new")
                                                }),
                                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Toolbar, {
                                                    defaultInitialToken: initialInputs[position/* PositionField */.R.TOKEN0]
                                                })
                                            ]
                                        }),
                                        /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                            className: CreatePosition_cn9,
                                            children: [
                                                !media.xl && /*#__PURE__*/ (0,jsx_runtime.jsx)(Sidebar, {}),
                                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
                                                    gap: "$spacing24",
                                                    flex: 1,
                                                    maxWidth: WIDTH.positionCard,
                                                    mb: "$spacing28",
                                                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(CreatePositionInner, {})
                                                })
                                            ]
                                        })
                                    ]
                                })
                            })
                        })
                    })
                })
            })
        })
    });
}

__webpack_require__(982157);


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