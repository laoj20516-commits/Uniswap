"use strict";
(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[2067],{

/***/ 92755:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 75512:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 811825:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 137716:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   OY: () => (/* binding */ DarkGrayCard),
/* harmony export */   Pj: () => (/* binding */ BlueCard),
/* harmony export */   U2: () => (/* binding */ YellowCard),
/* harmony export */   ZP: () => (__WEBPACK_DEFAULT_EXPORT__),
/* harmony export */   hl: () => (/* binding */ LightCard),
/* harmony export */   nq: () => (/* binding */ OutlineCard)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(27026);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(98215);



const Card = ({ children, ...rest })=>{
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_1__.Flex, {
        width: "100%",
        borderRadius: "$rounded12",
        ...rest,
        children: children
    });
};
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = (Card);
const LightCard = ({ children, ...rest })=>{
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(Card, {
        backgroundColor: "$surface2",
        borderWidth: 1,
        borderColor: "$surface3",
        ...rest,
        children: children
    });
};
const DarkGrayCard = ({ children, ...rest })=>{
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(Card, {
        backgroundColor: "$surface3",
        ...rest,
        children: children
    });
};
const OutlineCard = ({ children, ...rest })=>{
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(Card, {
        backgroundColor: "$surface2",
        borderWidth: 1,
        borderColor: "$surface3",
        ...rest,
        children: children
    });
};
const YellowCard = ({ children, ...rest })=>{
    const colors = (0,ui_src__WEBPACK_IMPORTED_MODULE_2__.useSporeColors)();
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(Card, {
        backgroundColor: "rgba(243, 132, 30, 0.05)",
        ...rest,
        "$platform-web": {
            color: colors.statusWarning.val,
            ...rest["$platform-web"]
        },
        children: children
    });
};
const BlueCard = ({ children, ...rest })=>{
    const colors = (0,ui_src__WEBPACK_IMPORTED_MODULE_2__.useSporeColors)();
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(Card, {
        backgroundColor: "$accent2",
        ...rest,
        "$platform-web": {
            color: colors.accent1.val,
            ...rest["$platform-web"]
        },
        children: children
    });
};


/***/ }),

/***/ 416344:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   A: () => (/* binding */ V2Unsupported)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var components_deprecated_Column__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(675941);
/* harmony import */ var lib_styled_components__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(893636);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(439891);
/* harmony import */ var theme_components__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(760733);






const TextWrapper = lib_styled_components__WEBPACK_IMPORTED_MODULE_2__/* ["default"] */ .ZP.div`
  border: 1px solid ${({ theme })=>theme.neutral3};
  padding: 16px 12px;
  border-radius: 12px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
`;
function V2Unsupported() {
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_deprecated_Column__WEBPACK_IMPORTED_MODULE_3__/* .AutoColumn */ .Tz, {
        gap: "lg",
        justify: "center",
        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_deprecated_Column__WEBPACK_IMPORTED_MODULE_3__/* .AutoColumn */ .Tz, {
            gap: "md",
            style: {
                width: "100%"
            },
            children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(TextWrapper, {
                children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(theme_components__WEBPACK_IMPORTED_MODULE_4__/* .ThemedText */ .T.BodySecondary, {
                    color: "neutral2",
                    textAlign: "center",
                    children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_1__.Trans, {
                        i18nKey: "v2.notAvailable"
                    })
                })
            })
        })
    });
}


/***/ }),

/***/ 674304:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {


// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  SS: () => (/* binding */ Break),
  sq: () => (/* binding */ CardBGImage),
  MN: () => (/* binding */ CardBGImageSmaller),
  RF: () => (/* binding */ CardNoise),
  uO: () => (/* binding */ CardSection)
});

;// CONCATENATED MODULE: ./src/assets/images/big_unicorn.png
const big_unicorn_namespaceObject = __webpack_require__.p + "static/media/big_unicorn.595c49962d708abbaaec.png";
;// CONCATENATED MODULE: ./src/assets/images/noise.png
const noise_namespaceObject = __webpack_require__.p + "static/media/noise.3c7efafc83614205bd1a.png";
;// CONCATENATED MODULE: ./src/assets/images/xl_uni.png
const xl_uni_namespaceObject = __webpack_require__.p + "static/media/xl_uni.9c9e061bed67e15ad3c8.png";
// EXTERNAL MODULE: ./src/components/deprecated/Column.tsx
var Column = __webpack_require__(675941);
// EXTERNAL MODULE: ./src/lib/styled-components.ts
var styled_components = __webpack_require__(893636);
;// CONCATENATED MODULE: ./src/components/earn/styled.tsx






