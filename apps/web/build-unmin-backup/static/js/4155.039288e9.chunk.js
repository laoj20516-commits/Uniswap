(self["webpackChunk_uniswap_interface"] = self["webpackChunk_uniswap_interface"] || []).push([[4155],{

/***/ 500637:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 222855:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 50726:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
// extracted by mini-css-extract-plugin
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = ({});

/***/ }),

/***/ 838142:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   w: () => (/* binding */ Filter)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var components_Table_icons__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(364171);
/* harmony import */ var hooks_useOnClickOutside__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(403840);
/* harmony import */ var lib_styled_components__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(893636);
/* harmony import */ var nft_components_common_Portal__WEBPACK_IMPORTED_MODULE_8__ = __webpack_require__(443073);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(566112);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(56250);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(27026);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(761321);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_9__ = __webpack_require__(820503);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_10__ = __webpack_require__(482258);








const StyledDropdownIcon = (0,lib_styled_components__WEBPACK_IMPORTED_MODULE_2__/* ["default"] */ .ZP)((0,components_Table_icons__WEBPACK_IMPORTED_MODULE_3__/* .DropdownIcon */ .K))`
  position: relative;
`;
const FilterDropdown = (0,ui_src__WEBPACK_IMPORTED_MODULE_4__/* .styled */ .z)(ui_src__WEBPACK_IMPORTED_MODULE_5__.Flex, {
    position: "absolute",
    p: "$padding8",
    borderRadius: "$rounded12",
    backgroundColor: "$surface2",
    gap: "$gap8",
    width: 240,
    borderWidth: 1,
    borderColor: "$surface3",
    borderStyle: "solid",
    shadowColor: "$shadow",
    opacity: 1,
    zIndex: "$modal",
    $md: {
        bottom: 0,
        left: 0,
        top: "unset",
        width: "100vw",
        "$platform-web": {
            position: "fixed"
        }
    }
});
const FilterRow = (0,ui_src__WEBPACK_IMPORTED_MODULE_4__/* .styled */ .z)(ui_src__WEBPACK_IMPORTED_MODULE_5__.Flex, {
    row: true,
    py: 10,
    px: "$padding8",
    justifyContent: "space-between",
    borderRadius: "$rounded8",
    hoverStyle: {
        backgroundColor: "$surface3"
    }
});
function Filter({ allFilters, activeFilter, setFilters, isOpen, toggleFilterModal, anchorRef }) {
    const media = (0,ui_src__WEBPACK_IMPORTED_MODULE_6__/* .useMedia */ .GS)();
    const isMobile = media.md;
    const filterModalRef = (0,react__WEBPACK_IMPORTED_MODULE_1__.useRef)(null);
    const [, syncLayoutAfterOpen] = (0,react__WEBPACK_IMPORTED_MODULE_1__.useReducer)((n)=>n + 1, 0);
    const didLayoutSyncForOpen = (0,react__WEBPACK_IMPORTED_MODULE_1__.useRef)(false);
    (0,react__WEBPACK_IMPORTED_MODULE_1__.useLayoutEffect)(()=>{
        if (!isOpen) {
            didLayoutSyncForOpen.current = false;
            return;
        }
        if (!didLayoutSyncForOpen.current) {
            didLayoutSyncForOpen.current = true;
            syncLayoutAfterOpen();
        }
    }, [
        isOpen
    ]);
    (0,hooks_useOnClickOutside__WEBPACK_IMPORTED_MODULE_7__/* .useOnClickOutside */ .t)(filterModalRef, isOpen ? toggleFilterModal : void 0);
    const handleFilterOptionClick = (0,react__WEBPACK_IMPORTED_MODULE_1__.useCallback)((filter)=>{
        if (activeFilter.includes(filter)) {
            setFilters(activeFilter.filter((f)=>f !== filter));
        } else {
            setFilters([
                ...activeFilter,
                filter
            ]);
        }
    }, [
        activeFilter,
        setFilters
    ]);
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.Fragment, {
        children: [
            /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(StyledDropdownIcon, {}),
            isOpen && anchorRef.current && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(nft_components_common_Portal__WEBPACK_IMPORTED_MODULE_8__/* .Portal */ .h, {
                children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(FilterDropdown, {
                    ref: filterModalRef,
                    top: isMobile ? "unset" : anchorRef.current.getBoundingClientRect().y + 42 + window.scrollY,
                    left: anchorRef.current.getBoundingClientRect().x,
                    children: allFilters.map((filter)=>/*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(FilterRow, {
                            onPress: ()=>handleFilterOptionClick(filter),
                            cursor: "pointer",
                            children: [
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_9__.Text, {
                                    $short: {
                                        variant: "buttonLabel4"
                                    },
                                    variant: "subheading2",
                                    children: filter
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_10__/* .Checkbox */ .X, {
                                    checked: activeFilter.includes(filter),
                                    variant: "branded"
                                })
                            ]
                        }, filter))
                })
            })
        ]
    });
}


/***/ }),

/***/ 799615:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   W9: () => (/* binding */ ORDERED_TIMES),
/* harmony export */   Wz: () => (/* binding */ getTimePeriodFromDisplay),
/* harmony export */   ZP: () => (/* binding */ VolumeTimeFrameSelector),
/* harmony export */   _u: () => (/* binding */ TimePeriodDisplay),
/* harmony export */   rD: () => (/* binding */ DISPLAYS)
/* harmony export */ });
/* harmony import */ var react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(384250);
/* harmony import */ var components_DropdownSelector__WEBPACK_IMPORTED_MODULE_8__ = __webpack_require__(391492);
/* harmony import */ var components_Tokens_state__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(582975);
/* harmony import */ var graphql_data_util__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(153152);
/* harmony import */ var jotai__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(677494);
/* harmony import */ var jotai__WEBPACK_IMPORTED_MODULE_5___default = /*#__PURE__*/__webpack_require__.n(jotai__WEBPACK_IMPORTED_MODULE_5__);
/* harmony import */ var lib_styled_components__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(497596);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(566112);
/* harmony import */ var react_feather__WEBPACK_IMPORTED_MODULE_11__ = __webpack_require__(601495);
/* harmony import */ var react_i18next__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(439891);
/* harmony import */ var ui_src__WEBPACK_IMPORTED_MODULE_10__ = __webpack_require__(820503);
/* harmony import */ var ui_src_tamagui_useMedia__WEBPACK_IMPORTED_MODULE_7__ = __webpack_require__(761321);
/* harmony import */ var uniswap_src_test_fixtures_testIDs__WEBPACK_IMPORTED_MODULE_9__ = __webpack_require__(481159);


const _cn2 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap52 _alignItems-center ";
const _cn = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column ";











