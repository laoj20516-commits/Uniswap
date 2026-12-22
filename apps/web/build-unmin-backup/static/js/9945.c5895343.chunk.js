"use strict";
(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[9945],{

/***/ 870402:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 111054:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 274808:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 379945:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

// ESM COMPAT FLAG
__webpack_require__.r(__webpack_exports__);

// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  Banners: () => (/* binding */ Banners)
});

// EXTERNAL MODULE: ../../node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(384250);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/events.ts
var events = __webpack_require__(478350);
// EXTERNAL MODULE: ../../node_modules/styled-components/dist/styled-components.browser.esm.js + 2 modules
var styled_components_browser_esm = __webpack_require__(497596);
// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
// EXTERNAL MODULE: ../../node_modules/prop-types/index.js
var prop_types = __webpack_require__(63411);
var prop_types_default = /*#__PURE__*/__webpack_require__.n(prop_types);
;// CONCATENATED MODULE: ../../node_modules/react-feather/dist/icons/globe.js
function _extends(){return _extends=Object.assign||function(target){for(var i=1;i<arguments.length;i++){var source=arguments[i];for(var key in source)Object.prototype.hasOwnProperty.call(source,key)&&(target[key]=source[key])}return target},_extends.apply(this,arguments)}function _objectWithoutProperties(source,excluded){if(null==source)return{};var key,i,target=_objectWithoutPropertiesLoose(source,excluded);if(Object.getOwnPropertySymbols){var sourceSymbolKeys=Object.getOwnPropertySymbols(source);for(i=0;i<sourceSymbolKeys.length;i++)key=sourceSymbolKeys[i],excluded.indexOf(key)>=0||Object.prototype.propertyIsEnumerable.call(source,key)&&(target[key]=source[key])}return target}function _objectWithoutPropertiesLoose(source,excluded){if(null==source)return{};var key,i,target={},sourceKeys=Object.keys(source);for(i=0;i<sourceKeys.length;i++)key=sourceKeys[i],excluded.indexOf(key)>=0||(target[key]=source[key]);return target}var Globe=(0,react.forwardRef)((function(_ref,ref){var _ref$color=_ref.color,color=void 0===_ref$color?"currentColor":_ref$color,_ref$size=_ref.size,size=void 0===_ref$size?24:_ref$size,rest=_objectWithoutProperties(_ref,["color","size"]);return react.createElement("svg",_extends({ref:ref,xmlns:"http://www.w3.org/2000/svg",width:size,height:size,viewBox:"0 0 24 24",fill:"none",stroke:color,strokeWidth:"2",strokeLinecap:"round",strokeLinejoin:"round"},rest),react.createElement("circle",{cx:"12",cy:"12",r:"10"}),react.createElement("line",{x1:"2",y1:"12",x2:"22",y2:"12"}),react.createElement("path",{d:"M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"}))}));Globe.propTypes={color:(prop_types_default()).string,size:prop_types_default().oneOfType([(prop_types_default()).string,(prop_types_default()).number])},Globe.displayName="Globe";/* harmony default export */ const globe = (Globe);
// EXTERNAL MODULE: ../../node_modules/react-i18next/dist/es/index.js + 15 modules
var es = __webpack_require__(439891);
// EXTERNAL MODULE: ./src/theme/components/Links.tsx + 1 modules
var Links = __webpack_require__(974752);
// EXTERNAL MODULE: ../../node_modules/tsafe/index.js
var tsafe = __webpack_require__(114920);
// EXTERNAL MODULE: ../../packages/ui/src/components/buttons/IconButton/IconButton.tsx + 1 modules
var IconButton = __webpack_require__(96841);
// EXTERNAL MODULE: ../../packages/ui/src/components/layout/Flex.tsx
var Flex = __webpack_require__(27026);
// EXTERNAL MODULE: ../../packages/ui/src/components/text/Text.tsx + 1 modules
var Text = __webpack_require__(820503);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/X.tsx
var X = __webpack_require__(680754);
// EXTERNAL MODULE: ../../packages/ui/src/theme/zIndexes.ts
var zIndexes = __webpack_require__(473157);
// EXTERNAL MODULE: ../../packages/ui/src/theme/shadows.ts
var shadows = __webpack_require__(623795);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/hooks/useEnabledChains.ts + 1 modules
var useEnabledChains = __webpack_require__(974077);
// EXTERNAL MODULE: ./src/utils/chainParams.ts
var chainParams = __webpack_require__(619887);
;// CONCATENATED MODULE: ./src/components/Banner/Outage/outageBannerTestIds.ts

