"use strict";
(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[7558],{

/***/ 447568:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 327558:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

// ESM COMPAT FLAG
__webpack_require__.r(__webpack_exports__);

// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  PrivacyChoicesModal: () => (/* binding */ PrivacyChoicesModal)
});

// EXTERNAL MODULE: ../../node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(384250);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/events.ts
var events = __webpack_require__(478350);
// EXTERNAL MODULE: ./src/components/PrivacyChoices/constants.ts
var constants = __webpack_require__(64590);
// EXTERNAL MODULE: ./src/hooks/useModalState.ts
var useModalState = __webpack_require__(101033);
// EXTERNAL MODULE: ../../node_modules/jotai/index.js
var jotai = __webpack_require__(677494);
// EXTERNAL MODULE: ../../node_modules/jotai/utils.js
var utils = __webpack_require__(780387);
// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
// EXTERNAL MODULE: ../../node_modules/react-i18next/dist/es/index.js + 15 modules
var es = __webpack_require__(439891);
// EXTERNAL MODULE: ../../packages/ui/src/components/modal/AdaptiveWebModal.tsx + 2 modules
var AdaptiveWebModal = __webpack_require__(481970);
// EXTERNAL MODULE: ../../packages/ui/src/components/text/Text.tsx + 1 modules
var Text = __webpack_require__(820503);
// EXTERNAL MODULE: ../../node_modules/tamagui/dist/esm/views/Anchor.mjs
var Anchor = __webpack_require__(920449);
// EXTERNAL MODULE: ../../packages/ui/src/components/checkbox/Checkbox.tsx
var Checkbox = __webpack_require__(482258);
// EXTERNAL MODULE: ../../packages/ui/src/components/buttons/Button/Button.tsx
var Button = __webpack_require__(725563);
// EXTERNAL MODULE: ../../node_modules/react-native-svg/lib/module/index.js + 14 modules
var lib_module = __webpack_require__(7182);
// EXTERNAL MODULE: ../../packages/ui/src/components/factories/createIcon.tsx + 1 modules
var createIcon = __webpack_require__(619695);
;// CONCATENATED MODULE: ../../packages/ui/src/components/icons/Lock.tsx




const [Lock, AnimatedLock] = (0,createIcon/* createIcon */.I)({
    name: "Lock",
    getIcon: (props)=>/*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Svg */.ny, {
            viewBox: "0 0 24 24",
            fill: "none",
            ...props,
            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Path */.y$, {
                d: "M16.75 9.05811V7C16.75 4.38 14.62 2.25 12 2.25C9.38 2.25 7.25 4.38 7.25 7V9.05811C5.752 9.29111 5 10.269 5 12V18C5 20 6 21 8 21H16C18 21 19 20 19 18V12C19 10.269 18.248 9.29111 16.75 9.05811ZM12.75 14.9871V17C12.75 17.414 12.414 17.75 12 17.75C11.586 17.75 11.25 17.414 11.25 17V14.9619C10.962 14.7329 10.7649 14.395 10.7649 14C10.7649 13.31 11.32 12.75 12.01 12.75H12.02C12.71 12.75 13.27 13.31 13.27 14C13.27 14.412 13.057 14.7601 12.75 14.9871ZM15.25 9H8.75V7C8.75 5.21 10.21 3.75 12 3.75C13.79 3.75 15.25 5.21 15.25 7V9Z",
                fill: "currentColor"
            })
        })
});

// EXTERNAL MODULE: ../../packages/uniswap/src/components/modals/Modal.web.tsx
var Modal_web = __webpack_require__(547314);
// EXTERNAL MODULE: ../../packages/uniswap/src/constants/urls.ts
var urls = __webpack_require__(796058);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/Trace.tsx
var Trace = __webpack_require__(720720);
;// CONCATENATED MODULE: ./src/components/PrivacyChoices/index.tsx


