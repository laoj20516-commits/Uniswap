// server/run-proxy-only.js
const express = require('express');
const setupMiddlewares = require('./index');

const app = express();
setupMiddlewares(app);
app.listen(5001, () => console.log('proxy-only server on :5001'));
//         proxyRes.headers['Access-Control-Allow-Headers'] =
//           'Content-Type, Authorization, X-CSRF-Token';
