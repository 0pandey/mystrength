import{r as u}from"./vendor-db-BOWjZvwI.js";var x={exports:{}},s={};/**
 * @license React
 * react-jsx-runtime.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */var d;function v(){if(d)return s;d=1;var r=Symbol.for("react.transitional.element"),n=Symbol.for("react.fragment");function t(i,e,o){var a=null;if(o!==void 0&&(a=""+o),e.key!==void 0&&(a=""+e.key),"key"in e){o={};for(var l in e)l!=="key"&&(o[l]=e[l])}else o=e;return e=o.ref,{$$typeof:r,type:i,key:a,ref:e!==void 0?e:null,props:o}}return s.Fragment=n,s.jsx=t,s.jsxs=t,s}var c;function f(){return c||(c=1,x.exports=v()),x.exports}var R=f();function m(r){const n=u.useRef(null);return n.current===null&&(n.current=r()),n.current}function P(r,n){if(r!=null&&r.inherit&&n){const{inherit:t,...i}=r;return{...n,...i}}return r}const p=u.createContext({transformPagePoint:r=>r,isStatic:!1,reducedMotion:"never"});try{require("@emotion/is-prop-valid").default}catch{}function k({children:r,isValidProp:n,...t}){const i=u.useContext(p);t={...i,...t},t.transition=P(t.transition,i.transition),t.isStatic=m(()=>t.isStatic);const e=u.useMemo(()=>t,[JSON.stringify(t.transition),t.transformPagePoint,t.reducedMotion,t.skipAnimations]);return R.jsx(p.Provider,{value:e,children:r})}export{k as M,R as j};