const outageBannerCloseTestIds = {
    uniswap: {
        legacy: "uniswap-outage-banner",
        close: "uniswap-outage-banner-close"
    },
    monad: {
        legacy: "monad-outage-banner",
        close: "monad-outage-banner-close"
    }
};

;// CONCATENATED MODULE: ./src/components/Banner/Outage/OutageBanner.tsx


const _cn3 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexDirection-column _gap-t-space-spa94665587 _pt-10px _pr-10px _pb-10px _pl-10px _flexShrink-1  _maxWidth-_xs_270px";
const _cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _pt-t-space-spa94665593 _pr-t-space-spa94665593 _pb-t-space-spa94665593 _pl-t-space-spa94665593 _borderTopLeftRadius-t-radius-ro291586424 _borderTopRightRadius-t-radius-ro291586424 _borderBottomRightRadius-t-radius-ro291586424 _borderBottomLeftRadius-t-radius-ro291586424 _height-10037 ";
const _cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _position-absolute _right-6px _top-8px _zIndex-1 ";













function getOutageBannerSessionStorageKey(chainId) {
    return `hideOutageBanner-${chainId}`;
}
function OutageBannerCloseButton({ onPress, "data-testid": dataTestIdLegacy, "data-testid-close": dataTestIdClose }) {
    return /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
        className: _cn,
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(IconButton/* IconButton */.h, {
            size: "xxsmall",
            emphasis: "secondary",
            icon: /*#__PURE__*/ (0,jsx_runtime.jsx)(X.X, {}),
            onPress: onPress,
            "data-testid": dataTestIdLegacy,
            "data-testid-close": dataTestIdClose
        })
    });
}
function OutageBanner({ chainId, version }) {
    const [hidden, setHidden] = (0,react.useState)(false);
    const theme = (0,styled_components_browser_esm/* useTheme */.Fg)();
    const versionName = version ? version.toString().toLowerCase() + " data" : "Data";
    const { defaultChainId } = (0,useEnabledChains.useEnabledChains)();
    const chainName = (0,tsafe.capitalize)((0,chainParams/* getChainUrlParam */.C)(chainId ?? defaultChainId));
    const versionDescription = version ? " " + version.toString().toLowerCase() : "";
    const shadowProps = (0,shadows/* useShadowPropsShort */.Y6)();
    if (hidden) {
        return null;
    }
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
        width: 360,
        maxWidth: "95%",
        backgroundColor: theme.surface1,
        zIndex: zIndexes/* zIndexes */.U.sticky,
        borderRadius: "$rounded20",
        borderStyle: "solid",
        borderWidth: 1.3,
        borderColor: theme.surface3,
        "$platform-web": {
            position: "fixed",
            bottom: 40,
            right: 20,
            ...shadowProps["$platform-web"] || {}
        },
        $lg: {
            bottom: 62
        },
        $sm: {
            bottom: 80
        },
        $xs: {
            right: 10,
            left: 10
        },
        children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
            className: _cn2,
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
                    centered: true,
                    m: "$spacing12",
                    mr: "$spacing6",
                    height: 45,
                    width: 45,
                    backgroundColor: theme.warning2,
                    borderRadius: "$rounded12",
                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(globe, {
                        size: 28,
                        color: theme.warning
                    })
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                    className: _cn3,
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                            variant: "body2",
                            color: theme.neutral1,
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                i18nKey: "outageBanner.title",
                                values: {
                                    versionName
                                }
                            })
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                            variant: "body3",
                            color: theme.neutral2,
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                i18nKey: "outageBanner.message",
                                values: {
                                    chainName,
                                    versionDescription
                                }
                            })
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                            variant: "body3",
                            color: theme.neutral2,
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                i18nKey: "outageBanner.message.sub"
                            })
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Links/* ExternalLink */.d, {
                            href: "https://support.uniswap.org/hc/en-us/articles/23952001935373-Subgraph-downtime",
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "body3",
                                color: theme.accent1,
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                    i18nKey: "common.button.learn"
                                })
                            })
                        })
                    ]
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(OutageBannerCloseButton, {
                    "data-testid": outageBannerCloseTestIds.uniswap.legacy,
                    "data-testid-close": outageBannerCloseTestIds.uniswap.close,
                    onPress: ()=>{
                        setHidden(true);
                        sessionStorage.setItem(getOutageBannerSessionStorageKey(chainId), "true");
                    }
                })
            ]
        })
    });
}
__webpack_require__(870402);