const CardBGImage = styled_components/* default */.ZP.span`
  background: url(${big_unicorn_namespaceObject});
  width: 1000px;
  height: 600px;
  position: absolute;
  border-radius: 12px;
  opacity: 0.4;
  top: -100px;
  left: -100px;
  transform: rotate(-15deg);
  user-select: none;
  ${({ desaturate })=>desaturate && `filter: saturate(0)`}
`;
const CardBGImageSmaller = styled_components/* default */.ZP.span`
  background: url(${xl_uni_namespaceObject});
  width: 1200px;
  height: 1200px;
  position: absolute;
  border-radius: 12px;
  top: -300px;
  left: -300px;
  opacity: 0.4;
  user-select: none;

  ${({ desaturate })=>desaturate && `filter: saturate(0)`}
`;
const CardNoise = styled_components/* default */.ZP.span`
  background: url(${noise_namespaceObject});
  background-size: cover;
  mix-blend-mode: overlay;
  border-radius: 12px;
  width: 100%;
  height: 100%;
  opacity: 0.15;
  position: absolute;
  top: 0;
  left: 0;
  user-select: none;
`;
const CardSection = (0,styled_components/* default */.ZP)((0,Column/* AutoColumn */.Tz))`
  padding: 1rem;
  z-index: 1;
  opacity: ${({ disabled })=>disabled && "0.4"};
`;
const Break = styled_components/* default */.ZP.div`
  width: 100%;
  background-color: rgba(255, 255, 255, 0.2);
  height: 1px;
`;


/***/ }),

/***/ 499384:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   E: () => (/* binding */ SUPPORTED_V2POOL_CHAIN_IDS),
/* harmony export */   G: () => (/* binding */ useNetworkSupportsV2)
/* harmony export */ });
/* harmony import */ var _uniswap_sdk_core__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(100760);
/* harmony import */ var hooks_useAccount__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(359352);



const SUPPORTED_V2POOL_CHAIN_IDS = Object.keys(_uniswap_sdk_core__WEBPACK_IMPORTED_MODULE_0__.V2_ROUTER_ADDRESSES).map((chainId)=>parseInt(chainId));
function useNetworkSupportsV2() {
    const { chainId } = (0,hooks_useAccount__WEBPACK_IMPORTED_MODULE_1__/* .useAccount */ .m)();
    return chainId && SUPPORTED_V2POOL_CHAIN_IDS.includes(chainId);
}


/***/ }),

/***/ 21421:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   A: () => (/* binding */ useTotalSupply)
/* harmony export */ });
/* harmony import */ var _uniswap_sdk_core__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(100760);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(566112);
/* harmony import */ var utils_wagmi__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(360665);
/* harmony import */ var viem__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(599192);
/* harmony import */ var wagmi__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(733178);






function useTotalSupply(token) {
    var _token, _token1;
    const address = ((_token = token) === null || _token === void 0 ? void 0 : _token.isToken) ? (0,utils_wagmi__WEBPACK_IMPORTED_MODULE_2__/* .assume0xAddress */ .c)(token.address) : void 0;
    const { data } = (0,wagmi__WEBPACK_IMPORTED_MODULE_3__/* .useReadContract */ .u)({
        address,
        chainId: (_token1 = token) === null || _token1 === void 0 ? void 0 : _token1.chainId,
        abi: viem__WEBPACK_IMPORTED_MODULE_4__/* .erc20Abi */ .Wo,
        functionName: "totalSupply"
    });
    return (0,react__WEBPACK_IMPORTED_MODULE_1__.useMemo)(()=>{
        var _token, _data;
        return ((_token = token) === null || _token === void 0 ? void 0 : _token.isToken) && data ? _uniswap_sdk_core__WEBPACK_IMPORTED_MODULE_0__.CurrencyAmount.fromRawAmount(token, (_data = data) === null || _data === void 0 ? void 0 : _data.toString()) : void 0;
    }, [
        token,
        data
    ]);
}


/***/ }),

/***/ 375106:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   e: () => (/* binding */ BodyWrapper)
/* harmony export */ });
/* harmony import */ var lib_styled_components__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(893636);
/* harmony import */ var ui_src_theme__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(473157);



