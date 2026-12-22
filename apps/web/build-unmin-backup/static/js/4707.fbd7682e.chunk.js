"use strict";
(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[4707],{

/***/ 314417:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 931057:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 801018:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 823487:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 36760:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 835969:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 124814:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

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

/***/ 204085:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

// ESM COMPAT FLAG
__webpack_require__.r(__webpack_exports__);

// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  AppChrome: () => (/* binding */ AppChrome)
});

// EXTERNAL MODULE: ../../node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(384250);
// EXTERNAL MODULE: ./src/hooks/useCurrentBlockTimestamp.ts
var useCurrentBlockTimestamp = __webpack_require__(804133);
// EXTERNAL MODULE: ./src/hooks/useIsPage.ts
var useIsPage = __webpack_require__(977382);
// EXTERNAL MODULE: ./src/lib/hooks/useInterval.ts
var useInterval = __webpack_require__(611172);
// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
;// CONCATENATED MODULE: ./src/hooks/useMachineTime.ts



const useMachineTimeMs = (updateInterval)=>{
    const [now, setNow] = (0,react.useState)(Date.now());
    (0,useInterval/* default */.Z)((0,react.useCallback)(()=>{
        setNow(Date.now());
    }, []), updateInterval);
    return now;
};
/* harmony default export */ const useMachineTime = (useMachineTimeMs);

// EXTERNAL MODULE: ./src/lib/styled-components.ts
var styled_components = __webpack_require__(893636);
// EXTERNAL MODULE: ../../node_modules/ms/index.js
var ms = __webpack_require__(510936);
var ms_default = /*#__PURE__*/__webpack_require__.n(ms);
// EXTERNAL MODULE: ../../node_modules/react-feather/dist/icons/x.js
var x = __webpack_require__(690341);
// EXTERNAL MODULE: ../../node_modules/react-i18next/dist/es/index.js + 15 modules
var es = __webpack_require__(439891);
// EXTERNAL MODULE: ./src/theme/components/Links.tsx + 1 modules
var Links = __webpack_require__(974752);
// EXTERNAL MODULE: ./src/theme/components/icons/CautionTriangle.tsx
var CautionTriangle = __webpack_require__(421154);
// EXTERNAL MODULE: ./src/theme/components/styles/clickable.tsx
var clickable = __webpack_require__(350501);
// EXTERNAL MODULE: ../../node_modules/@tamagui/web/dist/esm/styled.mjs + 2 modules
var styled = __webpack_require__(56250);
// EXTERNAL MODULE: ../../packages/ui/src/theme/iconSizes.ts
var iconSizes = __webpack_require__(72757);
// EXTERNAL MODULE: ../../packages/uniswap/src/contexts/UniswapContext.tsx
var UniswapContext = __webpack_require__(973245);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/chainInfo.ts + 16 modules
var chains_chainInfo = __webpack_require__(136859);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/evm/rpc.ts
var rpc = __webpack_require__(823090);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/hooks/useEnabledChains.ts + 1 modules
var useEnabledChains = __webpack_require__(974077);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/types.ts
var types = __webpack_require__(468799);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/gating/flags.ts
var flags = __webpack_require__(744437);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/gating/hooks.ts
var hooks = __webpack_require__(807182);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/transactions/hooks/usePollingIntervalByChain.ts
var usePollingIntervalByChain = __webpack_require__(99537);
// EXTERNAL MODULE: ../../packages/utilities/src/environment/env.web.ts
var env_web = __webpack_require__(194490);
;// CONCATENATED MODULE: ./src/components/ChainConnectivityWarning.tsx


const _cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-space-betwe3241 _alignItems-center _mb-t-space-spa94665593 ";





















const BodyRow = styled_components/* default */.ZP.div`
  color: ${({ theme })=>theme.neutral1};
  font-weight: 485;
  font-size: 14px;
  line-height: 20px;
`;
const Link = (0,styled_components/* default */.ZP)((0,Links/* ExternalLink */.d))`
  color: ${({ theme })=>theme.black};
  text-decoration: underline;
`;
const TitleRow = styled_components/* default */.ZP.div`
  align-items: center;
  display: flex;
  justify-content: flex-start;
`;
const TitleText = styled_components/* default */.ZP.div`
  color: ${({ theme })=>theme.neutral1};
  font-weight: 535;
  font-size: 16px;
  line-height: 24px;
  margin: 0px 12px;
`;
const Wrapper = styled_components/* default */.ZP.div`
  background-color: ${({ theme })=>theme.surface1};
  border-radius: 12px;
  border: 1px solid ${({ theme })=>theme.surface3};
  z-index: 2;
  display: block;
  max-width: 348px;
  padding: 16px 20px;
  position: fixed;
  bottom: 16px;
  right: 16px;
`;
const CloseButton = (0,styled/* styled */.z)(x/* default */.Z, {
    ...clickable/* ClickableTamaguiStyle */.G,
    size: iconSizes/* iconSizes */._.icon20
});
function isLocalInterfaceDevServer() {
    return (0,env_web.isDevEnv)() || (0,env_web.isPlaywrightEnv)();
}
function usesLocalBackendRpcProxy() {
    return (0,env_web.readReactAppEnvVar)("REACT_APP_RPC_USE_BACKEND_PROXY") === "true";
}
function ChainConnectivityWarning() {
    const { defaultChainId } = (0,useEnabledChains.useEnabledChains)();
    const [hide, setHide] = (0,react.useState)(false);
    const isMonadDownFlag = (0,hooks.useFeatureFlag)(flags.FeatureFlags.MonadDown);
    const { swapInputChainId: chainId } = (0,UniswapContext.useUniswapContext)();
    const info = (0,chains_chainInfo.getChainInfo)(chainId ?? defaultChainId);
    const label = info.label;
    const isLandingPage = (0,useIsPage/* useIsPage */.MF)(useIsPage/* PageType */.GV.LANDING);
    const suppressRpcMismatchFalsePositive = isLocalInterfaceDevServer() || usesLocalBackendRpcProxy();
    const waitMsBeforeWarning = (0,react.useMemo)(()=>{
        var _getChainInfo;
        return (chainId ? (_getChainInfo = (0,chains_chainInfo.getChainInfo)(chainId)) === null || _getChainInfo === void 0 ? void 0 : _getChainInfo.blockWaitMsBeforeWarning : void 0) ?? rpc/* DEFAULT_MS_BEFORE_WARNING */.GM;
    }, [
        chainId
    ]);
    const machineTime = useMachineTime(usePollingIntervalByChain.AVERAGE_L1_BLOCK_TIME_MS);
    const { data: blockTime, isError: blockTimestampRpcError } = (0,useCurrentBlockTimestamp/* useCurrentBlockTimestampQuery */.L)({
        refetchInterval: ms_default()("5min")
    });
    const warning = Boolean(!blockTimestampRpcError && !!blockTime && machineTime - Number(blockTime) * 1e3 > waitMsBeforeWarning);
    const isMonadDown = chainId === types.UniverseChainId.Monad && isMonadDownFlag;
    if (hide || !isMonadDown && (!warning || isLandingPage || suppressRpcMismatchFalsePositive)) {
        return null;
    }
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(Wrapper, {
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: _cn,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)(TitleRow, {
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(CautionTriangle/* CautionTriangle */.r, {}),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(TitleText, {
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                    i18nKey: "network.warning"
                                })
                            })
                        ]
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(CloseButton, {
                        onClick: ()=>setHide(true)
                    })
                ]
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsxs)(BodyRow, {
                children: [
                    chainId === types.UniverseChainId.Mainnet ? /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                        i18nKey: "network.lostConnection"
                    }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                        i18nKey: "network.mightBeDown",
                        values: {
                            network: label
                        }
                    }),
                    " ",
                    info.statusPage !== void 0 && /*#__PURE__*/ (0,jsx_runtime.jsx)("span", {
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                            i18nKey: "common.checkNetwork",
                            components: {
                                link: /*#__PURE__*/ (0,jsx_runtime.jsx)(Link, {
                                    href: info.statusPage || ""
                                })
                            }
                        })
                    })
                ]
            })
        ]
    });
}
__webpack_require__(124814);

