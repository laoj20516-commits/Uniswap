(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[3008],{

/***/ 133538:
/***/ ((__unused_webpack_module, exports, __webpack_require__) => {

var __webpack_unused_export__;
var _interopRequireDefault=__webpack_require__(704638);__webpack_unused_export__ = ({value:true});exports._=exportSeedPhrase;var _asyncToGenerator2=_interopRequireDefault(__webpack_require__(679283));var _buffer=__webpack_require__(967707);var _embeddedWallet=__webpack_require__(110641);function exportSeedPhrase(){return _exportSeedPhrase.apply(this,arguments);}function _exportSeedPhrase(){_exportSeedPhrase=(0,_asyncToGenerator2.default)(function*(){var keyPair=yield window.crypto.subtle.generateKey({name:'RSA-OAEP',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['encrypt','decrypt']);var publicKeySpki=yield window.crypto.subtle.exportKey('spki',keyPair.publicKey);var publicKeyBase64=_buffer.Buffer.from(publicKeySpki).toString('base64');var encryptedSeedPhrase=yield(0,_embeddedWallet.exportEncryptedSeedPhrase)(publicKeyBase64);if(!encryptedSeedPhrase){return undefined;}var decryptedSeedPhrase=yield window.crypto.subtle.decrypt({name:'RSA-OAEP'},keyPair.privateKey,_buffer.Buffer.from(encryptedSeedPhrase,'base64'));return new TextDecoder().decode(decryptedSeedPhrase);});return _exportSeedPhrase.apply(this,arguments);}

/***/ }),

/***/ 946740:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 723008:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
// ESM COMPAT FLAG
__webpack_require__.r(__webpack_exports__);

// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  RecoveryPhraseModal: () => (/* binding */ RecoveryPhraseModal)
});

// EXTERNAL MODULE: ../../node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(384250);
// EXTERNAL MODULE: ./src/components/NavBar/DownloadApp/Modal/Content.tsx
var Content = __webpack_require__(854330);
// EXTERNAL MODULE: ./src/hooks/useModalState.ts
var useModalState = __webpack_require__(101033);
// EXTERNAL MODULE: ./src/hooks/usePasskeyAuthWithHelpModal.ts
var usePasskeyAuthWithHelpModal = __webpack_require__(420035);
// EXTERNAL MODULE: ../../node_modules/jotai/index.js
var jotai = __webpack_require__(677494);
// EXTERNAL MODULE: ../../node_modules/ms/index.js
var ms = __webpack_require__(510936);
var ms_default = /*#__PURE__*/__webpack_require__.n(ms);
// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
// EXTERNAL MODULE: ../../node_modules/react-feather/dist/icons/x.js
var x = __webpack_require__(690341);
// EXTERNAL MODULE: ../../node_modules/react-i18next/dist/es/index.js + 15 modules
var es = __webpack_require__(439891);
;// CONCATENATED MODULE: ./src/state/recoveryPhraseSeedWords.ts


const recoveryPhraseSeedWordsAtom = (0,jotai.atom)(void 0);
let recoveryPhraseExportInFlight = null;
function coalesceRecoveryPhraseExport(run) {
    if (!recoveryPhraseExportInFlight) {
        recoveryPhraseExportInFlight = run().finally(()=>{
            recoveryPhraseExportInFlight = null;
        });
    }
    return recoveryPhraseExportInFlight;
}
function parseRecoveryPhraseWords(phrase) {
    if (phrase === void 0) {
        return void 0;
    }
    const words = phrase.trim().split(/\s+/).filter((w)=>w.length > 0);
    if (words.length !== 12 && words.length !== 24) {
        return void 0;
    }
    return words;
}

// EXTERNAL MODULE: ./src/theme/components/CopyHelper.tsx + 1 modules
var CopyHelper = __webpack_require__(103978);
// EXTERNAL MODULE: ./src/theme/components/styles/clickable.tsx
var clickable = __webpack_require__(350501);
// EXTERNAL MODULE: ../../node_modules/@tamagui/web/dist/esm/styled.mjs + 2 modules
var styled = __webpack_require__(56250);
// EXTERNAL MODULE: ../../packages/ui/src/components/text/Text.tsx + 1 modules
var Text = __webpack_require__(820503);
// EXTERNAL MODULE: ../../packages/ui/src/loading/Loader.tsx + 2 modules
var Loader = __webpack_require__(46216);
// EXTERNAL MODULE: ../../packages/ui/src/components/layout/Flex.tsx
var Flex = __webpack_require__(27026);
// EXTERNAL MODULE: ../../node_modules/react-native-svg/lib/module/index.js + 14 modules
var lib_module = __webpack_require__(7182);
// EXTERNAL MODULE: ../../packages/ui/src/components/factories/createIcon.tsx + 1 modules
var createIcon = __webpack_require__(619695);
;// CONCATENATED MODULE: ../../packages/ui/src/components/icons/EyeSlash.tsx




const [EyeSlash, AnimatedEyeSlash] = (0,createIcon/* createIcon */.I)({
    name: "EyeSlash",
    getIcon: (props)=>/*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Svg */.ny, {
            viewBox: "0 0 20 20",
            fill: "none",
            ...props,
            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(lib_module/* Path */.y$, {
                d: "M16.5448 8.87234C16.9638 9.56568 16.9638 10.4342 16.5448 11.1276C15.6076 12.6895 13.5123 15.3333 9.99994 15.3333C9.43003 15.3333 8.89368 15.2609 8.3954 15.1352C8.22549 15.0925 8.17206 14.8747 8.29625 14.7512L9.74082 13.3067C9.8292 13.2183 9.93898 13.238 9.99994 13.238C11.7858 13.238 13.238 11.7851 13.238 9.99995C13.238 9.93899 13.2289 9.81858 13.2922 9.75534L15.3813 7.66624C15.478 7.56948 15.641 7.57946 15.7256 7.68689C16.0608 8.11051 16.3337 8.51653 16.5448 8.87234ZM17.2609 3.54664L3.54663 17.2609C3.43539 17.3722 3.28908 17.4285 3.14279 17.4285C2.99651 17.4285 2.8502 17.3729 2.73896 17.2609C2.51572 17.0377 2.51572 16.6758 2.73896 16.4525L5.56188 13.6296C4.59426 12.806 3.89244 11.856 3.45511 11.1268C3.03606 10.4335 3.03606 9.56493 3.45511 8.8716C4.39225 7.30969 6.48756 4.66587 9.99994 4.66587C11.3896 4.66587 12.5501 5.08256 13.5146 5.67684L16.4532 2.73823C16.6765 2.51499 17.0384 2.51499 17.2617 2.73823C17.4849 2.96147 17.4841 3.3234 17.2609 3.54664ZM7.34852 11.843L8.17813 11.0133C8.00899 10.7124 7.9047 10.3702 7.9047 9.99995C7.9047 9.73328 7.95799 9.48186 8.04941 9.24567C8.19418 9.36757 8.377 9.44377 8.58271 9.44377C9.05509 9.44377 9.44376 9.0551 9.44376 8.58272C9.44376 8.37701 9.36756 8.19419 9.24566 8.04943C9.48185 7.958 9.73327 7.90471 9.99994 7.90471C10.3702 7.90471 10.7131 8.009 11.0133 8.17815L11.8429 7.34853C11.3188 6.9813 10.6849 6.76185 9.99994 6.76185C8.21708 6.76185 6.76184 8.21709 6.76184 9.99995C6.76184 10.6857 6.98128 11.3188 7.34852 11.843Z",
                fill: "currentColor"
            })
        })
});