const BodyWrapper = lib_styled_components__WEBPACK_IMPORTED_MODULE_0__/* ["default"] */ .ZP.main`
  position: relative;
  margin-top: ${({ $margin })=>$margin ?? "0px"};
  max-width: ${({ $maxWidth })=>$maxWidth ?? "420px"};
  width: 100%;
  background: ${({ theme })=>theme.surface1};
  border-radius: 16px;
  border: 1px solid ${({ theme })=>theme.surface3};
  margin-top: 1rem;
  margin-left: auto;
  margin-right: auto;
  z-index: ${ui_src_theme__WEBPACK_IMPORTED_MODULE_1__/* .zIndexes */ .U.default};
`;


/***/ }),

/***/ 431311:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

// ESM COMPAT FLAG
__webpack_require__.r(__webpack_exports__);

// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  "default": () => (/* binding */ MigrateV2)
});

// EXTERNAL MODULE: ../../node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(384250);
// EXTERNAL MODULE: ../../node_modules/@ethersproject/address/lib.esm/index.js + 2 modules
var lib_esm = __webpack_require__(153584);
// EXTERNAL MODULE: ../../node_modules/@ethersproject/solidity/lib.esm/index.js + 2 modules
var solidity_lib_esm = __webpack_require__(778045);
// EXTERNAL MODULE: ../../packages/sdk-core/src/index.ts
var src = __webpack_require__(100760);
// EXTERNAL MODULE: ./src/components/Card/cards.tsx
var cards = __webpack_require__(137716);
// EXTERNAL MODULE: ./src/components/Logo/DoubleLogo.tsx
var DoubleLogo = __webpack_require__(577837);
// EXTERNAL MODULE: ./src/components/earn/styled.tsx + 3 modules
var styled = __webpack_require__(674304);
// EXTERNAL MODULE: ./src/components/swap/styled.tsx
var swap_styled = __webpack_require__(883144);
// EXTERNAL MODULE: ./src/hooks/useColor.ts
var useColor = __webpack_require__(703470);
// EXTERNAL MODULE: ./node_modules/polished/dist/polished.es.js + 5 modules
var polished_es = __webpack_require__(580679);
// EXTERNAL MODULE: ../../node_modules/react-i18next/dist/es/index.js + 15 modules
var es = __webpack_require__(439891);
// EXTERNAL MODULE: ../../node_modules/react-router-dom/dist/index.js
var dist = __webpack_require__(679961);
// EXTERNAL MODULE: ../../node_modules/rebass/dist/index.esm.js
var index_esm = __webpack_require__(248993);
// EXTERNAL MODULE: ../../packages/ui/src/hooks/useSporeColors.ts
var useSporeColors = __webpack_require__(98215);
// EXTERNAL MODULE: ../../packages/ui/src/components/layout/Flex.tsx
var Flex = __webpack_require__(27026);
// EXTERNAL MODULE: ../../packages/ui/src/components/buttons/Button/Button.tsx
var Button = __webpack_require__(725563);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/badge/Badge.tsx
var Badge = __webpack_require__(557768);
// EXTERNAL MODULE: ./src/utils/unwrappedToken.ts
var unwrappedToken = __webpack_require__(477689);
;// CONCATENATED MODULE: ./src/components/PositionCard/Sushi.tsx


const _cn3 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-8px _alignItems-center ";
const _cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-space-betwe3241 ";
const _cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-md ";











function SushiPositionCard({ tokenA, tokenB, liquidityToken }) {
    const currency0 = (0,unwrappedToken/* unwrappedToken */.B)(tokenA);
    const currency1 = (0,unwrappedToken/* unwrappedToken */.B)(tokenB);
    const colors = (0,useSporeColors.useSporeColors)();
    const backgroundColor = (0,useColor/* useColor */.rd)(tokenA);
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(Flex.Flex, {
        p: "$spacing16",
        borderRadius: "$rounded16",
        "$platform-web": {
            background: `radial-gradient(91.85% 100% at 1.84% 0%, ${(0,polished_es/* transparentize */.DZ)(0.8, backgroundColor)} 0%, ${colors.surface2.val} 100%) `
        },
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* CardNoise */.RF, {}),
            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                className: _cn,
                children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                    className: _cn2,
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                            className: _cn3,
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(DoubleLogo/* DoubleCurrencyLogo */.g, {
                                    currencies: [
                                        currency0,
                                        currency1
                                    ],
                                    size: 20
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(index_esm/* Text */.xv, {
                                    fontWeight: 535,
                                    fontSize: 20,
                                    children: !currency0 || !currency1 ? /*#__PURE__*/ (0,jsx_runtime.jsx)(swap_styled/* Dots */.bb, {
                                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                            i18nKey: "common.loading"
                                        })
                                    }) : `${currency0.symbol}/${currency1.symbol}`
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Badge["default"], {
                                    badgeVariant: Badge.BadgeVariant.WARNING,
                                    children: "Sushi"
                                })
                            ]
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(dist.Link, {
                            to: `/migrate/v2/${liquidityToken.address}`,
                            style: {
                                textDecoration: "none"
                            },
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                                variant: "branded",
                                emphasis: "tertiary",
                                fill: false,
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                    i18nKey: "common.migrate"
                                })
                            })
                        })
                    ]
                })
            })
        ]
    });
}
__webpack_require__(92755);

