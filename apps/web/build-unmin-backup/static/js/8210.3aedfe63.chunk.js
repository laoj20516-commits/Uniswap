"use strict";
(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[8210],{

/***/ 604356:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 417724:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 178210:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

// ESM COMPAT FLAG
__webpack_require__.r(__webpack_exports__);

// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  "default": () => (/* binding */ AddressClaimModal)
});

// EXTERNAL MODULE: ../../node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(384250);
// EXTERNAL MODULE: ../../node_modules/@ethersproject/address/lib.esm/index.js + 2 modules
var lib_esm = __webpack_require__(153584);
// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
;// CONCATENATED MODULE: ./src/assets/images/blue-loader.svg
var _path;
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }

function SvgBlueLoader({
  title,
  titleId,
  ...props
}, svgRef) {
  return /*#__PURE__*/React.createElement("svg", _extends({
    width: 94,
    height: 94,
    viewBox: "0 0 94 94",
    fill: "none",
    xmlns: "http://www.w3.org/2000/svg",
    ref: svgRef,
    "aria-labelledby": titleId
  }, props), title ? /*#__PURE__*/React.createElement("title", {
    id: titleId
  }, title) : null, _path || (_path = /*#__PURE__*/React.createElement("path", {
    d: "M92 47C92 22.1472 71.8528 2 47 2C22.1472 2 2 22.1472 2 47C2 71.8528 22.1472 92 47 92",
    stroke: "#2172E5",
    strokeWidth: 3,
    strokeLinecap: "round",
    strokeLinejoin: "round"
  })));
}
const ForwardRef = /*#__PURE__*/(/* unused pure expression or super */ null && (React.forwardRef(SvgBlueLoader)));
/* harmony default export */ const blue_loader = (__webpack_require__.p + "static/media/blue-loader.249140daf016adc355cfb029ec67de19.svg");

// EXTERNAL MODULE: ./src/assets/images/token-logo.png
var token_logo = __webpack_require__(962877);
// EXTERNAL MODULE: ./src/components/deprecated/Column.tsx
var Column = __webpack_require__(675941);
// EXTERNAL MODULE: ../../packages/uniswap/src/utils/formFieldIdentity.ts
var formFieldIdentity = __webpack_require__(838855);
// EXTERNAL MODULE: ./src/hooks/useAccount.ts
var useAccount = __webpack_require__(359352);
// EXTERNAL MODULE: ./src/lib/styled-components.ts
var styled_components = __webpack_require__(893636);
// EXTERNAL MODULE: ../../node_modules/styled-components/dist/styled-components.browser.esm.js + 2 modules
var styled_components_browser_esm = __webpack_require__(497596);
// EXTERNAL MODULE: ../../node_modules/react-i18next/dist/es/index.js + 15 modules
var es = __webpack_require__(439891);
// EXTERNAL MODULE: ./src/theme/components/Links.tsx + 1 modules
var Links = __webpack_require__(974752);
// EXTERNAL MODULE: ./src/theme/styles.ts
var styles = __webpack_require__(250337);
// EXTERNAL MODULE: ../../packages/ui/src/components/text/Text.tsx + 1 modules
var Text = __webpack_require__(820503);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/ens/useENS.ts
var useENS = __webpack_require__(646026);
// EXTERNAL MODULE: ../../packages/uniswap/src/utils/linking.ts
var linking = __webpack_require__(724505);
;// CONCATENATED MODULE: ./src/components/AddressInputPanel.tsx


const _cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _width-10037 _alignItems-center _justifyContent-space-betwe3241 ";