// EXTERNAL MODULE: ../../packages/ui/src/components/icons/LockedDocument.tsx
var LockedDocument = __webpack_require__(208942);
// EXTERNAL MODULE: ../../packages/ui/src/theme/zIndexes.ts
var zIndexes = __webpack_require__(473157);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/modals/Modal.web.tsx
var Modal_web = __webpack_require__(547314);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/passkey/utils.web.ts
var utils_web = __webpack_require__(133538);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/events.ts
var events = __webpack_require__(478350);
// EXTERNAL MODULE: ../../packages/utilities/src/logger/logger.ts + 1 modules
var logger = __webpack_require__(601332);
// EXTERNAL MODULE: ../../packages/utilities/src/react/hooks.ts
var hooks = __webpack_require__(832047);
;// CONCATENATED MODULE: ./src/components/RecoveryPhrase/Modal.tsx

function asyncGeneratorStep(gen, resolve, reject, _next, _throw, key, arg) {
    try {
        var info = gen[key](arg);
        var value = info.value;
    } catch (error) {
        reject(error);
        return;
    }
    if (info.done) {
        resolve(value);
    } else {
        Promise.resolve(value).then(_next, _throw);
    }
}
function _async_to_generator(fn) {
    return function() {
        var self = this, args = arguments;
        return new Promise(function(resolve, reject) {
            var gen = fn.apply(self, args);
            function _next(value) {
                asyncGeneratorStep(gen, resolve, reject, _next, _throw, "next", value);
            }
            function _throw(err) {
                asyncGeneratorStep(gen, resolve, reject, _next, _throw, "throw", err);
            }
            _next(undefined);
        });
    };
}

