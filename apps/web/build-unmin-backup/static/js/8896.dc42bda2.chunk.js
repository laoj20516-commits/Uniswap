"use strict";
(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[8896],{

/***/ 53998:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   Z: () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(566112);
/* harmony import */ var prop_types__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(63411);
/* harmony import */ var prop_types__WEBPACK_IMPORTED_MODULE_1___default = /*#__PURE__*/__webpack_require__.n(prop_types__WEBPACK_IMPORTED_MODULE_1__);
function _extends(){return _extends=Object.assign||function(target){for(var i=1;i<arguments.length;i++){var source=arguments[i];for(var key in source)Object.prototype.hasOwnProperty.call(source,key)&&(target[key]=source[key])}return target},_extends.apply(this,arguments)}function _objectWithoutProperties(source,excluded){if(null==source)return{};var key,i,target=_objectWithoutPropertiesLoose(source,excluded);if(Object.getOwnPropertySymbols){var sourceSymbolKeys=Object.getOwnPropertySymbols(source);for(i=0;i<sourceSymbolKeys.length;i++)key=sourceSymbolKeys[i],excluded.indexOf(key)>=0||Object.prototype.propertyIsEnumerable.call(source,key)&&(target[key]=source[key])}return target}function _objectWithoutPropertiesLoose(source,excluded){if(null==source)return{};var key,i,target={},sourceKeys=Object.keys(source);for(i=0;i<sourceKeys.length;i++)key=sourceKeys[i],excluded.indexOf(key)>=0||(target[key]=source[key]);return target}var Info=(0,react__WEBPACK_IMPORTED_MODULE_0__.forwardRef)((function(_ref,ref){var _ref$color=_ref.color,color=void 0===_ref$color?"currentColor":_ref$color,_ref$size=_ref.size,size=void 0===_ref$size?24:_ref$size,rest=_objectWithoutProperties(_ref,["color","size"]);return react__WEBPACK_IMPORTED_MODULE_0__.createElement("svg",_extends({ref:ref,xmlns:"http://www.w3.org/2000/svg",width:size,height:size,viewBox:"0 0 24 24",fill:"none",stroke:color,strokeWidth:"2",strokeLinecap:"round",strokeLinejoin:"round"},rest),react__WEBPACK_IMPORTED_MODULE_0__.createElement("circle",{cx:"12",cy:"12",r:"10"}),react__WEBPACK_IMPORTED_MODULE_0__.createElement("line",{x1:"12",y1:"16",x2:"12",y2:"12"}),react__WEBPACK_IMPORTED_MODULE_0__.createElement("line",{x1:"12",y1:"8",x2:"12.01",y2:"8"}))}));Info.propTypes={color:(prop_types__WEBPACK_IMPORTED_MODULE_1___default().string),size:prop_types__WEBPACK_IMPORTED_MODULE_1___default().oneOfType([(prop_types__WEBPACK_IMPORTED_MODULE_1___default().string),(prop_types__WEBPACK_IMPORTED_MODULE_1___default().number)])},Info.displayName="Info";/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = (Info);

/***/ }),

/***/ 304463:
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

/***/ 138896:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   PrivacyPolicyModal: () => (/* binding */ PrivacyPolicyModal)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(478350);
/* harmony import */ var uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_7___default = /*#__PURE__*/__webpack_require__.n(uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_7__);
/* harmony import */ var components_Card_cards__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(137716);
/* harmony import */ var components_deprecated_Column__WEBPACK_IMPORTED_MODULE_10__ = __webpack_require__(675941);
/* harmony import */ var hooks_useModalState__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(101033);
/* harmony import */ var lib_styled_components__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(893636);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(566112);
/* harmony import */ var react_feather__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(813840);
/* harmony import */ var react_feather__WEBPACK_IMPORTED_MODULE_15__ = __webpack_require__(53998);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(439891);
/* harmony import */ var theme_components__WEBPACK_IMPORTED_MODULE_11__ = __webpack_require__(760733);
/* harmony import */ var theme_components_Links__WEBPACK_IMPORTED_MODULE_13__ = __webpack_require__(974752);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_12__ = __webpack_require__(481970);
/* harmony import */ var uniswap_src_components_modals_Modal__WEBPACK_IMPORTED_MODULE_9__ = __webpack_require__(547314);
/* harmony import */ var uniswap_src_features_telemetry_send__WEBPACK_IMPORTED_MODULE_8__ = __webpack_require__(589795);
/* harmony import */ var utilities_src_platform__WEBPACK_IMPORTED_MODULE_14__ = __webpack_require__(980933);