var TimePeriodDisplay = /* @__PURE__ */ ((TimePeriodDisplay2)=>{
    TimePeriodDisplay2["HOUR"] = "1H";
    TimePeriodDisplay2["DAY"] = "1D";
    TimePeriodDisplay2["WEEK"] = "1W";
    TimePeriodDisplay2["MONTH"] = "1M";
    TimePeriodDisplay2["YEAR"] = "1Y";
    return TimePeriodDisplay2;
})(TimePeriodDisplay || {});
const DISPLAYS = {
    [graphql_data_util__WEBPACK_IMPORTED_MODULE_3__/* .TimePeriod */ .XH.HOUR]: "1H" /* HOUR */ ,
    [graphql_data_util__WEBPACK_IMPORTED_MODULE_3__/* .TimePeriod */ .XH.DAY]: "1D" /* DAY */ ,
    [graphql_data_util__WEBPACK_IMPORTED_MODULE_3__/* .TimePeriod */ .XH.WEEK]: "1W" /* WEEK */ ,
    [graphql_data_util__WEBPACK_IMPORTED_MODULE_3__/* .TimePeriod */ .XH.MONTH]: "1M" /* MONTH */ ,
    [graphql_data_util__WEBPACK_IMPORTED_MODULE_3__/* .TimePeriod */ .XH.YEAR]: "1Y" /* YEAR */ 
};
function getTimePeriodFromDisplay(display) {
    switch(display){
        case "1H" /* HOUR */ :
            return graphql_data_util__WEBPACK_IMPORTED_MODULE_3__/* .TimePeriod */ .XH.HOUR;
        case "1D" /* DAY */ :
            return graphql_data_util__WEBPACK_IMPORTED_MODULE_3__/* .TimePeriod */ .XH.DAY;
        case "1W" /* WEEK */ :
            return graphql_data_util__WEBPACK_IMPORTED_MODULE_3__/* .TimePeriod */ .XH.WEEK;
        case "1M" /* MONTH */ :
            return graphql_data_util__WEBPACK_IMPORTED_MODULE_3__/* .TimePeriod */ .XH.MONTH;
        case "1Y" /* YEAR */ :
            return graphql_data_util__WEBPACK_IMPORTED_MODULE_3__/* .TimePeriod */ .XH.YEAR;
    }
}
const ORDERED_TIMES = [
    graphql_data_util__WEBPACK_IMPORTED_MODULE_3__/* .TimePeriod */ .XH.HOUR,
    graphql_data_util__WEBPACK_IMPORTED_MODULE_3__/* .TimePeriod */ .XH.DAY,
    graphql_data_util__WEBPACK_IMPORTED_MODULE_3__/* .TimePeriod */ .XH.WEEK,
    graphql_data_util__WEBPACK_IMPORTED_MODULE_3__/* .TimePeriod */ .XH.MONTH,
    graphql_data_util__WEBPACK_IMPORTED_MODULE_3__/* .TimePeriod */ .XH.YEAR
];
function VolumeTimeFrameSelector() {
    const { t } = (0,react_i18next__WEBPACK_IMPORTED_MODULE_2__.useTranslation)();
    const theme = (0,lib_styled_components__WEBPACK_IMPORTED_MODULE_4__/* .useTheme */ .Fg)();
    const [isMenuOpen, toggleMenu] = (0,react__WEBPACK_IMPORTED_MODULE_1__.useState)(false);
    const [activeTime, setTime] = (0,jotai__WEBPACK_IMPORTED_MODULE_5__.useAtom)(components_Tokens_state__WEBPACK_IMPORTED_MODULE_6__/* .filterTimeAtom */ .X3);
    const media = (0,ui_src_tamagui_useMedia__WEBPACK_IMPORTED_MODULE_7__/* .useMedia */ .GS)();
    const isLargeScreen = !media.xl;
    return /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)("div", {
        className: _cn,
        children: /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(components_DropdownSelector__WEBPACK_IMPORTED_MODULE_8__/* .DropdownSelector */ .u, {
            isOpen: isMenuOpen,
            toggleOpen: toggleMenu,
            menuLabel: `${DISPLAYS[activeTime]} ${isLargeScreen ? t("common.volume").toLowerCase() : ""}`,
            dataTestId: uniswap_src_test_fixtures_testIDs__WEBPACK_IMPORTED_MODULE_9__.TestID.TimeSelector,
            buttonStyle: {
                height: 40
            },
            dropdownStyle: {
                maxHeight: 300
            },
            adaptToSheet: true,
            allowFlip: true,
            alignRight: !media.lg,
            children: ORDERED_TIMES.map((time)=>/*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)(components_DropdownSelector__WEBPACK_IMPORTED_MODULE_8__/* .InternalMenuItem */ .f, {
                    "data-testid": DISPLAYS[time],
                    onPress: ()=>{
                        setTime(time);
                        toggleMenu(false);
                    },
                    children: [
                        /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsxs)("div", {
                            className: _cn2,
                            children: [
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_10__.Text, {
                                    children: DISPLAYS[time]
                                }),
                                /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(ui_src__WEBPACK_IMPORTED_MODULE_10__.Text, {
                                    children: t("common.volume").toLowerCase()
                                })
                            ]
                        }),
                        time === activeTime && /*#__PURE__*/ (0,react_jsx_runtime__WEBPACK_IMPORTED_MODULE_0__.jsx)(react_feather__WEBPACK_IMPORTED_MODULE_11__/* ["default"] */ .Z, {
                            color: theme.accent1,
                            size: 16
                        })
                    ]
                }, DISPLAYS[time]))
        })
    });
}
__webpack_require__(222855);


/***/ }),

/***/ 231519:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";

// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  h8: () => (/* binding */ HEADER_DESCRIPTIONS),
  Bt: () => (/* binding */ TopTokensTable)
});

// UNUSED EXPORTS: TokenTable

