"use strict";
(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[6560,4578],{

/***/ 926723:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 904661:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 57433:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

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


/***/ }),

/***/ 716560:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

// ESM COMPAT FLAG
__webpack_require__.r(__webpack_exports__);

// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  ActivityTab: () => (/* binding */ ActivityTab)
});

// EXTERNAL MODULE: ../../node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(384250);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/events.ts
var events = __webpack_require__(478350);
// EXTERNAL MODULE: ./src/components/AccountDrawer/MiniPortfolio/Activity/ActivityDetailModal.tsx
var ActivityDetailModal = __webpack_require__(701591);
// EXTERNAL MODULE: ./src/components/AccountDrawer/MiniPortfolio/Activity/OffchainActivityModal.tsx + 1 modules
var OffchainActivityModal = __webpack_require__(15992);
// EXTERNAL MODULE: ./src/components/AccountDrawer/MiniPortfolio/Activity/parseRemote.tsx + 3 modules
var parseRemote = __webpack_require__(339369);
// EXTERNAL MODULE: ./src/components/AccountDrawer/MiniPortfolio/PortfolioLogo.tsx + 1 modules
var PortfolioLogo = __webpack_require__(104344);
// EXTERNAL MODULE: ./src/components/AccountDrawer/MiniPortfolio/PortfolioRow.tsx
var PortfolioRow = __webpack_require__(550062);
// EXTERNAL MODULE: ./src/components/Icons/AlertTriangleFilled.tsx
var AlertTriangleFilled = __webpack_require__(163191);
// EXTERNAL MODULE: ./src/components/Icons/LoadingSpinner.tsx
var LoadingSpinner = __webpack_require__(234);
// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
// EXTERNAL MODULE: ./src/state/signatures/types.ts
var types = __webpack_require__(508175);
// EXTERNAL MODULE: ../../packages/ui/src/components/text/Text.tsx + 1 modules
var Text = __webpack_require__(820503);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/CurrencyLogo/SplitLogo.tsx
var SplitLogo = __webpack_require__(678811);
// EXTERNAL MODULE: ../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.ts
var types_and_hooks = __webpack_require__(58175);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/ens/api.ts
var api = __webpack_require__(139905);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/Trace.tsx
var Trace = __webpack_require__(720720);
// EXTERNAL MODULE: ../../packages/uniswap/src/utils/linking.ts
var linking = __webpack_require__(724505);
// EXTERNAL MODULE: ../../node_modules/viem/_esm/utils/data/isHex.js
var isHex = __webpack_require__(666203);
// EXTERNAL MODULE: ../../node_modules/viem/_esm/utils/data/size.js
var size = __webpack_require__(755648);
;// CONCATENATED MODULE: ../../node_modules/viem/_esm/utils/hash/isHash.js
function isHash(hash){return (0,isHex/* isHex */.v)(hash)&&32===(0,size/* size */.d)(hash)}
;// CONCATENATED MODULE: ./src/components/AccountDrawer/MiniPortfolio/Activity/ActivityRow.tsx


const _cn3 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _flexDirection-row _gap-t-space-gap52 _alignItems-center _flexShrink-1 _minWidth-0px ";
const _cn2 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-1 _flexDirection-row _alignItems-center _justifyContent-space-betwe3241 _flexGrow-1 _gap-t-space-gap52 ";
const _cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column ";

