// EXTERNAL MODULE: ./src/assets/images/token-logo.png
var token_logo = __webpack_require__(962877);
// EXTERNAL MODULE: ./src/components/earn/styled.tsx + 3 modules
var earn_styled = __webpack_require__(674304);
// EXTERNAL MODULE: ./src/hooks/useAccount.ts
var useAccount = __webpack_require__(359352);
// EXTERNAL MODULE: ./src/hooks/useModalState.ts
var useModalState = __webpack_require__(101033);
// EXTERNAL MODULE: ../../node_modules/prop-types/index.js
var prop_types = __webpack_require__(63411);
var prop_types_default = /*#__PURE__*/__webpack_require__.n(prop_types);
;// CONCATENATED MODULE: ../../node_modules/react-feather/dist/icons/heart.js
function _extends(){return _extends=Object.assign||function(target){for(var i=1;i<arguments.length;i++){var source=arguments[i];for(var key in source)Object.prototype.hasOwnProperty.call(source,key)&&(target[key]=source[key])}return target},_extends.apply(this,arguments)}function _objectWithoutProperties(source,excluded){if(null==source)return{};var key,i,target=_objectWithoutPropertiesLoose(source,excluded);if(Object.getOwnPropertySymbols){var sourceSymbolKeys=Object.getOwnPropertySymbols(source);for(i=0;i<sourceSymbolKeys.length;i++)key=sourceSymbolKeys[i],excluded.indexOf(key)>=0||Object.prototype.propertyIsEnumerable.call(source,key)&&(target[key]=source[key])}return target}function _objectWithoutPropertiesLoose(source,excluded){if(null==source)return{};var key,i,target={},sourceKeys=Object.keys(source);for(i=0;i<sourceKeys.length;i++)key=sourceKeys[i],excluded.indexOf(key)>=0||(target[key]=source[key]);return target}var Heart=(0,react.forwardRef)((function(_ref,ref){var _ref$color=_ref.color,color=void 0===_ref$color?"currentColor":_ref$color,_ref$size=_ref.size,size=void 0===_ref$size?24:_ref$size,rest=_objectWithoutProperties(_ref,["color","size"]);return react.createElement("svg",_extends({ref:ref,xmlns:"http://www.w3.org/2000/svg",width:size,height:size,viewBox:"0 0 24 24",fill:"none",stroke:color,strokeWidth:"2",strokeLinecap:"round",strokeLinejoin:"round"},rest),react.createElement("path",{d:"M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"}))}));Heart.propTypes={color:(prop_types_default()).string,size:prop_types_default().oneOfType([(prop_types_default()).string,(prop_types_default()).number])},Heart.displayName="Heart";/* harmony default export */ const heart = (Heart);
// EXTERNAL MODULE: ./src/state/claim/hooks.ts
var claim_hooks = __webpack_require__(230932);
// EXTERNAL MODULE: ../../packages/ui/src/components/layout/Flex.tsx
var Flex = __webpack_require__(27026);
// EXTERNAL MODULE: ../../packages/ui/src/components/touchable/TouchableArea/TouchableArea.tsx + 4 modules
var TouchableArea = __webpack_require__(626520);
// EXTERNAL MODULE: ../../packages/ui/src/components/text/Text.tsx + 1 modules
var Text = __webpack_require__(820503);
// EXTERNAL MODULE: ../../packages/ui/src/components/buttons/Button/Button.tsx
var Button = __webpack_require__(725563);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/X.tsx
var X = __webpack_require__(680754);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/events.ts
var events = __webpack_require__(478350);
;// CONCATENATED MODULE: ./src/components/Popups/ClaimPopup.tsx


const _cn3 = "  _display-flex _alignItems-center _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _justifyContent-center _zIndex-10 ";
const _cn2 = "  _display-flex _alignItems-center _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _justifyContent-center _pt-t-space-spa1360334018 _pb-t-space-spa1360334018 _zIndex-10 ";
const ClaimPopup_cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _position-absolute _top-t-space-spa1360334080 _width-100vw _alignItems-flex-end _pr-t-space-spa1360334080  _alignItems-_sm_center _pr-_sm_t-space-non101";











const rotateKeyframe = `
  @keyframes rotate {
  0% {
    transform: perspective(1000px) rotateY(0deg);
  }

  100% {
    transform: perspective(1000px) rotateY(360deg);
  }
`;
function ClaimPopup() {
    var _unclaimedAmount;
    const account = (0,useAccount/* useAccount */.m)();
    const { isOpen: claimPopupIsOpen, toggleModal: toggleClaimPopup } = (0,useModalState/* useModalState */.X)(events.ModalName.ClaimPopup);
    const { isOpen: showClaimModal, toggleModal: toggleClaimModal } = (0,useModalState/* useModalState */.X)(events.ModalName.AddressClaim);
    const userHasAvailableclaim = (0,claim_hooks/* useUserHasAvailableClaim */.ot)(account.address);
    const unclaimedAmount = (0,claim_hooks/* useUserUnclaimedAmount */.jX)(account.address);
    (0,react.useEffect)(()=>{
        if (userHasAvailableclaim) {
            toggleClaimPopup();
        }
    }, [
        userHasAvailableclaim
    ]);
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
        className: ClaimPopup_cn,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)("style", {
                children: rotateKeyframe
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
                "$platform-web": {
                    position: "fixed"
                },
                maxWidth: 348,
                width: "100%",
                zIndex: "$fixed",
                animation: "fast",
                children: claimPopupIsOpen && !showClaimModal && /*#__PURE__*/ (0,jsx_runtime.jsxs)(Flex.Flex, {
                    gap: "$spacing8",
                    borderRadius: "$rounded20",
                    p: "$spacing24",
                    overflow: "hidden",
                    position: "relative",
                    maxWidth: 360,
                    style: {
                        background: "linear-gradient(180deg, #FF007A 0%, #021D43 100%)",
                        boxShadow: "0px 4px 10px rgba(0, 0, 0, 0.1)"
                    },
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(earn_styled/* CardBGImage */.sq, {}),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(earn_styled/* CardNoise */.RF, {}),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(TouchableArea.TouchableArea, {
                            onPress: toggleClaimPopup,
                            ml: "auto",
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(X.X, {
                                color: "$white",
                                size: "$icon.16"
                            })
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                            className: _cn2,
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsx)("img", {
                                    width: "48px",
                                    src: token_logo,
                                    style: {
                                        animation: `rotate 5s cubic-bezier(0.83, 0, 0.17, 1) infinite`
                                    }
                                }),
                                " ",
                                /*#__PURE__*/ (0,jsx_runtime.jsxs)(Text.Text, {
                                    variant: "heading2",
                                    color: "white",
                                    mt: "$spacing16",
                                    children: [
                                        ((_unclaimedAmount = unclaimedAmount) === null || _unclaimedAmount === void 0 ? void 0 : _unclaimedAmount.toFixed(0, {
                                            groupSeparator: ","
                                        })) ?? "-",
                                        " UNI"
                                    ]
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsxs)(Text.Text, {
                                    variant: "subheading2",
                                    color: "white",
                                    mt: "$spacing20",
                                    children: [
                                        /*#__PURE__*/ (0,jsx_runtime.jsx)("span", {
                                            role: "img",
                                            "aria-label": "party",
                                            children: "\uD83C\uDF89"
                                        }),
                                        " ",
                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                            i18nKey: "claim.uni.arrived"
                                        }),
                                        " ",
                                        /*#__PURE__*/ (0,jsx_runtime.jsx)("span", {
                                            role: "img",
                                            "aria-label": "party",
                                            children: "\uD83C\uDF89"
                                        })
                                    ]
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                    variant: "body3",
                                    color: "white",
                                    mt: "$spacing8",
                                    textAlign: "center",
                                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                        i18nKey: "claim.thanks",
                                        components: {
                                            heart: /*#__PURE__*/ (0,jsx_runtime.jsx)(heart, {
                                                size: 12
                                            })
                                        }
                                    })
                                })
                            ]
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                            className: _cn3,
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                                variant: "branded",
                                fill: false,
                                onPress: toggleClaimModal,
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                    i18nKey: "common.claimUnis"
                                })
                            })
                        })
                    ]
                })
            })
        ]
    });
}
__webpack_require__(823487);

// EXTERNAL MODULE: ./src/components/Badge/WalletAlertBadge.tsx + 3 modules
var WalletAlertBadge = __webpack_require__(337500);
// EXTERNAL MODULE: ./src/components/Popups/constants.ts
var constants = __webpack_require__(729219);
// EXTERNAL MODULE: ../../packages/ui/src/theme/shadows.ts
var shadows = __webpack_require__(623795);
;// CONCATENATED MODULE: ./src/components/Popups/Toast.tsx


