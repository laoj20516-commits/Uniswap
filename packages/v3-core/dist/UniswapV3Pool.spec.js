"use strict";

// test/UniswapV3Pool.spec.ts
var import_hardhat2 = require("hardhat");
var import_ethers3 = require("ethers");

// test/shared/expect.ts
var import_chai = require("chai");
var import_chai2 = require("@ethereum-waffle/chai");
var import_mocha_chai_jest_snapshot = require("mocha-chai-jest-snapshot");
(0, import_chai.use)(import_chai2.waffleChai);
(0, import_chai.use)((0, import_mocha_chai_jest_snapshot.jestSnapshotPlugin)());

// test/shared/checkObservationEquals.ts
function checkObservationEquals({
  tickCumulative,
  blockTimestamp,
  initialized,
  secondsPerLiquidityCumulativeX128
}, expected) {
  (0, import_chai.expect)(
    {
      initialized,
      blockTimestamp,
      tickCumulative: tickCumulative.toString(),
      secondsPerLiquidityCumulativeX128: secondsPerLiquidityCumulativeX128.toString()
    },
    `observation is equivalent`
  ).to.deep.eq({
    ...expected,
    tickCumulative: expected.tickCumulative.toString(),
    secondsPerLiquidityCumulativeX128: expected.secondsPerLiquidityCumulativeX128.toString()
  });
}

// test/shared/fixtures.ts
var import_ethers = require("ethers");
var import_hardhat = require("hardhat");
async function factoryFixture() {
  const factoryFactory = await import_hardhat.ethers.getContractFactory("UniswapV3Factory");
  const factory = await factoryFactory.deploy();
  return { factory };
}
async function tokensFixture() {
  const tokenFactory = await import_hardhat.ethers.getContractFactory("TestERC20");
  const tokenA = await tokenFactory.deploy(import_ethers.BigNumber.from(2).pow(255));
  const tokenB = await tokenFactory.deploy(import_ethers.BigNumber.from(2).pow(255));
  const tokenC = await tokenFactory.deploy(import_ethers.BigNumber.from(2).pow(255));
  const [token0, token1, token2] = [tokenA, tokenB, tokenC].sort(
    (tokenA2, tokenB2) => tokenA2.address.toLowerCase() < tokenB2.address.toLowerCase() ? -1 : 1
  );
  return { token0, token1, token2 };
}
var TEST_POOL_START_TIME = 1601906400;
var poolFixture = async function() {
  const { factory } = await factoryFixture();
  const { token0, token1, token2 } = await tokensFixture();
  const MockTimeUniswapV3PoolDeployerFactory = await import_hardhat.ethers.getContractFactory("MockTimeUniswapV3PoolDeployer");
  const MockTimeUniswapV3PoolFactory = await import_hardhat.ethers.getContractFactory("MockTimeUniswapV3Pool");
  const calleeContractFactory = await import_hardhat.ethers.getContractFactory("TestUniswapV3Callee");
  const routerContractFactory = await import_hardhat.ethers.getContractFactory("TestUniswapV3Router");
  const swapTargetCallee = await calleeContractFactory.deploy();
  const swapTargetRouter = await routerContractFactory.deploy();
  return {
    token0,
    token1,
    token2,
    factory,
    swapTargetCallee,
    swapTargetRouter,
    createPool: async (fee, tickSpacing, firstToken = token0, secondToken = token1) => {
      const mockTimePoolDeployer = await MockTimeUniswapV3PoolDeployerFactory.deploy();
      const tx = await mockTimePoolDeployer.deploy(
        factory.address,
        firstToken.address,
        secondToken.address,
        fee,
        tickSpacing
      );
      const receipt = await tx.wait();
      const poolAddress = receipt.events?.[0].args?.pool;
      return MockTimeUniswapV3PoolFactory.attach(poolAddress);
    }
  };
};