const _cn7 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _pt-t-space-pad95589114 _pb-t-space-pad95589114 _pr-10px _pl-10px _gap-t-space-gap52 _opacity-0--8 _borderTopLeftRadius-t-radius-ro291586424 _borderTopRightRadius-t-radius-ro291586424 _borderBottomRightRadius-t-radius-ro291586424 _borderBottomLeftRadius-t-radius-ro291586424 _background-surface1 _borderTopWidth-1px _borderRightWidth-1px _borderBottomWidth-1px _borderLeftWidth-1px _borderTopStyle-solid _borderRightStyle-solid _borderBottomStyle-solid _borderLeftStyle-solid _borderTopColor-surface3 _borderRightColor-surface3 _borderBottomColor-surface3 _borderLeftColor-surface3 _position-absolute _left-5037 _top-0 _transform-translate-51285172859 _zIndex-1 _cursor-pointer _userSelect-none _opacity-0hover-0--6 ";
const _cn6 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexDirection-column _flexShrink-0 _gap-t-space-gap1573 _width-88px ";
const _cn5 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _minHeight-0px _minWidth-0px _flexShrink-0 _pt-t-space-spa1360334018 _pr-t-space-spa1360334018 _pb-t-space-spa1360334018 _pl-t-space-spa1360334018 _gap-t-space-spa1360334014 _flexDirection-row _borderTopLeftRadius-t-radius-ro291586424 _borderTopRightRadius-t-radius-ro291586424 _borderBottomRightRadius-t-radius-ro291586424 _borderBottomLeftRadius-t-radius-ro291586424 _borderTopWidth-1px _borderRightWidth-1px _borderBottomWidth-1px _borderLeftWidth-1px _borderTopStyle-solid _borderRightStyle-solid _borderBottomStyle-solid _borderLeftStyle-solid _borderTopColor-surface2 _borderRightColor-surface2 _borderBottomColor-surface2 _borderLeftColor-surface2 _width-10037 _position-relative _backgroundColor-surface2 ";
const _cn4 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _pt-t-space-spa1360334080 _pr-t-space-spa1360334080 _pb-t-space-spa1360334080 _pl-t-space-spa1360334080 _background-surface3 _borderTopLeftRadius-t-radius-ro291586453 _borderTopRightRadius-t-radius-ro291586453 _borderBottomRightRadius-t-radius-ro291586453 _borderBottomLeftRadius-t-radius-ro291586453 ";
const _cn3 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _position-absolute _top-32px _right-32px ";
const _cn2 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexDirection-column _flexShrink-0 _width-10037 _height-16px _mb-t-space-pad95589114 _backgroundColor-surface3 _borderTopLeftRadius-t-radius-ro291586449 _borderTopRightRadius-t-radius-ro291586449 _borderBottomRightRadius-t-radius-ro291586449 _borderBottomLeftRadius-t-radius-ro291586449 ";
const _cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap56 ";




