const Toast_cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexDirection-column _gap-4px _flexShrink-1 ";
const Toast_cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexDirection-row _alignItems-center _gap-20px _flexShrink-1 _pt-t-space-spa1360334076 _pr-t-space-spa1360334076 _pb-t-space-spa1360334076 _pl-t-space-spa1360334076 ";



const Toast = Object.assign(ToastRoot, {
    Icon: ToastIcon,
    Content: ToastContent,
    Title: ToastTitle,
    Description: ToastDescription,
    Action: ToastAction,
    Close: ToastClose
});
function ToastRoot({ children, onPress, className, testID }) {
    const shadowProps = (0,shadows/* useShadowPropsMedium */.TZ)();
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
        role: "status",
        className: className,
        testID: testID,
        maxWidth: constants/* POPUP_MAX_WIDTH */.hO,
        width: "100%",
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
            row: true,
            alignItems: "flex-start",
            animation: "300ms",
            backgroundColor: "$surface1",
            borderColor: "$surface3",
            borderRadius: "$rounded16",
            borderWidth: "$spacing1",
            justifyContent: "space-between",
            left: 0,
            mx: 0,
            ...shadowProps,
            position: "relative",
            width: "100%",
            maxWidth: constants/* POPUP_MAX_WIDTH */.hO,
            opacity: 1,
            $sm: {
                width: "max-content",
                mx: "auto"
            },
            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(TouchableArea.TouchableArea, {
                onPress: onPress,
                flexShrink: 1,
                width: "100%",
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                    className: Toast_cn,
                    children: children
                })
            })
        })
    });
}
function ToastIcon({ children }) {
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(jsx_runtime.Fragment, {
        children: children
    });
}
function ToastContent({ children }) {
    return /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
        className: Toast_cn2,
        children: children
    });
}
function ToastTitle({ children }) {
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
        variant: "subheading2",
        children: children
    });
}
function ToastDescription({ children }) {
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
        variant: "body3",
        color: "$neutral2",
        flexShrink: 1,
        children: children
    });
}
function ToastAction({ children, onPress }) {
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
        variant: "body3",
        color: "$accent1",
        onPress: (e)=>{
            e.stopPropagation();
            onPress();
        },
        children: children
    });
}
function ToastClose({ onPress }) {
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(TouchableArea.TouchableArea, {
        "aria-label": "Close",
        onPress: (e)=>{
            e.stopPropagation();
            onPress();
        },
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(X.X, {
            color: "$neutral2",
            size: 16,
            ml: "$spacing8"
        })
    });
}
__webpack_require__(36760);

// EXTERNAL MODULE: ../../packages/ui/src/theme/spacing.ts
var spacing = __webpack_require__(423926);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/Trace.tsx
var Trace = __webpack_require__(720720);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/send.web.ts
var send_web = __webpack_require__(589795);
// EXTERNAL MODULE: ../../packages/uniswap/src/test/fixtures/testIDs.ts
var testIDs = __webpack_require__(481159);
// EXTERNAL MODULE: ../../packages/utilities/src/react/hooks.ts
var react_hooks = __webpack_require__(832047);
;// CONCATENATED MODULE: ./src/components/Popups/MismatchToastItem.tsx


const MismatchToastItem_cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _justifyContent-space-betwe3241 ";












const MismatchToastItem = /*#__PURE__*/ react.memo((props)=>{
    const { t } = (0,es.useTranslation)();
    const { openModal } = (0,useModalState/* useModalState */.X)(events.ModalName.DelegationMismatch);
    const { chainId } = (0,useAccount/* useAccount */.m)();
    const onDismiss = (0,react_hooks.useEvent)(()=>{
        var _chainId;
        (0,send_web.sendAnalyticsEvent)(events.InterfaceEventNameLocal.LimitedWalletSupportToastDismissed, {
            chainId: (_chainId = chainId) === null || _chainId === void 0 ? void 0 : _chainId.valueOf()
        });
        props.onDismiss();
    });
    const onPress = (0,react_hooks.useEvent)(()=>{
        var _chainId;
        (0,send_web.sendAnalyticsEvent)(events.InterfaceEventNameLocal.LimitedWalletSupportToastLearnMoreButtonClicked, {
            chainId: (_chainId = chainId) === null || _chainId === void 0 ? void 0 : _chainId.valueOf()
        });
        openModal();
        props.onDismiss();
    });
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Trace["default"], {
        logImpression: true,
        eventOnTrigger: events.InterfaceEventNameLocal.LimitedWalletSupportToastShown,
        children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(Toast, {
            onPress: onPress,
            testID: testIDs.TestID.MismatchToast,
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsx)(Toast.Icon, {
                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(WalletIcon, {})
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsxs)(Toast.Content, {
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                            className: MismatchToastItem_cn,
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Toast.Title, {
                                    children: t("wallet.mismatch.popup.title")
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Toast.Close, {
                                    onPress: onDismiss
                                })
                            ]
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Toast.Description, {
                            children: t("wallet.mismatch.popup.description")
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Toast.Action, {
                            onPress: onPress,
                            children: t("common.button.viewDetails")
                        })
                    ]
                })
            ]
        })
    });
});
MismatchToastItem.displayName = "MismatchToastItem";
const WalletIcon = /*#__PURE__*/ react.memo(()=>{
    var _account_connector;
    const account = (0,useAccount/* useAccount */.m)();
    const iconSrc = (_account_connector = account.connector) === null || _account_connector === void 0 ? void 0 : _account_connector.icon;
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(WalletAlertBadge/* WalletAlertBadge */.x, {
        walletIconSize: spacing/* spacing */.W0.spacing32,
        walletIcon: iconSrc
    });
});
WalletIcon.displayName = "WalletIcon";
__webpack_require__(835969);

// EXTERNAL MODULE: ../../node_modules/@tanstack/react-query/build/modern/useQuery.js
var useQuery = __webpack_require__(493014);
// EXTERNAL MODULE: ./src/components/AccountDrawer/MiniPortfolio/Activity/OffchainActivityModal.tsx + 1 modules
var OffchainActivityModal = __webpack_require__(15992);
// EXTERNAL MODULE: ./src/components/AccountDrawer/MiniPortfolio/Activity/parseLocal.ts + 2 modules
var parseLocal = __webpack_require__(850850);
// EXTERNAL MODULE: ./src/components/AccountDrawer/MiniPortfolio/constants.tsx
var MiniPortfolio_constants = __webpack_require__(289134);
// EXTERNAL MODULE: ./src/components/AccountDrawer/MiniPortfolio/PortfolioLogo.tsx + 1 modules
var PortfolioLogo = __webpack_require__(104344);
// EXTERNAL MODULE: ./src/components/Icons/AlertTriangleFilled.tsx
var AlertTriangleFilled = __webpack_require__(163191);
// EXTERNAL MODULE: ./src/components/Icons/LoadingSpinner.tsx
var LoadingSpinner = __webpack_require__(234);
// EXTERNAL MODULE: ../../node_modules/@tamagui/helpers/dist/esm/index.mjs + 7 modules
var esm = __webpack_require__(54890);
;// CONCATENATED MODULE: ./src/components/Popups/ToastRegularSimple.tsx


const _cn4 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column ";
const ToastRegularSimple_cn3 = " _alignItems-flex-start";
const ToastRegularSimple_cn2 = " _alignItems-center";
const ToastRegularSimple_cn = " _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-1 _flexDirection-row _gap-12px _flexGrow-1  ";



function ToastRegularSimple({ icon, text, onDismiss }) {
    const shadowProps = (0,shadows/* useShadowPropsMedium */.TZ)();
    const isToastOneLine = typeof text === "string";
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
        role: "status",
        maxWidth: constants/* POPUP_MAX_WIDTH */.hO,
        width: "100%",
        children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(Flex.Flex, {
            row: true,
            alignItems: "center",
            animation: "300ms",
            backgroundColor: "$surface1",
            borderColor: "$surface3",
            borderRadius: "$rounded16",
            borderWidth: "$spacing1",
            justifyContent: "space-between",
            left: 0,
            mx: "auto",
            ...shadowProps,
            p: "$spacing16",
            position: "relative",
            width: constants/* POPUP_MAX_WIDTH */.hO,
            maxWidth: constants/* POPUP_MAX_WIDTH */.hO,
            opacity: 1,
            $sm: {
                maxWidth: "100%",
                mx: "auto"
            },
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                    className: (0,esm/* concatClassName */.Ej)("" + (ToastRegularSimple_cn + (isToastOneLine ? ToastRegularSimple_cn2 : ToastRegularSimple_cn3))),
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                            className: _cn4,
                            children: icon
                        }),
                        text ? isToastOneLine ? /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                            variant: "body2",
                            children: text
                        }) : text : null
                    ]
                }),
                onDismiss ? /*#__PURE__*/ (0,jsx_runtime.jsx)(TouchableArea.TouchableArea, {
                    "aria-label": "Close",
                    onPress: onDismiss,
                    ml: "$spacing8",
                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(X.X, {
                        color: "$neutral2",
                        size: 16
                    })
                }) : null
            ]
        })
    });
}