// EXTERNAL MODULE: ../../node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(384250);
// EXTERNAL MODULE: ../../node_modules/@tanstack/table-core/build/lib/index.mjs
var lib = __webpack_require__(873705);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/telemetry/events.ts
var events = __webpack_require__(478350);
// EXTERNAL MODULE: ./src/components/Charts/PriceChart/utils.ts
var utils = __webpack_require__(835209);
// EXTERNAL MODULE: ../../node_modules/prop-types/index.js
var prop_types = __webpack_require__(63411);
var prop_types_default = /*#__PURE__*/__webpack_require__.n(prop_types);
// EXTERNAL MODULE: ../../node_modules/react/index.js
var react = __webpack_require__(566112);
// EXTERNAL MODULE: ../../node_modules/classnames/index.js
var classnames = __webpack_require__(139898);
var classnames_default = /*#__PURE__*/__webpack_require__.n(classnames);
;// CONCATENATED MODULE: ../../node_modules/@visx/group/esm/Group.js
var _excluded=["top","left","transform","className","children","innerRef"];function _extends(){return _extends=Object.assign?Object.assign.bind():function(target){for(var i=1;i<arguments.length;i++){var source=arguments[i];for(var key in source)Object.prototype.hasOwnProperty.call(source,key)&&(target[key]=source[key])}return target},_extends.apply(this,arguments)}function _objectWithoutPropertiesLoose(source,excluded){if(null==source)return{};var key,i,target={},sourceKeys=Object.keys(source);for(i=0;i<sourceKeys.length;i++)key=sourceKeys[i],excluded.indexOf(key)>=0||(target[key]=source[key]);return target}function Group(_ref){var _ref$top=_ref.top,top=void 0===_ref$top?0:_ref$top,_ref$left=_ref.left,left=void 0===_ref$left?0:_ref$left,transform=_ref.transform,className=_ref.className,children=_ref.children,innerRef=_ref.innerRef,restProps=_objectWithoutPropertiesLoose(_ref,_excluded);return react.createElement("g",_extends({ref:innerRef,className:classnames_default()("visx-group",className),transform:transform||"translate("+left+", "+top+")"},restProps),children)}Group.propTypes={top:(prop_types_default()).number,left:(prop_types_default()).number,transform:(prop_types_default()).string,className:(prop_types_default()).string,children:(prop_types_default()).node,innerRef:prop_types_default().oneOfType([(prop_types_default()).string,(prop_types_default()).func,(prop_types_default()).object])};
;// CONCATENATED MODULE: ../../node_modules/@visx/shape/node_modules/d3-path/src/path.js
var pi=Math.PI,tau=2*pi,epsilon=1e-6,tauEpsilon=tau-epsilon;function Path(){this._x0=this._y0=this._x1=this._y1=null,this._=""}function path(){return new Path}Path.prototype=path.prototype={constructor:Path,moveTo:function(x,y){this._+="M"+(this._x0=this._x1=+x)+","+(this._y0=this._y1=+y)},closePath:function(){null!==this._x1&&(this._x1=this._x0,this._y1=this._y0,this._+="Z")},lineTo:function(x,y){this._+="L"+(this._x1=+x)+","+(this._y1=+y)},quadraticCurveTo:function(x1,y1,x,y){this._+="Q"+ +x1+","+ +y1+","+(this._x1=+x)+","+(this._y1=+y)},bezierCurveTo:function(x1,y1,x2,y2,x,y){this._+="C"+ +x1+","+ +y1+","+ +x2+","+ +y2+","+(this._x1=+x)+","+(this._y1=+y)},arcTo:function(x1,y1,x2,y2,r){x1=+x1,y1=+y1,x2=+x2,y2=+y2,r=+r;var x0=this._x1,y0=this._y1,x21=x2-x1,y21=y2-y1,x01=x0-x1,y01=y0-y1,l01_2=x01*x01+y01*y01;if(r<0)throw new Error("negative radius: "+r);if(null===this._x1)this._+="M"+(this._x1=x1)+","+(this._y1=y1);else if(l01_2>epsilon)if(Math.abs(y01*x21-y21*x01)>epsilon&&r){var x20=x2-x0,y20=y2-y0,l21_2=x21*x21+y21*y21,l20_2=x20*x20+y20*y20,l21=Math.sqrt(l21_2),l01=Math.sqrt(l01_2),l=r*Math.tan((pi-Math.acos((l21_2+l01_2-l20_2)/(2*l21*l01)))/2),t01=l/l01,t21=l/l21;Math.abs(t01-1)>epsilon&&(this._+="L"+(x1+t01*x01)+","+(y1+t01*y01)),this._+="A"+r+","+r+",0,0,"+ +(y01*x20>x01*y20)+","+(this._x1=x1+t21*x21)+","+(this._y1=y1+t21*y21)}else this._+="L"+(this._x1=x1)+","+(this._y1=y1);else;},arc:function(x,y,r,a0,a1,ccw){x=+x,y=+y,ccw=!!ccw;var dx=(r=+r)*Math.cos(a0),dy=r*Math.sin(a0),x0=x+dx,y0=y+dy,cw=1^ccw,da=ccw?a0-a1:a1-a0;if(r<0)throw new Error("negative radius: "+r);null===this._x1?this._+="M"+x0+","+y0:(Math.abs(this._x1-x0)>epsilon||Math.abs(this._y1-y0)>epsilon)&&(this._+="L"+x0+","+y0),r&&(da<0&&(da=da%tau+tau),da>tauEpsilon?this._+="A"+r+","+r+",0,1,"+cw+","+(x-dx)+","+(y-dy)+"A"+r+","+r+",0,1,"+cw+","+(this._x1=x0)+","+(this._y1=y0):da>epsilon&&(this._+="A"+r+","+r+",0,"+ +(da>=pi)+","+cw+","+(this._x1=x+r*Math.cos(a1))+","+(this._y1=y+r*Math.sin(a1))))},rect:function(x,y,w,h){this._+="M"+(this._x0=this._x1=+x)+","+(this._y0=this._y1=+y)+"h"+ +w+"v"+ +h+"h"+-w+"Z"},toString:function(){return this._}};/* harmony default export */ const src_path = (path);
;// CONCATENATED MODULE: ../../node_modules/@visx/shape/node_modules/d3-shape/src/constant.js
/* harmony default export */ function constant(x){return function(){return x}}
;// CONCATENATED MODULE: ../../node_modules/@visx/shape/node_modules/d3-shape/src/curve/linear.js
function Linear(context){this._context=context}Linear.prototype={areaStart:function(){this._line=0},areaEnd:function(){this._line=NaN},lineStart:function(){this._point=0},lineEnd:function(){(this._line||0!==this._line&&1===this._point)&&this._context.closePath(),this._line=1-this._line},point:function(x,y){switch(x=+x,y=+y,this._point){case 0:this._point=1,this._line?this._context.lineTo(x,y):this._context.moveTo(x,y);break;case 1:this._point=2;default:this._context.lineTo(x,y)}}};/* harmony default export */ function linear(context){return new Linear(context)}
;// CONCATENATED MODULE: ../../node_modules/@visx/shape/node_modules/d3-shape/src/point.js
function point_x(p){return p[0]}function point_y(p){return p[1]}
;// CONCATENATED MODULE: ../../node_modules/@visx/shape/node_modules/d3-shape/src/line.js
/* harmony default export */ function line() {var x=point_x,y=point_y,defined=constant(!0),context=null,curve=linear,output=null;function line(data){var i,d,buffer,n=data.length,defined0=!1;for(null==context&&(output=curve(buffer=src_path())),i=0;i<=n;++i)!(i<n&&defined(d=data[i],i,data))===defined0&&((defined0=!defined0)?output.lineStart():output.lineEnd()),defined0&&output.point(+x(d,i,data),+y(d,i,data));if(buffer)return output=null,buffer+""||null}return line.x=function(_){return arguments.length?(x="function"==typeof _?_:constant(+_),line):x},line.y=function(_){return arguments.length?(y="function"==typeof _?_:constant(+_),line):y},line.defined=function(_){return arguments.length?(defined="function"==typeof _?_:constant(!!_),line):defined},line.curve=function(_){return arguments.length?(curve=_,null!=context&&(output=curve(context)),line):curve},line.context=function(_){return arguments.length?(null==_?context=output=null:output=curve(context=_),line):context},line}
;// CONCATENATED MODULE: ../../node_modules/@visx/shape/esm/util/setNumberOrNumberAccessor.js
function setNumberOrNumberAccessor_setNumberOrNumberAccessor(func,value){func(value)}
;// CONCATENATED MODULE: ../../node_modules/@visx/shape/esm/util/D3ShapeFactories.js
function arc(_temp){var _ref=void 0===_temp?{}:_temp,innerRadius=_ref.innerRadius,outerRadius=_ref.outerRadius,cornerRadius=_ref.cornerRadius,startAngle=_ref.startAngle,endAngle=_ref.endAngle,padAngle=_ref.padAngle,padRadius=_ref.padRadius,path=d3Arc();return null!=innerRadius&&setNumberOrNumberAccessor(path.innerRadius,innerRadius),null!=outerRadius&&setNumberOrNumberAccessor(path.outerRadius,outerRadius),null!=cornerRadius&&setNumberOrNumberAccessor(path.cornerRadius,cornerRadius),null!=startAngle&&setNumberOrNumberAccessor(path.startAngle,startAngle),null!=endAngle&&setNumberOrNumberAccessor(path.endAngle,endAngle),null!=padAngle&&setNumberOrNumberAccessor(path.padAngle,padAngle),null!=padRadius&&setNumberOrNumberAccessor(path.padRadius,padRadius),path}function D3ShapeFactories_area(_temp2){var _ref2=void 0===_temp2?{}:_temp2,x=_ref2.x,x0=_ref2.x0,x1=_ref2.x1,y=_ref2.y,y0=_ref2.y0,y1=_ref2.y1,defined=_ref2.defined,curve=_ref2.curve,path=d3Area();return x&&setNumberOrNumberAccessor(path.x,x),x0&&setNumberOrNumberAccessor(path.x0,x0),x1&&setNumberOrNumberAccessor(path.x1,x1),y&&setNumberOrNumberAccessor(path.y,y),y0&&setNumberOrNumberAccessor(path.y0,y0),y1&&setNumberOrNumberAccessor(path.y1,y1),defined&&path.defined(defined),curve&&path.curve(curve),path}function D3ShapeFactories_line(_temp3){var _ref3=void 0===_temp3?{}:_temp3,x=_ref3.x,y=_ref3.y,defined=_ref3.defined,curve=_ref3.curve,path=line();return x&&setNumberOrNumberAccessor_setNumberOrNumberAccessor(path.x,x),y&&setNumberOrNumberAccessor_setNumberOrNumberAccessor(path.y,y),defined&&path.defined(defined),curve&&path.curve(curve),path}function pie(_temp4){var _ref4=void 0===_temp4?{}:_temp4,startAngle=_ref4.startAngle,endAngle=_ref4.endAngle,padAngle=_ref4.padAngle,value=_ref4.value,sort=_ref4.sort,sortValues=_ref4.sortValues,path=d3Pie();return(null===sort||null!=sort)&&path.sort(sort),(null===sortValues||null!=sortValues)&&path.sortValues(sortValues),null!=value&&path.value(value),null!=padAngle&&setNumberOrNumberAccessor(path.padAngle,padAngle),null!=startAngle&&setNumberOrNumberAccessor(path.startAngle,startAngle),null!=endAngle&&setNumberOrNumberAccessor(path.endAngle,endAngle),path}function radialLine(_temp5){var _ref5=void 0===_temp5?{}:_temp5,angle=_ref5.angle,radius=_ref5.radius,defined=_ref5.defined,curve=_ref5.curve,path=d3RadialLine();return angle&&setNumberOrNumberAccessor(path.angle,angle),radius&&setNumberOrNumberAccessor(path.radius,radius),defined&&path.defined(defined),curve&&path.curve(curve),path}function stack(_ref6){var keys=_ref6.keys,value=_ref6.value,order=_ref6.order,offset=_ref6.offset,path=d3Stack();return keys&&path.keys(keys),value&&setNumberOrNumberAccessor(path.value,value),order&&path.order(stackOrder(order)),offset&&path.offset(stackOffset(offset)),path}
;// CONCATENATED MODULE: ../../node_modules/@visx/shape/esm/shapes/LinePath.js
var LinePath_excluded=["children","data","x","y","fill","className","curve","innerRef","defined"];function LinePath_extends(){return LinePath_extends=Object.assign?Object.assign.bind():function(target){for(var i=1;i<arguments.length;i++){var source=arguments[i];for(var key in source)Object.prototype.hasOwnProperty.call(source,key)&&(target[key]=source[key])}return target},LinePath_extends.apply(this,arguments)}function LinePath_objectWithoutPropertiesLoose(source,excluded){if(null==source)return{};var key,i,target={},sourceKeys=Object.keys(source);for(i=0;i<sourceKeys.length;i++)key=sourceKeys[i],excluded.indexOf(key)>=0||(target[key]=source[key]);return target}function LinePath(_ref){var children=_ref.children,_ref$data=_ref.data,data=void 0===_ref$data?[]:_ref$data,x=_ref.x,y=_ref.y,_ref$fill=_ref.fill,fill=void 0===_ref$fill?"transparent":_ref$fill,className=_ref.className,curve=_ref.curve,innerRef=_ref.innerRef,_ref$defined=_ref.defined,defined=void 0===_ref$defined?function(){return!0}:_ref$defined,restProps=LinePath_objectWithoutPropertiesLoose(_ref,LinePath_excluded),path=D3ShapeFactories_line({x:x,y:y,defined:defined,curve:curve});return children?react.createElement(react.Fragment,null,children({path:path})):react.createElement("path",LinePath_extends({ref:innerRef,className:classnames_default()("visx-linepath",className),d:path(data)||"",fill:fill,strokeLinecap:"round"},restProps))}
;// CONCATENATED MODULE: ./src/components/Charts/SparklineChart/LineChart.tsx