const InputPanel = styled_components/* default */.ZP.div`
  ${styles/* flexColumnNoWrap */.lt};
  position: relative;
  border-radius: 1.25rem;
  background-color: ${({ theme })=>theme.surface1};
  z-index: 1;
  width: 100%;
`;
const ContainerRow = styled_components/* default */.ZP.div`
  display: flex;
  justify-content: center;
  align-items: center;
  border-radius: 1.25rem;
  border: 1px solid ${({ error, theme })=>error ? theme.critical : theme.surface3};
  transition: border-color 300ms ${({ error })=>error ? "step-end" : "step-start"},
    color 500ms ${({ error })=>error ? "step-end" : "step-start"};
  background-color: ${({ theme })=>theme.surface1};
`;
const InputContainer = styled_components/* default */.ZP.div`
  flex: 1;
  padding: 1rem;
`;
const Input = styled_components/* default */.ZP.input`
  font-size: 1.25rem;
  outline: none;
  border: none;
  flex: 1 1 auto;
  width: 0;
  background-color: ${({ theme })=>theme.surface1};
  transition: color 300ms ${({ error })=>error ? "step-end" : "step-start"};
  color: ${({ error, theme })=>error ? theme.critical : theme.neutral1};
  overflow: hidden;
  text-overflow: ellipsis;
  font-weight: 535;
  width: 100%;
  ::placeholder {
    color: ${({ theme })=>theme.neutral3};
  }
  padding: 0px;
  -webkit-appearance: textfield;

  ::-webkit-search-decoration {
    -webkit-appearance: none;
  }

  ::-webkit-outer-spin-button,
  ::-webkit-inner-spin-button {
    -webkit-appearance: none;
  }

  ::placeholder {
    color: ${({ theme })=>theme.neutral3};
  }
`;
function AddressInputPanel({ id, className = "recipient-address-input", label, placeholder, value, onChange }) {
    const { t } = (0,es.useTranslation)();
    const { chainId } = (0,useAccount/* useAccount */.m)();
    const theme = (0,styled_components_browser_esm/* useTheme */.Fg)();
    const { address, loading, name } = (0,useENS.useENS)({
        nameOrAddress: value,
        chainId
    });
    const handleInput = (0,react.useCallback)((event)=>{
        const input = event.target.value;
        const withoutSpaces = input.replace(/\s+/g, "");
        onChange(withoutSpaces);
    }, [
        onChange
    ]);
    const error = Boolean(value.length > 0 && !loading && !address);
    const { id: fieldId, name: fieldName } = (0,formFieldIdentity.resolveFormFieldIdentity)({
        id,
        fallbackId: formFieldIdentity.SEND_RECIPIENT_FIELD_ID
    });
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(InputPanel, {
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(ContainerRow, {
            error: error,
            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(InputContainer, {
                children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(Column/* AutoColumn */.Tz, {
                    gap: "md",
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                            className: _cn,
                            children: [
                                /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                    variant: "body1",
                                    color: theme.neutral2,
                                    children: label ?? /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                        i18nKey: "addressInput.recipient"
                                    })
                                }),
                                address && chainId && /*#__PURE__*/ (0,jsx_runtime.jsxs)(Links/* ExternalLink */.d, {
                                    href: (0,linking.getExplorerLink)(chainId, name ?? address, linking.ExplorerDataType.ADDRESS),
                                    style: {
                                        fontSize: "14px"
                                    },
                                    children: [
                                        "(",
                                        /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                            i18nKey: "common.viewOnExplorer"
                                        }),
                                        ")"
                                    ]
                                })
                            ]
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Input, {
                            id: fieldId,
                            name: fieldName,
                            className: className,
                            type: "text",
                            autoComplete: "off",
                            autoCorrect: "off",
                            autoCapitalize: "off",
                            spellCheck: "false",
                            placeholder: placeholder ?? t("common.addressOrENS"),
                            error: error,
                            pattern: "^(0x[a-fA-F0-9]{40})$",
                            onChange: handleInput,
                            value: value
                        })
                    ]
                })
            })
        })
    });
}
__webpack_require__(417724);

// EXTERNAL MODULE: ./src/components/earn/styled.tsx + 3 modules
var styled = __webpack_require__(674304);
// EXTERNAL MODULE: ./src/state/claim/hooks.ts
var hooks = __webpack_require__(230932);
// EXTERNAL MODULE: ./src/state/transactions/hooks.tsx
var transactions_hooks = __webpack_require__(241403);
// EXTERNAL MODULE: ./src/theme/components/icons/spinner.tsx
var spinner = __webpack_require__(775672);
;// CONCATENATED MODULE: ./src/theme/components/icons/uniTokenAnimated.tsx


const rotateImg = (0,styled_components_browser_esm/* keyframes */.F4)`
  0% {
    transform: perspective(1000px) rotateY(0deg);
  }

  100% {
    transform: perspective(1000px) rotateY(360deg);
  }
`;
const UniTokenAnimated = styled_components_browser_esm/* default */.ZP.img.withConfig({
    displayName: "D:\\my-uniswap-interface-main\\apps\\web\\src\\theme\\components\\icons\\uniTokenAnimated__UniTokenAnimated",
    componentId: "sc-f708f800-0"
})`
  animation: ${rotateImg} 5s cubic-bezier(0.83, 0, 0.17, 1) infinite;
  padding: 2rem 0 0 0;
  filter: drop-shadow(0px 2px 4px rgba(0, 0, 0, 0.15));
`;