// ../../node_modules/bignumber.js/bignumber.mjs
var isNumeric = /^-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
var mathceil = Math.ceil;
var mathfloor = Math.floor;
var bignumberError = "[BigNumber Error] ";
var tooManyDigits = bignumberError + "Number primitive has more than 15 significant digits: ";
var BASE = 1e14;
var LOG_BASE = 14;
var MAX_SAFE_INTEGER = 9007199254740991;
var POWS_TEN = [1, 10, 100, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9, 1e10, 1e11, 1e12, 1e13];
var SQRT_BASE = 1e7;
var MAX = 1e9;
function clone(configObject) {
  var div, convertBase, parseNumeric, P = BigNumber5.prototype = { constructor: BigNumber5, toString: null, valueOf: null }, ONE = new BigNumber5(1), DECIMAL_PLACES = 20, ROUNDING_MODE = 4, TO_EXP_NEG = -7, TO_EXP_POS = 21, MIN_EXP = -1e7, MAX_EXP = 1e7, CRYPTO = false, MODULO_MODE = 1, POW_PRECISION = 0, FORMAT = {
    prefix: "",
    groupSize: 3,
    secondaryGroupSize: 0,
    groupSeparator: ",",
    decimalSeparator: ".",
    fractionGroupSize: 0,
    fractionGroupSeparator: "\xA0",
    // non-breaking space
    suffix: ""
  }, ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz", alphabetHasNormalDecimalDigits = true;
  function BigNumber5(v, b) {
    var alphabet, c, caseChanged, e, i, isNum, len, str, x = this;
    if (!(x instanceof BigNumber5)) return new BigNumber5(v, b);
    if (b == null) {
      if (v && v._isBigNumber === true) {
        x.s = v.s;
        if (!v.c || v.e > MAX_EXP) {
          x.c = x.e = null;
        } else if (v.e < MIN_EXP) {
          x.c = [x.e = 0];
        } else {
          x.e = v.e;
          x.c = v.c.slice();
        }
        return;
      }
      if ((isNum = typeof v == "number") && v * 0 == 0) {
        x.s = 1 / v < 0 ? (v = -v, -1) : 1;
        if (v === ~~v) {
          for (e = 0, i = v; i >= 10; i /= 10, e++) ;
          if (e > MAX_EXP) {
            x.c = x.e = null;
          } else {
            x.e = e;
            x.c = [v];
          }
          return;
        }
        str = String(v);
      } else {
        if (!isNumeric.test(str = String(v))) return parseNumeric(x, str, isNum);
        x.s = str.charCodeAt(0) == 45 ? (str = str.slice(1), -1) : 1;
      }
      if ((e = str.indexOf(".")) > -1) str = str.replace(".", "");
      if ((i = str.search(/e/i)) > 0) {
        if (e < 0) e = i;
        e += +str.slice(i + 1);
        str = str.substring(0, i);
      } else if (e < 0) {
        e = str.length;
      }
    } else {
      intCheck(b, 2, ALPHABET.length, "Base");
      if (b == 10 && alphabetHasNormalDecimalDigits) {
        x = new BigNumber5(v);
        return round(x, DECIMAL_PLACES + x.e + 1, ROUNDING_MODE);
      }
      str = String(v);
      if (isNum = typeof v == "number") {
        if (v * 0 != 0) return parseNumeric(x, str, isNum, b);
        x.s = 1 / v < 0 ? (str = str.slice(1), -1) : 1;
        if (BigNumber5.DEBUG && str.replace(/^0\.0*|\./, "").length > 15) {
          throw Error(tooManyDigits + v);
        }
      } else {
        x.s = str.charCodeAt(0) === 45 ? (str = str.slice(1), -1) : 1;
      }
      alphabet = ALPHABET.slice(0, b);
      e = i = 0;
      for (len = str.length; i < len; i++) {
        if (alphabet.indexOf(c = str.charAt(i)) < 0) {
          if (c == ".") {
            if (i > e) {
              e = len;
              continue;
            }
          } else if (!caseChanged) {
            if (str == str.toUpperCase() && (str = str.toLowerCase()) || str == str.toLowerCase() && (str = str.toUpperCase())) {
              caseChanged = true;
              i = -1;
              e = 0;
              continue;
            }
          }
          return parseNumeric(x, String(v), isNum, b);
        }
      }
      isNum = false;
      str = convertBase(str, b, 10, x.s);
      if ((e = str.indexOf(".")) > -1) str = str.replace(".", "");
      else e = str.length;
    }
    for (i = 0; str.charCodeAt(i) === 48; i++) ;
    for (len = str.length; str.charCodeAt(--len) === 48; ) ;
    if (str = str.slice(i, ++len)) {
      len -= i;
      if (isNum && BigNumber5.DEBUG && len > 15 && (v > MAX_SAFE_INTEGER || v !== mathfloor(v))) {
        throw Error(tooManyDigits + x.s * v);
      }
      if ((e = e - i - 1) > MAX_EXP) {
        x.c = x.e = null;
      } else if (e < MIN_EXP) {
        x.c = [x.e = 0];
      } else {
        x.e = e;
        x.c = [];
        i = (e + 1) % LOG_BASE;
        if (e < 0) i += LOG_BASE;
        if (i < len) {
          if (i) x.c.push(+str.slice(0, i));
          for (len -= LOG_BASE; i < len; ) {
            x.c.push(+str.slice(i, i += LOG_BASE));
          }
          i = LOG_BASE - (str = str.slice(i)).length;
        } else {
          i -= len;
        }
        for (; i--; str += "0") ;
        x.c.push(+str);
      }
    } else {
      x.c = [x.e = 0];
    }
  }
  BigNumber5.clone = clone;
  BigNumber5.ROUND_UP = 0;
  BigNumber5.ROUND_DOWN = 1;
  BigNumber5.ROUND_CEIL = 2;
  BigNumber5.ROUND_FLOOR = 3;
  BigNumber5.ROUND_HALF_UP = 4;
  BigNumber5.ROUND_HALF_DOWN = 5;
  BigNumber5.ROUND_HALF_EVEN = 6;
  BigNumber5.ROUND_HALF_CEIL = 7;
  BigNumber5.ROUND_HALF_FLOOR = 8;
  BigNumber5.EUCLID = 9;
  BigNumber5.config = BigNumber5.set = function(obj) {
    var p, v;
    if (obj != null) {
      if (typeof obj == "object") {
        if (obj.hasOwnProperty(p = "DECIMAL_PLACES")) {
          v = obj[p];
          intCheck(v, 0, MAX, p);
          DECIMAL_PLACES = v;
        }
        if (obj.hasOwnProperty(p = "ROUNDING_MODE")) {
          v = obj[p];
          intCheck(v, 0, 8, p);
          ROUNDING_MODE = v;
        }
        if (obj.hasOwnProperty(p = "EXPONENTIAL_AT")) {
          v = obj[p];
          if (v && v.pop) {
            intCheck(v[0], -MAX, 0, p);
            intCheck(v[1], 0, MAX, p);
            TO_EXP_NEG = v[0];
            TO_EXP_POS = v[1];
          } else {
            intCheck(v, -MAX, MAX, p);
            TO_EXP_NEG = -(TO_EXP_POS = v < 0 ? -v : v);
          }
        }
        if (obj.hasOwnProperty(p = "RANGE")) {
          v = obj[p];
          if (v && v.pop) {
            intCheck(v[0], -MAX, -1, p);
            intCheck(v[1], 1, MAX, p);
            MIN_EXP = v[0];
            MAX_EXP = v[1];
          } else {
            intCheck(v, -MAX, MAX, p);
            if (v) {
              MIN_EXP = -(MAX_EXP = v < 0 ? -v : v);
            } else {
              throw Error(bignumberError + p + " cannot be zero: " + v);
            }
          }
        }
        if (obj.hasOwnProperty(p = "CRYPTO")) {
          v = obj[p];
          if (v === !!v) {
            if (v) {
              if (typeof crypto != "undefined" && crypto && (crypto.getRandomValues || crypto.randomBytes)) {
                CRYPTO = v;
              } else {
                CRYPTO = !v;
                throw Error(bignumberError + "crypto unavailable");
              }
            } else {
              CRYPTO = v;
            }
          } else {
            throw Error(bignumberError + p + " not true or false: " + v);
          }
        }
        if (obj.hasOwnProperty(p = "MODULO_MODE")) {
          v = obj[p];
          intCheck(v, 0, 9, p);
          MODULO_MODE = v;
        }
        if (obj.hasOwnProperty(p = "POW_PRECISION")) {
          v = obj[p];
          intCheck(v, 0, MAX, p);
          POW_PRECISION = v;
        }
        if (obj.hasOwnProperty(p = "FORMAT")) {
          v = obj[p];
          if (typeof v == "object") FORMAT = v;
          else throw Error(bignumberError + p + " not an object: " + v);
        }
        if (obj.hasOwnProperty(p = "ALPHABET")) {
          v = obj[p];
          if (typeof v == "string" && !/^.?$|[+\-.\s]|(.).*\1/.test(v)) {
            alphabetHasNormalDecimalDigits = v.slice(0, 10) == "0123456789";
            ALPHABET = v;
          } else {
            throw Error(bignumberError + p + " invalid: " + v);
          }
        }
      } else {
        throw Error(bignumberError + "Object expected: " + obj);
      }
    }
    return {
      DECIMAL_PLACES,
      ROUNDING_MODE,
      EXPONENTIAL_AT: [TO_EXP_NEG, TO_EXP_POS],
      RANGE: [MIN_EXP, MAX_EXP],
      CRYPTO,
      MODULO_MODE,
      POW_PRECISION,
      FORMAT,
      ALPHABET
    };
  };
  BigNumber5.isBigNumber = function(v) {
    if (!v || v._isBigNumber !== true) return false;
    if (!BigNumber5.DEBUG) return true;
    var i, n, c = v.c, e = v.e, s = v.s;
    out: if ({}.toString.call(c) == "[object Array]") {
      if ((s === 1 || s === -1) && e >= -MAX && e <= MAX && e === mathfloor(e)) {
        if (c[0] === 0) {
          if (e === 0 && c.length === 1) return true;
          break out;
        }
        i = (e + 1) % LOG_BASE;
        if (i < 1) i += LOG_BASE;
        if (String(c[0]).length == i) {
          for (i = 0; i < c.length; i++) {
            n = c[i];
            if (n < 0 || n >= BASE || n !== mathfloor(n)) break out;
          }
          if (n !== 0) return true;
        }
      }
    } else if (c === null && e === null && (s === null || s === 1 || s === -1)) {
      return true;
    }
    throw Error(bignumberError + "Invalid BigNumber: " + v);
  };
  BigNumber5.maximum = BigNumber5.max = function() {
    return maxOrMin(arguments, -1);
  };
  BigNumber5.minimum = BigNumber5.min = function() {
    return maxOrMin(arguments, 1);
  };
  BigNumber5.random = function() {
    var pow2_53 = 9007199254740992;
    var random53bitInt = Math.random() * pow2_53 & 2097151 ? function() {
      return mathfloor(Math.random() * pow2_53);
    } : function() {
      return (Math.random() * 1073741824 | 0) * 8388608 + (Math.random() * 8388608 | 0);
    };
    return function(dp) {
      var a, b, e, k, v, i = 0, c = [], rand = new BigNumber5(ONE);
      if (dp == null) dp = DECIMAL_PLACES;
      else intCheck(dp, 0, MAX);
      k = mathceil(dp / LOG_BASE);
      if (CRYPTO) {
        if (crypto.getRandomValues) {
          a = crypto.getRandomValues(new Uint32Array(k *= 2));
          for (; i < k; ) {
            v = a[i] * 131072 + (a[i + 1] >>> 11);
            if (v >= 9e15) {
              b = crypto.getRandomValues(new Uint32Array(2));
              a[i] = b[0];
              a[i + 1] = b[1];
            } else {
              c.push(v % 1e14);
              i += 2;
            }
          }
          i = k / 2;
        } else if (crypto.randomBytes) {
          a = crypto.randomBytes(k *= 7);
          for (; i < k; ) {
            v = (a[i] & 31) * 281474976710656 + a[i + 1] * 1099511627776 + a[i + 2] * 4294967296 + a[i + 3] * 16777216 + (a[i + 4] << 16) + (a[i + 5] << 8) + a[i + 6];
            if (v >= 9e15) {
              crypto.randomBytes(7).copy(a, i);
            } else {
              c.push(v % 1e14);
              i += 7;
            }
          }
          i = k / 7;
        } else {
          CRYPTO = false;
          throw Error(bignumberError + "crypto unavailable");
        }
      }
      if (!CRYPTO) {
        for (; i < k; ) {
          v = random53bitInt();
          if (v < 9e15) c[i++] = v % 1e14;
        }
      }
      k = c[--i];
      dp %= LOG_BASE;
      if (k && dp) {
        v = POWS_TEN[LOG_BASE - dp];
        c[i] = mathfloor(k / v) * v;
      }
      for (; c[i] === 0; c.pop(), i--) ;
      if (i < 0) {
        c = [e = 0];
      } else {
        for (e = -1; c[0] === 0; c.splice(0, 1), e -= LOG_BASE) ;
        for (i = 1, v = c[0]; v >= 10; v /= 10, i++) ;
        if (i < LOG_BASE) e -= LOG_BASE - i;
      }
      rand.e = e;
      rand.c = c;
      return rand;
    };
  }();
  BigNumber5.sum = function() {
    var i = 1, args = arguments, sum = new BigNumber5(args[0]);
    for (; i < args.length; ) sum = sum.plus(args[i++]);
    return sum;
  };
  convertBase = /* @__PURE__ */ function() {
    var decimal = "0123456789";
    function toBaseOut(str, baseIn, baseOut, alphabet) {
      var j, arr = [0], arrL, i = 0, len = str.length;
      for (; i < len; ) {
        for (arrL = arr.length; arrL--; arr[arrL] *= baseIn) ;
        arr[0] += alphabet.indexOf(str.charAt(i++));
        for (j = 0; j < arr.length; j++) {
          if (arr[j] > baseOut - 1) {
            if (arr[j + 1] == null) arr[j + 1] = 0;
            arr[j + 1] += arr[j] / baseOut | 0;
            arr[j] %= baseOut;
          }
        }
      }
      return arr.reverse();
    }
    return function(str, baseIn, baseOut, sign, callerIsToString) {
      var alphabet, d, e, k, r, x, xc, y, i = str.indexOf("."), dp = DECIMAL_PLACES, rm = ROUNDING_MODE;
      if (i >= 0) {
        k = POW_PRECISION;
        POW_PRECISION = 0;
        str = str.replace(".", "");
        y = new BigNumber5(baseIn);
        x = y.pow(str.length - i);
        POW_PRECISION = k;
        y.c = toBaseOut(
          toFixedPoint(coeffToString(x.c), x.e, "0"),
          10,
          baseOut,
          decimal
        );
        y.e = y.c.length;
      }
      xc = toBaseOut(str, baseIn, baseOut, callerIsToString ? (alphabet = ALPHABET, decimal) : (alphabet = decimal, ALPHABET));
      e = k = xc.length;
      for (; xc[--k] == 0; xc.pop()) ;
      if (!xc[0]) return alphabet.charAt(0);
      if (i < 0) {
        --e;
      } else {
        x.c = xc;
        x.e = e;
        x.s = sign;
        x = div(x, y, dp, rm, baseOut);
        xc = x.c;
        r = x.r;
        e = x.e;
      }
      d = e + dp + 1;
      i = xc[d];
      k = baseOut / 2;
      r = r || d < 0 || xc[d + 1] != null;
      r = rm < 4 ? (i != null || r) && (rm == 0 || rm == (x.s < 0 ? 3 : 2)) : i > k || i == k && (rm == 4 || r || rm == 6 && xc[d - 1] & 1 || rm == (x.s < 0 ? 8 : 7));
      if (d < 1 || !xc[0]) {
        str = r ? toFixedPoint(alphabet.charAt(1), -dp, alphabet.charAt(0)) : alphabet.charAt(0);
      } else {
        xc.length = d;
        if (r) {
          for (--baseOut; ++xc[--d] > baseOut; ) {
            xc[d] = 0;
            if (!d) {
              ++e;
              xc = [1].concat(xc);
            }
          }
        }
        for (k = xc.length; !xc[--k]; ) ;
        for (i = 0, str = ""; i <= k; str += alphabet.charAt(xc[i++])) ;
        str = toFixedPoint(str, e, alphabet.charAt(0));
      }
      return str;
    };
  }();
  div = /* @__PURE__ */ function() {
    function multiply(x, k, base) {
      var m, temp, xlo, xhi, carry = 0, i = x.length, klo = k % SQRT_BASE, khi = k / SQRT_BASE | 0;
      for (x = x.slice(); i--; ) {
        xlo = x[i] % SQRT_BASE;
        xhi = x[i] / SQRT_BASE | 0;
        m = khi * xlo + xhi * klo;
        temp = klo * xlo + m % SQRT_BASE * SQRT_BASE + carry;
        carry = (temp / base | 0) + (m / SQRT_BASE | 0) + khi * xhi;
        x[i] = temp % base;
      }
      if (carry) x = [carry].concat(x);
      return x;
    }
    function compare2(a, b, aL, bL) {
      var i, cmp;
      if (aL != bL) {
        cmp = aL > bL ? 1 : -1;
      } else {
        for (i = cmp = 0; i < aL; i++) {
          if (a[i] != b[i]) {
            cmp = a[i] > b[i] ? 1 : -1;
            break;
          }
        }
      }
      return cmp;
    }
    function subtract(a, b, aL, base) {
      var i = 0;
      for (; aL--; ) {
        a[aL] -= i;
        i = a[aL] < b[aL] ? 1 : 0;
        a[aL] = i * base + a[aL] - b[aL];
      }
      for (; !a[0] && a.length > 1; a.splice(0, 1)) ;
    }
    return function(x, y, dp, rm, base) {
      var cmp, e, i, more, n, prod, prodL, q, qc, rem, remL, rem0, xi, xL, yc0, yL, yz, s = x.s == y.s ? 1 : -1, xc = x.c, yc = y.c;
      if (!xc || !xc[0] || !yc || !yc[0]) {
        return new BigNumber5(
          // Return NaN if either NaN, or both Infinity or 0.
          !x.s || !y.s || (xc ? yc && xc[0] == yc[0] : !yc) ? NaN : (
            // Return ±0 if x is ±0 or y is ±Infinity, or return ±Infinity as y is ±0.
            xc && xc[0] == 0 || !yc ? s * 0 : s / 0
          )
        );
      }
      q = new BigNumber5(s);
      qc = q.c = [];
      e = x.e - y.e;
      s = dp + e + 1;
      if (!base) {
        base = BASE;
        e = bitFloor(x.e / LOG_BASE) - bitFloor(y.e / LOG_BASE);
        s = s / LOG_BASE | 0;
      }
      for (i = 0; yc[i] == (xc[i] || 0); i++) ;
      if (yc[i] > (xc[i] || 0)) e--;
      if (s < 0) {
        qc.push(1);
        more = true;
      } else {
        xL = xc.length;
        yL = yc.length;
        i = 0;
        s += 2;
        n = mathfloor(base / (yc[0] + 1));
        if (n > 1) {
          yc = multiply(yc, n, base);
          xc = multiply(xc, n, base);
          yL = yc.length;
          xL = xc.length;
        }
        xi = yL;
        rem = xc.slice(0, yL);
        remL = rem.length;
        for (; remL < yL; rem[remL++] = 0) ;
        yz = yc.slice();
        yz = [0].concat(yz);
        yc0 = yc[0];
        if (yc[1] >= base / 2) yc0++;
        do {
          n = 0;
          cmp = compare2(yc, rem, yL, remL);
          if (cmp < 0) {
            rem0 = rem[0];
            if (yL != remL) rem0 = rem0 * base + (rem[1] || 0);
            n = mathfloor(rem0 / yc0);
            if (n > 1) {
              if (n >= base) n = base - 1;
              prod = multiply(yc, n, base);
              prodL = prod.length;
              remL = rem.length;
              while (compare2(prod, rem, prodL, remL) == 1) {
                n--;
                subtract(prod, yL < prodL ? yz : yc, prodL, base);
                prodL = prod.length;
                cmp = 1;
              }
            } else {
              if (n == 0) {
                cmp = n = 1;
              }
              prod = yc.slice();
              prodL = prod.length;
            }
            if (prodL < remL) prod = [0].concat(prod);
            subtract(rem, prod, remL, base);
            remL = rem.length;
            if (cmp == -1) {
              while (compare2(yc, rem, yL, remL) < 1) {
                n++;
                subtract(rem, yL < remL ? yz : yc, remL, base);
                remL = rem.length;
              }
            }
          } else if (cmp === 0) {
            n++;
            rem = [0];
          }
          qc[i++] = n;
          if (rem[0]) {
            rem[remL++] = xc[xi] || 0;
          } else {
            rem = [xc[xi]];
            remL = 1;
          }
        } while ((xi++ < xL || rem[0] != null) && s--);
        more = rem[0] != null;
        if (!qc[0]) qc.splice(0, 1);
      }
      if (base == BASE) {
        for (i = 1, s = qc[0]; s >= 10; s /= 10, i++) ;
        round(q, dp + (q.e = i + e * LOG_BASE - 1) + 1, rm, more);
      } else {
        q.e = e;
        q.r = +more;
      }
      return q;
    };
  }();
  function format(n, i, rm, id) {
    var c0, e, ne, len, str;
    if (rm == null) rm = ROUNDING_MODE;
    else intCheck(rm, 0, 8);
    if (!n.c) return n.toString();
    c0 = n.c[0];
    ne = n.e;
    if (i == null) {
      str = coeffToString(n.c);
      str = id == 1 || id == 2 && (ne <= TO_EXP_NEG || ne >= TO_EXP_POS) ? toExponential(str, ne) : toFixedPoint(str, ne, "0");
    } else {
      n = round(new BigNumber5(n), i, rm);
      e = n.e;
      str = coeffToString(n.c);
      len = str.length;
      if (id == 1 || id == 2 && (i <= e || e <= TO_EXP_NEG)) {
        for (; len < i; str += "0", len++) ;
        str = toExponential(str, e);
      } else {
        i -= ne + (id === 2 && e > ne);
        str = toFixedPoint(str, e, "0");
        if (e + 1 > len) {
          if (--i > 0) for (str += "."; i--; str += "0") ;
        } else {
          i += e - len;
          if (i > 0) {
            if (e + 1 == len) str += ".";
            for (; i--; str += "0") ;
          }
        }
      }
    }
    return n.s < 0 && c0 ? "-" + str : str;
  }
  function maxOrMin(args, n) {
    var k, y, i = 1, x = new BigNumber5(args[0]);
    for (; i < args.length; i++) {
      y = new BigNumber5(args[i]);
      if (!y.s || (k = compare(x, y)) === n || k === 0 && x.s === n) {
        x = y;
      }
    }
    return x;
  }
  function normalise(n, c, e) {
    var i = 1, j = c.length;
    for (; !c[--j]; c.pop()) ;
    for (j = c[0]; j >= 10; j /= 10, i++) ;
    if ((e = i + e * LOG_BASE - 1) > MAX_EXP) {
      n.c = n.e = null;
    } else if (e < MIN_EXP) {
      n.c = [n.e = 0];
    } else {
      n.e = e;
      n.c = c;
    }
    return n;
  }
  parseNumeric = /* @__PURE__ */ function() {
    var basePrefix = /^(-?)0([xbo])(?=\w[\w.]*$)/i, dotAfter = /^([^.]+)\.$/, dotBefore = /^\.([^.]+)$/, isInfinityOrNaN = /^-?(Infinity|NaN)$/, whitespaceOrPlus = /^\s*\+(?=[\w.])|^\s+|\s+$/g;
    return function(x, str, isNum, b) {
      var base, s = isNum ? str : str.replace(whitespaceOrPlus, "");
      if (isInfinityOrNaN.test(s)) {
        x.s = isNaN(s) ? null : s < 0 ? -1 : 1;
      } else {
        if (!isNum) {
          s = s.replace(basePrefix, function(m, p1, p2) {
            base = (p2 = p2.toLowerCase()) == "x" ? 16 : p2 == "b" ? 2 : 8;
            return !b || b == base ? p1 : m;
          });
          if (b) {
            base = b;
            s = s.replace(dotAfter, "$1").replace(dotBefore, "0.$1");
          }
          if (str != s) return new BigNumber5(s, base);
        }
        if (BigNumber5.DEBUG) {
          throw Error(bignumberError + "Not a" + (b ? " base " + b : "") + " number: " + str);
        }
        x.s = null;
      }
      x.c = x.e = null;
    };
  }();
  function round(x, sd, rm, r) {
    var d, i, j, k, n, ni, rd, xc = x.c, pows10 = POWS_TEN;
    if (xc) {
      out: {
        for (d = 1, k = xc[0]; k >= 10; k /= 10, d++) ;
        i = sd - d;
        if (i < 0) {
          i += LOG_BASE;
          j = sd;
          n = xc[ni = 0];
          rd = mathfloor(n / pows10[d - j - 1] % 10);
        } else {
          ni = mathceil((i + 1) / LOG_BASE);
          if (ni >= xc.length) {
            if (r) {
              for (; xc.length <= ni; xc.push(0)) ;
              n = rd = 0;
              d = 1;
              i %= LOG_BASE;
              j = i - LOG_BASE + 1;
            } else {
              break out;
            }
          } else {
            n = k = xc[ni];
            for (d = 1; k >= 10; k /= 10, d++) ;
            i %= LOG_BASE;
            j = i - LOG_BASE + d;
            rd = j < 0 ? 0 : mathfloor(n / pows10[d - j - 1] % 10);
          }
        }
        r = r || sd < 0 || // Are there any non-zero digits after the rounding digit?
        // The expression  n % pows10[d - j - 1]  returns all digits of n to the right
        // of the digit at j, e.g. if n is 908714 and j is 2, the expression gives 714.
        xc[ni + 1] != null || (j < 0 ? n : n % pows10[d - j - 1]);
        r = rm < 4 ? (rd || r) && (rm == 0 || rm == (x.s < 0 ? 3 : 2)) : rd > 5 || rd == 5 && (rm == 4 || r || rm == 6 && // Check whether the digit to the left of the rounding digit is odd.
        (i > 0 ? j > 0 ? n / pows10[d - j] : 0 : xc[ni - 1]) % 10 & 1 || rm == (x.s < 0 ? 8 : 7));
        if (sd < 1 || !xc[0]) {
          xc.length = 0;
          if (r) {
            sd -= x.e + 1;
            xc[0] = pows10[(LOG_BASE - sd % LOG_BASE) % LOG_BASE];
            x.e = -sd || 0;
          } else {
            xc[0] = x.e = 0;
          }
          return x;
        }
        if (i == 0) {
          xc.length = ni;
          k = 1;
          ni--;
        } else {
          xc.length = ni + 1;
          k = pows10[LOG_BASE - i];
          xc[ni] = j > 0 ? mathfloor(n / pows10[d - j] % pows10[j]) * k : 0;
        }
        if (r) {
          for (; ; ) {
            if (ni == 0) {
              for (i = 1, j = xc[0]; j >= 10; j /= 10, i++) ;
              j = xc[0] += k;
              for (k = 1; j >= 10; j /= 10, k++) ;
              if (i != k) {
                x.e++;
                if (xc[0] == BASE) xc[0] = 1;
              }
              break;
            } else {
              xc[ni] += k;
              if (xc[ni] != BASE) break;
              xc[ni--] = 0;
              k = 1;
            }
          }
        }
        for (i = xc.length; xc[--i] === 0; xc.pop()) ;
      }
      if (x.e > MAX_EXP) {
        x.c = x.e = null;
      } else if (x.e < MIN_EXP) {
        x.c = [x.e = 0];
      }
    }
    return x;
  }
  function valueOf(n) {
    var str, e = n.e;
    if (e === null) return n.toString();
    str = coeffToString(n.c);
    str = e <= TO_EXP_NEG || e >= TO_EXP_POS ? toExponential(str, e) : toFixedPoint(str, e, "0");
    return n.s < 0 ? "-" + str : str;
  }
  P.absoluteValue = P.abs = function() {
    var x = new BigNumber5(this);
    if (x.s < 0) x.s = 1;
    return x;
  };
  P.comparedTo = function(y, b) {
    return compare(this, new BigNumber5(y, b));
  };
  P.decimalPlaces = P.dp = function(dp, rm) {
    var c, n, v, x = this;
    if (dp != null) {
      intCheck(dp, 0, MAX);
      if (rm == null) rm = ROUNDING_MODE;
      else intCheck(rm, 0, 8);
      return round(new BigNumber5(x), dp + x.e + 1, rm);
    }
    if (!(c = x.c)) return null;
    n = ((v = c.length - 1) - bitFloor(this.e / LOG_BASE)) * LOG_BASE;
    if (v = c[v]) for (; v % 10 == 0; v /= 10, n--) ;
    if (n < 0) n = 0;
    return n;
  };
  P.dividedBy = P.div = function(y, b) {
    return div(this, new BigNumber5(y, b), DECIMAL_PLACES, ROUNDING_MODE);
  };
  P.dividedToIntegerBy = P.idiv = function(y, b) {
    return div(this, new BigNumber5(y, b), 0, 1);
  };
  P.exponentiatedBy = P.pow = function(n, m) {
    var half, isModExp, i, k, more, nIsBig, nIsNeg, nIsOdd, y, x = this;
    n = new BigNumber5(n);
    if (n.c && !n.isInteger()) {
      throw Error(bignumberError + "Exponent not an integer: " + valueOf(n));
    }
    if (m != null) m = new BigNumber5(m);
    nIsBig = n.e > 14;
    if (!x.c || !x.c[0] || x.c[0] == 1 && !x.e && x.c.length == 1 || !n.c || !n.c[0]) {
      y = new BigNumber5(Math.pow(+valueOf(x), nIsBig ? n.s * (2 - isOdd(n)) : +valueOf(n)));
      return m ? y.mod(m) : y;
    }
    nIsNeg = n.s < 0;
    if (m) {
      if (m.c ? !m.c[0] : !m.s) return new BigNumber5(NaN);
      isModExp = !nIsNeg && x.isInteger() && m.isInteger();
      if (isModExp) x = x.mod(m);
    } else if (n.e > 9 && (x.e > 0 || x.e < -1 || (x.e == 0 ? x.c[0] > 1 || nIsBig && x.c[1] >= 24e7 : x.c[0] < 8e13 || nIsBig && x.c[0] <= 9999975e7))) {
      k = x.s < 0 && isOdd(n) ? -0 : 0;
      if (x.e > -1) k = 1 / k;
      return new BigNumber5(nIsNeg ? 1 / k : k);
    } else if (POW_PRECISION) {
      k = mathceil(POW_PRECISION / LOG_BASE + 2);
    }
    if (nIsBig) {
      half = new BigNumber5(0.5);
      if (nIsNeg) n.s = 1;
      nIsOdd = isOdd(n);
    } else {
      i = Math.abs(+valueOf(n));
      nIsOdd = i % 2;
    }
    y = new BigNumber5(ONE);
    for (; ; ) {
      if (nIsOdd) {
        y = y.times(x);
        if (!y.c) break;
        if (k) {
          if (y.c.length > k) y.c.length = k;
        } else if (isModExp) {
          y = y.mod(m);
        }
      }
      if (i) {
        i = mathfloor(i / 2);
        if (i === 0) break;
        nIsOdd = i % 2;
      } else {
        n = n.times(half);
        round(n, n.e + 1, 1);
        if (n.e > 14) {
          nIsOdd = isOdd(n);
        } else {
          i = +valueOf(n);
          if (i === 0) break;
          nIsOdd = i % 2;
        }
      }
      x = x.times(x);
      if (k) {
        if (x.c && x.c.length > k) x.c.length = k;
      } else if (isModExp) {
        x = x.mod(m);
      }
    }
    if (isModExp) return y;
    if (nIsNeg) y = ONE.div(y);
    return m ? y.mod(m) : k ? round(y, POW_PRECISION, ROUNDING_MODE, more) : y;
  };
  P.integerValue = function(rm) {
    var n = new BigNumber5(this);
    if (rm == null) rm = ROUNDING_MODE;
    else intCheck(rm, 0, 8);
    return round(n, n.e + 1, rm);
  };
  P.isEqualTo = P.eq = function(y, b) {
    return compare(this, new BigNumber5(y, b)) === 0;
  };
  P.isFinite = function() {
    return !!this.c;
  };
  P.isGreaterThan = P.gt = function(y, b) {
    return compare(this, new BigNumber5(y, b)) > 0;
  };
  P.isGreaterThanOrEqualTo = P.gte = function(y, b) {
    return (b = compare(this, new BigNumber5(y, b))) === 1 || b === 0;
  };
  P.isInteger = function() {
    return !!this.c && bitFloor(this.e / LOG_BASE) > this.c.length - 2;
  };
  P.isLessThan = P.lt = function(y, b) {
    return compare(this, new BigNumber5(y, b)) < 0;
  };
  P.isLessThanOrEqualTo = P.lte = function(y, b) {
    return (b = compare(this, new BigNumber5(y, b))) === -1 || b === 0;
  };
  P.isNaN = function() {
    return !this.s;
  };
  P.isNegative = function() {
    return this.s < 0;
  };
  P.isPositive = function() {
    return this.s > 0;
  };
  P.isZero = function() {
    return !!this.c && this.c[0] == 0;
  };
  P.minus = function(y, b) {
    var i, j, t, xLTy, x = this, a = x.s;
    y = new BigNumber5(y, b);
    b = y.s;
    if (!a || !b) return new BigNumber5(NaN);
    if (a != b) {
      y.s = -b;
      return x.plus(y);
    }
    var xe = x.e / LOG_BASE, ye = y.e / LOG_BASE, xc = x.c, yc = y.c;
    if (!xe || !ye) {
      if (!xc || !yc) return xc ? (y.s = -b, y) : new BigNumber5(yc ? x : NaN);
      if (!xc[0] || !yc[0]) {
        return yc[0] ? (y.s = -b, y) : new BigNumber5(xc[0] ? x : (
          // IEEE 754 (2008) 6.3: n - n = -0 when rounding to -Infinity
          ROUNDING_MODE == 3 ? -0 : 0
        ));
      }
    }
    xe = bitFloor(xe);
    ye = bitFloor(ye);
    xc = xc.slice();
    if (a = xe - ye) {
      if (xLTy = a < 0) {
        a = -a;
        t = xc;
      } else {
        ye = xe;
        t = yc;
      }
      t.reverse();
      for (b = a; b--; t.push(0)) ;
      t.reverse();
    } else {
      j = (xLTy = (a = xc.length) < (b = yc.length)) ? a : b;
      for (a = b = 0; b < j; b++) {
        if (xc[b] != yc[b]) {
          xLTy = xc[b] < yc[b];
          break;
        }
      }
    }
    if (xLTy) {
      t = xc;
      xc = yc;
      yc = t;
      y.s = -y.s;
    }
    b = (j = yc.length) - (i = xc.length);
    if (b > 0) for (; b--; xc[i++] = 0) ;
    b = BASE - 1;
    for (; j > a; ) {
      if (xc[--j] < yc[j]) {
        for (i = j; i && !xc[--i]; xc[i] = b) ;
        --xc[i];
        xc[j] += BASE;
      }
      xc[j] -= yc[j];
    }
    for (; xc[0] == 0; xc.splice(0, 1), --ye) ;
    if (!xc[0]) {
      y.s = ROUNDING_MODE == 3 ? -1 : 1;
      y.c = [y.e = 0];
      return y;
    }
    return normalise(y, xc, ye);
  };
  P.modulo = P.mod = function(y, b) {
    var q, s, x = this;
    y = new BigNumber5(y, b);
    if (!x.c || !y.s || y.c && !y.c[0]) {
      return new BigNumber5(NaN);
    } else if (!y.c || x.c && !x.c[0]) {
      return new BigNumber5(x);
    }
    if (MODULO_MODE == 9) {
      s = y.s;
      y.s = 1;
      q = div(x, y, 0, 3);
      y.s = s;
      q.s *= s;
    } else {
      q = div(x, y, 0, MODULO_MODE);
    }
    y = x.minus(q.times(y));
    if (!y.c[0] && MODULO_MODE == 1) y.s = x.s;
    return y;
  };
  P.multipliedBy = P.times = function(y, b) {
    var c, e, i, j, k, m, xcL, xlo, xhi, ycL, ylo, yhi, zc, base, sqrtBase, x = this, xc = x.c, yc = (y = new BigNumber5(y, b)).c;
    if (!xc || !yc || !xc[0] || !yc[0]) {
      if (!x.s || !y.s || xc && !xc[0] && !yc || yc && !yc[0] && !xc) {
        y.c = y.e = y.s = null;
      } else {
        y.s *= x.s;
        if (!xc || !yc) {
          y.c = y.e = null;
        } else {
          y.c = [0];
          y.e = 0;
        }
      }
      return y;
    }
    e = bitFloor(x.e / LOG_BASE) + bitFloor(y.e / LOG_BASE);
    y.s *= x.s;
    xcL = xc.length;
    ycL = yc.length;
    if (xcL < ycL) {
      zc = xc;
      xc = yc;
      yc = zc;
      i = xcL;
      xcL = ycL;
      ycL = i;
    }
    for (i = xcL + ycL, zc = []; i--; zc.push(0)) ;
    base = BASE;
    sqrtBase = SQRT_BASE;
    for (i = ycL; --i >= 0; ) {
      c = 0;
      ylo = yc[i] % sqrtBase;
      yhi = yc[i] / sqrtBase | 0;
      for (k = xcL, j = i + k; j > i; ) {
        xlo = xc[--k] % sqrtBase;
        xhi = xc[k] / sqrtBase | 0;
        m = yhi * xlo + xhi * ylo;
        xlo = ylo * xlo + m % sqrtBase * sqrtBase + zc[j] + c;
        c = (xlo / base | 0) + (m / sqrtBase | 0) + yhi * xhi;
        zc[j--] = xlo % base;
      }
      zc[j] = c;
    }
    if (c) {
      ++e;
    } else {
      zc.splice(0, 1);
    }
    return normalise(y, zc, e);
  };
  P.negated = function() {
    var x = new BigNumber5(this);
    x.s = -x.s || null;
    return x;
  };
  P.plus = function(y, b) {
    var t, x = this, a = x.s;
    y = new BigNumber5(y, b);
    b = y.s;
    if (!a || !b) return new BigNumber5(NaN);
    if (a != b) {
      y.s = -b;
      return x.minus(y);
    }
    var xe = x.e / LOG_BASE, ye = y.e / LOG_BASE, xc = x.c, yc = y.c;
    if (!xe || !ye) {
      if (!xc || !yc) return new BigNumber5(a / 0);
      if (!xc[0] || !yc[0]) return yc[0] ? y : new BigNumber5(xc[0] ? x : a * 0);
    }
    xe = bitFloor(xe);
    ye = bitFloor(ye);
    xc = xc.slice();
    if (a = xe - ye) {
      if (a > 0) {
        ye = xe;
        t = yc;
      } else {
        a = -a;
        t = xc;
      }
      t.reverse();
      for (; a--; t.push(0)) ;
      t.reverse();
    }
    a = xc.length;
    b = yc.length;
    if (a - b < 0) {
      t = yc;
      yc = xc;
      xc = t;
      b = a;
    }
    for (a = 0; b; ) {
      a = (xc[--b] = xc[b] + yc[b] + a) / BASE | 0;
      xc[b] = BASE === xc[b] ? 0 : xc[b] % BASE;
    }
    if (a) {
      xc = [a].concat(xc);
      ++ye;
    }
    return normalise(y, xc, ye);
  };
  P.precision = P.sd = function(sd, rm) {
    var c, n, v, x = this;
    if (sd != null && sd !== !!sd) {
      intCheck(sd, 1, MAX);
      if (rm == null) rm = ROUNDING_MODE;
      else intCheck(rm, 0, 8);
      return round(new BigNumber5(x), sd, rm);
    }
    if (!(c = x.c)) return null;
    v = c.length - 1;
    n = v * LOG_BASE + 1;
    if (v = c[v]) {
      for (; v % 10 == 0; v /= 10, n--) ;
      for (v = c[0]; v >= 10; v /= 10, n++) ;
    }
    if (sd && x.e + 1 > n) n = x.e + 1;
    return n;
  };
  P.shiftedBy = function(k) {
    intCheck(k, -MAX_SAFE_INTEGER, MAX_SAFE_INTEGER);
    return this.times("1e" + k);
  };
  P.squareRoot = P.sqrt = function() {
    var m, n, r, rep, t, x = this, c = x.c, s = x.s, e = x.e, dp = DECIMAL_PLACES + 4, half = new BigNumber5("0.5");
    if (s !== 1 || !c || !c[0]) {
      return new BigNumber5(!s || s < 0 && (!c || c[0]) ? NaN : c ? x : 1 / 0);
    }
    s = Math.sqrt(+valueOf(x));
    if (s == 0 || s == 1 / 0) {
      n = coeffToString(c);
      if ((n.length + e) % 2 == 0) n += "0";
      s = Math.sqrt(+n);
      e = bitFloor((e + 1) / 2) - (e < 0 || e % 2);
      if (s == 1 / 0) {
        n = "5e" + e;
      } else {
        n = s.toExponential();
        n = n.slice(0, n.indexOf("e") + 1) + e;
      }
      r = new BigNumber5(n);
    } else {
      r = new BigNumber5(s + "");
    }
    if (r.c[0]) {
      e = r.e;
      s = e + dp;
      if (s < 3) s = 0;
      for (; ; ) {
        t = r;
        r = half.times(t.plus(div(x, t, dp, 1)));
        if (coeffToString(t.c).slice(0, s) === (n = coeffToString(r.c)).slice(0, s)) {
          if (r.e < e) --s;
          n = n.slice(s - 3, s + 1);
          if (n == "9999" || !rep && n == "4999") {
            if (!rep) {
              round(t, t.e + DECIMAL_PLACES + 2, 0);
              if (t.times(t).eq(x)) {
                r = t;
                break;
              }
            }
            dp += 4;
            s += 4;
            rep = 1;
          } else {
            if (!+n || !+n.slice(1) && n.charAt(0) == "5") {
              round(r, r.e + DECIMAL_PLACES + 2, 1);
              m = !r.times(r).eq(x);
            }
            break;
          }
        }
      }
    }
    return round(r, r.e + DECIMAL_PLACES + 1, ROUNDING_MODE, m);
  };
  P.toExponential = function(dp, rm) {
    if (dp != null) {
      intCheck(dp, 0, MAX);
      dp++;
    }
    return format(this, dp, rm, 1);
  };
  P.toFixed = function(dp, rm) {
    if (dp != null) {
      intCheck(dp, 0, MAX);
      dp = dp + this.e + 1;
    }
    return format(this, dp, rm);
  };
  P.toFormat = function(dp, rm, format2) {
    var str, x = this;
    if (format2 == null) {
      if (dp != null && rm && typeof rm == "object") {
        format2 = rm;
        rm = null;
      } else if (dp && typeof dp == "object") {
        format2 = dp;
        dp = rm = null;
      } else {
        format2 = FORMAT;
      }
    } else if (typeof format2 != "object") {
      throw Error(bignumberError + "Argument not an object: " + format2);
    }
    str = x.toFixed(dp, rm);
    if (x.c) {
      var i, arr = str.split("."), g1 = +format2.groupSize, g2 = +format2.secondaryGroupSize, groupSeparator = format2.groupSeparator || "", intPart = arr[0], fractionPart = arr[1], isNeg = x.s < 0, intDigits = isNeg ? intPart.slice(1) : intPart, len = intDigits.length;
      if (g2) {
        i = g1;
        g1 = g2;
        g2 = i;
        len -= i;
      }
      if (g1 > 0 && len > 0) {
        i = len % g1 || g1;
        intPart = intDigits.substr(0, i);
        for (; i < len; i += g1) intPart += groupSeparator + intDigits.substr(i, g1);
        if (g2 > 0) intPart += groupSeparator + intDigits.slice(i);
        if (isNeg) intPart = "-" + intPart;
      }
      str = fractionPart ? intPart + (format2.decimalSeparator || "") + ((g2 = +format2.fractionGroupSize) ? fractionPart.replace(
        new RegExp("\\d{" + g2 + "}\\B", "g"),
        "$&" + (format2.fractionGroupSeparator || "")
      ) : fractionPart) : intPart;
    }
    return (format2.prefix || "") + str + (format2.suffix || "");
  };
  P.toFraction = function(md) {
    var d, d0, d1, d2, e, exp, n, n0, n1, q, r, s, x = this, xc = x.c;
    if (md != null) {
      n = new BigNumber5(md);
      if (!n.isInteger() && (n.c || n.s !== 1) || n.lt(ONE)) {
        throw Error(bignumberError + "Argument " + (n.isInteger() ? "out of range: " : "not an integer: ") + valueOf(n));
      }
    }
    if (!xc) return new BigNumber5(x);
    d = new BigNumber5(ONE);
    n1 = d0 = new BigNumber5(ONE);
    d1 = n0 = new BigNumber5(ONE);
    s = coeffToString(xc);
    e = d.e = s.length - x.e - 1;
    d.c[0] = POWS_TEN[(exp = e % LOG_BASE) < 0 ? LOG_BASE + exp : exp];
    md = !md || n.comparedTo(d) > 0 ? e > 0 ? d : n1 : n;
    exp = MAX_EXP;
    MAX_EXP = 1 / 0;
    n = new BigNumber5(s);
    n0.c[0] = 0;
    for (; ; ) {
      q = div(n, d, 0, 1);
      d2 = d0.plus(q.times(d1));
      if (d2.comparedTo(md) == 1) break;
      d0 = d1;
      d1 = d2;
      n1 = n0.plus(q.times(d2 = n1));
      n0 = d2;
      d = n.minus(q.times(d2 = d));
      n = d2;
    }
    d2 = div(md.minus(d0), d1, 0, 1);
    n0 = n0.plus(d2.times(n1));
    d0 = d0.plus(d2.times(d1));
    n0.s = n1.s = x.s;
    e = e * 2;
    r = div(n1, d1, e, ROUNDING_MODE).minus(x).abs().comparedTo(
      div(n0, d0, e, ROUNDING_MODE).minus(x).abs()
    ) < 1 ? [n1, d1] : [n0, d0];
    MAX_EXP = exp;
    return r;
  };
  P.toNumber = function() {
    return +valueOf(this);
  };
  P.toPrecision = function(sd, rm) {
    if (sd != null) intCheck(sd, 1, MAX);
    return format(this, sd, rm, 2);
  };
  P.toString = function(b) {
    var str, n = this, s = n.s, e = n.e;
    if (e === null) {
      if (s) {
        str = "Infinity";
        if (s < 0) str = "-" + str;
      } else {
        str = "NaN";
      }
    } else {
      if (b == null) {
        str = e <= TO_EXP_NEG || e >= TO_EXP_POS ? toExponential(coeffToString(n.c), e) : toFixedPoint(coeffToString(n.c), e, "0");
      } else if (b === 10 && alphabetHasNormalDecimalDigits) {
        n = round(new BigNumber5(n), DECIMAL_PLACES + e + 1, ROUNDING_MODE);
        str = toFixedPoint(coeffToString(n.c), n.e, "0");
      } else {
        intCheck(b, 2, ALPHABET.length, "Base");
        str = convertBase(toFixedPoint(coeffToString(n.c), e, "0"), 10, b, s, true);
      }
      if (s < 0 && n.c[0]) str = "-" + str;
    }
    return str;
  };
  P.valueOf = P.toJSON = function() {
    return valueOf(this);
  };
  P._isBigNumber = true;
  P[Symbol.toStringTag] = "BigNumber";
  P[Symbol.for("nodejs.util.inspect.custom")] = P.valueOf;
  if (configObject != null) BigNumber5.set(configObject);
  return BigNumber5;
}
function bitFloor(n) {
  var i = n | 0;
  return n > 0 || n === i ? i : i - 1;
}
function coeffToString(a) {
  var s, z, i = 1, j = a.length, r = a[0] + "";
  for (; i < j; ) {
    s = a[i++] + "";
    z = LOG_BASE - s.length;
    for (; z--; s = "0" + s) ;
    r += s;
  }
  for (j = r.length; r.charCodeAt(--j) === 48; ) ;
  return r.slice(0, j + 1 || 1);
}
function compare(x, y) {
  var a, b, xc = x.c, yc = y.c, i = x.s, j = y.s, k = x.e, l = y.e;
  if (!i || !j) return null;
  a = xc && !xc[0];
  b = yc && !yc[0];
  if (a || b) return a ? b ? 0 : -j : i;
  if (i != j) return i;
  a = i < 0;
  b = k == l;
  if (!xc || !yc) return b ? 0 : !xc ^ a ? 1 : -1;
  if (!b) return k > l ^ a ? 1 : -1;
  j = (k = xc.length) < (l = yc.length) ? k : l;
  for (i = 0; i < j; i++) if (xc[i] != yc[i]) return xc[i] > yc[i] ^ a ? 1 : -1;
  return k == l ? 0 : k > l ^ a ? 1 : -1;
}
function intCheck(n, min, max, name) {
  if (n < min || n > max || n !== mathfloor(n)) {
    throw Error(bignumberError + (name || "Argument") + (typeof n == "number" ? n < min || n > max ? " out of range: " : " not an integer: " : " not a primitive number: ") + String(n));
  }
}
function isOdd(n) {
  var k = n.c.length - 1;
  return bitFloor(n.e / LOG_BASE) == k && n.c[k] % 2 != 0;
}
function toExponential(str, e) {
  return (str.length > 1 ? str.charAt(0) + "." + str.slice(1) : str) + (e < 0 ? "e" : "e+") + e;
}
function toFixedPoint(str, e, z) {
  var len, zs;
  if (e < 0) {
    for (zs = z + "."; ++e; zs += z) ;
    str = zs + str;
  } else {
    len = str.length;
    if (++e > len) {
      for (zs = z, e -= len; --e; zs += z) ;
      str += zs;
    } else if (e < len) {
      str = str.slice(0, e) + "." + str.slice(e);
    }
  }
  return str;
}
var BigNumber2 = clone();
var bignumber_default = BigNumber2;