// EXTERNAL MODULE: ./src/components/Logo/CurrencyLogo.tsx
var CurrencyLogo = __webpack_require__(468445);
// EXTERNAL MODULE: ./src/constants/misc.ts
var misc = __webpack_require__(377503);
// EXTERNAL MODULE: ./src/hooks/useAccount.ts
var useAccount = __webpack_require__(359352);
// EXTERNAL MODULE: ./src/hooks/useTotalSupply.ts
var useTotalSupply = __webpack_require__(21421);
// EXTERNAL MODULE: ../../node_modules/jsbi/dist/jsbi-umd.js
var jsbi_umd = __webpack_require__(660628);
var jsbi_umd_default = /*#__PURE__*/__webpack_require__.n(jsbi_umd);
// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
// EXTERNAL MODULE: ../../node_modules/prop-types/index.js
var prop_types = __webpack_require__(63411);
var prop_types_default = /*#__PURE__*/__webpack_require__.n(prop_types);
;// CONCATENATED MODULE: ../../node_modules/react-feather/dist/icons/chevron-up.js
function _extends(){return _extends=Object.assign||function(target){for(var i=1;i<arguments.length;i++){var source=arguments[i];for(var key in source)Object.prototype.hasOwnProperty.call(source,key)&&(target[key]=source[key])}return target},_extends.apply(this,arguments)}function _objectWithoutProperties(source,excluded){if(null==source)return{};var key,i,target=_objectWithoutPropertiesLoose(source,excluded);if(Object.getOwnPropertySymbols){var sourceSymbolKeys=Object.getOwnPropertySymbols(source);for(i=0;i<sourceSymbolKeys.length;i++)key=sourceSymbolKeys[i],excluded.indexOf(key)>=0||Object.prototype.propertyIsEnumerable.call(source,key)&&(target[key]=source[key])}return target}function _objectWithoutPropertiesLoose(source,excluded){if(null==source)return{};var key,i,target={},sourceKeys=Object.keys(source);for(i=0;i<sourceKeys.length;i++)key=sourceKeys[i],excluded.indexOf(key)>=0||(target[key]=source[key]);return target}var ChevronUp=(0,react.forwardRef)((function(_ref,ref){var _ref$color=_ref.color,color=void 0===_ref$color?"currentColor":_ref$color,_ref$size=_ref.size,size=void 0===_ref$size?24:_ref$size,rest=_objectWithoutProperties(_ref,["color","size"]);return react.createElement("svg",_extends({ref:ref,xmlns:"http://www.w3.org/2000/svg",width:size,height:size,viewBox:"0 0 24 24",fill:"none",stroke:color,strokeWidth:"2",strokeLinecap:"round",strokeLinejoin:"round"},rest),react.createElement("polyline",{points:"18 15 12 9 6 15"}))}));ChevronUp.propTypes={color:(prop_types_default()).string,size:prop_types_default().oneOfType([(prop_types_default()).string,(prop_types_default()).number])},ChevronUp.displayName="ChevronUp";/* harmony default export */ const chevron_up = (ChevronUp);
// EXTERNAL MODULE: ../../node_modules/react-feather/dist/icons/chevron-down.js
var chevron_down = __webpack_require__(179800);
// EXTERNAL MODULE: ./src/lib/hooks/useCurrencyBalance.ts
var useCurrencyBalance = __webpack_require__(456210);
// EXTERNAL MODULE: ../../packages/ui/src/components/text/Text.tsx + 1 modules
var Text = __webpack_require__(820503);
// EXTERNAL MODULE: ./src/utils/currencyId.ts
var currencyId = __webpack_require__(133106);
;// CONCATENATED MODULE: ./src/components/PositionCard/V2.tsx


const _cn6 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-space-betwe3241 _mt-t-space-spa1360334076 _width-10037 ";
const _cn5 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-space-betwe3241 ";
const _cn4 = "  _display-flex _alignItems-center _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-center ";
const V2_cn3 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-spa94665593 ";
const V2_cn2 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _justifyContent-space-betwe3241 ";
const V2_cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-spa94665591 ";



