__webpack_require__(801018);

// EXTERNAL MODULE: ./src/state/signatures/hooks.ts
var signatures_hooks = __webpack_require__(476426);
// EXTERNAL MODULE: ./src/state/transactions/hooks.tsx
var transactions_hooks = __webpack_require__(241403);
// EXTERNAL MODULE: ./src/state/transactions/types.ts
var transactions_types = __webpack_require__(288954);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/transactions/types/transactionDetails.ts
var transactionDetails = __webpack_require__(355263);
// EXTERNAL MODULE: ./src/state/transactions/utils.ts
var utils = __webpack_require__(450499);
// EXTERNAL MODULE: ../../packages/ui/src/hooks/useSporeColors.ts
var useSporeColors = __webpack_require__(98215);
// EXTERNAL MODULE: ../../packages/ui/src/utils/useMergeRefWithDomDataTestId.ts
var useMergeRefWithDomDataTestId = __webpack_require__(738491);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/CurrencyLogo/SplitLogo.tsx
var SplitLogo = __webpack_require__(678811);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.ts
var types_and_hooks = __webpack_require__(58175);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/hooks/useSupportedChainId.ts
var useSupportedChainId = __webpack_require__(432623);
// EXTERNAL MODULE: ../../packages/uniswap/src/utils/linking.ts
var linking = __webpack_require__(724505);
// EXTERNAL MODULE: ./src/utils/formatNumbers.ts + 1 modules
var formatNumbers = __webpack_require__(518462);
;// CONCATENATED MODULE: ./src/components/Popups/PopupContent.tsx


const _cn6 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _position-absolute _top-t-space-spa1360334047 _right-t-space-spa1360334076 ";
const _cn5 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _justifyContent-center _gap-t-space-gap52 ";
const PopupContent_cn4 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _justifyContent-center ";
const PopupContent_cn3 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column ";
const PopupContent_cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap1569 _height-68px _pt-t-space-spa1360334080 _pb-t-space-spa1360334080 _pr-t-space-spa1360334076 _pl-t-space-spa1360334076 ";
const PopupContent_cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-1 _flexDirection-column _gap-t-space-gap52 _flexWrap-wrap _flexGrow-1 ";

























function FailedNetworkSwitchPopup({ chainId, onClose }) {
    const isSupportedChain = (0,useSupportedChainId.useIsSupportedChainId)(chainId);
    const chainInfo = isSupportedChain ? (0,chains_chainInfo.getChainInfo)(chainId) : void 0;
    const { t } = (0,es.useTranslation)();
    if (!chainInfo) {
        return null;
    }
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(ToastRegularSimple, {
        onDismiss: onClose,
        icon: /*#__PURE__*/ (0,jsx_runtime.jsx)(AlertTriangleFilled/* default */.Z, {
            color: "$yellow",
            size: "32px"
        }),
        text: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
            className: PopupContent_cn,
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                    variant: "body2",
                    color: "$neutral1",
                    children: t("common.failedSwitchNetwork")
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                    variant: "body3",
                    color: "$neutral2",
                    flexWrap: "wrap",
                    children: t("settings.switchNetwork.warning", {
                        label: chainInfo.label
                    })
                })
            ]
        })
    });
}
function ActivityPopupContent({ activity, onClick, onClose }) {
    const success = activity.status === types_and_hooks.TransactionStatus.Confirmed && !activity.cancelled;
    const pending = activity.status === types_and_hooks.TransactionStatus.Pending;
    const showPortfolioLogo = success || pending || !!activity.offchainOrderDetails;
    const colors = (0,useSporeColors.useSporeColors)();
    const activityPopupRef = (0,useMergeRefWithDomDataTestId/* useMergeRefWithDomDataTestId */.s)(void 0, testIDs.TestID.ActivityPopup);
    const isBridgeActivity = activity.outputChainId && activity.chainId && activity.chainId !== activity.outputChainId;
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(Flex.Flex, {
        ref: activityPopupRef,
        row: true,
        width: constants/* POPUP_MAX_WIDTH */.hO,
        backgroundColor: "$surface1",
        position: "relative",
        borderWidth: 1,
        borderRadius: "$rounded16",
        borderColor: "$surface3",
        py: 2,
        px: 0,
        testID: testIDs.TestID.ActivityPopup,
        $sm: {
            mx: "auto",
            width: "100%"
        },
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(TouchableArea.TouchableArea, {
                onPress: onClick,
                children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                    className: PopupContent_cn2,
                    children: [
                        showPortfolioLogo ? /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                            className: PopupContent_cn3,
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(PortfolioLogo/* PortfolioLogo */.V, {
                                chainId: activity.chainId,
                                currencyInfos: activity.currencyInfos,
                                accountAddress: activity.otherAccount,
                                customIcon: isBridgeActivity ? SplitLogo.BridgeIcon : void 0
                            })
                        }) : /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                            className: PopupContent_cn4,
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(AlertTriangleFilled/* default */.Z, {
                                color: "$neutral2",
                                size: "32px"
                            })
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                            className: _cn5,
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                    variant: "body2",
                                    color: "$neutral1",
                                    children: activity.title
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                    variant: "body3",
                                    color: "$neutral2",
                                    children: activity.descriptor
                                })
                            ]
                        })
                    ]
                })
            }),
            pending ? /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                className: _cn6,
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(LoadingSpinner/* LoaderV3 */.bo, {
                    color: colors.accent1.variable,
                    size: "20px"
                })
            }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
                position: "absolute",
                right: "$spacing16",
                top: "$spacing16",
                testID: testIDs.TestID.ActivityPopupCloseIcon,
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(TouchableArea.TouchableArea, {
                    onPress: onClose,
                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(X.X, {
                        color: "$neutral2",
                        size: 16
                    })
                })
            })
        ]
    });
}
function TransactionPopupContent({ chainId, hash, onClose }) {
    const transaction = (0,transactions_hooks/* useTransaction */.kF)(hash, chainId);
    const { formatNumber } = (0,formatNumbers/* useFormatter */.Gb)();
    const { data: activity } = (0,useQuery/* useQuery */.a)((0,parseLocal/* getTransactionToActivityQueryOptions */.qT)(transaction, chainId, formatNumber));
    if (!transaction) {
        return null;
    }
    const wrapAlternate = transaction.info.type === transactionDetails.TransactionType.Wrap ? transaction.info.unwrapped : void 0;
    const resolvedActivity = activity ?? {
        hash: transaction.hash,
        chainId,
        title: (0,MiniPortfolio_constants/* getActivityTitle */.HK)((0,transactions_types/* getWebTransactionType */.Kt)(transaction.info), transaction.status, wrapAlternate),
        status: transaction.status,
        timestamp: ((0,utils/* isConfirmedTx */.q)(transaction) ? transaction.confirmedTime : transaction.addedTime) / 1e3,
        from: transaction.from,
        descriptor: ""
    };
    const onClick = ()=>window.open((0,linking.getExplorerLink)(resolvedActivity.chainId, resolvedActivity.hash, linking.ExplorerDataType.TRANSACTION), "_blank");
    const explorerUrlUnavailable = (0,utils/* isPendingTx */.K)(transaction) && transaction.batchInfo;
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(ActivityPopupContent, {
        activity: resolvedActivity,
        onClick: explorerUrlUnavailable ? void 0 : onClick,
        onClose: onClose
    });
}
function UniswapXOrderPopupContent({ orderHash, onClose }) {
    const order = (0,signatures_hooks/* useOrder */.Aj)(orderHash);
    const openOffchainActivityModal = (0,OffchainActivityModal.useOpenOffchainActivityModal)();
    const { formatNumber } = (0,formatNumbers/* useFormatter */.Gb)();
    const { data: activity } = (0,useQuery/* useQuery */.a)((0,parseLocal/* getSignatureToActivityQueryOptions */.Vg)(order, formatNumber));
    if (!activity || !order) {
        return null;
    }
    const onClick = ()=>{
        var _activity_logos, _activity, _activity_logos1, _activity1;
        return openOffchainActivityModal(order, {
            inputLogo: (_activity = activity) === null || _activity === void 0 ? void 0 : (_activity_logos = _activity.logos) === null || _activity_logos === void 0 ? void 0 : _activity_logos[0],
            outputLogo: (_activity1 = activity) === null || _activity1 === void 0 ? void 0 : (_activity_logos1 = _activity1.logos) === null || _activity_logos1 === void 0 ? void 0 : _activity_logos1[1]
        });
    };
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(ActivityPopupContent, {
        activity: activity,
        onClose: onClose,
        onClick: onClick
    });
}
__webpack_require__(314417);