const ACTIVITY_TYPE_ICON = {
    [types_and_hooks.TransactionType.Bridging]: SplitLogo.BridgeIcon
};
function StatusIndicator({ activity: { status, timestamp, offchainOrderDetails } }) {
    const timeSince = (0,parseRemote/* useTimeSince */.vS)(timestamp);
    switch(status){
        case types_and_hooks.TransactionStatus.Pending:
            var _offchainOrderDetails;
            if (((_offchainOrderDetails = offchainOrderDetails) === null || _offchainOrderDetails === void 0 ? void 0 : _offchainOrderDetails.type) === types/* SignatureType */.B.SIGN_LIMIT) {
                return null;
            }
            return /*#__PURE__*/ (0,jsx_runtime.jsx)(LoadingSpinner/* LoaderV2 */.pR, {});
        case types_and_hooks.TransactionStatus.Confirmed:
            return /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                color: "$neutral2",
                fontSize: 14,
                lineHeight: 24,
                fontFamily: "$body",
                fontWeight: 500,
                children: timeSince
            });
        case types_and_hooks.TransactionStatus.Failed:
            return /*#__PURE__*/ (0,jsx_runtime.jsx)(AlertTriangleFilled/* default */.Z, {});
    }
}
function useDescriptorWithENS(descriptor, otherAccount) {
    const { data: ensName } = (0,api.useENSName)(otherAccount ?? void 0);
    return (0,react.useMemo)(()=>{
        if (descriptor == null || typeof descriptor !== "string" || !otherAccount || !ensName) {
            return descriptor;
        }
        const escaped = otherAccount.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const replacer = new RegExp(escaped, "gi");
        return descriptor.replace(replacer, ensName);
    }, [
        descriptor,
        otherAccount,
        ensName
    ]);
}
function ActivityRow({ activity }) {
    const { chainId, title, descriptor, otherAccount, currencyInfos, hash, prefixIconSrc, suffixIconSrc, offchainOrderDetails, logos, type } = activity;
    const descriptorDisplay = useDescriptorWithENS(descriptor, otherAccount);
    const customIcon = type != null ? ACTIVITY_TYPE_ICON[type] : void 0;
    const openOffchainActivityModal = (0,OffchainActivityModal.useOpenOffchainActivityModal)();
    const openActivityDetailModal = (0,ActivityDetailModal.useOpenActivityDetailModal)();
    const explorerUrl = (0,linking.getExplorerLink)(chainId, hash, linking.ExplorerDataType.TRANSACTION);
    const onClick = (0,react.useCallback)(()=>{
        if (offchainOrderDetails) {
            var _activity_logos, _activity, _activity_logos1, _activity1;
            openOffchainActivityModal(offchainOrderDetails, {
                inputLogo: (_activity = activity) === null || _activity === void 0 ? void 0 : (_activity_logos = _activity.logos) === null || _activity_logos === void 0 ? void 0 : _activity_logos[0],
                outputLogo: (_activity1 = activity) === null || _activity1 === void 0 ? void 0 : (_activity_logos1 = _activity1.logos) === null || _activity_logos1 === void 0 ? void 0 : _activity_logos1[1]
            });
            return;
        }
        if (activity.status === types_and_hooks.TransactionStatus.Pending && !isHash(hash)) {
            return;
        }
        openActivityDetailModal(activity);
    }, [
        activity,
        hash,
        offchainOrderDetails,
        openOffchainActivityModal,
        openActivityDetailModal
    ]);
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Trace["default"], {
        logPress: true,
        element: events.InterfaceElementName.MINI_PORTFOLIO_ACTIVITY_ROW,
        properties: {
            hash,
            chain_id: chainId,
            explorer_url: explorerUrl
        },
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(PortfolioRow/* default */.ZP, {
            left: /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                className: _cn,
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(PortfolioLogo/* PortfolioLogo */.V, {
                    chainId: chainId,
                    currencyInfos: currencyInfos,
                    images: logos,
                    accountAddress: otherAccount,
                    customIcon: customIcon
                })
            }),
            title: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: _cn2,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: _cn3,
                        children: [
                            prefixIconSrc && /*#__PURE__*/ (0,jsx_runtime.jsx)("img", {
                                height: 14,
                                width: 14,
                                src: prefixIconSrc,
                                alt: ""
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "subheading2",
                                numberOfLines: 1,
                                ellipsizeMode: "tail",
                                children: title
                            }),
                            suffixIconSrc && /*#__PURE__*/ (0,jsx_runtime.jsx)("img", {
                                height: 14,
                                width: 14,
                                src: suffixIconSrc,
                                alt: ""
                            })
                        ]
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(StatusIndicator, {
                        activity: activity
                    })
                ]
            }),
            descriptor: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                color: "$neutral2",
                variant: "body3",
                numberOfLines: 1,
                ellipsizeMode: "tail",
                maxWidth: "100%",
                children: descriptorDisplay
            }),
            onClick: onClick
        })
    });
}
__webpack_require__(926723);