function LineChart({ data, getX, getY, marginTop, curve, color, strokeWidth, width, height, children }) {
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)("svg", {
        width: width,
        height: height,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)(Group, {
                top: marginTop,
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(LinePath, {
                    curve: curve,
                    stroke: color,
                    strokeWidth: strokeWidth,
                    data: data,
                    x: getX,
                    y: getY
                })
            }),
            children
        ]
    });
}
/* harmony default export */ const SparklineChart_LineChart = (/*#__PURE__*/react.memo(LineChart));

// EXTERNAL MODULE: ./src/components/Tokens/loading.tsx
var loading = __webpack_require__(738048);
// EXTERNAL MODULE: ./src/constants/tokens.ts
var tokens = __webpack_require__(463690);
// EXTERNAL MODULE: ../../node_modules/d3/src/index.js + 178 modules
var src = __webpack_require__(502874);
// EXTERNAL MODULE: ../../packages/ui/src/hooks/useSporeColors.ts
var useSporeColors = __webpack_require__(98215);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/chainInfo.ts + 16 modules
var chains_chainInfo = __webpack_require__(136859);
// EXTERNAL MODULE: ./src/utils/addressesAreEquivalent.ts
var addressesAreEquivalent = __webpack_require__(214787);
// EXTERNAL MODULE: ./src/utils/chainParams.ts
var chainParams = __webpack_require__(619887);
;// CONCATENATED MODULE: ./src/components/Charts/SparklineChart/index.tsx


const _cn = "  _display-flex _alignItems-center _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _height-10037 _justifyContent-center ";










function _SparklineChart({ width, height, tokenData, pricePercentChange, sparklineMap }) {
    var _tokenData, _tokenData1, _chainInfo, _tokenData2;
    const colors = (0,useSporeColors.useSporeColors)();
    const chainId = (0,chainParams/* getChainIdFromChainUrlParam */.XL)((_tokenData = tokenData) === null || _tokenData === void 0 ? void 0 : _tokenData.chain.toLowerCase());
    const chainInfo = chainId && (0,chains_chainInfo.getChainInfo)(chainId);
    const isNative = (0,addressesAreEquivalent/* addressesAreEquivalent */.K)((_tokenData1 = tokenData) === null || _tokenData1 === void 0 ? void 0 : _tokenData1.address, (_chainInfo = chainInfo) === null || _chainInfo === void 0 ? void 0 : _chainInfo.wrappedNativeCurrency.address);
    const pricePoints = ((_tokenData2 = tokenData) === null || _tokenData2 === void 0 ? void 0 : _tokenData2.address) ? sparklineMap[isNative ? tokens/* NATIVE_CHAIN_ID */.dt : tokenData.address.toLowerCase()] : null;
    if (!pricePoints || pricePoints.length <= 1) {
        return /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
            className: _cn,
            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(loading/* LoadingBubble */.X, {
                height: "4px",
                width: "90%"
            })
        });
    }
    const startingPrice = pricePoints[0];
    const endingPrice = pricePoints[pricePoints.length - 1];
    const widthScale = (0,src/* scaleLinear */.BYU)().domain(// the range of possible input values
    [
        startingPrice.timestamp,
        endingPrice.timestamp
    ]).range(// the range of possible output values that the inputs should be transformed to (see https://www.d3indepth.com/scales/ for details)
    [
        0,
        110
    ]);
    const { min, max } = (0,utils/* getPriceBounds */.V)(pricePoints);
    const rdScale = (0,src/* scaleLinear */.BYU)().domain([
        min,
        max
    ]).range([
        height,
        0
    ]);
    const curveTension = 0.9;
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(SparklineChart_LineChart, {
        data: pricePoints,
        getX: (p)=>widthScale(p.timestamp),
        getY: (p)=>rdScale(p.value),
        curve: src/* curveCardinal */.YY7.tension(curveTension),
        color: pricePercentChange && pricePercentChange < 0 ? colors.statusCritical.val : colors.statusSuccess.val,
        strokeWidth: 1.5,
        width: width,
        height: height
    });
}
/* harmony default export */ const SparklineChart = (/*#__PURE__*/(0,react.memo)(_SparklineChart));
__webpack_require__(500637);

// EXTERNAL MODULE: ./src/components/Logo/QueryTokenLogo.tsx
var QueryTokenLogo = __webpack_require__(998016);
// EXTERNAL MODULE: ../../packages/uniswap/src/utils/normalizeTokenLogoUrl.ts
var normalizeTokenLogoUrl = __webpack_require__(869893);
// EXTERNAL MODULE: ./src/components/Table/index.tsx + 2 modules
var Table = __webpack_require__(100700);
// EXTERNAL MODULE: ./src/components/Table/Cell.tsx
var Cell = __webpack_require__(839739);
// EXTERNAL MODULE: ./src/components/Table/styled.tsx
var styled = __webpack_require__(106411);
// EXTERNAL MODULE: ./src/components/Tokens/TokenDetails/Delta.tsx + 1 modules
var Delta = __webpack_require__(574478);
// EXTERNAL MODULE: ./src/components/Tokens/state.ts
var state = __webpack_require__(582975);
// EXTERNAL MODULE: ./src/components/Tooltip.tsx + 1 modules
var Tooltip = __webpack_require__(919550);
// EXTERNAL MODULE: ./src/graphql/data/util.tsx
var util = __webpack_require__(153152);
// EXTERNAL MODULE: ./src/hooks/useSimplePagination.ts
var useSimplePagination = __webpack_require__(417907);
// EXTERNAL MODULE: ../../node_modules/jotai/index.js
var jotai = __webpack_require__(677494);
// EXTERNAL MODULE: ../../node_modules/react-i18next/dist/es/index.js + 15 modules
var es = __webpack_require__(439891);
// EXTERNAL MODULE: ./src/state/explore/index.tsx + 1 modules
var explore = __webpack_require__(751624);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/types.ts
var types = __webpack_require__(468799);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/utils.ts
var chains_utils = __webpack_require__(872765);
// EXTERNAL MODULE: ../../packages/uniswap/src/utils/currencyId.ts
var currencyId = __webpack_require__(119547);
;// CONCATENATED MODULE: ./src/state/explore/topTokens.ts











