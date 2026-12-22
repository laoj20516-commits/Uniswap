"use strict";
(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[5714],{

/***/ 459905:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 745714:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (/* binding */ UniwalletModal)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(478350);
/* harmony import */ var uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_6___default = /*#__PURE__*/__webpack_require__.n(uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_6__);
/* harmony import */ var assets_svg_uniswap_app_logo_svg__WEBPACK_IMPORTED_MODULE_13__ = __webpack_require__(706235);
/* harmony import */ var hooks_useConnect__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(167193);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(566112);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(439891);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(98215);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_9__ = __webpack_require__(820503);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_11__ = __webpack_require__(106551);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_12__ = __webpack_require__(711728);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_14__ = __webpack_require__(725563);
/* harmony import */ var ui_src_components_icons_CloseIconWithHover__WEBPACK_IMPORTED_MODULE_10__ = __webpack_require__(667851);
/* harmony import */ var uniswap_src_components_modals_Modal__WEBPACK_IMPORTED_MODULE_8__ = __webpack_require__(547314);
/* harmony import */ var uniswap_src_features_telemetry_send__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(589795);
/* harmony import */ var utilities_src_platform__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(980933);
/* harmony import */ var utils_openDownloadApp__WEBPACK_IMPORTED_MODULE_15__ = __webpack_require__(777162);


const _cn8 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row ";
const _cn7 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-1 _flexDirection-column ";
const _cn6 = "  _display-flex _alignItems-center _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-space-betwe3241 _pt-t-space-spa1360334051 _gap-t-space-spa1360334051 ";
const _cn5 = "  is_Separator _display-flex _alignItems-stretch _flexDirection-column _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _borderTopColor-surface3 _borderRightColor-surface3 _borderBottomColor-surface3 _borderLeftColor-surface3 _flexShrink-1 _borderTopWidth-0px _borderRightWidth-0px _borderBottomWidth-1px _borderLeftWidth-0px _flexGrow-1 _height-0px _maxHeight-0px _borderBottomStyle-solid _borderTopStyle-solid _borderLeftStyle-solid _borderRightStyle-solid ";
const _cn4 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _borderTopLeftRadius-t-radius-ro291586391 _borderTopRightRadius-t-radius-ro291586391 _borderBottomRightRadius-t-radius-ro291586391 _borderBottomLeftRadius-t-radius-ro291586391 _borderTopWidth-t-space-spa94665593 _borderRightWidth-t-space-spa94665593 _borderBottomWidth-t-space-spa94665593 _borderLeftWidth-t-space-spa94665593 _borderTopColor-surface2 _borderRightColor-surface2 _borderBottomColor-surface2 _borderLeftColor-surface2 _borderBottomStyle-solid _borderTopStyle-solid _borderLeftStyle-solid _borderRightStyle-solid ";
const _cn3 = "  _display-flex _alignItems-center _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _mt-t-space-spa1360334047 _mb-t-space-spa1360334047 _justifyContent-center ";
const _cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-space-betwe3241 ";
const _cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-1 _flexDirection-column _flexGrow-1 _pt-t-space-spa1360334051 _pr-t-space-spa1360334051 _pb-t-space-spa1360334051 _pl-t-space-spa1360334051 ";












function UniwalletModal() {
    const { t } = (0,react_i18next__WEBPACK_IMPORTED_MODULE_2__.useTranslation)();
    const [uri, setUri] = (0,react__WEBPACK_IMPORTED_MODULE_1__.useState)();
    const connection = (0,hooks_useConnect__WEBPACK_IMPORTED_MODULE_3__/* .useConnect */ .$4)();
    const onLaunchedMobilePlatform = utilities_src_platform__WEBPACK_IMPORTED_MODULE_4__.isWebIOS || utilities_src_platform__WEBPACK_IMPORTED_MODULE_4__.isWebAndroid;
    const open = !onLaunchedMobilePlatform && !!uri && connection.isPending;
    (0,react__WEBPACK_IMPORTED_MODULE_1__.useEffect)(()=>{
        function listener({ type, data }) {
            if (type === "display_uniswap_uri" && typeof data === "string") {
                setUri(data);
            }
        }
        window.addEventListener("display_uniswap_uri", listener);
        return ()=>{
            window.removeEventListener("display_uniswap_uri", listener);
        };
    }, []);
    const close = (0,react__WEBPACK_IMPORTED_MODULE_1__.useCallback)(()=>{
        var _connection;
        (_connection = connection) === null || _connection === void 0 ? void 0 : _connection.reset();
        setUri(void 0);
    }, [
        connection
    ]);
    (0,react__WEBPACK_IMPORTED_MODULE_1__.useEffect)(()=>{
        if (open) {
            (0,uniswap_src_features_telemetry_send__WEBPACK_IMPORTED_MODULE_5__.sendAnalyticsEvent)(uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_6__.InterfaceEventName.UNIWALLET_CONNECT_MODAL_OPENED);
        } else {
            setUri(void 0);
        }
    }, [
        open
    ]);
    const colors = (0,ui_src__WEBPACK_IMPORTED_MODULE_7__.useSporeColors)();
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(uniswap_src_components_modals_Modal__WEBPACK_IMPORTED_MODULE_8__.Modal, {
        name: uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_6__.ModalName.UniWalletConnect,
        isModalOpen: open,
        onClose: close,
        padding: 0,
        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
            className: _cn,
            children: [
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                    className: _cn2,
                    children: [
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_9__.Text, {
                            variant: "subheading1",
                            children: t("account.drawer.modal.scan")
                        }),
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src_components_icons_CloseIconWithHover__WEBPACK_IMPORTED_MODULE_10__/* .CloseIconWithHover */ .g, {
                            onClose: close
                        })
                    ]
                }),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
                    className: _cn3,
                    children: uri && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_11__/* .QRCodeDisplay */ .x, {
                        ecl: "M",
                        color: colors.accent1.val,
                        containerBackgroundColor: colors.surface1.val,
                        encodedValue: uri,
                        size: 370,
                        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
                            className: _cn4,
                            children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_12__/* .Image */ .E, {
                                src: assets_svg_uniswap_app_logo_svg__WEBPACK_IMPORTED_MODULE_13__/* ["default"] */ .Z,
                                width: 81,
                                height: 81
                            })
                        })
                    })
                }),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
                    className: _cn5
                }),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                    className: _cn6,
                    children: [
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                            className: _cn7,
                            children: [
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_9__.Text, {
                                    variant: "subheading2",
                                    children: t("account.drawer.modal.dont")
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_9__.Text, {
                                    variant: "body3",
                                    color: "$neutral2",
                                    children: t("account.drawer.modal.body")
                                })
                            ]
                        }),
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
                            className: _cn8,
                            children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_14__/* .Button */ .z, {
                                size: "small",
                                emphasis: "primary",
                                variant: "branded",
                                onPress: ()=>(0,utils_openDownloadApp__WEBPACK_IMPORTED_MODULE_15__/* .openDownloadApp */ .J)({
                                        element: uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_6__.InterfaceElementName.UNISWAP_WALLET_MODAL_DOWNLOAD_BUTTON
                                    }),
                                children: t("common.download")
                            })
                        })
                    ]
                })
            ]
        })
    });
}
__webpack_require__(459905);


/***/ })

}]);