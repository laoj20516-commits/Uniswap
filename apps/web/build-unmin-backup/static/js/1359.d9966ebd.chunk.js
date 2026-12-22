"use strict";
(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[1359],{

/***/ 558656:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 827721:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   Z: () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var components_Modal_GetHelpHeader__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(548723);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(439891);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(820503);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(725563);
/* harmony import */ var ui_src_components_icons_AlertTriangleFilled__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(364430);
/* harmony import */ var uniswap_src_components_modals_Modal__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(547314);
/* harmony import */ var uniswap_src_features_telemetry_constants__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(601743);
/* harmony import */ var uniswap_src_features_telemetry_constants__WEBPACK_IMPORTED_MODULE_3___default = /*#__PURE__*/__webpack_require__.n(uniswap_src_features_telemetry_constants__WEBPACK_IMPORTED_MODULE_3__);


const _cn2 = "  _display-flex _alignItems-center _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _justifyContent-center _backgroundColor-surface2 _borderTopLeftRadius-t-radius-ro291586453 _borderTopRightRadius-t-radius-ro291586453 _borderBottomRightRadius-t-radius-ro291586453 _borderBottomLeftRadius-t-radius-ro291586453 _pt-t-space-spa1360334080 _pr-t-space-spa1360334080 _pb-t-space-spa1360334080 _pl-t-space-spa1360334080 _mt-t-space-spa1360334076 _mb-t-space-spa94665593 ";
const _cn = "  _display-flex _alignItems-center _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _justifyContent-center _gap-t-space-gap1569 _pr-t-space-spa1360334047 _pl-t-space-spa1360334047 _pt-t-space-spa1360334047 _pb-t-space-spa1360334047 ";






function NotFoundModal({ title, description, isOpen, closeModal }) {
    const { t } = (0,react_i18next__WEBPACK_IMPORTED_MODULE_1__.useTranslation)();
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(uniswap_src_components_modals_Modal__WEBPACK_IMPORTED_MODULE_2__.Modal, {
        name: uniswap_src_features_telemetry_constants__WEBPACK_IMPORTED_MODULE_3__.ModalName.NotFound,
        isModalOpen: isOpen,
        onClose: closeModal,
        padding: 0,
        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
            className: _cn,
            children: [
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_Modal_GetHelpHeader__WEBPACK_IMPORTED_MODULE_4__/* .GetHelpHeader */ .f, {
                    closeModal: closeModal
                }),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
                    className: _cn2,
                    children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src_components_icons_AlertTriangleFilled__WEBPACK_IMPORTED_MODULE_5__.AlertTriangleFilled, {
                        color: "$neutral3",
                        size: "$icon.24"
                    })
                }),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
                    textAlign: "center",
                    variant: "heading3",
                    children: title
                }),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__.Text, {
                    color: "$neutral2",
                    textAlign: "center",
                    variant: "body2",
                    children: description
                }),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_7__/* .Button */ .z, {
                    mt: "$spacing16",
                    size: "large",
                    onPress: closeModal,
                    children: t("common.button.goBack")
                })
            ]
        })
    });
}
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = (NotFoundModal);
__webpack_require__(558656);


/***/ }),

/***/ 231359:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var components_NotFoundModal_NotFoundModal__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(827721);
/* harmony import */ var hooks_useModalState__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(101033);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(439891);
/* harmony import */ var uniswap_src_features_telemetry_constants__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(601743);
/* harmony import */ var uniswap_src_features_telemetry_constants__WEBPACK_IMPORTED_MODULE_3___default = /*#__PURE__*/__webpack_require__.n(uniswap_src_features_telemetry_constants__WEBPACK_IMPORTED_MODULE_3__);






function TokenNotFoundModal() {
    const { t } = (0,react_i18next__WEBPACK_IMPORTED_MODULE_1__.useTranslation)();
    const { isOpen, closeModal } = (0,hooks_useModalState__WEBPACK_IMPORTED_MODULE_2__/* .useModalState */ .X)(uniswap_src_features_telemetry_constants__WEBPACK_IMPORTED_MODULE_3__.ModalName.TokenNotFound);
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_NotFoundModal_NotFoundModal__WEBPACK_IMPORTED_MODULE_4__/* ["default"] */ .Z, {
        isOpen: isOpen,
        closeModal: closeModal,
        title: t("token.notFound.title"),
        description: t("token.notFound.description")
    });
}
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = (TokenNotFoundModal);


/***/ })

}]);