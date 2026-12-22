"use strict";
(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[8639,5675],{

/***/ 712077:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 618146:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (/* binding */ NFTProfile)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(478350);
/* harmony import */ var uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_6___default = /*#__PURE__*/__webpack_require__.n(uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_6__);
/* harmony import */ var hooks_useAccount__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(359352);
/* harmony import */ var hooks_useDisableNFTRoutes__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(246672);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(439891);
/* harmony import */ var react_router_dom__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(656894);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(820503);
/* harmony import */ var uniswap_src_features_telemetry_Trace__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(720720);
/* harmony import */ var components_AccountDrawer_MiniPortfolio_NFTs_NFTTab__WEBPACK_IMPORTED_MODULE_8__ = __webpack_require__(625307);


const _cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-1 _flexDirection-column _flexGrow-1 _pt-t-space-spa1360334047 _pr-t-space-spa1360334047 _pb-t-space-spa1360334047 _pl-t-space-spa1360334047 ";
const _cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-1 _flexDirection-column _flexGrow-1 _alignItems-center _justifyContent-center _gap-t-space-spa1360334076 _pt-t-space-spa1360334047 _pr-t-space-spa1360334047 _pb-t-space-spa1360334047 _pl-t-space-spa1360334047 ";








function NFTProfile() {
    const { t } = (0,react_i18next__WEBPACK_IMPORTED_MODULE_1__.useTranslation)();
    const account = (0,hooks_useAccount__WEBPACK_IMPORTED_MODULE_2__/* .useAccount */ .m)();
    const shouldDisableNFTRoutes = (0,hooks_useDisableNFTRoutes__WEBPACK_IMPORTED_MODULE_3__/* .useDisableNFTRoutes */ .S)();
    if (shouldDisableNFTRoutes) {
        return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_router_dom__WEBPACK_IMPORTED_MODULE_4__/* .Navigate */ .Fg, {
            to: "/swap",
            replace: true
        });
    }
    if (!account.address) {
        return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(uniswap_src_features_telemetry_Trace__WEBPACK_IMPORTED_MODULE_5__["default"], {
            logImpression: true,
            page: uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_6__.InterfacePageName.NFT_PROFILE_PAGE,
            children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                className: _cn,
                children: [
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_7__.Text, {
                        variant: "heading1",
                        children: t("nft.profile")
                    }),
                    /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_7__.Text, {
                        variant: "body2",
                        color: "$neutral2",
                        children: t("nft.connectWallet")
                    })
                ]
            })
        });
    }
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(uniswap_src_features_telemetry_Trace__WEBPACK_IMPORTED_MODULE_5__["default"], {
        logImpression: true,
        page: uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_6__.InterfacePageName.NFT_PROFILE_PAGE,
        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
            className: _cn2,
            children: [
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_7__.Text, {
                    variant: "heading1",
                    mb: "$spacing16",
                    children: t("nft.profile")
                }),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_AccountDrawer_MiniPortfolio_NFTs_NFTTab__WEBPACK_IMPORTED_MODULE_8__["default"], {
                    account: account.address
                })
            ]
        })
    });
}
__webpack_require__(712077);


/***/ })

}]);