const StyledX = (0,styled/* styled */.z)(x/* default */.Z, {
    color: "$neutral2",
    zIndex: 1,
    ...clickable/* ClickableTamaguiStyle */.G
});
function Seed({ seed, position, revealed }) {
    return seed ? revealed ? /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
        className: _cn,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                variant: "body2",
                lineHeight: "24px",
                color: "$neutral2",
                width: "$gap16",
                children: position
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                variant: "body2",
                lineHeight: "24px",
                children: seed
            })
        ]
    }) : /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
        className: _cn2
    }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(Loader/* Loader */.a.Box, {
        flexShrink: 0,
        width: "100%",
        height: "18px",
        mb: "$padding8"
    });
}
function RecoveryPhraseModal() {
    const { t } = (0,es.useTranslation)();
    const { isOpen, closeModal } = (0,useModalState/* useModalState */.X)(events.ModalName.RecoveryPhrase);
    const [seedPhrase, setSeedPhrase] = (0,jotai.useAtom)(recoveryPhraseSeedWordsAtom);
    const [isRevealed, setIsRevealed] = (0,react.useState)(false);
    const hideRevealTimeoutRef = (0,react.useRef)(null);
    const clearHideRevealTimeout = (0,hooks.useEvent)(()=>{
        if (hideRevealTimeoutRef.current !== null) {
            clearTimeout(hideRevealTimeoutRef.current);
            hideRevealTimeoutRef.current = null;
        }
    });
    const applyExportedPhrase = (0,hooks.useEvent)((phrase)=>{
        if (phrase === void 0) {
            return;
        }
        const words = parseRecoveryPhraseWords(phrase);
        if (!words) {
            (0,logger.getLogger)().error(new Error("Recovery phrase export returned unexpected word count"), {
                tags: {
                    file: "RecoveryPhrase/Modal.tsx",
                    function: "applyExportedPhrase"
                },
                extra: {
                    wordCount: phrase.trim().split(/\s+/).filter(Boolean).length
                }
            });
            return;
        }
        setSeedPhrase(words);
    });
    const handleClose = (0,hooks.useEvent)(()=>{
        clearHideRevealTimeout();
        closeModal();
        setIsRevealed(false);
        setSeedPhrase(void 0);
    });
    const seedPhraseContentRef = (0,react.useRef)(null);
    (0,hooks.useOnClickOutside)(seedPhraseContentRef, isRevealed ? ()=>setIsRevealed(false) : void 0);
    const { mutateAsync: exportSeedPhraseAsync } = (0,usePasskeyAuthWithHelpModal/* usePasskeyAuthWithHelpModal */.d)(/*#__PURE__*/ _async_to_generator(function*() {
        const phrase = yield (0,utils_web/* exportSeedPhrase */._)();
        applyExportedPhrase(phrase);
        return phrase;
    }));
    const exportSeedPhraseAsyncRef = (0,react.useRef)(exportSeedPhraseAsync);
    exportSeedPhraseAsyncRef.current = exportSeedPhraseAsync;
    const handleReveal = (0,hooks.useEvent)(()=>{
        setIsRevealed(true);
        clearHideRevealTimeout();
        hideRevealTimeoutRef.current = setTimeout(()=>{
            setIsRevealed(false);
            hideRevealTimeoutRef.current = null;
        }, ms_default()("1m"));
    });
    (0,react.useEffect)(()=>{
        if (!isOpen) {
            return;
        }
        void coalesceRecoveryPhraseExport(/*#__PURE__*/ _async_to_generator(function*() {
            setSeedPhrase(void 0);
            setIsRevealed(false);
            return exportSeedPhraseAsyncRef.current();
        })).then((phrase)=>{
            applyExportedPhrase(phrase);
        }).catch(()=>void 0);
    }, [
        applyExportedPhrase,
        isOpen,
        setSeedPhrase
    ]);
    (0,react.useEffect)(()=>{
        return ()=>{
            clearHideRevealTimeout();
        };
    }, [
        clearHideRevealTimeout
    ]);
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(Modal_web.Modal, {
        position: "relative",
        name: events.ModalName.RecoveryPhrase,
        isModalOpen: isOpen,
        onClose: handleClose,
        maxWidth: 464,
        zIndex: zIndexes/* zIndexes */.U.popover,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                className: _cn3,
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(StyledX, {
                    onClick: handleClose
                })
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(Content/* ModalContent */.h, {
                title: t("setting.recoveryPhrase.title"),
                subtext: t("setting.recoveryPhrase.view.warning.message1"),
                header: /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                    className: _cn4,
                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(LockedDocument/* LockedDocument */.X, {
                        size: "$icon.24"
                    })
                }),
                maxWidth: void 0,
                children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                    ref: seedPhraseContentRef,
                    className: _cn5,
                    children: [
                        Array.from({
                            length: 3
                        }).map((_, i)=>/*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                className: _cn6,
                                children: Array.from({
                                    length: 4
                                }).map((_2, j)=>{
                                    var _seedPhrase;
                                    const index = i * 4 + j + 1;
                                    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Seed, {
                                        seed: (_seedPhrase = seedPhrase) === null || _seedPhrase === void 0 ? void 0 : _seedPhrase[index - 1],
                                        position: index,
                                        revealed: isRevealed
                                    }, `recovery-phrase-item-${index}`);
                                })
                            }, `recovery-phrase-cover-col-${i}`)),
                        !!seedPhrase && !isRevealed && /*#__PURE__*/ (0,jsx_runtime.jsxs)(Flex.Flex, {
                            role: "button",
                            "aria-label": t("common.button.reveal"),
                            position: "absolute",
                            py: "$padding8",
                            px: "10px",
                            gap: "$gap4",
                            flexDirection: "row",
                            alignItems: "center",
                            backgroundColor: "$surface1",
                            borderRadius: "$rounded16",
                            borderWidth: "1px",
                            borderStyle: "solid",
                            borderColor: "$surface2",
                            top: "50%",
                            left: "50%",
                            hoverStyle: {
                                opacity: 0.6
                            },
                            cursor: "pointer",
                            userSelect: "none",
                            transform: "translate(-50%, -50%)",
                            onPress: handleReveal,
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(EyeSlash, {
                                    minHeight: 20,
                                    minWidth: 20,
                                    color: "$accent1"
                                }),
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                    variant: "buttonLabel3",
                                    color: "$accent1",
                                    children: t("common.button.reveal")
                                })
                            ]
                        }),
                        isRevealed && !!seedPhrase && /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                            onClick: ()=>{
                                clearHideRevealTimeout();
                                hideRevealTimeoutRef.current = setTimeout(()=>{
                                    setIsRevealed(false);
                                    hideRevealTimeoutRef.current = null;
                                }, 500);
                            },
                            className: _cn7,
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(CopyHelper/* CopyHelper */.W, {
                                iconSize: 20,
                                iconPosition: "left",
                                toCopy: seedPhrase.join(" "),
                                children: t("common.button.copy")
                            })
                        })
                    ]
                })
            })
        ]
    });
}
__webpack_require__(946740);


/***/ })

}]);