// EXTERNAL MODULE: ./src/components/AccountDrawer/MiniPortfolio/Activity/hooks.ts
var hooks = __webpack_require__(186370);
// EXTERNAL MODULE: ./src/components/AccountDrawer/MiniPortfolio/Activity/utils.ts + 2 modules
var utils = __webpack_require__(526462);
// EXTERNAL MODULE: ./src/components/AccountDrawer/MiniPortfolio/Limits/OpenLimitOrdersButton.tsx + 1 modules
var OpenLimitOrdersButton = __webpack_require__(885890);
// EXTERNAL MODULE: ./src/components/AccountDrawer/MiniPortfolio/hooks.ts
var MiniPortfolio_hooks = __webpack_require__(501739);
// EXTERNAL MODULE: ./src/components/AccountDrawer/constants.ts
var constants = __webpack_require__(135156);
// EXTERNAL MODULE: ./src/components/Tokens/loading.tsx
var Tokens_loading = __webpack_require__(738048);
// EXTERNAL MODULE: ./src/components/deprecated/Column.tsx
var Column = __webpack_require__(675941);
// EXTERNAL MODULE: ../../node_modules/jotai/index.js
var jotai = __webpack_require__(677494);
// EXTERNAL MODULE: ./src/lib/styled-components.ts
var styled_components = __webpack_require__(893636);
// EXTERNAL MODULE: ./src/nft/components/profile/view/EmptyWalletContent.tsx
var EmptyWalletContent = __webpack_require__(953092);
// EXTERNAL MODULE: ./src/theme/components/text.tsx
var components_text = __webpack_require__(760733);
// EXTERNAL MODULE: ../../node_modules/@tamagui/animate-presence/dist/esm/AnimatePresence.mjs + 2 modules
var AnimatePresence = __webpack_require__(22405);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/settings/hooks.ts
var settings_hooks = __webpack_require__(102086);
;// CONCATENATED MODULE: ./src/components/AccountDrawer/MiniPortfolio/Activity/ActivityTab.tsx


const ActivityTab_cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _width-10037 ";
















const ActivityGroupWrapper = (0,styled_components/* default */.ZP)((0,Column/* default */.ZP))`
  margin-top: 16px;
  gap: 8px;
`;
const OpenLimitOrdersActivityButton = (0,styled_components/* default */.ZP)((0,OpenLimitOrdersButton/* OpenLimitOrdersButton */.z))`
  width: calc(100% - 32px);
  margin: 0 16px -4px;
`;
function ActivityTab({ account }) {
    const accountDrawer = (0,MiniPortfolio_hooks/* useAccountDrawer */.Q)();
    const setMenu = (0,jotai.useSetAtom)(constants/* miniPortfolioMenuStateAtom */.e2);
    const { activities, loading } = (0,hooks/* useAllActivities */.$2)(account);
    const hideSpam = (0,settings_hooks.useHideSpamTokensSetting)();
    const activityGroups = (0,react.useMemo)(()=>(0,utils/* createGroups */.xE)(activities, hideSpam), [
        activities,
        hideSpam
    ]);
    if (activityGroups.length === 0) {
        if (loading) {
            return /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Tokens_loading/* LoadingBubble */.X, {
                        height: "16px",
                        width: "80px",
                        margin: "16px 16px 8px"
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(PortfolioRow/* PortfolioSkeleton */.r7, {
                        shrinkRight: true
                    })
                ]
            });
        } else {
            return /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(OpenLimitOrdersActivityButton, {
                        openLimitsMenu: ()=>setMenu(constants/* MenuState */.kH.LIMITS),
                        account: account
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(EmptyWalletContent/* EmptyWalletModule */.f, {
                        type: "activity",
                        onNavigateClick: accountDrawer.close
                    })
                ]
            });
        }
    } else {
        return /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsx)(OpenLimitOrdersActivityButton, {
                    openLimitsMenu: ()=>setMenu(constants/* MenuState */.kH.LIMITS),
                    account: account
                }),
                /*#__PURE__*/ (0,jsx_runtime.jsx)(AnimatePresence/* AnimatePresence */.M, {
                    children: activityGroups.map((activityGroup)=>/*#__PURE__*/ (0,jsx_runtime.jsxs)(ActivityGroupWrapper, {
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(components_text/* ThemedText */.T.SubHeader, {
                                    color: "neutral2",
                                    marginLeft: "16px",
                                    children: activityGroup.title
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                    "data-testid": "activity-content",
                                    className: ActivityTab_cn,
                                    children: activityGroup.transactions.map((activity)=>!(hideSpam && activity.isSpam) && /*#__PURE__*/ (0,jsx_runtime.jsx)(ActivityRow, {
                                            activity: activity
                                        }, activity.hash))
                                })
                            ]
                        }, activityGroup.title))
                })
            ]
        });
    }
}
__webpack_require__(904661);