const TokenSortMethods = {
    [state/* TokenSortMethod */.PU.PRICE]: (a, b)=>{
        var _b_price, _b, _a_price, _a;
        return (0,explore/* giveExploreStatDefaultValue */.fB)((_b = b) === null || _b === void 0 ? void 0 : (_b_price = _b.price) === null || _b_price === void 0 ? void 0 : _b_price.value) - (0,explore/* giveExploreStatDefaultValue */.fB)((_a = a) === null || _a === void 0 ? void 0 : (_a_price = _a.price) === null || _a_price === void 0 ? void 0 : _a_price.value);
    },
    [state/* TokenSortMethod */.PU.DAY_CHANGE]: (a, b)=>{
        var _b_pricePercentChange1Day, _b, _a_pricePercentChange1Day, _a;
        return (0,explore/* giveExploreStatDefaultValue */.fB)((_b = b) === null || _b === void 0 ? void 0 : (_b_pricePercentChange1Day = _b.pricePercentChange1Day) === null || _b_pricePercentChange1Day === void 0 ? void 0 : _b_pricePercentChange1Day.value) - (0,explore/* giveExploreStatDefaultValue */.fB)((_a = a) === null || _a === void 0 ? void 0 : (_a_pricePercentChange1Day = _a.pricePercentChange1Day) === null || _a_pricePercentChange1Day === void 0 ? void 0 : _a_pricePercentChange1Day.value);
    },
    [state/* TokenSortMethod */.PU.HOUR_CHANGE]: (a, b)=>{
        var _b_pricePercentChange1Hour, _b, _a_pricePercentChange1Hour, _a;
        return (0,explore/* giveExploreStatDefaultValue */.fB)((_b = b) === null || _b === void 0 ? void 0 : (_b_pricePercentChange1Hour = _b.pricePercentChange1Hour) === null || _b_pricePercentChange1Hour === void 0 ? void 0 : _b_pricePercentChange1Hour.value) - (0,explore/* giveExploreStatDefaultValue */.fB)((_a = a) === null || _a === void 0 ? void 0 : (_a_pricePercentChange1Hour = _a.pricePercentChange1Hour) === null || _a_pricePercentChange1Hour === void 0 ? void 0 : _a_pricePercentChange1Hour.value);
    },
    [state/* TokenSortMethod */.PU.VOLUME]: (a, b)=>{
        var _b_volume, _b, _a_volume, _a;
        return (0,explore/* giveExploreStatDefaultValue */.fB)((_b = b) === null || _b === void 0 ? void 0 : (_b_volume = _b.volume) === null || _b_volume === void 0 ? void 0 : _b_volume.value) - (0,explore/* giveExploreStatDefaultValue */.fB)((_a = a) === null || _a === void 0 ? void 0 : (_a_volume = _a.volume) === null || _a_volume === void 0 ? void 0 : _a_volume.value);
    },
    [state/* TokenSortMethod */.PU.FULLY_DILUTED_VALUATION]: (a, b)=>{
        var _b_fullyDilutedValuation, _b, _a_fullyDilutedValuation, _a;
        return (0,explore/* giveExploreStatDefaultValue */.fB)((_b = b) === null || _b === void 0 ? void 0 : (_b_fullyDilutedValuation = _b.fullyDilutedValuation) === null || _b_fullyDilutedValuation === void 0 ? void 0 : _b_fullyDilutedValuation.value) - (0,explore/* giveExploreStatDefaultValue */.fB)((_a = a) === null || _a === void 0 ? void 0 : (_a_fullyDilutedValuation = _a.fullyDilutedValuation) === null || _a_fullyDilutedValuation === void 0 ? void 0 : _a_fullyDilutedValuation.value);
    }
};
function convertPriceHistoryToPricePoints(priceHistory) {
    var _priceHistory;
    return (_priceHistory = priceHistory) === null || _priceHistory === void 0 ? void 0 : _priceHistory.values.map((value, index)=>{
        return {
            timestamp: Number(priceHistory.start) + index * Number(priceHistory.step),
            value
        };
    });
}
function convertTokenStatsToTokenStat(tokenStats, duration) {
    let volume;
    let priceHistory;
    switch(duration){
        case util/* TimePeriod */.XH.HOUR:
            volume = tokenStats.volume1Hour;
            priceHistory = convertPriceHistoryToPricePoints(tokenStats.priceHistoryHour);
            break;
        case util/* TimePeriod */.XH.DAY:
            volume = tokenStats.volume1Day;
            priceHistory = convertPriceHistoryToPricePoints(tokenStats.priceHistoryDay);
            break;
        case util/* TimePeriod */.XH.WEEK:
            volume = tokenStats.volume1Week;
            priceHistory = convertPriceHistoryToPricePoints(tokenStats.priceHistoryWeek);
            break;
        case util/* TimePeriod */.XH.MONTH:
            volume = tokenStats.volume1Month;
            priceHistory = convertPriceHistoryToPricePoints(tokenStats.priceHistoryMonth);
            break;
        case util/* TimePeriod */.XH.YEAR:
            volume = tokenStats.volume1Year;
            priceHistory = convertPriceHistoryToPricePoints(tokenStats.priceHistoryYear);
            break;
        default:
            volume = tokenStats.volume1Day;
            priceHistory = convertPriceHistoryToPricePoints(tokenStats.priceHistoryDay);
    }
    return {
        ...tokenStats,
        priceHistory,
        volume
    };
}
function useSortedTokens(tokens) {
    const sortMethod = (0,jotai.useAtomValue)(state/* sortMethodAtom */.AY);
    const sortAscending = (0,jotai.useAtomValue)(state/* sortAscendingAtom */.$E);
    return (0,react.useMemo)(()=>{
        if (!tokens) {
            return void 0;
        }
        const tokenArray = Array.from(tokens).sort(TokenSortMethods[sortMethod]);
        return sortAscending ? tokenArray.reverse() : tokenArray;
    }, [
        tokens,
        sortMethod,
        sortAscending
    ]);
}
function useFilteredTokens(tokens) {
    const filterString = (0,jotai.useAtomValue)(state/* exploreSearchStringAtom */.I2);
    const lowercaseFilterString = (0,react.useMemo)(()=>filterString.toLowerCase(), [
        filterString
    ]);
    return (0,react.useMemo)(()=>{
        if (!tokens) {
            return void 0;
        }
        let returnTokens = tokens;
        if (lowercaseFilterString) {
            var _returnTokens;
            returnTokens = (_returnTokens = returnTokens) === null || _returnTokens === void 0 ? void 0 : _returnTokens.filter((token)=>{
                var _token_address, _token, _token_project_name, _token_project, _token1, _token_name, _token2, _token_symbol, _token3;
                const addressIncludesFilterString = (_token = token) === null || _token === void 0 ? void 0 : (_token_address = _token.address) === null || _token_address === void 0 ? void 0 : _token_address.toLowerCase().includes(lowercaseFilterString);
                const projectNameIncludesFilterString = (_token1 = token) === null || _token1 === void 0 ? void 0 : (_token_project = _token1.project) === null || _token_project === void 0 ? void 0 : (_token_project_name = _token_project.name) === null || _token_project_name === void 0 ? void 0 : _token_project_name.toLowerCase().includes(lowercaseFilterString);
                const nameIncludesFilterString = (_token2 = token) === null || _token2 === void 0 ? void 0 : (_token_name = _token2.name) === null || _token_name === void 0 ? void 0 : _token_name.toLowerCase().includes(lowercaseFilterString);
                const symbolIncludesFilterString = (_token3 = token) === null || _token3 === void 0 ? void 0 : (_token_symbol = _token3.symbol) === null || _token_symbol === void 0 ? void 0 : _token_symbol.toLowerCase().includes(lowercaseFilterString);
                return projectNameIncludesFilterString || nameIncludesFilterString || symbolIncludesFilterString || addressIncludesFilterString;
            });
        }
        return returnTokens;
    }, [
        tokens,
        lowercaseFilterString
    ]);
}
const MAX_TOP_TOKENS = 100;
function useTopTokens() {
    var _data_stats_tokenStats, _data_stats, _data, _useFilteredTokens;
    const duration = (0,jotai.useAtomValue)(state/* filterTimeAtom */.X3);
    const { exploreStats: { data, isLoading, error: isError } } = (0,react.useContext)(explore/* ExploreContext */.QP);
    const tokenStats = (_data = data) === null || _data === void 0 ? void 0 : (_data_stats = _data.stats) === null || _data_stats === void 0 ? void 0 : (_data_stats_tokenStats = _data_stats.tokenStats) === null || _data_stats_tokenStats === void 0 ? void 0 : _data_stats_tokenStats.map((tokenStat)=>convertTokenStatsToTokenStat(tokenStat, duration));
    const sortedTokenStats = useSortedTokens(tokenStats);
    const tokenSortRank = (0,react.useMemo)(()=>{
        var _sortedTokenStats;
        return ((_sortedTokenStats = sortedTokenStats) === null || _sortedTokenStats === void 0 ? void 0 : _sortedTokenStats.reduce((acc, cur, i)=>{
            var _cur;
            if (!((_cur = cur) === null || _cur === void 0 ? void 0 : _cur.address)) {
                return acc;
            }
            const currCurrencyId = (0,currencyId.buildCurrencyId)((0,chains_utils.fromGraphQLChain)(cur.chain) ?? types.UniverseChainId.Mainnet, cur.address);
            return {
                ...acc,
                [currCurrencyId]: i + 1
            };
        }, {})) ?? {};
    }, [
        sortedTokenStats
    ]);
    const filteredTokens = (_useFilteredTokens = useFilteredTokens(sortedTokenStats)) === null || _useFilteredTokens === void 0 ? void 0 : _useFilteredTokens.slice(0, MAX_TOP_TOKENS);
    const sparklines = (0,react.useMemo)(()=>{
        var _filteredTokens, _unwrappedTokens;
        const unwrappedTokens = (_filteredTokens = filteredTokens) === null || _filteredTokens === void 0 ? void 0 : _filteredTokens.map((tokenStat)=>{
            var _tokenStat;
            const chainId = (0,chainParams/* getChainIdFromChainUrlParam */.XL)((_tokenStat = tokenStat) === null || _tokenStat === void 0 ? void 0 : _tokenStat.chain.toLowerCase());
            return chainId ? (0,util/* unwrapToken */.vR)(chainId, tokenStat) : void 0;
        });
        const map = {};
        (_unwrappedTokens = unwrappedTokens) === null || _unwrappedTokens === void 0 ? void 0 : _unwrappedTokens.forEach((current)=>{
            if (current !== void 0) {
                var _current, _current_address, _current1, _current2;
                const address = ((_current = current) === null || _current === void 0 ? void 0 : _current.address) === tokens/* NATIVE_CHAIN_ID */.dt ? tokens/* NATIVE_CHAIN_ID */.dt : (_current1 = current) === null || _current1 === void 0 ? void 0 : (_current_address = _current1.address) === null || _current_address === void 0 ? void 0 : _current_address.toLowerCase();
                map[address] = (_current2 = current) === null || _current2 === void 0 ? void 0 : _current2.priceHistory;
            }
        });
        return map;
    }, [
        filteredTokens
    ]);
    return {
        topTokens: filteredTokens,
        sparklines,
        tokenSortRank,
        isLoading,
        isError
    };
}

