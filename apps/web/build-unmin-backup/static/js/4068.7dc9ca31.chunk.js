"use strict";
(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[4068],{

/***/ 316359:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 829908:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

// ESM COMPAT FLAG
__webpack_require__.r(__webpack_exports__);

// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  "default": () => (/* binding */ NotFound)
});

// EXTERNAL MODULE: ../../node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(384250);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/events.ts
var events = __webpack_require__(478350);
;// CONCATENATED MODULE: ./src/assets/images/404-page-dark.png
const _404_page_dark_namespaceObject = __webpack_require__.p + "static/media/404-page-dark.f24684e761633ae99402.png";
;// CONCATENATED MODULE: ./src/assets/images/404-page-light.png
const _404_page_light_namespaceObject = __webpack_require__.p + "static/media/404-page-light.c448d3fd36de14609aba.png";
// EXTERNAL MODULE: ./src/hooks/screenSize/useIsMobile.ts
var useIsMobile = __webpack_require__(359106);
// EXTERNAL MODULE: ./src/lib/styled-components.ts
var styled_components = __webpack_require__(893636);
// EXTERNAL MODULE: ../../node_modules/react-i18next/dist/es/index.js + 15 modules
var es = __webpack_require__(439891);
// EXTERNAL MODULE: ../../node_modules/react-router/dist/index.js
var dist = __webpack_require__(656894);
// EXTERNAL MODULE: ./src/theme/components/text.tsx
var components_text = __webpack_require__(760733);
// EXTERNAL MODULE: ./src/theme/components/ThemeToggle.tsx + 2 modules
var ThemeToggle = __webpack_require__(456994);
// EXTERNAL MODULE: ../../packages/ui/src/components/buttons/Button/Button.tsx
var Button = __webpack_require__(725563);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/Trace.tsx
var Trace = __webpack_require__(720720);
;// CONCATENATED MODULE: ./src/pages/NotFound/index.tsx


const _cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _alignSelf-stretch ";











const Image = styled_components/* default */.ZP.img`
  max-width: 510px;
  width: 100%;
  padding: 0 75px;
`;
const Container = styled_components/* default */.ZP.div`
  display: flex;
  flex-direction: column;
  align-items: center;
`;
const Header = (0,styled_components/* default */.ZP)(Container)`
  gap: 30px;
`;
const PageWrapper = (0,styled_components/* default */.ZP)(Container)`
  flex: 1;
  justify-content: center;
  gap: 50px;

  @media screen and (min-width: ${({ theme })=>theme.breakpoint.lg}px) {
    justify-content: space-between;
    padding-top: 64px;
  }
`;
function NotFound({ title, subtitle, actionButton }) {
    const isDarkMode = (0,ThemeToggle/* useIsDarkMode */.Gv)();
    const isMobile = (0,useIsMobile/* useIsMobile */.d)();
    const navigate = (0,dist/* useNavigate */.s0)();
    const Title = isMobile ? components_text/* ThemedText */.T.LargeHeader : components_text/* ThemedText */.T.Hero;
    const Paragraph = isMobile ? components_text/* ThemedText */.T.HeadlineMedium : components_text/* ThemedText */.T.HeadlineLarge;
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(PageWrapper, {
        children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(Trace["default"], {
            logImpression: true,
            page: events.InterfacePageName.NOT_FOUND,
            children: [
                /*#__PURE__*/ (0,jsx_runtime.jsxs)(Header, {
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsxs)(Container, {
                            children: [
                                title ?? /*#__PURE__*/ (0,jsx_runtime.jsx)(Title, {
                                    children: "404"
                                }),
                                subtitle ?? /*#__PURE__*/ (0,jsx_runtime.jsx)(Paragraph, {
                                    color: "neutral2",
                                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                        i18nKey: "common.pageNotFound"
                                    })
                                })
                            ]
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Image, {
                            src: isDarkMode ? _404_page_dark_namespaceObject : _404_page_light_namespaceObject,
                            alt: "Liluni"
                        })
                    ]
                }),
                actionButton ?? /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                    className: _cn,
                    children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Button/* Button */.z, {
                        onPress: ()=>navigate("/"),
                        variant: "branded",
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                            i18nKey: "notFound.oops"
                        })
                    })
                })
            ]
        })
    });
}
__webpack_require__(316359);


/***/ })

}]);