;// CONCATENATED MODULE: ./src/components/Banner/Outage/MonadOutageBanner.tsx


const MonadOutageBanner_cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexDirection-column _gap-t-space-spa94665587 _pt-10px _pr-10px _pb-10px _pl-10px _flexShrink-1  _maxWidth-_xs_270px";
const MonadOutageBanner_cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _pt-t-space-spa94665593 _pr-t-space-spa94665593 _pb-t-space-spa94665593 _pl-t-space-spa94665593 _borderTopLeftRadius-t-radius-ro291586424 _borderTopRightRadius-t-radius-ro291586424 _borderBottomRightRadius-t-radius-ro291586424 _borderBottomLeftRadius-t-radius-ro291586424 _height-10037 ";








function MonadOutageBanner() {
    const { t } = (0,es.useTranslation)();
    const [hidden, setHidden] = (0,react.useState)(false);
    const theme = (0,styled_components_browser_esm/* useTheme */.Fg)();
    if (hidden) {
        return null;
    }
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
        width: 360,
        maxWidth: "95%",
        "$platform-web": {
            position: "fixed"
        },
        bottom: 40,
        right: 20,
        backgroundColor: theme.surface2,
        zIndex: zIndexes/* zIndexes */.U.sticky,
        borderRadius: "$rounded20",
        borderStyle: "solid",
        borderWidth: 1.3,
        borderColor: theme.surface3,
        $lg: {
            bottom: 62
        },
        $sm: {
            bottom: 80
        },
        $xs: {
            right: 10,
            left: 10
        },
        children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
            className: MonadOutageBanner_cn,
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
                    centered: true,
                    m: "$spacing12",
                    mr: "spacing6",
                    height: 45,
                    width: 45,
                    backgroundColor: theme.warning2,
                    borderRadius: "$rounded12",
                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(globe, {
                        size: 28,
                        color: theme.warning2
                    })
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                    className: MonadOutageBanner_cn2,
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                            variant: "body2",
                            color: theme.neutral1,
                            children: t("home.banner.testnetMode.outage.monad.title")
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                            variant: "body3",
                            color: theme.neutral2,
                            children: t("home.banner.testnetMode.outage.monad.description")
                        })
                    ]
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(OutageBannerCloseButton, {
                    "data-testid": outageBannerCloseTestIds.monad.legacy,
                    "data-testid-close": outageBannerCloseTestIds.monad.close,
                    onPress: ()=>{
                        setHidden(true);
                    }
                })
            ]
        })
    });
}
__webpack_require__(111054);

// EXTERNAL MODULE: ../../node_modules/react-router/dist/index.js
var dist = __webpack_require__(656894);
// EXTERNAL MODULE: ../../node_modules/@tamagui/web/dist/esm/styled.mjs + 2 modules
var styled = __webpack_require__(56250);
// EXTERNAL MODULE: ../../packages/ui/src/components/buttons/Button/Button.tsx
var Button = __webpack_require__(725563);
// EXTERNAL MODULE: ../../node_modules/react-native-svg/lib/module/index.js + 14 modules
var lib_module = __webpack_require__(7182);
// EXTERNAL MODULE: ../../packages/ui/src/components/factories/createIcon.tsx + 1 modules
var createIcon = __webpack_require__(619695);
;// CONCATENATED MODULE: ../../packages/ui/src/components/icons/CoinStack.tsx