// EXTERNAL MODULE: ../../node_modules/@tamagui/web/dist/esm/styled.mjs + 2 modules
var esm_styled = __webpack_require__(56250);
// EXTERNAL MODULE: ../../packages/ui/src/components/layout/Flex.tsx
var Flex = __webpack_require__(27026);
// EXTERNAL MODULE: ../../packages/ui/src/components/text/Text.tsx + 1 modules
var Text = __webpack_require__(820503);
// EXTERNAL MODULE: ../../node_modules/@tamagui/web/dist/esm/hooks/useMedia.mjs
var useMedia = __webpack_require__(761321);
// EXTERNAL MODULE: ../../packages/ui/src/theme/layout.ts
var layout = __webpack_require__(424932);
// EXTERNAL MODULE: ../../packages/uniswap/src/features/chains/hooks/useEnabledChains.ts + 1 modules
var useEnabledChains = __webpack_require__(974077);
// EXTERNAL MODULE: ../../packages/uniswap/src/test/fixtures/testIDs.ts
var testIDs = __webpack_require__(481159);
// EXTERNAL MODULE: ./src/utils/formatNumbers.ts + 1 modules
var formatNumbers = __webpack_require__(518462);
;// CONCATENATED MODULE: ./src/components/Tokens/TokenTable/index.tsx


const _cn4 = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap52 _alignItems-center ";
const _cn3 = "  _display-flex _alignItems-stretch _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-column _width-10037 ";
const _cn2 = "  _display-flex _alignItems-stretch _flexDirection-column _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _pr-t-space-spa94665589 ";
const TokenTable_cn = "  _display-flex _flexBasis-auto _boxSizing-border-box _position-relative _minHeight-0px _minWidth-0px _flexShrink-0 _flexDirection-row _gap-t-space-gap56 _alignItems-center _justifyContent-flex-start ";




