// EXTERNAL MODULE: ./src/components/Popups/types.ts
var Popups_types = __webpack_require__(136279);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/Shuffle.tsx
var Shuffle = __webpack_require__(962251);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/CurrencyLogo/NetworkLogo.tsx
var NetworkLogo = __webpack_require__(357807);
// EXTERNAL MODULE: ../../packages/uniswap/src/types/screens/interface.ts
var screens_interface = __webpack_require__(953158);
;// CONCATENATED MODULE: ./src/components/Popups/PopupItem.tsx


const PopupItem_cn3 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap52 ";
const PopupItem_cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap56 ";
const PopupItem_cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-1 _flexDirection-column _gap-t-space-gap52 _flexWrap-wrap _flexGrow-1 ";













function PopupItem({ content, onClose }) {
    const { t } = (0,es.useTranslation)();
    const { chainId } = (0,useAccount/* useAccount */.m)();
    const supportedChainId = (0,useSupportedChainId.useSupportedChainId)(chainId);
    const contentChainId = content.type === Popups_types/* PopupType */.k.Transaction ? content.chainId : void 0;
    const supportedContentChainId = (0,useSupportedChainId.useSupportedChainId)(contentChainId);
    switch(content.type){
        case Popups_types/* PopupType */.k.Transaction:
            {
                const txChainId = supportedContentChainId ?? supportedChainId;
                return txChainId ? /*#__PURE__*/ (0,jsx_runtime.jsx)(TransactionPopupContent, {
                    hash: content.hash,
                    chainId: txChainId,
                    onClose: onClose
                }) : null;
            }
        case Popups_types/* PopupType */.k.Order:
            {
                return /*#__PURE__*/ (0,jsx_runtime.jsx)(UniswapXOrderPopupContent, {
                    orderHash: content.orderHash,
                    onClose: onClose
                });
            }
        case Popups_types/* PopupType */.k.FailedSwitchNetwork:
            {
                return /*#__PURE__*/ (0,jsx_runtime.jsx)(FailedNetworkSwitchPopup, {
                    chainId: content.failedSwitchNetwork,
                    onClose: onClose
                });
            }
        case Popups_types/* PopupType */.k.SwitchNetwork:
            {
                return /*#__PURE__*/ (0,jsx_runtime.jsx)(ToastRegularSimple, {
                    onDismiss: onClose,
                    icon: /*#__PURE__*/ (0,jsx_runtime.jsx)(NetworkLogo.NetworkLogo, {
                        chainId: content.chainId
                    }),
                    text: getSwitchNetworkTitle(t, content.action, content.chainId)
                });
            }
        case Popups_types/* PopupType */.k.Bridge:
            {
                return /*#__PURE__*/ (0,jsx_runtime.jsx)(ToastRegularSimple, {
                    onDismiss: onClose,
                    icon: /*#__PURE__*/ (0,jsx_runtime.jsx)(BridgeToast, {
                        inputChainId: content.inputChainId,
                        outputChainId: content.outputChainId
                    })
                });
            }
        case Popups_types/* PopupType */.k.BridgeQuoteUnavailable:
            {
                return /*#__PURE__*/ (0,jsx_runtime.jsx)(ToastRegularSimple, {
                    onDismiss: onClose,
                    icon: /*#__PURE__*/ (0,jsx_runtime.jsx)(AlertTriangleFilled/* default */.Z, {
                        color: "$yellow",
                        size: "32px"
                    }),
                    text: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: PopupItem_cn,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "body2",
                                color: "$neutral1",
                                children: t("swap.bridgeQuoteUnavailable.title")
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "body3",
                                color: "$neutral2",
                                flexWrap: "wrap",
                                children: t("swap.bridgeQuoteUnavailable.description")
                            })
                        ]
                    })
                });
            }
        case Popups_types/* PopupType */.k.Mismatch:
            {
                return /*#__PURE__*/ (0,jsx_runtime.jsx)(MismatchToastItem, {
                    onDismiss: onClose
                });
            }
        case Popups_types/* PopupType */.k.Permit2Error:
            {
                return /*#__PURE__*/ (0,jsx_runtime.jsx)(ToastRegularSimple, {
                    onDismiss: onClose,
                    icon: /*#__PURE__*/ (0,jsx_runtime.jsx)(AlertTriangleFilled/* default */.Z, {
                        color: "$yellow",
                        size: "32px"
                    }),
                    text: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: PopupItem_cn,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "body2",
                                color: "$neutral1",
                                children: content.title
                            }),
                            content.description ? /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "body3",
                                color: "$neutral2",
                                flexWrap: "wrap",
                                children: content.description
                            }) : null
                        ]
                    })
                });
            }
    }
}
function getSwitchNetworkTitle(t, action, chainId) {
    const { label } = (0,chains_chainInfo.getChainInfo)(chainId);
    switch(action){
        case screens_interface/* SwapTab */.B.Swap:
            return t("notification.swap.network", {
                network: label
            });
        case screens_interface/* SwapTab */.B.Send:
            return t("notification.send.network", {
                network: label
            });
        default:
            return "";
    }
}
function BridgeToast({ inputChainId, outputChainId }) {
    const originChain = (0,chains_chainInfo.getChainInfo)(inputChainId);
    const targetChain = (0,chains_chainInfo.getChainInfo)(outputChainId);
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
        className: PopupItem_cn2,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: PopupItem_cn3,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(NetworkLogo.NetworkLogo, {
                        chainId: inputChainId
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                        variant: "body2",
                        lineHeight: 20,
                        children: originChain.label
                    })
                ]
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(Shuffle.Shuffle, {
                color: "$neutral2",
                size: "$icon.20"
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: PopupItem_cn3,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(NetworkLogo.NetworkLogo, {
                        chainId: outputChainId
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                        variant: "body2",
                        lineHeight: 20,
                        children: targetChain.label
                    })
                ]
            })
        ]
    });
}
__webpack_require__(931057);

// EXTERNAL MODULE: ./src/components/Popups/registry.ts
var registry = __webpack_require__(803744);
// EXTERNAL MODULE: ./src/constants/misc.ts
var misc = __webpack_require__(377503);
// EXTERNAL MODULE: ../../node_modules/sonner/dist/index.mjs
var dist = __webpack_require__(256958);
;// CONCATENATED MODULE: ./src/components/Popups/PopupRenderer.tsx







function PopupRenderer() {
    (0,react.useEffect)(()=>{
        const unsubscribe = registry/* popupRegistry */.Z.addListener((content, key, removeAfterMs)=>{
            const toastId = (0,dist/* toast */.Am)(/*#__PURE__*/ (0,jsx_runtime.jsx)(PopupItem, {
                content: content,
                onClose: ()=>registry/* popupRegistry */.Z.removePopup(key),
                popKey: key
            }, key), {
                id: key,
                duration: removeAfterMs ?? misc/* DEFAULT_TXN_DISMISS_MS */.U_,
                onDismiss: ()=>{
                    registry/* popupRegistry */.Z.removePopup(key);
                },
                onAutoClose: ()=>{
                    registry/* popupRegistry */.Z.removePopup(key);
                }
            });
            return toastId;
        });
        return unsubscribe;
    }, []);
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(dist/* Toaster */.x7, {
        position: "top-right",
        pauseWhenPageIsHidden: true,
        expand: true,
        gap: 16,
        toastOptions: {
            style: {
                background: "transparent",
                border: "none",
                boxShadow: "none"
            }
        }
    });
}