const _cn8 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row ";
const _cn7 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _gap-t-space-gap1569 ";
const _cn6 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _pt-t-space-pad1331704925 _pr-t-space-pad1331704925 _pb-t-space-pad1331704925 _pl-t-space-pad1331704925 _borderTopLeftRadius-t-radius-ro291586449 _borderTopRightRadius-t-radius-ro291586449 _borderBottomRightRadius-t-radius-ro291586449 _borderBottomLeftRadius-t-radius-ro291586449 _borderTopColor-surface3 _borderRightColor-surface3 _borderBottomColor-surface3 _borderLeftColor-surface3 _borderTopStyle-solid _borderRightStyle-solid _borderBottomStyle-solid _borderLeftStyle-solid _gap-t-space-gap56 ";
const _cn5 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _backgroundColor-surface3 _pt-t-space-spa1360334080 _pr-t-space-spa1360334080 _pb-t-space-spa1360334080 _pl-t-space-spa1360334080 _borderTopLeftRadius-t-radius-ro291586453 _borderTopRightRadius-t-radius-ro291586453 _borderBottomRightRadius-t-radius-ro291586453 _borderBottomLeftRadius-t-radius-ro291586453 ";
const _cn4 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _alignItems-center _gap-t-space-gap1573 ";
const _cn3 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-flex-end ";
const _cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _pt-t-space-spa1360334051 _pb-t-space-spa1360334051 _pr-t-space-spa1360334047 _pl-t-space-spa1360334047 _gap-t-space-spa1360334047 ";
const _cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-1 _flexDirection-column _flexGrow-1 ";













function PrivacyChoicesModal() {
    const { isOpen, closeModal } = (0,useModalState/* useModalState */.X)(events.ModalName.PrivacyChoices);
    const { t } = (0,es.useTranslation)();
    const privacySharingOptOutAtom = (0,utils.atomWithStorage)(constants/* PRIVACY_SHARING_OPT_OUT_STORAGE_KEY */.o, false);
    const [privacySharingOptOut, setPrivacySharingOptOut] = (0,jotai.useAtom)(privacySharingOptOutAtom);
    const [isOptOutChecked, setIsOptOutChecked] = (0,react.useState)(privacySharingOptOut);
    const closeAndResetModal = (0,react.useCallback)(()=>{
        setIsOptOutChecked(privacySharingOptOut);
        closeModal();
    }, [
        privacySharingOptOut,
        closeModal,
        setIsOptOutChecked
    ]);
    const handleSave = (0,react.useCallback)(()=>{
        setPrivacySharingOptOut(isOptOutChecked);
        closeModal();
    }, [
        isOptOutChecked,
        closeModal,
        setPrivacySharingOptOut
    ]);
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Modal_web.Modal, {
        name: events.ModalName.PrivacyChoices,
        isModalOpen: isOpen,
        onClose: closeAndResetModal,
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
            className: _cn,
            children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: _cn2,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                        className: _cn3,
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Trace["default"], {
                            logPress: true,
                            element: events.InterfaceElementName.CLOSE_BUTTON,
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(AdaptiveWebModal/* ModalCloseIcon */.Su, {
                                onClose: closeAndResetModal
                            })
                        })
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: _cn4,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                className: _cn5,
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Lock, {
                                    color: "$neutral1",
                                    size: "$icon.24"
                                })
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "subheading1",
                                children: t("common.privacyChoices")
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "body3",
                                color: "$neutral2",
                                textAlign: "center",
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                    i18nKey: "common.privacyChoices.description",
                                    components: {
                                        privacyLink: /*#__PURE__*/ (0,jsx_runtime.jsx)(Anchor/* Anchor */.e, {
                                            href: urls.uniswapUrls.privacyPolicyUrl,
                                            target: "_blank",
                                            textDecorationLine: "none",
                                            fontSize: "inherit"
                                        })
                                    }
                                })
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                className: _cn6,
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                        className: _cn7,
                                        children: [
                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Checkbox/* Checkbox */.X, {
                                                checked: isOptOutChecked,
                                                onCheckedChange: (checked)=>setIsOptOutChecked(!!checked)
                                            }),
                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                variant: "buttonLabel2",
                                                color: "$neutral1",
                                                children: t("common.privacyChoices.checkbox.label")
                                            })
                                        ]
                                    }),
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                        variant: "body4",
                                        color: "$neutral2",
                                        children: t("common.privacyChoices.checkbox.description")
                                    })
                                ]
                            })
                        ]
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                        variant: "body4",
                        color: "$neutral2",
                        fontSize: 10,
                        children: t("common.privacyChoices.disclaimer")
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                        className: _cn8,
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                            emphasis: "secondary",
                            onPress: handleSave,
                            children: t("common.button.save")
                        })
                    })
                ]
            })
        })
    });
}
__webpack_require__(447568);


/***/ })

}]);