const TableWrapper = (0,esm_styled/* styled */.z)(Flex.Flex, {
    m: "0 auto",
    maxWidth: layout/* exploreMaxContentWidth */.we
});
function resolveTokenPreloadedLogoSrc(token) {
    var _token_project_logo, _token_project;
    const rawLogo = ((_token_project = token.project) === null || _token_project === void 0 ? void 0 : (_token_project_logo = _token_project.logo) === null || _token_project_logo === void 0 ? void 0 : _token_project_logo.url) ?? token.logo;
    if (!rawLogo) {
        return void 0;
    }
    return (0,normalizeTokenLogoUrl.normalizeTokenLogoUrl)(rawLogo) ?? rawLogo;
}
function TokenDescription({ token }) {
    var _token_project;
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
        className: TokenTable_cn,
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
                className: _cn2,
                children: /*#__PURE__*/ (0,jsx_runtime.jsx)(QueryTokenLogo/* default */.Z, {
                    token: token,
                    size: 24,
                    showChainBadge: true
                })
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* EllipsisText */.Dd, {
                "data-testid": "token-name",
                children: token.name ?? ((_token_project = token.project) === null || _token_project === void 0 ? void 0 : _token_project.name)
            }),
            /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* TableText */.cE, {
                "$platform-web": {
                    minWidth: "fit-content"
                },
                $lg: {
                    display: "none"
                },
                color: "$neutral2",
                children: token.symbol
            })
        ]
    });
}
const TopTokensTable = /*#__PURE__*/ (0,react.memo)(function TopTokensTable2() {
    var _topTokens;
    const { topTokens, tokenSortRank, isLoading, sparklines, isError } = useTopTokens();
    const { page, loadMore } = (0,useSimplePagination/* default */.Z)();
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(TableWrapper, {
        "data-testid": testIDs.TestID.ExploreTokensTable,
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(TokenTable, {
            tokens: (_topTokens = topTokens) === null || _topTokens === void 0 ? void 0 : _topTokens.slice(0, page * explore/* TABLE_PAGE_SIZE */.Kw),
            tokenSortRank: tokenSortRank,
            sparklines: sparklines,
            loading: isLoading,
            loadMore: loadMore,
            error: isError
        })
    });
});
const HEADER_TEXT = {
    [state/* TokenSortMethod */.PU.FULLY_DILUTED_VALUATION]: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
        i18nKey: "stats.fdv"
    }),
    [state/* TokenSortMethod */.PU.PRICE]: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
        i18nKey: "common.price"
    }),
    [state/* TokenSortMethod */.PU.VOLUME]: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
        i18nKey: "common.volume"
    }),
    [state/* TokenSortMethod */.PU.HOUR_CHANGE]: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
        i18nKey: "common.oneHour.short"
    }),
    [state/* TokenSortMethod */.PU.DAY_CHANGE]: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
        i18nKey: "common.oneDay.short"
    })
};
const HEADER_DESCRIPTIONS = {
    [state/* TokenSortMethod */.PU.PRICE]: void 0,
    [state/* TokenSortMethod */.PU.DAY_CHANGE]: void 0,
    [state/* TokenSortMethod */.PU.HOUR_CHANGE]: void 0,
    [state/* TokenSortMethod */.PU.FULLY_DILUTED_VALUATION]: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
        i18nKey: "stats.fdv.description"
    }),
    [state/* TokenSortMethod */.PU.VOLUME]: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
        i18nKey: "stats.volume.description"
    })
};
function TokenTableHeader({ category, isCurrentSortMethod, direction }) {
    const handleSortCategory = (0,state/* useSetSortMethod */.OX)(category);
    return /*#__PURE__*/ (0,jsx_runtime.jsx)("div", {
        className: _cn3,
        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Tooltip/* MouseoverTooltip */.ud, {
            disabled: !HEADER_DESCRIPTIONS[category],
            size: Tooltip/* TooltipSize */.Oz.Max,
            text: HEADER_DESCRIPTIONS[category],
            placement: "top",
            children: /*#__PURE__*/ (0,jsx_runtime.jsxs)(styled/* ClickableHeaderRow */.d4, {
                justifyContent: "flex-end",
                onPress: handleSortCategory,
                group: true,
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* HeaderArrow */.iX, {
                        orderDirection: direction,
                        size: 14,
                        opacity: isCurrentSortMethod ? 1 : 0
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* HeaderSortText */.Hu, {
                        active: isCurrentSortMethod,
                        variant: "body3",
                        children: HEADER_TEXT[category]
                    })
                ]
            })
        })
    });
}
function TokenTable({ tokens, tokenSortRank, sparklines, loading, error, loadMore }) {
    const { formatFiatPrice, formatNumber, formatDelta } = (0,formatNumbers/* useFormatter */.Gb)();
    const { defaultChainId } = (0,useEnabledChains.useEnabledChains)();
    const sortAscending = (0,jotai.useAtomValue)(state/* sortAscendingAtom */.$E);
    const orderDirection = sortAscending ? util/* OrderDirection */.N9.Asc : util/* OrderDirection */.N9.Desc;
    const sortMethod = (0,jotai.useAtomValue)(state/* sortMethodAtom */.AY);
    const filterString = (0,jotai.useAtomValue)(state/* exploreSearchStringAtom */.I2);
    const timePeriod = (0,jotai.useAtomValue)(state/* filterTimeAtom */.X3);
    const tokenTableValues = (0,react.useMemo)(()=>{
        var _tokens;
        return ((_tokens = tokens) === null || _tokens === void 0 ? void 0 : _tokens.map((token, i)=>{
            var _token_pricePercentChange1Hour, _token_pricePercentChange1Day, _token_price, _token_fullyDilutedValuation, _token_volume, _token_pricePercentChange1Day1;
            const delta1hr = (_token_pricePercentChange1Hour = token.pricePercentChange1Hour) === null || _token_pricePercentChange1Hour === void 0 ? void 0 : _token_pricePercentChange1Hour.value;
            const delta1d = (_token_pricePercentChange1Day = token.pricePercentChange1Day) === null || _token_pricePercentChange1Day === void 0 ? void 0 : _token_pricePercentChange1Day.value;
            const currCurrencyId = (0,currencyId.buildCurrencyId)((0,chains_utils.fromGraphQLChain)(token.chain) ?? types.UniverseChainId.Mainnet, token.address);
            const tokenSortIndex = tokenSortRank[currCurrencyId];
            const chainId = (0,chainParams/* getChainIdFromChainUrlParam */.XL)(token.chain.toLowerCase());
            const unwrappedToken = chainId ? (0,util/* unwrapToken */.vR)(chainId, token) : token;
            return {
                index: tokenSortIndex,
                tokenDescription: /*#__PURE__*/ (0,jsx_runtime.jsx)(TokenDescription, {
                    token: unwrappedToken
                }),
                price: (0,explore/* giveExploreStatDefaultValue */.fB)((_token_price = token.price) === null || _token_price === void 0 ? void 0 : _token_price.value),
                testId: `token-table-row-${unwrappedToken.address}`,
                percentChange1hr: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                    className: _cn4,
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Delta/* DeltaArrow */.Kx, {
                            delta: delta1hr,
                            formattedDelta: formatDelta(delta1hr)
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* TableText */.cE, {
                            children: formatDelta(delta1hr)
                        })
                    ]
                }),
                percentChange1d: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                    className: _cn4,
                    children: [
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(Delta/* DeltaArrow */.Kx, {
                            delta: delta1d,
                            formattedDelta: formatDelta(delta1d)
                        }),
                        /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* TableText */.cE, {
                            children: formatDelta(delta1d)
                        })
                    ]
                }),
                fdv: (0,explore/* giveExploreStatDefaultValue */.fB)((_token_fullyDilutedValuation = token.fullyDilutedValuation) === null || _token_fullyDilutedValuation === void 0 ? void 0 : _token_fullyDilutedValuation.value),
                volume: (0,explore/* giveExploreStatDefaultValue */.fB)((_token_volume = token.volume) === null || _token_volume === void 0 ? void 0 : _token_volume.value),
                sparkline: /*#__PURE__*/ (0,jsx_runtime.jsx)(SparklineChart, {
                    width: 80,
                    height: 20,
                    tokenData: token,
                    pricePercentChange: (_token_pricePercentChange1Day1 = token.pricePercentChange1Day) === null || _token_pricePercentChange1Day1 === void 0 ? void 0 : _token_pricePercentChange1Day1.value,
                    sparklineMap: sparklines
                }),
                link: (0,util/* getTokenDetailsURL */.dG)({
                    address: unwrappedToken.address,
                    chain: (0,chains_utils.toGraphQLChain)(chainId ?? defaultChainId)
                }),
                analytics: {
                    elementName: events.InterfaceElementName.TOKENS_TABLE_ROW,
                    properties: {
                        chain_id: chainId,
                        token_address: token.address,
                        token_symbol: token.symbol,
                        token_list_index: i,
                        token_list_rank: tokenSortIndex,
                        token_list_length: tokens.length,
                        time_frame: timePeriod,
                        search_token_address_input: filterString
                    }
                },
                linkState: {
                    preloadedLogoSrc: resolveTokenPreloadedLogoSrc(token)
                }
            };
        })) ?? [];
    }, [
        defaultChainId,
        filterString,
        formatDelta,
        sparklines,
        timePeriod,
        tokenSortRank,
        tokens
    ]);
    const showLoadingSkeleton = loading || !!error;
    const media = (0,useMedia/* useMedia */.GS)();
    const columns = (0,react.useMemo)(()=>{
        const columnHelper = (0,lib/* createColumnHelper */.Cl)();
        const filteredColumns = [
            !media.lg ? columnHelper.accessor((row)=>row.index, {
                id: "index",
                size: 60,
                header: ()=>/*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* HeaderCell */.qN, {
                        justifyContent: "flex-start",
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                            variant: "body3",
                            color: "$neutral2",
                            children: "#"
                        })
                    }),
                cell: (index)=>{
                    var _index_getValue, _index;
                    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Cell/* Cell */.b, {
                        justifyContent: "flex-start",
                        loading: showLoadingSkeleton,
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* TableText */.cE, {
                            children: (_index_getValue = (_index = index).getValue) === null || _index_getValue === void 0 ? void 0 : _index_getValue.call(_index)
                        })
                    });
                }
            }) : null,
            columnHelper.accessor((row)=>row.tokenDescription, {
                id: "tokenDescription",
                size: media.lg ? 150 : 300,
                header: ()=>/*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* HeaderCell */.qN, {
                        justifyContent: "flex-start",
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                            variant: "body3",
                            color: "$neutral2",
                            fontWeight: "500",
                            children: /*#__PURE__*/ (0,jsx_runtime.jsx)(es.Trans, {
                                i18nKey: "common.tokenName"
                            })
                        })
                    }),
                cell: (tokenDescription)=>{
                    var _tokenDescription_getValue, _tokenDescription;
                    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Cell/* Cell */.b, {
                        justifyContent: "flex-start",
                        loading: showLoadingSkeleton,
                        testId: "name-cell",
                        children: (_tokenDescription_getValue = (_tokenDescription = tokenDescription).getValue) === null || _tokenDescription_getValue === void 0 ? void 0 : _tokenDescription_getValue.call(_tokenDescription)
                    });
                }
            }),
            columnHelper.accessor((row)=>row.price, {
                id: "price",
                maxSize: 140,
                header: ()=>/*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* HeaderCell */.qN, {
                        justifyContent: "flex-end",
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(TokenTableHeader, {
                            category: state/* TokenSortMethod */.PU.PRICE,
                            isCurrentSortMethod: sortMethod === state/* TokenSortMethod */.PU.PRICE,
                            direction: orderDirection
                        })
                    }),
                cell: (price)=>{
                    var _price_getValue, _price, _price_getValue1, _price1;
                    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Cell/* Cell */.b, {
                        loading: showLoadingSkeleton,
                        testId: "price-cell",
                        justifyContent: "flex-end",
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* TableText */.cE, {
                            children: ((_price_getValue = (_price = price).getValue) === null || _price_getValue === void 0 ? void 0 : _price_getValue.call(_price)) === 0 ? "-" : formatFiatPrice({
                                price: (_price_getValue1 = (_price1 = price).getValue) === null || _price_getValue1 === void 0 ? void 0 : _price_getValue1.call(_price1),
                                type: formatNumbers/* NumberType */.sw.FiatTokenPrice
                            })
                        })
                    });
                }
            }),
            columnHelper.accessor((row)=>row.percentChange1hr, {
                id: "percentChange1hr",
                maxSize: 100,
                header: ()=>/*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* HeaderCell */.qN, {
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(TokenTableHeader, {
                            category: state/* TokenSortMethod */.PU.HOUR_CHANGE,
                            isCurrentSortMethod: sortMethod === state/* TokenSortMethod */.PU.HOUR_CHANGE,
                            direction: orderDirection
                        })
                    }),
                cell: (percentChange1hr)=>{
                    var _percentChange1hr_getValue, _percentChange1hr;
                    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Cell/* Cell */.b, {
                        loading: showLoadingSkeleton,
                        children: (_percentChange1hr_getValue = (_percentChange1hr = percentChange1hr).getValue) === null || _percentChange1hr_getValue === void 0 ? void 0 : _percentChange1hr_getValue.call(_percentChange1hr)
                    });
                }
            }),
            columnHelper.accessor((row)=>row.percentChange1d, {
                id: "percentChange1d",
                maxSize: 120,
                header: ()=>/*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* HeaderCell */.qN, {
                        justifyContent: "flex-end",
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(TokenTableHeader, {
                            category: state/* TokenSortMethod */.PU.DAY_CHANGE,
                            isCurrentSortMethod: sortMethod === state/* TokenSortMethod */.PU.DAY_CHANGE,
                            direction: orderDirection
                        })
                    }),
                cell: (percentChange1d)=>{
                    var _percentChange1d_getValue, _percentChange1d;
                    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Cell/* Cell */.b, {
                        loading: showLoadingSkeleton,
                        justifyContent: "flex-end",
                        children: (_percentChange1d_getValue = (_percentChange1d = percentChange1d).getValue) === null || _percentChange1d_getValue === void 0 ? void 0 : _percentChange1d_getValue.call(_percentChange1d)
                    });
                }
            }),
            columnHelper.accessor((row)=>row.fdv, {
                id: "fdv",
                maxSize: 120,
                header: ()=>/*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* HeaderCell */.qN, {
                        justifyContent: "flex-end",
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(TokenTableHeader, {
                            category: state/* TokenSortMethod */.PU.FULLY_DILUTED_VALUATION,
                            isCurrentSortMethod: sortMethod === state/* TokenSortMethod */.PU.FULLY_DILUTED_VALUATION,
                            direction: orderDirection
                        })
                    }),
                cell: (fdv)=>{
                    var _fdv_getValue, _fdv;
                    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Cell/* Cell */.b, {
                        loading: showLoadingSkeleton,
                        justifyContent: "flex-end",
                        testId: "fdv-cell",
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* EllipsisText */.Dd, {
                            children: formatNumber({
                                input: (_fdv_getValue = (_fdv = fdv).getValue) === null || _fdv_getValue === void 0 ? void 0 : _fdv_getValue.call(_fdv),
                                type: formatNumbers/* NumberType */.sw.FiatTokenStats
                            })
                        })
                    });
                }
            }),
            columnHelper.accessor((row)=>row.volume, {
                id: "volume",
                maxSize: 150,
                header: ()=>/*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* HeaderCell */.qN, {
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(TokenTableHeader, {
                            category: state/* TokenSortMethod */.PU.VOLUME,
                            isCurrentSortMethod: sortMethod === state/* TokenSortMethod */.PU.VOLUME,
                            direction: orderDirection
                        })
                    }),
                cell: (volume)=>{
                    var _volume_getValue, _volume;
                    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Cell/* Cell */.b, {
                        loading: showLoadingSkeleton,
                        grow: true,
                        testId: "volume-cell",
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* EllipsisText */.Dd, {
                            children: formatNumber({
                                input: (_volume_getValue = (_volume = volume).getValue) === null || _volume_getValue === void 0 ? void 0 : _volume_getValue.call(_volume),
                                type: formatNumbers/* NumberType */.sw.FiatTokenStats
                            })
                        })
                    });
                }
            }),
            columnHelper.accessor((row)=>row.sparkline, {
                id: "sparkline",
                maxSize: 120,
                header: ()=>/*#__PURE__*/ (0,jsx_runtime.jsx)(styled/* HeaderCell */.qN, {
                        children: /*#__PURE__*/ (0,jsx_runtime.jsx)(Text.Text, {
                            variant: "body3",
                            color: "$neutral2",
                            fontWeight: "500",
                            children: "1D chart"
                        })
                    }),
                cell: (sparkline)=>{
                    var _sparkline_getValue, _sparkline;
                    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Cell/* Cell */.b, {
                        loading: showLoadingSkeleton,
                        children: (_sparkline_getValue = (_sparkline = sparkline).getValue) === null || _sparkline_getValue === void 0 ? void 0 : _sparkline_getValue.call(_sparkline)
                    });
                }
            })
        ];
        return filteredColumns.filter((column)=>Boolean(column));
    }, [
        formatFiatPrice,
        formatNumber,
        orderDirection,
        showLoadingSkeleton,
        sortMethod,
        media
    ]);
    return /*#__PURE__*/ (0,jsx_runtime.jsx)(Table/* Table */.i, {
        columns: columns,
        data: tokenTableValues,
        loading: loading,
        error: error,
        loadMore: loadMore,
        maxWidth: layout/* exploreMaxContentWidthPx */.D6,
        defaultPinnedColumns: [
            "index",
            "tokenDescription"
        ]
    });
}
__webpack_require__(50726);