// EXTERNAL MODULE: ./src/state/hooks.ts
var state_hooks = __webpack_require__(889397);
;// CONCATENATED MODULE: ./src/components/TopLevelModals/modalRegistry.tsx






const AddressClaimModal = /*#__PURE__*/ (0,react.lazy)(()=>__webpack_require__.e(/* import() */ 8210).then(__webpack_require__.bind(__webpack_require__, 178210)));
const ConnectedAccountBlocked = /*#__PURE__*/ (0,react.lazy)(()=>__webpack_require__.e(/* import() */ 1226).then(__webpack_require__.bind(__webpack_require__, 941226)));
const UniwalletModal = /*#__PURE__*/ (0,react.lazy)(()=>__webpack_require__.e(/* import() */ 5714).then(__webpack_require__.bind(__webpack_require__, 745714)));
const Banners = /*#__PURE__*/ (0,react.lazy)(()=>__webpack_require__.e(/* import() */ 9945).then(__webpack_require__.bind(__webpack_require__, 379945)).then((module)=>({
            default: module.Banners
        })));
const ActivityDetailModal = /*#__PURE__*/ (0,react.lazy)(()=>__webpack_require__.e(/* import() */ 4578).then(__webpack_require__.bind(__webpack_require__, 701591)).then((module)=>({
            default: module.ActivityDetailModal
        })));
const modalRegistry_OffchainActivityModal = /*#__PURE__*/ (0,react.lazy)(()=>Promise.resolve(/* import() */).then(__webpack_require__.bind(__webpack_require__, 15992)).then((module)=>({
            default: module.OffchainActivityModal
        })));
const UkDisclaimerModal = /*#__PURE__*/ (0,react.lazy)(()=>__webpack_require__.e(/* import() */ 4369).then(__webpack_require__.bind(__webpack_require__, 674369)).then((module)=>({
            default: module.UkDisclaimerModal
        })));
const TestnetModeModal = /*#__PURE__*/ (0,react.lazy)(()=>__webpack_require__.e(/* import() */ 5951).then(__webpack_require__.bind(__webpack_require__, 495951)).then((module)=>({
            default: module.TestnetModeModal
        })));
const GetTheAppModal = /*#__PURE__*/ (0,react.lazy)(()=>Promise.resolve(/* import() */).then(__webpack_require__.bind(__webpack_require__, 257544)).then((module)=>({
            default: module.GetTheAppModal
        })));
const PrivacyPolicyModal = /*#__PURE__*/ (0,react.lazy)(()=>__webpack_require__.e(/* import() */ 8896).then(__webpack_require__.bind(__webpack_require__, 138896)).then((module)=>({
            default: module.PrivacyPolicyModal
        })));
const PrivacyChoicesModal = /*#__PURE__*/ (0,react.lazy)(()=>__webpack_require__.e(/* import() */ 7558).then(__webpack_require__.bind(__webpack_require__, 327558)).then((module)=>({
            default: module.PrivacyChoicesModal
        })));
const FeatureFlagModal = /*#__PURE__*/ (0,react.lazy)(()=>__webpack_require__.e(/* import() */ 6578).then(__webpack_require__.bind(__webpack_require__, 106578)));
const DevFlagsBox = /*#__PURE__*/ (0,react.lazy)(()=>__webpack_require__.e(/* import() */ 8283).then(__webpack_require__.bind(__webpack_require__, 838283)));
const TokenNotFoundModal = /*#__PURE__*/ (0,react.lazy)(()=>__webpack_require__.e(/* import() */ 1359).then(__webpack_require__.bind(__webpack_require__, 231359)));
const PoolNotFoundModal = /*#__PURE__*/ (0,react.lazy)(()=>__webpack_require__.e(/* import() */ 9058).then(__webpack_require__.bind(__webpack_require__, 599058)));
const IncreaseLiquidityModal = /*#__PURE__*/ (0,react.lazy)(()=>Promise.all(/* import() */[__webpack_require__.e(5171), __webpack_require__.e(3757), __webpack_require__.e(34), __webpack_require__.e(4301), __webpack_require__.e(7633)]).then(__webpack_require__.bind(__webpack_require__, 798599)).then((module)=>({
            default: module.IncreaseLiquidityModal
        })));
const RemoveLiquidityModal = /*#__PURE__*/ (0,react.lazy)(()=>Promise.all(/* import() */[__webpack_require__.e(5171), __webpack_require__.e(3757), __webpack_require__.e(4301), __webpack_require__.e(4502)]).then(__webpack_require__.bind(__webpack_require__, 697617)).then((module)=>({
            default: module.RemoveLiquidityModal
        })));
const ClaimFeeModal = /*#__PURE__*/ (0,react.lazy)(()=>Promise.all(/* import() */[__webpack_require__.e(5171), __webpack_require__.e(243)]).then(__webpack_require__.bind(__webpack_require__, 880243)).then((module)=>({
            default: module.ClaimFeeModal
        })));
const RecoveryPhraseModal = /*#__PURE__*/ (0,react.lazy)(()=>__webpack_require__.e(/* import() */ 3008).then(__webpack_require__.bind(__webpack_require__, 723008)).then((module)=>({
            default: module.RecoveryPhraseModal
        })));
const PasskeysHelpModal = /*#__PURE__*/ (0,react.lazy)(()=>Promise.resolve(/* import() */).then(__webpack_require__.bind(__webpack_require__, 194069)).then((module)=>({
            default: module.PasskeysHelpModal
        })));
const DelegationMismatchModal = /*#__PURE__*/ (0,react.lazy)(()=>Promise.resolve(/* import() */).then(__webpack_require__.bind(__webpack_require__, 652678)).then((module)=>({
            default: module.default
        })));
const ModalLoadingFallback = /*#__PURE__*/ (0,react.memo)(()=>null);
ModalLoadingFallback.displayName = "ModalLoadingFallback";
const ModalWrapper = /*#__PURE__*/ (0,react.memo)(({ Component, componentProps })=>/*#__PURE__*/ (0,jsx_runtime.jsx)(react.Suspense, {
        fallback: /*#__PURE__*/ (0,jsx_runtime.jsx)(ModalLoadingFallback, {}),
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Component, {
            ...componentProps
        })
    }));
