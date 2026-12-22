"use strict";
(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[4578],{

/***/ 262709:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 701591:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   ActivityDetailModal: () => (/* binding */ ActivityDetailModal),
/* harmony export */   useCloseActivityDetailModal: () => (/* binding */ useCloseActivityDetailModal),
/* harmony export */   useOpenActivityDetailModal: () => (/* binding */ useOpenActivityDetailModal)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var components_AccountDrawer_MiniPortfolio_PortfolioLogo__WEBPACK_IMPORTED_MODULE_14__ = __webpack_require__(104344);
/* harmony import */ var components_AccountDrawer_MiniPortfolio_Activity_parseRemote__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(339369);
/* harmony import */ var components_deprecated_Column__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(675941);
/* harmony import */ var jotai__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(677494);
/* harmony import */ var jotai__WEBPACK_IMPORTED_MODULE_3___default = /*#__PURE__*/__webpack_require__.n(jotai__WEBPACK_IMPORTED_MODULE_3__);
/* harmony import */ var lib_styled_components__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(893636);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(566112);
/* harmony import */ var uniswap_src_i18n__WEBPACK_IMPORTED_MODULE_18__ = __webpack_require__(317943);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(439891);
/* harmony import */ var theme_components__WEBPACK_IMPORTED_MODULE_11__ = __webpack_require__(760733);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_12__ = __webpack_require__(626520);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_17__ = __webpack_require__(725563);
/* harmony import */ var ui_src_components_icons_X__WEBPACK_IMPORTED_MODULE_13__ = __webpack_require__(680754);
/* harmony import */ var uniswap_src_components_modals_Modal__WEBPACK_IMPORTED_MODULE_9__ = __webpack_require__(547314);
/* harmony import */ var uniswap_src_data_graphql_uniswap_data_api_generated_types_and_hooks__WEBPACK_IMPORTED_MODULE_15__ = __webpack_require__(58175);
/* harmony import */ var uniswap_src_features_chains_chainInfo__WEBPACK_IMPORTED_MODULE_8__ = __webpack_require__(136859);
/* harmony import */ var uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_10__ = __webpack_require__(478350);
/* harmony import */ var uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_10___default = /*#__PURE__*/__webpack_require__.n(uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_10__);
/* harmony import */ var uniswap_src_utils_linking__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(724505);
/* harmony import */ var components_AccountDrawer_MiniPortfolio_formatTimestamp__WEBPACK_IMPORTED_MODULE_16__ = __webpack_require__(657114);


const _cn3 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _mt-t-space-spa1360334080 ";
const _cn2 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-spa1360334080 _alignItems-center ";
const _cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _width-10037 _alignItems-center _justifyContent-space-betwe3241 ";

















const selectedOnChainActivityAtom = (0,jotai__WEBPACK_IMPORTED_MODULE_3__.atom)(null);
function useOpenActivityDetailModal() {
    const setSelected = (0,jotai__WEBPACK_IMPORTED_MODULE_3__.useSetAtom)(selectedOnChainActivityAtom);
    return (0,react__WEBPACK_IMPORTED_MODULE_1__.useCallback)((activity)=>setSelected(activity), [
        setSelected
    ]);
}
function useCloseActivityDetailModal() {
    const setSelected = (0,jotai__WEBPACK_IMPORTED_MODULE_3__.useSetAtom)(selectedOnChainActivityAtom);
    return (0,react__WEBPACK_IMPORTED_MODULE_1__.useCallback)(()=>setSelected(null), [
        setSelected
    ]);
}
const Wrapper = (0,lib_styled_components__WEBPACK_IMPORTED_MODULE_4__/* ["default"] */ .ZP)((0,components_deprecated_Column__WEBPACK_IMPORTED_MODULE_5__/* .AutoColumn */ .Tz)).attrs({
    gap: "md",
    grow: true
})`
  padding: 12px 20px 20px 20px;
  width: 100%;
  background-color: ${({ theme })=>theme.surface1};
`;
function ActivityDetailModalContent({ activity, onClose }) {
    var _chainInfo, _activity_currencyInfos, _chainInfo_explorer, _chainInfo1;
    const timeSince = (0,components_AccountDrawer_MiniPortfolio_Activity_parseRemote__WEBPACK_IMPORTED_MODULE_6__/* .useTimeSince */ .vS)(activity.timestamp);
    const explorerUrl = (0,uniswap_src_utils_linking__WEBPACK_IMPORTED_MODULE_7__.getExplorerLink)(activity.chainId, activity.hash, uniswap_src_utils_linking__WEBPACK_IMPORTED_MODULE_7__.ExplorerDataType.TRANSACTION);
    const chainInfo = (0,uniswap_src_features_chains_chainInfo__WEBPACK_IMPORTED_MODULE_8__.getChainInfo)(activity.chainId);
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(uniswap_src_components_modals_Modal__WEBPACK_IMPORTED_MODULE_9__.Modal, {
        name: uniswap_src_features_telemetry_events__WEBPACK_IMPORTED_MODULE_10__.ModalName.ActivityDetail,
        maxWidth: 375,
        isModalOpen: true,
        onClose: onClose,
        padding: 0,
        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(Wrapper, {
            "data-testid": "activity-detail-modal",
            children: [
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                    className: _cn,
                    children: [
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(theme_components__WEBPACK_IMPORTED_MODULE_11__/* .ThemedText */ .T.SubHeader, {
                            fontWeight: 500,
                            children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
                                i18nKey: "common.transactionDetails"
                            })
                        }),
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_12__.TouchableArea, {
                            onPress: onClose,
                            children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src_components_icons_X__WEBPACK_IMPORTED_MODULE_13__.X, {
                                size: "$icon.20",
                                color: "$neutral1",
                                hoverColor: "$neutral1Hovered"
                            })
                        })
                    ]
                }),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                    className: _cn2,
                    children: [
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_AccountDrawer_MiniPortfolio_PortfolioLogo__WEBPACK_IMPORTED_MODULE_14__/* .PortfolioLogo */ .V, {
                            chainId: activity.chainId,
                            currencyInfos: activity.currencyInfos,
                            images: activity.logos,
                            accountAddress: activity.otherAccount,
                            size: 40
                        }),
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(components_deprecated_Column__WEBPACK_IMPORTED_MODULE_5__/* ["default"] */ .ZP, {
                            gap: "4px",
                            children: [
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(theme_components__WEBPACK_IMPORTED_MODULE_11__/* .ThemedText */ .T.SubHeader, {
                                    children: activity.title
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(theme_components__WEBPACK_IMPORTED_MODULE_11__/* .ThemedText */ .T.BodySmall, {
                                    color: "neutral2",
                                    children: activity.status === uniswap_src_data_graphql_uniswap_data_api_generated_types_and_hooks__WEBPACK_IMPORTED_MODULE_15__.TransactionStatus.Confirmed ? timeSince : activity.status
                                })
                            ]
                        })
                    ]
                }),
                activity.descriptor != null && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(theme_components__WEBPACK_IMPORTED_MODULE_11__/* .ThemedText */ .T.BodySmall, {
                    color: "neutral2",
                    children: activity.descriptor
                }),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(components_deprecated_Column__WEBPACK_IMPORTED_MODULE_5__/* ["default"] */ .ZP, {
                    gap: "xs",
                    children: [
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(theme_components__WEBPACK_IMPORTED_MODULE_11__/* .ThemedText */ .T.LabelSmall, {
                            color: "neutral2",
                            children: ((_chainInfo = chainInfo) === null || _chainInfo === void 0 ? void 0 : _chainInfo.label) ?? activity.chainId
                        }),
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(theme_components__WEBPACK_IMPORTED_MODULE_11__/* .ThemedText */ .T.LabelSmall, {
                            color: "neutral2",
                            children: [
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
                                    i18nKey: "common.time"
                                }),
                                ": ",
                                (0,components_AccountDrawer_MiniPortfolio_formatTimestamp__WEBPACK_IMPORTED_MODULE_16__/* .formatTimestamp */ .i)(activity.timestamp * 1e3)
                            ]
                        }),
                        ((_activity_currencyInfos = activity.currencyInfos) === null || _activity_currencyInfos === void 0 ? void 0 : _activity_currencyInfos.length) ? /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(theme_components__WEBPACK_IMPORTED_MODULE_11__/* .ThemedText */ .T.LabelSmall, {
                            color: "neutral2",
                            children: [
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
                                    i18nKey: "common.tokens"
                                }),
                                ":",
                                " ",
                                activity.currencyInfos.map((c)=>{
                                    var _c, _c1;
                                    return ((_c = c) === null || _c === void 0 ? void 0 : _c.currency.symbol) ?? ((_c1 = c) === null || _c1 === void 0 ? void 0 : _c1.currency.name) ?? "—";
                                }).filter(Boolean).join(", ")
                            ]
                        }) : null
                    ]
                }),
                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
                    className: _cn3,
                    children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_17__/* .Button */ .z, {
                        size: "medium",
                        onPress: ()=>window.open(explorerUrl, "_blank"),
                        children: uniswap_src_i18n__WEBPACK_IMPORTED_MODULE_18__["default"].t("account.wallet.action.viewExplorer", {
                            blockExplorerName: ((_chainInfo1 = chainInfo) === null || _chainInfo1 === void 0 ? void 0 : (_chainInfo_explorer = _chainInfo1.explorer) === null || _chainInfo_explorer === void 0 ? void 0 : _chainInfo_explorer.name) ?? "Explorer"
                        })
                    })
                })
            ]
        })
    });
}
function ActivityDetailModal() {
    const activity = (0,jotai__WEBPACK_IMPORTED_MODULE_3__.useAtomValue)(selectedOnChainActivityAtom);
    const close = useCloseActivityDetailModal();
    if (!activity) {
        return null;
    }
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ActivityDetailModalContent, {
        activity: activity,
        onClose: close
    });
}
__webpack_require__(262709);


/***/ })

}]);