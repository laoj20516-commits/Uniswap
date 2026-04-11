"use strict";

// test/Oracle.spec.ts
var import_ethers4 = require("ethers");
var import_hardhat2 = require("hardhat");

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
var TEST_POOL_START_TIME = 1601906400;

// test/shared/snapshotGasCost.ts
var import_ethers2 = require("ethers");
async function snapshotGasCost(x) {
  const resolved = await x;
  if ("deployTransaction" in resolved) {
    const receipt = await resolved.deployTransaction.wait();
    (0, import_chai.expect)(receipt.gasUsed.toNumber()).toMatchSnapshot();
  } else if ("wait" in resolved) {
    const waited = await resolved.wait();
    (0, import_chai.expect)(waited.gasUsed.toNumber()).toMatchSnapshot();
  } else if (import_ethers2.BigNumber.isBigNumber(resolved)) {
    (0, import_chai.expect)(resolved.toNumber()).toMatchSnapshot();
  }
}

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
  var div, convertBase, parseNumeric, P = BigNumber6.prototype = { constructor: BigNumber6, toString: null, valueOf: null }, ONE = new BigNumber6(1), DECIMAL_PLACES = 20, ROUNDING_MODE = 4, TO_EXP_NEG = -7, TO_EXP_POS = 21, MIN_EXP = -1e7, MAX_EXP = 1e7, CRYPTO = false, MODULO_MODE = 1, POW_PRECISION = 0, FORMAT = {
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
  function BigNumber6(v, b) {
    var alphabet, c, caseChanged, e, i, isNum, len, str, x = this;
    if (!(x instanceof BigNumber6)) return new BigNumber6(v, b);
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
        x = new BigNumber6(v);
        return round(x, DECIMAL_PLACES + x.e + 1, ROUNDING_MODE);
      }
      str = String(v);
      if (isNum = typeof v == "number") {
        if (v * 0 != 0) return parseNumeric(x, str, isNum, b);
        x.s = 1 / v < 0 ? (str = str.slice(1), -1) : 1;
        if (BigNumber6.DEBUG && str.replace(/^0\.0*|\./, "").length > 15) {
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
      if (isNum && BigNumber6.DEBUG && len > 15 && (v > MAX_SAFE_INTEGER || v !== mathfloor(v))) {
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
  BigNumber6.clone = clone;
  BigNumber6.ROUND_UP = 0;
  BigNumber6.ROUND_DOWN = 1;
  BigNumber6.ROUND_CEIL = 2;
  BigNumber6.ROUND_FLOOR = 3;
  BigNumber6.ROUND_HALF_UP = 4;
  BigNumber6.ROUND_HALF_DOWN = 5;
  BigNumber6.ROUND_HALF_EVEN = 6;
  BigNumber6.ROUND_HALF_CEIL = 7;
  BigNumber6.ROUND_HALF_FLOOR = 8;
  BigNumber6.EUCLID = 9;
  BigNumber6.config = BigNumber6.set = function(obj) {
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
  BigNumber6.isBigNumber = function(v) {
    if (!v || v._isBigNumber !== true) return false;
    if (!BigNumber6.DEBUG) return true;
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
  BigNumber6.maximum = BigNumber6.max = function() {
    return maxOrMin(arguments, -1);
  };
  BigNumber6.minimum = BigNumber6.min = function() {
    return maxOrMin(arguments, 1);
  };
  BigNumber6.random = function() {
    var pow2_53 = 9007199254740992;
    var random53bitInt = Math.random() * pow2_53 & 2097151 ? function() {
      return mathfloor(Math.random() * pow2_53);
    } : function() {
      return (Math.random() * 1073741824 | 0) * 8388608 + (Math.random() * 8388608 | 0);
    };
    return function(dp) {
      var a, b, e, k, v, i = 0, c = [], rand = new BigNumber6(ONE);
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
  BigNumber6.sum = function() {
    var i = 1, args = arguments, sum = new BigNumber6(args[0]);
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
        y = new BigNumber6(baseIn);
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
        return new BigNumber6(
          // Return NaN if either NaN, or both Infinity or 0.
          !x.s || !y.s || (xc ? yc && xc[0] == yc[0] : !yc) ? NaN : (
            // Return ±0 if x is ±0 or y is ±Infinity, or return ±Infinity as y is ±0.
            xc && xc[0] == 0 || !yc ? s * 0 : s / 0
          )
        );
      }
      q = new BigNumber6(s);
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
      n = round(new BigNumber6(n), i, rm);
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
    var k, y, i = 1, x = new BigNumber6(args[0]);
    for (; i < args.length; i++) {
      y = new BigNumber6(args[i]);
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
          if (str != s) return new BigNumber6(s, base);
        }
        if (BigNumber6.DEBUG) {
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
    var x = new BigNumber6(this);
    if (x.s < 0) x.s = 1;
    return x;
  };
  P.comparedTo = function(y, b) {
    return compare(this, new BigNumber6(y, b));
  };
  P.decimalPlaces = P.dp = function(dp, rm) {
    var c, n, v, x = this;
    if (dp != null) {
      intCheck(dp, 0, MAX);
      if (rm == null) rm = ROUNDING_MODE;
      else intCheck(rm, 0, 8);
      return round(new BigNumber6(x), dp + x.e + 1, rm);
    }
    if (!(c = x.c)) return null;
    n = ((v = c.length - 1) - bitFloor(this.e / LOG_BASE)) * LOG_BASE;
    if (v = c[v]) for (; v % 10 == 0; v /= 10, n--) ;
    if (n < 0) n = 0;
    return n;
  };
  P.dividedBy = P.div = function(y, b) {
    return div(this, new BigNumber6(y, b), DECIMAL_PLACES, ROUNDING_MODE);
  };
  P.dividedToIntegerBy = P.idiv = function(y, b) {
    return div(this, new BigNumber6(y, b), 0, 1);
  };
  P.exponentiatedBy = P.pow = function(n, m) {
    var half, isModExp, i, k, more, nIsBig, nIsNeg, nIsOdd, y, x = this;
    n = new BigNumber6(n);
    if (n.c && !n.isInteger()) {
      throw Error(bignumberError + "Exponent not an integer: " + valueOf(n));
    }
    if (m != null) m = new BigNumber6(m);
    nIsBig = n.e > 14;
    if (!x.c || !x.c[0] || x.c[0] == 1 && !x.e && x.c.length == 1 || !n.c || !n.c[0]) {
      y = new BigNumber6(Math.pow(+valueOf(x), nIsBig ? n.s * (2 - isOdd(n)) : +valueOf(n)));
      return m ? y.mod(m) : y;
    }
    nIsNeg = n.s < 0;
    if (m) {
      if (m.c ? !m.c[0] : !m.s) return new BigNumber6(NaN);
      isModExp = !nIsNeg && x.isInteger() && m.isInteger();
      if (isModExp) x = x.mod(m);
    } else if (n.e > 9 && (x.e > 0 || x.e < -1 || (x.e == 0 ? x.c[0] > 1 || nIsBig && x.c[1] >= 24e7 : x.c[0] < 8e13 || nIsBig && x.c[0] <= 9999975e7))) {
      k = x.s < 0 && isOdd(n) ? -0 : 0;
      if (x.e > -1) k = 1 / k;
      return new BigNumber6(nIsNeg ? 1 / k : k);
    } else if (POW_PRECISION) {
      k = mathceil(POW_PRECISION / LOG_BASE + 2);
    }
    if (nIsBig) {
      half = new BigNumber6(0.5);
      if (nIsNeg) n.s = 1;
      nIsOdd = isOdd(n);
    } else {
      i = Math.abs(+valueOf(n));
      nIsOdd = i % 2;
    }
    y = new BigNumber6(ONE);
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
    var n = new BigNumber6(this);
    if (rm == null) rm = ROUNDING_MODE;
    else intCheck(rm, 0, 8);
    return round(n, n.e + 1, rm);
  };
  P.isEqualTo = P.eq = function(y, b) {
    return compare(this, new BigNumber6(y, b)) === 0;
  };
  P.isFinite = function() {
    return !!this.c;
  };
  P.isGreaterThan = P.gt = function(y, b) {
    return compare(this, new BigNumber6(y, b)) > 0;
  };
  P.isGreaterThanOrEqualTo = P.gte = function(y, b) {
    return (b = compare(this, new BigNumber6(y, b))) === 1 || b === 0;
  };
  P.isInteger = function() {
    return !!this.c && bitFloor(this.e / LOG_BASE) > this.c.length - 2;
  };
  P.isLessThan = P.lt = function(y, b) {
    return compare(this, new BigNumber6(y, b)) < 0;
  };
  P.isLessThanOrEqualTo = P.lte = function(y, b) {
    return (b = compare(this, new BigNumber6(y, b))) === -1 || b === 0;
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
    y = new BigNumber6(y, b);
    b = y.s;
    if (!a || !b) return new BigNumber6(NaN);
    if (a != b) {
      y.s = -b;
      return x.plus(y);
    }
    var xe = x.e / LOG_BASE, ye = y.e / LOG_BASE, xc = x.c, yc = y.c;
    if (!xe || !ye) {
      if (!xc || !yc) return xc ? (y.s = -b, y) : new BigNumber6(yc ? x : NaN);
      if (!xc[0] || !yc[0]) {
        return yc[0] ? (y.s = -b, y) : new BigNumber6(xc[0] ? x : (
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
    y = new BigNumber6(y, b);
    if (!x.c || !y.s || y.c && !y.c[0]) {
      return new BigNumber6(NaN);
    } else if (!y.c || x.c && !x.c[0]) {
      return new BigNumber6(x);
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
    var c, e, i, j, k, m, xcL, xlo, xhi, ycL, ylo, yhi, zc, base, sqrtBase, x = this, xc = x.c, yc = (y = new BigNumber6(y, b)).c;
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
    var x = new BigNumber6(this);
    x.s = -x.s || null;
    return x;
  };
  P.plus = function(y, b) {
    var t, x = this, a = x.s;
    y = new BigNumber6(y, b);
    b = y.s;
    if (!a || !b) return new BigNumber6(NaN);
    if (a != b) {
      y.s = -b;
      return x.minus(y);
    }
    var xe = x.e / LOG_BASE, ye = y.e / LOG_BASE, xc = x.c, yc = y.c;
    if (!xe || !ye) {
      if (!xc || !yc) return new BigNumber6(a / 0);
      if (!xc[0] || !yc[0]) return yc[0] ? y : new BigNumber6(xc[0] ? x : a * 0);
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
      return round(new BigNumber6(x), sd, rm);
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
    var m, n, r, rep, t, x = this, c = x.c, s = x.s, e = x.e, dp = DECIMAL_PLACES + 4, half = new BigNumber6("0.5");
    if (s !== 1 || !c || !c[0]) {
      return new BigNumber6(!s || s < 0 && (!c || c[0]) ? NaN : c ? x : 1 / 0);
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
      r = new BigNumber6(n);
    } else {
      r = new BigNumber6(s + "");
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
      n = new BigNumber6(md);
      if (!n.isInteger() && (n.c || n.s !== 1) || n.lt(ONE)) {
        throw Error(bignumberError + "Argument " + (n.isInteger() ? "out of range: " : "not an integer: ") + valueOf(n));
      }
    }
    if (!xc) return new BigNumber6(x);
    d = new BigNumber6(ONE);
    n1 = d0 = new BigNumber6(ONE);
    d1 = n0 = new BigNumber6(ONE);
    s = coeffToString(xc);
    e = d.e = s.length - x.e - 1;
    d.c[0] = POWS_TEN[(exp = e % LOG_BASE) < 0 ? LOG_BASE + exp : exp];
    md = !md || n.comparedTo(d) > 0 ? e > 0 ? d : n1 : n;
    exp = MAX_EXP;
    MAX_EXP = 1 / 0;
    n = new BigNumber6(s);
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
        n = round(new BigNumber6(n), DECIMAL_PLACES + e + 1, ROUNDING_MODE);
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
  if (configObject != null) BigNumber6.set(configObject);
  return BigNumber6;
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
var BigNumber3 = clone();
var bignumber_default = BigNumber3;

// test/shared/utilities.ts
var import_ethers3 = require("ethers");
var MaxUint128 = import_ethers3.BigNumber.from(2).pow(128).sub(1);
var MIN_SQRT_RATIO = import_ethers3.BigNumber.from("4295128739");
var MAX_SQRT_RATIO = import_ethers3.BigNumber.from("1461446703485210103287273052203988822378723970342");
bignumber_default.config({ EXPONENTIAL_AT: 999999, DECIMAL_PLACES: 40 });

// test/Oracle.spec.ts
describe("Oracle", () => {
  let wallet, other;
  let loadFixture;
  before("create fixture loader", async () => {
    ;
    [wallet, other] = await import_hardhat2.ethers.getSigners();
    loadFixture = import_hardhat2.waffle.createFixtureLoader([wallet, other]);
  });
  const oracleFixture = async () => {
    const oracleTestFactory = await import_hardhat2.ethers.getContractFactory("OracleTest");
    return await oracleTestFactory.deploy();
  };
  const initializedOracleFixture = async () => {
    const oracle = await oracleFixture();
    await oracle.initialize({
      time: 0,
      tick: 0,
      liquidity: 0
    });
    return oracle;
  };
  describe("#initialize", () => {
    let oracle;
    beforeEach("deploy test oracle", async () => {
      oracle = await loadFixture(oracleFixture);
    });
    it("index is 0", async () => {
      await oracle.initialize({ liquidity: 1, tick: 1, time: 1 });
      (0, import_chai.expect)(await oracle.index()).to.eq(0);
    });
    it("cardinality is 1", async () => {
      await oracle.initialize({ liquidity: 1, tick: 1, time: 1 });
      (0, import_chai.expect)(await oracle.cardinality()).to.eq(1);
    });
    it("cardinality next is 1", async () => {
      await oracle.initialize({ liquidity: 1, tick: 1, time: 1 });
      (0, import_chai.expect)(await oracle.cardinalityNext()).to.eq(1);
    });
    it("sets first slot timestamp only", async () => {
      await oracle.initialize({ liquidity: 1, tick: 1, time: 1 });
      checkObservationEquals(await oracle.observations(0), {
        initialized: true,
        blockTimestamp: 1,
        tickCumulative: 0,
        secondsPerLiquidityCumulativeX128: 0
      });
    });
    it("gas", async () => {
      await snapshotGasCost(oracle.initialize({ liquidity: 1, tick: 1, time: 1 }));
    });
  });
  describe("#grow", () => {
    let oracle;
    beforeEach("deploy initialized test oracle", async () => {
      oracle = await loadFixture(initializedOracleFixture);
    });
    it("increases the cardinality next for the first call", async () => {
      await oracle.grow(5);
      (0, import_chai.expect)(await oracle.index()).to.eq(0);
      (0, import_chai.expect)(await oracle.cardinality()).to.eq(1);
      (0, import_chai.expect)(await oracle.cardinalityNext()).to.eq(5);
    });
    it("does not touch the first slot", async () => {
      await oracle.grow(5);
      checkObservationEquals(await oracle.observations(0), {
        secondsPerLiquidityCumulativeX128: 0,
        tickCumulative: 0,
        blockTimestamp: 0,
        initialized: true
      });
    });
    it("is no op if oracle is already gte that size", async () => {
      await oracle.grow(5);
      await oracle.grow(3);
      (0, import_chai.expect)(await oracle.index()).to.eq(0);
      (0, import_chai.expect)(await oracle.cardinality()).to.eq(1);
      (0, import_chai.expect)(await oracle.cardinalityNext()).to.eq(5);
    });
    it("adds data to all the slots", async () => {
      await oracle.grow(5);
      for (let i = 1; i < 5; i++) {
        checkObservationEquals(await oracle.observations(i), {
          secondsPerLiquidityCumulativeX128: 0,
          tickCumulative: 0,
          blockTimestamp: 1,
          initialized: false
        });
      }
    });
    it("grow after wrap", async () => {
      await oracle.grow(2);
      await oracle.update({ advanceTimeBy: 2, liquidity: 1, tick: 1 });
      await oracle.update({ advanceTimeBy: 2, liquidity: 1, tick: 1 });
      (0, import_chai.expect)(await oracle.index()).to.eq(0);
      await oracle.grow(3);
      (0, import_chai.expect)(await oracle.index()).to.eq(0);
      (0, import_chai.expect)(await oracle.cardinality()).to.eq(2);
      (0, import_chai.expect)(await oracle.cardinalityNext()).to.eq(3);
    });
    it("gas for growing by 1 slot when index == cardinality - 1", async () => {
      await snapshotGasCost(oracle.grow(2));
    });
    it("gas for growing by 10 slots when index == cardinality - 1", async () => {
      await snapshotGasCost(oracle.grow(11));
    });
    it("gas for growing by 1 slot when index != cardinality - 1", async () => {
      await oracle.grow(2);
      await snapshotGasCost(oracle.grow(3));
    });
    it("gas for growing by 10 slots when index != cardinality - 1", async () => {
      await oracle.grow(2);
      await snapshotGasCost(oracle.grow(12));
    });
  });
  describe("#write", () => {
    let oracle;
    beforeEach("deploy initialized test oracle", async () => {
      oracle = await loadFixture(initializedOracleFixture);
    });
    it("single element array gets overwritten", async () => {
      await oracle.update({ advanceTimeBy: 1, tick: 2, liquidity: 5 });
      (0, import_chai.expect)(await oracle.index()).to.eq(0);
      checkObservationEquals(await oracle.observations(0), {
        initialized: true,
        secondsPerLiquidityCumulativeX128: "340282366920938463463374607431768211456",
        tickCumulative: 0,
        blockTimestamp: 1
      });
      await oracle.update({ advanceTimeBy: 5, tick: -1, liquidity: 8 });
      (0, import_chai.expect)(await oracle.index()).to.eq(0);
      checkObservationEquals(await oracle.observations(0), {
        initialized: true,
        secondsPerLiquidityCumulativeX128: "680564733841876926926749214863536422912",
        tickCumulative: 10,
        blockTimestamp: 6
      });
      await oracle.update({ advanceTimeBy: 3, tick: 2, liquidity: 3 });
      (0, import_chai.expect)(await oracle.index()).to.eq(0);
      checkObservationEquals(await oracle.observations(0), {
        initialized: true,
        secondsPerLiquidityCumulativeX128: "808170621437228850725514692650449502208",
        tickCumulative: 7,
        blockTimestamp: 9
      });
    });
    it("does nothing if time has not changed", async () => {
      await oracle.grow(2);
      await oracle.update({ advanceTimeBy: 1, tick: 3, liquidity: 2 });
      (0, import_chai.expect)(await oracle.index()).to.eq(1);
      await oracle.update({ advanceTimeBy: 0, tick: -5, liquidity: 9 });
      (0, import_chai.expect)(await oracle.index()).to.eq(1);
    });
    it("writes an index if time has changed", async () => {
      await oracle.grow(3);
      await oracle.update({ advanceTimeBy: 6, tick: 3, liquidity: 2 });
      (0, import_chai.expect)(await oracle.index()).to.eq(1);
      await oracle.update({ advanceTimeBy: 4, tick: -5, liquidity: 9 });
      (0, import_chai.expect)(await oracle.index()).to.eq(2);
      checkObservationEquals(await oracle.observations(1), {
        tickCumulative: 0,
        secondsPerLiquidityCumulativeX128: "2041694201525630780780247644590609268736",
        initialized: true,
        blockTimestamp: 6
      });
    });
    it("grows cardinality when writing past", async () => {
      await oracle.grow(2);
      await oracle.grow(4);
      (0, import_chai.expect)(await oracle.cardinality()).to.eq(1);
      await oracle.update({ advanceTimeBy: 3, tick: 5, liquidity: 6 });
      (0, import_chai.expect)(await oracle.cardinality()).to.eq(4);
      await oracle.update({ advanceTimeBy: 4, tick: 6, liquidity: 4 });
      (0, import_chai.expect)(await oracle.cardinality()).to.eq(4);
      (0, import_chai.expect)(await oracle.index()).to.eq(2);
      checkObservationEquals(await oracle.observations(2), {
        secondsPerLiquidityCumulativeX128: "1247702012043441032699040227249816775338",
        tickCumulative: 20,
        initialized: true,
        blockTimestamp: 7
      });
    });
    it("wraps around", async () => {
      await oracle.grow(3);
      await oracle.update({ advanceTimeBy: 3, tick: 1, liquidity: 2 });
      await oracle.update({ advanceTimeBy: 4, tick: 2, liquidity: 3 });
      await oracle.update({ advanceTimeBy: 5, tick: 3, liquidity: 4 });
      (0, import_chai.expect)(await oracle.index()).to.eq(0);
      checkObservationEquals(await oracle.observations(0), {
        secondsPerLiquidityCumulativeX128: "2268549112806256423089164049545121409706",
        tickCumulative: 14,
        initialized: true,
        blockTimestamp: 12
      });
    });
    it("accumulates liquidity", async () => {
      await oracle.grow(4);
      await oracle.update({ advanceTimeBy: 3, tick: 3, liquidity: 2 });
      await oracle.update({ advanceTimeBy: 4, tick: -7, liquidity: 6 });
      await oracle.update({ advanceTimeBy: 5, tick: -2, liquidity: 4 });
      (0, import_chai.expect)(await oracle.index()).to.eq(3);
      checkObservationEquals(await oracle.observations(1), {
        initialized: true,
        tickCumulative: 0,
        secondsPerLiquidityCumulativeX128: "1020847100762815390390123822295304634368",
        blockTimestamp: 3
      });
      checkObservationEquals(await oracle.observations(2), {
        initialized: true,
        tickCumulative: 12,
        secondsPerLiquidityCumulativeX128: "1701411834604692317316873037158841057280",
        blockTimestamp: 7
      });
      checkObservationEquals(await oracle.observations(3), {
        initialized: true,
        tickCumulative: -23,
        secondsPerLiquidityCumulativeX128: "1984980473705474370203018543351981233493",
        blockTimestamp: 12
      });
      checkObservationEquals(await oracle.observations(4), {
        initialized: false,
        tickCumulative: 0,
        secondsPerLiquidityCumulativeX128: 0,
        blockTimestamp: 0
      });
    });
  });
  describe("#observe", () => {
    describe("before initialization", async () => {
      let oracle;
      beforeEach("deploy test oracle", async () => {
        oracle = await loadFixture(oracleFixture);
      });
      const observeSingle = async (secondsAgo) => {
        const {
          tickCumulatives: [tickCumulative],
          secondsPerLiquidityCumulativeX128s: [secondsPerLiquidityCumulativeX128]
        } = await oracle.observe([secondsAgo]);
        return { secondsPerLiquidityCumulativeX128, tickCumulative };
      };
      it("fails before initialize", async () => {
        await (0, import_chai.expect)(observeSingle(0)).to.be.revertedWith("I");
      });
      it("fails if an older observation does not exist", async () => {
        await oracle.initialize({ liquidity: 4, tick: 2, time: 5 });
        await (0, import_chai.expect)(observeSingle(1)).to.be.revertedWith("OLD");
      });
      it("does not fail across overflow boundary", async () => {
        await oracle.initialize({ liquidity: 4, tick: 2, time: 2 ** 32 - 1 });
        await oracle.advanceTime(2);
        const { tickCumulative, secondsPerLiquidityCumulativeX128 } = await observeSingle(1);
        (0, import_chai.expect)(tickCumulative).to.be.eq(2);
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.be.eq("85070591730234615865843651857942052864");
      });
      it("interpolates correctly at max liquidity", async () => {
        await oracle.initialize({ liquidity: MaxUint128, tick: 0, time: 0 });
        await oracle.grow(2);
        await oracle.update({ advanceTimeBy: 13, tick: 0, liquidity: 0 });
        let { secondsPerLiquidityCumulativeX128 } = await observeSingle(0);
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq(13);
        ({ secondsPerLiquidityCumulativeX128 } = await observeSingle(6));
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq(7);
        ({ secondsPerLiquidityCumulativeX128 } = await observeSingle(12));
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq(1);
        ({ secondsPerLiquidityCumulativeX128 } = await observeSingle(13));
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq(0);
      });
      it("interpolates correctly at min liquidity", async () => {
        await oracle.initialize({ liquidity: 0, tick: 0, time: 0 });
        await oracle.grow(2);
        await oracle.update({ advanceTimeBy: 13, tick: 0, liquidity: MaxUint128 });
        let { secondsPerLiquidityCumulativeX128 } = await observeSingle(0);
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq(import_ethers4.BigNumber.from(13).shl(128));
        ({ secondsPerLiquidityCumulativeX128 } = await observeSingle(6));
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq(import_ethers4.BigNumber.from(7).shl(128));
        ({ secondsPerLiquidityCumulativeX128 } = await observeSingle(12));
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq(import_ethers4.BigNumber.from(1).shl(128));
        ({ secondsPerLiquidityCumulativeX128 } = await observeSingle(13));
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq(0);
      });
      it("interpolates the same as 0 liquidity for 1 liquidity", async () => {
        await oracle.initialize({ liquidity: 1, tick: 0, time: 0 });
        await oracle.grow(2);
        await oracle.update({ advanceTimeBy: 13, tick: 0, liquidity: MaxUint128 });
        let { secondsPerLiquidityCumulativeX128 } = await observeSingle(0);
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq(import_ethers4.BigNumber.from(13).shl(128));
        ({ secondsPerLiquidityCumulativeX128 } = await observeSingle(6));
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq(import_ethers4.BigNumber.from(7).shl(128));
        ({ secondsPerLiquidityCumulativeX128 } = await observeSingle(12));
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq(import_ethers4.BigNumber.from(1).shl(128));
        ({ secondsPerLiquidityCumulativeX128 } = await observeSingle(13));
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq(0);
      });
      it("interpolates correctly across uint32 seconds boundaries", async () => {
        await oracle.initialize({ liquidity: 0, tick: 0, time: 0 });
        await oracle.grow(2);
        await oracle.update({ advanceTimeBy: 2 ** 32 - 6, tick: 0, liquidity: 0 });
        let { secondsPerLiquidityCumulativeX128 } = await observeSingle(0);
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq(import_ethers4.BigNumber.from(2 ** 32 - 6).shl(128));
        await oracle.update({ advanceTimeBy: 13, tick: 0, liquidity: 0 });
        ({ secondsPerLiquidityCumulativeX128 } = await observeSingle(0));
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq(import_ethers4.BigNumber.from(7).shl(128));
        ({ secondsPerLiquidityCumulativeX128 } = await observeSingle(3));
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq(import_ethers4.BigNumber.from(4).shl(128));
        ({ secondsPerLiquidityCumulativeX128 } = await observeSingle(8));
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq(import_ethers4.BigNumber.from(2 ** 32 - 1).shl(128));
      });
      it("single observation at current time", async () => {
        await oracle.initialize({ liquidity: 4, tick: 2, time: 5 });
        const { tickCumulative, secondsPerLiquidityCumulativeX128 } = await observeSingle(0);
        (0, import_chai.expect)(tickCumulative).to.eq(0);
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq(0);
      });
      it("single observation in past but not earlier than secondsAgo", async () => {
        await oracle.initialize({ liquidity: 4, tick: 2, time: 5 });
        await oracle.advanceTime(3);
        await (0, import_chai.expect)(observeSingle(4)).to.be.revertedWith("OLD");
      });
      it("single observation in past at exactly seconds ago", async () => {
        await oracle.initialize({ liquidity: 4, tick: 2, time: 5 });
        await oracle.advanceTime(3);
        const { tickCumulative, secondsPerLiquidityCumulativeX128 } = await observeSingle(3);
        (0, import_chai.expect)(tickCumulative).to.eq(0);
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq(0);
      });
      it("single observation in past counterfactual in past", async () => {
        await oracle.initialize({ liquidity: 4, tick: 2, time: 5 });
        await oracle.advanceTime(3);
        const { tickCumulative, secondsPerLiquidityCumulativeX128 } = await observeSingle(1);
        (0, import_chai.expect)(tickCumulative).to.eq(4);
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq("170141183460469231731687303715884105728");
      });
      it("single observation in past counterfactual now", async () => {
        await oracle.initialize({ liquidity: 4, tick: 2, time: 5 });
        await oracle.advanceTime(3);
        const { tickCumulative, secondsPerLiquidityCumulativeX128 } = await observeSingle(0);
        (0, import_chai.expect)(tickCumulative).to.eq(6);
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq("255211775190703847597530955573826158592");
      });
      it("two observations in chronological order 0 seconds ago exact", async () => {
        await oracle.initialize({ liquidity: 5, tick: -5, time: 5 });
        await oracle.grow(2);
        await oracle.update({ advanceTimeBy: 4, tick: 1, liquidity: 2 });
        const { tickCumulative, secondsPerLiquidityCumulativeX128 } = await observeSingle(0);
        (0, import_chai.expect)(tickCumulative).to.eq(-20);
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq("272225893536750770770699685945414569164");
      });
      it("two observations in chronological order 0 seconds ago counterfactual", async () => {
        await oracle.initialize({ liquidity: 5, tick: -5, time: 5 });
        await oracle.grow(2);
        await oracle.update({ advanceTimeBy: 4, tick: 1, liquidity: 2 });
        await oracle.advanceTime(7);
        const { tickCumulative, secondsPerLiquidityCumulativeX128 } = await observeSingle(0);
        (0, import_chai.expect)(tickCumulative).to.eq(-13);
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq("1463214177760035392892510811956603309260");
      });
      it("two observations in chronological order seconds ago is exactly on first observation", async () => {
        await oracle.initialize({ liquidity: 5, tick: -5, time: 5 });
        await oracle.grow(2);
        await oracle.update({ advanceTimeBy: 4, tick: 1, liquidity: 2 });
        await oracle.advanceTime(7);
        const { tickCumulative, secondsPerLiquidityCumulativeX128 } = await observeSingle(11);
        (0, import_chai.expect)(tickCumulative).to.eq(0);
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq(0);
      });
      it("two observations in chronological order seconds ago is between first and second", async () => {
        await oracle.initialize({ liquidity: 5, tick: -5, time: 5 });
        await oracle.grow(2);
        await oracle.update({ advanceTimeBy: 4, tick: 1, liquidity: 2 });
        await oracle.advanceTime(7);
        const { tickCumulative, secondsPerLiquidityCumulativeX128 } = await observeSingle(9);
        (0, import_chai.expect)(tickCumulative).to.eq(-10);
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq("136112946768375385385349842972707284582");
      });
      it("two observations in reverse order 0 seconds ago exact", async () => {
        await oracle.initialize({ liquidity: 5, tick: -5, time: 5 });
        await oracle.grow(2);
        await oracle.update({ advanceTimeBy: 4, tick: 1, liquidity: 2 });
        await oracle.update({ advanceTimeBy: 3, tick: -5, liquidity: 4 });
        const { tickCumulative, secondsPerLiquidityCumulativeX128 } = await observeSingle(0);
        (0, import_chai.expect)(tickCumulative).to.eq(-17);
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq("782649443918158465965761597093066886348");
      });
      it("two observations in reverse order 0 seconds ago counterfactual", async () => {
        await oracle.initialize({ liquidity: 5, tick: -5, time: 5 });
        await oracle.grow(2);
        await oracle.update({ advanceTimeBy: 4, tick: 1, liquidity: 2 });
        await oracle.update({ advanceTimeBy: 3, tick: -5, liquidity: 4 });
        await oracle.advanceTime(7);
        const { tickCumulative, secondsPerLiquidityCumulativeX128 } = await observeSingle(0);
        (0, import_chai.expect)(tickCumulative).to.eq(-52);
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq("1378143586029800777026667160098661256396");
      });
      it("two observations in reverse order seconds ago is exactly on first observation", async () => {
        await oracle.initialize({ liquidity: 5, tick: -5, time: 5 });
        await oracle.grow(2);
        await oracle.update({ advanceTimeBy: 4, tick: 1, liquidity: 2 });
        await oracle.update({ advanceTimeBy: 3, tick: -5, liquidity: 4 });
        await oracle.advanceTime(7);
        const { tickCumulative, secondsPerLiquidityCumulativeX128 } = await observeSingle(10);
        (0, import_chai.expect)(tickCumulative).to.eq(-20);
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq("272225893536750770770699685945414569164");
      });
      it("two observations in reverse order seconds ago is between first and second", async () => {
        await oracle.initialize({ liquidity: 5, tick: -5, time: 5 });
        await oracle.grow(2);
        await oracle.update({ advanceTimeBy: 4, tick: 1, liquidity: 2 });
        await oracle.update({ advanceTimeBy: 3, tick: -5, liquidity: 4 });
        await oracle.advanceTime(7);
        const { tickCumulative, secondsPerLiquidityCumulativeX128 } = await observeSingle(9);
        (0, import_chai.expect)(tickCumulative).to.eq(-19);
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq("442367076997220002502386989661298674892");
      });
      it("can fetch multiple observations", async () => {
        await oracle.initialize({ time: 5, tick: 2, liquidity: import_ethers4.BigNumber.from(2).pow(15) });
        await oracle.grow(4);
        await oracle.update({ advanceTimeBy: 13, tick: 6, liquidity: import_ethers4.BigNumber.from(2).pow(12) });
        await oracle.advanceTime(5);
        const { tickCumulatives, secondsPerLiquidityCumulativeX128s } = await oracle.observe([0, 3, 8, 13, 15, 18]);
        (0, import_chai.expect)(tickCumulatives).to.have.lengthOf(6);
        (0, import_chai.expect)(tickCumulatives[0]).to.eq(56);
        (0, import_chai.expect)(tickCumulatives[1]).to.eq(38);
        (0, import_chai.expect)(tickCumulatives[2]).to.eq(20);
        (0, import_chai.expect)(tickCumulatives[3]).to.eq(10);
        (0, import_chai.expect)(tickCumulatives[4]).to.eq(6);
        (0, import_chai.expect)(tickCumulatives[5]).to.eq(0);
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128s).to.have.lengthOf(6);
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128s[0]).to.eq("550383467004691728624232610897330176");
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128s[1]).to.eq("301153217795020002454768787094765568");
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128s[2]).to.eq("103845937170696552570609926584401920");
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128s[3]).to.eq("51922968585348276285304963292200960");
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128s[4]).to.eq("31153781151208965771182977975320576");
        (0, import_chai.expect)(secondsPerLiquidityCumulativeX128s[5]).to.eq(0);
      });
      it("gas for observe since most recent", async () => {
        await oracle.initialize({ liquidity: 5, tick: -5, time: 5 });
        await oracle.advanceTime(2);
        await snapshotGasCost(oracle.getGasCostOfObserve([1]));
      });
      it("gas for single observation at current time", async () => {
        await oracle.initialize({ liquidity: 5, tick: -5, time: 5 });
        await snapshotGasCost(oracle.getGasCostOfObserve([0]));
      });
      it("gas for single observation at current time counterfactually computed", async () => {
        await oracle.initialize({ liquidity: 5, tick: -5, time: 5 });
        await oracle.advanceTime(5);
        await snapshotGasCost(oracle.getGasCostOfObserve([0]));
      });
    });
    for (const startingTime of [5, 2 ** 32 - 5]) {
      describe(`initialized with 5 observations with starting time of ${startingTime}`, () => {
        const oracleFixture5Observations = async () => {
          const oracle2 = await oracleFixture();
          await oracle2.initialize({ liquidity: 5, tick: -5, time: startingTime });
          await oracle2.grow(5);
          await oracle2.update({ advanceTimeBy: 3, tick: 1, liquidity: 2 });
          await oracle2.update({ advanceTimeBy: 2, tick: -6, liquidity: 4 });
          await oracle2.update({ advanceTimeBy: 4, tick: -2, liquidity: 4 });
          await oracle2.update({ advanceTimeBy: 1, tick: -2, liquidity: 9 });
          await oracle2.update({ advanceTimeBy: 3, tick: 4, liquidity: 2 });
          await oracle2.update({ advanceTimeBy: 6, tick: 6, liquidity: 7 });
          return oracle2;
        };
        let oracle;
        beforeEach("set up observations", async () => {
          oracle = await loadFixture(oracleFixture5Observations);
        });
        const observeSingle = async (secondsAgo) => {
          const {
            tickCumulatives: [tickCumulative],
            secondsPerLiquidityCumulativeX128s: [secondsPerLiquidityCumulativeX128]
          } = await oracle.observe([secondsAgo]);
          return { secondsPerLiquidityCumulativeX128, tickCumulative };
        };
        it("index, cardinality, cardinality next", async () => {
          (0, import_chai.expect)(await oracle.index()).to.eq(1);
          (0, import_chai.expect)(await oracle.cardinality()).to.eq(5);
          (0, import_chai.expect)(await oracle.cardinalityNext()).to.eq(5);
        });
        it("latest observation same time as latest", async () => {
          const { tickCumulative, secondsPerLiquidityCumulativeX128 } = await observeSingle(0);
          (0, import_chai.expect)(tickCumulative).to.eq(-21);
          (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq("2104079302127802832415199655953100107502");
        });
        it("latest observation 5 seconds after latest", async () => {
          await oracle.advanceTime(5);
          const { tickCumulative, secondsPerLiquidityCumulativeX128 } = await observeSingle(5);
          (0, import_chai.expect)(tickCumulative).to.eq(-21);
          (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq("2104079302127802832415199655953100107502");
        });
        it("current observation 5 seconds after latest", async () => {
          await oracle.advanceTime(5);
          const { tickCumulative, secondsPerLiquidityCumulativeX128 } = await observeSingle(0);
          (0, import_chai.expect)(tickCumulative).to.eq(9);
          (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq("2347138135642758877746181518404363115684");
        });
        it("between latest observation and just before latest observation at same time as latest", async () => {
          const { tickCumulative, secondsPerLiquidityCumulativeX128 } = await observeSingle(3);
          (0, import_chai.expect)(tickCumulative).to.eq(-33);
          (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq("1593655751746395137220137744805447790318");
        });
        it("between latest observation and just before latest observation after the latest observation", async () => {
          await oracle.advanceTime(5);
          const { tickCumulative, secondsPerLiquidityCumulativeX128 } = await observeSingle(8);
          (0, import_chai.expect)(tickCumulative).to.eq(-33);
          (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq("1593655751746395137220137744805447790318");
        });
        it("older than oldest reverts", async () => {
          await (0, import_chai.expect)(observeSingle(15)).to.be.revertedWith("OLD");
          await oracle.advanceTime(5);
          await (0, import_chai.expect)(observeSingle(20)).to.be.revertedWith("OLD");
        });
        it("oldest observation", async () => {
          const { tickCumulative, secondsPerLiquidityCumulativeX128 } = await observeSingle(14);
          (0, import_chai.expect)(tickCumulative).to.eq(-13);
          (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq("544451787073501541541399371890829138329");
        });
        it("oldest observation after some time", async () => {
          await oracle.advanceTime(6);
          const { tickCumulative, secondsPerLiquidityCumulativeX128 } = await observeSingle(20);
          (0, import_chai.expect)(tickCumulative).to.eq(-13);
          (0, import_chai.expect)(secondsPerLiquidityCumulativeX128).to.eq("544451787073501541541399371890829138329");
        });
        it("fetch many values", async () => {
          await oracle.advanceTime(6);
          const { tickCumulatives, secondsPerLiquidityCumulativeX128s } = await oracle.observe([
            20,
            17,
            13,
            10,
            5,
            1,
            0
          ]);
          (0, import_chai.expect)({
            tickCumulatives: tickCumulatives.map((tc) => tc.toNumber()),
            secondsPerLiquidityCumulativeX128s: secondsPerLiquidityCumulativeX128s.map((lc) => lc.toString())
          }).to.matchSnapshot();
        });
        it("gas all of last 20 seconds", async () => {
          await oracle.advanceTime(6);
          await snapshotGasCost(
            oracle.getGasCostOfObserve([20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0])
          );
        });
        it("gas latest equal", async () => {
          await snapshotGasCost(oracle.getGasCostOfObserve([0]));
        });
        it("gas latest transform", async () => {
          await oracle.advanceTime(5);
          await snapshotGasCost(oracle.getGasCostOfObserve([0]));
        });
        it("gas oldest", async () => {
          await snapshotGasCost(oracle.getGasCostOfObserve([14]));
        });
        it("gas between oldest and oldest + 1", async () => {
          await snapshotGasCost(oracle.getGasCostOfObserve([13]));
        });
        it("gas middle", async () => {
          await snapshotGasCost(oracle.getGasCostOfObserve([5]));
        });
      });
    }
  });
  describe.skip("full oracle", function() {
    this.timeout(12e5);
    let oracle;
    const BATCH_SIZE = 300;
    const STARTING_TIME = TEST_POOL_START_TIME;
    const maxedOutOracleFixture = async () => {
      const oracle2 = await oracleFixture();
      await oracle2.initialize({ liquidity: 0, tick: 0, time: STARTING_TIME });
      let cardinalityNext = await oracle2.cardinalityNext();
      while (cardinalityNext < 65535) {
        const growTo = Math.min(65535, cardinalityNext + BATCH_SIZE);
        console.log("growing from", cardinalityNext, "to", growTo);
        await oracle2.grow(growTo);
        cardinalityNext = growTo;
      }
      for (let i = 0; i < 65535; i += BATCH_SIZE) {
        console.log("batch update starting at", i);
        const batch = Array(BATCH_SIZE).fill(null).map((_, j) => ({
          advanceTimeBy: 13,
          tick: -i - j,
          liquidity: i + j
        }));
        await oracle2.batchUpdate(batch);
      }
      return oracle2;
    };
    beforeEach("create a full oracle", async () => {
      oracle = await loadFixture(maxedOutOracleFixture);
    });
    it("has max cardinality next", async () => {
      (0, import_chai.expect)(await oracle.cardinalityNext()).to.eq(65535);
    });
    it("has max cardinality", async () => {
      (0, import_chai.expect)(await oracle.cardinality()).to.eq(65535);
    });
    it("index wrapped around", async () => {
      (0, import_chai.expect)(await oracle.index()).to.eq(165);
    });
    async function checkObserve(secondsAgo, expected) {
      const { tickCumulatives, secondsPerLiquidityCumulativeX128s } = await oracle.observe([secondsAgo]);
      const check = {
        tickCumulative: tickCumulatives[0].toString(),
        secondsPerLiquidityCumulativeX128: secondsPerLiquidityCumulativeX128s[0].toString()
      };
      if (typeof expected === "undefined") {
        (0, import_chai.expect)(check).to.matchSnapshot();
      } else {
        (0, import_chai.expect)(check).to.deep.eq({
          tickCumulative: expected.tickCumulative.toString(),
          secondsPerLiquidityCumulativeX128: expected.secondsPerLiquidityCumulativeX128.toString()
        });
      }
    }
    it("can observe into the ordered portion with exact seconds ago", async () => {
      await checkObserve(100 * 13, {
        secondsPerLiquidityCumulativeX128: "60465049086512033878831623038233202591033",
        tickCumulative: "-27970560813"
      });
    });
    it("can observe into the ordered portion with unexact seconds ago", async () => {
      await checkObserve(100 * 13 + 5, {
        secondsPerLiquidityCumulativeX128: "60465023149565257990964350912969670793706",
        tickCumulative: "-27970232823"
      });
    });
    it("can observe at exactly the latest observation", async () => {
      await checkObserve(0, {
        secondsPerLiquidityCumulativeX128: "60471787506468701386237800669810720099776",
        tickCumulative: "-28055903863"
      });
    });
    it("can observe at exactly the latest observation after some time passes", async () => {
      await oracle.advanceTime(5);
      await checkObserve(5, {
        secondsPerLiquidityCumulativeX128: "60471787506468701386237800669810720099776",
        tickCumulative: "-28055903863"
      });
    });
    it("can observe after the latest observation counterfactual", async () => {
      await oracle.advanceTime(5);
      await checkObserve(3, {
        secondsPerLiquidityCumulativeX128: "60471797865298117996489508104462919730461",
        tickCumulative: "-28056035261"
      });
    });
    it("can observe into the unordered portion of array at exact seconds ago of observation", async () => {
      await checkObserve(200 * 13, {
        secondsPerLiquidityCumulativeX128: "60458300386499273141628780395875293027404",
        tickCumulative: "-27885347763"
      });
    });
    it("can observe into the unordered portion of array at seconds ago between observations", async () => {
      await checkObserve(200 * 13 + 5, {
        secondsPerLiquidityCumulativeX128: "60458274409952896081377821330361274907140",
        tickCumulative: "-27885020273"
      });
    });
    it("can observe the oldest observation 13*65534 seconds ago", async () => {
      await checkObserve(13 * 65534, {
        secondsPerLiquidityCumulativeX128: "33974356747348039873972993881117400879779",
        tickCumulative: "-175890"
      });
    });
    it("can observe the oldest observation 13*65534 + 5 seconds ago if time has elapsed", async () => {
      await oracle.advanceTime(5);
      await checkObserve(13 * 65534 + 5, {
        secondsPerLiquidityCumulativeX128: "33974356747348039873972993881117400879779",
        tickCumulative: "-175890"
      });
    });
    it("gas cost of observe(0)", async () => {
      await snapshotGasCost(oracle.getGasCostOfObserve([0]));
    });
    it("gas cost of observe(200 * 13)", async () => {
      await snapshotGasCost(oracle.getGasCostOfObserve([200 + 13]));
    });
    it("gas cost of observe(200 * 13 + 5)", async () => {
      await snapshotGasCost(oracle.getGasCostOfObserve([200 + 13 + 5]));
    });
    it("gas cost of observe(0) after 5 seconds", async () => {
      await oracle.advanceTime(5);
      await snapshotGasCost(oracle.getGasCostOfObserve([0]));
    });
    it("gas cost of observe(5) after 5 seconds", async () => {
      await oracle.advanceTime(5);
      await snapshotGasCost(oracle.getGasCostOfObserve([5]));
    });
    it("gas cost of observe(oldest)", async () => {
      await snapshotGasCost(oracle.getGasCostOfObserve([65534 * 13]));
    });
    it("gas cost of observe(oldest) after 5 seconds", async () => {
      await oracle.advanceTime(5);
      await snapshotGasCost(oracle.getGasCostOfObserve([65534 * 13 + 5]));
    });
  });
});