// test/shared/utilities.ts
var import_ethers2 = require("ethers");
var MaxUint128 = import_ethers2.BigNumber.from(2).pow(128).sub(1);
var getMinTick = (tickSpacing) => Math.ceil(-887272 / tickSpacing) * tickSpacing;
var getMaxTick = (tickSpacing) => Math.floor(887272 / tickSpacing) * tickSpacing;
var getMaxLiquidityPerTick = (tickSpacing) => import_ethers2.BigNumber.from(2).pow(128).sub(1).div((getMaxTick(tickSpacing) - getMinTick(tickSpacing)) / tickSpacing + 1);
var MIN_SQRT_RATIO = import_ethers2.BigNumber.from("4295128739");
var MAX_SQRT_RATIO = import_ethers2.BigNumber.from("1461446703485210103287273052203988822378723970342");
var TICK_SPACINGS = {
  [500 /* LOW */]: 10,
  [3e3 /* MEDIUM */]: 60,
  [1e4 /* HIGH */]: 200
};
function expandTo18Decimals(n) {
  return import_ethers2.BigNumber.from(n).mul(import_ethers2.BigNumber.from(10).pow(18));
}
bignumber_default.config({ EXPONENTIAL_AT: 999999, DECIMAL_PLACES: 40 });
function encodePriceSqrt(reserve1, reserve0) {
  return import_ethers2.BigNumber.from(
    new bignumber_default(reserve1.toString()).div(reserve0.toString()).sqrt().multipliedBy(new bignumber_default(2).pow(96)).integerValue(3).toString()
  );
}
function getPositionKey(address, lowerTick, upperTick) {
  return import_ethers2.utils.keccak256(import_ethers2.utils.solidityPack(["address", "int24", "int24"], [address, lowerTick, upperTick]));
}
function createPoolFunctions({
  swapTarget,
  token0,
  token1,
  pool
}) {
  async function swapToSqrtPrice(inputToken, targetPrice, to) {
    const method = inputToken === token0 ? swapTarget.swapToLowerSqrtPrice : swapTarget.swapToHigherSqrtPrice;
    await inputToken.approve(swapTarget.address, import_ethers2.constants.MaxUint256);
    const toAddress = typeof to === "string" ? to : to.address;
    return method(pool.address, targetPrice, toAddress);
  }
  async function swap(inputToken, [amountIn, amountOut], to, sqrtPriceLimitX96) {
    const exactInput = amountOut === 0;
    const method = inputToken === token0 ? exactInput ? swapTarget.swapExact0For1 : swapTarget.swap0ForExact1 : exactInput ? swapTarget.swapExact1For0 : swapTarget.swap1ForExact0;
    if (typeof sqrtPriceLimitX96 === "undefined") {
      if (inputToken === token0) {
        sqrtPriceLimitX96 = MIN_SQRT_RATIO.add(1);
      } else {
        sqrtPriceLimitX96 = MAX_SQRT_RATIO.sub(1);
      }
    }
    await inputToken.approve(swapTarget.address, import_ethers2.constants.MaxUint256);
    const toAddress = typeof to === "string" ? to : to.address;
    return method(pool.address, exactInput ? amountIn : amountOut, toAddress, sqrtPriceLimitX96);
  }
  const swapToLowerPrice = (sqrtPriceX96, to) => {
    return swapToSqrtPrice(token0, sqrtPriceX96, to);
  };
  const swapToHigherPrice = (sqrtPriceX96, to) => {
    return swapToSqrtPrice(token1, sqrtPriceX96, to);
  };
  const swapExact0For1 = (amount, to, sqrtPriceLimitX96) => {
    return swap(token0, [amount, 0], to, sqrtPriceLimitX96);
  };
  const swap0ForExact1 = (amount, to, sqrtPriceLimitX96) => {
    return swap(token0, [0, amount], to, sqrtPriceLimitX96);
  };
  const swapExact1For0 = (amount, to, sqrtPriceLimitX96) => {
    return swap(token1, [amount, 0], to, sqrtPriceLimitX96);
  };
  const swap1ForExact0 = (amount, to, sqrtPriceLimitX96) => {
    return swap(token1, [0, amount], to, sqrtPriceLimitX96);
  };
  const mint = async (recipient, tickLower, tickUpper, liquidity) => {
    await token0.approve(swapTarget.address, import_ethers2.constants.MaxUint256);
    await token1.approve(swapTarget.address, import_ethers2.constants.MaxUint256);
    return swapTarget.mint(pool.address, recipient, tickLower, tickUpper, liquidity);
  };
  const flash = async (amount0, amount1, to, pay0, pay1) => {
    const fee = await pool.fee();
    if (typeof pay0 === "undefined") {
      pay0 = import_ethers2.BigNumber.from(amount0).mul(fee).add(1e6 - 1).div(1e6).add(amount0);
    }
    if (typeof pay1 === "undefined") {
      pay1 = import_ethers2.BigNumber.from(amount1).mul(fee).add(1e6 - 1).div(1e6).add(amount1);
    }
    return swapTarget.flash(pool.address, typeof to === "string" ? to : to.address, amount0, amount1, pay0, pay1);
  };
  return {
    swapToLowerPrice,
    swapToHigherPrice,
    swapExact0For1,
    swap0ForExact1,
    swapExact1For0,
    swap1ForExact0,
    mint,
    flash
  };
}