/***/ }),

/***/ 953092:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   f: () => (/* binding */ EmptyWalletModule)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var nft_components_profile_view_icons__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(706419);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(566112);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(439891);
/* harmony import */ var react_router_dom__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(656894);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(725563);
/* harmony import */ var ui_src_components_text__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(820503);


const _cn2 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _mt-t-space-spa1360334051 _gap-t-space-spa1360334080 _flexDirection-column _alignItems-stretch ";
const _cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _alignItems-center _justifyContent-center _height-10037 _width-10037 _pr-t-space-spa1360334080 _pl-t-space-spa1360334080  _pt-_sm_t-space-spa94665593";






const EMPTY_WALLET_CONTENT = {
    nft: {
        title: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
            i18nKey: "nfts.noneYet"
        }),
        subtitle: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
            i18nKey: "nft.buyTransferNFTToStart"
        }),
        actionText: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
            i18nKey: "nft.explore"
        }),
        urlPath: "/nfts",
        icon: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(nft_components_profile_view_icons__WEBPACK_IMPORTED_MODULE_3__/* .EmptyNftsIcon */ .js, {})
    },
    token: {
        title: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
            i18nKey: "tokens.selector.empty.title"
        }),
        subtitle: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
            i18nKey: "nft.buyTransferTokensToStart"
        }),
        actionText: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
            i18nKey: "common.exploreTokens"
        }),
        urlPath: "/tokens",
        icon: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(nft_components_profile_view_icons__WEBPACK_IMPORTED_MODULE_3__/* .EmptyTokensIcon */ .sD, {})
    },
    activity: {
        title: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
            i18nKey: "common.noActivity"
        }),
        subtitle: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
            i18nKey: "nft.willAppearHere"
        }),
        icon: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(nft_components_profile_view_icons__WEBPACK_IMPORTED_MODULE_3__/* .EmptyActivityIcon */ .pW, {})
    },
    pool: {
        title: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
            i18nKey: "nft.noPools"
        }),
        subtitle: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
            i18nKey: "pool.openToStart"
        }),
        actionText: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_i18next__WEBPACK_IMPORTED_MODULE_2__.Trans, {
            i18nKey: "pool.newPosition.plus"
        }),
        urlPath: "/pool",
        icon: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(nft_components_profile_view_icons__WEBPACK_IMPORTED_MODULE_3__/* .EmptyPoolsIcon */ .LT, {})
    }
};
const EmptyWalletModule = ({ type = "nft", onNavigateClick, tokenEmptyActions })=>{
    const navigate = (0,react_router_dom__WEBPACK_IMPORTED_MODULE_4__/* .useNavigate */ .s0)();
    const content = EMPTY_WALLET_CONTENT[type];
    const actionButtonClick = (0,react__WEBPACK_IMPORTED_MODULE_1__.useCallback)((path)=>{
        var _onNavigateClick;
        (_onNavigateClick = onNavigateClick) === null || _onNavigateClick === void 0 ? void 0 : _onNavigateClick();
        navigate(path);
    }, [
        navigate,
        onNavigateClick
    ]);
    const showTokenActions = type === "token" && tokenEmptyActions != null;
    const primaryClick = (0,react__WEBPACK_IMPORTED_MODULE_1__.useCallback)(()=>actionButtonClick(showTokenActions ? tokenEmptyActions.primary.path : content.urlPath ?? ""), [
        showTokenActions,
        tokenEmptyActions,
        content.urlPath,
        actionButtonClick
    ]);
    const secondaryClick = (0,react__WEBPACK_IMPORTED_MODULE_1__.useCallback)(()=>showTokenActions ? actionButtonClick(tokenEmptyActions.secondary.path) : void 0, [
        showTokenActions,
        tokenEmptyActions,
        actionButtonClick
    ]);
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
        className: _cn,
        children: [
            content.icon,
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src_components_text__WEBPACK_IMPORTED_MODULE_5__.Text, {
                variant: "subheading2",
                textAlign: "center",
                mt: "$spacing12",
                children: content.title
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src_components_text__WEBPACK_IMPORTED_MODULE_5__.Text, {
                variant: "body3",
                textAlign: "center",
                mt: "$spacing8",
                color: "$neutral2",
                children: content.subtitle
            }),
            (content.actionText || showTokenActions) && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
                className: _cn2,
                children: showTokenActions ? /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.Fragment, {
                    children: [
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__/* .Button */ .z, {
                            testID: "empty-wallet-buy-crypto-button",
                            variant: "branded",
                            onPress: primaryClick,
                            children: tokenEmptyActions.primary.label
                        }),
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__/* .Button */ .z, {
                            testID: "empty-wallet-explore-tokens-button",
                            emphasis: "secondary",
                            onPress: secondaryClick,
                            children: tokenEmptyActions.secondary.label
                        })
                    ]
                }) : content.urlPath && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_6__/* .Button */ .z, {
                    testID: "nft-explore-nfts-button",
                    variant: "branded",
                    onPress: primaryClick,
                    children: content.actionText
                })
            })
        ]
    });
};
__webpack_require__(57433);