function MigrateV2PositionCard({ pair, stakedBalance }) {
    var _userDefaultPoolBalance, _pair, _token0Deposited, _token1Deposited;
    const account = (0,useAccount/* useAccount */.m)();
    const { t } = (0,es.useTranslation)();
    const colors = (0,useSporeColors.useSporeColors)();
    const currency0 = (0,unwrappedToken/* unwrappedToken */.B)(pair.token0);
    const currency1 = (0,unwrappedToken/* unwrappedToken */.B)(pair.token1);
    const [showMore, setShowMore] = (0,react.useState)(false);
    const userDefaultPoolBalance = (0,useCurrencyBalance/* useTokenBalance */.mM)(account.address, pair.liquidityToken);
    const totalPoolTokens = (0,useTotalSupply/* useTotalSupply */.A)(pair.liquidityToken);
    const userPoolBalance = stakedBalance ? (_userDefaultPoolBalance = userDefaultPoolBalance) === null || _userDefaultPoolBalance === void 0 ? void 0 : _userDefaultPoolBalance.add(stakedBalance) : userDefaultPoolBalance;
    const poolTokenPercentage = !!userPoolBalance && !!totalPoolTokens && jsbi_umd_default().greaterThanOrEqual(totalPoolTokens.quotient, userPoolBalance.quotient) ? new src.Percent(userPoolBalance.quotient, totalPoolTokens.quotient) : void 0;
    const [token0Deposited, token1Deposited] = !!pair && !!totalPoolTokens && !!userPoolBalance && // this condition is a short-circuit in the case where useTokenBalance updates sooner than useTotalSupply
    jsbi_umd_default().greaterThanOrEqual(totalPoolTokens.quotient, userPoolBalance.quotient) ? [
        pair.getLiquidityValue(pair.token0, totalPoolTokens, userPoolBalance, false),
        pair.getLiquidityValue(pair.token1, totalPoolTokens, userPoolBalance, false)
    ] : [
        void 0,
        void 0
    ];
    const backgroundColor = (0,useColor/* useColor */.rd)((_pair = pair) === null || _pair === void 0 ? void 0 : _pair.token0);
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(Flex.Flex, {
        p: "$spacing16",
        borderRadius: "$rounded16",
        "$platform-web": {
            background: `radial-gradient(91.85% 100% at 1.84% 0%, ${(0,polished_es/* transparentize */.DZ)(0.8, backgroundColor)} 0%, ${colors.surface2.val} 100%) `
        },
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* CardNoise */.RF, {}),
            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: V2_cn,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: V2_cn2,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                className: V2_cn3,
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(DoubleLogo/* DoubleCurrencyLogo */.g, {
                                        currencies: [
                                            currency0,
                                            currency1
                                        ],
                                        size: 20
                                    }),
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                        variant: "body1",
                                        children: !currency0 || !currency1 ? /*#__PURE__*/ (0,jsx_runtime.jsx)(swap_styled/* Dots */.bb, {
                                            children: t("common.loading")
                                        }) : `${currency0.symbol}/${currency1.symbol}`
                                    })
                                ]
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                className: V2_cn3,
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                                    emphasis: "tertiary",
                                    variant: "branded",
                                    size: "small",
                                    icon: showMore ? /*#__PURE__*/ (0,jsx_runtime.jsx)(chevron_up, {}) : /*#__PURE__*/ (0,jsx_runtime.jsx)(chevron_down/* default */.Z, {}),
                                    iconPosition: "after",
                                    onPress: ()=>setShowMore(!showMore),
                                    children: t("common.manage")
                                })
                            })
                        ]
                    }),
                    showMore && /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: V2_cn,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                className: V2_cn2,
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                        variant: "body2",
                                        children: t("pool.totalTokens")
                                    }),
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                        variant: "body2",
                                        children: userPoolBalance ? userPoolBalance.toSignificant(4) : "-"
                                    })
                                ]
                            }),
                            stakedBalance && /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                className: V2_cn2,
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                        variant: "body2",
                                        children: t("pool.rewardsPool.label")
                                    }),
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                        variant: "body2",
                                        children: stakedBalance.toSignificant(4)
                                    })
                                ]
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                className: V2_cn2,
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                        variant: "body2",
                                        children: t("removeLiquidity.pooled", {
                                            symbol: currency0.symbol
                                        })
                                    }),
                                    token0Deposited ? /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                        className: _cn4,
                                        children: [
                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                variant: "body2",
                                                mr: "$spacing4",
                                                children: (_token0Deposited = token0Deposited) === null || _token0Deposited === void 0 ? void 0 : _token0Deposited.toSignificant(6)
                                            }),
                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(CurrencyLogo/* default */.Z, {
                                                size: 20,
                                                currency: currency0
                                            })
                                        ]
                                    }) : "-"
                                ]
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                className: V2_cn2,
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                        variant: "body2",
                                        children: t("pool.pooled", {
                                            sym: currency1.symbol
                                        })
                                    }),
                                    token1Deposited ? /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                        className: _cn4,
                                        children: [
                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                variant: "body2",
                                                mr: "$spacing4",
                                                children: (_token1Deposited = token1Deposited) === null || _token1Deposited === void 0 ? void 0 : _token1Deposited.toSignificant(6)
                                            }),
                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(CurrencyLogo/* default */.Z, {
                                                size: 20,
                                                currency: currency1
                                            })
                                        ]
                                    }) : "-"
                                ]
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                className: _cn5,
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                        variant: "body2",
                                        children: t("pool.share.label")
                                    }),
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                        variant: "body2",
                                        children: poolTokenPercentage ? (poolTokenPercentage.toFixed(2) === "0.00" ? "<0.01" : poolTokenPercentage.toFixed(2)) + "%" : "-"
                                    })
                                ]
                            }),
                            userDefaultPoolBalance && jsbi_umd_default().greaterThan(userDefaultPoolBalance.quotient, misc/* BIG_INT_ZERO */.iV) && /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                className: _cn6,
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(dist.Link, {
                                        to: `/migrate/v2/${pair.liquidityToken.address}`,
                                        style: {
                                            textDecoration: "none",
                                            width: "64%"
                                        },
                                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                                            size: "medium",
                                            variant: "branded",
                                            width: "100%",
                                            children: t("common.migrate")
                                        })
                                    }),
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(dist.Link, {
                                        to: `/remove/v2/${(0,currencyId/* currencyId */.H)(currency0)}/${(0,currencyId/* currencyId */.H)(currency1)}`,
                                        style: {
                                            textDecoration: "none",
                                            width: "32%"
                                        },
                                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                                            size: "medium",
                                            variant: "branded",
                                            emphasis: "tertiary",
                                            width: "100%",
                                            children: t("common.remove.label")
                                        })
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
__webpack_require__(811825);