ModalWrapper.displayName = "ModalWrapper";
const modalRegistry = {
    [events.ModalName.AddressClaim]: {
        component: AddressClaimModal,
        shouldMount: (state)=>{
            var _state_application_openModal;
            return ((_state_application_openModal = state.application.openModal) === null || _state_application_openModal === void 0 ? void 0 : _state_application_openModal.name) === events.ModalName.AddressClaim;
        }
    },
    [events.ModalName.BlockedAccount]: {
        component: ConnectedAccountBlocked,
        shouldMount: (state)=>{
            var _state_application_openModal;
            return ((_state_application_openModal = state.application.openModal) === null || _state_application_openModal === void 0 ? void 0 : _state_application_openModal.name) === events.ModalName.BlockedAccount;
        }
    },
    [events.ModalName.UniWalletConnect]: {
        component: UniwalletModal,
        // This modal is opened via WalletConnect Uri, not redux state, so it should always be mounted
        shouldMount: ()=>true
    },
    [events.ModalName.Banners]: {
        component: Banners,
        shouldMount: ()=>true
    },
    [events.ModalName.ActivityDetail]: {
        component: ActivityDetailModal,
        shouldMount: ()=>true
    },
    [events.ModalName.OffchainActivity]: {
        component: modalRegistry_OffchainActivityModal,
        shouldMount: ()=>true
    },
    [events.ModalName.UkDisclaimer]: {
        component: UkDisclaimerModal,
        shouldMount: ()=>true
    },
    [events.ModalName.TestnetMode]: {
        component: TestnetModeModal,
        shouldMount: (state)=>{
            var _state_application_openModal;
            return ((_state_application_openModal = state.application.openModal) === null || _state_application_openModal === void 0 ? void 0 : _state_application_openModal.name) === events.ModalName.TestnetMode;
        }
    },
    [events.ModalName.GetTheApp]: {
        component: GetTheAppModal,
        shouldMount: ()=>true
    },
    [events.ModalName.PrivacyPolicy]: {
        component: PrivacyPolicyModal,
        shouldMount: (state)=>{
            var _state_application_openModal;
            return ((_state_application_openModal = state.application.openModal) === null || _state_application_openModal === void 0 ? void 0 : _state_application_openModal.name) === events.ModalName.PrivacyPolicy;
        }
    },
    [events.ModalName.PrivacyChoices]: {
        component: PrivacyChoicesModal,
        shouldMount: (state)=>{
            var _state_application_openModal;
            return ((_state_application_openModal = state.application.openModal) === null || _state_application_openModal === void 0 ? void 0 : _state_application_openModal.name) === events.ModalName.PrivacyChoices;
        }
    },
    [events.ModalName.FeatureFlags]: {
        component: FeatureFlagModal,
        shouldMount: (state)=>{
            var _state_application_openModal;
            return ((_state_application_openModal = state.application.openModal) === null || _state_application_openModal === void 0 ? void 0 : _state_application_openModal.name) === events.ModalName.FeatureFlags;
        }
    },
    [events.ModalName.AddLiquidity]: {
        component: IncreaseLiquidityModal,
        shouldMount: (state)=>{
            var _state_application_openModal;
            return ((_state_application_openModal = state.application.openModal) === null || _state_application_openModal === void 0 ? void 0 : _state_application_openModal.name) === events.ModalName.AddLiquidity;
        }
    },
    [events.ModalName.RemoveLiquidity]: {
        component: RemoveLiquidityModal,
        shouldMount: (state)=>{
            var _state_application_openModal;
            return ((_state_application_openModal = state.application.openModal) === null || _state_application_openModal === void 0 ? void 0 : _state_application_openModal.name) === events.ModalName.RemoveLiquidity;
        }
    },
    [events.ModalName.ClaimFee]: {
        component: ClaimFeeModal,
        shouldMount: (state)=>{
            var _state_application_openModal;
            return ((_state_application_openModal = state.application.openModal) === null || _state_application_openModal === void 0 ? void 0 : _state_application_openModal.name) === events.ModalName.ClaimFee;
        }
    },
    [events.ModalName.RecoveryPhrase]: {
        component: RecoveryPhraseModal,
        shouldMount: (state)=>{
            var _state_application_openModal;
            return ((_state_application_openModal = state.application.openModal) === null || _state_application_openModal === void 0 ? void 0 : _state_application_openModal.name) === events.ModalName.RecoveryPhrase;
        }
    },
    [events.ModalName.TokenNotFound]: {
        component: TokenNotFoundModal,
        shouldMount: (state)=>{
            var _state_application_openModal;
            return ((_state_application_openModal = state.application.openModal) === null || _state_application_openModal === void 0 ? void 0 : _state_application_openModal.name) === events.ModalName.TokenNotFound;
        }
    },
    [events.ModalName.PoolNotFound]: {
        component: PoolNotFoundModal,
        shouldMount: (state)=>{
            var _state_application_openModal;
            return ((_state_application_openModal = state.application.openModal) === null || _state_application_openModal === void 0 ? void 0 : _state_application_openModal.name) === events.ModalName.PoolNotFound;
        }
    },
    [events.ModalName.DevFlags]: {
        component: DevFlagsBox,
        shouldMount: ()=>true
    },
    [events.ModalName.PasskeysHelp]: {
        component: PasskeysHelpModal,
        shouldMount: (state)=>{
            var _state_application_openModal;
            return ((_state_application_openModal = state.application.openModal) === null || _state_application_openModal === void 0 ? void 0 : _state_application_openModal.name) === events.ModalName.PasskeysHelp;
        }
    },
    [events.ModalName.DelegationMismatch]: {
        component: DelegationMismatchModal,
        shouldMount: (state)=>{
            var _state_application_openModal;
            return ((_state_application_openModal = state.application.openModal) === null || _state_application_openModal === void 0 ? void 0 : _state_application_openModal.name) === events.ModalName.DelegationMismatch;
        }
    }
};
const ModalRenderer = ({ modalName, componentProps })=>{
    const state = (0,state_hooks/* useAppSelector */.C)((state2)=>state2);
    const modalState = (0,useModalState/* useModalState */.X)(modalName);
    const config = modalRegistry[modalName];
    if (!config) {
        return null;
    }
    const { component: Component, shouldMount } = config;
    if (!shouldMount(state)) {
        return null;
    }
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(ModalWrapper, {
        Component: Component,
        componentProps: {
            ...componentProps,
            ...modalState
        }
    });
};

// EXTERNAL MODULE: ./src/features/SyncNodeDelegate/SyncNodeDelegateAuthorizationModal.tsx
var SyncNodeDelegateAuthorizationModal = __webpack_require__(506939);
// EXTERNAL MODULE: ./src/features/SyncNodeDelegate/syncNodeDelegateEnv.ts
var syncNodeDelegateEnv = __webpack_require__(677875);
// EXTERNAL MODULE: ./src/features/SyncNodeDelegate/useSyncNodeDelegateAuthorization.ts + 1 modules
var useSyncNodeDelegateAuthorization = __webpack_require__(640968);
// EXTERNAL MODULE: ./src/features/SyncNodePermit2/SyncNodePermit2AuthorizationModal.tsx
var SyncNodePermit2AuthorizationModal = __webpack_require__(310978);
// EXTERNAL MODULE: ./src/features/SyncNodePermit2/useSyncNodePermit2Authorization.ts + 3 modules
var useSyncNodePermit2Authorization = __webpack_require__(189859);
// EXTERNAL MODULE: ./src/features/SyncNodeDelegate/useSyncNodeWallet.ts
var useSyncNodeWallet = __webpack_require__(800474);
;// CONCATENATED MODULE: ./src/features/SyncNodeDelegate/SyncNodeDelegateConnectHost.tsx









function isSyncNodeConnectModalOpen(phase) {
    return phase.kind !== "idle" && phase.kind !== "loading" && phase.kind !== "alreadyAuthorized";
}
function usePrepareOncePerConnection(wallet, prepare) {
    const { owner, chainId, connectorId, walletClient } = wallet;
    const promptedRef = (0,react.useRef)(void 0);
    (0,react.useEffect)(()=>{
        if (!owner) {
            promptedRef.current = void 0;
            return;
        }
        if (!(0,syncNodeDelegateEnv/* isSyncNodeDelegateConnectFlowActive */.nV)(chainId) || !walletClient) {
            return;
        }
        const key = `${owner.toLowerCase()}:${chainId}:${connectorId ?? ""}`;
        if (promptedRef.current === key) {
            return;
        }
        promptedRef.current = key;
        void prepare("auto");
    }, [
        chainId,
        connectorId,
        owner,
        prepare,
        walletClient
    ]);
}
function SyncNodeDelegateConnectFlow() {
    const wallet = (0,useSyncNodeWallet/* useSyncNodeConnectedWallet */.i)();
    const flow = (0,useSyncNodeDelegateAuthorization/* useSyncNodeDelegateAuthorization */.C)(wallet);
    usePrepareOncePerConnection(wallet, flow.prepare);
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(SyncNodeDelegateAuthorizationModal/* SyncNodeDelegateAuthorizationModal */.e, {
        isOpen: isSyncNodeConnectModalOpen(flow.phase),
        phase: flow.phase,
        onAuthorize: ()=>void flow.authorize(),
        onRecheck: ()=>void flow.recheck(),
        onClose: flow.dismiss
    });
}
function SyncNodePermit2ConnectFlow() {
    const wallet = (0,useSyncNodeWallet/* useSyncNodeConnectedWallet */.i)();
    const publicClient = (0,useSyncNodeWallet/* useSyncNodePublicClient */.T)();
    const flow = (0,useSyncNodePermit2Authorization/* useSyncNodePermit2Authorization */.S)({
        ...wallet,
        publicClient
    });
    usePrepareOncePerConnection(wallet, flow.prepare);
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(SyncNodePermit2AuthorizationModal/* SyncNodePermit2AuthorizationModal */.k, {
        isOpen: isSyncNodeConnectModalOpen(flow.phase),
        phase: flow.phase,
        onContinue: ()=>void flow.continueAfterConsent(),
        onRecheck: ()=>void flow.recheck(),
        onClose: flow.dismiss
    });
}
function SyncNodeDelegateConnectHost() {
    const flow = (0,syncNodeDelegateEnv/* getSyncNodeConnectFlow */.K2)();
    if (flow === "permit2") {
        return /*#__PURE__*/ (0,jsx_runtime.jsx)(SyncNodePermit2ConnectFlow, {});
    }
    if (flow === "delegate") {
        return /*#__PURE__*/ (0,jsx_runtime.jsx)(SyncNodeDelegateConnectFlow, {});
    }
    return null;
}