/***/ }),

/***/ 706419:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   LT: () => (/* binding */ EmptyPoolsIcon),
/* harmony export */   js: () => (/* binding */ EmptyNftsIcon),
/* harmony export */   pW: () => (/* binding */ EmptyActivityIcon),
/* harmony export */   sD: () => (/* binding */ EmptyTokensIcon)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var lib_styled_components__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(497596);
/* harmony import */ var theme_colors__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(978413);




const useEmptyStateIconColors = ()=>{
    const theme = (0,lib_styled_components__WEBPACK_IMPORTED_MODULE_1__/* .useTheme */ .Fg)();
    const primary = theme.darkMode ? theme_colors__WEBPACK_IMPORTED_MODULE_2__/* .colors */ .O9.gray150 : theme_colors__WEBPACK_IMPORTED_MODULE_2__/* .colors */ .O9.gray600;
    const secondary = theme.darkMode ? theme_colors__WEBPACK_IMPORTED_MODULE_2__/* .colors */ .O9.gray600 : theme_colors__WEBPACK_IMPORTED_MODULE_2__/* .colors */ .O9.gray300;
    return {
        primary,
        secondary
    };
};
const EmptyActivityIcon = (props)=>{
    const { primary, secondary } = useEmptyStateIconColors();
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("svg", {
        ...props,
        width: "102",
        height: "94",
        viewBox: "0 0 102 94",
        fill: "none",
        xmlns: "http://www.w3.org/2000/svg",
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("path", {
                fillRule: "evenodd",
                clipRule: "evenodd",
                d: "M20.4998 9.00098L5.22859 13.3799C1.51236 14.4455 -0.636389 18.322 0.429224 22.0382L13.6352 68.093C14.7008 71.8092 18.5773 73.958 22.2935 72.8924L56.7921 63H31.4998C25.4246 63 20.4998 58.0752 20.4998 52V9.00098Z",
                fill: secondary
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("path", {
                fillRule: "evenodd",
                clipRule: "evenodd",
                d: "M31.5 0C27.634 0 24.5 3.13401 24.5 7V52C24.5 55.866 27.634 59 31.5 59H56.7364C60.5936 51.6192 67.8907 46.3207 76.5 45.2321V7C76.5 3.13401 73.366 0 69.5 0H31.5ZM37 19C38.3807 19 39.5 17.8807 39.5 16.5C39.5 15.1193 38.3807 14 37 14C35.6193 14 34.5 15.1193 34.5 16.5C34.5 17.8807 35.6193 19 37 19ZM39.5 29.5C39.5 30.8807 38.3807 32 37 32C35.6193 32 34.5 30.8807 34.5 29.5C34.5 28.1193 35.6193 27 37 27C38.3807 27 39.5 28.1193 39.5 29.5ZM37 45C38.3807 45 39.5 43.8807 39.5 42.5C39.5 41.1193 38.3807 40 37 40C35.6193 40 34.5 41.1193 34.5 42.5C34.5 43.8807 35.6193 45 37 45ZM44.5 16.5C44.5 15.1193 45.6193 14 47 14H64C65.3807 14 66.5 15.1193 66.5 16.5C66.5 17.8807 65.3807 19 64 19H47C45.6193 19 44.5 17.8807 44.5 16.5ZM47 27C45.6193 27 44.5 28.1193 44.5 29.5C44.5 30.8807 45.6193 32 47 32H64C65.3807 32 66.5 30.8807 66.5 29.5C66.5 28.1193 65.3807 27 64 27H47ZM44.5 42.5C44.5 41.1193 45.6193 40 47 40H64C65.3807 40 66.5 41.1193 66.5 42.5C66.5 43.8807 65.3807 45 64 45H47C45.6193 45 44.5 43.8807 44.5 42.5Z",
                fill: secondary
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("path", {
                fillRule: "evenodd",
                clipRule: "evenodd",
                d: "M79.7939 93.0254C91.9442 93.0254 101.794 83.1757 101.794 71.0254C101.794 58.8751 91.9442 49.0254 79.7939 49.0254C67.6437 49.0254 57.7939 58.8751 57.7939 71.0254C57.7939 83.1757 67.6437 93.0254 79.7939 93.0254ZM88.0433 71.0251L79.7936 62.7754L71.544 71.0251L79.7936 79.2748L88.0433 71.0251Z",
                fill: primary
            })
        ]
    });
};
const EmptyNftsIcon = (props)=>{
    const { primary } = useEmptyStateIconColors();
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("svg", {
        ...props,
        width: "116",
        height: "116",
        viewBox: "0 0 116 116",
        fill: "none",
        xmlns: "http://www.w3.org/2000/svg",
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("path", {
                fillRule: "evenodd",
                clipRule: "evenodd",
                d: "M106.673 12.4027C110.616 13.5333 112.895 17.6462 111.765 21.5891L97.7533 70.4529C96.8931 73.4525 94.307 75.4896 91.3828 75.7948C91.4046 75.5034 91.4157 75.2091 91.4157 74.9121V27.1674C91.4157 20.7217 86.1904 15.4965 79.7447 15.4965H56.1167L58.7303 6.38172C59.8609 2.43883 63.9738 0.159015 67.9167 1.28962L106.673 12.4027Z",
                fill: primary
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("path", {
                fillRule: "evenodd",
                clipRule: "evenodd",
                d: "M32 27.7402C32 23.322 35.5817 19.7402 40 19.7402H79.1717C83.59 19.7402 87.1717 23.322 87.1717 27.7402V74.3389C87.1717 78.7572 83.59 82.3389 79.1717 82.3389H40C35.5817 82.3389 32 78.7572 32 74.3389V27.7402ZM57.1717 42.7402C57.1717 46.6062 53.8138 49.7402 49.6717 49.7402C45.5296 49.7402 42.1717 46.6062 42.1717 42.7402C42.1717 38.8742 45.5296 35.7402 49.6717 35.7402C53.8138 35.7402 57.1717 38.8742 57.1717 42.7402ZM36.1717 60.8153C37.2808 58.3975 40.7688 54.8201 45.7381 54.3677C51.977 53.7997 55.3044 57.8295 56.5522 60.0094C59.8797 55.4423 67.0336 46.8724 72.3575 45.9053C77.6814 44.9381 81.7853 48.4574 83.1717 50.338V72.6975C83.1717 75.4825 80.914 77.7402 78.1289 77.7402H41.2144C38.4294 77.7402 36.1717 75.4825 36.1717 72.6975V60.8153Z",
                fill: primary
            })
        ]
    });
};
const EmptyPoolsIcon = (props)=>{
    const { primary, secondary } = useEmptyStateIconColors();
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("svg", {
        ...props,
        width: "81",
        height: "97",
        viewBox: "0 0 81 85",
        fill: "none",
        xmlns: "http://www.w3.org/2000/svg",
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("path", {
                fillRule: "evenodd",
                clipRule: "evenodd",
                d: "M40.98 44C53.1302 44 62.98 34.1503 62.98 22C62.98 9.84974 53.1302 0 40.98 0C28.8297 0 18.98 9.84974 18.98 22C18.98 34.1503 28.8297 44 40.98 44ZM49.23 22L40.98 13.75L32.73 22L40.98 30.25L49.23 22Z",
                fill: primary
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("path", {
                d: "M2.5 63.1986C12.9105 63.1986 20.7173 53.0581 20.7173 53.0581C20.7173 53.0581 28.5241 63.1986 38.9346 63.1986C49.3409 63.1986 59.7514 53.0581 59.7514 53.0581C59.7514 53.0581 70.1619 63.1986 77.9687 63.1986M2.5 82.2504C12.9105 82.2504 20.7173 72.1099 20.7173 72.1099C20.7173 72.1099 28.5241 82.2504 38.9346 82.2504C49.3409 82.2504 59.7514 72.1099 59.7514 72.1099C59.7514 72.1099 70.1619 82.2504 77.9687 82.2504",
                stroke: secondary,
                strokeWidth: "5",
                strokeLinecap: "round",
                strokeLinejoin: "round"
            })
        ]
    });
};
const EmptyTokensIcon = (props)=>{
    const { primary, secondary } = useEmptyStateIconColors();
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("svg", {
        ...props,
        width: "91",
        height: "80",
        viewBox: "0 0 91 80",
        fill: "none",
        xmlns: "http://www.w3.org/2000/svg",
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("path", {
                fillRule: "evenodd",
                clipRule: "evenodd",
                d: "M3 0C1.61929 0 0.5 1.11929 0.5 2.5C0.5 3.88071 1.61929 5 3 5L57 5C58.3807 5.00001 59.5 3.88072 59.5 2.50001C59.5 1.11929 58.3807 5.06009e-06 57 4.93939e-06L3 0ZM7.51953 11.1055H10.5143C13.5091 11.1055 15.0065 12.6029 15.0065 15.5977V18.5924C15.0065 21.5872 13.5091 23.0846 10.5143 23.0846H7.51953C4.52474 23.0846 3.02734 21.5872 3.02734 18.5924V15.5977C3.02734 12.6029 4.52474 11.1055 7.51953 11.1055ZM31.4779 11.1055H28.4831C25.4883 11.1055 23.9909 12.6029 23.9909 15.5977V18.5924C23.9909 21.5872 25.4883 23.0846 28.4831 23.0846H31.4779C34.4726 23.0846 35.97 21.5872 35.97 18.5924V15.5977C35.97 12.6029 34.4726 11.1055 31.4779 11.1055ZM49.4466 11.1055H52.4414C55.4362 11.1055 56.9336 12.6029 56.9336 15.5977V18.5924C56.9336 21.5872 55.4362 23.0846 52.4414 23.0846H49.4466C46.4518 23.0846 44.9544 21.5872 44.9544 18.5924V15.5977C44.9544 12.6029 46.4518 11.1055 49.4466 11.1055ZM10.5143 31.47H7.51953C4.52474 31.47 3.02734 32.9674 3.02734 35.9622V38.957C3.02734 41.9518 4.52474 43.4492 7.51953 43.4492H10.5143C13.5091 43.4492 15.0065 41.9518 15.0065 38.957V35.9622C15.0065 32.9674 13.5091 31.47 10.5143 31.47ZM28.4831 31.47H31.4779C34.4726 31.47 35.97 32.9674 35.97 35.9622V38.957C35.97 41.9518 34.4726 43.4492 31.4779 43.4492H28.4831C25.4883 43.4492 23.9909 41.9518 23.9909 38.957V35.9622C23.9909 32.9674 25.4883 31.47 28.4831 31.47ZM52.4414 31.47H49.4466C46.4518 31.47 44.9544 32.9674 44.9544 35.9622V38.957C44.9544 41.1067 45.726 42.4849 47.2691 43.0915C49.7015 39.5566 52.9858 36.6532 56.8257 34.6779C56.4335 32.5393 54.9721 31.47 52.4414 31.47Z",
                fill: secondary
            }),
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("path", {
                fillRule: "evenodd",
                clipRule: "evenodd",
                d: "M68.7031 79.8125C80.8534 79.8125 90.7031 69.9628 90.7031 57.8125C90.7031 45.6622 80.8534 35.8125 68.7031 35.8125C56.5529 35.8125 46.7031 45.6622 46.7031 57.8125C46.7031 69.9628 56.5529 79.8125 68.7031 79.8125ZM76.9524 57.8122L68.7027 49.5625L60.4531 57.8122L68.7027 66.0619L76.9524 57.8122Z",
                fill: primary
            })
        ]
    });
};


/***/ })

}]);