// EXTERNAL MODULE: ../../packages/ui/src/components/layout/Flex.tsx
var Flex = __webpack_require__(27026);
// EXTERNAL MODULE: ../../packages/ui/src/components/buttons/Button/Button.tsx
var Button = __webpack_require__(725563);
// EXTERNAL MODULE: ../../node_modules/@tamagui/core/dist/esm/index.mjs + 18 modules
var esm = __webpack_require__(968781);
// EXTERNAL MODULE: ../../packages/ui/src/components/icons/CloseIconWithHover.tsx
var CloseIconWithHover = __webpack_require__(667851);
// EXTERNAL MODULE: ../../packages/uniswap/src/components/modals/Modal.web.tsx
var Modal_web = __webpack_require__(547314);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/events.ts
var events = __webpack_require__(478350);
// EXTERNAL MODULE: ../../packages/utilities/src/addresses/index.ts
var addresses = __webpack_require__(588851);
// EXTERNAL MODULE: ../../packages/utilities/src/logger/logger.ts + 1 modules
var logger = __webpack_require__(601332);
;// CONCATENATED MODULE: ./src/components/claim/AddressClaimModal.tsx


const _cn7 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap56 _justifyContent-center _alignItems-center ";
const _cn6 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-100px _justifyContent-center ";
const _cn5 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _justifyContent-center _alignItems-center _pt-60px _pb-60px ";
const _cn4 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignItems-center _width-10037 _pl-t-space-pad1331704925 _pt-t-space-pad1331704925 ";
const _cn3 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row ";
const _cn2 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _justifyContent-space-betwe3241 _alignItems-center ";
const AddressClaimModal_cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _gap-t-space-gap1569 _width-10037 ";





