// test/UniswapV3Pool.spec.ts
var createFixtureLoader = import_hardhat2.waffle.createFixtureLoader;
describe("UniswapV3Pool", () => {
  let wallet, other;
  let token0;
  let token1;
  let token2;
  let factory;
  let pool;
  let swapTarget;
  let swapToLowerPrice;
  let swapToHigherPrice;
  let swapExact0For1;
  let swap0ForExact1;
  let swapExact1For0;
  let swap1ForExact0;
  let feeAmount;
  let tickSpacing;
  let minTick;
  let maxTick;
  let mint;
  let flash;
  let loadFixture;
  let createPool;
  before("create fixture loader", async () => {
    ;
    [wallet, other] = await import_hardhat2.ethers.getSigners();
    loadFixture = createFixtureLoader([wallet, other]);
  });
  beforeEach("deploy fixture", async () => {
    ;
    ({ token0, token1, token2, factory, createPool, swapTargetCallee: swapTarget } = await loadFixture(poolFixture));
    const oldCreatePool = createPool;
    createPool = async (_feeAmount, _tickSpacing) => {
      const pool2 = await oldCreatePool(_feeAmount, _tickSpacing);
      ({
        swapToLowerPrice,
        swapToHigherPrice,
        swapExact0For1,
        swap0ForExact1,
        swapExact1For0,
        swap1ForExact0,
        mint,
        flash
      } = createPoolFunctions({
        token0,
        token1,
        swapTarget,
        pool: pool2
      }));
      minTick = getMinTick(_tickSpacing);
      maxTick = getMaxTick(_tickSpacing);
      feeAmount = _feeAmount;
      tickSpacing = _tickSpacing;
      return pool2;
    };
    pool = await createPool(3e3 /* MEDIUM */, TICK_SPACINGS[3e3 /* MEDIUM */]);
  });
  it("constructor initializes immutables", async () => {
    (0, import_chai.expect)(await pool.factory()).to.eq(factory.address);
    (0, import_chai.expect)(await pool.token0()).to.eq(token0.address);
    (0, import_chai.expect)(await pool.token1()).to.eq(token1.address);
    (0, import_chai.expect)(await pool.maxLiquidityPerTick()).to.eq(getMaxLiquidityPerTick(tickSpacing));
  });
  describe("#initialize", () => {
    it("fails if already initialized", async () => {
      await pool.initialize(encodePriceSqrt(1, 1));
      await (0, import_chai.expect)(pool.initialize(encodePriceSqrt(1, 1))).to.be.reverted;
    });
    it("fails if starting price is too low", async () => {
      await (0, import_chai.expect)(pool.initialize(1)).to.be.revertedWith("R");
      await (0, import_chai.expect)(pool.initialize(MIN_SQRT_RATIO.sub(1))).to.be.revertedWith("R");
    });
    it("fails if starting price is too high", async () => {
      await (0, import_chai.expect)(pool.initialize(MAX_SQRT_RATIO)).to.be.revertedWith("R");
      await (0, import_chai.expect)(pool.initialize(import_ethers3.BigNumber.from(2).pow(160).sub(1))).to.be.revertedWith("R");
    });
    it("can be initialized at MIN_SQRT_RATIO", async () => {
      await pool.initialize(MIN_SQRT_RATIO);
      (0, import_chai.expect)((await pool.slot0()).tick).to.eq(getMinTick(1));
    });
    it("can be initialized at MAX_SQRT_RATIO - 1", async () => {
      await pool.initialize(MAX_SQRT_RATIO.sub(1));
      (0, import_chai.expect)((await pool.slot0()).tick).to.eq(getMaxTick(1) - 1);
    });
    it("sets initial variables", async () => {
      const price = encodePriceSqrt(1, 2);
      await pool.initialize(price);
      const { sqrtPriceX96, observationIndex } = await pool.slot0();
      (0, import_chai.expect)(sqrtPriceX96).to.eq(price);
      (0, import_chai.expect)(observationIndex).to.eq(0);
      (0, import_chai.expect)((await pool.slot0()).tick).to.eq(-6932);
    });
    it("initializes the first observations slot", async () => {
      await pool.initialize(encodePriceSqrt(1, 1));
      checkObservationEquals(await pool.observations(0), {
        secondsPerLiquidityCumulativeX128: 0,
        initialized: true,
        blockTimestamp: TEST_POOL_START_TIME,
        tickCumulative: 0
      });
    });
    it("emits a Initialized event with the input tick", async () => {
      const sqrtPriceX96 = encodePriceSqrt(1, 2);
      await (0, import_chai.expect)(pool.initialize(sqrtPriceX96)).to.emit(pool, "Initialize").withArgs(sqrtPriceX96, -6932);
    });
  });
  describe("#increaseObservationCardinalityNext", () => {
    it("can only be called after initialize", async () => {
      await (0, import_chai.expect)(pool.increaseObservationCardinalityNext(2)).to.be.revertedWith("LOK");
    });
    it("emits an event including both old and new", async () => {
      await pool.initialize(encodePriceSqrt(1, 1));
      await (0, import_chai.expect)(pool.increaseObservationCardinalityNext(2)).to.emit(pool, "IncreaseObservationCardinalityNext").withArgs(1, 2);
    });
    it("does not emit an event for no op call", async () => {
      await pool.initialize(encodePriceSqrt(1, 1));
      await pool.increaseObservationCardinalityNext(3);
      await (0, import_chai.expect)(pool.increaseObservationCardinalityNext(2)).to.not.emit(pool, "IncreaseObservationCardinalityNext");
    });
    it("does not change cardinality next if less than current", async () => {
      await pool.initialize(encodePriceSqrt(1, 1));
      await pool.increaseObservationCardinalityNext(3);
      await pool.increaseObservationCardinalityNext(2);
      (0, import_chai.expect)((await pool.slot0()).observationCardinalityNext).to.eq(3);
    });
    it("increases cardinality and cardinality next first time", async () => {
      await pool.initialize(encodePriceSqrt(1, 1));
      await pool.increaseObservationCardinalityNext(2);
      const { observationCardinality, observationCardinalityNext } = await pool.slot0();
      (0, import_chai.expect)(observationCardinality).to.eq(1);
      (0, import_chai.expect)(observationCardinalityNext).to.eq(2);
    });
  });
  describe("#mint", () => {
    it("fails if not initialized", async () => {
      await (0, import_chai.expect)(mint(wallet.address, -tickSpacing, tickSpacing, 1)).to.be.revertedWith("LOK");
    });
    describe("after initialization", () => {
      beforeEach("initialize the pool at price of 10:1", async () => {
        await pool.initialize(encodePriceSqrt(1, 10));
        await mint(wallet.address, minTick, maxTick, 3161);
      });
      describe("failure cases", () => {
        it("fails if tickLower greater than tickUpper", async () => {
          await (0, import_chai.expect)(mint(wallet.address, 1, 0, 1)).to.be.reverted;
        });
        it("fails if tickLower less than min tick", async () => {
          await (0, import_chai.expect)(mint(wallet.address, -887273, 0, 1)).to.be.reverted;
        });
        it("fails if tickUpper greater than max tick", async () => {
          await (0, import_chai.expect)(mint(wallet.address, 0, 887273, 1)).to.be.reverted;
        });
        it("fails if amount exceeds the max", async () => {
          const maxLiquidityGross = await pool.maxLiquidityPerTick();
          await (0, import_chai.expect)(mint(wallet.address, minTick + tickSpacing, maxTick - tickSpacing, maxLiquidityGross.add(1))).to.be.reverted;
          await (0, import_chai.expect)(mint(wallet.address, minTick + tickSpacing, maxTick - tickSpacing, maxLiquidityGross)).to.not.be.reverted;
        });
        it("fails if total amount at tick exceeds the max", async () => {
          await mint(wallet.address, minTick + tickSpacing, maxTick - tickSpacing, 1e3);
          const maxLiquidityGross = await pool.maxLiquidityPerTick();
          await (0, import_chai.expect)(
            mint(wallet.address, minTick + tickSpacing, maxTick - tickSpacing, maxLiquidityGross.sub(1e3).add(1))
          ).to.be.reverted;
          await (0, import_chai.expect)(
            mint(wallet.address, minTick + tickSpacing * 2, maxTick - tickSpacing, maxLiquidityGross.sub(1e3).add(1))
          ).to.be.reverted;
          await (0, import_chai.expect)(
            mint(wallet.address, minTick + tickSpacing, maxTick - tickSpacing * 2, maxLiquidityGross.sub(1e3).add(1))
          ).to.be.reverted;
          await (0, import_chai.expect)(mint(wallet.address, minTick + tickSpacing, maxTick - tickSpacing, maxLiquidityGross.sub(1e3))).to.not.be.reverted;
        });
        it("fails if amount is 0", async () => {
          await (0, import_chai.expect)(mint(wallet.address, minTick + tickSpacing, maxTick - tickSpacing, 0)).to.be.reverted;
        });
      });
      describe("success cases", () => {
        it("initial balances", async () => {
          (0, import_chai.expect)(await token0.balanceOf(pool.address)).to.eq(9996);
          (0, import_chai.expect)(await token1.balanceOf(pool.address)).to.eq(1e3);
        });
        it("initial tick", async () => {
          (0, import_chai.expect)((await pool.slot0()).tick).to.eq(-23028);
        });
        describe("above current price", () => {
          it("transfers token0 only", async () => {
            await (0, import_chai.expect)(mint(wallet.address, -22980, 0, 1e4)).to.emit(token0, "Transfer").withArgs(wallet.address, pool.address, 21549).to.not.emit(token1, "Transfer");
            (0, import_chai.expect)(await token0.balanceOf(pool.address)).to.eq(9996 + 21549);
            (0, import_chai.expect)(await token1.balanceOf(pool.address)).to.eq(1e3);
          });
          it("max tick with max leverage", async () => {
            await mint(wallet.address, maxTick - tickSpacing, maxTick, import_ethers3.BigNumber.from(2).pow(102));
            (0, import_chai.expect)(await token0.balanceOf(pool.address)).to.eq(9996 + 828011525);
            (0, import_chai.expect)(await token1.balanceOf(pool.address)).to.eq(1e3);
          });
          it("works for max tick", async () => {
            await (0, import_chai.expect)(mint(wallet.address, -22980, maxTick, 1e4)).to.emit(token0, "Transfer").withArgs(wallet.address, pool.address, 31549);
            (0, import_chai.expect)(await token0.balanceOf(pool.address)).to.eq(9996 + 31549);
            (0, import_chai.expect)(await token1.balanceOf(pool.address)).to.eq(1e3);
          });
          it("removing works", async () => {
            await mint(wallet.address, -240, 0, 1e4);
            await pool.burn(-240, 0, 1e4);
            const { amount0, amount1 } = await pool.callStatic.collect(wallet.address, -240, 0, MaxUint128, MaxUint128);
            (0, import_chai.expect)(amount0, "amount0").to.eq(120);
            (0, import_chai.expect)(amount1, "amount1").to.eq(0);
          });
          it("adds liquidity to liquidityGross", async () => {
            await mint(wallet.address, -240, 0, 100);
            (0, import_chai.expect)((await pool.ticks(-240)).liquidityGross).to.eq(100);
            (0, import_chai.expect)((await pool.ticks(0)).liquidityGross).to.eq(100);
            (0, import_chai.expect)((await pool.ticks(tickSpacing)).liquidityGross).to.eq(0);
            (0, import_chai.expect)((await pool.ticks(tickSpacing * 2)).liquidityGross).to.eq(0);
            await mint(wallet.address, -240, tickSpacing, 150);
            (0, import_chai.expect)((await pool.ticks(-240)).liquidityGross).to.eq(250);
            (0, import_chai.expect)((await pool.ticks(0)).liquidityGross).to.eq(100);
            (0, import_chai.expect)((await pool.ticks(tickSpacing)).liquidityGross).to.eq(150);
            (0, import_chai.expect)((await pool.ticks(tickSpacing * 2)).liquidityGross).to.eq(0);
            await mint(wallet.address, 0, tickSpacing * 2, 60);
            (0, import_chai.expect)((await pool.ticks(-240)).liquidityGross).to.eq(250);
            (0, import_chai.expect)((await pool.ticks(0)).liquidityGross).to.eq(160);
            (0, import_chai.expect)((await pool.ticks(tickSpacing)).liquidityGross).to.eq(150);
            (0, import_chai.expect)((await pool.ticks(tickSpacing * 2)).liquidityGross).to.eq(60);
          });
          it("removes liquidity from liquidityGross", async () => {
            await mint(wallet.address, -240, 0, 100);
            await mint(wallet.address, -240, 0, 40);
            await pool.burn(-240, 0, 90);
            (0, import_chai.expect)((await pool.ticks(-240)).liquidityGross).to.eq(50);
            (0, import_chai.expect)((await pool.ticks(0)).liquidityGross).to.eq(50);
          });
          it("clears tick lower if last position is removed", async () => {
            await mint(wallet.address, -240, 0, 100);
            await pool.burn(-240, 0, 100);
            const { liquidityGross, feeGrowthOutside0X128, feeGrowthOutside1X128 } = await pool.ticks(-240);
            (0, import_chai.expect)(liquidityGross).to.eq(0);
            (0, import_chai.expect)(feeGrowthOutside0X128).to.eq(0);
            (0, import_chai.expect)(feeGrowthOutside1X128).to.eq(0);
          });
          it("clears tick upper if last position is removed", async () => {
            await mint(wallet.address, -240, 0, 100);
            await pool.burn(-240, 0, 100);
            const { liquidityGross, feeGrowthOutside0X128, feeGrowthOutside1X128 } = await pool.ticks(0);
            (0, import_chai.expect)(liquidityGross).to.eq(0);
            (0, import_chai.expect)(feeGrowthOutside0X128).to.eq(0);
            (0, import_chai.expect)(feeGrowthOutside1X128).to.eq(0);
          });
          it("only clears the tick that is not used at all", async () => {
            await mint(wallet.address, -240, 0, 100);
            await mint(wallet.address, -tickSpacing, 0, 250);
            await pool.burn(-240, 0, 100);
            let { liquidityGross, feeGrowthOutside0X128, feeGrowthOutside1X128 } = await pool.ticks(-240);
            (0, import_chai.expect)(liquidityGross).to.eq(0);
            (0, import_chai.expect)(feeGrowthOutside0X128).to.eq(0);
            (0, import_chai.expect)(feeGrowthOutside1X128).to.eq(0);
            ({ liquidityGross, feeGrowthOutside0X128, feeGrowthOutside1X128 } = await pool.ticks(-tickSpacing));
            (0, import_chai.expect)(liquidityGross).to.eq(250);
            (0, import_chai.expect)(feeGrowthOutside0X128).to.eq(0);
            (0, import_chai.expect)(feeGrowthOutside1X128).to.eq(0);
          });
          it("does not write an observation", async () => {
            checkObservationEquals(await pool.observations(0), {
              tickCumulative: 0,
              blockTimestamp: TEST_POOL_START_TIME,
              initialized: true,
              secondsPerLiquidityCumulativeX128: 0
            });
            await pool.advanceTime(1);
            await mint(wallet.address, -240, 0, 100);
            checkObservationEquals(await pool.observations(0), {
              tickCumulative: 0,
              blockTimestamp: TEST_POOL_START_TIME,
              initialized: true,
              secondsPerLiquidityCumulativeX128: 0
            });
          });
        });
        describe("including current price", () => {
          it("price within range: transfers current price of both tokens", async () => {
            await (0, import_chai.expect)(mint(wallet.address, minTick + tickSpacing, maxTick - tickSpacing, 100)).to.emit(token0, "Transfer").withArgs(wallet.address, pool.address, 317).to.emit(token1, "Transfer").withArgs(wallet.address, pool.address, 32);
            (0, import_chai.expect)(await token0.balanceOf(pool.address)).to.eq(9996 + 317);
            (0, import_chai.expect)(await token1.balanceOf(pool.address)).to.eq(1e3 + 32);
          });
          it("initializes lower tick", async () => {
            await mint(wallet.address, minTick + tickSpacing, maxTick - tickSpacing, 100);
            const { liquidityGross } = await pool.ticks(minTick + tickSpacing);
            (0, import_chai.expect)(liquidityGross).to.eq(100);
          });
          it("initializes upper tick", async () => {
            await mint(wallet.address, minTick + tickSpacing, maxTick - tickSpacing, 100);
            const { liquidityGross } = await pool.ticks(maxTick - tickSpacing);
            (0, import_chai.expect)(liquidityGross).to.eq(100);
          });
          it("works for min/max tick", async () => {
            await (0, import_chai.expect)(mint(wallet.address, minTick, maxTick, 1e4)).to.emit(token0, "Transfer").withArgs(wallet.address, pool.address, 31623).to.emit(token1, "Transfer").withArgs(wallet.address, pool.address, 3163);
            (0, import_chai.expect)(await token0.balanceOf(pool.address)).to.eq(9996 + 31623);
            (0, import_chai.expect)(await token1.balanceOf(pool.address)).to.eq(1e3 + 3163);
          });
          it("removing works", async () => {
            await mint(wallet.address, minTick + tickSpacing, maxTick - tickSpacing, 100);
            await pool.burn(minTick + tickSpacing, maxTick - tickSpacing, 100);
            const { amount0, amount1 } = await pool.callStatic.collect(
              wallet.address,
              minTick + tickSpacing,
              maxTick - tickSpacing,
              MaxUint128,
              MaxUint128
            );
            (0, import_chai.expect)(amount0, "amount0").to.eq(316);
            (0, import_chai.expect)(amount1, "amount1").to.eq(31);
          });
          it("writes an observation", async () => {
            checkObservationEquals(await pool.observations(0), {
              tickCumulative: 0,
              blockTimestamp: TEST_POOL_START_TIME,
              initialized: true,
              secondsPerLiquidityCumulativeX128: 0
            });
            await pool.advanceTime(1);
            await mint(wallet.address, minTick, maxTick, 100);
            checkObservationEquals(await pool.observations(0), {
              tickCumulative: -23028,
              blockTimestamp: TEST_POOL_START_TIME + 1,
              initialized: true,
              secondsPerLiquidityCumulativeX128: "107650226801941937191829992860413859"
            });
          });
        });
        describe("below current price", () => {
          it("transfers token1 only", async () => {
            await (0, import_chai.expect)(mint(wallet.address, -46080, -23040, 1e4)).to.emit(token1, "Transfer").withArgs(wallet.address, pool.address, 2162).to.not.emit(token0, "Transfer");
            (0, import_chai.expect)(await token0.balanceOf(pool.address)).to.eq(9996);
            (0, import_chai.expect)(await token1.balanceOf(pool.address)).to.eq(1e3 + 2162);
          });
          it("min tick with max leverage", async () => {
            await mint(wallet.address, minTick, minTick + tickSpacing, import_ethers3.BigNumber.from(2).pow(102));
            (0, import_chai.expect)(await token0.balanceOf(pool.address)).to.eq(9996);
            (0, import_chai.expect)(await token1.balanceOf(pool.address)).to.eq(1e3 + 828011520);
          });
          it("works for min tick", async () => {
            await (0, import_chai.expect)(mint(wallet.address, minTick, -23040, 1e4)).to.emit(token1, "Transfer").withArgs(wallet.address, pool.address, 3161);
            (0, import_chai.expect)(await token0.balanceOf(pool.address)).to.eq(9996);
            (0, import_chai.expect)(await token1.balanceOf(pool.address)).to.eq(1e3 + 3161);
          });
          it("removing works", async () => {
            await mint(wallet.address, -46080, -46020, 1e4);
            await pool.burn(-46080, -46020, 1e4);
            const { amount0, amount1 } = await pool.callStatic.collect(
              wallet.address,
              -46080,
              -46020,
              MaxUint128,
              MaxUint128
            );
            (0, import_chai.expect)(amount0, "amount0").to.eq(0);
            (0, import_chai.expect)(amount1, "amount1").to.eq(3);
          });
          it("does not write an observation", async () => {
            checkObservationEquals(await pool.observations(0), {
              tickCumulative: 0,
              blockTimestamp: TEST_POOL_START_TIME,
              initialized: true,
              secondsPerLiquidityCumulativeX128: 0
            });
            await pool.advanceTime(1);
            await mint(wallet.address, -46080, -23040, 100);
            checkObservationEquals(await pool.observations(0), {
              tickCumulative: 0,
              blockTimestamp: TEST_POOL_START_TIME,
              initialized: true,
              secondsPerLiquidityCumulativeX128: 0
            });
          });
        });
      });
      it("protocol fees accumulate as expected during swap", async () => {
        await pool.setFeeProtocol(6, 6);
        await mint(wallet.address, minTick + tickSpacing, maxTick - tickSpacing, expandTo18Decimals(1));
        await swapExact0For1(expandTo18Decimals(1).div(10), wallet.address);
        await swapExact1For0(expandTo18Decimals(1).div(100), wallet.address);
        let { token0: token0ProtocolFees, token1: token1ProtocolFees } = await pool.protocolFees();
        (0, import_chai.expect)(token0ProtocolFees).to.eq("50000000000000");
        (0, import_chai.expect)(token1ProtocolFees).to.eq("5000000000000");
      });
      it("positions are protected before protocol fee is turned on", async () => {
        await mint(wallet.address, minTick + tickSpacing, maxTick - tickSpacing, expandTo18Decimals(1));
        await swapExact0For1(expandTo18Decimals(1).div(10), wallet.address);
        await swapExact1For0(expandTo18Decimals(1).div(100), wallet.address);
        let { token0: token0ProtocolFees, token1: token1ProtocolFees } = await pool.protocolFees();
        (0, import_chai.expect)(token0ProtocolFees).to.eq(0);
        (0, import_chai.expect)(token1ProtocolFees).to.eq(0);
        await pool.setFeeProtocol(6, 6);
        ({ token0: token0ProtocolFees, token1: token1ProtocolFees } = await pool.protocolFees());
        (0, import_chai.expect)(token0ProtocolFees).to.eq(0);
        (0, import_chai.expect)(token1ProtocolFees).to.eq(0);
      });
      it("poke is not allowed on uninitialized position", async () => {
        await mint(other.address, minTick + tickSpacing, maxTick - tickSpacing, expandTo18Decimals(1));
        await swapExact0For1(expandTo18Decimals(1).div(10), wallet.address);
        await swapExact1For0(expandTo18Decimals(1).div(100), wallet.address);
        await (0, import_chai.expect)(pool.burn(minTick + tickSpacing, maxTick - tickSpacing, 0)).to.be.reverted;
        await mint(wallet.address, minTick + tickSpacing, maxTick - tickSpacing, 1);
        let {
          liquidity,
          feeGrowthInside0LastX128,
          feeGrowthInside1LastX128,
          tokensOwed1,
          tokensOwed0
        } = await pool.positions(getPositionKey(wallet.address, minTick + tickSpacing, maxTick - tickSpacing));
        (0, import_chai.expect)(liquidity).to.eq(1);
        (0, import_chai.expect)(feeGrowthInside0LastX128).to.eq("102084710076281216349243831104605583");
        (0, import_chai.expect)(feeGrowthInside1LastX128).to.eq("10208471007628121634924383110460558");
        (0, import_chai.expect)(tokensOwed0, "tokens owed 0 before").to.eq(0);
        (0, import_chai.expect)(tokensOwed1, "tokens owed 1 before").to.eq(0);
        await pool.burn(minTick + tickSpacing, maxTick - tickSpacing, 1);
        ({
          liquidity,
          feeGrowthInside0LastX128,
          feeGrowthInside1LastX128,
          tokensOwed1,
          tokensOwed0
        } = await pool.positions(getPositionKey(wallet.address, minTick + tickSpacing, maxTick - tickSpacing)));
        (0, import_chai.expect)(liquidity).to.eq(0);
        (0, import_chai.expect)(feeGrowthInside0LastX128).to.eq("102084710076281216349243831104605583");
        (0, import_chai.expect)(feeGrowthInside1LastX128).to.eq("10208471007628121634924383110460558");
        (0, import_chai.expect)(tokensOwed0, "tokens owed 0 after").to.eq(3);
        (0, import_chai.expect)(tokensOwed1, "tokens owed 1 after").to.eq(0);
      });
    });
  });
  describe("#burn", () => {
    beforeEach("initialize at zero tick", () => initializeAtZeroTick(pool));
    async function checkTickIsClear(tick) {
      const { liquidityGross, feeGrowthOutside0X128, feeGrowthOutside1X128, liquidityNet } = await pool.ticks(tick);
      (0, import_chai.expect)(liquidityGross).to.eq(0);
      (0, import_chai.expect)(feeGrowthOutside0X128).to.eq(0);
      (0, import_chai.expect)(feeGrowthOutside1X128).to.eq(0);
      (0, import_chai.expect)(liquidityNet).to.eq(0);
    }
    async function checkTickIsNotClear(tick) {
      const { liquidityGross } = await pool.ticks(tick);
      (0, import_chai.expect)(liquidityGross).to.not.eq(0);
    }
    it("does not clear the position fee growth snapshot if no more liquidity", async () => {
      await pool.advanceTime(10);
      await mint(other.address, minTick, maxTick, expandTo18Decimals(1));
      await swapExact0For1(expandTo18Decimals(1), wallet.address);
      await swapExact1For0(expandTo18Decimals(1), wallet.address);
      await pool.connect(other).burn(minTick, maxTick, expandTo18Decimals(1));
      const {
        liquidity,
        tokensOwed0,
        tokensOwed1,
        feeGrowthInside0LastX128,
        feeGrowthInside1LastX128
      } = await pool.positions(getPositionKey(other.address, minTick, maxTick));
      (0, import_chai.expect)(liquidity).to.eq(0);
      (0, import_chai.expect)(tokensOwed0).to.not.eq(0);
      (0, import_chai.expect)(tokensOwed1).to.not.eq(0);
      (0, import_chai.expect)(feeGrowthInside0LastX128).to.eq("340282366920938463463374607431768211");
      (0, import_chai.expect)(feeGrowthInside1LastX128).to.eq("340282366920938576890830247744589365");
    });
    it("clears the tick if its the last position using it", async () => {
      const tickLower = minTick + tickSpacing;
      const tickUpper = maxTick - tickSpacing;
      await pool.advanceTime(10);
      await mint(wallet.address, tickLower, tickUpper, 1);
      await swapExact0For1(expandTo18Decimals(1), wallet.address);
      await pool.burn(tickLower, tickUpper, 1);
      await checkTickIsClear(tickLower);
      await checkTickIsClear(tickUpper);
    });
    it("clears only the lower tick if upper is still used", async () => {
      const tickLower = minTick + tickSpacing;
      const tickUpper = maxTick - tickSpacing;
      await pool.advanceTime(10);
      await mint(wallet.address, tickLower, tickUpper, 1);
      await mint(wallet.address, tickLower + tickSpacing, tickUpper, 1);
      await swapExact0For1(expandTo18Decimals(1), wallet.address);
      await pool.burn(tickLower, tickUpper, 1);
      await checkTickIsClear(tickLower);
      await checkTickIsNotClear(tickUpper);
    });
    it("clears only the upper tick if lower is still used", async () => {
      const tickLower = minTick + tickSpacing;
      const tickUpper = maxTick - tickSpacing;
      await pool.advanceTime(10);
      await mint(wallet.address, tickLower, tickUpper, 1);
      await mint(wallet.address, tickLower, tickUpper - tickSpacing, 1);
      await swapExact0For1(expandTo18Decimals(1), wallet.address);
      await pool.burn(tickLower, tickUpper, 1);
      await checkTickIsNotClear(tickLower);
      await checkTickIsClear(tickUpper);
    });
  });
  const initializeLiquidityAmount = expandTo18Decimals(2);
  async function initializeAtZeroTick(pool2) {
    await pool2.initialize(encodePriceSqrt(1, 1));
    const tickSpacing2 = await pool2.tickSpacing();
    const [min, max] = [getMinTick(tickSpacing2), getMaxTick(tickSpacing2)];
    await mint(wallet.address, min, max, initializeLiquidityAmount);
  }
  describe("#observe", () => {
    beforeEach(() => initializeAtZeroTick(pool));
    it("current tick accumulator increases by tick over time", async () => {
      let {
        tickCumulatives: [tickCumulative]
      } = await pool.observe([0]);
      (0, import_chai.expect)(tickCumulative).to.eq(0);
      await pool.advanceTime(10);
      ({
        tickCumulatives: [tickCumulative]
      } = await pool.observe([0]));
      (0, import_chai.expect)(tickCumulative).to.eq(0);
    });
    it("current tick accumulator after single swap", async () => {
      await swapExact0For1(1e3, wallet.address);
      await pool.advanceTime(4);
      let {
        tickCumulatives: [tickCumulative]
      } = await pool.observe([0]);
      (0, import_chai.expect)(tickCumulative).to.eq(-4);
    });
    it("current tick accumulator after two swaps", async () => {
      await swapExact0For1(expandTo18Decimals(1).div(2), wallet.address);
      (0, import_chai.expect)((await pool.slot0()).tick).to.eq(-4452);
      await pool.advanceTime(4);
      await swapExact1For0(expandTo18Decimals(1).div(4), wallet.address);
      (0, import_chai.expect)((await pool.slot0()).tick).to.eq(-1558);
      await pool.advanceTime(6);
      let {
        tickCumulatives: [tickCumulative]
      } = await pool.observe([0]);
      (0, import_chai.expect)(tickCumulative).to.eq(-27156);
    });
  });
  describe("miscellaneous mint tests", () => {
    beforeEach("initialize at zero tick", async () => {
      pool = await createPool(500 /* LOW */, TICK_SPACINGS[500 /* LOW */]);
      await initializeAtZeroTick(pool);
    });
    it("mint to the right of the current price", async () => {
      const liquidityDelta = 1e3;
      const lowerTick = tickSpacing;
      const upperTick = tickSpacing * 2;
      const liquidityBefore = await pool.liquidity();
      const b0 = await token0.balanceOf(pool.address);
      const b1 = await token1.balanceOf(pool.address);
      await mint(wallet.address, lowerTick, upperTick, liquidityDelta);
      const liquidityAfter = await pool.liquidity();
      (0, import_chai.expect)(liquidityAfter).to.be.gte(liquidityBefore);
      (0, import_chai.expect)((await token0.balanceOf(pool.address)).sub(b0)).to.eq(1);
      (0, import_chai.expect)((await token1.balanceOf(pool.address)).sub(b1)).to.eq(0);
    });
    it("mint to the left of the current price", async () => {
      const liquidityDelta = 1e3;
      const lowerTick = -tickSpacing * 2;
      const upperTick = -tickSpacing;
      const liquidityBefore = await pool.liquidity();
      const b0 = await token0.balanceOf(pool.address);
      const b1 = await token1.balanceOf(pool.address);
      await mint(wallet.address, lowerTick, upperTick, liquidityDelta);
      const liquidityAfter = await pool.liquidity();
      (0, import_chai.expect)(liquidityAfter).to.be.gte(liquidityBefore);
      (0, import_chai.expect)((await token0.balanceOf(pool.address)).sub(b0)).to.eq(0);
      (0, import_chai.expect)((await token1.balanceOf(pool.address)).sub(b1)).to.eq(1);
    });
    it("mint within the current price", async () => {
      const liquidityDelta = 1e3;
      const lowerTick = -tickSpacing;
      const upperTick = tickSpacing;
      const liquidityBefore = await pool.liquidity();
      const b0 = await token0.balanceOf(pool.address);
      const b1 = await token1.balanceOf(pool.address);
      await mint(wallet.address, lowerTick, upperTick, liquidityDelta);
      const liquidityAfter = await pool.liquidity();
      (0, import_chai.expect)(liquidityAfter).to.be.gte(liquidityBefore);
      (0, import_chai.expect)((await token0.balanceOf(pool.address)).sub(b0)).to.eq(1);
      (0, import_chai.expect)((await token1.balanceOf(pool.address)).sub(b1)).to.eq(1);
    });
    it("cannot remove more than the entire position", async () => {
      const lowerTick = -tickSpacing;
      const upperTick = tickSpacing;
      await mint(wallet.address, lowerTick, upperTick, expandTo18Decimals(1e3));
      await (0, import_chai.expect)(pool.burn(lowerTick, upperTick, expandTo18Decimals(1001))).to.be.reverted;
    });
    it("collect fees within the current price after swap", async () => {
      const liquidityDelta = expandTo18Decimals(100);
      const lowerTick = -tickSpacing * 100;
      const upperTick = tickSpacing * 100;
      await mint(wallet.address, lowerTick, upperTick, liquidityDelta);
      const liquidityBefore = await pool.liquidity();
      const amount0In = expandTo18Decimals(1);
      await swapExact0For1(amount0In, wallet.address);
      const liquidityAfter = await pool.liquidity();
      (0, import_chai.expect)(liquidityAfter, "k increases").to.be.gte(liquidityBefore);
      const token0BalanceBeforePool = await token0.balanceOf(pool.address);
      const token1BalanceBeforePool = await token1.balanceOf(pool.address);
      const token0BalanceBeforeWallet = await token0.balanceOf(wallet.address);
      const token1BalanceBeforeWallet = await token1.balanceOf(wallet.address);
      await pool.burn(lowerTick, upperTick, 0);
      await pool.collect(wallet.address, lowerTick, upperTick, MaxUint128, MaxUint128);
      await pool.burn(lowerTick, upperTick, 0);
      const { amount0: fees0, amount1: fees1 } = await pool.callStatic.collect(
        wallet.address,
        lowerTick,
        upperTick,
        MaxUint128,
        MaxUint128
      );
      (0, import_chai.expect)(fees0).to.be.eq(0);
      (0, import_chai.expect)(fees1).to.be.eq(0);
      const token0BalanceAfterWallet = await token0.balanceOf(wallet.address);
      const token1BalanceAfterWallet = await token1.balanceOf(wallet.address);
      const token0BalanceAfterPool = await token0.balanceOf(pool.address);
      const token1BalanceAfterPool = await token1.balanceOf(pool.address);
      (0, import_chai.expect)(token0BalanceAfterWallet).to.be.gt(token0BalanceBeforeWallet);
      (0, import_chai.expect)(token1BalanceAfterWallet).to.be.eq(token1BalanceBeforeWallet);
      (0, import_chai.expect)(token0BalanceAfterPool).to.be.lt(token0BalanceBeforePool);
      (0, import_chai.expect)(token1BalanceAfterPool).to.be.eq(token1BalanceBeforePool);
    });
  });
  describe("post-initialize at medium fee", () => {
    describe("k (implicit)", () => {
      it("returns 0 before initialization", async () => {
        (0, import_chai.expect)(await pool.liquidity()).to.eq(0);
      });
      describe("post initialized", () => {
        beforeEach(() => initializeAtZeroTick(pool));
        it("returns initial liquidity", async () => {
          (0, import_chai.expect)(await pool.liquidity()).to.eq(expandTo18Decimals(2));
        });
        it("returns in supply in range", async () => {
          await mint(wallet.address, -tickSpacing, tickSpacing, expandTo18Decimals(3));
          (0, import_chai.expect)(await pool.liquidity()).to.eq(expandTo18Decimals(5));
        });
        it("excludes supply at tick above current tick", async () => {
          await mint(wallet.address, tickSpacing, tickSpacing * 2, expandTo18Decimals(3));
          (0, import_chai.expect)(await pool.liquidity()).to.eq(expandTo18Decimals(2));
        });
        it("excludes supply at tick below current tick", async () => {
          await mint(wallet.address, -tickSpacing * 2, -tickSpacing, expandTo18Decimals(3));
          (0, import_chai.expect)(await pool.liquidity()).to.eq(expandTo18Decimals(2));
        });
        it("updates correctly when exiting range", async () => {
          const kBefore = await pool.liquidity();
          (0, import_chai.expect)(kBefore).to.be.eq(expandTo18Decimals(2));
          const liquidityDelta = expandTo18Decimals(1);
          const lowerTick = 0;
          const upperTick = tickSpacing;
          await mint(wallet.address, lowerTick, upperTick, liquidityDelta);
          const kAfter = await pool.liquidity();
          (0, import_chai.expect)(kAfter).to.be.eq(expandTo18Decimals(3));
          await swapExact0For1(1, wallet.address);
          const { tick } = await pool.slot0();
          (0, import_chai.expect)(tick).to.be.eq(-1);
          const kAfterSwap = await pool.liquidity();
          (0, import_chai.expect)(kAfterSwap).to.be.eq(expandTo18Decimals(2));
        });
        it("updates correctly when entering range", async () => {
          const kBefore = await pool.liquidity();
          (0, import_chai.expect)(kBefore).to.be.eq(expandTo18Decimals(2));
          const liquidityDelta = expandTo18Decimals(1);
          const lowerTick = -tickSpacing;
          const upperTick = 0;
          await mint(wallet.address, lowerTick, upperTick, liquidityDelta);
          const kAfter = await pool.liquidity();
          (0, import_chai.expect)(kAfter).to.be.eq(kBefore);
          await swapExact0For1(1, wallet.address);
          const { tick } = await pool.slot0();
          (0, import_chai.expect)(tick).to.be.eq(-1);
          const kAfterSwap = await pool.liquidity();
          (0, import_chai.expect)(kAfterSwap).to.be.eq(expandTo18Decimals(3));
        });
      });
    });
  });
  describe("limit orders", () => {
    beforeEach("initialize at tick 0", () => initializeAtZeroTick(pool));
    it("limit selling 0 for 1 at tick 0 thru 1", async () => {
      await (0, import_chai.expect)(mint(wallet.address, 0, 120, expandTo18Decimals(1))).to.emit(token0, "Transfer").withArgs(wallet.address, pool.address, "5981737760509663");
      await swapExact1For0(expandTo18Decimals(2), other.address);
      await (0, import_chai.expect)(pool.burn(0, 120, expandTo18Decimals(1))).to.emit(pool, "Burn").withArgs(wallet.address, 0, 120, expandTo18Decimals(1), 0, "6017734268818165").to.not.emit(token0, "Transfer").to.not.emit(token1, "Transfer");
      await (0, import_chai.expect)(pool.collect(wallet.address, 0, 120, MaxUint128, MaxUint128)).to.emit(token1, "Transfer").withArgs(pool.address, wallet.address, import_ethers3.BigNumber.from("6017734268818165").add("18107525382602")).to.not.emit(token0, "Transfer");
      (0, import_chai.expect)((await pool.slot0()).tick).to.be.gte(120);
    });
    it("limit selling 1 for 0 at tick 0 thru -1", async () => {
      await (0, import_chai.expect)(mint(wallet.address, -120, 0, expandTo18Decimals(1))).to.emit(token1, "Transfer").withArgs(wallet.address, pool.address, "5981737760509663");
      await swapExact0For1(expandTo18Decimals(2), other.address);
      await (0, import_chai.expect)(pool.burn(-120, 0, expandTo18Decimals(1))).to.emit(pool, "Burn").withArgs(wallet.address, -120, 0, expandTo18Decimals(1), "6017734268818165", 0).to.not.emit(token0, "Transfer").to.not.emit(token1, "Transfer");
      await (0, import_chai.expect)(pool.collect(wallet.address, -120, 0, MaxUint128, MaxUint128)).to.emit(token0, "Transfer").withArgs(pool.address, wallet.address, import_ethers3.BigNumber.from("6017734268818165").add("18107525382602"));
      (0, import_chai.expect)((await pool.slot0()).tick).to.be.lt(-120);
    });
    describe("fee is on", () => {
      beforeEach(() => pool.setFeeProtocol(6, 6));
      it("limit selling 0 for 1 at tick 0 thru 1", async () => {
        await (0, import_chai.expect)(mint(wallet.address, 0, 120, expandTo18Decimals(1))).to.emit(token0, "Transfer").withArgs(wallet.address, pool.address, "5981737760509663");
        await swapExact1For0(expandTo18Decimals(2), other.address);
        await (0, import_chai.expect)(pool.burn(0, 120, expandTo18Decimals(1))).to.emit(pool, "Burn").withArgs(wallet.address, 0, 120, expandTo18Decimals(1), 0, "6017734268818165").to.not.emit(token0, "Transfer").to.not.emit(token1, "Transfer");
        await (0, import_chai.expect)(pool.collect(wallet.address, 0, 120, MaxUint128, MaxUint128)).to.emit(token1, "Transfer").withArgs(pool.address, wallet.address, import_ethers3.BigNumber.from("6017734268818165").add("15089604485501")).to.not.emit(token0, "Transfer");
        (0, import_chai.expect)((await pool.slot0()).tick).to.be.gte(120);
      });
      it("limit selling 1 for 0 at tick 0 thru -1", async () => {
        await (0, import_chai.expect)(mint(wallet.address, -120, 0, expandTo18Decimals(1))).to.emit(token1, "Transfer").withArgs(wallet.address, pool.address, "5981737760509663");
        await swapExact0For1(expandTo18Decimals(2), other.address);
        await (0, import_chai.expect)(pool.burn(-120, 0, expandTo18Decimals(1))).to.emit(pool, "Burn").withArgs(wallet.address, -120, 0, expandTo18Decimals(1), "6017734268818165", 0).to.not.emit(token0, "Transfer").to.not.emit(token1, "Transfer");
        await (0, import_chai.expect)(pool.collect(wallet.address, -120, 0, MaxUint128, MaxUint128)).to.emit(token0, "Transfer").withArgs(pool.address, wallet.address, import_ethers3.BigNumber.from("6017734268818165").add("15089604485501"));
        (0, import_chai.expect)((await pool.slot0()).tick).to.be.lt(-120);
      });
    });
  });
  describe("#collect", () => {
    beforeEach(async () => {
      pool = await createPool(500 /* LOW */, TICK_SPACINGS[500 /* LOW */]);
      await pool.initialize(encodePriceSqrt(1, 1));
    });
    it("works with multiple LPs", async () => {
      await mint(wallet.address, minTick, maxTick, expandTo18Decimals(1));
      await mint(wallet.address, minTick + tickSpacing, maxTick - tickSpacing, expandTo18Decimals(2));
      await swapExact0For1(expandTo18Decimals(1), wallet.address);
      await pool.burn(minTick, maxTick, 0);
      await pool.burn(minTick + tickSpacing, maxTick - tickSpacing, 0);
      const { tokensOwed0: tokensOwed0Position0 } = await pool.positions(
        getPositionKey(wallet.address, minTick, maxTick)
      );
      const { tokensOwed0: tokensOwed0Position1 } = await pool.positions(
        getPositionKey(wallet.address, minTick + tickSpacing, maxTick - tickSpacing)
      );
      (0, import_chai.expect)(tokensOwed0Position0).to.be.eq("166666666666667");
      (0, import_chai.expect)(tokensOwed0Position1).to.be.eq("333333333333334");
    });
    describe("works across large increases", () => {
      beforeEach(async () => {
        await mint(wallet.address, minTick, maxTick, expandTo18Decimals(1));
      });
      const magicNumber = import_ethers3.BigNumber.from("115792089237316195423570985008687907852929702298719625575994");
      it("works just before the cap binds", async () => {
        await pool.setFeeGrowthGlobal0X128(magicNumber);
        await pool.burn(minTick, maxTick, 0);
        const { tokensOwed0, tokensOwed1 } = await pool.positions(getPositionKey(wallet.address, minTick, maxTick));
        (0, import_chai.expect)(tokensOwed0).to.be.eq(MaxUint128.sub(1));
        (0, import_chai.expect)(tokensOwed1).to.be.eq(0);
      });
      it("works just after the cap binds", async () => {
        await pool.setFeeGrowthGlobal0X128(magicNumber.add(1));
        await pool.burn(minTick, maxTick, 0);
        const { tokensOwed0, tokensOwed1 } = await pool.positions(getPositionKey(wallet.address, minTick, maxTick));
        (0, import_chai.expect)(tokensOwed0).to.be.eq(MaxUint128);
        (0, import_chai.expect)(tokensOwed1).to.be.eq(0);
      });
      it("works well after the cap binds", async () => {
        await pool.setFeeGrowthGlobal0X128(import_ethers3.constants.MaxUint256);
        await pool.burn(minTick, maxTick, 0);
        const { tokensOwed0, tokensOwed1 } = await pool.positions(getPositionKey(wallet.address, minTick, maxTick));
        (0, import_chai.expect)(tokensOwed0).to.be.eq(MaxUint128);
        (0, import_chai.expect)(tokensOwed1).to.be.eq(0);
      });
    });
    describe("works across overflow boundaries", () => {
      beforeEach(async () => {
        await pool.setFeeGrowthGlobal0X128(import_ethers3.constants.MaxUint256);
        await pool.setFeeGrowthGlobal1X128(import_ethers3.constants.MaxUint256);
        await mint(wallet.address, minTick, maxTick, expandTo18Decimals(10));
      });
      it("token0", async () => {
        await swapExact0For1(expandTo18Decimals(1), wallet.address);
        await pool.burn(minTick, maxTick, 0);
        const { amount0, amount1 } = await pool.callStatic.collect(
          wallet.address,
          minTick,
          maxTick,
          MaxUint128,
          MaxUint128
        );
        (0, import_chai.expect)(amount0).to.be.eq("499999999999999");
        (0, import_chai.expect)(amount1).to.be.eq(0);
      });
      it("token1", async () => {
        await swapExact1For0(expandTo18Decimals(1), wallet.address);
        await pool.burn(minTick, maxTick, 0);
        const { amount0, amount1 } = await pool.callStatic.collect(
          wallet.address,
          minTick,
          maxTick,
          MaxUint128,
          MaxUint128
        );
        (0, import_chai.expect)(amount0).to.be.eq(0);
        (0, import_chai.expect)(amount1).to.be.eq("499999999999999");
      });
      it("token0 and token1", async () => {
        await swapExact0For1(expandTo18Decimals(1), wallet.address);
        await swapExact1For0(expandTo18Decimals(1), wallet.address);
        await pool.burn(minTick, maxTick, 0);
        const { amount0, amount1 } = await pool.callStatic.collect(
          wallet.address,
          minTick,
          maxTick,
          MaxUint128,
          MaxUint128
        );
        (0, import_chai.expect)(amount0).to.be.eq("499999999999999");
        (0, import_chai.expect)(amount1).to.be.eq("500000000000000");
      });
    });
  });
  describe("#feeProtocol", () => {
    const liquidityAmount = expandTo18Decimals(1e3);
    beforeEach(async () => {
      pool = await createPool(500 /* LOW */, TICK_SPACINGS[500 /* LOW */]);
      await pool.initialize(encodePriceSqrt(1, 1));
      await mint(wallet.address, minTick, maxTick, liquidityAmount);
    });
    it("is initially set to 0", async () => {
      (0, import_chai.expect)((await pool.slot0()).feeProtocol).to.eq(0);
    });
    it("can be changed by the owner", async () => {
      await pool.setFeeProtocol(6, 6);
      (0, import_chai.expect)((await pool.slot0()).feeProtocol).to.eq(102);
    });
    it("cannot be changed out of bounds", async () => {
      await (0, import_chai.expect)(pool.setFeeProtocol(3, 3)).to.be.reverted;
      await (0, import_chai.expect)(pool.setFeeProtocol(11, 11)).to.be.reverted;
    });
    it("cannot be changed by addresses that are not owner", async () => {
      await (0, import_chai.expect)(pool.connect(other).setFeeProtocol(6, 6)).to.be.reverted;
    });
    async function swapAndGetFeesOwed({
      amount,
      zeroForOne,
      poke
    }) {
      await (zeroForOne ? swapExact0For1(amount, wallet.address) : swapExact1For0(amount, wallet.address));
      if (poke) await pool.burn(minTick, maxTick, 0);
      const { amount0: fees0, amount1: fees1 } = await pool.callStatic.collect(
        wallet.address,
        minTick,
        maxTick,
        MaxUint128,
        MaxUint128
      );
      (0, import_chai.expect)(fees0, "fees owed in token0 are greater than 0").to.be.gte(0);
      (0, import_chai.expect)(fees1, "fees owed in token1 are greater than 0").to.be.gte(0);
      return { token0Fees: fees0, token1Fees: fees1 };
    }
    it("position owner gets full fees when protocol fee is off", async () => {
      const { token0Fees, token1Fees } = await swapAndGetFeesOwed({
        amount: expandTo18Decimals(1),
        zeroForOne: true,
        poke: true
      });
      (0, import_chai.expect)(token0Fees).to.eq("499999999999999");
      (0, import_chai.expect)(token1Fees).to.eq(0);
    });
    it("swap fees accumulate as expected (0 for 1)", async () => {
      let token0Fees;
      let token1Fees;
      ({ token0Fees, token1Fees } = await swapAndGetFeesOwed({
        amount: expandTo18Decimals(1),
        zeroForOne: true,
        poke: true
      }));
      (0, import_chai.expect)(token0Fees).to.eq("499999999999999");
      (0, import_chai.expect)(token1Fees).to.eq(0);
      ({ token0Fees, token1Fees } = await swapAndGetFeesOwed({
        amount: expandTo18Decimals(1),
        zeroForOne: true,
        poke: true
      }));
      (0, import_chai.expect)(token0Fees).to.eq("999999999999998");
      (0, import_chai.expect)(token1Fees).to.eq(0);
      ({ token0Fees, token1Fees } = await swapAndGetFeesOwed({
        amount: expandTo18Decimals(1),
        zeroForOne: true,
        poke: true
      }));
      (0, import_chai.expect)(token0Fees).to.eq("1499999999999997");
      (0, import_chai.expect)(token1Fees).to.eq(0);
    });
    it("swap fees accumulate as expected (1 for 0)", async () => {
      let token0Fees;
      let token1Fees;
      ({ token0Fees, token1Fees } = await swapAndGetFeesOwed({
        amount: expandTo18Decimals(1),
        zeroForOne: false,
        poke: true
      }));
      (0, import_chai.expect)(token0Fees).to.eq(0);
      (0, import_chai.expect)(token1Fees).to.eq("499999999999999");
      ({ token0Fees, token1Fees } = await swapAndGetFeesOwed({
        amount: expandTo18Decimals(1),
        zeroForOne: false,
        poke: true
      }));
      (0, import_chai.expect)(token0Fees).to.eq(0);
      (0, import_chai.expect)(token1Fees).to.eq("999999999999998");
      ({ token0Fees, token1Fees } = await swapAndGetFeesOwed({
        amount: expandTo18Decimals(1),
        zeroForOne: false,
        poke: true
      }));
      (0, import_chai.expect)(token0Fees).to.eq(0);
      (0, import_chai.expect)(token1Fees).to.eq("1499999999999997");
    });
    it("position owner gets partial fees when protocol fee is on", async () => {
      await pool.setFeeProtocol(6, 6);
      const { token0Fees, token1Fees } = await swapAndGetFeesOwed({
        amount: expandTo18Decimals(1),
        zeroForOne: true,
        poke: true
      });
      (0, import_chai.expect)(token0Fees).to.be.eq("416666666666666");
      (0, import_chai.expect)(token1Fees).to.be.eq(0);
    });
    describe("#collectProtocol", () => {
      it("returns 0 if no fees", async () => {
        await pool.setFeeProtocol(6, 6);
        const { amount0, amount1 } = await pool.callStatic.collectProtocol(wallet.address, MaxUint128, MaxUint128);
        (0, import_chai.expect)(amount0).to.be.eq(0);
        (0, import_chai.expect)(amount1).to.be.eq(0);
      });
      it("can collect fees", async () => {
        await pool.setFeeProtocol(6, 6);
        await swapAndGetFeesOwed({
          amount: expandTo18Decimals(1),
          zeroForOne: true,
          poke: true
        });
        await (0, import_chai.expect)(pool.collectProtocol(other.address, MaxUint128, MaxUint128)).to.emit(token0, "Transfer").withArgs(pool.address, other.address, "83333333333332");
      });
      it("fees collected can differ between token0 and token1", async () => {
        await pool.setFeeProtocol(8, 5);
        await swapAndGetFeesOwed({
          amount: expandTo18Decimals(1),
          zeroForOne: true,
          poke: false
        });
        await swapAndGetFeesOwed({
          amount: expandTo18Decimals(1),
          zeroForOne: false,
          poke: false
        });
        await (0, import_chai.expect)(pool.collectProtocol(other.address, MaxUint128, MaxUint128)).to.emit(token0, "Transfer").withArgs(pool.address, other.address, "62499999999999").to.emit(token1, "Transfer").withArgs(pool.address, other.address, "99999999999998");
      });
    });
    it("fees collected by lp after two swaps should be double one swap", async () => {
      await swapAndGetFeesOwed({
        amount: expandTo18Decimals(1),
        zeroForOne: true,
        poke: true
      });
      const { token0Fees, token1Fees } = await swapAndGetFeesOwed({
        amount: expandTo18Decimals(1),
        zeroForOne: true,
        poke: true
      });
      (0, import_chai.expect)(token0Fees).to.eq("999999999999998");
      (0, import_chai.expect)(token1Fees).to.eq(0);
    });
    it("fees collected after two swaps with fee turned on in middle are fees from last swap (not confiscatory)", async () => {
      await swapAndGetFeesOwed({
        amount: expandTo18Decimals(1),
        zeroForOne: true,
        poke: false
      });
      await pool.setFeeProtocol(6, 6);
      const { token0Fees, token1Fees } = await swapAndGetFeesOwed({
        amount: expandTo18Decimals(1),
        zeroForOne: true,
        poke: true
      });
      (0, import_chai.expect)(token0Fees).to.eq("916666666666666");
      (0, import_chai.expect)(token1Fees).to.eq(0);
    });
    it("fees collected by lp after two swaps with intermediate withdrawal", async () => {
      await pool.setFeeProtocol(6, 6);
      const { token0Fees, token1Fees } = await swapAndGetFeesOwed({
        amount: expandTo18Decimals(1),
        zeroForOne: true,
        poke: true
      });
      (0, import_chai.expect)(token0Fees).to.eq("416666666666666");
      (0, import_chai.expect)(token1Fees).to.eq(0);
      await pool.collect(wallet.address, minTick, maxTick, MaxUint128, MaxUint128);
      const { token0Fees: token0FeesNext, token1Fees: token1FeesNext } = await swapAndGetFeesOwed({
        amount: expandTo18Decimals(1),
        zeroForOne: true,
        poke: false
      });
      (0, import_chai.expect)(token0FeesNext).to.eq(0);
      (0, import_chai.expect)(token1FeesNext).to.eq(0);
      let { token0: token0ProtocolFees, token1: token1ProtocolFees } = await pool.protocolFees();
      (0, import_chai.expect)(token0ProtocolFees).to.eq("166666666666666");
      (0, import_chai.expect)(token1ProtocolFees).to.eq(0);
      await pool.burn(minTick, maxTick, 0);
      await (0, import_chai.expect)(pool.collect(wallet.address, minTick, maxTick, MaxUint128, MaxUint128)).to.emit(token0, "Transfer").withArgs(pool.address, wallet.address, "416666666666666");
      ({ token0: token0ProtocolFees, token1: token1ProtocolFees } = await pool.protocolFees());
      (0, import_chai.expect)(token0ProtocolFees).to.eq("166666666666666");
      (0, import_chai.expect)(token1ProtocolFees).to.eq(0);
    });
  });
  describe("#tickSpacing", () => {
    describe("tickSpacing = 12", () => {
      beforeEach("deploy pool", async () => {
        pool = await createPool(3e3 /* MEDIUM */, 12);
      });
      describe("post initialize", () => {
        beforeEach("initialize pool", async () => {
          await pool.initialize(encodePriceSqrt(1, 1));
        });
        it("mint can only be called for multiples of 12", async () => {
          await (0, import_chai.expect)(mint(wallet.address, -6, 0, 1)).to.be.reverted;
          await (0, import_chai.expect)(mint(wallet.address, 0, 6, 1)).to.be.reverted;
        });
        it("mint can be called with multiples of 12", async () => {
          await mint(wallet.address, 12, 24, 1);
          await mint(wallet.address, -144, -120, 1);
        });
        it("swapping across gaps works in 1 for 0 direction", async () => {
          const liquidityAmount = expandTo18Decimals(1).div(4);
          await mint(wallet.address, 12e4, 121200, liquidityAmount);
          await swapExact1For0(expandTo18Decimals(1), wallet.address);
          await (0, import_chai.expect)(pool.burn(12e4, 121200, liquidityAmount)).to.emit(pool, "Burn").withArgs(wallet.address, 12e4, 121200, liquidityAmount, "30027458295511", "996999999999999999").to.not.emit(token0, "Transfer").to.not.emit(token1, "Transfer");
          (0, import_chai.expect)((await pool.slot0()).tick).to.eq(120196);
        });
        it("swapping across gaps works in 0 for 1 direction", async () => {
          const liquidityAmount = expandTo18Decimals(1).div(4);
          await mint(wallet.address, -121200, -12e4, liquidityAmount);
          await swapExact0For1(expandTo18Decimals(1), wallet.address);
          await (0, import_chai.expect)(pool.burn(-121200, -12e4, liquidityAmount)).to.emit(pool, "Burn").withArgs(wallet.address, -121200, -12e4, liquidityAmount, "996999999999999999", "30027458295511").to.not.emit(token0, "Transfer").to.not.emit(token1, "Transfer");
          (0, import_chai.expect)((await pool.slot0()).tick).to.eq(-120197);
        });
      });
    });
  });
  it("tick transition cannot run twice if zero for one swap ends at fractional price just below tick", async () => {
    pool = await createPool(3e3 /* MEDIUM */, 1);
    const sqrtTickMath = await (await import_hardhat2.ethers.getContractFactory("TickMathTest")).deploy();
    const swapMath = await (await import_hardhat2.ethers.getContractFactory("SwapMathTest")).deploy();
    const p0 = (await sqrtTickMath.getSqrtRatioAtTick(-24081)).add(1);
    await pool.initialize(p0);
    (0, import_chai.expect)(await pool.liquidity(), "current pool liquidity is 1").to.eq(0);
    (0, import_chai.expect)((await pool.slot0()).tick, "pool tick is -24081").to.eq(-24081);
    const liquidity = expandTo18Decimals(1e3);
    await mint(wallet.address, -24082, -24080, liquidity);
    (0, import_chai.expect)(await pool.liquidity(), "current pool liquidity is now liquidity + 1").to.eq(liquidity);
    await mint(wallet.address, -24082, -24081, liquidity);
    (0, import_chai.expect)(await pool.liquidity(), "current pool liquidity is still liquidity + 1").to.eq(liquidity);
    {
      const { feeAmount: feeAmount2, amountIn, amountOut, sqrtQ } = await swapMath.computeSwapStep(
        p0,
        p0.sub(1),
        liquidity,
        3,
        3e3 /* MEDIUM */
      );
      (0, import_chai.expect)(sqrtQ, "price moves").to.eq(p0.sub(1));
      (0, import_chai.expect)(feeAmount2, "fee amount is 1").to.eq(1);
      (0, import_chai.expect)(amountIn, "amount in is 1").to.eq(1);
      (0, import_chai.expect)(amountOut, "zero amount out").to.eq(0);
    }
    await (0, import_chai.expect)(swapExact0For1(3, wallet.address)).to.emit(token0, "Transfer").withArgs(wallet.address, pool.address, 3).to.not.emit(token1, "Transfer");
    const { tick, sqrtPriceX96 } = await pool.slot0();
    (0, import_chai.expect)(tick, "pool is at the next tick").to.eq(-24082);
    (0, import_chai.expect)(sqrtPriceX96, "pool price is still on the p0 boundary").to.eq(p0.sub(1));
    (0, import_chai.expect)(await pool.liquidity(), "pool has run tick transition and liquidity changed").to.eq(liquidity.mul(2));
  });
  describe("#flash", () => {
    it("fails if not initialized", async () => {
      await (0, import_chai.expect)(flash(100, 200, other.address)).to.be.reverted;
      await (0, import_chai.expect)(flash(100, 0, other.address)).to.be.reverted;
      await (0, import_chai.expect)(flash(0, 200, other.address)).to.be.reverted;
    });
    it("fails if no liquidity", async () => {
      await pool.initialize(encodePriceSqrt(1, 1));
      await (0, import_chai.expect)(flash(100, 200, other.address)).to.be.revertedWith("L");
      await (0, import_chai.expect)(flash(100, 0, other.address)).to.be.revertedWith("L");
      await (0, import_chai.expect)(flash(0, 200, other.address)).to.be.revertedWith("L");
    });
    describe("after liquidity added", () => {
      let balance0;
      let balance1;
      beforeEach("add some tokens", async () => {
        await initializeAtZeroTick(pool);
        [balance0, balance1] = await Promise.all([token0.balanceOf(pool.address), token1.balanceOf(pool.address)]);
      });
      describe("fee off", () => {
        it("emits an event", async () => {
          await (0, import_chai.expect)(flash(1001, 2001, other.address)).to.emit(pool, "Flash").withArgs(swapTarget.address, other.address, 1001, 2001, 4, 7);
        });
        it("transfers the amount0 to the recipient", async () => {
          await (0, import_chai.expect)(flash(100, 200, other.address)).to.emit(token0, "Transfer").withArgs(pool.address, other.address, 100);
        });
        it("transfers the amount1 to the recipient", async () => {
          await (0, import_chai.expect)(flash(100, 200, other.address)).to.emit(token1, "Transfer").withArgs(pool.address, other.address, 200);
        });
        it("can flash only token0", async () => {
          await (0, import_chai.expect)(flash(101, 0, other.address)).to.emit(token0, "Transfer").withArgs(pool.address, other.address, 101).to.not.emit(token1, "Transfer");
        });
        it("can flash only token1", async () => {
          await (0, import_chai.expect)(flash(0, 102, other.address)).to.emit(token1, "Transfer").withArgs(pool.address, other.address, 102).to.not.emit(token0, "Transfer");
        });
        it("can flash entire token balance", async () => {
          await (0, import_chai.expect)(flash(balance0, balance1, other.address)).to.emit(token0, "Transfer").withArgs(pool.address, other.address, balance0).to.emit(token1, "Transfer").withArgs(pool.address, other.address, balance1);
        });
        it("no-op if both amounts are 0", async () => {
          await (0, import_chai.expect)(flash(0, 0, other.address)).to.not.emit(token0, "Transfer").to.not.emit(token1, "Transfer");
        });
        it("fails if flash amount is greater than token balance", async () => {
          await (0, import_chai.expect)(flash(balance0.add(1), balance1, other.address)).to.be.reverted;
          await (0, import_chai.expect)(flash(balance0, balance1.add(1), other.address)).to.be.reverted;
        });
        it("calls the flash callback on the sender with correct fee amounts", async () => {
          await (0, import_chai.expect)(flash(1001, 2002, other.address)).to.emit(swapTarget, "FlashCallback").withArgs(4, 7);
        });
        it("increases the fee growth by the expected amount", async () => {
          await flash(1001, 2002, other.address);
          (0, import_chai.expect)(await pool.feeGrowthGlobal0X128()).to.eq(
            import_ethers3.BigNumber.from(4).mul(import_ethers3.BigNumber.from(2).pow(128)).div(expandTo18Decimals(2))
          );
          (0, import_chai.expect)(await pool.feeGrowthGlobal1X128()).to.eq(
            import_ethers3.BigNumber.from(7).mul(import_ethers3.BigNumber.from(2).pow(128)).div(expandTo18Decimals(2))
          );
        });
        it("fails if original balance not returned in either token", async () => {
          await (0, import_chai.expect)(flash(1e3, 0, other.address, 999, 0)).to.be.reverted;
          await (0, import_chai.expect)(flash(0, 1e3, other.address, 0, 999)).to.be.reverted;
        });
        it("fails if underpays either token", async () => {
          await (0, import_chai.expect)(flash(1e3, 0, other.address, 1002, 0)).to.be.reverted;
          await (0, import_chai.expect)(flash(0, 1e3, other.address, 0, 1002)).to.be.reverted;
        });
        it("allows donating token0", async () => {
          await (0, import_chai.expect)(flash(0, 0, import_ethers3.constants.AddressZero, 567, 0)).to.emit(token0, "Transfer").withArgs(wallet.address, pool.address, 567).to.not.emit(token1, "Transfer");
          (0, import_chai.expect)(await pool.feeGrowthGlobal0X128()).to.eq(
            import_ethers3.BigNumber.from(567).mul(import_ethers3.BigNumber.from(2).pow(128)).div(expandTo18Decimals(2))
          );
        });
        it("allows donating token1", async () => {
          await (0, import_chai.expect)(flash(0, 0, import_ethers3.constants.AddressZero, 0, 678)).to.emit(token1, "Transfer").withArgs(wallet.address, pool.address, 678).to.not.emit(token0, "Transfer");
          (0, import_chai.expect)(await pool.feeGrowthGlobal1X128()).to.eq(
            import_ethers3.BigNumber.from(678).mul(import_ethers3.BigNumber.from(2).pow(128)).div(expandTo18Decimals(2))
          );
        });
        it("allows donating token0 and token1 together", async () => {
          await (0, import_chai.expect)(flash(0, 0, import_ethers3.constants.AddressZero, 789, 1234)).to.emit(token0, "Transfer").withArgs(wallet.address, pool.address, 789).to.emit(token1, "Transfer").withArgs(wallet.address, pool.address, 1234);
          (0, import_chai.expect)(await pool.feeGrowthGlobal0X128()).to.eq(
            import_ethers3.BigNumber.from(789).mul(import_ethers3.BigNumber.from(2).pow(128)).div(expandTo18Decimals(2))
          );
          (0, import_chai.expect)(await pool.feeGrowthGlobal1X128()).to.eq(
            import_ethers3.BigNumber.from(1234).mul(import_ethers3.BigNumber.from(2).pow(128)).div(expandTo18Decimals(2))
          );
        });
      });
      describe("fee on", () => {
        beforeEach("turn protocol fee on", async () => {
          await pool.setFeeProtocol(6, 6);
        });
        it("emits an event", async () => {
          await (0, import_chai.expect)(flash(1001, 2001, other.address)).to.emit(pool, "Flash").withArgs(swapTarget.address, other.address, 1001, 2001, 4, 7);
        });
        it("increases the fee growth by the expected amount", async () => {
          await flash(2002, 4004, other.address);
          const { token0: token0ProtocolFees, token1: token1ProtocolFees } = await pool.protocolFees();
          (0, import_chai.expect)(token0ProtocolFees).to.eq(1);
          (0, import_chai.expect)(token1ProtocolFees).to.eq(2);
          (0, import_chai.expect)(await pool.feeGrowthGlobal0X128()).to.eq(
            import_ethers3.BigNumber.from(6).mul(import_ethers3.BigNumber.from(2).pow(128)).div(expandTo18Decimals(2))
          );
          (0, import_chai.expect)(await pool.feeGrowthGlobal1X128()).to.eq(
            import_ethers3.BigNumber.from(11).mul(import_ethers3.BigNumber.from(2).pow(128)).div(expandTo18Decimals(2))
          );
        });
        it("allows donating token0", async () => {
          await (0, import_chai.expect)(flash(0, 0, import_ethers3.constants.AddressZero, 567, 0)).to.emit(token0, "Transfer").withArgs(wallet.address, pool.address, 567).to.not.emit(token1, "Transfer");
          const { token0: token0ProtocolFees } = await pool.protocolFees();
          (0, import_chai.expect)(token0ProtocolFees).to.eq(94);
          (0, import_chai.expect)(await pool.feeGrowthGlobal0X128()).to.eq(
            import_ethers3.BigNumber.from(473).mul(import_ethers3.BigNumber.from(2).pow(128)).div(expandTo18Decimals(2))
          );
        });
        it("allows donating token1", async () => {
          await (0, import_chai.expect)(flash(0, 0, import_ethers3.constants.AddressZero, 0, 678)).to.emit(token1, "Transfer").withArgs(wallet.address, pool.address, 678).to.not.emit(token0, "Transfer");
          const { token1: token1ProtocolFees } = await pool.protocolFees();
          (0, import_chai.expect)(token1ProtocolFees).to.eq(113);
          (0, import_chai.expect)(await pool.feeGrowthGlobal1X128()).to.eq(
            import_ethers3.BigNumber.from(565).mul(import_ethers3.BigNumber.from(2).pow(128)).div(expandTo18Decimals(2))
          );
        });
        it("allows donating token0 and token1 together", async () => {
          await (0, import_chai.expect)(flash(0, 0, import_ethers3.constants.AddressZero, 789, 1234)).to.emit(token0, "Transfer").withArgs(wallet.address, pool.address, 789).to.emit(token1, "Transfer").withArgs(wallet.address, pool.address, 1234);
          const { token0: token0ProtocolFees, token1: token1ProtocolFees } = await pool.protocolFees();
          (0, import_chai.expect)(token0ProtocolFees).to.eq(131);
          (0, import_chai.expect)(token1ProtocolFees).to.eq(205);
          (0, import_chai.expect)(await pool.feeGrowthGlobal0X128()).to.eq(
            import_ethers3.BigNumber.from(658).mul(import_ethers3.BigNumber.from(2).pow(128)).div(expandTo18Decimals(2))
          );
          (0, import_chai.expect)(await pool.feeGrowthGlobal1X128()).to.eq(
            import_ethers3.BigNumber.from(1029).mul(import_ethers3.BigNumber.from(2).pow(128)).div(expandTo18Decimals(2))
          );
        });
      });
    });
  });
  describe("#increaseObservationCardinalityNext", () => {
    it("cannot be called before initialization", async () => {
      await (0, import_chai.expect)(pool.increaseObservationCardinalityNext(2)).to.be.reverted;
    });
    describe("after initialization", () => {
      beforeEach("initialize the pool", () => pool.initialize(encodePriceSqrt(1, 1)));
      it("oracle starting state after initialization", async () => {
        const { observationCardinality, observationIndex, observationCardinalityNext } = await pool.slot0();
        (0, import_chai.expect)(observationCardinality).to.eq(1);
        (0, import_chai.expect)(observationIndex).to.eq(0);
        (0, import_chai.expect)(observationCardinalityNext).to.eq(1);
        const {
          secondsPerLiquidityCumulativeX128,
          tickCumulative,
          initialized,
          blockTimestamp
        } = await pool.observations(0);
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq(0);
        (0, import_chai.expect)(tickCumulative).to.eq(0);
        (0, import_chai.expect)(initialized).to.eq(true);
        (0, import_chai.expect)(blockTimestamp).to.eq(TEST_POOL_START_TIME);
      });
      it("increases observation cardinality next", async () => {
        await pool.increaseObservationCardinalityNext(2);
        const { observationCardinality, observationIndex, observationCardinalityNext } = await pool.slot0();
        (0, import_chai.expect)(observationCardinality).to.eq(1);
        (0, import_chai.expect)(observationIndex).to.eq(0);
        (0, import_chai.expect)(observationCardinalityNext).to.eq(2);
      });
      it("is no op if target is already exceeded", async () => {
        await pool.increaseObservationCardinalityNext(5);
        await pool.increaseObservationCardinalityNext(3);
        const { observationCardinality, observationIndex, observationCardinalityNext } = await pool.slot0();
        (0, import_chai.expect)(observationCardinality).to.eq(1);
        (0, import_chai.expect)(observationIndex).to.eq(0);
        (0, import_chai.expect)(observationCardinalityNext).to.eq(5);
      });
    });
  });
  describe("#setFeeProtocol", () => {
    beforeEach("initialize the pool", async () => {
      await pool.initialize(encodePriceSqrt(1, 1));
    });
    it("can only be called by factory owner", async () => {
      await (0, import_chai.expect)(pool.connect(other).setFeeProtocol(5, 5)).to.be.reverted;
    });
    it("fails if fee is lt 4 or gt 10", async () => {
      await (0, import_chai.expect)(pool.setFeeProtocol(3, 3)).to.be.reverted;
      await (0, import_chai.expect)(pool.setFeeProtocol(6, 3)).to.be.reverted;
      await (0, import_chai.expect)(pool.setFeeProtocol(3, 6)).to.be.reverted;
      await (0, import_chai.expect)(pool.setFeeProtocol(11, 11)).to.be.reverted;
      await (0, import_chai.expect)(pool.setFeeProtocol(6, 11)).to.be.reverted;
      await (0, import_chai.expect)(pool.setFeeProtocol(11, 6)).to.be.reverted;
    });
    it("succeeds for fee of 4", async () => {
      await pool.setFeeProtocol(4, 4);
    });
    it("succeeds for fee of 10", async () => {
      await pool.setFeeProtocol(10, 10);
    });
    it("sets protocol fee", async () => {
      await pool.setFeeProtocol(7, 7);
      (0, import_chai.expect)((await pool.slot0()).feeProtocol).to.eq(119);
    });
    it("can change protocol fee", async () => {
      await pool.setFeeProtocol(7, 7);
      await pool.setFeeProtocol(5, 8);
      (0, import_chai.expect)((await pool.slot0()).feeProtocol).to.eq(133);
    });
    it("can turn off protocol fee", async () => {
      await pool.setFeeProtocol(4, 4);
      await pool.setFeeProtocol(0, 0);
      (0, import_chai.expect)((await pool.slot0()).feeProtocol).to.eq(0);
    });
    it("emits an event when turned on", async () => {
      await (0, import_chai.expect)(pool.setFeeProtocol(7, 7)).to.be.emit(pool, "SetFeeProtocol").withArgs(0, 0, 7, 7);
    });
    it("emits an event when turned off", async () => {
      await pool.setFeeProtocol(7, 5);
      await (0, import_chai.expect)(pool.setFeeProtocol(0, 0)).to.be.emit(pool, "SetFeeProtocol").withArgs(7, 5, 0, 0);
    });
    it("emits an event when changed", async () => {
      await pool.setFeeProtocol(4, 10);
      await (0, import_chai.expect)(pool.setFeeProtocol(6, 8)).to.be.emit(pool, "SetFeeProtocol").withArgs(4, 10, 6, 8);
    });
    it("emits an event when unchanged", async () => {
      await pool.setFeeProtocol(5, 9);
      await (0, import_chai.expect)(pool.setFeeProtocol(5, 9)).to.be.emit(pool, "SetFeeProtocol").withArgs(5, 9, 5, 9);
    });
  });
  describe("#lock", () => {
    beforeEach("initialize the pool", async () => {
      await pool.initialize(encodePriceSqrt(1, 1));
      await mint(wallet.address, minTick, maxTick, expandTo18Decimals(1));
    });
    it("cannot reenter from swap callback", async () => {
      const reentrant = await (await import_hardhat2.ethers.getContractFactory("TestUniswapV3ReentrantCallee")).deploy();
      await (0, import_chai.expect)(reentrant.swapToReenter(pool.address)).to.be.revertedWith("Unable to reenter");
    });
  });
  describe("#snapshotCumulativesInside", () => {
    const tickLower = -TICK_SPACINGS[3e3 /* MEDIUM */];
    const tickUpper = TICK_SPACINGS[3e3 /* MEDIUM */];
    const tickSpacing2 = TICK_SPACINGS[3e3 /* MEDIUM */];
    beforeEach(async () => {
      await pool.initialize(encodePriceSqrt(1, 1));
      await mint(wallet.address, tickLower, tickUpper, 10);
    });
    it("throws if ticks are in reverse order", async () => {
      await (0, import_chai.expect)(pool.snapshotCumulativesInside(tickUpper, tickLower)).to.be.reverted;
    });
    it("throws if ticks are the same", async () => {
      await (0, import_chai.expect)(pool.snapshotCumulativesInside(tickUpper, tickUpper)).to.be.reverted;
    });
    it("throws if tick lower is too low", async () => {
      await (0, import_chai.expect)(pool.snapshotCumulativesInside(getMinTick(tickSpacing2) - 1, tickUpper)).be.reverted;
    });
    it("throws if tick upper is too high", async () => {
      await (0, import_chai.expect)(pool.snapshotCumulativesInside(tickLower, getMaxTick(tickSpacing2) + 1)).be.reverted;
    });
    it("throws if tick lower is not initialized", async () => {
      await (0, import_chai.expect)(pool.snapshotCumulativesInside(tickLower - tickSpacing2, tickUpper)).to.be.reverted;
    });
    it("throws if tick upper is not initialized", async () => {
      await (0, import_chai.expect)(pool.snapshotCumulativesInside(tickLower, tickUpper + tickSpacing2)).to.be.reverted;
    });
    it("is zero immediately after initialize", async () => {
      const {
        secondsPerLiquidityInsideX128,
        tickCumulativeInside,
        secondsInside
      } = await pool.snapshotCumulativesInside(tickLower, tickUpper);
      (0, import_chai.expect)(secondsPerLiquidityInsideX128).to.eq(0);
      (0, import_chai.expect)(tickCumulativeInside).to.eq(0);
      (0, import_chai.expect)(secondsInside).to.eq(0);
    });
    it("increases by expected amount when time elapses in the range", async () => {
      await pool.advanceTime(5);
      const {
        secondsPerLiquidityInsideX128,
        tickCumulativeInside,
        secondsInside
      } = await pool.snapshotCumulativesInside(tickLower, tickUpper);
      (0, import_chai.expect)(secondsPerLiquidityInsideX128).to.eq(import_ethers3.BigNumber.from(5).shl(128).div(10));
      (0, import_chai.expect)(tickCumulativeInside, "tickCumulativeInside").to.eq(0);
      (0, import_chai.expect)(secondsInside).to.eq(5);
    });
    it("does not account for time increase above range", async () => {
      await pool.advanceTime(5);
      await swapToHigherPrice(encodePriceSqrt(2, 1), wallet.address);
      await pool.advanceTime(7);
      const {
        secondsPerLiquidityInsideX128,
        tickCumulativeInside,
        secondsInside
      } = await pool.snapshotCumulativesInside(tickLower, tickUpper);
      (0, import_chai.expect)(secondsPerLiquidityInsideX128).to.eq(import_ethers3.BigNumber.from(5).shl(128).div(10));
      (0, import_chai.expect)(tickCumulativeInside, "tickCumulativeInside").to.eq(0);
      (0, import_chai.expect)(secondsInside).to.eq(5);
    });
    it("does not account for time increase below range", async () => {
      await pool.advanceTime(5);
      await swapToLowerPrice(encodePriceSqrt(1, 2), wallet.address);
      await pool.advanceTime(7);
      const {
        secondsPerLiquidityInsideX128,
        tickCumulativeInside,
        secondsInside
      } = await pool.snapshotCumulativesInside(tickLower, tickUpper);
      (0, import_chai.expect)(secondsPerLiquidityInsideX128).to.eq(import_ethers3.BigNumber.from(5).shl(128).div(10));
      (0, import_chai.expect)(tickCumulativeInside, "tickCumulativeInside").to.eq(0);
      (0, import_chai.expect)(secondsInside).to.eq(5);
    });
    it("time increase below range is not counted", async () => {
      await swapToLowerPrice(encodePriceSqrt(1, 2), wallet.address);
      await pool.advanceTime(5);
      await swapToHigherPrice(encodePriceSqrt(1, 1), wallet.address);
      await pool.advanceTime(7);
      const {
        secondsPerLiquidityInsideX128,
        tickCumulativeInside,
        secondsInside
      } = await pool.snapshotCumulativesInside(tickLower, tickUpper);
      (0, import_chai.expect)(secondsPerLiquidityInsideX128).to.eq(import_ethers3.BigNumber.from(7).shl(128).div(10));
      (0, import_chai.expect)(tickCumulativeInside, "tickCumulativeInside").to.eq(0);
      (0, import_chai.expect)(secondsInside).to.eq(7);
    });
    it("time increase above range is not counted", async () => {
      await swapToHigherPrice(encodePriceSqrt(2, 1), wallet.address);
      await pool.advanceTime(5);
      await swapToLowerPrice(encodePriceSqrt(1, 1), wallet.address);
      await pool.advanceTime(7);
      const {
        secondsPerLiquidityInsideX128,
        tickCumulativeInside,
        secondsInside
      } = await pool.snapshotCumulativesInside(tickLower, tickUpper);
      (0, import_chai.expect)(secondsPerLiquidityInsideX128).to.eq(import_ethers3.BigNumber.from(7).shl(128).div(10));
      (0, import_chai.expect)((await pool.slot0()).tick).to.eq(-1);
      (0, import_chai.expect)(tickCumulativeInside, "tickCumulativeInside").to.eq(-7);
      (0, import_chai.expect)(secondsInside).to.eq(7);
    });
    it("positions minted after time spent", async () => {
      await pool.advanceTime(5);
      await mint(wallet.address, tickUpper, getMaxTick(tickSpacing2), 15);
      await swapToHigherPrice(encodePriceSqrt(2, 1), wallet.address);
      await pool.advanceTime(8);
      const {
        secondsPerLiquidityInsideX128,
        tickCumulativeInside,
        secondsInside
      } = await pool.snapshotCumulativesInside(tickUpper, getMaxTick(tickSpacing2));
      (0, import_chai.expect)(secondsPerLiquidityInsideX128).to.eq(import_ethers3.BigNumber.from(8).shl(128).div(15));
      (0, import_chai.expect)(tickCumulativeInside, "tickCumulativeInside").to.eq(55448);
      (0, import_chai.expect)(secondsInside).to.eq(8);
    });
    it("overlapping liquidity is aggregated", async () => {
      await mint(wallet.address, tickLower, getMaxTick(tickSpacing2), 15);
      await pool.advanceTime(5);
      await swapToHigherPrice(encodePriceSqrt(2, 1), wallet.address);
      await pool.advanceTime(8);
      const {
        secondsPerLiquidityInsideX128,
        tickCumulativeInside,
        secondsInside
      } = await pool.snapshotCumulativesInside(tickLower, tickUpper);
      (0, import_chai.expect)(secondsPerLiquidityInsideX128).to.eq(import_ethers3.BigNumber.from(5).shl(128).div(25));
      (0, import_chai.expect)(tickCumulativeInside, "tickCumulativeInside").to.eq(0);
      (0, import_chai.expect)(secondsInside).to.eq(5);
    });
    it("relative behavior of snapshots", async () => {
      await pool.advanceTime(5);
      await mint(wallet.address, getMinTick(tickSpacing2), tickLower, 15);
      const {
        secondsPerLiquidityInsideX128: secondsPerLiquidityInsideX128Start,
        tickCumulativeInside: tickCumulativeInsideStart,
        secondsInside: secondsInsideStart
      } = await pool.snapshotCumulativesInside(getMinTick(tickSpacing2), tickLower);
      await pool.advanceTime(8);
      await swapToLowerPrice(encodePriceSqrt(1, 2), wallet.address);
      await pool.advanceTime(3);
      const {
        secondsPerLiquidityInsideX128,
        tickCumulativeInside,
        secondsInside
      } = await pool.snapshotCumulativesInside(getMinTick(tickSpacing2), tickLower);
      const expectedDiffSecondsPerLiquidity = import_ethers3.BigNumber.from(3).shl(128).div(15);
      (0, import_chai.expect)(secondsPerLiquidityInsideX128.sub(secondsPerLiquidityInsideX128Start)).to.eq(
        expectedDiffSecondsPerLiquidity
      );
      (0, import_chai.expect)(secondsPerLiquidityInsideX128).to.not.eq(expectedDiffSecondsPerLiquidity);
      (0, import_chai.expect)(tickCumulativeInside.sub(tickCumulativeInsideStart), "tickCumulativeInside").to.eq(-20796);
      (0, import_chai.expect)(secondsInside - secondsInsideStart).to.eq(3);
      (0, import_chai.expect)(secondsInside).to.not.eq(3);
    });
  });
  describe("fees overflow scenarios", async () => {
    it("up to max uint 128", async () => {
      await pool.initialize(encodePriceSqrt(1, 1));
      await mint(wallet.address, minTick, maxTick, 1);
      await flash(0, 0, wallet.address, MaxUint128, MaxUint128);
      const [feeGrowthGlobal0X128, feeGrowthGlobal1X128] = await Promise.all([
        pool.feeGrowthGlobal0X128(),
        pool.feeGrowthGlobal1X128()
      ]);
      (0, import_chai.expect)(feeGrowthGlobal0X128).to.eq(MaxUint128.shl(128));
      (0, import_chai.expect)(feeGrowthGlobal1X128).to.eq(MaxUint128.shl(128));
      await pool.burn(minTick, maxTick, 0);
      const { amount0, amount1 } = await pool.callStatic.collect(
        wallet.address,
        minTick,
        maxTick,
        MaxUint128,
        MaxUint128
      );
      (0, import_chai.expect)(amount0).to.eq(MaxUint128);
      (0, import_chai.expect)(amount1).to.eq(MaxUint128);
    });
    it("overflow max uint 128", async () => {
      await pool.initialize(encodePriceSqrt(1, 1));
      await mint(wallet.address, minTick, maxTick, 1);
      await flash(0, 0, wallet.address, MaxUint128, MaxUint128);
      await flash(0, 0, wallet.address, 1, 1);
      const [feeGrowthGlobal0X128, feeGrowthGlobal1X128] = await Promise.all([
        pool.feeGrowthGlobal0X128(),
        pool.feeGrowthGlobal1X128()
      ]);
      (0, import_chai.expect)(feeGrowthGlobal0X128).to.eq(0);
      (0, import_chai.expect)(feeGrowthGlobal1X128).to.eq(0);
      await pool.burn(minTick, maxTick, 0);
      const { amount0, amount1 } = await pool.callStatic.collect(
        wallet.address,
        minTick,
        maxTick,
        MaxUint128,
        MaxUint128
      );
      (0, import_chai.expect)(amount0).to.eq(0);
      (0, import_chai.expect)(amount1).to.eq(0);
    });
    it("overflow max uint 128 after poke burns fees owed to 0", async () => {
      await pool.initialize(encodePriceSqrt(1, 1));
      await mint(wallet.address, minTick, maxTick, 1);
      await flash(0, 0, wallet.address, MaxUint128, MaxUint128);
      await pool.burn(minTick, maxTick, 0);
      await flash(0, 0, wallet.address, 1, 1);
      await pool.burn(minTick, maxTick, 0);
      const { amount0, amount1 } = await pool.callStatic.collect(
        wallet.address,
        minTick,
        maxTick,
        MaxUint128,
        MaxUint128
      );
      (0, import_chai.expect)(amount0).to.eq(0);
      (0, import_chai.expect)(amount1).to.eq(0);
    });
    it("two positions at the same snapshot", async () => {
      await pool.initialize(encodePriceSqrt(1, 1));
      await mint(wallet.address, minTick, maxTick, 1);
      await mint(other.address, minTick, maxTick, 1);
      await flash(0, 0, wallet.address, MaxUint128, 0);
      await flash(0, 0, wallet.address, MaxUint128, 0);
      const feeGrowthGlobal0X128 = await pool.feeGrowthGlobal0X128();
      (0, import_chai.expect)(feeGrowthGlobal0X128).to.eq(MaxUint128.shl(128));
      await flash(0, 0, wallet.address, 2, 0);
      await pool.burn(minTick, maxTick, 0);
      await pool.connect(other).burn(minTick, maxTick, 0);
      let { amount0 } = await pool.callStatic.collect(wallet.address, minTick, maxTick, MaxUint128, MaxUint128);
      (0, import_chai.expect)(amount0, "amount0 of wallet").to.eq(0);
      ({ amount0 } = await pool.connect(other).callStatic.collect(other.address, minTick, maxTick, MaxUint128, MaxUint128));
      (0, import_chai.expect)(amount0, "amount0 of other").to.eq(0);
    });
    it("two positions 1 wei of fees apart overflows exactly once", async () => {
      await pool.initialize(encodePriceSqrt(1, 1));
      await mint(wallet.address, minTick, maxTick, 1);
      await flash(0, 0, wallet.address, 1, 0);
      await mint(other.address, minTick, maxTick, 1);
      await flash(0, 0, wallet.address, MaxUint128, 0);
      await flash(0, 0, wallet.address, MaxUint128, 0);
      const feeGrowthGlobal0X128 = await pool.feeGrowthGlobal0X128();
      (0, import_chai.expect)(feeGrowthGlobal0X128).to.eq(0);
      await flash(0, 0, wallet.address, 2, 0);
      await pool.burn(minTick, maxTick, 0);
      await pool.connect(other).burn(minTick, maxTick, 0);
      let { amount0 } = await pool.callStatic.collect(wallet.address, minTick, maxTick, MaxUint128, MaxUint128);
      (0, import_chai.expect)(amount0, "amount0 of wallet").to.eq(1);
      ({ amount0 } = await pool.connect(other).callStatic.collect(other.address, minTick, maxTick, MaxUint128, MaxUint128));
      (0, import_chai.expect)(amount0, "amount0 of other").to.eq(0);
    });
  });
  describe("swap underpayment tests", () => {
    let underpay;
    beforeEach("deploy swap test", async () => {
      const underpayFactory = await import_hardhat2.ethers.getContractFactory("TestUniswapV3SwapPay");
      underpay = await underpayFactory.deploy();
      await token0.approve(underpay.address, import_ethers3.constants.MaxUint256);
      await token1.approve(underpay.address, import_ethers3.constants.MaxUint256);
      await pool.initialize(encodePriceSqrt(1, 1));
      await mint(wallet.address, minTick, maxTick, expandTo18Decimals(1));
    });
    it("underpay zero for one and exact in", async () => {
      await (0, import_chai.expect)(
        underpay.swap(pool.address, wallet.address, true, MIN_SQRT_RATIO.add(1), 1e3, 1, 0)
      ).to.be.revertedWith("IIA");
    });
    it("pay in the wrong token zero for one and exact in", async () => {
      await (0, import_chai.expect)(
        underpay.swap(pool.address, wallet.address, true, MIN_SQRT_RATIO.add(1), 1e3, 0, 2e3)
      ).to.be.revertedWith("IIA");
    });
    it("overpay zero for one and exact in", async () => {
      await (0, import_chai.expect)(
        underpay.swap(pool.address, wallet.address, true, MIN_SQRT_RATIO.add(1), 1e3, 2e3, 0)
      ).to.not.be.revertedWith("IIA");
    });
    it("underpay zero for one and exact out", async () => {
      await (0, import_chai.expect)(
        underpay.swap(pool.address, wallet.address, true, MIN_SQRT_RATIO.add(1), -1e3, 1, 0)
      ).to.be.revertedWith("IIA");
    });
    it("pay in the wrong token zero for one and exact out", async () => {
      await (0, import_chai.expect)(
        underpay.swap(pool.address, wallet.address, true, MIN_SQRT_RATIO.add(1), -1e3, 0, 2e3)
      ).to.be.revertedWith("IIA");
    });
    it("overpay zero for one and exact out", async () => {
      await (0, import_chai.expect)(
        underpay.swap(pool.address, wallet.address, true, MIN_SQRT_RATIO.add(1), -1e3, 2e3, 0)
      ).to.not.be.revertedWith("IIA");
    });
    it("underpay one for zero and exact in", async () => {
      await (0, import_chai.expect)(
        underpay.swap(pool.address, wallet.address, false, MAX_SQRT_RATIO.sub(1), 1e3, 0, 1)
      ).to.be.revertedWith("IIA");
    });
    it("pay in the wrong token one for zero and exact in", async () => {
      await (0, import_chai.expect)(
        underpay.swap(pool.address, wallet.address, false, MAX_SQRT_RATIO.sub(1), 1e3, 2e3, 0)
      ).to.be.revertedWith("IIA");
    });
    it("overpay one for zero and exact in", async () => {
      await (0, import_chai.expect)(
        underpay.swap(pool.address, wallet.address, false, MAX_SQRT_RATIO.sub(1), 1e3, 0, 2e3)
      ).to.not.be.revertedWith("IIA");
    });
    it("underpay one for zero and exact out", async () => {
      await (0, import_chai.expect)(
        underpay.swap(pool.address, wallet.address, false, MAX_SQRT_RATIO.sub(1), -1e3, 0, 1)
      ).to.be.revertedWith("IIA");
    });
    it("pay in the wrong token one for zero and exact out", async () => {
      await (0, import_chai.expect)(
        underpay.swap(pool.address, wallet.address, false, MAX_SQRT_RATIO.sub(1), -1e3, 2e3, 0)
      ).to.be.revertedWith("IIA");
    });
    it("overpay one for zero and exact out", async () => {
      await (0, import_chai.expect)(
        underpay.swap(pool.address, wallet.address, false, MAX_SQRT_RATIO.sub(1), -1e3, 0, 2e3)
      ).to.not.be.revertedWith("IIA");
    });
  });
});