/***/ }),

/***/ 214787:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   K: () => (/* binding */ addressesAreEquivalent)
/* harmony export */ });

function addressesAreEquivalent(a, b) {
    if (!a || !b) {
        return false;
    }
    return a === b || a.toLowerCase() === b.toLowerCase();
}


/***/ }),

/***/ 139898:
/***/ ((module, exports) => {

var __WEBPACK_AMD_DEFINE_ARRAY__, __WEBPACK_AMD_DEFINE_RESULT__;/*!
	Copyright (c) 2018 Jed Watson.
	Licensed under the MIT License (MIT), see
	http://jedwatson.github.io/classnames
*/
!function(){"use strict";var hasOwn={}.hasOwnProperty;function classNames(){for(var classes="",i=0;i<arguments.length;i++){var arg=arguments[i];arg&&(classes=appendClass(classes,parseValue(arg)))}return classes}function parseValue(arg){if("string"==typeof arg||"number"==typeof arg)return arg;if("object"!=typeof arg)return"";if(Array.isArray(arg))return classNames.apply(null,arg);if(arg.toString!==Object.prototype.toString&&!arg.toString.toString().includes("[native code]"))return arg.toString();var classes="";for(var key in arg)hasOwn.call(arg,key)&&arg[key]&&(classes=appendClass(classes,key));return classes}function appendClass(value,newClass){return newClass?value?value+" "+newClass:value+newClass:value} true&&module.exports?(classNames.default=classNames,module.exports=classNames): true?!(__WEBPACK_AMD_DEFINE_ARRAY__ = [], __WEBPACK_AMD_DEFINE_RESULT__ = (function(){return classNames}).apply(exports, __WEBPACK_AMD_DEFINE_ARRAY__),
		__WEBPACK_AMD_DEFINE_RESULT__ !== undefined && (module.exports = __WEBPACK_AMD_DEFINE_RESULT__)):0}();

/***/ })

}]);