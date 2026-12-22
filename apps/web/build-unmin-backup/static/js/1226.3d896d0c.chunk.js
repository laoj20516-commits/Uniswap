"use strict";
(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[1226],{

/***/ 290966:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 941226:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (/* binding */ ConnectedAccountBlocked)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var components_deprecated_Column__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(675941);
/* harmony import */ var lib_styled_components__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(893636);
/* harmony import */ var lib_styled_components__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(497596);
/* harmony import */ var react_feather__WEBPACK_IMPORTED_MODULE_8__ = __webpack_require__(468658);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(439891);
/* harmony import */ var theme_components__WEBPACK_IMPORTED_MODULE_9__ = __webpack_require__(760733);
/* harmony import */ var theme_components_CopyHelper__WEBPACK_IMPORTED_MODULE_12__ = __webpack_require__(103978);
/* harmony import */ var theme_components_Links__WEBPACK_IMPORTED_MODULE_11__ = __webpack_require__(974752);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_10__ = __webpack_require__(820503);
/* harmony import */ var uniswap_src_components_modals_Modal__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(547314);
/* harmony import */ var uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(478350);
/* harmony import */ var uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_7___default = /*#__PURE__*/__webpack_require__.n(uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_7__);
/* harmony import */ var wagmi__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(558082);


const _cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _mt-12px _alignItems-center ";











const ContentWrapper = (0,lib_styled_components__WEBPACK_IMPORTED_MODULE_2__/* ["default"] */ .ZP)((0,components_deprecated_Column__WEBPACK_IMPORTED_MODULE_3__/* ["default"] */ .ZP))`
  align-items: center;
  margin: 32px;
  text-align: center;
  font-size: 12px;
`;
function ConnectedAccountBlocked(props) {
    const account = (0,wagmi__WEBPACK_IMPORTED_MODULE_4__/* .useAccount */ .m)();
    const theme = (0,lib_styled_components__WEBPACK_IMPORTED_MODULE_5__/* .useTheme */ .Fg)();
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(uniswap_src_components_modals_Modal__WEBPACK_IMPORTED_MODULE_6__.Modal, {
        name: uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_7__.ModalName.AccountBlocked,
        isModalOpen: props.isOpen,
        onClose: props.closeModal,
        padding: 0,
        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(ContentWrapper, {
            children: [
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_feather__WEBPACK_IMPORTED_MODULE_8__/* ["default"] */ .Z, {
                    size: "22px",
                    color: theme.neutral2
                }),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(theme_components__WEBPACK_IMPORTED_MODULE_9__/* .ThemedText */ .T.DeprecatedLargeHeader, {
                    lineHeight: 2,
                    marginBottom: 1,
                    marginTop: 1,
                    children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_1__.Trans, {
                        i18nKey: "common.blockedAddress"
                    })
                }),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_10__.Text, {
                    color: "$neutral2",
                    fontSize: 14,
                    mb: 12,
                    children: account.address
                }),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(theme_components__WEBPACK_IMPORTED_MODULE_9__/* .ThemedText */ .T.DeprecatedMain, {
                    fontSize: 12,
                    marginBottom: 12,
                    children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_1__.Trans, {
                        i18nKey: "common.blocked.reason",
                        components: {
                            link: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(theme_components_Links__WEBPACK_IMPORTED_MODULE_11__/* .ExternalLink */ .d, {
                                href: "https://help.uniswap.org/en/articles/6149816"
                            })
                        }
                    })
                }),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(theme_components__WEBPACK_IMPORTED_MODULE_9__/* .ThemedText */ .T.DeprecatedMain, {
                    fontSize: 12,
                    children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_1__.Trans, {
                        i18nKey: "common.blocked.ifError",
                        components: {
                            emailAddress: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
                                className: _cn,
                                children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(theme_components_CopyHelper__WEBPACK_IMPORTED_MODULE_12__/* .CopyHelper */ .W, {
                                    toCopy: "compliance@uniswap.org",
                                    fontSize: 14,
                                    iconSize: 16,
                                    color: theme.accent1,
                                    iconPosition: "right",
                                    children: "compliance@uniswap.org"
                                })
                            })
                        }
                    })
                })
            ]
        })
    });
}
__webpack_require__(290966);


/***/ })

}]);