// EXTERNAL MODULE: ./src/components/SwitchLocaleLink.tsx
var SwitchLocaleLink = __webpack_require__(74354);
// EXTERNAL MODULE: ./src/components/V2Unsupported.tsx
var V2Unsupported = __webpack_require__(416344);
// EXTERNAL MODULE: ./src/components/deprecated/Column.tsx
var Column = __webpack_require__(675941);
// EXTERNAL MODULE: ./src/hooks/useNetworkSupportsV2.ts
var useNetworkSupportsV2 = __webpack_require__(499384);
// EXTERNAL MODULE: ./src/hooks/useV2Pairs.ts
var useV2Pairs = __webpack_require__(307992);
// EXTERNAL MODULE: ./src/pages/App/AppBody.tsx
var AppBody = __webpack_require__(375106);
// EXTERNAL MODULE: ../../node_modules/react-router/dist/index.js
var react_router_dist = __webpack_require__(656894);
// EXTERNAL MODULE: ./src/state/user/hooks.tsx + 1 modules
var hooks = __webpack_require__(119511);
// EXTERNAL MODULE: ./src/theme/components/text.tsx
var components_text = __webpack_require__(760733);
// EXTERNAL MODULE: ./src/theme/components/Links.tsx + 1 modules
var Links = __webpack_require__(974752);
// EXTERNAL MODULE: ../../packages/ui/src/components/touchable/TouchableArea/TouchableArea.tsx + 4 modules
var TouchableArea = __webpack_require__(626520);
// EXTERNAL MODULE: ../../packages/ui/src/components/arrow/Arrow.tsx
var Arrow = __webpack_require__(753835);
// EXTERNAL MODULE: ../../packages/ui/src/theme/iconSizes.ts
var iconSizes = __webpack_require__(72757);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/Trace.tsx
var Trace = __webpack_require__(720720);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/events.ts
var events = __webpack_require__(478350);
;// CONCATENATED MODULE: ./src/pages/MigrateV2/index.tsx