const [CoinStack, AnimatedCoinStack] = (0,createIcon/* createIcon */.I)({
    name: "CoinStack",
    getIcon: (props)=>/*#__PURE__*/ (0,jsx_runtime.jsxs)(lib_module/* Svg */.ny, {
            viewBox: "0 0 23 24",
            fill: "none",
            ...props,
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Path */.y$, {
                    d: "M17.3293 11.0072C17.1985 11.0072 17.0801 10.9215 17.0428 10.7992L16.5817 9.22128C16.1643 7.77178 15.0118 6.64642 13.5353 6.23665L11.9217 5.78407C11.766 5.74126 11.6725 5.58224 11.7161 5.42934C11.741 5.33148 11.822 5.25809 11.9217 5.22751L13.5353 4.77492C15.0118 4.36514 16.1643 3.23979 16.5817 1.79029L17.0428 0.212363C17.0864 0.0594624 17.2484 -0.0322791 17.4103 0.0105331C17.51 0.0411132 17.5848 0.114507 17.6159 0.212363L18.0769 1.79029C18.4943 3.23979 19.6469 4.36514 21.1234 4.77492L22.737 5.22751C22.8927 5.28867 22.9675 5.46603 22.9052 5.61893C22.874 5.69233 22.8117 5.75349 22.737 5.78407L21.1234 6.23665C19.6469 6.64642 18.4943 7.77789 18.0769 9.22128L17.6159 10.7992C17.5785 10.9215 17.4602 11.0072 17.3293 11.0072ZM13.4792 10.946L13.6225 10.4689C13.7471 10.0347 14.096 9.69833 14.5383 9.57601L15.0242 9.44145C15.0741 9.4231 15.0928 9.36806 15.0741 9.32525C15.0616 9.30078 15.0492 9.28855 15.0242 9.27632L14.5383 9.14176C14.096 9.01944 13.7471 8.68307 13.6225 8.24883L13.4792 7.77178C13.4668 7.72285 13.4169 7.69838 13.367 7.71061C13.3359 7.71673 13.3172 7.7412 13.3048 7.77178L13.1677 8.24883C13.0431 8.68307 12.6942 9.01944 12.2519 9.14176L11.766 9.27632C11.7161 9.28855 11.6912 9.33748 11.7036 9.38641C11.7099 9.41699 11.7348 9.43533 11.766 9.44757L12.2519 9.58212C12.6942 9.70444 13.0431 10.0408 13.1677 10.4751L13.3048 10.9521C13.3172 11.001 13.3671 11.0255 13.4169 11.0133C13.448 11.0072 13.4668 10.9827 13.4792 10.9521V10.946Z",
                    fill: "currentColor"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Path */.y$, {
                    d: "M12.052 3.55437C10.7236 3.02128 9.0065 2.7541 7.2894 2.7541C3.68035 2.7541 0.0712891 3.93441 0.0712891 6.28327C0.0712891 8.65573 3.68035 9.81244 7.2894 9.81244C8.25257 9.81244 9.21574 9.73005 10.1103 9.56416C10.028 8.85051 10.4168 8.00326 11.3437 7.75821L11.6683 7.66835L11.7529 7.37362L11.4834 7.29801C10.5042 7.02554 9.89331 6.02591 10.1658 5.0266C10.3547 4.31953 10.9118 3.88866 11.4433 3.72561L11.4621 3.71983L12.052 3.55437Z",
                    fill: "currentColor"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Path */.y$, {
                    d: "M13.262 10.8024L13.1677 10.4751C13.1667 10.4717 13.166 10.4684 13.165 10.465C13.373 10.3677 13.5718 10.2643 13.7613 10.1552C13.7535 10.168 13.7458 10.181 13.7384 10.194C13.7124 10.2399 13.689 10.2877 13.6688 10.3369C13.6511 10.3798 13.6355 10.4238 13.6225 10.4689L13.528 10.7847C13.4388 10.7899 13.3501 10.7958 13.262 10.8024Z",
                    fill: "currentColor"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Path */.y$, {
                    d: "M13.5871 8.13011C13.4269 8.269 13.2485 8.39919 13.0542 8.52072C13.077 8.48029 13.0976 8.43851 13.116 8.39551L13.1191 8.3881C13.138 8.34301 13.1541 8.29643 13.1677 8.24883L13.3048 7.77178C13.3172 7.7412 13.3359 7.71673 13.367 7.71061C13.4169 7.69838 13.4668 7.72285 13.4792 7.77178L13.5871 8.13011Z",
                    fill: "currentColor"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Path */.y$, {
                    d: "M13.7319 12.5566C13.751 12.5529 13.7699 12.5488 13.7884 12.5446C14.025 12.5331 14.2649 12.5272 14.5075 12.5272C18.4895 12.5272 21.7256 14.1089 21.7256 16.0564C21.7256 18.004 18.4895 19.5856 14.5075 19.5856C10.5255 19.5856 7.2894 18.004 7.2894 16.0564C7.2894 14.3186 9.8661 12.8721 13.2502 12.5808C13.4142 12.595 13.5774 12.5867 13.7319 12.5566Z",
                    fill: "currentColor"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Path */.y$, {
                    d: "M6.24278 22.7842C5.74954 22.1114 5.48487 21.3325 5.48487 20.4708V20.0813C3.19914 19.8688 1.33446 19.2197 0.0712891 18.2518V19.2905C0.0712891 21.4269 3.01869 22.5836 6.24278 22.7842Z",
                    fill: "currentColor"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Path */.y$, {
                    d: "M5.521 15.7021C5.521 15.6903 5.521 15.6786 5.53297 15.6669H5.521C3.2112 15.4662 1.33446 14.8171 0.0712891 13.8374V14.8761C0.0712891 16.8472 2.57357 17.9803 5.48487 18.3108V16.0564C5.48487 15.9384 5.49694 15.8201 5.521 15.7021Z",
                    fill: "currentColor"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Path */.y$, {
                    d: "M6.1706 13.9436C6.9646 12.8105 8.39618 11.9017 10.2248 11.3469C9.32251 11.5004 8.33603 11.5829 7.2894 11.5829C4.17358 11.5829 1.64724 10.8747 0.0712891 9.65899V10.4617C0.0712891 12.5863 2.97057 13.7429 6.1706 13.9436Z",
                    fill: "currentColor"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Path */.y$, {
                    d: "M7.2894 19.3141C8.91348 20.5771 11.4879 21.3561 14.5075 21.3561C17.5271 21.3561 20.1016 20.5771 21.7256 19.3141V20.4708C21.7256 22.8197 18.1166 24 14.5075 24C10.8985 24 7.2894 22.8197 7.2894 20.4708V19.3141Z",
                    fill: "currentColor"
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Path */.y$, {
                    d: "M21.958 1.83864L21.8646 2.15668C21.8583 2.17502 21.8459 2.19337 21.8272 2.19337C21.796 2.2056 21.7586 2.18726 21.7524 2.15668L21.6589 1.83864C21.5717 1.55119 21.3412 1.32489 21.0484 1.24538L20.7244 1.15365C20.7058 1.14753 20.6871 1.1353 20.6871 1.11695C20.6746 1.08637 20.6933 1.04968 20.7244 1.04356L21.0484 0.951817C21.3475 0.872309 21.578 0.646015 21.6589 0.358562L21.7524 0.0405346C21.7586 0.0221865 21.7711 0.00383054 21.7898 0.00383054C21.8209 -0.00840152 21.8583 0.00995441 21.8646 0.0405346L21.958 0.358562C22.0452 0.646015 22.2757 0.872309 22.5685 0.951817L22.8925 1.04356C22.905 1.04968 22.9174 1.0619 22.9237 1.07414C22.9361 1.10472 22.9237 1.14142 22.8925 1.15365L22.5685 1.24538C22.2695 1.32489 22.039 1.55119 21.958 1.83864Z",
                    fill: "currentColor"
                })
            ]
        }),
    defaultFill: "#FF37C7"
});

// EXTERNAL MODULE: ../../packages/uniswap/src/components/text/LearnMoreLink.tsx
var LearnMoreLink = __webpack_require__(516567);
// EXTERNAL MODULE: ../../packages/uniswap/src/constants/urls.ts
var urls = __webpack_require__(796058);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/Trace.tsx
var Trace = __webpack_require__(720720);
// EXTERNAL MODULE: ../../packages/utilities/src/platform/index.web.ts
var index_web = __webpack_require__(980933);
;// CONCATENATED MODULE: ./src/components/Liquidity/LPIncentiveAnnouncementBanner.tsx


const LPIncentiveAnnouncementBanner_cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _justifyContent-space-betwe3241 _gap-t-space-spa94665587  _mt-_sm_t-space-spa1360334080";












const LP_INCENTIVE_BANNER_STORAGE_KEY = "lpIncentiveHidden";
const BannerContainer = (0,styled/* styled */.z)(Flex.Flex, {
    borderRadius: "$rounded16",
    backgroundColor: "$surface1",
    width: 280,
    height: 204,
    borderWidth: 1,
    borderColor: "$surface3",
    shadowColor: "$shadowColor",
    shadowOffset: {
        width: 0,
        height: 4
    },
    shadowOpacity: 0.4,
    shadowRadius: 10,
    overflow: "hidden",
    "$platform-web": {
        position: "fixed",
        bottom: 29,
        left: 40
    }
});
const BannerContainerMobile = (0,styled/* styled */.z)(Flex.Flex, {
    flexDirection: "row",
    gap: "$spacing12",
    alignItems: "flex-start",
    borderRadius: "$rounded16",
    backgroundColor: "$surface2",
    pt: "$spacing16",
    pb: "$spacing12",
    borderWidth: 1,
    borderColor: "$surface3",
    overflow: "hidden",
    "$platform-web": {
        position: "fixed",
        bottom: 21,
        left: 10,
        right: 10
    }
});
const DottedTopBackground = (0,styled/* styled */.z)(Flex.Flex, {
    position: "absolute",
    width: "100%",
    height: "32%",
    backgroundImage: "radial-gradient(circle at 0.5px 0.5px, rgba(255, 255, 255, 0.2) 0.5px, transparent 0.5px)",
    backgroundSize: "10px 10px",
    backgroundColor: "transparent",
    backgroundRepeat: "repeat",
    maskImage: "linear-gradient(to bottom, black 20%, transparent 100%)",
    "$platform-web": {
        WebkitMaskImage: "linear-gradient(to bottom, black 20%, transparent 100%)"
    },
    mixBlendMode: "exclusion",
    $xs: {
        top: 0
    }
});
const SolidBottom = (0,styled/* styled */.z)(Flex.Flex, {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: "$surface2",
    height: "68%"
});
const IconBorderWrapper = (0,styled/* styled */.z)(Flex.Flex, {
    position: "absolute",
    top: 32,
    left: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "$surface2",
    borderRadius: "$rounded12",
    p: "$spacing2",
    $sm: {
        position: "static"
    }
});
const IconContainer = (0,styled/* styled */.z)(Flex.Flex, {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "$accent2",
    borderRadius: "10.5px",
    $sm: {
        ml: "$spacing12",
        width: 40,
        height: 40
    }
});
const BannerContentContainer = (0,styled/* styled */.z)(Flex.Flex, {
    position: "absolute",
    bottom: 0,
    gap: "$spacing2",
    justifyContent: "center",
    width: "100%",
    p: "$spacing16"
});
const BannerContentContainerMobile = (0,styled/* styled */.z)(Flex.Flex, {
    mr: "$spacing16",
    gap: "$spacing2",
    maxWidth: "75%"
});
function LPIncentiveAnnouncementBanner() {
    const [hidden, setHidden] = (0,react.useState)(true);
    (0,react.useEffect)(()=>{
        const hasSeenBanner = localStorage.getItem(LP_INCENTIVE_BANNER_STORAGE_KEY) !== null;
        setHidden(hasSeenBanner);
    }, []);
    const handleClose = ()=>{
        setHidden(true);
        localStorage.setItem(LP_INCENTIVE_BANNER_STORAGE_KEY, "true");
    };
    if (hidden) {
        return null;
    }
    return index_web.isMobileWeb ? /*#__PURE__*/ (0,jsx_runtime.jsx)(MobileBanner, {
        handleClose: handleClose
    }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(DesktopBanner, {
        handleClose: handleClose
    });
}
function DesktopBanner({ handleClose }) {
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(BannerContainer, {
        zIndex: zIndexes/* zIndexes */.U.sticky,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(BannerXButton, {
                handleClose: handleClose
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(DottedTopBackground, {}),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(SolidBottom, {}),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(IconBorderWrapper, {
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(IconContainer, {
                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(CoinStack, {
                        size: 24
                    })
                })
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(LpIncentiveBannerContent, {
                handleClose: handleClose
            })
        ]
    });
}
function MobileBanner({ handleClose }) {
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(BannerContainerMobile, {
        zIndex: zIndexes/* zIndexes */.U.sticky,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(BannerXButton, {
                handleClose: handleClose
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(DottedTopBackground, {}),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(IconContainer, {
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(CoinStack, {
                    size: 20
                })
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(LpIncentiveBannerContent, {
                handleClose: handleClose
            })
        ]
    });
}
function BannerXButton({ handleClose }) {
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Flex.Flex, {
        row: true,
        centered: true,
        position: "absolute",
        right: 8,
        top: 8,
        zIndex: zIndexes/* zIndexes */.U.mask,
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(IconButton/* IconButton */.h, {
            size: "xxsmall",
            emphasis: "secondary",
            onPress: handleClose,
            icon: /*#__PURE__*/ (0,jsx_runtime.jsx)(X.X, {}),
            p: 3,
            scale: 0.8
        })
    });
}
function LpIncentiveBannerContent({ handleClose }) {
    const { t } = (0,es.useTranslation)();
    const navigate = (0,dist/* useNavigate */.s0)();
    const LpContentWrapper = index_web.isMobileWeb ? BannerContentContainerMobile : BannerContentContainer;
    const onClickViewMore = ()=>{
        handleClose();
        navigate("/explore/pools");
    };
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(LpContentWrapper, {
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                variant: "body3",
                color: "$neutral1",
                children: t("pool.incentives.uni")
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                variant: "body4",
                color: "$neutral2",
                children: t("pool.incentives.uni.description")
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: LPIncentiveAnnouncementBanner_cn,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Trace.Trace, {
                        logPress: true,
                        eventOnTrigger: events.UniswapEventName.LpIncentiveLearnMoreCtaClicked,
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(LearnMoreLink.LearnMoreLink, {
                            textVariant: "body4",
                            textColor: "$neutral2",
                            url: urls.uniswapUrls.helpArticleUrls.lpIncentiveInfo,
                            hoverStyle: {
                                color: "$neutral3"
                            }
                        })
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                        size: "small",
                        emphasis: "primary",
                        maxWidth: "fit-content",
                        onPress: onClickViewMore,
                        children: t("pool.viewPools")
                    })
                ]
            })
        ]
    });
}
__webpack_require__(274808);

// EXTERNAL MODULE: ./src/featureFlags/flags/outageBanner.ts
var outageBanner = __webpack_require__(968612);
// EXTERNAL MODULE: ../../node_modules/jotai/index.js
var jotai = __webpack_require__(677494);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/types.ts
var types = __webpack_require__(468799);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/gating/flags.ts
var flags = __webpack_require__(744437);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/gating/hooks.ts
var hooks = __webpack_require__(807182);
// EXTERNAL MODULE: ./src/utils/urlRoutes.ts
var urlRoutes = __webpack_require__(187672);
;// CONCATENATED MODULE: ./src/components/Banner/shared/Banners.tsx
















function Banners() {
    var _manualOutage;
    const { pathname } = (0,dist/* useLocation */.TH)();
    const currentPage = (0,urlRoutes/* getCurrentPageFromLocation */.$)(pathname);
    const isLPIncentivesEnabled = (0,hooks.useFeatureFlag)(flags.FeatureFlags.LpIncentives);
    const manualOutage = (0,jotai.useAtomValue)(outageBanner/* manualChainOutageAtom */.r);
    const isMonadDownFlag = (0,hooks.useFeatureFlag)(flags.FeatureFlags.MonadDown);
    const { isTestnetModeEnabled } = (0,useEnabledChains.useEnabledChains)();
    const pageChainId = (0,react.useMemo)(()=>{
        const chainUrlParam = pathname.split("/").find(chainParams/* isChainUrlParam */.US);
        return chainUrlParam ? (0,chainParams/* getChainIdFromChainUrlParam */.XL)(chainUrlParam) : types.UniverseChainId.Mainnet;
    }, [
        pathname
    ]);
    const currentPageHasManualOutage = ((_manualOutage = manualOutage) === null || _manualOutage === void 0 ? void 0 : _manualOutage.chainId) === pageChainId;
    const showOutageBanner = (0,react.useMemo)(()=>{
        return currentPage && pageChainId && currentPageHasManualOutage && !sessionStorage.getItem(getOutageBannerSessionStorageKey(pageChainId)) && [
            events.InterfacePageName.EXPLORE_PAGE,
            events.InterfacePageName.TOKEN_DETAILS_PAGE,
            events.InterfacePageName.POOL_DETAILS_PAGE,
            events.InterfacePageName.TOKENS_PAGE
        ].includes(currentPage);
    }, [
        currentPage,
        currentPageHasManualOutage,
        pageChainId
    ]);
    if (isMonadDownFlag && isTestnetModeEnabled) {
        return /*#__PURE__*/ (0,jsx_runtime.jsx)(MonadOutageBanner, {});
    }
    if (pageChainId && showOutageBanner) {
        var _manualOutage1;
        return /*#__PURE__*/ (0,jsx_runtime.jsx)(OutageBanner, {
            chainId: pageChainId,
            version: currentPageHasManualOutage ? (_manualOutage1 = manualOutage) === null || _manualOutage1 === void 0 ? void 0 : _manualOutage1.version : void 0
        });
    }
    if (isLPIncentivesEnabled) {
        return /*#__PURE__*/ (0,jsx_runtime.jsx)(LPIncentiveAnnouncementBanner, {});
    }
    return null;
}


/***/ }),

/***/ 968612:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   c: () => (/* binding */ useUpdateManualOutage),
/* harmony export */   r: () => (/* binding */ manualChainOutageAtom)
/* harmony export */ });
/* harmony import */ var jotai__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(677494);
/* harmony import */ var jotai__WEBPACK_IMPORTED_MODULE_2___default = /*#__PURE__*/__webpack_require__.n(jotai__WEBPACK_IMPORTED_MODULE_2__);
/* harmony import */ var jotai_utils__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(780387);
/* harmony import */ var jotai_utils__WEBPACK_IMPORTED_MODULE_1___default = /*#__PURE__*/__webpack_require__.n(jotai_utils__WEBPACK_IMPORTED_MODULE_1__);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(566112);
/* harmony import */ var uniswap_src_data_graphql_uniswap_data_api_generated_types_and_hooks__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(58175);





const manualChainOutageAtom = (0,jotai_utils__WEBPACK_IMPORTED_MODULE_1__.atomWithReset)(void 0);
function useUpdateManualOutage({ chainId, errorV3, errorV2 }) {
    const setManualOutage = (0,jotai__WEBPACK_IMPORTED_MODULE_2__.useSetAtom)(manualChainOutageAtom);
    const resetManualOutage = (0,jotai_utils__WEBPACK_IMPORTED_MODULE_1__.useResetAtom)(manualChainOutageAtom);
    (0,react__WEBPACK_IMPORTED_MODULE_0__.useEffect)(()=>{
        resetManualOutage();
        if (errorV3 && chainId) {
            setManualOutage({
                chainId
            });
        } else if (errorV2 && chainId) {
            setManualOutage({
                chainId,
                version: uniswap_src_data_graphql_uniswap_data_api_generated_types_and_hooks__WEBPACK_IMPORTED_MODULE_3__.ProtocolVersion.V2
            });
        }
    }, [
        chainId,
        errorV3,
        errorV2,
        resetManualOutage,
        setManualOutage
    ]);
}


/***/ })

}]);