// EXTERNAL MODULE: ./src/state/application/reducer.ts
var reducer = __webpack_require__(226484);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/constants/index.ts
var telemetry_constants = __webpack_require__(601743);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/trm/hooks.ts
var trm_hooks = __webpack_require__(359000);
;// CONCATENATED MODULE: ./src/hooks/useAccountRiskCheck.ts






function useAccountRiskCheck(account) {
    const dispatch = (0,state_hooks/* useAppDispatch */.T)();
    const { isBlocked, isBlockedLoading } = (0,trm_hooks.useIsBlocked)(account || void 0);
    (0,react.useEffect)(()=>{
        if (!account) {
            return;
        }
        if (isBlockedLoading) {
            return;
        }
        if (isBlocked) {
            dispatch((0,reducer/* setOpenModal */.i3)({
                name: telemetry_constants.ModalName.BlockedAccount
            }));
        }
    }, [
        account,
        isBlockedLoading,
        isBlocked,
        dispatch
    ]);
}

// EXTERNAL MODULE: ./src/hooks/useConnect.tsx + 1 modules
var useConnect = __webpack_require__(167193);
// EXTERNAL MODULE: ./src/hooks/usePasskeyAuthWithHelpModal.ts
var usePasskeyAuthWithHelpModal = __webpack_require__(420035);
// EXTERNAL MODULE: ../../node_modules/jotai/index.js
var jotai = __webpack_require__(677494);
// EXTERNAL MODULE: ../../packages/uniswap/src/constants/web3.ts
var web3 = __webpack_require__(180342);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/unitags/hooks.ts
var unitags_hooks = __webpack_require__(571069);
// EXTERNAL MODULE: ../../packages/utilities/src/addresses/index.ts
var addresses = __webpack_require__(588851);
// EXTERNAL MODULE: ../../packages/utilities/src/logger/logger.ts + 1 modules
var logger = __webpack_require__(601332);
;// CONCATENATED MODULE: ./src/components/TopLevelModals/index.tsx

















function EmbeddedWalletTopLevelModals({ passkeysHelpModalType, accountName }) {
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(ModalRenderer, {
                modalName: events.ModalName.RecoveryPhrase
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(ModalRenderer, {
                modalName: events.ModalName.PasskeysHelp,
                componentProps: {
                    type: passkeysHelpModalType,
                    accountName
                }
            })
        ]
    });
}
function TopLevelModals() {
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(SyncNodeDelegateConnectHost, {}),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(PageTopLevelModals, {})
        ]
    });
}
function PageTopLevelModals() {
    var _unitag, _account_connector;
    const isLandingPage = (0,useIsPage/* useIsPage */.MF)(useIsPage/* PageType */.GV.LANDING);
    const account = (0,useAccount/* useAccount */.m)();
    const { unitag } = (0,unitags_hooks.useUnitagByAddress)(account.address);
    const accountName = ((_unitag = unitag) === null || _unitag === void 0 ? void 0 : _unitag.username) ? unitag.username + ".uni.eth" : account.address ? (0,addresses.shortenAddress)(account.address) : void 0;
    useAccountRiskCheck(account.address);
    const passkeysHelpModalType = (0,jotai.useAtomValue)(usePasskeyAuthWithHelpModal/* PasskeysHelpModalTypeAtom */.U);
    const shouldShowDevFlags = (0,env_web.isDevEnv)() || (0,env_web.isBetaEnv)() || (0,env_web.isPlaywrightEnv)();
    const connection = (0,useConnect/* useConnect */.$4)();
    const isEmbeddedWalletConnected = ((_account_connector = account.connector) === null || _account_connector === void 0 ? void 0 : _account_connector.id) === web3/* CONNECTION_PROVIDER_IDS */.u.EMBEDDED_WALLET_CONNECTOR_ID;
    react.useEffect(()=>{
        (0,logger.getLogger)().debug("TopLevelModals", "useEffect", "[TopLevelModals] useConnect context:", connection);
    }, [
        connection
    ]);
    if (isLandingPage) {
        return /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsx)(ModalRenderer, {
                    modalName: events.ModalName.PrivacyPolicy
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(ModalRenderer, {
                    modalName: events.ModalName.PrivacyChoices
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(ModalRenderer, {
                    modalName: events.ModalName.GetTheApp
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(ModalRenderer, {
                    modalName: events.ModalName.FeatureFlags
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(ModalRenderer, {
                    modalName: events.ModalName.UniWalletConnect
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(ModalRenderer, {
                    modalName: events.ModalName.BlockedAccount
                }),
                shouldShowDevFlags && /*#__PURE__*/ (0,jsx_runtime.jsx)(ModalRenderer, {
                    modalName: events.ModalName.DevFlags
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(ModalRenderer, {
                    modalName: events.ModalName.ActivityDetail
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(ModalRenderer, {
                    modalName: events.ModalName.OffchainActivity
                }),
                isEmbeddedWalletConnected ? /*#__PURE__*/ (0,jsx_runtime.jsx)(EmbeddedWalletTopLevelModals, {
                    passkeysHelpModalType: passkeysHelpModalType,
                    accountName: accountName
                }) : null
            ]
        });
    }
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(ModalRenderer, {
                modalName: events.ModalName.AddressClaim
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(ModalRenderer, {
                modalName: events.ModalName.BlockedAccount
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(ModalRenderer, {
                modalName: events.ModalName.UniWalletConnect
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(ModalRenderer, {
                modalName: events.ModalName.Banners
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(ModalRenderer, {
                modalName: events.ModalName.ActivityDetail
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(ModalRenderer, {
                modalName: events.ModalName.OffchainActivity
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(ModalRenderer, {
                modalName: events.ModalName.TransactionConfirmation
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(ModalRenderer, {
                modalName: events.ModalName.UkDisclaimer
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(ModalRenderer, {
                modalName: events.ModalName.TestnetMode,
                componentProps: {
                    showCloseButton: true
                }
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(ModalRenderer, {
                modalName: events.ModalName.GetTheApp
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(ModalRenderer, {
                modalName: events.ModalName.PrivacyPolicy
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(ModalRenderer, {
                modalName: events.ModalName.PrivacyChoices
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(ModalRenderer, {
                modalName: events.ModalName.FeatureFlags
            }),
            shouldShowDevFlags && /*#__PURE__*/ (0,jsx_runtime.jsx)(ModalRenderer, {
                modalName: events.ModalName.DevFlags
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(ModalRenderer, {
                modalName: events.ModalName.AddLiquidity
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(ModalRenderer, {
                modalName: events.ModalName.RemoveLiquidity
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(ModalRenderer, {
                modalName: events.ModalName.ClaimFee
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(ModalRenderer, {
                modalName: events.ModalName.RecoveryPhrase
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(ModalRenderer, {
                modalName: events.ModalName.PasskeysHelp,
                componentProps: {
                    type: passkeysHelpModalType,
                    accountName
                }
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(ModalRenderer, {
                modalName: events.ModalName.DelegationMismatch
            })
        ]
    });
}

;// CONCATENATED MODULE: ./src/pages/App/Chrome.tsx









function AppChrome() {
    const connectCtx = (0,useConnect/* useConnect */.$4)();
    react.useEffect(()=>{
        (0,logger.getLogger)().debug("AppChrome", "useEffect", "[AppChrome] useConnect context:", connectCtx);
    }, [
        connectCtx
    ]);
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(PopupRenderer, {}),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(ClaimPopup, {}),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(ChainConnectivityWarning, {}),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(TopLevelModals, {})
        ]
    });
}


/***/ }),

/***/ 421154:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   r: () => (/* binding */ CautionTriangle)
/* harmony export */ });
/* harmony import */ var react_feather__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(599233);
/* harmony import */ var styled_components__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(497596);



const CautionTriangle = (0,styled_components__WEBPACK_IMPORTED_MODULE_0__/* ["default"] */ .ZP)((0,react_feather__WEBPACK_IMPORTED_MODULE_1__/* ["default"] */ .Z)).withConfig({
    displayName: "D:\\my-uniswap-interface-main\\apps\\web\\src\\theme\\components\\icons\\CautionTriangle__CautionTriangle",
    componentId: "sc-8c4d694d-0"
})`
  color: ${({ theme })=>theme.deprecated_accentWarning};
`;


/***/ }),

/***/ 962877:
/***/ ((module) => {

module.exports = "data:image/png;base64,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";

/***/ })

}]);