const _cn4 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _width-10037 _justifyContent-center _mb-t-space-spa1360334076 ";
const _cn3 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _flexWrap-wrap _gap-t-space-spa94665589 _alignItems-center ";
const _cn2 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _width-10037 _alignItems-center _justifyContent-space-betwe3241 ";
const _cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _width-10037 _alignItems-center _justifyContent-space-betwe3241 _pt-t-space-spa1360334076 _pr-t-space-spa1360334076 _pl-t-space-spa1360334076 _pb-t-space-spa94665593 ";















const Wrapper = lib_styled_components__WEBPACK_IMPORTED_MODULE_3__/* ["default"] */ .ZP.div`
  max-height: 70vh;
  overflow: auto;
  padding: 0 1rem;
`;
const StyledExternalCard = (0,lib_styled_components__WEBPACK_IMPORTED_MODULE_3__/* ["default"] */ .ZP)((0,components_Card_cards__WEBPACK_IMPORTED_MODULE_4__/* ["default"] */ .ZP))`
  background-color: ${({ theme })=>theme.accent2};
  padding: 0.5rem;
  width: 100%;

  :hover,
  :focus,
  :active {
    background-color: ${({ theme })=>theme.neutral3};
  }
`;
const StyledLinkOut = (0,lib_styled_components__WEBPACK_IMPORTED_MODULE_3__/* ["default"] */ .ZP)((0,react_feather__WEBPACK_IMPORTED_MODULE_5__/* ["default"] */ .Z))`
  transform: rotate(230deg);
`;
function PrivacyPolicyModal() {
    const node = (0,react__WEBPACK_IMPORTED_MODULE_1__.useRef)();
    const { isOpen, closeModal } = (0,hooks_useModalState__WEBPACK_IMPORTED_MODULE_6__/* .useModalState */ .X)(uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_7__.ModalName.PrivacyPolicy);
    const { t } = (0,react_i18next__WEBPACK_IMPORTED_MODULE_2__.useTranslation)();
    (0,react__WEBPACK_IMPORTED_MODULE_1__.useEffect)(()=>{
        if (!isOpen) {
            return;
        }
        (0,uniswap_src_features_telemetry_send__WEBPACK_IMPORTED_MODULE_8__.sendAnalyticsEvent)(uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_7__.SharedEventName.PAGE_VIEWED, {
            modal: uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_7__.ModalName.Legal
        });
    }, [
        isOpen
    ]);
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(uniswap_src_components_modals_Modal__WEBPACK_IMPORTED_MODULE_9__.Modal, {
        name: uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_7__.ModalName.Legal,
        isModalOpen: isOpen,
        onClose: ()=>closeModal(),
        padding: 0,
        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(components_deprecated_Column__WEBPACK_IMPORTED_MODULE_10__/* .AutoColumn */ .Tz, {
            gap: "md",
            ref: node,
            children: [
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                    className: _cn,
                    children: [
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(theme_components__WEBPACK_IMPORTED_MODULE_11__/* .ThemedText */ .T.DeprecatedMediumHeader, {
                            children: t("common.legalAndPrivacy")
                        }),
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_12__/* .ModalCloseIcon */ .Su, {
                            onClose: closeModal
                        })
                    ]
                }),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(PrivacyPolicy, {})
            ]
        })
    });
}
function PrivacyPolicy() {
    const { t } = (0,react_i18next__WEBPACK_IMPORTED_MODULE_2__.useTranslation)();
    const EXTERNAL_APIS = (0,react__WEBPACK_IMPORTED_MODULE_1__.useMemo)(()=>[
            {
                name: "Auto Router",
                description: t("privacy.autoRouter")
            },
            {
                name: "Infura",
                description: t("privacy.infura")
            },
            {
                name: "TRM Labs",
                description: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.Fragment, {
                    children: [
                        t("privacy.trm"),
                        " ",
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(theme_components_Links__WEBPACK_IMPORTED_MODULE_13__/* .ExternalLink */ .d, {
                            href: "https://support.uniswap.org/hc/en-us/articles/8671777747597-Address-Screening-Guide",
                            children: t("common.button.learn")
                        })
                    ]
                })
            },
            {
                name: "Google Analytics & Amplitude",
                description: t("privacy.anonymizedLogs")
            }
        ], [
        t
    ]);
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(Wrapper, {
        draggable: "true",
        onTouchMove: (e)=>{
            if (utilities_src_platform__WEBPACK_IMPORTED_MODULE_14__.isMobileWeb) {
                e.stopPropagation();
            }
        },
        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(components_deprecated_Column__WEBPACK_IMPORTED_MODULE_10__/* .AutoColumn */ .Tz, {
            gap: "16px",
            children: [
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(components_deprecated_Column__WEBPACK_IMPORTED_MODULE_10__/* .AutoColumn */ .Tz, {
                    gap: "sm",
                    style: {
                        width: "100%"
                    },
                    children: [
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(StyledExternalCard, {
                            children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(theme_components_Links__WEBPACK_IMPORTED_MODULE_13__/* .ExternalLink */ .d, {
                                href: "https://uniswap.org/terms-of-service",
                                children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                                    className: _cn2,
                                    children: [
                                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                                            className: _cn3,
                                            children: [
                                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_feather__WEBPACK_IMPORTED_MODULE_15__/* ["default"] */ .Z, {
                                                    size: 20
                                                }),
                                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(theme_components__WEBPACK_IMPORTED_MODULE_11__/* .ThemedText */ .T.DeprecatedMain, {
                                                    fontSize: 14,
                                                    color: "accent1",
                                                    children: t("privacy.uniswaptos")
                                                })
                                            ]
                                        }),
                                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(StyledLinkOut, {
                                            size: 20
                                        })
                                    ]
                                })
                            })
                        }),
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(StyledExternalCard, {
                            children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(theme_components_Links__WEBPACK_IMPORTED_MODULE_13__/* .ExternalLink */ .d, {
                                href: "https://uniswap.org/privacy-policy/",
                                children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                                    className: _cn2,
                                    children: [
                                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                                            className: _cn3,
                                            children: [
                                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_feather__WEBPACK_IMPORTED_MODULE_15__/* ["default"] */ .Z, {
                                                    size: 20
                                                }),
                                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(theme_components__WEBPACK_IMPORTED_MODULE_11__/* .ThemedText */ .T.DeprecatedMain, {
                                                    fontSize: 14,
                                                    color: "accent1",
                                                    children: t("common.privacyPolicy")
                                                })
                                            ]
                                        }),
                                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(StyledLinkOut, {
                                            size: 20
                                        })
                                    ]
                                })
                            })
                        })
                    ]
                }),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(theme_components__WEBPACK_IMPORTED_MODULE_11__/* .ThemedText */ .T.DeprecatedMain, {
                    fontSize: 14,
                    children: t("privacy.thirdPartyApis")
                }),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(components_deprecated_Column__WEBPACK_IMPORTED_MODULE_10__/* .AutoColumn */ .Tz, {
                    gap: "md",
                    children: [
                        EXTERNAL_APIS.map(({ name, description }, i)=>/*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Card_cards__WEBPACK_IMPORTED_MODULE_4__/* .DarkGrayCard */ .OY, {
                                children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(components_deprecated_Column__WEBPACK_IMPORTED_MODULE_10__/* .AutoColumn */ .Tz, {
                                    gap: "sm",
                                    children: [
                                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                                            className: _cn3,
                                            children: [
                                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_feather__WEBPACK_IMPORTED_MODULE_15__/* ["default"] */ .Z, {
                                                    size: 18
                                                }),
                                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(theme_components__WEBPACK_IMPORTED_MODULE_11__/* .ThemedText */ .T.DeprecatedMain, {
                                                    fontSize: 14,
                                                    color: "neutral1",
                                                    children: name
                                                })
                                            ]
                                        }),
                                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(theme_components__WEBPACK_IMPORTED_MODULE_11__/* .ThemedText */ .T.DeprecatedMain, {
                                            fontSize: 14,
                                            children: description
                                        })
                                    ]
                                })
                            }, i)),
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(theme_components__WEBPACK_IMPORTED_MODULE_11__/* .ThemedText */ .T.DeprecatedBody, {
                            fontSize: 12,
                            children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
                                className: _cn4,
                                children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(theme_components_Links__WEBPACK_IMPORTED_MODULE_13__/* .ExternalLink */ .d, {
                                    href: "https://help.uniswap.org/en/articles/5675203-terms-of-service-faq",
                                    children: t("common.button.learn")
                                })
                            })
                        })
                    ]
                })
            ]
        })
    });
}
__webpack_require__(304463);


/***/ })

}]);