const MigrateV2_cn2 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _justifyContent-space-betwe3241 _gap-t-space-gap56 ";
const MigrateV2_cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap1573 ";


























function EmptyState({ message }) {
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Column/* AutoColumn */.Tz, {
        style: {
            minHeight: 200,
            justifyContent: "center",
            alignItems: "center"
        },
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(components_text/* ThemedText */.T.DeprecatedBody, {
            children: message
        })
    });
}
const computeSushiPairAddress = ({ tokenA, tokenB })=>{
    const [token0, token1] = tokenA.sortsBefore(tokenB) ? [
        tokenA,
        tokenB
    ] : [
        tokenB,
        tokenA
    ];
    return (0,lib_esm.getCreate2Address)("0xC0AEe478e3658e2610c5F7A4A2E1777cE9e4f2Ac", (0,solidity_lib_esm.keccak256)([
        "bytes"
    ], [
        (0,solidity_lib_esm.pack)([
            "address",
            "address"
        ], [
            token0.address,
            token1.address
        ])
    ]), "0xe18a34eb0e04b04f7a0ac29a6e80748dca96319b42c54d679cb821dca90c6303");
};
function toSushiLiquidityToken([tokenA, tokenB]) {
    return new src.Token(tokenA.chainId, computeSushiPairAddress({
        tokenA,
        tokenB
    }), 18, "SLP", "SushiSwap LP Token");
}
function MigrateV2() {
    var _state;
    const account = (0,useAccount/* useAccount */.m)();
    const navigate = (0,react_router_dist/* useNavigate */.s0)();
    const { state } = (0,react_router_dist/* useLocation */.TH)();
    const v2FactoryAddress = account.chainId ? src.V2_FACTORY_ADDRESSES[account.chainId] : void 0;
    const trackedTokenPairs = (0,hooks/* useTrackedTokenPairs */.B3)();
    const tokenPairsWithLiquidityTokens = (0,react.useMemo)(()=>trackedTokenPairs.map((tokens)=>{
            const sushiLiquidityToken = account.chainId === 1 ? toSushiLiquidityToken(tokens) : null;
            return {
                v2liquidityToken: v2FactoryAddress ? (0,hooks/* toV2LiquidityToken */.Ce)(tokens) : void 0,
                sushiLiquidityToken,
                tokens
            };
        }), [
        trackedTokenPairs,
        account.chainId,
        v2FactoryAddress
    ]);
    const allLiquidityTokens = (0,react.useMemo)(()=>{
        const v2 = tokenPairsWithLiquidityTokens.map(({ v2liquidityToken })=>v2liquidityToken);
        const sushi = tokenPairsWithLiquidityTokens.map(({ sushiLiquidityToken })=>sushiLiquidityToken).filter((token)=>!!token);
        return [
            ...v2,
            ...sushi
        ];
    }, [
        tokenPairsWithLiquidityTokens
    ]);
    const [pairBalances, fetchingPairBalances] = (0,useCurrencyBalance/* useRpcTokenBalancesWithLoadingIndicator */.bv)(account.address, allLiquidityTokens);
    const tokenPairsWithV2Balance = (0,react.useMemo)(()=>{
        if (fetchingPairBalances) {
            return [];
        }
        return tokenPairsWithLiquidityTokens.filter(({ v2liquidityToken })=>{
            var _pairBalances_v2liquidityToken_address;
            return v2liquidityToken && ((_pairBalances_v2liquidityToken_address = pairBalances[v2liquidityToken.address]) === null || _pairBalances_v2liquidityToken_address === void 0 ? void 0 : _pairBalances_v2liquidityToken_address.greaterThan(0));
        }).map((tokenPairsWithLiquidityTokens2)=>tokenPairsWithLiquidityTokens2.tokens);
    }, [
        fetchingPairBalances,
        tokenPairsWithLiquidityTokens,
        pairBalances
    ]);
    const tokenPairsWithSushiBalance = (0,react.useMemo)(()=>{
        if (fetchingPairBalances) {
            return [];
        }
        return tokenPairsWithLiquidityTokens.filter(({ sushiLiquidityToken })=>{
            var _pairBalances_sushiLiquidityToken_address;
            return !!sushiLiquidityToken && ((_pairBalances_sushiLiquidityToken_address = pairBalances[sushiLiquidityToken.address]) === null || _pairBalances_sushiLiquidityToken_address === void 0 ? void 0 : _pairBalances_sushiLiquidityToken_address.greaterThan(0));
        });
    }, [
        fetchingPairBalances,
        tokenPairsWithLiquidityTokens,
        pairBalances
    ]);
    const v2Pairs = (0,useV2Pairs/* useV2Pairs */.OY)(tokenPairsWithV2Balance);
    const v2IsLoading = fetchingPairBalances || v2Pairs.some(([pairState])=>pairState === useV2Pairs/* PairState */._G.LOADING);
    const handleNavigateBack = (0,react.useCallback)(()=>{
        var _state;
        if ((_state = state) === null || _state === void 0 ? void 0 : _state.from) {
            navigate(state.from);
        } else {
            navigate("/positions");
        }
    }, [
        navigate,
        (_state = state) === null || _state === void 0 ? void 0 : _state.from
    ]);
    const networkSupportsV2 = (0,useNetworkSupportsV2/* useNetworkSupportsV2 */.G)();
    if (!networkSupportsV2) {
        return /*#__PURE__*/ (0,jsx_runtime.jsx)(V2Unsupported/* V2Unsupported */.A, {});
    }
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(Trace["default"], {
        logImpression: true,
        page: events.InterfacePageNameLocal.MigrateV2,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(AppBody/* BodyWrapper */.e, {
                style: {
                    padding: 24
                },
                children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                    className: MigrateV2_cn,
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                            className: MigrateV2_cn2,
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(TouchableArea.TouchableArea, {
                                    p: "$spacing6",
                                    borderRadius: "$rounded8",
                                    onPress: handleNavigateBack,
                                    hoverable: true,
                                    hoverStyle: {
                                        backgroundColor: "$backgroundHover"
                                    },
                                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Arrow.Arrow, {
                                        direction: "w",
                                        color: "$neutral1",
                                        size: iconSizes/* iconSizes */._.icon24
                                    })
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                    variant: "heading3",
                                    tag: "h1",
                                    fontWeight: "$medium",
                                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                        i18nKey: "migrate.v2Title"
                                    })
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
                                    width: iconSizes/* iconSizes */._.icon48,
                                    height: iconSizes/* iconSizes */._.icon36
                                })
                            ]
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                            m: "$spacing8",
                            lineHeight: "24px",
                            variant: "body2",
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                i18nKey: "migrate.v2Instruction"
                            })
                        }),
                        !account ? /*#__PURE__*/ (0,jsx_runtime.jsx)(cards/* LightCard */.hl, {
                            p: "40px",
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "body2",
                                color: "$neutral3",
                                textAlign: "center",
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                    i18nKey: "migrate.connectWallet"
                                })
                            })
                        }) : v2IsLoading ? /*#__PURE__*/ (0,jsx_runtime.jsx)(cards/* LightCard */.hl, {
                            p: "40px",
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "body2",
                                color: "$neutral3",
                                textAlign: "center",
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(swap_styled/* Dots */.bb, {
                                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                        i18nKey: "common.loading"
                                    })
                                })
                            })
                        }) : v2Pairs.filter(([, pair])=>!!pair).length > 0 ? /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
                            children: [
                                v2Pairs.filter(([, pair])=>!!pair).map(([, pair])=>/*#__PURE__*/ (0,jsx_runtime.jsx)(MigrateV2PositionCard, {
                                        pair: pair
                                    }, pair.liquidityToken.address)),
                                tokenPairsWithSushiBalance.map(({ sushiLiquidityToken, tokens })=>{
                                    return /*#__PURE__*/ (0,jsx_runtime.jsx)(SushiPositionCard, {
                                        tokenA: tokens[0],
                                        tokenB: tokens[1],
                                        liquidityToken: sushiLiquidityToken
                                    }, sushiLiquidityToken.address);
                                })
                            ]
                        }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(EmptyState, {
                            message: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                i18nKey: "migrate.noV2Liquidity"
                            })
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Column/* AutoColumn */.Tz, {
                            justify: "center",
                            gap: "md",
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                textAlign: "center",
                                fontSize: 14,
                                style: {
                                    padding: ".5rem 0 .5rem 0"
                                },
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                    i18nKey: "migrate.missingV2Position",
                                    components: {
                                        Link: /*#__PURE__*/ (0,jsx_runtime.jsx)(Links/* StyledInternalLink */.m, {
                                            id: "import-pool-link",
                                            to: "/pools/v2/find"
                                        })
                                    }
                                })
                            })
                        })
                    ]
                })
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(SwitchLocaleLink/* SwitchLocaleLink */.c, {})
        ]
    });
}
__webpack_require__(75512);


/***/ }),

/***/ 477689:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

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


/***/ })

}]);