function AddressClaimModal({ isOpen, closeModal }) {
    var _unclaimedAmount, _unclaimedAmount1;
    const account = (0,useAccount/* useAccount */.m)();
    const { chainId } = account;
    const [typed, setTyped] = (0,react.useState)(account.address ?? "");
    function handleRecipientType(val) {
        setTyped(val);
    }
    const { address: parsedAddress } = (0,useENS.useENS)({
        nameOrAddress: typed,
        chainId
    });
    const [attempting, setAttempting] = (0,react.useState)(false);
    const { claimCallback } = (0,hooks/* useClaimCallback */.NH)(parsedAddress);
    const unclaimedAmount = (0,hooks/* useUserUnclaimedAmount */.jX)(parsedAddress);
    const hasAvailableClaim = (0,hooks/* useUserHasAvailableClaim */.ot)(parsedAddress);
    const [hash, setHash] = (0,react.useState)();
    const claimPending = (0,transactions_hooks/* useIsTransactionPending */.ub)(hash ?? "");
    const claimConfirmed = hash && !claimPending;
    function onClaim() {
        setAttempting(true);
        claimCallback().then((hash2)=>{
            setHash(hash2);
        }).catch((error)=>{
            setAttempting(false);
            (0,logger.getLogger)().warn("AddressClaimModal", "onClaim", "error", error);
        });
    }
    function wrappedOnDismiss() {
        setAttempting(false);
        setHash(void 0);
        setTyped("");
        closeModal();
    }
    const amount = ((_unclaimedAmount = unclaimedAmount) === null || _unclaimedAmount === void 0 ? void 0 : _unclaimedAmount.toFixed(0, {
        groupSeparator: ","
    })) ?? "-";
    const unclaimedUni = ((_unclaimedAmount1 = unclaimedAmount) === null || _unclaimedAmount1 === void 0 ? void 0 : _unclaimedAmount1.toFixed(0, {
        groupSeparator: ","
    })) ?? "-";
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)(Modal_web.Modal, {
        name: events.ModalName.AddressClaim,
        isModalOpen: isOpen,
        onClose: wrappedOnDismiss,
        padding: 0,
        children: [
            !attempting && /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: AddressClaimModal_cn,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)(Flex.Flex, {
                        width: "100%",
                        position: "relative",
                        overflow: "hidden",
                        "$platform-web": {
                            background: "radial-gradient(76.02% 75.41% at 1.84% 0%, #ff007a 0%, #021d43 100%)"
                        },
                        borderRadius: "$rounded12",
                        boxShadow: "0px 4px 10px rgba(0, 0, 0, 0.1)",
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* CardBGImage */.sq, {}),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* CardNoise */.RF, {}),
                            /*#__PURE__*/ (0,jsx_runtime.jsxs)(styled/* CardSection */.uO, {
                                gap: "md",
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                        className: _cn2,
                                        children: [
                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                                color: "$white",
                                                fontWeight: "$medium",
                                                children: "Claim UNI token"
                                            }),
                                            /*#__PURE__*/ (0,jsx_runtime.jsx)(CloseIconWithHover/* CloseIconWithHover */.g, {
                                                onClose: wrappedOnDismiss
                                            })
                                        ]
                                    }),
                                    /*#__PURE__*/ (0,jsx_runtime.jsxs)(Text.Text, {
                                        color: "$white",
                                        fontWeight: "$medium",
                                        fontSize: 36,
                                        children: [
                                            amount,
                                            " UNI"
                                        ]
                                    })
                                ]
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* Break */.SS, {})
                        ]
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)(Column/* AutoColumn */.Tz, {
                        gap: "md",
                        style: {
                            padding: "1rem",
                            paddingTop: "0"
                        },
                        justify: "center",
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "subheading1",
                                color: "$white",
                                children: "Enter an address to trigger a UNI claim. If the address has any claimable UNI it will be sent to them on submission."
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)(AddressInputPanel, {
                                value: typed,
                                onChange: handleRecipientType
                            }),
                            parsedAddress && !hasAvailableClaim && /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                color: "$statusCritical",
                                children: "Address has no available claim"
                            }),
                            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                                className: _cn3,
                                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                                    variant: "branded",
                                    size: "large",
                                    isDisabled: !(0,lib_esm.isAddress)(parsedAddress ?? "") || !hasAvailableClaim,
                                    borderRadius: "$rounded12",
                                    mt: "$spacing16",
                                    onPress: onClaim,
                                    children: "Claim UNI"
                                })
                            })
                        ]
                    })
                ]
            }),
            (attempting || claimConfirmed) && /*#__PURE__*/ (0,jsx_runtime.jsxs)(esm/* View */.G7, {
                width: "100%",
                p: "$padding24",
                position: "relative",
                alignItems: "center",
                "$platform-web": {
                    background: "radial-gradient(76.02% 75.41% at 1.84% 0%, rgba(255, 0, 122, 0.2) 0%, rgba(33, 114, 229, 0.2) 100%), #FFFFFF;"
                },
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* CardNoise */.RF, {}),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* CardBGImageSmaller */.MN, {
                        desaturate: true
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                        className: _cn4,
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(CloseIconWithHover/* CloseIconWithHover */.g, {
                            onClose: wrappedOnDismiss
                        })
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                        className: _cn5,
                        children: !claimConfirmed ? /*#__PURE__*/ (0,jsx_runtime.jsx)(spinner/* CustomLightSpinner */._, {
                            src: blue_loader,
                            alt: "loader",
                            size: "90px"
                        }) : /*#__PURE__*/ (0,jsx_runtime.jsx)(UniTokenAnimated, {
                            width: "72px",
                            src: token_logo,
                            alt: "UNI logo"
                        })
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: _cn6,
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                                className: _cn7,
                                children: [
                                    /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                        variant: "heading1",
                                        color: "$black",
                                        children: claimConfirmed ? "Claimed" : "Claiming"
                                    }),
                                    !claimConfirmed && /*#__PURE__*/ (0,jsx_runtime.jsxs)(Text.Text, {
                                        fontSize: 36,
                                        color: "#ff007a",
                                        fontWeight: "$medium",
                                        children: [
                                            unclaimedUni,
                                            " UNI"
                                        ]
                                    }),
                                    parsedAddress && /*#__PURE__*/ (0,jsx_runtime.jsxs)(Text.Text, {
                                        variant: "subheading1",
                                        color: "$black",
                                        children: [
                                            "for ",
                                            (0,addresses.shortenAddress)(parsedAddress)
                                        ]
                                    })
                                ]
                            }),
                            claimConfirmed && /*#__PURE__*/ (0,jsx_runtime.jsx)(jsx_runtime.Fragment, {
                                children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(Text.Text, {
                                    variant: "subheading1",
                                    color: "$black",
                                    children: [
                                        /*#__PURE__*/ (0,jsx_runtime.jsxs)("span", {
                                            role: "img",
                                            "aria-label": "party-hat",
                                            children: [
                                                "\uD83C\uDF89",
                                                " "
                                            ]
                                        }),
                                        "Welcome to team Unicorn :) ",
                                        /*#__PURE__*/ (0,jsx_runtime.jsx)("span", {
                                            role: "img",
                                            "aria-label": "party-hat",
                                            children: "\uD83C\uDF89"
                                        })
                                    ]
                                })
                            }),
                            attempting && !hash && /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                                variant: "subheading1",
                                color: "$black",
                                mb: "$spacing16",
                                children: "Confirm this transaction in your wallet"
                            }),
                            attempting && hash && !claimConfirmed && chainId && hash && /*#__PURE__*/ (0,jsx_runtime.jsx)(Links/* ExternalLink */.d, {
                                href: (0,linking.getExplorerLink)(chainId, hash, linking.ExplorerDataType.TRANSACTION),
                                style: {
                                    zIndex: 99
                                },
                                children: "View transaction on Explorer"
                            })
                        ]
                    })
                ]
            })
        ]
    });
}
__webpack_require__(604356);


/***/ })

}]);