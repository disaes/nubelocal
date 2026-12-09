// NubeLocal · la puerta (verificación en dos pasos). Generado por scripts/empaquetar-puerta.js: no lo edites a mano.
var __getOwnPropNames = Object.getOwnPropertyNames;
var __commonJS = (cb, mod) => function __require() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};

// node_modules/qrcode/lib/can-promise.js
var require_can_promise = __commonJS({
  "node_modules/qrcode/lib/can-promise.js"(exports2, module2) {
    module2.exports = function() {
      return typeof Promise === "function" && Promise.prototype && Promise.prototype.then;
    };
  }
});

// node_modules/qrcode/lib/core/utils.js
var require_utils = __commonJS({
  "node_modules/qrcode/lib/core/utils.js"(exports2) {
    var toSJISFunction;
    var CODEWORDS_COUNT = [
      0,
      // Not used
      26,
      44,
      70,
      100,
      134,
      172,
      196,
      242,
      292,
      346,
      404,
      466,
      532,
      581,
      655,
      733,
      815,
      901,
      991,
      1085,
      1156,
      1258,
      1364,
      1474,
      1588,
      1706,
      1828,
      1921,
      2051,
      2185,
      2323,
      2465,
      2611,
      2761,
      2876,
      3034,
      3196,
      3362,
      3532,
      3706
    ];
    exports2.getSymbolSize = function getSymbolSize(version) {
      if (!version) throw new Error('"version" cannot be null or undefined');
      if (version < 1 || version > 40) throw new Error('"version" should be in range from 1 to 40');
      return version * 4 + 17;
    };
    exports2.getSymbolTotalCodewords = function getSymbolTotalCodewords(version) {
      return CODEWORDS_COUNT[version];
    };
    exports2.getBCHDigit = function(data) {
      let digit = 0;
      while (data !== 0) {
        digit++;
        data >>>= 1;
      }
      return digit;
    };
    exports2.setToSJISFunction = function setToSJISFunction(f) {
      if (typeof f !== "function") {
        throw new Error('"toSJISFunc" is not a valid function.');
      }
      toSJISFunction = f;
    };
    exports2.isKanjiModeEnabled = function() {
      return typeof toSJISFunction !== "undefined";
    };
    exports2.toSJIS = function toSJIS(kanji) {
      return toSJISFunction(kanji);
    };
  }
});

// node_modules/qrcode/lib/core/error-correction-level.js
var require_error_correction_level = __commonJS({
  "node_modules/qrcode/lib/core/error-correction-level.js"(exports2) {
    exports2.L = { bit: 1 };
    exports2.M = { bit: 0 };
    exports2.Q = { bit: 3 };
    exports2.H = { bit: 2 };
    function fromString(string) {
      if (typeof string !== "string") {
        throw new Error("Param is not a string");
      }
      const lcStr = string.toLowerCase();
      switch (lcStr) {
        case "l":
        case "low":
          return exports2.L;
        case "m":
        case "medium":
          return exports2.M;
        case "q":
        case "quartile":
          return exports2.Q;
        case "h":
        case "high":
          return exports2.H;
        default:
          throw new Error("Unknown EC Level: " + string);
      }
    }
    exports2.isValid = function isValid(level) {
      return level && typeof level.bit !== "undefined" && level.bit >= 0 && level.bit < 4;
    };
    exports2.from = function from(value, defaultValue) {
      if (exports2.isValid(value)) {
        return value;
      }
      try {
        return fromString(value);
      } catch (e) {
        return defaultValue;
      }
    };
  }
});

// node_modules/qrcode/lib/core/bit-buffer.js
var require_bit_buffer = __commonJS({
  "node_modules/qrcode/lib/core/bit-buffer.js"(exports2, module2) {
    function BitBuffer() {
      this.buffer = [];
      this.length = 0;
    }
    BitBuffer.prototype = {
      get: function(index) {
        const bufIndex = Math.floor(index / 8);
        return (this.buffer[bufIndex] >>> 7 - index % 8 & 1) === 1;
      },
      put: function(num, length) {
        for (let i = 0; i < length; i++) {
          this.putBit((num >>> length - i - 1 & 1) === 1);
        }
      },
      getLengthInBits: function() {
        return this.length;
      },
      putBit: function(bit) {
        const bufIndex = Math.floor(this.length / 8);
        if (this.buffer.length <= bufIndex) {
          this.buffer.push(0);
        }
        if (bit) {
          this.buffer[bufIndex] |= 128 >>> this.length % 8;
        }
        this.length++;
      }
    };
    module2.exports = BitBuffer;
  }
});

// node_modules/qrcode/lib/core/bit-matrix.js
var require_bit_matrix = __commonJS({
  "node_modules/qrcode/lib/core/bit-matrix.js"(exports2, module2) {
    function BitMatrix(size) {
      if (!size || size < 1) {
        throw new Error("BitMatrix size must be defined and greater than 0");
      }
      this.size = size;
      this.data = new Uint8Array(size * size);
      this.reservedBit = new Uint8Array(size * size);
    }
    BitMatrix.prototype.set = function(row, col, value, reserved) {
      const index = row * this.size + col;
      this.data[index] = value;
      if (reserved) this.reservedBit[index] = true;
    };
    BitMatrix.prototype.get = function(row, col) {
      return this.data[row * this.size + col];
    };
    BitMatrix.prototype.xor = function(row, col, value) {
      this.data[row * this.size + col] ^= value;
    };
    BitMatrix.prototype.isReserved = function(row, col) {
      return this.reservedBit[row * this.size + col];
    };
    module2.exports = BitMatrix;
  }
});

// node_modules/qrcode/lib/core/alignment-pattern.js
var require_alignment_pattern = __commonJS({
  "node_modules/qrcode/lib/core/alignment-pattern.js"(exports2) {
    var getSymbolSize = require_utils().getSymbolSize;
    exports2.getRowColCoords = function getRowColCoords(version) {
      if (version === 1) return [];
      const posCount = Math.floor(version / 7) + 2;
      const size = getSymbolSize(version);
      const intervals = size === 145 ? 26 : Math.ceil((size - 13) / (2 * posCount - 2)) * 2;
      const positions = [size - 7];
      for (let i = 1; i < posCount - 1; i++) {
        positions[i] = positions[i - 1] - intervals;
      }
      positions.push(6);
      return positions.reverse();
    };
    exports2.getPositions = function getPositions(version) {
      const coords = [];
      const pos = exports2.getRowColCoords(version);
      const posLength = pos.length;
      for (let i = 0; i < posLength; i++) {
        for (let j = 0; j < posLength; j++) {
          if (i === 0 && j === 0 || // top-left
          i === 0 && j === posLength - 1 || // bottom-left
          i === posLength - 1 && j === 0) {
            continue;
          }
          coords.push([pos[i], pos[j]]);
        }
      }
      return coords;
    };
  }
});

// node_modules/qrcode/lib/core/finder-pattern.js
var require_finder_pattern = __commonJS({
  "node_modules/qrcode/lib/core/finder-pattern.js"(exports2) {
    var getSymbolSize = require_utils().getSymbolSize;
    var FINDER_PATTERN_SIZE = 7;
    exports2.getPositions = function getPositions(version) {
      const size = getSymbolSize(version);
      return [
        // top-left
        [0, 0],
        // top-right
        [size - FINDER_PATTERN_SIZE, 0],
        // bottom-left
        [0, size - FINDER_PATTERN_SIZE]
      ];
    };
  }
});

// node_modules/qrcode/lib/core/mask-pattern.js
var require_mask_pattern = __commonJS({
  "node_modules/qrcode/lib/core/mask-pattern.js"(exports2) {
    exports2.Patterns = {
      PATTERN000: 0,
      PATTERN001: 1,
      PATTERN010: 2,
      PATTERN011: 3,
      PATTERN100: 4,
      PATTERN101: 5,
      PATTERN110: 6,
      PATTERN111: 7
    };
    var PenaltyScores = {
      N1: 3,
      N2: 3,
      N3: 40,
      N4: 10
    };
    exports2.isValid = function isValid(mask) {
      return mask != null && mask !== "" && !isNaN(mask) && mask >= 0 && mask <= 7;
    };
    exports2.from = function from(value) {
      return exports2.isValid(value) ? parseInt(value, 10) : void 0;
    };
    exports2.getPenaltyN1 = function getPenaltyN1(data) {
      const size = data.size;
      let points = 0;
      let sameCountCol = 0;
      let sameCountRow = 0;
      let lastCol = null;
      let lastRow = null;
      for (let row = 0; row < size; row++) {
        sameCountCol = sameCountRow = 0;
        lastCol = lastRow = null;
        for (let col = 0; col < size; col++) {
          let module3 = data.get(row, col);
          if (module3 === lastCol) {
            sameCountCol++;
          } else {
            if (sameCountCol >= 5) points += PenaltyScores.N1 + (sameCountCol - 5);
            lastCol = module3;
            sameCountCol = 1;
          }
          module3 = data.get(col, row);
          if (module3 === lastRow) {
            sameCountRow++;
          } else {
            if (sameCountRow >= 5) points += PenaltyScores.N1 + (sameCountRow - 5);
            lastRow = module3;
            sameCountRow = 1;
          }
        }
        if (sameCountCol >= 5) points += PenaltyScores.N1 + (sameCountCol - 5);
        if (sameCountRow >= 5) points += PenaltyScores.N1 + (sameCountRow - 5);
      }
      return points;
    };
    exports2.getPenaltyN2 = function getPenaltyN2(data) {
      const size = data.size;
      let points = 0;
      for (let row = 0; row < size - 1; row++) {
        for (let col = 0; col < size - 1; col++) {
          const last = data.get(row, col) + data.get(row, col + 1) + data.get(row + 1, col) + data.get(row + 1, col + 1);
          if (last === 4 || last === 0) points++;
        }
      }
      return points * PenaltyScores.N2;
    };
    exports2.getPenaltyN3 = function getPenaltyN3(data) {
      const size = data.size;
      let points = 0;
      let bitsCol = 0;
      let bitsRow = 0;
      for (let row = 0; row < size; row++) {
        bitsCol = bitsRow = 0;
        for (let col = 0; col < size; col++) {
          bitsCol = bitsCol << 1 & 2047 | data.get(row, col);
          if (col >= 10 && (bitsCol === 1488 || bitsCol === 93)) points++;
          bitsRow = bitsRow << 1 & 2047 | data.get(col, row);
          if (col >= 10 && (bitsRow === 1488 || bitsRow === 93)) points++;
        }
      }
      return points * PenaltyScores.N3;
    };
    exports2.getPenaltyN4 = function getPenaltyN4(data) {
      let darkCount = 0;
      const modulesCount = data.data.length;
      for (let i = 0; i < modulesCount; i++) darkCount += data.data[i];
      const k = Math.abs(Math.ceil(darkCount * 100 / modulesCount / 5) - 10);
      return k * PenaltyScores.N4;
    };
    function getMaskAt(maskPattern, i, j) {
      switch (maskPattern) {
        case exports2.Patterns.PATTERN000:
          return (i + j) % 2 === 0;
        case exports2.Patterns.PATTERN001:
          return i % 2 === 0;
        case exports2.Patterns.PATTERN010:
          return j % 3 === 0;
        case exports2.Patterns.PATTERN011:
          return (i + j) % 3 === 0;
        case exports2.Patterns.PATTERN100:
          return (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0;
        case exports2.Patterns.PATTERN101:
          return i * j % 2 + i * j % 3 === 0;
        case exports2.Patterns.PATTERN110:
          return (i * j % 2 + i * j % 3) % 2 === 0;
        case exports2.Patterns.PATTERN111:
          return (i * j % 3 + (i + j) % 2) % 2 === 0;
        default:
          throw new Error("bad maskPattern:" + maskPattern);
      }
    }
    exports2.applyMask = function applyMask(pattern, data) {
      const size = data.size;
      for (let col = 0; col < size; col++) {
        for (let row = 0; row < size; row++) {
          if (data.isReserved(row, col)) continue;
          data.xor(row, col, getMaskAt(pattern, row, col));
        }
      }
    };
    exports2.getBestMask = function getBestMask(data, setupFormatFunc) {
      const numPatterns = Object.keys(exports2.Patterns).length;
      let bestPattern = 0;
      let lowerPenalty = Infinity;
      for (let p = 0; p < numPatterns; p++) {
        setupFormatFunc(p);
        exports2.applyMask(p, data);
        const penalty = exports2.getPenaltyN1(data) + exports2.getPenaltyN2(data) + exports2.getPenaltyN3(data) + exports2.getPenaltyN4(data);
        exports2.applyMask(p, data);
        if (penalty < lowerPenalty) {
          lowerPenalty = penalty;
          bestPattern = p;
        }
      }
      return bestPattern;
    };
  }
});

// node_modules/qrcode/lib/core/error-correction-code.js
var require_error_correction_code = __commonJS({
  "node_modules/qrcode/lib/core/error-correction-code.js"(exports2) {
    var ECLevel = require_error_correction_level();
    var EC_BLOCKS_TABLE = [
      // L  M  Q  H
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      2,
      2,
      1,
      2,
      2,
      4,
      1,
      2,
      4,
      4,
      2,
      4,
      4,
      4,
      2,
      4,
      6,
      5,
      2,
      4,
      6,
      6,
      2,
      5,
      8,
      8,
      4,
      5,
      8,
      8,
      4,
      5,
      8,
      11,
      4,
      8,
      10,
      11,
      4,
      9,
      12,
      16,
      4,
      9,
      16,
      16,
      6,
      10,
      12,
      18,
      6,
      10,
      17,
      16,
      6,
      11,
      16,
      19,
      6,
      13,
      18,
      21,
      7,
      14,
      21,
      25,
      8,
      16,
      20,
      25,
      8,
      17,
      23,
      25,
      9,
      17,
      23,
      34,
      9,
      18,
      25,
      30,
      10,
      20,
      27,
      32,
      12,
      21,
      29,
      35,
      12,
      23,
      34,
      37,
      12,
      25,
      34,
      40,
      13,
      26,
      35,
      42,
      14,
      28,
      38,
      45,
      15,
      29,
      40,
      48,
      16,
      31,
      43,
      51,
      17,
      33,
      45,
      54,
      18,
      35,
      48,
      57,
      19,
      37,
      51,
      60,
      19,
      38,
      53,
      63,
      20,
      40,
      56,
      66,
      21,
      43,
      59,
      70,
      22,
      45,
      62,
      74,
      24,
      47,
      65,
      77,
      25,
      49,
      68,
      81
    ];
    var EC_CODEWORDS_TABLE = [
      // L  M  Q  H
      7,
      10,
      13,
      17,
      10,
      16,
      22,
      28,
      15,
      26,
      36,
      44,
      20,
      36,
      52,
      64,
      26,
      48,
      72,
      88,
      36,
      64,
      96,
      112,
      40,
      72,
      108,
      130,
      48,
      88,
      132,
      156,
      60,
      110,
      160,
      192,
      72,
      130,
      192,
      224,
      80,
      150,
      224,
      264,
      96,
      176,
      260,
      308,
      104,
      198,
      288,
      352,
      120,
      216,
      320,
      384,
      132,
      240,
      360,
      432,
      144,
      280,
      408,
      480,
      168,
      308,
      448,
      532,
      180,
      338,
      504,
      588,
      196,
      364,
      546,
      650,
      224,
      416,
      600,
      700,
      224,
      442,
      644,
      750,
      252,
      476,
      690,
      816,
      270,
      504,
      750,
      900,
      300,
      560,
      810,
      960,
      312,
      588,
      870,
      1050,
      336,
      644,
      952,
      1110,
      360,
      700,
      1020,
      1200,
      390,
      728,
      1050,
      1260,
      420,
      784,
      1140,
      1350,
      450,
      812,
      1200,
      1440,
      480,
      868,
      1290,
      1530,
      510,
      924,
      1350,
      1620,
      540,
      980,
      1440,
      1710,
      570,
      1036,
      1530,
      1800,
      570,
      1064,
      1590,
      1890,
      600,
      1120,
      1680,
      1980,
      630,
      1204,
      1770,
      2100,
      660,
      1260,
      1860,
      2220,
      720,
      1316,
      1950,
      2310,
      750,
      1372,
      2040,
      2430
    ];
    exports2.getBlocksCount = function getBlocksCount(version, errorCorrectionLevel) {
      switch (errorCorrectionLevel) {
        case ECLevel.L:
          return EC_BLOCKS_TABLE[(version - 1) * 4 + 0];
        case ECLevel.M:
          return EC_BLOCKS_TABLE[(version - 1) * 4 + 1];
        case ECLevel.Q:
          return EC_BLOCKS_TABLE[(version - 1) * 4 + 2];
        case ECLevel.H:
          return EC_BLOCKS_TABLE[(version - 1) * 4 + 3];
        default:
          return void 0;
      }
    };
    exports2.getTotalCodewordsCount = function getTotalCodewordsCount(version, errorCorrectionLevel) {
      switch (errorCorrectionLevel) {
        case ECLevel.L:
          return EC_CODEWORDS_TABLE[(version - 1) * 4 + 0];
        case ECLevel.M:
          return EC_CODEWORDS_TABLE[(version - 1) * 4 + 1];
        case ECLevel.Q:
          return EC_CODEWORDS_TABLE[(version - 1) * 4 + 2];
        case ECLevel.H:
          return EC_CODEWORDS_TABLE[(version - 1) * 4 + 3];
        default:
          return void 0;
      }
    };
  }
});

// node_modules/qrcode/lib/core/galois-field.js
var require_galois_field = __commonJS({
  "node_modules/qrcode/lib/core/galois-field.js"(exports2) {
    var EXP_TABLE = new Uint8Array(512);
    var LOG_TABLE = new Uint8Array(256);
    (function initTables() {
      let x = 1;
      for (let i = 0; i < 255; i++) {
        EXP_TABLE[i] = x;
        LOG_TABLE[x] = i;
        x <<= 1;
        if (x & 256) {
          x ^= 285;
        }
      }
      for (let i = 255; i < 512; i++) {
        EXP_TABLE[i] = EXP_TABLE[i - 255];
      }
    })();
    exports2.log = function log(n) {
      if (n < 1) throw new Error("log(" + n + ")");
      return LOG_TABLE[n];
    };
    exports2.exp = function exp(n) {
      return EXP_TABLE[n];
    };
    exports2.mul = function mul(x, y) {
      if (x === 0 || y === 0) return 0;
      return EXP_TABLE[LOG_TABLE[x] + LOG_TABLE[y]];
    };
  }
});

// node_modules/qrcode/lib/core/polynomial.js
var require_polynomial = __commonJS({
  "node_modules/qrcode/lib/core/polynomial.js"(exports2) {
    var GF = require_galois_field();
    exports2.mul = function mul(p1, p2) {
      const coeff = new Uint8Array(p1.length + p2.length - 1);
      for (let i = 0; i < p1.length; i++) {
        for (let j = 0; j < p2.length; j++) {
          coeff[i + j] ^= GF.mul(p1[i], p2[j]);
        }
      }
      return coeff;
    };
    exports2.mod = function mod(divident, divisor) {
      let result = new Uint8Array(divident);
      while (result.length - divisor.length >= 0) {
        const coeff = result[0];
        for (let i = 0; i < divisor.length; i++) {
          result[i] ^= GF.mul(divisor[i], coeff);
        }
        let offset = 0;
        while (offset < result.length && result[offset] === 0) offset++;
        result = result.slice(offset);
      }
      return result;
    };
    exports2.generateECPolynomial = function generateECPolynomial(degree) {
      let poly = new Uint8Array([1]);
      for (let i = 0; i < degree; i++) {
        poly = exports2.mul(poly, new Uint8Array([1, GF.exp(i)]));
      }
      return poly;
    };
  }
});

// node_modules/qrcode/lib/core/reed-solomon-encoder.js
var require_reed_solomon_encoder = __commonJS({
  "node_modules/qrcode/lib/core/reed-solomon-encoder.js"(exports2, module2) {
    var Polynomial = require_polynomial();
    function ReedSolomonEncoder(degree) {
      this.genPoly = void 0;
      this.degree = degree;
      if (this.degree) this.initialize(this.degree);
    }
    ReedSolomonEncoder.prototype.initialize = function initialize(degree) {
      this.degree = degree;
      this.genPoly = Polynomial.generateECPolynomial(this.degree);
    };
    ReedSolomonEncoder.prototype.encode = function encode(data) {
      if (!this.genPoly) {
        throw new Error("Encoder not initialized");
      }
      const paddedData = new Uint8Array(data.length + this.degree);
      paddedData.set(data);
      const remainder = Polynomial.mod(paddedData, this.genPoly);
      const start = this.degree - remainder.length;
      if (start > 0) {
        const buff = new Uint8Array(this.degree);
        buff.set(remainder, start);
        return buff;
      }
      return remainder;
    };
    module2.exports = ReedSolomonEncoder;
  }
});

// node_modules/qrcode/lib/core/version-check.js
var require_version_check = __commonJS({
  "node_modules/qrcode/lib/core/version-check.js"(exports2) {
    exports2.isValid = function isValid(version) {
      return !isNaN(version) && version >= 1 && version <= 40;
    };
  }
});

// node_modules/qrcode/lib/core/regex.js
var require_regex = __commonJS({
  "node_modules/qrcode/lib/core/regex.js"(exports2) {
    var numeric = "[0-9]+";
    var alphanumeric = "[A-Z $%*+\\-./:]+";
    var kanji = "(?:[u3000-u303F]|[u3040-u309F]|[u30A0-u30FF]|[uFF00-uFFEF]|[u4E00-u9FAF]|[u2605-u2606]|[u2190-u2195]|u203B|[u2010u2015u2018u2019u2025u2026u201Cu201Du2225u2260]|[u0391-u0451]|[u00A7u00A8u00B1u00B4u00D7u00F7])+";
    kanji = kanji.replace(/u/g, "\\u");
    var byte = "(?:(?![A-Z0-9 $%*+\\-./:]|" + kanji + ")(?:.|[\r\n]))+";
    exports2.KANJI = new RegExp(kanji, "g");
    exports2.BYTE_KANJI = new RegExp("[^A-Z0-9 $%*+\\-./:]+", "g");
    exports2.BYTE = new RegExp(byte, "g");
    exports2.NUMERIC = new RegExp(numeric, "g");
    exports2.ALPHANUMERIC = new RegExp(alphanumeric, "g");
    var TEST_KANJI = new RegExp("^" + kanji + "$");
    var TEST_NUMERIC = new RegExp("^" + numeric + "$");
    var TEST_ALPHANUMERIC = new RegExp("^[A-Z0-9 $%*+\\-./:]+$");
    exports2.testKanji = function testKanji(str) {
      return TEST_KANJI.test(str);
    };
    exports2.testNumeric = function testNumeric(str) {
      return TEST_NUMERIC.test(str);
    };
    exports2.testAlphanumeric = function testAlphanumeric(str) {
      return TEST_ALPHANUMERIC.test(str);
    };
  }
});

// node_modules/qrcode/lib/core/mode.js
var require_mode = __commonJS({
  "node_modules/qrcode/lib/core/mode.js"(exports2) {
    var VersionCheck = require_version_check();
    var Regex = require_regex();
    exports2.NUMERIC = {
      id: "Numeric",
      bit: 1 << 0,
      ccBits: [10, 12, 14]
    };
    exports2.ALPHANUMERIC = {
      id: "Alphanumeric",
      bit: 1 << 1,
      ccBits: [9, 11, 13]
    };
    exports2.BYTE = {
      id: "Byte",
      bit: 1 << 2,
      ccBits: [8, 16, 16]
    };
    exports2.KANJI = {
      id: "Kanji",
      bit: 1 << 3,
      ccBits: [8, 10, 12]
    };
    exports2.MIXED = {
      bit: -1
    };
    exports2.getCharCountIndicator = function getCharCountIndicator(mode, version) {
      if (!mode.ccBits) throw new Error("Invalid mode: " + mode);
      if (!VersionCheck.isValid(version)) {
        throw new Error("Invalid version: " + version);
      }
      if (version >= 1 && version < 10) return mode.ccBits[0];
      else if (version < 27) return mode.ccBits[1];
      return mode.ccBits[2];
    };
    exports2.getBestModeForData = function getBestModeForData(dataStr) {
      if (Regex.testNumeric(dataStr)) return exports2.NUMERIC;
      else if (Regex.testAlphanumeric(dataStr)) return exports2.ALPHANUMERIC;
      else if (Regex.testKanji(dataStr)) return exports2.KANJI;
      else return exports2.BYTE;
    };
    exports2.toString = function toString(mode) {
      if (mode && mode.id) return mode.id;
      throw new Error("Invalid mode");
    };
    exports2.isValid = function isValid(mode) {
      return mode && mode.bit && mode.ccBits;
    };
    function fromString(string) {
      if (typeof string !== "string") {
        throw new Error("Param is not a string");
      }
      const lcStr = string.toLowerCase();
      switch (lcStr) {
        case "numeric":
          return exports2.NUMERIC;
        case "alphanumeric":
          return exports2.ALPHANUMERIC;
        case "kanji":
          return exports2.KANJI;
        case "byte":
          return exports2.BYTE;
        default:
          throw new Error("Unknown mode: " + string);
      }
    }
    exports2.from = function from(value, defaultValue) {
      if (exports2.isValid(value)) {
        return value;
      }
      try {
        return fromString(value);
      } catch (e) {
        return defaultValue;
      }
    };
  }
});

// node_modules/qrcode/lib/core/version.js
var require_version = __commonJS({
  "node_modules/qrcode/lib/core/version.js"(exports2) {
    var Utils = require_utils();
    var ECCode = require_error_correction_code();
    var ECLevel = require_error_correction_level();
    var Mode = require_mode();
    var VersionCheck = require_version_check();
    var G18 = 1 << 12 | 1 << 11 | 1 << 10 | 1 << 9 | 1 << 8 | 1 << 5 | 1 << 2 | 1 << 0;
    var G18_BCH = Utils.getBCHDigit(G18);
    function getBestVersionForDataLength(mode, length, errorCorrectionLevel) {
      for (let currentVersion = 1; currentVersion <= 40; currentVersion++) {
        if (length <= exports2.getCapacity(currentVersion, errorCorrectionLevel, mode)) {
          return currentVersion;
        }
      }
      return void 0;
    }
    function getReservedBitsCount(mode, version) {
      return Mode.getCharCountIndicator(mode, version) + 4;
    }
    function getTotalBitsFromDataArray(segments, version) {
      let totalBits = 0;
      segments.forEach(function(data) {
        const reservedBits = getReservedBitsCount(data.mode, version);
        totalBits += reservedBits + data.getBitsLength();
      });
      return totalBits;
    }
    function getBestVersionForMixedData(segments, errorCorrectionLevel) {
      for (let currentVersion = 1; currentVersion <= 40; currentVersion++) {
        const length = getTotalBitsFromDataArray(segments, currentVersion);
        if (length <= exports2.getCapacity(currentVersion, errorCorrectionLevel, Mode.MIXED)) {
          return currentVersion;
        }
      }
      return void 0;
    }
    exports2.from = function from(value, defaultValue) {
      if (VersionCheck.isValid(value)) {
        return parseInt(value, 10);
      }
      return defaultValue;
    };
    exports2.getCapacity = function getCapacity(version, errorCorrectionLevel, mode) {
      if (!VersionCheck.isValid(version)) {
        throw new Error("Invalid QR Code version");
      }
      if (typeof mode === "undefined") mode = Mode.BYTE;
      const totalCodewords = Utils.getSymbolTotalCodewords(version);
      const ecTotalCodewords = ECCode.getTotalCodewordsCount(version, errorCorrectionLevel);
      const dataTotalCodewordsBits = (totalCodewords - ecTotalCodewords) * 8;
      if (mode === Mode.MIXED) return dataTotalCodewordsBits;
      const usableBits = dataTotalCodewordsBits - getReservedBitsCount(mode, version);
      switch (mode) {
        case Mode.NUMERIC:
          return Math.floor(usableBits / 10 * 3);
        case Mode.ALPHANUMERIC:
          return Math.floor(usableBits / 11 * 2);
        case Mode.KANJI:
          return Math.floor(usableBits / 13);
        case Mode.BYTE:
        default:
          return Math.floor(usableBits / 8);
      }
    };
    exports2.getBestVersionForData = function getBestVersionForData(data, errorCorrectionLevel) {
      let seg;
      const ecl = ECLevel.from(errorCorrectionLevel, ECLevel.M);
      if (Array.isArray(data)) {
        if (data.length > 1) {
          return getBestVersionForMixedData(data, ecl);
        }
        if (data.length === 0) {
          return 1;
        }
        seg = data[0];
      } else {
        seg = data;
      }
      return getBestVersionForDataLength(seg.mode, seg.getLength(), ecl);
    };
    exports2.getEncodedBits = function getEncodedBits(version) {
      if (!VersionCheck.isValid(version) || version < 7) {
        throw new Error("Invalid QR Code version");
      }
      let d = version << 12;
      while (Utils.getBCHDigit(d) - G18_BCH >= 0) {
        d ^= G18 << Utils.getBCHDigit(d) - G18_BCH;
      }
      return version << 12 | d;
    };
  }
});

// node_modules/qrcode/lib/core/format-info.js
var require_format_info = __commonJS({
  "node_modules/qrcode/lib/core/format-info.js"(exports2) {
    var Utils = require_utils();
    var G15 = 1 << 10 | 1 << 8 | 1 << 5 | 1 << 4 | 1 << 2 | 1 << 1 | 1 << 0;
    var G15_MASK = 1 << 14 | 1 << 12 | 1 << 10 | 1 << 4 | 1 << 1;
    var G15_BCH = Utils.getBCHDigit(G15);
    exports2.getEncodedBits = function getEncodedBits(errorCorrectionLevel, mask) {
      const data = errorCorrectionLevel.bit << 3 | mask;
      let d = data << 10;
      while (Utils.getBCHDigit(d) - G15_BCH >= 0) {
        d ^= G15 << Utils.getBCHDigit(d) - G15_BCH;
      }
      return (data << 10 | d) ^ G15_MASK;
    };
  }
});

// node_modules/qrcode/lib/core/numeric-data.js
var require_numeric_data = __commonJS({
  "node_modules/qrcode/lib/core/numeric-data.js"(exports2, module2) {
    var Mode = require_mode();
    function NumericData(data) {
      this.mode = Mode.NUMERIC;
      this.data = data.toString();
    }
    NumericData.getBitsLength = function getBitsLength(length) {
      return 10 * Math.floor(length / 3) + (length % 3 ? length % 3 * 3 + 1 : 0);
    };
    NumericData.prototype.getLength = function getLength() {
      return this.data.length;
    };
    NumericData.prototype.getBitsLength = function getBitsLength() {
      return NumericData.getBitsLength(this.data.length);
    };
    NumericData.prototype.write = function write(bitBuffer) {
      let i, group, value;
      for (i = 0; i + 3 <= this.data.length; i += 3) {
        group = this.data.substr(i, 3);
        value = parseInt(group, 10);
        bitBuffer.put(value, 10);
      }
      const remainingNum = this.data.length - i;
      if (remainingNum > 0) {
        group = this.data.substr(i);
        value = parseInt(group, 10);
        bitBuffer.put(value, remainingNum * 3 + 1);
      }
    };
    module2.exports = NumericData;
  }
});

// node_modules/qrcode/lib/core/alphanumeric-data.js
var require_alphanumeric_data = __commonJS({
  "node_modules/qrcode/lib/core/alphanumeric-data.js"(exports2, module2) {
    var Mode = require_mode();
    var ALPHA_NUM_CHARS = [
      "0",
      "1",
      "2",
      "3",
      "4",
      "5",
      "6",
      "7",
      "8",
      "9",
      "A",
      "B",
      "C",
      "D",
      "E",
      "F",
      "G",
      "H",
      "I",
      "J",
      "K",
      "L",
      "M",
      "N",
      "O",
      "P",
      "Q",
      "R",
      "S",
      "T",
      "U",
      "V",
      "W",
      "X",
      "Y",
      "Z",
      " ",
      "$",
      "%",
      "*",
      "+",
      "-",
      ".",
      "/",
      ":"
    ];
    function AlphanumericData(data) {
      this.mode = Mode.ALPHANUMERIC;
      this.data = data;
    }
    AlphanumericData.getBitsLength = function getBitsLength(length) {
      return 11 * Math.floor(length / 2) + 6 * (length % 2);
    };
    AlphanumericData.prototype.getLength = function getLength() {
      return this.data.length;
    };
    AlphanumericData.prototype.getBitsLength = function getBitsLength() {
      return AlphanumericData.getBitsLength(this.data.length);
    };
    AlphanumericData.prototype.write = function write(bitBuffer) {
      let i;
      for (i = 0; i + 2 <= this.data.length; i += 2) {
        let value = ALPHA_NUM_CHARS.indexOf(this.data[i]) * 45;
        value += ALPHA_NUM_CHARS.indexOf(this.data[i + 1]);
        bitBuffer.put(value, 11);
      }
      if (this.data.length % 2) {
        bitBuffer.put(ALPHA_NUM_CHARS.indexOf(this.data[i]), 6);
      }
    };
    module2.exports = AlphanumericData;
  }
});

// node_modules/qrcode/lib/core/byte-data.js
var require_byte_data = __commonJS({
  "node_modules/qrcode/lib/core/byte-data.js"(exports2, module2) {
    var Mode = require_mode();
    function ByteData(data) {
      this.mode = Mode.BYTE;
      if (typeof data === "string") {
        this.data = new TextEncoder().encode(data);
      } else {
        this.data = new Uint8Array(data);
      }
    }
    ByteData.getBitsLength = function getBitsLength(length) {
      return length * 8;
    };
    ByteData.prototype.getLength = function getLength() {
      return this.data.length;
    };
    ByteData.prototype.getBitsLength = function getBitsLength() {
      return ByteData.getBitsLength(this.data.length);
    };
    ByteData.prototype.write = function(bitBuffer) {
      for (let i = 0, l = this.data.length; i < l; i++) {
        bitBuffer.put(this.data[i], 8);
      }
    };
    module2.exports = ByteData;
  }
});

// node_modules/qrcode/lib/core/kanji-data.js
var require_kanji_data = __commonJS({
  "node_modules/qrcode/lib/core/kanji-data.js"(exports2, module2) {
    var Mode = require_mode();
    var Utils = require_utils();
    function KanjiData(data) {
      this.mode = Mode.KANJI;
      this.data = data;
    }
    KanjiData.getBitsLength = function getBitsLength(length) {
      return length * 13;
    };
    KanjiData.prototype.getLength = function getLength() {
      return this.data.length;
    };
    KanjiData.prototype.getBitsLength = function getBitsLength() {
      return KanjiData.getBitsLength(this.data.length);
    };
    KanjiData.prototype.write = function(bitBuffer) {
      let i;
      for (i = 0; i < this.data.length; i++) {
        let value = Utils.toSJIS(this.data[i]);
        if (value >= 33088 && value <= 40956) {
          value -= 33088;
        } else if (value >= 57408 && value <= 60351) {
          value -= 49472;
        } else {
          throw new Error(
            "Invalid SJIS character: " + this.data[i] + "\nMake sure your charset is UTF-8"
          );
        }
        value = (value >>> 8 & 255) * 192 + (value & 255);
        bitBuffer.put(value, 13);
      }
    };
    module2.exports = KanjiData;
  }
});

// node_modules/dijkstrajs/dijkstra.js
var require_dijkstra = __commonJS({
  "node_modules/dijkstrajs/dijkstra.js"(exports2, module2) {
    "use strict";
    var dijkstra = {
      single_source_shortest_paths: function(graph, s2, d) {
        var predecessors = {};
        var costs = {};
        costs[s2] = 0;
        var open = dijkstra.PriorityQueue.make();
        open.push(s2, 0);
        var closest, u, v, cost_of_s_to_u, adjacent_nodes, cost_of_e, cost_of_s_to_u_plus_cost_of_e, cost_of_s_to_v, first_visit;
        while (!open.empty()) {
          closest = open.pop();
          u = closest.value;
          cost_of_s_to_u = closest.cost;
          adjacent_nodes = graph[u] || {};
          for (v in adjacent_nodes) {
            if (adjacent_nodes.hasOwnProperty(v)) {
              cost_of_e = adjacent_nodes[v];
              cost_of_s_to_u_plus_cost_of_e = cost_of_s_to_u + cost_of_e;
              cost_of_s_to_v = costs[v];
              first_visit = typeof costs[v] === "undefined";
              if (first_visit || cost_of_s_to_v > cost_of_s_to_u_plus_cost_of_e) {
                costs[v] = cost_of_s_to_u_plus_cost_of_e;
                open.push(v, cost_of_s_to_u_plus_cost_of_e);
                predecessors[v] = u;
              }
            }
          }
        }
        if (typeof d !== "undefined" && typeof costs[d] === "undefined") {
          var msg = ["Could not find a path from ", s2, " to ", d, "."].join("");
          throw new Error(msg);
        }
        return predecessors;
      },
      extract_shortest_path_from_predecessor_list: function(predecessors, d) {
        var nodes = [];
        var u = d;
        var predecessor;
        while (u) {
          nodes.push(u);
          predecessor = predecessors[u];
          u = predecessors[u];
        }
        nodes.reverse();
        return nodes;
      },
      find_path: function(graph, s2, d) {
        var predecessors = dijkstra.single_source_shortest_paths(graph, s2, d);
        return dijkstra.extract_shortest_path_from_predecessor_list(
          predecessors,
          d
        );
      },
      /**
       * A very naive priority queue implementation.
       */
      PriorityQueue: {
        make: function(opts) {
          var T = dijkstra.PriorityQueue, t = {}, key;
          opts = opts || {};
          for (key in T) {
            if (T.hasOwnProperty(key)) {
              t[key] = T[key];
            }
          }
          t.queue = [];
          t.sorter = opts.sorter || T.default_sorter;
          return t;
        },
        default_sorter: function(a, b) {
          return a.cost - b.cost;
        },
        /**
         * Add a new item to the queue and ensure the highest priority element
         * is at the front of the queue.
         */
        push: function(value, cost) {
          var item = { value, cost };
          this.queue.push(item);
          this.queue.sort(this.sorter);
        },
        /**
         * Return the highest priority element in the queue.
         */
        pop: function() {
          return this.queue.shift();
        },
        empty: function() {
          return this.queue.length === 0;
        }
      }
    };
    if (typeof module2 !== "undefined") {
      module2.exports = dijkstra;
    }
  }
});

// node_modules/qrcode/lib/core/segments.js
var require_segments = __commonJS({
  "node_modules/qrcode/lib/core/segments.js"(exports2) {
    var Mode = require_mode();
    var NumericData = require_numeric_data();
    var AlphanumericData = require_alphanumeric_data();
    var ByteData = require_byte_data();
    var KanjiData = require_kanji_data();
    var Regex = require_regex();
    var Utils = require_utils();
    var dijkstra = require_dijkstra();
    function getStringByteLength(str) {
      return unescape(encodeURIComponent(str)).length;
    }
    function getSegments(regex, mode, str) {
      const segments = [];
      let result;
      while ((result = regex.exec(str)) !== null) {
        segments.push({
          data: result[0],
          index: result.index,
          mode,
          length: result[0].length
        });
      }
      return segments;
    }
    function getSegmentsFromString(dataStr) {
      const numSegs = getSegments(Regex.NUMERIC, Mode.NUMERIC, dataStr);
      const alphaNumSegs = getSegments(Regex.ALPHANUMERIC, Mode.ALPHANUMERIC, dataStr);
      let byteSegs;
      let kanjiSegs;
      if (Utils.isKanjiModeEnabled()) {
        byteSegs = getSegments(Regex.BYTE, Mode.BYTE, dataStr);
        kanjiSegs = getSegments(Regex.KANJI, Mode.KANJI, dataStr);
      } else {
        byteSegs = getSegments(Regex.BYTE_KANJI, Mode.BYTE, dataStr);
        kanjiSegs = [];
      }
      const segs = numSegs.concat(alphaNumSegs, byteSegs, kanjiSegs);
      return segs.sort(function(s1, s2) {
        return s1.index - s2.index;
      }).map(function(obj) {
        return {
          data: obj.data,
          mode: obj.mode,
          length: obj.length
        };
      });
    }
    function getSegmentBitsLength(length, mode) {
      switch (mode) {
        case Mode.NUMERIC:
          return NumericData.getBitsLength(length);
        case Mode.ALPHANUMERIC:
          return AlphanumericData.getBitsLength(length);
        case Mode.KANJI:
          return KanjiData.getBitsLength(length);
        case Mode.BYTE:
          return ByteData.getBitsLength(length);
      }
    }
    function mergeSegments(segs) {
      return segs.reduce(function(acc, curr) {
        const prevSeg = acc.length - 1 >= 0 ? acc[acc.length - 1] : null;
        if (prevSeg && prevSeg.mode === curr.mode) {
          acc[acc.length - 1].data += curr.data;
          return acc;
        }
        acc.push(curr);
        return acc;
      }, []);
    }
    function buildNodes(segs) {
      const nodes = [];
      for (let i = 0; i < segs.length; i++) {
        const seg = segs[i];
        switch (seg.mode) {
          case Mode.NUMERIC:
            nodes.push([
              seg,
              { data: seg.data, mode: Mode.ALPHANUMERIC, length: seg.length },
              { data: seg.data, mode: Mode.BYTE, length: seg.length }
            ]);
            break;
          case Mode.ALPHANUMERIC:
            nodes.push([
              seg,
              { data: seg.data, mode: Mode.BYTE, length: seg.length }
            ]);
            break;
          case Mode.KANJI:
            nodes.push([
              seg,
              { data: seg.data, mode: Mode.BYTE, length: getStringByteLength(seg.data) }
            ]);
            break;
          case Mode.BYTE:
            nodes.push([
              { data: seg.data, mode: Mode.BYTE, length: getStringByteLength(seg.data) }
            ]);
        }
      }
      return nodes;
    }
    function buildGraph(nodes, version) {
      const table = {};
      const graph = { start: {} };
      let prevNodeIds = ["start"];
      for (let i = 0; i < nodes.length; i++) {
        const nodeGroup = nodes[i];
        const currentNodeIds = [];
        for (let j = 0; j < nodeGroup.length; j++) {
          const node = nodeGroup[j];
          const key = "" + i + j;
          currentNodeIds.push(key);
          table[key] = { node, lastCount: 0 };
          graph[key] = {};
          for (let n = 0; n < prevNodeIds.length; n++) {
            const prevNodeId = prevNodeIds[n];
            if (table[prevNodeId] && table[prevNodeId].node.mode === node.mode) {
              graph[prevNodeId][key] = getSegmentBitsLength(table[prevNodeId].lastCount + node.length, node.mode) - getSegmentBitsLength(table[prevNodeId].lastCount, node.mode);
              table[prevNodeId].lastCount += node.length;
            } else {
              if (table[prevNodeId]) table[prevNodeId].lastCount = node.length;
              graph[prevNodeId][key] = getSegmentBitsLength(node.length, node.mode) + 4 + Mode.getCharCountIndicator(node.mode, version);
            }
          }
        }
        prevNodeIds = currentNodeIds;
      }
      for (let n = 0; n < prevNodeIds.length; n++) {
        graph[prevNodeIds[n]].end = 0;
      }
      return { map: graph, table };
    }
    function buildSingleSegment(data, modesHint) {
      let mode;
      const bestMode = Mode.getBestModeForData(data);
      mode = Mode.from(modesHint, bestMode);
      if (mode !== Mode.BYTE && mode.bit < bestMode.bit) {
        throw new Error('"' + data + '" cannot be encoded with mode ' + Mode.toString(mode) + ".\n Suggested mode is: " + Mode.toString(bestMode));
      }
      if (mode === Mode.KANJI && !Utils.isKanjiModeEnabled()) {
        mode = Mode.BYTE;
      }
      switch (mode) {
        case Mode.NUMERIC:
          return new NumericData(data);
        case Mode.ALPHANUMERIC:
          return new AlphanumericData(data);
        case Mode.KANJI:
          return new KanjiData(data);
        case Mode.BYTE:
          return new ByteData(data);
      }
    }
    exports2.fromArray = function fromArray(array) {
      return array.reduce(function(acc, seg) {
        if (typeof seg === "string") {
          acc.push(buildSingleSegment(seg, null));
        } else if (seg.data) {
          acc.push(buildSingleSegment(seg.data, seg.mode));
        }
        return acc;
      }, []);
    };
    exports2.fromString = function fromString(data, version) {
      const segs = getSegmentsFromString(data, Utils.isKanjiModeEnabled());
      const nodes = buildNodes(segs);
      const graph = buildGraph(nodes, version);
      const path2 = dijkstra.find_path(graph.map, "start", "end");
      const optimizedSegs = [];
      for (let i = 1; i < path2.length - 1; i++) {
        optimizedSegs.push(graph.table[path2[i]].node);
      }
      return exports2.fromArray(mergeSegments(optimizedSegs));
    };
    exports2.rawSplit = function rawSplit(data) {
      return exports2.fromArray(
        getSegmentsFromString(data, Utils.isKanjiModeEnabled())
      );
    };
  }
});

// node_modules/qrcode/lib/core/qrcode.js
var require_qrcode = __commonJS({
  "node_modules/qrcode/lib/core/qrcode.js"(exports2) {
    var Utils = require_utils();
    var ECLevel = require_error_correction_level();
    var BitBuffer = require_bit_buffer();
    var BitMatrix = require_bit_matrix();
    var AlignmentPattern = require_alignment_pattern();
    var FinderPattern = require_finder_pattern();
    var MaskPattern = require_mask_pattern();
    var ECCode = require_error_correction_code();
    var ReedSolomonEncoder = require_reed_solomon_encoder();
    var Version = require_version();
    var FormatInfo = require_format_info();
    var Mode = require_mode();
    var Segments = require_segments();
    function setupFinderPattern(matrix, version) {
      const size = matrix.size;
      const pos = FinderPattern.getPositions(version);
      for (let i = 0; i < pos.length; i++) {
        const row = pos[i][0];
        const col = pos[i][1];
        for (let r = -1; r <= 7; r++) {
          if (row + r <= -1 || size <= row + r) continue;
          for (let c = -1; c <= 7; c++) {
            if (col + c <= -1 || size <= col + c) continue;
            if (r >= 0 && r <= 6 && (c === 0 || c === 6) || c >= 0 && c <= 6 && (r === 0 || r === 6) || r >= 2 && r <= 4 && c >= 2 && c <= 4) {
              matrix.set(row + r, col + c, true, true);
            } else {
              matrix.set(row + r, col + c, false, true);
            }
          }
        }
      }
    }
    function setupTimingPattern(matrix) {
      const size = matrix.size;
      for (let r = 8; r < size - 8; r++) {
        const value = r % 2 === 0;
        matrix.set(r, 6, value, true);
        matrix.set(6, r, value, true);
      }
    }
    function setupAlignmentPattern(matrix, version) {
      const pos = AlignmentPattern.getPositions(version);
      for (let i = 0; i < pos.length; i++) {
        const row = pos[i][0];
        const col = pos[i][1];
        for (let r = -2; r <= 2; r++) {
          for (let c = -2; c <= 2; c++) {
            if (r === -2 || r === 2 || c === -2 || c === 2 || r === 0 && c === 0) {
              matrix.set(row + r, col + c, true, true);
            } else {
              matrix.set(row + r, col + c, false, true);
            }
          }
        }
      }
    }
    function setupVersionInfo(matrix, version) {
      const size = matrix.size;
      const bits = Version.getEncodedBits(version);
      let row, col, mod;
      for (let i = 0; i < 18; i++) {
        row = Math.floor(i / 3);
        col = i % 3 + size - 8 - 3;
        mod = (bits >> i & 1) === 1;
        matrix.set(row, col, mod, true);
        matrix.set(col, row, mod, true);
      }
    }
    function setupFormatInfo(matrix, errorCorrectionLevel, maskPattern) {
      const size = matrix.size;
      const bits = FormatInfo.getEncodedBits(errorCorrectionLevel, maskPattern);
      let i, mod;
      for (i = 0; i < 15; i++) {
        mod = (bits >> i & 1) === 1;
        if (i < 6) {
          matrix.set(i, 8, mod, true);
        } else if (i < 8) {
          matrix.set(i + 1, 8, mod, true);
        } else {
          matrix.set(size - 15 + i, 8, mod, true);
        }
        if (i < 8) {
          matrix.set(8, size - i - 1, mod, true);
        } else if (i < 9) {
          matrix.set(8, 15 - i - 1 + 1, mod, true);
        } else {
          matrix.set(8, 15 - i - 1, mod, true);
        }
      }
      matrix.set(size - 8, 8, 1, true);
    }
    function setupData(matrix, data) {
      const size = matrix.size;
      let inc = -1;
      let row = size - 1;
      let bitIndex = 7;
      let byteIndex = 0;
      for (let col = size - 1; col > 0; col -= 2) {
        if (col === 6) col--;
        while (true) {
          for (let c = 0; c < 2; c++) {
            if (!matrix.isReserved(row, col - c)) {
              let dark = false;
              if (byteIndex < data.length) {
                dark = (data[byteIndex] >>> bitIndex & 1) === 1;
              }
              matrix.set(row, col - c, dark);
              bitIndex--;
              if (bitIndex === -1) {
                byteIndex++;
                bitIndex = 7;
              }
            }
          }
          row += inc;
          if (row < 0 || size <= row) {
            row -= inc;
            inc = -inc;
            break;
          }
        }
      }
    }
    function createData(version, errorCorrectionLevel, segments) {
      const buffer = new BitBuffer();
      segments.forEach(function(data) {
        buffer.put(data.mode.bit, 4);
        buffer.put(data.getLength(), Mode.getCharCountIndicator(data.mode, version));
        data.write(buffer);
      });
      const totalCodewords = Utils.getSymbolTotalCodewords(version);
      const ecTotalCodewords = ECCode.getTotalCodewordsCount(version, errorCorrectionLevel);
      const dataTotalCodewordsBits = (totalCodewords - ecTotalCodewords) * 8;
      if (buffer.getLengthInBits() + 4 <= dataTotalCodewordsBits) {
        buffer.put(0, 4);
      }
      while (buffer.getLengthInBits() % 8 !== 0) {
        buffer.putBit(0);
      }
      const remainingByte = (dataTotalCodewordsBits - buffer.getLengthInBits()) / 8;
      for (let i = 0; i < remainingByte; i++) {
        buffer.put(i % 2 ? 17 : 236, 8);
      }
      return createCodewords(buffer, version, errorCorrectionLevel);
    }
    function createCodewords(bitBuffer, version, errorCorrectionLevel) {
      const totalCodewords = Utils.getSymbolTotalCodewords(version);
      const ecTotalCodewords = ECCode.getTotalCodewordsCount(version, errorCorrectionLevel);
      const dataTotalCodewords = totalCodewords - ecTotalCodewords;
      const ecTotalBlocks = ECCode.getBlocksCount(version, errorCorrectionLevel);
      const blocksInGroup2 = totalCodewords % ecTotalBlocks;
      const blocksInGroup1 = ecTotalBlocks - blocksInGroup2;
      const totalCodewordsInGroup1 = Math.floor(totalCodewords / ecTotalBlocks);
      const dataCodewordsInGroup1 = Math.floor(dataTotalCodewords / ecTotalBlocks);
      const dataCodewordsInGroup2 = dataCodewordsInGroup1 + 1;
      const ecCount = totalCodewordsInGroup1 - dataCodewordsInGroup1;
      const rs = new ReedSolomonEncoder(ecCount);
      let offset = 0;
      const dcData = new Array(ecTotalBlocks);
      const ecData = new Array(ecTotalBlocks);
      let maxDataSize = 0;
      const buffer = new Uint8Array(bitBuffer.buffer);
      for (let b = 0; b < ecTotalBlocks; b++) {
        const dataSize = b < blocksInGroup1 ? dataCodewordsInGroup1 : dataCodewordsInGroup2;
        dcData[b] = buffer.slice(offset, offset + dataSize);
        ecData[b] = rs.encode(dcData[b]);
        offset += dataSize;
        maxDataSize = Math.max(maxDataSize, dataSize);
      }
      const data = new Uint8Array(totalCodewords);
      let index = 0;
      let i, r;
      for (i = 0; i < maxDataSize; i++) {
        for (r = 0; r < ecTotalBlocks; r++) {
          if (i < dcData[r].length) {
            data[index++] = dcData[r][i];
          }
        }
      }
      for (i = 0; i < ecCount; i++) {
        for (r = 0; r < ecTotalBlocks; r++) {
          data[index++] = ecData[r][i];
        }
      }
      return data;
    }
    function createSymbol(data, version, errorCorrectionLevel, maskPattern) {
      let segments;
      if (Array.isArray(data)) {
        segments = Segments.fromArray(data);
      } else if (typeof data === "string") {
        let estimatedVersion = version;
        if (!estimatedVersion) {
          const rawSegments = Segments.rawSplit(data);
          estimatedVersion = Version.getBestVersionForData(rawSegments, errorCorrectionLevel);
        }
        segments = Segments.fromString(data, estimatedVersion || 40);
      } else {
        throw new Error("Invalid data");
      }
      const bestVersion = Version.getBestVersionForData(segments, errorCorrectionLevel);
      if (!bestVersion) {
        throw new Error("The amount of data is too big to be stored in a QR Code");
      }
      if (!version) {
        version = bestVersion;
      } else if (version < bestVersion) {
        throw new Error(
          "\nThe chosen QR Code version cannot contain this amount of data.\nMinimum version required to store current data is: " + bestVersion + ".\n"
        );
      }
      const dataBits = createData(version, errorCorrectionLevel, segments);
      const moduleCount = Utils.getSymbolSize(version);
      const modules = new BitMatrix(moduleCount);
      setupFinderPattern(modules, version);
      setupTimingPattern(modules);
      setupAlignmentPattern(modules, version);
      setupFormatInfo(modules, errorCorrectionLevel, 0);
      if (version >= 7) {
        setupVersionInfo(modules, version);
      }
      setupData(modules, dataBits);
      if (isNaN(maskPattern)) {
        maskPattern = MaskPattern.getBestMask(
          modules,
          setupFormatInfo.bind(null, modules, errorCorrectionLevel)
        );
      }
      MaskPattern.applyMask(maskPattern, modules);
      setupFormatInfo(modules, errorCorrectionLevel, maskPattern);
      return {
        modules,
        version,
        errorCorrectionLevel,
        maskPattern,
        segments
      };
    }
    exports2.create = function create(data, options) {
      if (typeof data === "undefined" || data === "") {
        throw new Error("No input text");
      }
      let errorCorrectionLevel = ECLevel.M;
      let version;
      let mask;
      if (typeof options !== "undefined") {
        errorCorrectionLevel = ECLevel.from(options.errorCorrectionLevel, ECLevel.M);
        version = Version.from(options.version);
        mask = MaskPattern.from(options.maskPattern);
        if (options.toSJISFunc) {
          Utils.setToSJISFunction(options.toSJISFunc);
        }
      }
      return createSymbol(data, version, errorCorrectionLevel, mask);
    };
  }
});

// node_modules/pngjs/lib/chunkstream.js
var require_chunkstream = __commonJS({
  "node_modules/pngjs/lib/chunkstream.js"(exports2, module2) {
    "use strict";
    var util = require("util");
    var Stream = require("stream");
    var ChunkStream = module2.exports = function() {
      Stream.call(this);
      this._buffers = [];
      this._buffered = 0;
      this._reads = [];
      this._paused = false;
      this._encoding = "utf8";
      this.writable = true;
    };
    util.inherits(ChunkStream, Stream);
    ChunkStream.prototype.read = function(length, callback) {
      this._reads.push({
        length: Math.abs(length),
        // if length < 0 then at most this length
        allowLess: length < 0,
        func: callback
      });
      process.nextTick(
        function() {
          this._process();
          if (this._paused && this._reads && this._reads.length > 0) {
            this._paused = false;
            this.emit("drain");
          }
        }.bind(this)
      );
    };
    ChunkStream.prototype.write = function(data, encoding) {
      if (!this.writable) {
        this.emit("error", new Error("Stream not writable"));
        return false;
      }
      let dataBuffer;
      if (Buffer.isBuffer(data)) {
        dataBuffer = data;
      } else {
        dataBuffer = Buffer.from(data, encoding || this._encoding);
      }
      this._buffers.push(dataBuffer);
      this._buffered += dataBuffer.length;
      this._process();
      if (this._reads && this._reads.length === 0) {
        this._paused = true;
      }
      return this.writable && !this._paused;
    };
    ChunkStream.prototype.end = function(data, encoding) {
      if (data) {
        this.write(data, encoding);
      }
      this.writable = false;
      if (!this._buffers) {
        return;
      }
      if (this._buffers.length === 0) {
        this._end();
      } else {
        this._buffers.push(null);
        this._process();
      }
    };
    ChunkStream.prototype.destroySoon = ChunkStream.prototype.end;
    ChunkStream.prototype._end = function() {
      if (this._reads.length > 0) {
        this.emit("error", new Error("Unexpected end of input"));
      }
      this.destroy();
    };
    ChunkStream.prototype.destroy = function() {
      if (!this._buffers) {
        return;
      }
      this.writable = false;
      this._reads = null;
      this._buffers = null;
      this.emit("close");
    };
    ChunkStream.prototype._processReadAllowingLess = function(read) {
      this._reads.shift();
      let smallerBuf = this._buffers[0];
      if (smallerBuf.length > read.length) {
        this._buffered -= read.length;
        this._buffers[0] = smallerBuf.slice(read.length);
        read.func.call(this, smallerBuf.slice(0, read.length));
      } else {
        this._buffered -= smallerBuf.length;
        this._buffers.shift();
        read.func.call(this, smallerBuf);
      }
    };
    ChunkStream.prototype._processRead = function(read) {
      this._reads.shift();
      let pos = 0;
      let count = 0;
      let data = Buffer.alloc(read.length);
      while (pos < read.length) {
        let buf = this._buffers[count++];
        let len = Math.min(buf.length, read.length - pos);
        buf.copy(data, pos, 0, len);
        pos += len;
        if (len !== buf.length) {
          this._buffers[--count] = buf.slice(len);
        }
      }
      if (count > 0) {
        this._buffers.splice(0, count);
      }
      this._buffered -= read.length;
      read.func.call(this, data);
    };
    ChunkStream.prototype._process = function() {
      try {
        while (this._buffered > 0 && this._reads && this._reads.length > 0) {
          let read = this._reads[0];
          if (read.allowLess) {
            this._processReadAllowingLess(read);
          } else if (this._buffered >= read.length) {
            this._processRead(read);
          } else {
            break;
          }
        }
        if (this._buffers && !this.writable) {
          this._end();
        }
      } catch (ex) {
        this.emit("error", ex);
      }
    };
  }
});

// node_modules/pngjs/lib/interlace.js
var require_interlace = __commonJS({
  "node_modules/pngjs/lib/interlace.js"(exports2) {
    "use strict";
    var imagePasses = [
      {
        // pass 1 - 1px
        x: [0],
        y: [0]
      },
      {
        // pass 2 - 1px
        x: [4],
        y: [0]
      },
      {
        // pass 3 - 2px
        x: [0, 4],
        y: [4]
      },
      {
        // pass 4 - 4px
        x: [2, 6],
        y: [0, 4]
      },
      {
        // pass 5 - 8px
        x: [0, 2, 4, 6],
        y: [2, 6]
      },
      {
        // pass 6 - 16px
        x: [1, 3, 5, 7],
        y: [0, 2, 4, 6]
      },
      {
        // pass 7 - 32px
        x: [0, 1, 2, 3, 4, 5, 6, 7],
        y: [1, 3, 5, 7]
      }
    ];
    exports2.getImagePasses = function(width, height) {
      let images = [];
      let xLeftOver = width % 8;
      let yLeftOver = height % 8;
      let xRepeats = (width - xLeftOver) / 8;
      let yRepeats = (height - yLeftOver) / 8;
      for (let i = 0; i < imagePasses.length; i++) {
        let pass = imagePasses[i];
        let passWidth = xRepeats * pass.x.length;
        let passHeight = yRepeats * pass.y.length;
        for (let j = 0; j < pass.x.length; j++) {
          if (pass.x[j] < xLeftOver) {
            passWidth++;
          } else {
            break;
          }
        }
        for (let j = 0; j < pass.y.length; j++) {
          if (pass.y[j] < yLeftOver) {
            passHeight++;
          } else {
            break;
          }
        }
        if (passWidth > 0 && passHeight > 0) {
          images.push({ width: passWidth, height: passHeight, index: i });
        }
      }
      return images;
    };
    exports2.getInterlaceIterator = function(width) {
      return function(x, y, pass) {
        let outerXLeftOver = x % imagePasses[pass].x.length;
        let outerX = (x - outerXLeftOver) / imagePasses[pass].x.length * 8 + imagePasses[pass].x[outerXLeftOver];
        let outerYLeftOver = y % imagePasses[pass].y.length;
        let outerY = (y - outerYLeftOver) / imagePasses[pass].y.length * 8 + imagePasses[pass].y[outerYLeftOver];
        return outerX * 4 + outerY * width * 4;
      };
    };
  }
});

// node_modules/pngjs/lib/paeth-predictor.js
var require_paeth_predictor = __commonJS({
  "node_modules/pngjs/lib/paeth-predictor.js"(exports2, module2) {
    "use strict";
    module2.exports = function paethPredictor(left, above, upLeft) {
      let paeth = left + above - upLeft;
      let pLeft = Math.abs(paeth - left);
      let pAbove = Math.abs(paeth - above);
      let pUpLeft = Math.abs(paeth - upLeft);
      if (pLeft <= pAbove && pLeft <= pUpLeft) {
        return left;
      }
      if (pAbove <= pUpLeft) {
        return above;
      }
      return upLeft;
    };
  }
});

// node_modules/pngjs/lib/filter-parse.js
var require_filter_parse = __commonJS({
  "node_modules/pngjs/lib/filter-parse.js"(exports2, module2) {
    "use strict";
    var interlaceUtils = require_interlace();
    var paethPredictor = require_paeth_predictor();
    function getByteWidth(width, bpp, depth) {
      let byteWidth = width * bpp;
      if (depth !== 8) {
        byteWidth = Math.ceil(byteWidth / (8 / depth));
      }
      return byteWidth;
    }
    var Filter = module2.exports = function(bitmapInfo, dependencies) {
      let width = bitmapInfo.width;
      let height = bitmapInfo.height;
      let interlace = bitmapInfo.interlace;
      let bpp = bitmapInfo.bpp;
      let depth = bitmapInfo.depth;
      this.read = dependencies.read;
      this.write = dependencies.write;
      this.complete = dependencies.complete;
      this._imageIndex = 0;
      this._images = [];
      if (interlace) {
        let passes = interlaceUtils.getImagePasses(width, height);
        for (let i = 0; i < passes.length; i++) {
          this._images.push({
            byteWidth: getByteWidth(passes[i].width, bpp, depth),
            height: passes[i].height,
            lineIndex: 0
          });
        }
      } else {
        this._images.push({
          byteWidth: getByteWidth(width, bpp, depth),
          height,
          lineIndex: 0
        });
      }
      if (depth === 8) {
        this._xComparison = bpp;
      } else if (depth === 16) {
        this._xComparison = bpp * 2;
      } else {
        this._xComparison = 1;
      }
    };
    Filter.prototype.start = function() {
      this.read(
        this._images[this._imageIndex].byteWidth + 1,
        this._reverseFilterLine.bind(this)
      );
    };
    Filter.prototype._unFilterType1 = function(rawData, unfilteredLine, byteWidth) {
      let xComparison = this._xComparison;
      let xBiggerThan = xComparison - 1;
      for (let x = 0; x < byteWidth; x++) {
        let rawByte = rawData[1 + x];
        let f1Left = x > xBiggerThan ? unfilteredLine[x - xComparison] : 0;
        unfilteredLine[x] = rawByte + f1Left;
      }
    };
    Filter.prototype._unFilterType2 = function(rawData, unfilteredLine, byteWidth) {
      let lastLine = this._lastLine;
      for (let x = 0; x < byteWidth; x++) {
        let rawByte = rawData[1 + x];
        let f2Up = lastLine ? lastLine[x] : 0;
        unfilteredLine[x] = rawByte + f2Up;
      }
    };
    Filter.prototype._unFilterType3 = function(rawData, unfilteredLine, byteWidth) {
      let xComparison = this._xComparison;
      let xBiggerThan = xComparison - 1;
      let lastLine = this._lastLine;
      for (let x = 0; x < byteWidth; x++) {
        let rawByte = rawData[1 + x];
        let f3Up = lastLine ? lastLine[x] : 0;
        let f3Left = x > xBiggerThan ? unfilteredLine[x - xComparison] : 0;
        let f3Add = Math.floor((f3Left + f3Up) / 2);
        unfilteredLine[x] = rawByte + f3Add;
      }
    };
    Filter.prototype._unFilterType4 = function(rawData, unfilteredLine, byteWidth) {
      let xComparison = this._xComparison;
      let xBiggerThan = xComparison - 1;
      let lastLine = this._lastLine;
      for (let x = 0; x < byteWidth; x++) {
        let rawByte = rawData[1 + x];
        let f4Up = lastLine ? lastLine[x] : 0;
        let f4Left = x > xBiggerThan ? unfilteredLine[x - xComparison] : 0;
        let f4UpLeft = x > xBiggerThan && lastLine ? lastLine[x - xComparison] : 0;
        let f4Add = paethPredictor(f4Left, f4Up, f4UpLeft);
        unfilteredLine[x] = rawByte + f4Add;
      }
    };
    Filter.prototype._reverseFilterLine = function(rawData) {
      let filter = rawData[0];
      let unfilteredLine;
      let currentImage = this._images[this._imageIndex];
      let byteWidth = currentImage.byteWidth;
      if (filter === 0) {
        unfilteredLine = rawData.slice(1, byteWidth + 1);
      } else {
        unfilteredLine = Buffer.alloc(byteWidth);
        switch (filter) {
          case 1:
            this._unFilterType1(rawData, unfilteredLine, byteWidth);
            break;
          case 2:
            this._unFilterType2(rawData, unfilteredLine, byteWidth);
            break;
          case 3:
            this._unFilterType3(rawData, unfilteredLine, byteWidth);
            break;
          case 4:
            this._unFilterType4(rawData, unfilteredLine, byteWidth);
            break;
          default:
            throw new Error("Unrecognised filter type - " + filter);
        }
      }
      this.write(unfilteredLine);
      currentImage.lineIndex++;
      if (currentImage.lineIndex >= currentImage.height) {
        this._lastLine = null;
        this._imageIndex++;
        currentImage = this._images[this._imageIndex];
      } else {
        this._lastLine = unfilteredLine;
      }
      if (currentImage) {
        this.read(currentImage.byteWidth + 1, this._reverseFilterLine.bind(this));
      } else {
        this._lastLine = null;
        this.complete();
      }
    };
  }
});

// node_modules/pngjs/lib/filter-parse-async.js
var require_filter_parse_async = __commonJS({
  "node_modules/pngjs/lib/filter-parse-async.js"(exports2, module2) {
    "use strict";
    var util = require("util");
    var ChunkStream = require_chunkstream();
    var Filter = require_filter_parse();
    var FilterAsync = module2.exports = function(bitmapInfo) {
      ChunkStream.call(this);
      let buffers = [];
      let that = this;
      this._filter = new Filter(bitmapInfo, {
        read: this.read.bind(this),
        write: function(buffer) {
          buffers.push(buffer);
        },
        complete: function() {
          that.emit("complete", Buffer.concat(buffers));
        }
      });
      this._filter.start();
    };
    util.inherits(FilterAsync, ChunkStream);
  }
});

// node_modules/pngjs/lib/constants.js
var require_constants = __commonJS({
  "node_modules/pngjs/lib/constants.js"(exports2, module2) {
    "use strict";
    module2.exports = {
      PNG_SIGNATURE: [137, 80, 78, 71, 13, 10, 26, 10],
      TYPE_IHDR: 1229472850,
      TYPE_IEND: 1229278788,
      TYPE_IDAT: 1229209940,
      TYPE_PLTE: 1347179589,
      TYPE_tRNS: 1951551059,
      // eslint-disable-line camelcase
      TYPE_gAMA: 1732332865,
      // eslint-disable-line camelcase
      // color-type bits
      COLORTYPE_GRAYSCALE: 0,
      COLORTYPE_PALETTE: 1,
      COLORTYPE_COLOR: 2,
      COLORTYPE_ALPHA: 4,
      // e.g. grayscale and alpha
      // color-type combinations
      COLORTYPE_PALETTE_COLOR: 3,
      COLORTYPE_COLOR_ALPHA: 6,
      COLORTYPE_TO_BPP_MAP: {
        0: 1,
        2: 3,
        3: 1,
        4: 2,
        6: 4
      },
      GAMMA_DIVISION: 1e5
    };
  }
});

// node_modules/pngjs/lib/crc.js
var require_crc = __commonJS({
  "node_modules/pngjs/lib/crc.js"(exports2, module2) {
    "use strict";
    var crcTable = [];
    (function() {
      for (let i = 0; i < 256; i++) {
        let currentCrc = i;
        for (let j = 0; j < 8; j++) {
          if (currentCrc & 1) {
            currentCrc = 3988292384 ^ currentCrc >>> 1;
          } else {
            currentCrc = currentCrc >>> 1;
          }
        }
        crcTable[i] = currentCrc;
      }
    })();
    var CrcCalculator = module2.exports = function() {
      this._crc = -1;
    };
    CrcCalculator.prototype.write = function(data) {
      for (let i = 0; i < data.length; i++) {
        this._crc = crcTable[(this._crc ^ data[i]) & 255] ^ this._crc >>> 8;
      }
      return true;
    };
    CrcCalculator.prototype.crc32 = function() {
      return this._crc ^ -1;
    };
    CrcCalculator.crc32 = function(buf) {
      let crc = -1;
      for (let i = 0; i < buf.length; i++) {
        crc = crcTable[(crc ^ buf[i]) & 255] ^ crc >>> 8;
      }
      return crc ^ -1;
    };
  }
});

// node_modules/pngjs/lib/parser.js
var require_parser = __commonJS({
  "node_modules/pngjs/lib/parser.js"(exports2, module2) {
    "use strict";
    var constants = require_constants();
    var CrcCalculator = require_crc();
    var Parser = module2.exports = function(options, dependencies) {
      this._options = options;
      options.checkCRC = options.checkCRC !== false;
      this._hasIHDR = false;
      this._hasIEND = false;
      this._emittedHeadersFinished = false;
      this._palette = [];
      this._colorType = 0;
      this._chunks = {};
      this._chunks[constants.TYPE_IHDR] = this._handleIHDR.bind(this);
      this._chunks[constants.TYPE_IEND] = this._handleIEND.bind(this);
      this._chunks[constants.TYPE_IDAT] = this._handleIDAT.bind(this);
      this._chunks[constants.TYPE_PLTE] = this._handlePLTE.bind(this);
      this._chunks[constants.TYPE_tRNS] = this._handleTRNS.bind(this);
      this._chunks[constants.TYPE_gAMA] = this._handleGAMA.bind(this);
      this.read = dependencies.read;
      this.error = dependencies.error;
      this.metadata = dependencies.metadata;
      this.gamma = dependencies.gamma;
      this.transColor = dependencies.transColor;
      this.palette = dependencies.palette;
      this.parsed = dependencies.parsed;
      this.inflateData = dependencies.inflateData;
      this.finished = dependencies.finished;
      this.simpleTransparency = dependencies.simpleTransparency;
      this.headersFinished = dependencies.headersFinished || function() {
      };
    };
    Parser.prototype.start = function() {
      this.read(constants.PNG_SIGNATURE.length, this._parseSignature.bind(this));
    };
    Parser.prototype._parseSignature = function(data) {
      let signature = constants.PNG_SIGNATURE;
      for (let i = 0; i < signature.length; i++) {
        if (data[i] !== signature[i]) {
          this.error(new Error("Invalid file signature"));
          return;
        }
      }
      this.read(8, this._parseChunkBegin.bind(this));
    };
    Parser.prototype._parseChunkBegin = function(data) {
      let length = data.readUInt32BE(0);
      let type = data.readUInt32BE(4);
      let name = "";
      for (let i = 4; i < 8; i++) {
        name += String.fromCharCode(data[i]);
      }
      let ancillary = Boolean(data[4] & 32);
      if (!this._hasIHDR && type !== constants.TYPE_IHDR) {
        this.error(new Error("Expected IHDR on beggining"));
        return;
      }
      this._crc = new CrcCalculator();
      this._crc.write(Buffer.from(name));
      if (this._chunks[type]) {
        return this._chunks[type](length);
      }
      if (!ancillary) {
        this.error(new Error("Unsupported critical chunk type " + name));
        return;
      }
      this.read(length + 4, this._skipChunk.bind(this));
    };
    Parser.prototype._skipChunk = function() {
      this.read(8, this._parseChunkBegin.bind(this));
    };
    Parser.prototype._handleChunkEnd = function() {
      this.read(4, this._parseChunkEnd.bind(this));
    };
    Parser.prototype._parseChunkEnd = function(data) {
      let fileCrc = data.readInt32BE(0);
      let calcCrc = this._crc.crc32();
      if (this._options.checkCRC && calcCrc !== fileCrc) {
        this.error(new Error("Crc error - " + fileCrc + " - " + calcCrc));
        return;
      }
      if (!this._hasIEND) {
        this.read(8, this._parseChunkBegin.bind(this));
      }
    };
    Parser.prototype._handleIHDR = function(length) {
      this.read(length, this._parseIHDR.bind(this));
    };
    Parser.prototype._parseIHDR = function(data) {
      this._crc.write(data);
      let width = data.readUInt32BE(0);
      let height = data.readUInt32BE(4);
      let depth = data[8];
      let colorType = data[9];
      let compr = data[10];
      let filter = data[11];
      let interlace = data[12];
      if (depth !== 8 && depth !== 4 && depth !== 2 && depth !== 1 && depth !== 16) {
        this.error(new Error("Unsupported bit depth " + depth));
        return;
      }
      if (!(colorType in constants.COLORTYPE_TO_BPP_MAP)) {
        this.error(new Error("Unsupported color type"));
        return;
      }
      if (compr !== 0) {
        this.error(new Error("Unsupported compression method"));
        return;
      }
      if (filter !== 0) {
        this.error(new Error("Unsupported filter method"));
        return;
      }
      if (interlace !== 0 && interlace !== 1) {
        this.error(new Error("Unsupported interlace method"));
        return;
      }
      this._colorType = colorType;
      let bpp = constants.COLORTYPE_TO_BPP_MAP[this._colorType];
      this._hasIHDR = true;
      this.metadata({
        width,
        height,
        depth,
        interlace: Boolean(interlace),
        palette: Boolean(colorType & constants.COLORTYPE_PALETTE),
        color: Boolean(colorType & constants.COLORTYPE_COLOR),
        alpha: Boolean(colorType & constants.COLORTYPE_ALPHA),
        bpp,
        colorType
      });
      this._handleChunkEnd();
    };
    Parser.prototype._handlePLTE = function(length) {
      this.read(length, this._parsePLTE.bind(this));
    };
    Parser.prototype._parsePLTE = function(data) {
      this._crc.write(data);
      let entries = Math.floor(data.length / 3);
      for (let i = 0; i < entries; i++) {
        this._palette.push([data[i * 3], data[i * 3 + 1], data[i * 3 + 2], 255]);
      }
      this.palette(this._palette);
      this._handleChunkEnd();
    };
    Parser.prototype._handleTRNS = function(length) {
      this.simpleTransparency();
      this.read(length, this._parseTRNS.bind(this));
    };
    Parser.prototype._parseTRNS = function(data) {
      this._crc.write(data);
      if (this._colorType === constants.COLORTYPE_PALETTE_COLOR) {
        if (this._palette.length === 0) {
          this.error(new Error("Transparency chunk must be after palette"));
          return;
        }
        if (data.length > this._palette.length) {
          this.error(new Error("More transparent colors than palette size"));
          return;
        }
        for (let i = 0; i < data.length; i++) {
          this._palette[i][3] = data[i];
        }
        this.palette(this._palette);
      }
      if (this._colorType === constants.COLORTYPE_GRAYSCALE) {
        this.transColor([data.readUInt16BE(0)]);
      }
      if (this._colorType === constants.COLORTYPE_COLOR) {
        this.transColor([
          data.readUInt16BE(0),
          data.readUInt16BE(2),
          data.readUInt16BE(4)
        ]);
      }
      this._handleChunkEnd();
    };
    Parser.prototype._handleGAMA = function(length) {
      this.read(length, this._parseGAMA.bind(this));
    };
    Parser.prototype._parseGAMA = function(data) {
      this._crc.write(data);
      this.gamma(data.readUInt32BE(0) / constants.GAMMA_DIVISION);
      this._handleChunkEnd();
    };
    Parser.prototype._handleIDAT = function(length) {
      if (!this._emittedHeadersFinished) {
        this._emittedHeadersFinished = true;
        this.headersFinished();
      }
      this.read(-length, this._parseIDAT.bind(this, length));
    };
    Parser.prototype._parseIDAT = function(length, data) {
      this._crc.write(data);
      if (this._colorType === constants.COLORTYPE_PALETTE_COLOR && this._palette.length === 0) {
        throw new Error("Expected palette not found");
      }
      this.inflateData(data);
      let leftOverLength = length - data.length;
      if (leftOverLength > 0) {
        this._handleIDAT(leftOverLength);
      } else {
        this._handleChunkEnd();
      }
    };
    Parser.prototype._handleIEND = function(length) {
      this.read(length, this._parseIEND.bind(this));
    };
    Parser.prototype._parseIEND = function(data) {
      this._crc.write(data);
      this._hasIEND = true;
      this._handleChunkEnd();
      if (this.finished) {
        this.finished();
      }
    };
  }
});

// node_modules/pngjs/lib/bitmapper.js
var require_bitmapper = __commonJS({
  "node_modules/pngjs/lib/bitmapper.js"(exports2) {
    "use strict";
    var interlaceUtils = require_interlace();
    var pixelBppMapper = [
      // 0 - dummy entry
      function() {
      },
      // 1 - L
      // 0: 0, 1: 0, 2: 0, 3: 0xff
      function(pxData, data, pxPos, rawPos) {
        if (rawPos === data.length) {
          throw new Error("Ran out of data");
        }
        let pixel = data[rawPos];
        pxData[pxPos] = pixel;
        pxData[pxPos + 1] = pixel;
        pxData[pxPos + 2] = pixel;
        pxData[pxPos + 3] = 255;
      },
      // 2 - LA
      // 0: 0, 1: 0, 2: 0, 3: 1
      function(pxData, data, pxPos, rawPos) {
        if (rawPos + 1 >= data.length) {
          throw new Error("Ran out of data");
        }
        let pixel = data[rawPos];
        pxData[pxPos] = pixel;
        pxData[pxPos + 1] = pixel;
        pxData[pxPos + 2] = pixel;
        pxData[pxPos + 3] = data[rawPos + 1];
      },
      // 3 - RGB
      // 0: 0, 1: 1, 2: 2, 3: 0xff
      function(pxData, data, pxPos, rawPos) {
        if (rawPos + 2 >= data.length) {
          throw new Error("Ran out of data");
        }
        pxData[pxPos] = data[rawPos];
        pxData[pxPos + 1] = data[rawPos + 1];
        pxData[pxPos + 2] = data[rawPos + 2];
        pxData[pxPos + 3] = 255;
      },
      // 4 - RGBA
      // 0: 0, 1: 1, 2: 2, 3: 3
      function(pxData, data, pxPos, rawPos) {
        if (rawPos + 3 >= data.length) {
          throw new Error("Ran out of data");
        }
        pxData[pxPos] = data[rawPos];
        pxData[pxPos + 1] = data[rawPos + 1];
        pxData[pxPos + 2] = data[rawPos + 2];
        pxData[pxPos + 3] = data[rawPos + 3];
      }
    ];
    var pixelBppCustomMapper = [
      // 0 - dummy entry
      function() {
      },
      // 1 - L
      // 0: 0, 1: 0, 2: 0, 3: 0xff
      function(pxData, pixelData, pxPos, maxBit) {
        let pixel = pixelData[0];
        pxData[pxPos] = pixel;
        pxData[pxPos + 1] = pixel;
        pxData[pxPos + 2] = pixel;
        pxData[pxPos + 3] = maxBit;
      },
      // 2 - LA
      // 0: 0, 1: 0, 2: 0, 3: 1
      function(pxData, pixelData, pxPos) {
        let pixel = pixelData[0];
        pxData[pxPos] = pixel;
        pxData[pxPos + 1] = pixel;
        pxData[pxPos + 2] = pixel;
        pxData[pxPos + 3] = pixelData[1];
      },
      // 3 - RGB
      // 0: 0, 1: 1, 2: 2, 3: 0xff
      function(pxData, pixelData, pxPos, maxBit) {
        pxData[pxPos] = pixelData[0];
        pxData[pxPos + 1] = pixelData[1];
        pxData[pxPos + 2] = pixelData[2];
        pxData[pxPos + 3] = maxBit;
      },
      // 4 - RGBA
      // 0: 0, 1: 1, 2: 2, 3: 3
      function(pxData, pixelData, pxPos) {
        pxData[pxPos] = pixelData[0];
        pxData[pxPos + 1] = pixelData[1];
        pxData[pxPos + 2] = pixelData[2];
        pxData[pxPos + 3] = pixelData[3];
      }
    ];
    function bitRetriever(data, depth) {
      let leftOver = [];
      let i = 0;
      function split() {
        if (i === data.length) {
          throw new Error("Ran out of data");
        }
        let byte = data[i];
        i++;
        let byte8, byte7, byte6, byte5, byte4, byte3, byte2, byte1;
        switch (depth) {
          default:
            throw new Error("unrecognised depth");
          case 16:
            byte2 = data[i];
            i++;
            leftOver.push((byte << 8) + byte2);
            break;
          case 4:
            byte2 = byte & 15;
            byte1 = byte >> 4;
            leftOver.push(byte1, byte2);
            break;
          case 2:
            byte4 = byte & 3;
            byte3 = byte >> 2 & 3;
            byte2 = byte >> 4 & 3;
            byte1 = byte >> 6 & 3;
            leftOver.push(byte1, byte2, byte3, byte4);
            break;
          case 1:
            byte8 = byte & 1;
            byte7 = byte >> 1 & 1;
            byte6 = byte >> 2 & 1;
            byte5 = byte >> 3 & 1;
            byte4 = byte >> 4 & 1;
            byte3 = byte >> 5 & 1;
            byte2 = byte >> 6 & 1;
            byte1 = byte >> 7 & 1;
            leftOver.push(byte1, byte2, byte3, byte4, byte5, byte6, byte7, byte8);
            break;
        }
      }
      return {
        get: function(count) {
          while (leftOver.length < count) {
            split();
          }
          let returner = leftOver.slice(0, count);
          leftOver = leftOver.slice(count);
          return returner;
        },
        resetAfterLine: function() {
          leftOver.length = 0;
        },
        end: function() {
          if (i !== data.length) {
            throw new Error("extra data found");
          }
        }
      };
    }
    function mapImage8Bit(image, pxData, getPxPos, bpp, data, rawPos) {
      let imageWidth = image.width;
      let imageHeight = image.height;
      let imagePass = image.index;
      for (let y = 0; y < imageHeight; y++) {
        for (let x = 0; x < imageWidth; x++) {
          let pxPos = getPxPos(x, y, imagePass);
          pixelBppMapper[bpp](pxData, data, pxPos, rawPos);
          rawPos += bpp;
        }
      }
      return rawPos;
    }
    function mapImageCustomBit(image, pxData, getPxPos, bpp, bits, maxBit) {
      let imageWidth = image.width;
      let imageHeight = image.height;
      let imagePass = image.index;
      for (let y = 0; y < imageHeight; y++) {
        for (let x = 0; x < imageWidth; x++) {
          let pixelData = bits.get(bpp);
          let pxPos = getPxPos(x, y, imagePass);
          pixelBppCustomMapper[bpp](pxData, pixelData, pxPos, maxBit);
        }
        bits.resetAfterLine();
      }
    }
    exports2.dataToBitMap = function(data, bitmapInfo) {
      let width = bitmapInfo.width;
      let height = bitmapInfo.height;
      let depth = bitmapInfo.depth;
      let bpp = bitmapInfo.bpp;
      let interlace = bitmapInfo.interlace;
      let bits;
      if (depth !== 8) {
        bits = bitRetriever(data, depth);
      }
      let pxData;
      if (depth <= 8) {
        pxData = Buffer.alloc(width * height * 4);
      } else {
        pxData = new Uint16Array(width * height * 4);
      }
      let maxBit = Math.pow(2, depth) - 1;
      let rawPos = 0;
      let images;
      let getPxPos;
      if (interlace) {
        images = interlaceUtils.getImagePasses(width, height);
        getPxPos = interlaceUtils.getInterlaceIterator(width, height);
      } else {
        let nonInterlacedPxPos = 0;
        getPxPos = function() {
          let returner = nonInterlacedPxPos;
          nonInterlacedPxPos += 4;
          return returner;
        };
        images = [{ width, height }];
      }
      for (let imageIndex = 0; imageIndex < images.length; imageIndex++) {
        if (depth === 8) {
          rawPos = mapImage8Bit(
            images[imageIndex],
            pxData,
            getPxPos,
            bpp,
            data,
            rawPos
          );
        } else {
          mapImageCustomBit(
            images[imageIndex],
            pxData,
            getPxPos,
            bpp,
            bits,
            maxBit
          );
        }
      }
      if (depth === 8) {
        if (rawPos !== data.length) {
          throw new Error("extra data found");
        }
      } else {
        bits.end();
      }
      return pxData;
    };
  }
});

// node_modules/pngjs/lib/format-normaliser.js
var require_format_normaliser = __commonJS({
  "node_modules/pngjs/lib/format-normaliser.js"(exports2, module2) {
    "use strict";
    function dePalette(indata, outdata, width, height, palette) {
      let pxPos = 0;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          let color = palette[indata[pxPos]];
          if (!color) {
            throw new Error("index " + indata[pxPos] + " not in palette");
          }
          for (let i = 0; i < 4; i++) {
            outdata[pxPos + i] = color[i];
          }
          pxPos += 4;
        }
      }
    }
    function replaceTransparentColor(indata, outdata, width, height, transColor) {
      let pxPos = 0;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          let makeTrans = false;
          if (transColor.length === 1) {
            if (transColor[0] === indata[pxPos]) {
              makeTrans = true;
            }
          } else if (transColor[0] === indata[pxPos] && transColor[1] === indata[pxPos + 1] && transColor[2] === indata[pxPos + 2]) {
            makeTrans = true;
          }
          if (makeTrans) {
            for (let i = 0; i < 4; i++) {
              outdata[pxPos + i] = 0;
            }
          }
          pxPos += 4;
        }
      }
    }
    function scaleDepth(indata, outdata, width, height, depth) {
      let maxOutSample = 255;
      let maxInSample = Math.pow(2, depth) - 1;
      let pxPos = 0;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          for (let i = 0; i < 4; i++) {
            outdata[pxPos + i] = Math.floor(
              indata[pxPos + i] * maxOutSample / maxInSample + 0.5
            );
          }
          pxPos += 4;
        }
      }
    }
    module2.exports = function(indata, imageData) {
      let depth = imageData.depth;
      let width = imageData.width;
      let height = imageData.height;
      let colorType = imageData.colorType;
      let transColor = imageData.transColor;
      let palette = imageData.palette;
      let outdata = indata;
      if (colorType === 3) {
        dePalette(indata, outdata, width, height, palette);
      } else {
        if (transColor) {
          replaceTransparentColor(indata, outdata, width, height, transColor);
        }
        if (depth !== 8) {
          if (depth === 16) {
            outdata = Buffer.alloc(width * height * 4);
          }
          scaleDepth(indata, outdata, width, height, depth);
        }
      }
      return outdata;
    };
  }
});

// node_modules/pngjs/lib/parser-async.js
var require_parser_async = __commonJS({
  "node_modules/pngjs/lib/parser-async.js"(exports2, module2) {
    "use strict";
    var util = require("util");
    var zlib = require("zlib");
    var ChunkStream = require_chunkstream();
    var FilterAsync = require_filter_parse_async();
    var Parser = require_parser();
    var bitmapper = require_bitmapper();
    var formatNormaliser = require_format_normaliser();
    var ParserAsync = module2.exports = function(options) {
      ChunkStream.call(this);
      this._parser = new Parser(options, {
        read: this.read.bind(this),
        error: this._handleError.bind(this),
        metadata: this._handleMetaData.bind(this),
        gamma: this.emit.bind(this, "gamma"),
        palette: this._handlePalette.bind(this),
        transColor: this._handleTransColor.bind(this),
        finished: this._finished.bind(this),
        inflateData: this._inflateData.bind(this),
        simpleTransparency: this._simpleTransparency.bind(this),
        headersFinished: this._headersFinished.bind(this)
      });
      this._options = options;
      this.writable = true;
      this._parser.start();
    };
    util.inherits(ParserAsync, ChunkStream);
    ParserAsync.prototype._handleError = function(err) {
      this.emit("error", err);
      this.writable = false;
      this.destroy();
      if (this._inflate && this._inflate.destroy) {
        this._inflate.destroy();
      }
      if (this._filter) {
        this._filter.destroy();
        this._filter.on("error", function() {
        });
      }
      this.errord = true;
    };
    ParserAsync.prototype._inflateData = function(data) {
      if (!this._inflate) {
        if (this._bitmapInfo.interlace) {
          this._inflate = zlib.createInflate();
          this._inflate.on("error", this.emit.bind(this, "error"));
          this._filter.on("complete", this._complete.bind(this));
          this._inflate.pipe(this._filter);
        } else {
          let rowSize = (this._bitmapInfo.width * this._bitmapInfo.bpp * this._bitmapInfo.depth + 7 >> 3) + 1;
          let imageSize = rowSize * this._bitmapInfo.height;
          let chunkSize = Math.max(imageSize, zlib.Z_MIN_CHUNK);
          this._inflate = zlib.createInflate({ chunkSize });
          let leftToInflate = imageSize;
          let emitError = this.emit.bind(this, "error");
          this._inflate.on("error", function(err) {
            if (!leftToInflate) {
              return;
            }
            emitError(err);
          });
          this._filter.on("complete", this._complete.bind(this));
          let filterWrite = this._filter.write.bind(this._filter);
          this._inflate.on("data", function(chunk) {
            if (!leftToInflate) {
              return;
            }
            if (chunk.length > leftToInflate) {
              chunk = chunk.slice(0, leftToInflate);
            }
            leftToInflate -= chunk.length;
            filterWrite(chunk);
          });
          this._inflate.on("end", this._filter.end.bind(this._filter));
        }
      }
      this._inflate.write(data);
    };
    ParserAsync.prototype._handleMetaData = function(metaData) {
      this._metaData = metaData;
      this._bitmapInfo = Object.create(metaData);
      this._filter = new FilterAsync(this._bitmapInfo);
    };
    ParserAsync.prototype._handleTransColor = function(transColor) {
      this._bitmapInfo.transColor = transColor;
    };
    ParserAsync.prototype._handlePalette = function(palette) {
      this._bitmapInfo.palette = palette;
    };
    ParserAsync.prototype._simpleTransparency = function() {
      this._metaData.alpha = true;
    };
    ParserAsync.prototype._headersFinished = function() {
      this.emit("metadata", this._metaData);
    };
    ParserAsync.prototype._finished = function() {
      if (this.errord) {
        return;
      }
      if (!this._inflate) {
        this.emit("error", "No Inflate block");
      } else {
        this._inflate.end();
      }
    };
    ParserAsync.prototype._complete = function(filteredData) {
      if (this.errord) {
        return;
      }
      let normalisedBitmapData;
      try {
        let bitmapData = bitmapper.dataToBitMap(filteredData, this._bitmapInfo);
        normalisedBitmapData = formatNormaliser(bitmapData, this._bitmapInfo);
        bitmapData = null;
      } catch (ex) {
        this._handleError(ex);
        return;
      }
      this.emit("parsed", normalisedBitmapData);
    };
  }
});

// node_modules/pngjs/lib/bitpacker.js
var require_bitpacker = __commonJS({
  "node_modules/pngjs/lib/bitpacker.js"(exports2, module2) {
    "use strict";
    var constants = require_constants();
    module2.exports = function(dataIn, width, height, options) {
      let outHasAlpha = [constants.COLORTYPE_COLOR_ALPHA, constants.COLORTYPE_ALPHA].indexOf(
        options.colorType
      ) !== -1;
      if (options.colorType === options.inputColorType) {
        let bigEndian = function() {
          let buffer = new ArrayBuffer(2);
          new DataView(buffer).setInt16(
            0,
            256,
            true
            /* littleEndian */
          );
          return new Int16Array(buffer)[0] !== 256;
        }();
        if (options.bitDepth === 8 || options.bitDepth === 16 && bigEndian) {
          return dataIn;
        }
      }
      let data = options.bitDepth !== 16 ? dataIn : new Uint16Array(dataIn.buffer);
      let maxValue = 255;
      let inBpp = constants.COLORTYPE_TO_BPP_MAP[options.inputColorType];
      if (inBpp === 4 && !options.inputHasAlpha) {
        inBpp = 3;
      }
      let outBpp = constants.COLORTYPE_TO_BPP_MAP[options.colorType];
      if (options.bitDepth === 16) {
        maxValue = 65535;
        outBpp *= 2;
      }
      let outData = Buffer.alloc(width * height * outBpp);
      let inIndex = 0;
      let outIndex = 0;
      let bgColor = options.bgColor || {};
      if (bgColor.red === void 0) {
        bgColor.red = maxValue;
      }
      if (bgColor.green === void 0) {
        bgColor.green = maxValue;
      }
      if (bgColor.blue === void 0) {
        bgColor.blue = maxValue;
      }
      function getRGBA() {
        let red;
        let green;
        let blue;
        let alpha = maxValue;
        switch (options.inputColorType) {
          case constants.COLORTYPE_COLOR_ALPHA:
            alpha = data[inIndex + 3];
            red = data[inIndex];
            green = data[inIndex + 1];
            blue = data[inIndex + 2];
            break;
          case constants.COLORTYPE_COLOR:
            red = data[inIndex];
            green = data[inIndex + 1];
            blue = data[inIndex + 2];
            break;
          case constants.COLORTYPE_ALPHA:
            alpha = data[inIndex + 1];
            red = data[inIndex];
            green = red;
            blue = red;
            break;
          case constants.COLORTYPE_GRAYSCALE:
            red = data[inIndex];
            green = red;
            blue = red;
            break;
          default:
            throw new Error(
              "input color type:" + options.inputColorType + " is not supported at present"
            );
        }
        if (options.inputHasAlpha) {
          if (!outHasAlpha) {
            alpha /= maxValue;
            red = Math.min(
              Math.max(Math.round((1 - alpha) * bgColor.red + alpha * red), 0),
              maxValue
            );
            green = Math.min(
              Math.max(Math.round((1 - alpha) * bgColor.green + alpha * green), 0),
              maxValue
            );
            blue = Math.min(
              Math.max(Math.round((1 - alpha) * bgColor.blue + alpha * blue), 0),
              maxValue
            );
          }
        }
        return { red, green, blue, alpha };
      }
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          let rgba = getRGBA(data, inIndex);
          switch (options.colorType) {
            case constants.COLORTYPE_COLOR_ALPHA:
            case constants.COLORTYPE_COLOR:
              if (options.bitDepth === 8) {
                outData[outIndex] = rgba.red;
                outData[outIndex + 1] = rgba.green;
                outData[outIndex + 2] = rgba.blue;
                if (outHasAlpha) {
                  outData[outIndex + 3] = rgba.alpha;
                }
              } else {
                outData.writeUInt16BE(rgba.red, outIndex);
                outData.writeUInt16BE(rgba.green, outIndex + 2);
                outData.writeUInt16BE(rgba.blue, outIndex + 4);
                if (outHasAlpha) {
                  outData.writeUInt16BE(rgba.alpha, outIndex + 6);
                }
              }
              break;
            case constants.COLORTYPE_ALPHA:
            case constants.COLORTYPE_GRAYSCALE: {
              let grayscale = (rgba.red + rgba.green + rgba.blue) / 3;
              if (options.bitDepth === 8) {
                outData[outIndex] = grayscale;
                if (outHasAlpha) {
                  outData[outIndex + 1] = rgba.alpha;
                }
              } else {
                outData.writeUInt16BE(grayscale, outIndex);
                if (outHasAlpha) {
                  outData.writeUInt16BE(rgba.alpha, outIndex + 2);
                }
              }
              break;
            }
            default:
              throw new Error("unrecognised color Type " + options.colorType);
          }
          inIndex += inBpp;
          outIndex += outBpp;
        }
      }
      return outData;
    };
  }
});

// node_modules/pngjs/lib/filter-pack.js
var require_filter_pack = __commonJS({
  "node_modules/pngjs/lib/filter-pack.js"(exports2, module2) {
    "use strict";
    var paethPredictor = require_paeth_predictor();
    function filterNone(pxData, pxPos, byteWidth, rawData, rawPos) {
      for (let x = 0; x < byteWidth; x++) {
        rawData[rawPos + x] = pxData[pxPos + x];
      }
    }
    function filterSumNone(pxData, pxPos, byteWidth) {
      let sum = 0;
      let length = pxPos + byteWidth;
      for (let i = pxPos; i < length; i++) {
        sum += Math.abs(pxData[i]);
      }
      return sum;
    }
    function filterSub(pxData, pxPos, byteWidth, rawData, rawPos, bpp) {
      for (let x = 0; x < byteWidth; x++) {
        let left = x >= bpp ? pxData[pxPos + x - bpp] : 0;
        let val = pxData[pxPos + x] - left;
        rawData[rawPos + x] = val;
      }
    }
    function filterSumSub(pxData, pxPos, byteWidth, bpp) {
      let sum = 0;
      for (let x = 0; x < byteWidth; x++) {
        let left = x >= bpp ? pxData[pxPos + x - bpp] : 0;
        let val = pxData[pxPos + x] - left;
        sum += Math.abs(val);
      }
      return sum;
    }
    function filterUp(pxData, pxPos, byteWidth, rawData, rawPos) {
      for (let x = 0; x < byteWidth; x++) {
        let up = pxPos > 0 ? pxData[pxPos + x - byteWidth] : 0;
        let val = pxData[pxPos + x] - up;
        rawData[rawPos + x] = val;
      }
    }
    function filterSumUp(pxData, pxPos, byteWidth) {
      let sum = 0;
      let length = pxPos + byteWidth;
      for (let x = pxPos; x < length; x++) {
        let up = pxPos > 0 ? pxData[x - byteWidth] : 0;
        let val = pxData[x] - up;
        sum += Math.abs(val);
      }
      return sum;
    }
    function filterAvg(pxData, pxPos, byteWidth, rawData, rawPos, bpp) {
      for (let x = 0; x < byteWidth; x++) {
        let left = x >= bpp ? pxData[pxPos + x - bpp] : 0;
        let up = pxPos > 0 ? pxData[pxPos + x - byteWidth] : 0;
        let val = pxData[pxPos + x] - (left + up >> 1);
        rawData[rawPos + x] = val;
      }
    }
    function filterSumAvg(pxData, pxPos, byteWidth, bpp) {
      let sum = 0;
      for (let x = 0; x < byteWidth; x++) {
        let left = x >= bpp ? pxData[pxPos + x - bpp] : 0;
        let up = pxPos > 0 ? pxData[pxPos + x - byteWidth] : 0;
        let val = pxData[pxPos + x] - (left + up >> 1);
        sum += Math.abs(val);
      }
      return sum;
    }
    function filterPaeth(pxData, pxPos, byteWidth, rawData, rawPos, bpp) {
      for (let x = 0; x < byteWidth; x++) {
        let left = x >= bpp ? pxData[pxPos + x - bpp] : 0;
        let up = pxPos > 0 ? pxData[pxPos + x - byteWidth] : 0;
        let upleft = pxPos > 0 && x >= bpp ? pxData[pxPos + x - (byteWidth + bpp)] : 0;
        let val = pxData[pxPos + x] - paethPredictor(left, up, upleft);
        rawData[rawPos + x] = val;
      }
    }
    function filterSumPaeth(pxData, pxPos, byteWidth, bpp) {
      let sum = 0;
      for (let x = 0; x < byteWidth; x++) {
        let left = x >= bpp ? pxData[pxPos + x - bpp] : 0;
        let up = pxPos > 0 ? pxData[pxPos + x - byteWidth] : 0;
        let upleft = pxPos > 0 && x >= bpp ? pxData[pxPos + x - (byteWidth + bpp)] : 0;
        let val = pxData[pxPos + x] - paethPredictor(left, up, upleft);
        sum += Math.abs(val);
      }
      return sum;
    }
    var filters = {
      0: filterNone,
      1: filterSub,
      2: filterUp,
      3: filterAvg,
      4: filterPaeth
    };
    var filterSums = {
      0: filterSumNone,
      1: filterSumSub,
      2: filterSumUp,
      3: filterSumAvg,
      4: filterSumPaeth
    };
    module2.exports = function(pxData, width, height, options, bpp) {
      let filterTypes;
      if (!("filterType" in options) || options.filterType === -1) {
        filterTypes = [0, 1, 2, 3, 4];
      } else if (typeof options.filterType === "number") {
        filterTypes = [options.filterType];
      } else {
        throw new Error("unrecognised filter types");
      }
      if (options.bitDepth === 16) {
        bpp *= 2;
      }
      let byteWidth = width * bpp;
      let rawPos = 0;
      let pxPos = 0;
      let rawData = Buffer.alloc((byteWidth + 1) * height);
      let sel = filterTypes[0];
      for (let y = 0; y < height; y++) {
        if (filterTypes.length > 1) {
          let min = Infinity;
          for (let i = 0; i < filterTypes.length; i++) {
            let sum = filterSums[filterTypes[i]](pxData, pxPos, byteWidth, bpp);
            if (sum < min) {
              sel = filterTypes[i];
              min = sum;
            }
          }
        }
        rawData[rawPos] = sel;
        rawPos++;
        filters[sel](pxData, pxPos, byteWidth, rawData, rawPos, bpp);
        rawPos += byteWidth;
        pxPos += byteWidth;
      }
      return rawData;
    };
  }
});

// node_modules/pngjs/lib/packer.js
var require_packer = __commonJS({
  "node_modules/pngjs/lib/packer.js"(exports2, module2) {
    "use strict";
    var constants = require_constants();
    var CrcStream = require_crc();
    var bitPacker = require_bitpacker();
    var filter = require_filter_pack();
    var zlib = require("zlib");
    var Packer = module2.exports = function(options) {
      this._options = options;
      options.deflateChunkSize = options.deflateChunkSize || 32 * 1024;
      options.deflateLevel = options.deflateLevel != null ? options.deflateLevel : 9;
      options.deflateStrategy = options.deflateStrategy != null ? options.deflateStrategy : 3;
      options.inputHasAlpha = options.inputHasAlpha != null ? options.inputHasAlpha : true;
      options.deflateFactory = options.deflateFactory || zlib.createDeflate;
      options.bitDepth = options.bitDepth || 8;
      options.colorType = typeof options.colorType === "number" ? options.colorType : constants.COLORTYPE_COLOR_ALPHA;
      options.inputColorType = typeof options.inputColorType === "number" ? options.inputColorType : constants.COLORTYPE_COLOR_ALPHA;
      if ([
        constants.COLORTYPE_GRAYSCALE,
        constants.COLORTYPE_COLOR,
        constants.COLORTYPE_COLOR_ALPHA,
        constants.COLORTYPE_ALPHA
      ].indexOf(options.colorType) === -1) {
        throw new Error(
          "option color type:" + options.colorType + " is not supported at present"
        );
      }
      if ([
        constants.COLORTYPE_GRAYSCALE,
        constants.COLORTYPE_COLOR,
        constants.COLORTYPE_COLOR_ALPHA,
        constants.COLORTYPE_ALPHA
      ].indexOf(options.inputColorType) === -1) {
        throw new Error(
          "option input color type:" + options.inputColorType + " is not supported at present"
        );
      }
      if (options.bitDepth !== 8 && options.bitDepth !== 16) {
        throw new Error(
          "option bit depth:" + options.bitDepth + " is not supported at present"
        );
      }
    };
    Packer.prototype.getDeflateOptions = function() {
      return {
        chunkSize: this._options.deflateChunkSize,
        level: this._options.deflateLevel,
        strategy: this._options.deflateStrategy
      };
    };
    Packer.prototype.createDeflate = function() {
      return this._options.deflateFactory(this.getDeflateOptions());
    };
    Packer.prototype.filterData = function(data, width, height) {
      let packedData = bitPacker(data, width, height, this._options);
      let bpp = constants.COLORTYPE_TO_BPP_MAP[this._options.colorType];
      let filteredData = filter(packedData, width, height, this._options, bpp);
      return filteredData;
    };
    Packer.prototype._packChunk = function(type, data) {
      let len = data ? data.length : 0;
      let buf = Buffer.alloc(len + 12);
      buf.writeUInt32BE(len, 0);
      buf.writeUInt32BE(type, 4);
      if (data) {
        data.copy(buf, 8);
      }
      buf.writeInt32BE(
        CrcStream.crc32(buf.slice(4, buf.length - 4)),
        buf.length - 4
      );
      return buf;
    };
    Packer.prototype.packGAMA = function(gamma) {
      let buf = Buffer.alloc(4);
      buf.writeUInt32BE(Math.floor(gamma * constants.GAMMA_DIVISION), 0);
      return this._packChunk(constants.TYPE_gAMA, buf);
    };
    Packer.prototype.packIHDR = function(width, height) {
      let buf = Buffer.alloc(13);
      buf.writeUInt32BE(width, 0);
      buf.writeUInt32BE(height, 4);
      buf[8] = this._options.bitDepth;
      buf[9] = this._options.colorType;
      buf[10] = 0;
      buf[11] = 0;
      buf[12] = 0;
      return this._packChunk(constants.TYPE_IHDR, buf);
    };
    Packer.prototype.packIDAT = function(data) {
      return this._packChunk(constants.TYPE_IDAT, data);
    };
    Packer.prototype.packIEND = function() {
      return this._packChunk(constants.TYPE_IEND, null);
    };
  }
});

// node_modules/pngjs/lib/packer-async.js
var require_packer_async = __commonJS({
  "node_modules/pngjs/lib/packer-async.js"(exports2, module2) {
    "use strict";
    var util = require("util");
    var Stream = require("stream");
    var constants = require_constants();
    var Packer = require_packer();
    var PackerAsync = module2.exports = function(opt) {
      Stream.call(this);
      let options = opt || {};
      this._packer = new Packer(options);
      this._deflate = this._packer.createDeflate();
      this.readable = true;
    };
    util.inherits(PackerAsync, Stream);
    PackerAsync.prototype.pack = function(data, width, height, gamma) {
      this.emit("data", Buffer.from(constants.PNG_SIGNATURE));
      this.emit("data", this._packer.packIHDR(width, height));
      if (gamma) {
        this.emit("data", this._packer.packGAMA(gamma));
      }
      let filteredData = this._packer.filterData(data, width, height);
      this._deflate.on("error", this.emit.bind(this, "error"));
      this._deflate.on(
        "data",
        function(compressedData) {
          this.emit("data", this._packer.packIDAT(compressedData));
        }.bind(this)
      );
      this._deflate.on(
        "end",
        function() {
          this.emit("data", this._packer.packIEND());
          this.emit("end");
        }.bind(this)
      );
      this._deflate.end(filteredData);
    };
  }
});

// node_modules/pngjs/lib/sync-inflate.js
var require_sync_inflate = __commonJS({
  "node_modules/pngjs/lib/sync-inflate.js"(exports2, module2) {
    "use strict";
    var assert = require("assert").ok;
    var zlib = require("zlib");
    var util = require("util");
    var kMaxLength = require("buffer").kMaxLength;
    function Inflate(opts) {
      if (!(this instanceof Inflate)) {
        return new Inflate(opts);
      }
      if (opts && opts.chunkSize < zlib.Z_MIN_CHUNK) {
        opts.chunkSize = zlib.Z_MIN_CHUNK;
      }
      zlib.Inflate.call(this, opts);
      this._offset = this._offset === void 0 ? this._outOffset : this._offset;
      this._buffer = this._buffer || this._outBuffer;
      if (opts && opts.maxLength != null) {
        this._maxLength = opts.maxLength;
      }
    }
    function createInflate(opts) {
      return new Inflate(opts);
    }
    function _close(engine, callback) {
      if (callback) {
        process.nextTick(callback);
      }
      if (!engine._handle) {
        return;
      }
      engine._handle.close();
      engine._handle = null;
    }
    Inflate.prototype._processChunk = function(chunk, flushFlag, asyncCb) {
      if (typeof asyncCb === "function") {
        return zlib.Inflate._processChunk.call(this, chunk, flushFlag, asyncCb);
      }
      let self = this;
      let availInBefore = chunk && chunk.length;
      let availOutBefore = this._chunkSize - this._offset;
      let leftToInflate = this._maxLength;
      let inOff = 0;
      let buffers = [];
      let nread = 0;
      let error;
      this.on("error", function(err) {
        error = err;
      });
      function handleChunk(availInAfter, availOutAfter) {
        if (self._hadError) {
          return;
        }
        let have = availOutBefore - availOutAfter;
        assert(have >= 0, "have should not go down");
        if (have > 0) {
          let out = self._buffer.slice(self._offset, self._offset + have);
          self._offset += have;
          if (out.length > leftToInflate) {
            out = out.slice(0, leftToInflate);
          }
          buffers.push(out);
          nread += out.length;
          leftToInflate -= out.length;
          if (leftToInflate === 0) {
            return false;
          }
        }
        if (availOutAfter === 0 || self._offset >= self._chunkSize) {
          availOutBefore = self._chunkSize;
          self._offset = 0;
          self._buffer = Buffer.allocUnsafe(self._chunkSize);
        }
        if (availOutAfter === 0) {
          inOff += availInBefore - availInAfter;
          availInBefore = availInAfter;
          return true;
        }
        return false;
      }
      assert(this._handle, "zlib binding closed");
      let res;
      do {
        res = this._handle.writeSync(
          flushFlag,
          chunk,
          // in
          inOff,
          // in_off
          availInBefore,
          // in_len
          this._buffer,
          // out
          this._offset,
          //out_off
          availOutBefore
        );
        res = res || this._writeState;
      } while (!this._hadError && handleChunk(res[0], res[1]));
      if (this._hadError) {
        throw error;
      }
      if (nread >= kMaxLength) {
        _close(this);
        throw new RangeError(
          "Cannot create final Buffer. It would be larger than 0x" + kMaxLength.toString(16) + " bytes"
        );
      }
      let buf = Buffer.concat(buffers, nread);
      _close(this);
      return buf;
    };
    util.inherits(Inflate, zlib.Inflate);
    function zlibBufferSync(engine, buffer) {
      if (typeof buffer === "string") {
        buffer = Buffer.from(buffer);
      }
      if (!(buffer instanceof Buffer)) {
        throw new TypeError("Not a string or buffer");
      }
      let flushFlag = engine._finishFlushFlag;
      if (flushFlag == null) {
        flushFlag = zlib.Z_FINISH;
      }
      return engine._processChunk(buffer, flushFlag);
    }
    function inflateSync(buffer, opts) {
      return zlibBufferSync(new Inflate(opts), buffer);
    }
    module2.exports = exports2 = inflateSync;
    exports2.Inflate = Inflate;
    exports2.createInflate = createInflate;
    exports2.inflateSync = inflateSync;
  }
});

// node_modules/pngjs/lib/sync-reader.js
var require_sync_reader = __commonJS({
  "node_modules/pngjs/lib/sync-reader.js"(exports2, module2) {
    "use strict";
    var SyncReader = module2.exports = function(buffer) {
      this._buffer = buffer;
      this._reads = [];
    };
    SyncReader.prototype.read = function(length, callback) {
      this._reads.push({
        length: Math.abs(length),
        // if length < 0 then at most this length
        allowLess: length < 0,
        func: callback
      });
    };
    SyncReader.prototype.process = function() {
      while (this._reads.length > 0 && this._buffer.length) {
        let read = this._reads[0];
        if (this._buffer.length && (this._buffer.length >= read.length || read.allowLess)) {
          this._reads.shift();
          let buf = this._buffer;
          this._buffer = buf.slice(read.length);
          read.func.call(this, buf.slice(0, read.length));
        } else {
          break;
        }
      }
      if (this._reads.length > 0) {
        return new Error("There are some read requests waitng on finished stream");
      }
      if (this._buffer.length > 0) {
        return new Error("unrecognised content at end of stream");
      }
    };
  }
});

// node_modules/pngjs/lib/filter-parse-sync.js
var require_filter_parse_sync = __commonJS({
  "node_modules/pngjs/lib/filter-parse-sync.js"(exports2) {
    "use strict";
    var SyncReader = require_sync_reader();
    var Filter = require_filter_parse();
    exports2.process = function(inBuffer, bitmapInfo) {
      let outBuffers = [];
      let reader = new SyncReader(inBuffer);
      let filter = new Filter(bitmapInfo, {
        read: reader.read.bind(reader),
        write: function(bufferPart) {
          outBuffers.push(bufferPart);
        },
        complete: function() {
        }
      });
      filter.start();
      reader.process();
      return Buffer.concat(outBuffers);
    };
  }
});

// node_modules/pngjs/lib/parser-sync.js
var require_parser_sync = __commonJS({
  "node_modules/pngjs/lib/parser-sync.js"(exports2, module2) {
    "use strict";
    var hasSyncZlib = true;
    var zlib = require("zlib");
    var inflateSync = require_sync_inflate();
    if (!zlib.deflateSync) {
      hasSyncZlib = false;
    }
    var SyncReader = require_sync_reader();
    var FilterSync = require_filter_parse_sync();
    var Parser = require_parser();
    var bitmapper = require_bitmapper();
    var formatNormaliser = require_format_normaliser();
    module2.exports = function(buffer, options) {
      if (!hasSyncZlib) {
        throw new Error(
          "To use the sync capability of this library in old node versions, please pin pngjs to v2.3.0"
        );
      }
      let err;
      function handleError(_err_) {
        err = _err_;
      }
      let metaData;
      function handleMetaData(_metaData_) {
        metaData = _metaData_;
      }
      function handleTransColor(transColor) {
        metaData.transColor = transColor;
      }
      function handlePalette(palette) {
        metaData.palette = palette;
      }
      function handleSimpleTransparency() {
        metaData.alpha = true;
      }
      let gamma;
      function handleGamma(_gamma_) {
        gamma = _gamma_;
      }
      let inflateDataList = [];
      function handleInflateData(inflatedData2) {
        inflateDataList.push(inflatedData2);
      }
      let reader = new SyncReader(buffer);
      let parser = new Parser(options, {
        read: reader.read.bind(reader),
        error: handleError,
        metadata: handleMetaData,
        gamma: handleGamma,
        palette: handlePalette,
        transColor: handleTransColor,
        inflateData: handleInflateData,
        simpleTransparency: handleSimpleTransparency
      });
      parser.start();
      reader.process();
      if (err) {
        throw err;
      }
      let inflateData = Buffer.concat(inflateDataList);
      inflateDataList.length = 0;
      let inflatedData;
      if (metaData.interlace) {
        inflatedData = zlib.inflateSync(inflateData);
      } else {
        let rowSize = (metaData.width * metaData.bpp * metaData.depth + 7 >> 3) + 1;
        let imageSize = rowSize * metaData.height;
        inflatedData = inflateSync(inflateData, {
          chunkSize: imageSize,
          maxLength: imageSize
        });
      }
      inflateData = null;
      if (!inflatedData || !inflatedData.length) {
        throw new Error("bad png - invalid inflate data response");
      }
      let unfilteredData = FilterSync.process(inflatedData, metaData);
      inflateData = null;
      let bitmapData = bitmapper.dataToBitMap(unfilteredData, metaData);
      unfilteredData = null;
      let normalisedBitmapData = formatNormaliser(bitmapData, metaData);
      metaData.data = normalisedBitmapData;
      metaData.gamma = gamma || 0;
      return metaData;
    };
  }
});

// node_modules/pngjs/lib/packer-sync.js
var require_packer_sync = __commonJS({
  "node_modules/pngjs/lib/packer-sync.js"(exports2, module2) {
    "use strict";
    var hasSyncZlib = true;
    var zlib = require("zlib");
    if (!zlib.deflateSync) {
      hasSyncZlib = false;
    }
    var constants = require_constants();
    var Packer = require_packer();
    module2.exports = function(metaData, opt) {
      if (!hasSyncZlib) {
        throw new Error(
          "To use the sync capability of this library in old node versions, please pin pngjs to v2.3.0"
        );
      }
      let options = opt || {};
      let packer = new Packer(options);
      let chunks = [];
      chunks.push(Buffer.from(constants.PNG_SIGNATURE));
      chunks.push(packer.packIHDR(metaData.width, metaData.height));
      if (metaData.gamma) {
        chunks.push(packer.packGAMA(metaData.gamma));
      }
      let filteredData = packer.filterData(
        metaData.data,
        metaData.width,
        metaData.height
      );
      let compressedData = zlib.deflateSync(
        filteredData,
        packer.getDeflateOptions()
      );
      filteredData = null;
      if (!compressedData || !compressedData.length) {
        throw new Error("bad png - invalid compressed data response");
      }
      chunks.push(packer.packIDAT(compressedData));
      chunks.push(packer.packIEND());
      return Buffer.concat(chunks);
    };
  }
});

// node_modules/pngjs/lib/png-sync.js
var require_png_sync = __commonJS({
  "node_modules/pngjs/lib/png-sync.js"(exports2) {
    "use strict";
    var parse = require_parser_sync();
    var pack = require_packer_sync();
    exports2.read = function(buffer, options) {
      return parse(buffer, options || {});
    };
    exports2.write = function(png, options) {
      return pack(png, options);
    };
  }
});

// node_modules/pngjs/lib/png.js
var require_png = __commonJS({
  "node_modules/pngjs/lib/png.js"(exports2) {
    "use strict";
    var util = require("util");
    var Stream = require("stream");
    var Parser = require_parser_async();
    var Packer = require_packer_async();
    var PNGSync = require_png_sync();
    var PNG = exports2.PNG = function(options) {
      Stream.call(this);
      options = options || {};
      this.width = options.width | 0;
      this.height = options.height | 0;
      this.data = this.width > 0 && this.height > 0 ? Buffer.alloc(4 * this.width * this.height) : null;
      if (options.fill && this.data) {
        this.data.fill(0);
      }
      this.gamma = 0;
      this.readable = this.writable = true;
      this._parser = new Parser(options);
      this._parser.on("error", this.emit.bind(this, "error"));
      this._parser.on("close", this._handleClose.bind(this));
      this._parser.on("metadata", this._metadata.bind(this));
      this._parser.on("gamma", this._gamma.bind(this));
      this._parser.on(
        "parsed",
        function(data) {
          this.data = data;
          this.emit("parsed", data);
        }.bind(this)
      );
      this._packer = new Packer(options);
      this._packer.on("data", this.emit.bind(this, "data"));
      this._packer.on("end", this.emit.bind(this, "end"));
      this._parser.on("close", this._handleClose.bind(this));
      this._packer.on("error", this.emit.bind(this, "error"));
    };
    util.inherits(PNG, Stream);
    PNG.sync = PNGSync;
    PNG.prototype.pack = function() {
      if (!this.data || !this.data.length) {
        this.emit("error", "No data provided");
        return this;
      }
      process.nextTick(
        function() {
          this._packer.pack(this.data, this.width, this.height, this.gamma);
        }.bind(this)
      );
      return this;
    };
    PNG.prototype.parse = function(data, callback) {
      if (callback) {
        let onParsed, onError;
        onParsed = function(parsedData) {
          this.removeListener("error", onError);
          this.data = parsedData;
          callback(null, this);
        }.bind(this);
        onError = function(err) {
          this.removeListener("parsed", onParsed);
          callback(err, null);
        }.bind(this);
        this.once("parsed", onParsed);
        this.once("error", onError);
      }
      this.end(data);
      return this;
    };
    PNG.prototype.write = function(data) {
      this._parser.write(data);
      return true;
    };
    PNG.prototype.end = function(data) {
      this._parser.end(data);
    };
    PNG.prototype._metadata = function(metadata) {
      this.width = metadata.width;
      this.height = metadata.height;
      this.emit("metadata", metadata);
    };
    PNG.prototype._gamma = function(gamma) {
      this.gamma = gamma;
    };
    PNG.prototype._handleClose = function() {
      if (!this._parser.writable && !this._packer.readable) {
        this.emit("close");
      }
    };
    PNG.bitblt = function(src, dst, srcX, srcY, width, height, deltaX, deltaY) {
      srcX |= 0;
      srcY |= 0;
      width |= 0;
      height |= 0;
      deltaX |= 0;
      deltaY |= 0;
      if (srcX > src.width || srcY > src.height || srcX + width > src.width || srcY + height > src.height) {
        throw new Error("bitblt reading outside image");
      }
      if (deltaX > dst.width || deltaY > dst.height || deltaX + width > dst.width || deltaY + height > dst.height) {
        throw new Error("bitblt writing outside image");
      }
      for (let y = 0; y < height; y++) {
        src.data.copy(
          dst.data,
          (deltaY + y) * dst.width + deltaX << 2,
          (srcY + y) * src.width + srcX << 2,
          (srcY + y) * src.width + srcX + width << 2
        );
      }
    };
    PNG.prototype.bitblt = function(dst, srcX, srcY, width, height, deltaX, deltaY) {
      PNG.bitblt(this, dst, srcX, srcY, width, height, deltaX, deltaY);
      return this;
    };
    PNG.adjustGamma = function(src) {
      if (src.gamma) {
        for (let y = 0; y < src.height; y++) {
          for (let x = 0; x < src.width; x++) {
            let idx = src.width * y + x << 2;
            for (let i = 0; i < 3; i++) {
              let sample = src.data[idx + i] / 255;
              sample = Math.pow(sample, 1 / 2.2 / src.gamma);
              src.data[idx + i] = Math.round(sample * 255);
            }
          }
        }
        src.gamma = 0;
      }
    };
    PNG.prototype.adjustGamma = function() {
      PNG.adjustGamma(this);
    };
  }
});

// node_modules/qrcode/lib/renderer/utils.js
var require_utils2 = __commonJS({
  "node_modules/qrcode/lib/renderer/utils.js"(exports2) {
    function hex2rgba(hex) {
      if (typeof hex === "number") {
        hex = hex.toString();
      }
      if (typeof hex !== "string") {
        throw new Error("Color should be defined as hex string");
      }
      let hexCode = hex.slice().replace("#", "").split("");
      if (hexCode.length < 3 || hexCode.length === 5 || hexCode.length > 8) {
        throw new Error("Invalid hex color: " + hex);
      }
      if (hexCode.length === 3 || hexCode.length === 4) {
        hexCode = Array.prototype.concat.apply([], hexCode.map(function(c) {
          return [c, c];
        }));
      }
      if (hexCode.length === 6) hexCode.push("F", "F");
      const hexValue = parseInt(hexCode.join(""), 16);
      return {
        r: hexValue >> 24 & 255,
        g: hexValue >> 16 & 255,
        b: hexValue >> 8 & 255,
        a: hexValue & 255,
        hex: "#" + hexCode.slice(0, 6).join("")
      };
    }
    exports2.getOptions = function getOptions(options) {
      if (!options) options = {};
      if (!options.color) options.color = {};
      const margin = typeof options.margin === "undefined" || options.margin === null || options.margin < 0 ? 4 : options.margin;
      const width = options.width && options.width >= 21 ? options.width : void 0;
      const scale = options.scale || 4;
      return {
        width,
        scale: width ? 4 : scale,
        margin,
        color: {
          dark: hex2rgba(options.color.dark || "#000000ff"),
          light: hex2rgba(options.color.light || "#ffffffff")
        },
        type: options.type,
        rendererOpts: options.rendererOpts || {}
      };
    };
    exports2.getScale = function getScale(qrSize, opts) {
      return opts.width && opts.width >= qrSize + opts.margin * 2 ? opts.width / (qrSize + opts.margin * 2) : opts.scale;
    };
    exports2.getImageWidth = function getImageWidth(qrSize, opts) {
      const scale = exports2.getScale(qrSize, opts);
      return Math.floor((qrSize + opts.margin * 2) * scale);
    };
    exports2.qrToImageData = function qrToImageData(imgData, qr, opts) {
      const size = qr.modules.size;
      const data = qr.modules.data;
      const scale = exports2.getScale(size, opts);
      const symbolSize = Math.floor((size + opts.margin * 2) * scale);
      const scaledMargin = opts.margin * scale;
      const palette = [opts.color.light, opts.color.dark];
      for (let i = 0; i < symbolSize; i++) {
        for (let j = 0; j < symbolSize; j++) {
          let posDst = (i * symbolSize + j) * 4;
          let pxColor = opts.color.light;
          if (i >= scaledMargin && j >= scaledMargin && i < symbolSize - scaledMargin && j < symbolSize - scaledMargin) {
            const iSrc = Math.floor((i - scaledMargin) / scale);
            const jSrc = Math.floor((j - scaledMargin) / scale);
            pxColor = palette[data[iSrc * size + jSrc] ? 1 : 0];
          }
          imgData[posDst++] = pxColor.r;
          imgData[posDst++] = pxColor.g;
          imgData[posDst++] = pxColor.b;
          imgData[posDst] = pxColor.a;
        }
      }
    };
  }
});

// node_modules/qrcode/lib/renderer/png.js
var require_png2 = __commonJS({
  "node_modules/qrcode/lib/renderer/png.js"(exports2) {
    var fs2 = require("fs");
    var PNG = require_png().PNG;
    var Utils = require_utils2();
    exports2.render = function render(qrData, options) {
      const opts = Utils.getOptions(options);
      const pngOpts = opts.rendererOpts;
      const size = Utils.getImageWidth(qrData.modules.size, opts);
      pngOpts.width = size;
      pngOpts.height = size;
      const pngImage = new PNG(pngOpts);
      Utils.qrToImageData(pngImage.data, qrData, opts);
      return pngImage;
    };
    exports2.renderToDataURL = function renderToDataURL(qrData, options, cb) {
      if (typeof cb === "undefined") {
        cb = options;
        options = void 0;
      }
      exports2.renderToBuffer(qrData, options, function(err, output) {
        if (err) cb(err);
        let url = "data:image/png;base64,";
        url += output.toString("base64");
        cb(null, url);
      });
    };
    exports2.renderToBuffer = function renderToBuffer(qrData, options, cb) {
      if (typeof cb === "undefined") {
        cb = options;
        options = void 0;
      }
      const png = exports2.render(qrData, options);
      const buffer = [];
      png.on("error", cb);
      png.on("data", function(data) {
        buffer.push(data);
      });
      png.on("end", function() {
        cb(null, Buffer.concat(buffer));
      });
      png.pack();
    };
    exports2.renderToFile = function renderToFile(path2, qrData, options, cb) {
      if (typeof cb === "undefined") {
        cb = options;
        options = void 0;
      }
      let called = false;
      const done = (...args) => {
        if (called) return;
        called = true;
        cb.apply(null, args);
      };
      const stream = fs2.createWriteStream(path2);
      stream.on("error", done);
      stream.on("close", done);
      exports2.renderToFileStream(stream, qrData, options);
    };
    exports2.renderToFileStream = function renderToFileStream(stream, qrData, options) {
      const png = exports2.render(qrData, options);
      png.pack().pipe(stream);
    };
  }
});

// node_modules/qrcode/lib/renderer/utf8.js
var require_utf8 = __commonJS({
  "node_modules/qrcode/lib/renderer/utf8.js"(exports2) {
    var Utils = require_utils2();
    var BLOCK_CHAR = {
      WW: " ",
      WB: "\u2584",
      BB: "\u2588",
      BW: "\u2580"
    };
    var INVERTED_BLOCK_CHAR = {
      BB: " ",
      BW: "\u2584",
      WW: "\u2588",
      WB: "\u2580"
    };
    function getBlockChar(top, bottom, blocks) {
      if (top && bottom) return blocks.BB;
      if (top && !bottom) return blocks.BW;
      if (!top && bottom) return blocks.WB;
      return blocks.WW;
    }
    exports2.render = function(qrData, options, cb) {
      const opts = Utils.getOptions(options);
      let blocks = BLOCK_CHAR;
      if (opts.color.dark.hex === "#ffffff" || opts.color.light.hex === "#000000") {
        blocks = INVERTED_BLOCK_CHAR;
      }
      const size = qrData.modules.size;
      const data = qrData.modules.data;
      let output = "";
      let hMargin = Array(size + opts.margin * 2 + 1).join(blocks.WW);
      hMargin = Array(opts.margin / 2 + 1).join(hMargin + "\n");
      const vMargin = Array(opts.margin + 1).join(blocks.WW);
      output += hMargin;
      for (let i = 0; i < size; i += 2) {
        output += vMargin;
        for (let j = 0; j < size; j++) {
          const topModule = data[i * size + j];
          const bottomModule = data[(i + 1) * size + j];
          output += getBlockChar(topModule, bottomModule, blocks);
        }
        output += vMargin + "\n";
      }
      output += hMargin.slice(0, -1);
      if (typeof cb === "function") {
        cb(null, output);
      }
      return output;
    };
    exports2.renderToFile = function renderToFile(path2, qrData, options, cb) {
      if (typeof cb === "undefined") {
        cb = options;
        options = void 0;
      }
      const fs2 = require("fs");
      const utf8 = exports2.render(qrData, options);
      fs2.writeFile(path2, utf8, cb);
    };
  }
});

// node_modules/qrcode/lib/renderer/terminal/terminal.js
var require_terminal = __commonJS({
  "node_modules/qrcode/lib/renderer/terminal/terminal.js"(exports2) {
    exports2.render = function(qrData, options, cb) {
      const size = qrData.modules.size;
      const data = qrData.modules.data;
      const black = "\x1B[40m  \x1B[0m";
      const white = "\x1B[47m  \x1B[0m";
      let output = "";
      const hMargin = Array(size + 3).join(white);
      const vMargin = Array(2).join(white);
      output += hMargin + "\n";
      for (let i = 0; i < size; ++i) {
        output += white;
        for (let j = 0; j < size; j++) {
          output += data[i * size + j] ? black : white;
        }
        output += vMargin + "\n";
      }
      output += hMargin + "\n";
      if (typeof cb === "function") {
        cb(null, output);
      }
      return output;
    };
  }
});

// node_modules/qrcode/lib/renderer/terminal/terminal-small.js
var require_terminal_small = __commonJS({
  "node_modules/qrcode/lib/renderer/terminal/terminal-small.js"(exports2) {
    var backgroundWhite = "\x1B[47m";
    var backgroundBlack = "\x1B[40m";
    var foregroundWhite = "\x1B[37m";
    var foregroundBlack = "\x1B[30m";
    var reset = "\x1B[0m";
    var lineSetupNormal = backgroundWhite + foregroundBlack;
    var lineSetupInverse = backgroundBlack + foregroundWhite;
    var createPalette = function(lineSetup, foregroundWhite2, foregroundBlack2) {
      return {
        // 1 ... white, 2 ... black, 0 ... transparent (default)
        "00": reset + " " + lineSetup,
        "01": reset + foregroundWhite2 + "\u2584" + lineSetup,
        "02": reset + foregroundBlack2 + "\u2584" + lineSetup,
        10: reset + foregroundWhite2 + "\u2580" + lineSetup,
        11: " ",
        12: "\u2584",
        20: reset + foregroundBlack2 + "\u2580" + lineSetup,
        21: "\u2580",
        22: "\u2588"
      };
    };
    var mkCodePixel = function(modules, size, x, y) {
      const sizePlus = size + 1;
      if (x >= sizePlus || y >= sizePlus || y < -1 || x < -1) return "0";
      if (x >= size || y >= size || y < 0 || x < 0) return "1";
      const idx = y * size + x;
      return modules[idx] ? "2" : "1";
    };
    var mkCode = function(modules, size, x, y) {
      return mkCodePixel(modules, size, x, y) + mkCodePixel(modules, size, x, y + 1);
    };
    exports2.render = function(qrData, options, cb) {
      const size = qrData.modules.size;
      const data = qrData.modules.data;
      const inverse = !!(options && options.inverse);
      const lineSetup = options && options.inverse ? lineSetupInverse : lineSetupNormal;
      const white = inverse ? foregroundBlack : foregroundWhite;
      const black = inverse ? foregroundWhite : foregroundBlack;
      const palette = createPalette(lineSetup, white, black);
      const newLine = reset + "\n" + lineSetup;
      let output = lineSetup;
      for (let y = -1; y < size + 1; y += 2) {
        for (let x = -1; x < size; x++) {
          output += palette[mkCode(data, size, x, y)];
        }
        output += palette[mkCode(data, size, size, y)] + newLine;
      }
      output += reset;
      if (typeof cb === "function") {
        cb(null, output);
      }
      return output;
    };
  }
});

// node_modules/qrcode/lib/renderer/terminal.js
var require_terminal2 = __commonJS({
  "node_modules/qrcode/lib/renderer/terminal.js"(exports2) {
    var big = require_terminal();
    var small = require_terminal_small();
    exports2.render = function(qrData, options, cb) {
      if (options && options.small) {
        return small.render(qrData, options, cb);
      }
      return big.render(qrData, options, cb);
    };
  }
});

// node_modules/qrcode/lib/renderer/svg-tag.js
var require_svg_tag = __commonJS({
  "node_modules/qrcode/lib/renderer/svg-tag.js"(exports2) {
    var Utils = require_utils2();
    function getColorAttrib(color, attrib) {
      const alpha = color.a / 255;
      const str = attrib + '="' + color.hex + '"';
      return alpha < 1 ? str + " " + attrib + '-opacity="' + alpha.toFixed(2).slice(1) + '"' : str;
    }
    function svgCmd(cmd, x, y) {
      let str = cmd + x;
      if (typeof y !== "undefined") str += " " + y;
      return str;
    }
    function qrToPath(data, size, margin) {
      let path2 = "";
      let moveBy = 0;
      let newRow = false;
      let lineLength = 0;
      for (let i = 0; i < data.length; i++) {
        const col = Math.floor(i % size);
        const row = Math.floor(i / size);
        if (!col && !newRow) newRow = true;
        if (data[i]) {
          lineLength++;
          if (!(i > 0 && col > 0 && data[i - 1])) {
            path2 += newRow ? svgCmd("M", col + margin, 0.5 + row + margin) : svgCmd("m", moveBy, 0);
            moveBy = 0;
            newRow = false;
          }
          if (!(col + 1 < size && data[i + 1])) {
            path2 += svgCmd("h", lineLength);
            lineLength = 0;
          }
        } else {
          moveBy++;
        }
      }
      return path2;
    }
    exports2.render = function render(qrData, options, cb) {
      const opts = Utils.getOptions(options);
      const size = qrData.modules.size;
      const data = qrData.modules.data;
      const qrcodesize = size + opts.margin * 2;
      const bg = !opts.color.light.a ? "" : "<path " + getColorAttrib(opts.color.light, "fill") + ' d="M0 0h' + qrcodesize + "v" + qrcodesize + 'H0z"/>';
      const path2 = "<path " + getColorAttrib(opts.color.dark, "stroke") + ' d="' + qrToPath(data, size, opts.margin) + '"/>';
      const viewBox = 'viewBox="0 0 ' + qrcodesize + " " + qrcodesize + '"';
      const width = !opts.width ? "" : 'width="' + opts.width + '" height="' + opts.width + '" ';
      const svgTag = '<svg xmlns="http://www.w3.org/2000/svg" ' + width + viewBox + ' shape-rendering="crispEdges">' + bg + path2 + "</svg>\n";
      if (typeof cb === "function") {
        cb(null, svgTag);
      }
      return svgTag;
    };
  }
});

// node_modules/qrcode/lib/renderer/svg.js
var require_svg = __commonJS({
  "node_modules/qrcode/lib/renderer/svg.js"(exports2) {
    var svgTagRenderer = require_svg_tag();
    exports2.render = svgTagRenderer.render;
    exports2.renderToFile = function renderToFile(path2, qrData, options, cb) {
      if (typeof cb === "undefined") {
        cb = options;
        options = void 0;
      }
      const fs2 = require("fs");
      const svgTag = exports2.render(qrData, options);
      const xmlStr = '<?xml version="1.0" encoding="utf-8"?><!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">' + svgTag;
      fs2.writeFile(path2, xmlStr, cb);
    };
  }
});

// node_modules/qrcode/lib/renderer/canvas.js
var require_canvas = __commonJS({
  "node_modules/qrcode/lib/renderer/canvas.js"(exports2) {
    var Utils = require_utils2();
    function clearCanvas(ctx, canvas, size) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (!canvas.style) canvas.style = {};
      canvas.height = size;
      canvas.width = size;
      canvas.style.height = size + "px";
      canvas.style.width = size + "px";
    }
    function getCanvasElement() {
      try {
        return document.createElement("canvas");
      } catch (e) {
        throw new Error("You need to specify a canvas element");
      }
    }
    exports2.render = function render(qrData, canvas, options) {
      let opts = options;
      let canvasEl = canvas;
      if (typeof opts === "undefined" && (!canvas || !canvas.getContext)) {
        opts = canvas;
        canvas = void 0;
      }
      if (!canvas) {
        canvasEl = getCanvasElement();
      }
      opts = Utils.getOptions(opts);
      const size = Utils.getImageWidth(qrData.modules.size, opts);
      const ctx = canvasEl.getContext("2d");
      const image = ctx.createImageData(size, size);
      Utils.qrToImageData(image.data, qrData, opts);
      clearCanvas(ctx, canvasEl, size);
      ctx.putImageData(image, 0, 0);
      return canvasEl;
    };
    exports2.renderToDataURL = function renderToDataURL(qrData, canvas, options) {
      let opts = options;
      if (typeof opts === "undefined" && (!canvas || !canvas.getContext)) {
        opts = canvas;
        canvas = void 0;
      }
      if (!opts) opts = {};
      const canvasEl = exports2.render(qrData, canvas, opts);
      const type = opts.type || "image/png";
      const rendererOpts = opts.rendererOpts || {};
      return canvasEl.toDataURL(type, rendererOpts.quality);
    };
  }
});

// node_modules/qrcode/lib/browser.js
var require_browser = __commonJS({
  "node_modules/qrcode/lib/browser.js"(exports2) {
    var canPromise = require_can_promise();
    var QRCode2 = require_qrcode();
    var CanvasRenderer = require_canvas();
    var SvgRenderer = require_svg_tag();
    function renderCanvas(renderFunc, canvas, text, opts, cb) {
      const args = [].slice.call(arguments, 1);
      const argsNum = args.length;
      const isLastArgCb = typeof args[argsNum - 1] === "function";
      if (!isLastArgCb && !canPromise()) {
        throw new Error("Callback required as last argument");
      }
      if (isLastArgCb) {
        if (argsNum < 2) {
          throw new Error("Too few arguments provided");
        }
        if (argsNum === 2) {
          cb = text;
          text = canvas;
          canvas = opts = void 0;
        } else if (argsNum === 3) {
          if (canvas.getContext && typeof cb === "undefined") {
            cb = opts;
            opts = void 0;
          } else {
            cb = opts;
            opts = text;
            text = canvas;
            canvas = void 0;
          }
        }
      } else {
        if (argsNum < 1) {
          throw new Error("Too few arguments provided");
        }
        if (argsNum === 1) {
          text = canvas;
          canvas = opts = void 0;
        } else if (argsNum === 2 && !canvas.getContext) {
          opts = text;
          text = canvas;
          canvas = void 0;
        }
        return new Promise(function(resolve, reject) {
          try {
            const data = QRCode2.create(text, opts);
            resolve(renderFunc(data, canvas, opts));
          } catch (e) {
            reject(e);
          }
        });
      }
      try {
        const data = QRCode2.create(text, opts);
        cb(null, renderFunc(data, canvas, opts));
      } catch (e) {
        cb(e);
      }
    }
    exports2.create = QRCode2.create;
    exports2.toCanvas = renderCanvas.bind(null, CanvasRenderer.render);
    exports2.toDataURL = renderCanvas.bind(null, CanvasRenderer.renderToDataURL);
    exports2.toString = renderCanvas.bind(null, function(data, _, opts) {
      return SvgRenderer.render(data, opts);
    });
  }
});

// node_modules/qrcode/lib/server.js
var require_server = __commonJS({
  "node_modules/qrcode/lib/server.js"(exports2) {
    var canPromise = require_can_promise();
    var QRCode2 = require_qrcode();
    var PngRenderer = require_png2();
    var Utf8Renderer = require_utf8();
    var TerminalRenderer = require_terminal2();
    var SvgRenderer = require_svg();
    function checkParams(text, opts, cb) {
      if (typeof text === "undefined") {
        throw new Error("String required as first argument");
      }
      if (typeof cb === "undefined") {
        cb = opts;
        opts = {};
      }
      if (typeof cb !== "function") {
        if (!canPromise()) {
          throw new Error("Callback required as last argument");
        } else {
          opts = cb || {};
          cb = null;
        }
      }
      return {
        opts,
        cb
      };
    }
    function getTypeFromFilename(path2) {
      return path2.slice((path2.lastIndexOf(".") - 1 >>> 0) + 2).toLowerCase();
    }
    function getRendererFromType(type) {
      switch (type) {
        case "svg":
          return SvgRenderer;
        case "txt":
        case "utf8":
          return Utf8Renderer;
        case "png":
        case "image/png":
        default:
          return PngRenderer;
      }
    }
    function getStringRendererFromType(type) {
      switch (type) {
        case "svg":
          return SvgRenderer;
        case "terminal":
          return TerminalRenderer;
        case "utf8":
        default:
          return Utf8Renderer;
      }
    }
    function render(renderFunc, text, params) {
      if (!params.cb) {
        return new Promise(function(resolve, reject) {
          try {
            const data = QRCode2.create(text, params.opts);
            return renderFunc(data, params.opts, function(err, data2) {
              return err ? reject(err) : resolve(data2);
            });
          } catch (e) {
            reject(e);
          }
        });
      }
      try {
        const data = QRCode2.create(text, params.opts);
        return renderFunc(data, params.opts, params.cb);
      } catch (e) {
        params.cb(e);
      }
    }
    exports2.create = QRCode2.create;
    exports2.toCanvas = require_browser().toCanvas;
    exports2.toString = function toString(text, opts, cb) {
      const params = checkParams(text, opts, cb);
      const type = params.opts ? params.opts.type : void 0;
      const renderer = getStringRendererFromType(type);
      return render(renderer.render, text, params);
    };
    exports2.toDataURL = function toDataURL(text, opts, cb) {
      const params = checkParams(text, opts, cb);
      const renderer = getRendererFromType(params.opts.type);
      return render(renderer.renderToDataURL, text, params);
    };
    exports2.toBuffer = function toBuffer(text, opts, cb) {
      const params = checkParams(text, opts, cb);
      const renderer = getRendererFromType(params.opts.type);
      return render(renderer.renderToBuffer, text, params);
    };
    exports2.toFile = function toFile(path2, text, opts, cb) {
      if (typeof path2 !== "string" || !(typeof text === "string" || typeof text === "object")) {
        throw new Error("Invalid argument");
      }
      if (arguments.length < 3 && !canPromise()) {
        throw new Error("Too few arguments provided");
      }
      const params = checkParams(text, opts, cb);
      const type = params.opts.type || getTypeFromFilename(path2);
      const renderer = getRendererFromType(type);
      const renderToFile = renderer.renderToFile.bind(null, path2);
      return render(renderToFile, text, params);
    };
    exports2.toFileStream = function toFileStream(stream, text, opts) {
      if (arguments.length < 2) {
        throw new Error("Too few arguments provided");
      }
      const params = checkParams(text, opts, stream.emit.bind(stream, "error"));
      const renderer = getRendererFromType("png");
      const renderToFileStream = renderer.renderToFileStream.bind(null, stream);
      render(renderToFileStream, text, params);
    };
  }
});

// node_modules/qrcode/lib/index.js
var require_lib = __commonJS({
  "node_modules/qrcode/lib/index.js"(exports2, module2) {
    module2.exports = require_server();
  }
});

// puerta/seguridad.js
var require_seguridad = __commonJS({
  "puerta/seguridad.js"(exports2, module2) {
    var crypto2 = require("crypto");
    var b64u = (b) => Buffer.from(b).toString("base64url");
    var deB64u = (s2) => Buffer.from(String(s2 || ""), "base64url");
    var sha256 = (b) => crypto2.createHash("sha256").update(b).digest();
    var aleatorio = (n = 32) => crypto2.randomBytes(n).toString("base64url");
    function iguales(a, b) {
      const x = Buffer.from(String(a)), y = Buffer.from(String(b));
      return x.length === y.length && crypto2.timingSafeEqual(x, y);
    }
    var SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
    function hashClave(clave) {
      const sal = crypto2.randomBytes(16);
      const h = crypto2.scryptSync(String(clave), sal, 32, SCRYPT);
      return `scrypt$${SCRYPT.N}$${b64u(sal)}$${b64u(h)}`;
    }
    function comprobarClave(clave, guardado) {
      const [tipo, n, sal, h] = String(guardado || "").split("$");
      if (tipo !== "scrypt") return false;
      const calc = crypto2.scryptSync(String(clave), deB64u(sal), 32, { ...SCRYPT, N: Number(n) });
      return crypto2.timingSafeEqual(calc, deB64u(h));
    }
    var B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    function base32(buf) {
      let bits = 0, val = 0, out = "";
      for (const b of buf) {
        val = val << 8 | b;
        bits += 8;
        while (bits >= 5) {
          out += B32[val >>> bits - 5 & 31];
          bits -= 5;
        }
      }
      if (bits > 0) out += B32[val << 5 - bits & 31];
      return out;
    }
    function deBase32(s2) {
      let bits = 0, val = 0;
      const out = [];
      for (const ch of String(s2).replace(/=+$/, "").toUpperCase()) {
        const i = B32.indexOf(ch);
        if (i < 0) continue;
        val = val << 5 | i;
        bits += 5;
        if (bits >= 8) {
          out.push(val >>> bits - 8 & 255);
          bits -= 8;
        }
      }
      return Buffer.from(out);
    }
    function codigoTotp(secretoB32, paso) {
      const buf = Buffer.alloc(8);
      buf.writeBigUInt64BE(BigInt(paso));
      const h = crypto2.createHmac("sha1", deBase32(secretoB32)).update(buf).digest();
      const o = h[h.length - 1] & 15;
      return String((h.readUInt32BE(o) & 2147483647) % 1e6).padStart(6, "0");
    }
    function comprobarTotp(secretoB32, codigo, ultimoPaso = 0) {
      const c = String(codigo || "").replace(/\s/g, "");
      if (!/^\d{6}$/.test(c)) return null;
      const ahora = Math.floor(Date.now() / 3e4);
      for (const p of [ahora - 1, ahora, ahora + 1]) {
        if (p <= ultimoPaso) continue;
        if (iguales(codigoTotp(secretoB32, p), c)) return p;
      }
      return null;
    }
    var nuevoSecretoTotp = () => base32(crypto2.randomBytes(20));
    var uriTotp = (secreto, cuenta, emisor) => `otpauth://totp/${encodeURIComponent(emisor)}:${encodeURIComponent(cuenta)}?secret=${secreto}&issuer=${encodeURIComponent(emisor)}&algorithm=SHA1&digits=6&period=30`;
    function nuevosCodigosRecuperacion() {
      const codigos = Array.from({ length: 10 }, () => {
        const t = base32(crypto2.randomBytes(7)).slice(0, 10).toLowerCase();
        return `${t.slice(0, 5)}-${t.slice(5)}`;
      });
      return { codigos, hashes: codigos.map((c) => b64u(sha256(c))) };
    }
    var hashRecuperacion = (c) => b64u(sha256(String(c || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "").replace(/^(.{5})/, "$1-")));
    function cbor(buf, pos = 0) {
      const ini = buf[pos++];
      const tipo = ini >> 5;
      let info = ini & 31, n;
      if (info < 24) n = info;
      else if (info === 24) n = buf[pos++];
      else if (info === 25) {
        n = buf.readUInt16BE(pos);
        pos += 2;
      } else if (info === 26) {
        n = buf.readUInt32BE(pos);
        pos += 4;
      } else if (info === 27) {
        n = Number(buf.readBigUInt64BE(pos));
        pos += 8;
      } else throw new Error("CBOR no admitido");
      switch (tipo) {
        case 0:
          return [n, pos];
        case 1:
          return [-1 - n, pos];
        case 2:
          return [buf.subarray(pos, pos + n), pos + n];
        case 3:
          return [buf.subarray(pos, pos + n).toString("utf8"), pos + n];
        case 4: {
          const a = [];
          for (let i = 0; i < n; i++) {
            const [v, p] = cbor(buf, pos);
            a.push(v);
            pos = p;
          }
          return [a, pos];
        }
        case 5: {
          const m = /* @__PURE__ */ new Map();
          for (let i = 0; i < n; i++) {
            const [k, p1] = cbor(buf, pos);
            const [v, p2] = cbor(buf, p1);
            m.set(k, v);
            pos = p2;
          }
          return [m, pos];
        }
        case 7:
          return [info === 20 ? false : info === 21 ? true : null, pos];
        default:
          throw new Error("CBOR no admitido");
      }
    }
    function coseAJwk(m) {
      const kty = m.get(1), alg = m.get(3);
      if (kty === 2 && m.get(-1) === 1) return { alg: alg ?? -7, jwk: { kty: "EC", crv: "P-256", x: b64u(m.get(-2)), y: b64u(m.get(-3)) } };
      if (kty === 3) return { alg: alg ?? -257, jwk: { kty: "RSA", n: b64u(m.get(-1)), e: b64u(m.get(-2)) } };
      if (kty === 1 && m.get(-1) === 6) return { alg: alg ?? -8, jwk: { kty: "OKP", crv: "Ed25519", x: b64u(m.get(-2)) } };
      throw new Error("Tipo de llave no admitido");
    }
    function leerAuthData(ad) {
      const r = { rpIdHash: ad.subarray(0, 32), flags: ad[32], contador: ad.readUInt32BE(33) };
      r.up = !!(r.flags & 1);
      r.uv = !!(r.flags & 4);
      r.at = !!(r.flags & 64);
      if (r.at) {
        const largo = ad.readUInt16BE(53);
        r.credId = ad.subarray(55, 55 + largo);
        [r.cose] = cbor(ad, 55 + largo);
      }
      return r;
    }
    function comprobarClientData(cdBuf, tipo, reto, origen2) {
      const cd = JSON.parse(cdBuf.toString("utf8"));
      if (cd.type !== tipo) throw new Error("Tipo de respuesta incorrecto");
      if (!iguales(cd.challenge, reto)) throw new Error("El reto no coincide");
      if (cd.origin !== origen2) throw new Error(`Origen incorrecto (${cd.origin})`);
      return cd;
    }
    function verificarRegistro(resp, { reto, origen: origen2, rpId }) {
      comprobarClientData(deB64u(resp.response?.clientDataJSON), "webauthn.create", reto, origen2);
      const [att] = cbor(deB64u(resp.response?.attestationObject));
      const ad = leerAuthData(att.get("authData"));
      if (!iguales(b64u(ad.rpIdHash), b64u(sha256(rpId)))) throw new Error("La llave es de otro sitio");
      if (!ad.up || !ad.uv) throw new Error("Falta confirmar con Face ID, huella o PIN");
      if (!ad.at || !ad.credId) throw new Error("La llave no ha enviado su clave");
      const { alg, jwk } = coseAJwk(ad.cose);
      crypto2.createPublicKey({ key: jwk, format: "jwk" });
      return { id: b64u(ad.credId), alg, jwk, contador: ad.contador, rpId, transportes: resp.response?.transports || [] };
    }
    function verificarEntrada(resp, llave, { reto, origen: origen2, rpId }) {
      const cdBuf = deB64u(resp.response?.clientDataJSON);
      comprobarClientData(cdBuf, "webauthn.get", reto, origen2);
      const adBuf = deB64u(resp.response?.authenticatorData);
      const ad = leerAuthData(adBuf);
      if (!iguales(b64u(ad.rpIdHash), b64u(sha256(rpId)))) throw new Error("La llave es de otro sitio");
      if (!ad.up || !ad.uv) throw new Error("Falta confirmar con Face ID, huella o PIN");
      const clave = crypto2.createPublicKey({ key: llave.jwk, format: "jwk" });
      const datos = Buffer.concat([adBuf, sha256(cdBuf)]);
      const firma = deB64u(resp.response?.signature);
      const ok = llave.alg === -8 ? crypto2.verify(null, datos, clave, firma) : crypto2.verify("sha256", datos, clave, firma);
      if (!ok) throw new Error("Firma no v\xE1lida");
      if (ad.contador !== 0 || llave.contador !== 0) {
        if (ad.contador <= llave.contador) throw new Error("Contador de la llave incorrecto");
      }
      return ad.contador;
    }
    module2.exports = {
      b64u,
      deB64u,
      sha256,
      aleatorio,
      iguales,
      hashClave,
      comprobarClave,
      nuevoSecretoTotp,
      uriTotp,
      comprobarTotp,
      codigoTotp,
      nuevosCodigosRecuperacion,
      hashRecuperacion,
      verificarRegistro,
      verificarEntrada,
      cbor
    };
  }
});

// puerta/correo.js
var require_correo = __commonJS({
  "puerta/correo.js"(exports2, module2) {
    var net2 = require("net");
    var tls = require("tls");
    var crypto2 = require("crypto");
    function lector(sock) {
      let buf = "", pendiente = null, error = null;
      const intentar = () => {
        if (!pendiente) return;
        if (error) {
          const p = pendiente;
          pendiente = null;
          p.reject(error);
          return;
        }
        const lineas = buf.split("\r\n");
        for (let i = 0; i < lineas.length - 1; i++) {
          if (/^\d{3} /.test(lineas[i])) {
            const texto = lineas.slice(0, i + 1).join("\n");
            buf = lineas.slice(i + 1).join("\r\n");
            const p = pendiente;
            pendiente = null;
            p.resolve({ codigo: Number(lineas[i].slice(0, 3)), texto });
            return;
          }
        }
      };
      const alDato = (d) => {
        buf += d.toString("utf8");
        intentar();
      };
      const alError = (e) => {
        error = e;
        intentar();
      };
      const alCerrar = () => {
        error = error || new Error("El servidor de correo cerr\xF3 la conexi\xF3n");
        intentar();
      };
      sock.on("data", alDato).on("error", alError).on("close", alCerrar);
      return {
        leer: () => new Promise((resolve, reject) => {
          pendiente = { resolve, reject };
          intentar();
        }),
        soltar: () => sock.off("data", alDato).off("error", alError).off("close", alCerrar)
      };
    }
    var cabecera = (t) => `=?UTF-8?B?${Buffer.from(t).toString("base64")}?=`;
    var base64Lineas = (t) => Buffer.from(t).toString("base64").replace(/.{76}/g, "$&\r\n");
    var direccion = (d) => String(d).replace(/[\r\n<>]/g, "").trim();
    function mensaje({ de, nombreDe, para, asunto, texto, html: html2 }) {
      const limite = `nl-${crypto2.randomBytes(9).toString("hex")}`;
      const dominio = direccion(de).split("@")[1] || "nubelocal";
      return [
        `From: ${cabecera(nombreDe)} <${direccion(de)}>`,
        `To: <${direccion(para)}>`,
        `Subject: ${cabecera(asunto)}`,
        `Date: ${(/* @__PURE__ */ new Date()).toUTCString()}`,
        `Message-ID: <${crypto2.randomBytes(12).toString("hex")}@${dominio}>`,
        "MIME-Version: 1.0",
        `Content-Type: multipart/alternative; boundary="${limite}"`,
        "",
        `--${limite}`,
        "Content-Type: text/plain; charset=utf-8",
        "Content-Transfer-Encoding: base64",
        "",
        base64Lineas(texto),
        `--${limite}`,
        "Content-Type: text/html; charset=utf-8",
        "Content-Transfer-Encoding: base64",
        "",
        base64Lineas(html2),
        `--${limite}--`,
        ""
      ].join("\r\n");
    }
    async function enviar(cfg, { para, asunto, texto, html: html2 }) {
      const puerto = Number(cfg.puerto) || 587;
      const tiempo = 2e4;
      const directo = cfg.tls === void 0 ? puerto === 465 : !!cfg.tls;
      let sock = directo ? tls.connect({ host: cfg.host, port: puerto, servername: cfg.host }) : net2.connect({ host: cfg.host, port: puerto });
      sock.setTimeout(tiempo, () => sock.destroy(new Error("El servidor de correo no responde")));
      let l = lector(sock);
      const orden = async (linea, esperado) => {
        if (linea !== null) sock.write(`${linea}\r
`);
        const r = await l.leer();
        if (!esperado.includes(r.codigo)) throw new Error(`SMTP: ${r.texto.split("\n").pop()}`);
        return r;
      };
      try {
        await orden(null, [220]);
        let ehlo = await orden("EHLO nubelocal", [250]);
        if (!directo) {
          if (!/STARTTLS/i.test(ehlo.texto)) throw new Error("El servidor de correo no ofrece conexi\xF3n cifrada (STARTTLS)");
          await orden("STARTTLS", [220]);
          l.soltar();
          sock = tls.connect({ socket: sock, servername: cfg.host });
          await new Promise((ok, mal) => sock.once("secureConnect", ok).once("error", mal));
          sock.setTimeout(tiempo, () => sock.destroy(new Error("El servidor de correo no responde")));
          l = lector(sock);
          ehlo = await orden("EHLO nubelocal", [250]);
        }
        if (cfg.usuario) {
          const plano = Buffer.from(`\0${cfg.usuario}\0${cfg.clave}`).toString("base64");
          await orden(`AUTH PLAIN ${plano}`, [235]);
        }
        await orden(`MAIL FROM:<${direccion(cfg.remitente)}>`, [250]);
        await orden(`RCPT TO:<${direccion(para)}>`, [250, 251]);
        await orden("DATA", [354]);
        const cuerpo = mensaje({ de: cfg.remitente, nombreDe: cfg.nombre || "NubeLocal", para, asunto, texto, html: html2 }).replace(/\r\n\./g, "\r\n..");
        await orden(`${cuerpo}\r
.`, [250]);
        sock.write("QUIT\r\n");
      } finally {
        setTimeout(() => sock.destroy(), 500);
      }
    }
    module2.exports = { enviar };
  }
});

// puerta/paginas.js
var require_paginas = __commonJS({
  "puerta/paginas.js"(exports2, module2) {
    var esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
    var SIMBOLO = '<svg viewBox="0 0 64 64" width="34" height="34" aria-hidden="true"><mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64"><rect width="64" height="64" fill="#fff"/><path d="M32 30.2 39.6 36.6V43.2H24.4V36.6Z" fill="#000"/></mask><g fill="#2F6BFF" mask="url(#m)"><circle cx="21" cy="37" r="9"/><circle cx="31" cy="29" r="12"/><circle cx="43" cy="37" r="9"/><rect x="21" y="34" width="22" height="12"/></g><circle cx="49" cy="16.5" r="5.2" fill="#FFB547"/></svg>';
    function pagina(titulo, cuerpo, { csrf = "", ancho = 440 } = {}) {
      return `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex"><meta name="csrf" content="${esc(csrf)}">
<title>${esc(titulo)} \xB7 NubeLocal</title><link rel="stylesheet" href="/puerta/estilo.css">
<script src="/puerta/cliente.js" defer></script></head>
<body><main class="${ancho > 440 ? "ancho" : ""}"><div class="marca">${SIMBOLO}<span>NubeLocal</span></div>
${cuerpo}
<p class="pie">Tu nube es privada: solo entra quien confirma que es su due\xF1o.</p></main></body></html>`;
    }
    var aviso = (t, tipo = "error") => t ? `<p class="aviso ${tipo}" role="${tipo === "error" ? "alert" : "status"}">${esc(t)}</p>` : "";
    var oculto = (csrf) => `<input type="hidden" name="t" value="${esc(csrf)}">`;
    var campoCodigo = (nombre = "codigo", etiqueta = "C\xF3digo de 6 cifras") => `<label class="campo"><span>${etiqueta}</span><input name="${nombre}" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,7}" maxlength="7" required placeholder="123 456"></label>`;
    function entrar({ csrf, error, email = "" }) {
      return pagina("Entrar", `<h1>Entra en tu <em>nube</em></h1>
<p class="sub">Primero tu correo y tu contrase\xF1a. Despu\xE9s, el segundo paso.</p>${aviso(error)}
<form method="post" action="/puerta/entrar" class="tarjeta">${oculto(csrf)}
<label class="campo"><span>Correo</span><input name="email" type="email" autocomplete="username" required value="${esc(email)}"></label>
<label class="campo"><span>Contrase\xF1a</span><input name="clave" type="password" autocomplete="current-password" required></label>
<button class="btn primario">Continuar</button></form>`, { csrf });
    }
    function verificar({ csrf, nombre, metodos: metodos2, correoTapado, correoEnviado, hayLlave, error, ok }) {
      const bloques = [];
      if (metodos2.correo) {
        bloques.push(`<section class="tarjeta metodo"><h2>C\xF3digo por correo</h2>
${correoEnviado ? `<p class="mini">Te lo hemos enviado a <b>${esc(correoTapado)}</b>. Caduca en 10 minutos.</p>
<form method="post" action="/puerta/verificar">${oculto(csrf)}<input type="hidden" name="tipo" value="correo">${campoCodigo()}
<button class="btn primario">Confirmar</button></form>
<form method="post" action="/puerta/correo/enviar">${oculto(csrf)}<button class="enlace">Enviar otro c\xF3digo</button></form>` : `<p class="mini">Te mandamos un c\xF3digo a <b>${esc(correoTapado)}</b>.</p>
<form method="post" action="/puerta/correo/enviar">${oculto(csrf)}<button class="btn">Enviarme el c\xF3digo</button></form>`}</section>`);
      }
      if (metodos2.app) {
        bloques.push(`<section class="tarjeta metodo"><h2>App autenticadora</h2><p class="mini">Abre tu app de c\xF3digos y escribe el de NubeLocal.</p>
<form method="post" action="/puerta/verificar">${oculto(csrf)}<input type="hidden" name="tipo" value="app">${campoCodigo()}
<button class="btn primario">Confirmar</button></form></section>`);
      }
      if (metodos2.llave) {
        bloques.push(`<section class="tarjeta metodo"><h2>Llave de acceso <span class="chapa">La m\xE1s segura</span></h2>
${hayLlave ? `<p class="mini">Face ID, Touch ID, Windows Hello o tu llave f\xEDsica.</p>
<button class="btn primario" data-llave="entrar">Usar mi llave de acceso</button><p class="aviso error" data-llave-error hidden></p>` : '<p class="mini">Tus llaves son de otros dispositivos. Aqu\xED usa otro m\xE9todo; despu\xE9s podr\xE1s crear una llave en este.</p>'}</section>`);
      }
      return pagina("Segundo paso", `<h1>Confirma que <em>eres t\xFA</em></h1>
<p class="sub">Hola, ${esc(nombre)}. Elige c\xF3mo.</p>${aviso(error)}${aviso(ok, "ok")}${bloques.join("\n")}
<details class="tarjeta"><summary>No puedo usar ninguno</summary>
<p class="mini">Escribe uno de tus c\xF3digos de recuperaci\xF3n (los que guardaste al activar la verificaci\xF3n).</p>
<form method="post" action="/puerta/verificar">${oculto(csrf)}<input type="hidden" name="tipo" value="recuperacion">
<label class="campo"><span>C\xF3digo de recuperaci\xF3n</span><input name="codigo" autocomplete="off" required placeholder="abcde-12345"></label>
<button class="btn">Entrar con el c\xF3digo</button></form></details>`, { csrf });
    }
    function proteger({ csrf, obligatorio, email, metodos: metodos2, correoListo, correoEnviado, app, llaves, segura, error, ok, puedeSeguir, faltaPortable, modo }) {
      const activo = '<span class="chapa ok">Activado</span>';
      const correo2 = `<section class="tarjeta metodo"><div class="cab"><span class="n">1</span><div><h2>C\xF3digo por correo</h2>
<p class="mini">Te llega un c\xF3digo a ${esc(email)} cada vez que entras.</p></div>${metodos2.correo ? activo : '<span class="chapa gris">B\xE1sico</span>'}</div>
${metodos2.correo ? "" : !correoListo ? '<p class="mini">Esta nube a\xFAn no tiene remitente de correo. Usa la app o una llave.</p>' : correoEnviado ? `<form method="post" action="/puerta/proteger/correo">${oculto(csrf)}${campoCodigo("codigo", "C\xF3digo que te hemos enviado")}
<button class="btn primario">Activar</button></form>` : `<form method="post" action="/puerta/proteger/correo/enviar">${oculto(csrf)}<button class="btn">Mandarme un c\xF3digo para activarlo</button></form>`}</section>`;
      const appB = `<section class="tarjeta metodo"><div class="cab"><span class="n">2</span><div><h2>App autenticadora</h2>
<p class="mini">Google Authenticator, Microsoft Authenticator, Authy, 1Password\u2026 Gratis y sin conexi\xF3n.</p></div>${metodos2.app ? activo : '<span class="chapa">Segura</span>'}</div>
${metodos2.app ? "" : `<ol class="pasos"><li>Abre la app y pulsa <b>+</b> \u2192 <b>Escanear QR</b>.</li><li>Escanea este c\xF3digo (o pega la clave).</li><li>Escribe aqu\xED los 6 n\xFAmeros que te da.</li></ol>
<div class="qr">${app.qr}</div><p class="clave-app"><code>${esc(app.secreto.replace(/(.{4})/g, "$1 ").trim())}</code>
<button class="enlace" data-copiar="${esc(app.secreto)}">Copiar clave</button> \xB7 <a class="enlace" href="${esc(app.uri)}">Abrir en la app</a></p>
<form method="post" action="/puerta/proteger/app">${oculto(csrf)}${campoCodigo()}<button class="btn primario">Activar</button></form>`}</section>`;
      const llaveB = `<section class="tarjeta metodo"><div class="cab"><span class="n">3</span><div><h2>Llave de acceso</h2>
<p class="mini">Entras con Face ID, Touch ID, Windows Hello o una llave f\xEDsica. Sin c\xF3digos.</p></div><span class="chapa">La m\xE1s segura</span></div>
${llaves.length ? `<ul class="llaves">${llaves.map((l) => `<li>${esc(l.nombre)} <span class="mini">\xB7 ${esc(l.rpId)}</span></li>`).join("")}</ul>` : ""}
${segura ? `<button class="btn ${metodos2.correo || metodos2.app ? "primario" : ""}" data-llave="crear">Crear una llave en este dispositivo</button><p class="aviso error" data-llave-error hidden></p>` : '<p class="mini">Las llaves solo funcionan entrando por tu direcci\xF3n segura (https). Cr\xE9ala desde el iPhone o el navegador cuando entres por ella.</p>'}</section>`;
      const pie = obligatorio ? `<form method="post" action="/puerta/proteger/listo">${oculto(csrf)}<button class="btn primario grande" ${puedeSeguir ? "" : "disabled"}>Continuar</button></form>
<p class="mini centro">${puedeSeguir ? "\xA1Listo! Ya puedes seguir." : faltaPortable ? "Activa tambi\xE9n el correo o la app: las llaves solo valen en el dispositivo donde se crean." : "Activa al menos uno para seguir."}</p>` : `<p class="centro"><a class="enlace" href="/puerta/ajustes">Volver</a></p>`;
      return pagina(obligatorio ? "Protege tu acceso" : "A\xF1adir m\xE9todo", `<h1>Protege tu <em>acceso</em></h1>
<p class="sub">${obligatorio ? "Obligatorio: activa al menos uno. Puedes activar los tres." : "A\xF1ade otra forma de confirmar que eres t\xFA."}</p>
${aviso(error)}${aviso(ok, "ok")}${correo2}${appB}${llaveB}${pie}`, { csrf, ancho: 520 }).replace("<main", `<main data-modo="${esc(modo || "")}"`);
    }
    function invitacion({ csrf, t, nombre, email, error }) {
      return pagina("Tu invitaci\xF3n", `<h1>Hola${nombre ? `, ${esc(nombre)}` : ""}: tu <em>nube</em> te espera</h1>
<p class="sub">Te han hecho una cuenta para guardar tus fotos en su nube privada. Tus fotos son solo tuyas: nadie m\xE1s las ve si t\xFA no las compartes.</p>${aviso(error)}
<form method="post" action="/puerta/invitacion?t=${esc(encodeURIComponent(t))}" class="tarjeta">${oculto(csrf)}
<label class="campo"><span>Tu correo</span><input type="email" value="${esc(email)}" autocomplete="username" readonly></label>
<label class="campo"><span>Elige una contrase\xF1a (m\xEDnimo 10 caracteres)</span><input name="clave" type="password" autocomplete="new-password" minlength="10" required></label>
<label class="campo"><span>Rep\xEDtela</span><input name="clave2" type="password" autocomplete="new-password" minlength="10" required></label>
<button class="btn primario">Continuar</button></form>
<p class="mini centro">Despu\xE9s, un segundo paso para que solo t\xFA puedas entrar (Face ID, una app de c\xF3digos o tu correo).</p>`, { csrf });
    }
    function invitacionLista({ direccion }) {
      return pagina("Ya tienes tu cuenta", `<h1>\xA1Listo! Ahora, la <em>app</em></h1>
<section class="tarjeta"><ol class="pasos">
<li>Instala <b>Immich</b> desde la App Store (iPhone) o Google Play (Android).</li>
<li>\xC1brela y, donde pide el servidor, escribe esta direcci\xF3n:<br><code>${esc(direccion)}</code> <button class="enlace" data-copiar="${esc(direccion)}">Copiar</button></li>
<li>Pulsa <b>Entrar con NubeLocal</b> y entra con tu correo, tu contrase\xF1a y tu segundo paso.</li>
<li>En la app, toca la nube de arriba y <b>activa la copia</b>: tus fotos empiezan a subir solas.</li></ol></section>
<p class="aviso ok" role="status"><b>Importante:</b> subir las fotos <b>no libera espacio</b> en tu m\xF3vil. Cuando la app diga que todo est\xE1 subido, usa <b>Liberar espacio</b> en la app de Immich y vac\xEDa \xABEliminado recientemente\xBB en Fotos.</p>`);
    }
    function recuperacion({ csrf, codigos }) {
      return pagina("C\xF3digos de recuperaci\xF3n", `<h1>Guarda estos <em>c\xF3digos</em></h1>
<p class="sub">Si pierdes el m\xF3vil o el correo, cada c\xF3digo te deja entrar una vez. Gu\xE1rdalos en un sitio seguro: no los volver\xE1s a ver.</p>
<section class="tarjeta"><ol class="codigos">${codigos.map((c) => `<li><code>${esc(c)}</code></li>`).join("")}</ol>
<p><button class="btn" data-copiar="${esc(codigos.join("\n"))}">Copiar</button> <button class="btn" data-imprimir>Imprimir</button></p></section>
<form method="post" action="/puerta/recuperacion">${oculto(csrf)}<label class="casilla"><input type="checkbox" required> Los he guardado</label>
<button class="btn primario grande">Terminar</button></form>`, { csrf });
    }
    function ajustes({ csrf, email, metodos: metodos2, llaves, quedan, error, ok }) {
      const fila = (nombre, activo, quitar) => `<li><span>${nombre}</span>${activo ? `<form method="post" action="/puerta/ajustes/quitar">${oculto(csrf)}<input type="hidden" name="que" value="${quitar}"><button class="enlace">Quitar</button></form>` : '<span class="mini">No activado</span>'}</li>`;
      return pagina("Seguridad", `<h1>Seguridad de tu <em>acceso</em></h1><p class="sub">${esc(email)}</p>${aviso(error)}${aviso(ok, "ok")}
<section class="tarjeta"><h2>Verificaci\xF3n en dos pasos</h2><ul class="lista">
${fila("C\xF3digo por correo", metodos2.correo, "correo")}${fila("App autenticadora", metodos2.app, "app")}
${llaves.map((l) => fila(`Llave: ${esc(l.nombre)} <span class="mini">\xB7 ${esc(l.rpId)}</span>`, true, `llave:${l.id}`)).join("")}
</ul><a class="btn" href="/puerta/proteger">A\xF1adir otro m\xE9todo</a></section>
<section class="tarjeta"><h2>C\xF3digos de recuperaci\xF3n</h2><p class="mini">Te quedan ${quedan} sin usar.</p>
<form method="post" action="/puerta/ajustes/recuperacion">${oculto(csrf)}<button class="btn">Crear c\xF3digos nuevos</button></form></section>
<p class="centro"><a class="enlace" href="/">Ir a mis fotos</a> \xB7 <a class="enlace" href="/puerta/salir">Cerrar sesi\xF3n</a></p>`, { csrf });
    }
    var mensaje = (titulo, texto) => pagina(titulo, `<h1>${esc(titulo)}</h1><p class="sub">${esc(texto)}</p>`);
    var ESTILO = `:root{--fondo:#F7F5F0;--tarjeta:#fff;--borde:#E8E4DA;--texto:#1D1C22;--texto2:#6B6A73;--acento:#2F6BFF;--acento-h:#1F57E6;--ok:#1FA971;--error:#D64545;color-scheme:light dark}
@media (prefers-color-scheme:dark){:root{--fondo:#121216;--tarjeta:#1B1B21;--borde:#2C2C34;--texto:#F2F1EE;--texto2:#A5A4AD}}
*{box-sizing:border-box}body{margin:0;background:var(--fondo);color:var(--texto);font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;-webkit-font-smoothing:antialiased}
main{max-width:440px;margin:0 auto;padding:max(28px,env(safe-area-inset-top)) 16px 40px}main.ancho{max-width:520px}
.marca{display:flex;align-items:center;gap:10px;font-weight:700;font-size:19px;letter-spacing:-.02em;margin-bottom:28px}
h1{font-size:30px;line-height:1.1;letter-spacing:-.03em;margin:0 0 8px}h1 em{font-style:italic;color:var(--acento)}
h2{font-size:17px;margin:0 0 4px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.sub{color:var(--texto2);margin:0 0 22px}.mini{color:var(--texto2);font-size:14px;margin:4px 0 12px}.centro{text-align:center}
.tarjeta{background:var(--tarjeta);border:1px solid var(--borde);border-radius:16px;padding:18px;margin:0 0 14px}
.campo{display:block;margin:0 0 14px}.campo span{display:block;font-size:14px;font-weight:600;margin-bottom:6px}
input:not([type=checkbox]){width:100%;font:inherit;font-size:17px;padding:12px 14px;border-radius:11px;border:1px solid var(--borde);background:var(--fondo);color:var(--texto)}
input[inputmode=numeric]{letter-spacing:.18em;font-variant-numeric:tabular-nums}
input:focus-visible,button:focus-visible,a:focus-visible,summary:focus-visible{outline:3px solid color-mix(in srgb,var(--acento) 55%,transparent);outline-offset:2px}
.btn{display:inline-block;font:600 16px/1 inherit;font-family:inherit;padding:13px 18px;border-radius:11px;border:1px solid var(--borde);background:var(--tarjeta);color:var(--texto);cursor:pointer;text-decoration:none;text-align:center}
form>.btn,section>.btn{width:100%}.btn.primario{background:var(--acento);border-color:var(--acento);color:#fff}.btn.primario:hover{background:var(--acento-h)}
.btn.grande{padding:16px;font-size:17px;margin-top:6px}.btn[disabled]{opacity:.45;cursor:not-allowed}
.enlace{background:none;border:0;color:var(--acento);font:inherit;font-size:15px;cursor:pointer;padding:4px;text-decoration:underline;text-underline-offset:2px}
.aviso{border-radius:11px;padding:11px 14px;font-size:15px;margin:0 0 14px}.aviso.error{background:color-mix(in srgb,var(--error) 12%,transparent);color:var(--error)}
.aviso.ok{background:color-mix(in srgb,var(--ok) 14%,transparent);color:var(--ok)}
.chapa{font-size:12px;font-weight:600;padding:3px 8px;border-radius:99px;background:color-mix(in srgb,var(--acento) 13%,transparent);color:var(--acento);white-space:nowrap}
.chapa.ok{background:color-mix(in srgb,var(--ok) 15%,transparent);color:var(--ok)}.chapa.gris{background:color-mix(in srgb,var(--texto2) 15%,transparent);color:var(--texto2)}
.cab{display:flex;gap:12px;align-items:flex-start}.cab>div{flex:1}.cab .n{width:28px;height:28px;border-radius:50%;background:var(--acento);color:#fff;font-weight:700;display:grid;place-items:center;flex:none;font-size:14px}
.qr{background:#fff;border-radius:12px;padding:10px;width:200px;margin:6px auto 8px}.qr svg{display:block;width:100%;height:auto}
.clave-app{text-align:center;font-size:14px;margin:0 0 12px}.clave-app code{font-size:14px;letter-spacing:.04em;word-break:break-all}
.pasos{padding-left:20px;font-size:14px;color:var(--texto2);margin:4px 0}
.codigos{columns:2;font-size:17px;padding-left:22px}.codigos code{font-size:17px}
.lista,.llaves{list-style:none;padding:0;margin:8px 0 14px}.lista li{display:flex;justify-content:space-between;align-items:center;padding:9px 0;border-bottom:1px solid var(--borde)}
.lista form{margin:0}.casilla{display:flex;gap:10px;align-items:center;margin:8px 0 12px}
details summary{cursor:pointer;font-weight:600}.pie{color:var(--texto2);font-size:13px;text-align:center;margin-top:28px}
@media print{body *{visibility:hidden}.codigos,.codigos *{visibility:visible}.codigos{position:absolute;top:0;left:0}}`;
    module2.exports = { pagina, entrar, verificar, proteger, recuperacion, ajustes, mensaje, invitacion, invitacionLista, ESTILO, esc };
  }
});

// puerta/puerta.js
var http = require("http");
var net = require("net");
var dns = require("dns");
var fs = require("fs");
var path = require("path");
var crypto = require("crypto");
var QRCode = require_lib();
var s = require_seguridad();
var correo = require_correo();
var P = require_paginas();
var CLIENTE_JS = true ? "// Lo poco que hace falta en el navegador: llaves de acceso (WebAuthn), copiar e imprimir.\n(() => {\n  const csrf = document.querySelector('meta[name=csrf]')?.content || '';\n  const aB = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));\n  const aS = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');\n  const post = async (ruta, datos) => {\n    const r = await fetch(ruta, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'x-csrf': csrf }, body: JSON.stringify(datos || {}) });\n    const j = await r.json().catch(() => ({}));\n    if (!r.ok || j.error) throw new Error(j.error || `Error ${r.status}`);\n    return j;\n  };\n  const nombreEquipo = () => {\n    const u = navigator.userAgent;\n    if (/iPhone/.test(u)) return 'iPhone'; if (/iPad/.test(u)) return 'iPad';\n    if (/Android/.test(u)) return 'Android'; if (/Mac OS X/.test(u)) return 'Mac';\n    if (/Windows/.test(u)) return 'Windows'; return 'Este dispositivo';\n  };\n  const credJSON = (c) => ({\n    id: c.id, rawId: aS(c.rawId), type: c.type,\n    response: {\n      clientDataJSON: aS(c.response.clientDataJSON),\n      ...(c.response.attestationObject ? { attestationObject: aS(c.response.attestationObject), transports: c.response.getTransports?.() || [] } : {}),\n      ...(c.response.authenticatorData ? { authenticatorData: aS(c.response.authenticatorData), signature: aS(c.response.signature), userHandle: c.response.userHandle ? aS(c.response.userHandle) : null } : {}),\n    },\n  });\n  const fallo = (boton, e) => {\n    const p = boton.parentElement.querySelector('[data-llave-error]');\n    const texto = e.name === 'NotAllowedError' ? 'Cancelado o sin respuesta. Vuelve a intentarlo.'\n      : e.name === 'InvalidStateError' ? 'Este dispositivo ya tiene una llave de esta nube.' : e.message;\n    if (p) { p.textContent = texto; p.hidden = false; }\n    boton.disabled = false;\n  };\n\n  document.querySelectorAll('[data-llave]').forEach((b) => {\n    if (!window.PublicKeyCredential || !window.isSecureContext) {\n      b.disabled = true;\n      const p = b.parentElement.querySelector('[data-llave-error]');\n      if (p) { p.textContent = 'Este navegador o esta direcci\xF3n no admiten llaves de acceso. Entra por tu direcci\xF3n segura (https).'; p.hidden = false; }\n      return;\n    }\n    b.addEventListener('click', async () => {\n      b.disabled = true;\n      try {\n        if (b.dataset.llave === 'crear') {\n          const o = await post('/puerta/llave/opciones-crear');\n          o.challenge = aB(o.challenge); o.user.id = aB(o.user.id);\n          o.excludeCredentials = (o.excludeCredentials || []).map((c) => ({ ...c, id: aB(c.id) }));\n          const c = await navigator.credentials.create({ publicKey: o });\n          const r = await post('/puerta/llave/crear', { credencial: credJSON(c), nombre: nombreEquipo() });\n          location.href = r.ir;\n        } else {\n          const o = await post('/puerta/llave/opciones-entrar');\n          o.challenge = aB(o.challenge);\n          o.allowCredentials = (o.allowCredentials || []).map((c) => ({ ...c, id: aB(c.id) }));\n          const c = await navigator.credentials.get({ publicKey: o });\n          const r = await post('/puerta/llave/entrar', { credencial: credJSON(c) });\n          location.href = r.ir;\n        }\n      } catch (e) { fallo(b, e); }\n    });\n  });\n  document.querySelectorAll('[data-copiar]').forEach((b) => b.addEventListener('click', async () => {\n    try { await navigator.clipboard.writeText(b.dataset.copiar); b.textContent = 'Copiado'; } catch { /* sin portapapeles */ }\n  }));\n  document.querySelectorAll('[data-imprimir]').forEach((b) => b.addEventListener('click', () => print()));\n})();\n" : fs.readFileSync(path.join(__dirname, "cliente.js"), "utf8");
var CFG = {
  puerto: Number(process.env.PUERTA_PUERTO) || 8080,
  destino: new URL(process.env.PUERTA_DESTINO || "http://immich-server:2283"),
  emisor: (process.env.PUERTA_EMISOR || "http://puerta:8080/puerta").replace(/\/$/, ""),
  datos: process.env.PUERTA_DATOS || "/datos",
  cliente: process.env.PUERTA_CLIENTE || "nubelocal",
  secreto: process.env.PUERTA_SECRETO || "",
  admin: process.env.PUERTA_ADMIN || "",
  smtp: process.env.SMTP_HOST ? {
    host: process.env.SMTP_HOST,
    puerto: process.env.SMTP_PUERTO,
    usuario: process.env.SMTP_USUARIO,
    clave: process.env.SMTP_CLAVE,
    remitente: process.env.SMTP_REMITENTE,
    nombre: process.env.SMTP_NOMBRE || "NubeLocal",
    tls: process.env.SMTP_TLS ? process.env.SMTP_TLS === "1" : void 0
  } : null
};
if (!CFG.secreto || CFG.secreto.length < 24 || !CFG.admin || CFG.admin.length < 24) {
  console.error("Faltan PUERTA_SECRETO / PUERTA_ADMIN (m\xEDnimo 24 caracteres)");
  process.exit(1);
}
var registro = (...a) => console.log((/* @__PURE__ */ new Date()).toISOString(), ...a);
var ARCHIVO = path.join(CFG.datos, "puerta.json");
var D = {};
try {
  D = JSON.parse(fs.readFileSync(ARCHIVO, "utf8"));
} catch {
  D = {};
}
D.usuarios = D.usuarios || {};
D.invitaciones = D.invitaciones || {};
if (!D.firma) {
  const { privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  D.firma = { privada: privateKey.export({ type: "pkcs8", format: "pem" }), kid: s.aleatorio(8) };
}
function guardar() {
  fs.mkdirSync(CFG.datos, { recursive: true });
  const tmp = `${ARCHIVO}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(D, null, 1), { mode: 384 });
  fs.renameSync(tmp, ARCHIVO);
}
guardar();
var clavePrivada = crypto.createPrivateKey(D.firma.privada);
var jwkPublica = { ...crypto.createPublicKey(clavePrivada).export({ format: "jwk" }), kid: D.firma.kid, alg: "RS256", use: "sig" };
var usuario = (email) => D.usuarios[String(email || "").trim().toLowerCase()];
var metodos = (u) => ({ correo: !!u?.correo, app: !!u?.app, llave: (u?.llaves || []).length > 0 });
var tieneMetodo = (u) => {
  const m = metodos(u);
  return m.correo || m.app || m.llave;
};
var flujos = /* @__PURE__ */ new Map();
var sesiones = /* @__PURE__ */ new Map();
var codigosOidc = /* @__PURE__ */ new Map();
var accesos = /* @__PURE__ */ new Map();
var tickets = /* @__PURE__ */ new Map();
var enlaces = /* @__PURE__ */ new Map();
var bloqueos = /* @__PURE__ */ new Map();
var ritmo = /* @__PURE__ */ new Map();
var MIN = 6e4;
var TOPE = { flujos: 5e3, bloqueos: 2e4, ritmo: 2e4 };
function ponerConTope(mapa, clave, valor, tope) {
  if (!mapa.has(clave) && mapa.size >= tope) mapa.delete(mapa.keys().next().value);
  mapa.set(clave, valor);
}
var VENTANA_RITMO = 5 * MIN;
var MAX_PETICIONES = 300;
var MAX_ENVIOS = 60;
setInterval(() => {
  const t = Date.now();
  for (const m of [flujos, sesiones, codigosOidc, accesos, tickets, enlaces]) for (const [k, v] of m) if (v.caduca < t) m.delete(k);
  for (const [k, b] of bloqueos) if (b.hasta < t && b.visto < t - 60 * MIN) bloqueos.delete(k);
  for (const [k, r] of ritmo) if (r.desde < t - VENTANA_RITMO) ritmo.delete(k);
}, 6e4).unref();
var PROXY = process.env.PUERTA_PROXY || "tailscale";
var ipsProxy = /* @__PURE__ */ new Set();
var mirarProxy = () => dns.lookup(PROXY, { all: true }, (err, l) => {
  ipsProxy = new Set(err ? [] : l.map((x) => x.address));
});
mirarProxy();
setInterval(mirarProxy, 3e4).unref();
var limpiaIp = (ip) => String(ip || "").replace(/^::ffff:/, "");
var desdeProxy = (req) => ipsProxy.has(limpiaIp(req.socket.remoteAddress));
function ipCliente(req) {
  if (desdeProxy(req)) {
    const x = String(req.headers["x-forwarded-for"] || "").split(",").map((p) => limpiaIp(p.trim())).filter(Boolean);
    if (x.length && net.isIP(x[x.length - 1])) return x[x.length - 1];
  }
  return limpiaIp(req.socket.remoteAddress);
}
var espera = (clave) => {
  const b = bloqueos.get(clave);
  return b && b.hasta > Date.now() ? Math.ceil((b.hasta - Date.now()) / 1e3) : 0;
};
function apuntarFallo(clave, umbral) {
  const b = bloqueos.get(clave) || { n: 0, hasta: 0, castigo: 0 };
  b.n += 1;
  b.visto = Date.now();
  if (b.n >= umbral) {
    b.castigo = Math.min((b.castigo || 3e4) * 2, 15 * MIN);
    b.hasta = Date.now() + b.castigo;
    b.n = 0;
  }
  ponerConTope(bloqueos, clave, b, TOPE.bloqueos);
}
var clavesFallo = (email, ip, segundoPaso) => [[`c:${email}|${ip}`, 5], [`ip:${ip}`, 10], ...segundoPaso ? [[`f2:${email}`, 20]] : []];
var bloqueada = (email, ip, segundoPaso = false) => Math.max(...clavesFallo(email, ip, segundoPaso).map(([k]) => espera(k)));
function fallo(email, ip, segundoPaso = false) {
  for (const [k, u] of clavesFallo(email, ip, segundoPaso)) apuntarFallo(k, u);
}
var aciertos = (email, ip) => {
  bloqueos.delete(`c:${email}|${ip}`);
  bloqueos.delete(`f2:${email}`);
};
function demasiadas(req) {
  const ip = ipCliente(req), t = Date.now();
  let r = ritmo.get(ip);
  if (!r || r.desde < t - VENTANA_RITMO) {
    r = { desde: t, n: 0, envios: 0 };
    ponerConTope(ritmo, ip, r, TOPE.ritmo);
  }
  r.n += 1;
  if (req.method === "POST") r.envios += 1;
  return r.n > MAX_PETICIONES || r.envios > MAX_ENVIOS;
}
function cookies(req) {
  const o = {};
  for (const p of String(req.headers.cookie || "").split(";")) {
    const i = p.indexOf("=");
    if (i > 0) try {
      o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
    } catch {
    }
  }
  return o;
}
var ORIGEN_FIJO = (process.env.PUERTA_ORIGEN || "").replace(/\/$/, "");
var HOST_VALIDO = /^([a-z0-9.-]+|\[[0-9a-f:.]+\])(:\d{1,5})?$/i;
function origen(req) {
  if (ORIGEN_FIJO) {
    const u = new URL(ORIGEN_FIJO);
    return { origen: u.origin, rpId: u.hostname.replace(/^\[|\]$/g, ""), segura: u.protocol === "https:" || u.hostname === "localhost" };
  }
  const proxy = desdeProxy(req);
  let host = String(proxy && req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
  if (!HOST_VALIDO.test(host)) host = "localhost";
  const hostSolo = host.replace(/:\d+$/, "").replace(/^\[|\]$/g, "");
  const xfp = proxy ? String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase() : "";
  const proto = ["http", "https"].includes(xfp) ? xfp : proxy && /\.ts\.net$/i.test(hostSolo) ? "https" : "http";
  return { origen: `${proto}://${host}`, rpId: hostSolo, segura: proto === "https" || hostSolo === "localhost" };
}
function cookie(res, req, nombre, valor, segundos) {
  const seguro = origen(req).origen.startsWith("https:") ? "; Secure" : "";
  const previas = [].concat(res.getHeader("Set-Cookie") || []);
  res.setHeader("Set-Cookie", [...previas, `${nombre}=${encodeURIComponent(valor)}; Path=/puerta; HttpOnly; SameSite=Lax; Max-Age=${segundos}${seguro}`]);
}
var CABECERAS = {
  "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; form-action 'self' app.immich: http: https:; frame-ancestors 'none'; base-uri 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store"
};
function html(res, codigo, cuerpo) {
  res.writeHead(codigo, { ...CABECERAS, "Content-Type": "text/html; charset=utf-8" });
  res.end(cuerpo);
}
function json(res, codigo, obj, extra = {}) {
  res.writeHead(codigo, { "Content-Type": "application/json", "Cache-Control": "no-store", ...extra });
  res.end(JSON.stringify(obj));
}
function ir(res, destino) {
  res.writeHead(303, { Location: destino, "Cache-Control": "no-store" });
  res.end();
}
function leerCuerpo(req, max = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let t = "";
    req.on("data", (c) => {
      t += c;
      if (t.length > max) {
        reject(new Error("demasiado grande"));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (/json/.test(req.headers["content-type"] || "")) {
        try {
          resolve(JSON.parse(t || "{}"));
        } catch {
          resolve({});
        }
      } else resolve(Object.fromEntries(new URLSearchParams(t)));
    });
    req.on("error", reject);
  });
}
var esAdmin = (req) => s.iguales(String(req.headers.authorization || ""), `Bearer ${CFG.admin}`);
function nuevoFlujo(req, res, datos) {
  const id = s.aleatorio(24);
  const f = { id, csrf: s.aleatorio(18), caduca: Date.now() + 30 * MIN, ...datos };
  ponerConTope(flujos, id, f, TOPE.flujos);
  cookie(res, req, "nl_flujo", id, 1800);
  return f;
}
var flujoDe = (req) => flujos.get(cookies(req).nl_flujo);
function sesionDe(req) {
  const x = sesiones.get(cookies(req).nl_sesion);
  return x && usuario(x.email) ? x : null;
}
function abrirSesion(req, res, email) {
  const id = s.aleatorio(24);
  sesiones.set(id, { email, desde: Date.now(), caduca: Date.now() + 12 * 60 * MIN });
  cookie(res, req, "nl_sesion", id, 12 * 3600);
}
var csrfOk = (f, cuerpo, req) => f && s.iguales(cuerpo.t || req.headers["x-csrf"] || "", f.csrf);
var tapar = (email) => email.replace(/^(.)(.*)(@.*)$/, (_m, a, b, c) => `${a}${"\u2022".repeat(Math.min(b.length, 6))}${c}`);
function jwt(datos) {
  const cab = s.b64u(JSON.stringify({ alg: "RS256", typ: "JWT", kid: D.firma.kid }));
  const cuerpo = s.b64u(JSON.stringify(datos));
  return `${cab}.${cuerpo}.${s.b64u(crypto.sign("sha256", Buffer.from(`${cab}.${cuerpo}`), clavePrivada))}`;
}
var descubrimiento = () => ({
  issuer: CFG.emisor,
  authorization_endpoint: `${CFG.emisor}/autorizar`,
  token_endpoint: `${CFG.emisor}/token`,
  userinfo_endpoint: `${CFG.emisor}/userinfo`,
  jwks_uri: `${CFG.emisor}/jwks`,
  response_types_supported: ["code"],
  grant_types_supported: ["authorization_code"],
  subject_types_supported: ["public"],
  id_token_signing_alg_values_supported: ["RS256"],
  scopes_supported: ["openid", "email", "profile"],
  token_endpoint_auth_methods_supported: ["client_secret_post", "client_secret_basic"],
  code_challenge_methods_supported: ["S256"],
  claims_supported: ["sub", "email", "email_verified", "name", "iss", "aud", "exp", "iat", "nonce", "amr"]
});
function redireccionValida(uri, req) {
  if (uri === "app.immich:///oauth-callback" || uri === "app.immich:/oauth-callback") return true;
  try {
    const u = new URL(uri);
    return u.origin === origen(req).origen && ["/auth/login", "/user-settings", "/api/oauth/mobile-redirect"].includes(u.pathname);
  } catch {
    return false;
  }
}
function terminar(req, res, f, { renovar = true } = {}) {
  const u = usuario(f.email);
  flujos.delete(f.id);
  if (!u || !tieneMetodo(u)) {
    registro("terminar sin m\xE9todo: rechazado", f.email);
    return "/puerta/entrar";
  }
  if (renovar) {
    abrirSesion(req, res, u.email);
    aciertos(u.email, ipCliente(req));
  }
  if (f.modo === "oidc") {
    const code = s.aleatorio(32);
    codigosOidc.set(code, { email: u.email, redirect: f.auth.redirect_uri, reto: f.auth.code_challenge, nonce: f.auth.nonce, caduca: Date.now() + MIN, cuando: Math.floor(Date.now() / 1e3) });
    const sep = f.auth.redirect_uri.includes("?") ? "&" : "?";
    return `${f.auth.redirect_uri}${sep}code=${encodeURIComponent(code)}${f.auth.state ? `&state=${encodeURIComponent(f.auth.state)}` : ""}`;
  }
  if (f.modo === "panel" || f.modo === "asistente") {
    const ticket = s.aleatorio(24);
    tickets.set(ticket, { email: u.email, modo: f.modo, caduca: Date.now() + 2 * MIN });
    return `/puerta/${f.modo}-listo?ticket=${ticket}`;
  }
  if (f.modo === "invitacion") return "/puerta/invitacion-lista";
  return "/puerta/ajustes";
}
async function pantallaProteger(req, res, f, avisos = {}) {
  const u = usuario(f.email);
  if (!f.app) {
    const secreto = s.nuevoSecretoTotp();
    f.app = { secreto, uri: s.uriTotp(secreto, u.email, "NubeLocal") };
  }
  const qr = await QRCode.toString(f.app.uri, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
  const m = metodos(u);
  const portable = m.correo || m.app;
  const o = origen(req);
  html(res, 200, P.proteger({
    csrf: f.csrf,
    obligatorio: f.obligatorio,
    email: u.email,
    metodos: m,
    correoListo: !!CFG.smtp,
    correoEnviado: !!f.codigoAlta,
    app: { ...f.app, qr },
    llaves: u.llaves || [],
    segura: o.segura,
    modo: f.modo,
    puedeSeguir: f.modo === "asistente" ? portable : tieneMetodo(u),
    faltaPortable: f.modo === "asistente" && m.llave && !portable,
    ...avisos
  }));
}
function pantallaVerificar(req, res, f, avisos = {}) {
  const u = usuario(f.email);
  const rp = origen(req).rpId;
  html(res, 200, P.verificar({
    csrf: f.csrf,
    nombre: u.nombre || u.email,
    metodos: metodos(u),
    correoTapado: tapar(u.email),
    correoEnviado: !!f.codigoEntrada,
    hayLlave: (u.llaves || []).some((l) => l.rpId === rp) && origen(req).segura,
    ...avisos
  }));
}
function siguientePaso(req, res, f) {
  const u = usuario(f.email);
  if (f.verificado || !tieneMetodo(u)) {
    f.obligatorio = !tieneMetodo(u) || f.modo === "asistente";
    f.paso = "proteger";
    return ir(res, "/puerta/proteger");
  }
  f.paso = "verificar";
  return ir(res, "/puerta/verificar");
}
async function enviarCodigo(u, f, campo, para) {
  const ahora = Date.now();
  f.envios = (f.envios || []).filter((t) => t > ahora - 60 * MIN);
  if (f.envios.length >= 5) throw new Error("Has pedido muchos c\xF3digos. Espera un rato o usa otro m\xE9todo.");
  if (f[campo] && f[campo].enviado > ahora - 3e4) throw new Error("Espera 30 segundos antes de pedir otro c\xF3digo.");
  const codigo = String(crypto.randomInt(0, 1e6)).padStart(6, "0");
  const anterior = f[campo];
  f[campo] = { hash: s.b64u(s.sha256(codigo)), caduca: ahora + 10 * MIN, intentos: 0, enviado: ahora };
  f.envios.push(ahora);
  try {
    await correo.enviar(CFG.smtp, {
      para: u.email,
      asunto: `${codigo} es tu c\xF3digo de NubeLocal`,
      texto: `Tu c\xF3digo para ${para} en NubeLocal es: ${codigo}

Caduca en 10 minutos. Si no has sido t\xFA, no hagas nada: sin el c\xF3digo nadie puede entrar.`,
      html: `<div style="font:16px/1.5 -apple-system,Segoe UI,sans-serif;color:#1D1C22;max-width:420px"><p>Tu c\xF3digo para ${para} en <b>NubeLocal</b>:</p>
<p style="font-size:34px;font-weight:700;letter-spacing:.2em;margin:8px 0;color:#2F6BFF">${codigo}</p>
<p style="color:#6B6A73;font-size:14px">Caduca en 10 minutos. Si no has sido t\xFA, no hagas nada: sin el c\xF3digo nadie puede entrar.</p></div>`
    });
  } catch (e) {
    if (f[campo]?.enviado === ahora) {
      if (anterior) f[campo] = anterior;
      else delete f[campo];
    }
    f.envios = f.envios.filter((t) => t !== ahora);
    throw e;
  }
}
function comprobarCodigoCorreo(f, campo, codigo) {
  const c = f[campo];
  if (!c || c.caduca < Date.now()) return "El c\xF3digo ha caducado. Pide otro.";
  if (++c.intentos > 5) {
    delete f[campo];
    return "Demasiados intentos. Pide otro c\xF3digo.";
  }
  const limpio = String(codigo || "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(limpio) || !s.iguales(s.b64u(s.sha256(limpio)), c.hash)) return "C\xF3digo incorrecto.";
  delete f[campo];
  return null;
}
async function rutaPuerta(req, res, url) {
  const ruta = url.pathname.replace(/^\/puerta/, "") || "/";
  const metodo = req.method;
  if (ruta === "/estilo.css") {
    res.writeHead(200, { "Content-Type": "text/css", "Cache-Control": "max-age=3600" });
    return res.end(P.ESTILO);
  }
  if (ruta === "/cliente.js") {
    res.writeHead(200, { "Content-Type": "text/javascript", "Cache-Control": "max-age=3600" });
    return res.end(CLIENTE_JS);
  }
  if (ruta === "/.well-known/openid-configuration") return json(res, 200, descubrimiento());
  if (ruta === "/jwks") return json(res, 200, { keys: [jwkPublica] });
  if (ruta === "/autorizar" && metodo === "GET") {
    const q = Object.fromEntries(url.searchParams);
    if (q.client_id !== CFG.cliente) return html(res, 400, P.mensaje("No se puede entrar", "Petici\xF3n de acceso no v\xE1lida (cliente)."));
    if (!redireccionValida(q.redirect_uri, req)) return html(res, 400, P.mensaje("No se puede entrar", "Petici\xF3n de acceso no v\xE1lida (direcci\xF3n de vuelta)."));
    if (q.response_type !== "code") return html(res, 400, P.mensaje("No se puede entrar", "Petici\xF3n de acceso no v\xE1lida (tipo)."));
    if (!/^[\w-]{43,128}$/.test(q.code_challenge || "") || q.code_challenge_method !== "S256") return html(res, 400, P.mensaje("No se puede entrar", "Petici\xF3n de acceso no v\xE1lida (PKCE)."));
    const auth = { redirect_uri: q.redirect_uri, state: q.state, nonce: q.nonce, code_challenge: q.code_challenge };
    const ses = sesionDe(req);
    if (ses && tieneMetodo(usuario(ses.email))) return ir(res, terminar(req, res, { id: "", modo: "oidc", email: ses.email, auth }, { renovar: false }));
    nuevoFlujo(req, res, { modo: "oidc", auth, paso: "contrasena" });
    return ir(res, "/puerta/entrar");
  }
  if (ruta === "/token" && metodo === "POST") {
    const b = await leerCuerpo(req);
    let id = b.client_id, secreto = b.client_secret;
    const basic = /^Basic (.+)$/.exec(req.headers.authorization || "");
    if (basic) [id, secreto] = Buffer.from(basic[1], "base64").toString().split(":").map(decodeURIComponent);
    const fallo2 = (codigo, error, motivo) => {
      registro("token rechazado:", motivo);
      return json(res, codigo, { error, ...motivo === "PKCE" ? { error_description: "PKCE" } : {} });
    };
    if (id !== CFG.cliente || !s.iguales(secreto || "", CFG.secreto)) return fallo2(401, "invalid_client", "cliente o secreto");
    const c = codigosOidc.get(b.code);
    codigosOidc.delete(b.code);
    if (b.grant_type !== "authorization_code" || !c || c.caduca < Date.now()) return fallo2(400, "invalid_grant", "c\xF3digo no v\xE1lido o caducado");
    if (c.redirect !== b.redirect_uri) return fallo2(400, "invalid_grant", `direcci\xF3n de vuelta distinta (${b.redirect_uri})`);
    if (!c.reto || !s.iguales(s.b64u(s.sha256(String(b.code_verifier || ""))), c.reto)) return fallo2(400, "invalid_grant", "PKCE");
    const u = usuario(c.email);
    if (!u) return json(res, 400, { error: "invalid_grant" });
    const ahora = Math.floor(Date.now() / 1e3);
    const token = s.aleatorio(32);
    accesos.set(token, { email: u.email, caduca: Date.now() + 10 * MIN });
    const id_token = jwt({ iss: CFG.emisor, sub: u.id, aud: CFG.cliente, exp: ahora + 600, iat: ahora, auth_time: c.cuando, ...c.nonce ? { nonce: c.nonce } : {}, email: u.email, email_verified: true, name: u.nombre || u.email, amr: ["pwd", "mfa"] });
    return json(res, 200, { access_token: token, token_type: "Bearer", expires_in: 600, id_token, scope: "openid email profile" });
  }
  if (ruta === "/userinfo") {
    const a = accesos.get(String(req.headers.authorization || "").replace(/^Bearer /, ""));
    const u = a && a.caduca > Date.now() && usuario(a.email);
    if (!u) registro("userinfo rechazado");
    if (!u) return json(res, 401, { error: "invalid_token" }, { "WWW-Authenticate": 'Bearer error="invalid_token"' });
    return json(res, 200, { sub: u.id, email: u.email, email_verified: true, name: u.nombre || u.email });
  }
  if (ruta.startsWith("/api/")) {
    if (!esAdmin(req)) return json(res, 401, { error: "no autorizado" });
    const b = metodo === "POST" ? await leerCuerpo(req) : {};
    if (ruta === "/api/usuario" && metodo === "POST") {
      const email = String(b.email || "").trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+$/.test(email) || String(b.clave || "").length < 8) return json(res, 400, { error: "Correo o contrase\xF1a no v\xE1lidos" });
      const u = D.usuarios[email] || { id: crypto.randomUUID(), email, llaves: [], recuperacion: [] };
      Object.assign(u, { nombre: b.nombre || u.nombre || "", hash: s.hashClave(b.clave) });
      if (/^[0-9a-f-]{36}$/i.test(String(b.id || ""))) u.id = b.id;
      D.usuarios[email] = u;
      guardar();
      registro("usuario guardado", email);
      return json(res, 200, { ok: true, metodos: metodos(u) });
    }
    if (ruta === "/api/invitacion" && metodo === "POST") {
      const email = String(b.email || "").trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+$/.test(email) || !/^[0-9a-f-]{36}$/i.test(String(b.id || ""))) return json(res, 400, { error: "Correo o cuenta no v\xE1lidos" });
      const u = D.usuarios[email] || { email, llaves: [], recuperacion: [] };
      Object.assign(u, { id: b.id, nombre: String(b.nombre || u.nombre || "").slice(0, 60), familia: true });
      D.usuarios[email] = u;
      for (const [t2, x] of Object.entries(D.invitaciones)) if (x.email === email || x.caduca < Date.now()) delete D.invitaciones[t2];
      const t = s.aleatorio(24);
      D.invitaciones[t] = { email, caduca: Date.now() + 7 * 24 * 60 * MIN };
      guardar();
      registro("invitaci\xF3n creada", email);
      return json(res, 200, { ok: true, ruta: `/puerta/invitacion?t=${t}` });
    }
    if (ruta === "/api/usuarios") {
      const pendiente = new Set(Object.values(D.invitaciones).filter((x) => x.caduca > Date.now()).map((x) => x.email));
      return json(res, 200, { usuarios: Object.values(D.usuarios).map((u) => ({ email: u.email, nombre: u.nombre || "", familia: !!u.familia, metodos: metodos(u), listo: !!u.hash && tieneMetodo(u), invitacion: pendiente.has(u.email) })) });
    }
    if (ruta === "/api/quitar" && metodo === "POST") {
      const u = usuario(b.email);
      if (!u?.familia) return json(res, 400, { error: "Solo se pueden quitar cuentas de la familia" });
      delete D.usuarios[u.email];
      for (const [t, x] of Object.entries(D.invitaciones)) if (x.email === u.email) delete D.invitaciones[t];
      for (const [id, x] of sesiones) if (x.email === u.email) sesiones.delete(id);
      guardar();
      registro("cuenta de la familia quitada", u.email);
      return json(res, 200, { ok: true });
    }
    if (ruta === "/api/estado") {
      const u = usuario(url.searchParams.get("email"));
      return json(res, 200, { usuario: !!u, metodos: metodos(u), correo: !!CFG.smtp, recuperacion: (u?.recuperacion || []).length });
    }
    if (ruta === "/api/enlace" && metodo === "POST") {
      if (!usuario(b.email)) return json(res, 404, { error: "No existe ese usuario" });
      const t = s.aleatorio(24);
      enlaces.set(t, { email: usuario(b.email).email, modo: b.modo === "panel" ? "panel" : "asistente", caduca: Date.now() + 10 * MIN });
      return json(res, 200, { ruta: `/puerta/asistente?t=${t}` });
    }
    if (ruta === "/api/ticket" && metodo === "POST") {
      const t = tickets.get(b.ticket);
      tickets.delete(b.ticket);
      return json(res, 200, t && t.caduca > Date.now() ? { ok: true, email: t.email, modo: t.modo, metodos: metodos(usuario(t.email)) } : { ok: false });
    }
    return json(res, 404, { error: "no existe" });
  }
  if (ruta === "/asistente") {
    const e = enlaces.get(url.searchParams.get("t"));
    enlaces.delete(url.searchParams.get("t"));
    if (!e || e.caduca < Date.now()) return html(res, 400, P.mensaje("Enlace caducado", "Vuelve al programa de NubeLocal y pulsa otra vez el bot\xF3n."));
    const f = nuevoFlujo(req, res, { modo: e.modo, email: e.email, paso: "proteger", verificado: e.modo === "asistente", desdeEnlace: true });
    return e.modo === "asistente" ? siguientePaso(req, res, f) : ir(res, "/puerta/entrar");
  }
  if (ruta === "/invitacion") {
    const t = url.searchParams.get("t") || "";
    const inv = Object.prototype.hasOwnProperty.call(D.invitaciones, t) ? D.invitaciones[t] : null;
    const u = inv && inv.caduca > Date.now() ? usuario(inv.email) : null;
    if (!u) return html(res, 400, P.mensaje("Invitaci\xF3n caducada", "Pide a quien te invit\xF3 que te mande otra desde NubeLocal."));
    if (metodo === "GET") {
      const f2 = nuevoFlujo(req, res, { modo: "invitacion", paso: "invitacion", email: u.email, invitacion: t });
      return html(res, 200, P.invitacion({ csrf: f2.csrf, t, nombre: u.nombre, email: u.email }));
    }
    const f = flujoDe(req);
    const b = await leerCuerpo(req);
    if (!f || f.invitacion !== t || !csrfOk(f, b, req)) return ir(res, `/puerta/invitacion?t=${encodeURIComponent(t)}`);
    const clave = String(b.clave || "");
    const error = clave.length < 10 ? "La contrase\xF1a tiene que tener al menos 10 caracteres." : clave !== String(b.clave2 || "") ? "Las dos contrase\xF1as no coinciden." : "";
    if (error) return html(res, 200, P.invitacion({ csrf: f.csrf, t, nombre: u.nombre, email: u.email, error }));
    const sigue = Object.prototype.hasOwnProperty.call(D.invitaciones, t) ? D.invitaciones[t] : null;
    if (!sigue || sigue.email !== u.email || sigue.caduca <= Date.now()) return html(res, 400, P.mensaje("Invitaci\xF3n caducada", "Pide a quien te invit\xF3 que te mande otra desde NubeLocal."));
    delete D.invitaciones[t];
    u.hash = s.hashClave(clave);
    guardar();
    registro("invitaci\xF3n aceptada", u.email);
    Object.assign(f, { paso: "proteger", verificado: true, csrf: s.aleatorio(18) });
    delete f.invitacion;
    return siguientePaso(req, res, f);
  }
  if (ruta === "/invitacion-lista") return html(res, 200, P.invitacionLista({ direccion: origen(req).origen }));
  if (ruta === "/asistente-listo" || ruta === "/panel-listo") return html(res, 200, P.mensaje("Listo", "Ya puedes volver a NubeLocal."));
  if (ruta === "/entrar") {
    let f = flujoDe(req);
    if (metodo === "GET") {
      if (!f || url.searchParams.has("panel") || url.searchParams.has("ajustes")) {
        f = nuevoFlujo(req, res, { modo: url.searchParams.has("panel") ? "panel" : "ajustes", paso: "contrasena" });
      }
      return html(res, 200, P.entrar({ csrf: f.csrf }));
    }
    const b = await leerCuerpo(req);
    if (!csrfOk(f, b, req)) return ir(res, "/puerta/entrar");
    const email = String(b.email || "").trim().toLowerCase();
    const ip = ipCliente(req);
    const segundos = f.desdeEnlace ? 0 : bloqueada(email, ip);
    if (segundos) return html(res, 200, P.entrar({ csrf: f.csrf, email, error: `Demasiados intentos. Espera ${segundos} s.` }));
    const u = usuario(email);
    const ok = u?.hash ? s.comprobarClave(b.clave, u.hash) : (s.comprobarClave(b.clave, "scrypt$32768$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"), false);
    if (!ok) {
      if (!f.desdeEnlace) fallo(email, ip);
      return html(res, 200, P.entrar({ csrf: f.csrf, email, error: "Correo o contrase\xF1a incorrectos." }));
    }
    if (!tieneMetodo(u) && !f.desdeEnlace) {
      registro("entrar: cuenta sin m\xE9todos fuera del programa, rechazado", u.email);
      return html(res, 200, P.entrar({ csrf: f.csrf, email, error: "Termina la activaci\xF3n en el programa NubeLocal." }));
    }
    delete f.codigoEntrada;
    delete f.codigoAlta;
    delete f.app;
    f.email = u.email;
    f.csrf = s.aleatorio(18);
    return siguientePaso(req, res, f);
  }
  if (ruta === "/verificar" || ruta === "/correo/enviar") {
    const f = flujoDe(req);
    if (!f?.email || f.paso !== "verificar") return ir(res, "/puerta/entrar");
    const u = usuario(f.email);
    if (metodo === "GET") return pantallaVerificar(req, res, f);
    const b = await leerCuerpo(req);
    if (!csrfOk(f, b, req)) return ir(res, "/puerta/verificar");
    if (ruta === "/correo/enviar") {
      if (!u.correo || !CFG.smtp) return pantallaVerificar(req, res, f, { error: "El c\xF3digo por correo no est\xE1 activado." });
      try {
        await enviarCodigo(u, f, "codigoEntrada", "entrar");
        return pantallaVerificar(req, res, f, { ok: "C\xF3digo enviado. Mira tu correo (y la carpeta de spam)." });
      } catch (e) {
        registro("correo: fallo", e.message);
        return pantallaVerificar(req, res, f, { error: `No se pudo enviar el correo: ${e.message}` });
      }
    }
    const ip = ipCliente(req);
    const segundos = f.desdeEnlace ? 0 : bloqueada(u.email, ip, true);
    if (segundos) return pantallaVerificar(req, res, f, { error: `Demasiados intentos. Espera ${segundos} s.` });
    let error = null;
    if (b.tipo === "correo" && u.correo) error = comprobarCodigoCorreo(f, "codigoEntrada", b.codigo);
    else if (b.tipo === "app" && u.app) {
      const paso = s.comprobarTotp(u.app.secreto, b.codigo, u.app.ultimoPaso);
      if (paso) {
        u.app.ultimoPaso = paso;
        guardar();
      } else error = "C\xF3digo incorrecto o ya usado. Espera al siguiente.";
    } else if (b.tipo === "recuperacion") {
      const h = s.hashRecuperacion(b.codigo);
      const i = (u.recuperacion || []).findIndex((x) => s.iguales(x, h));
      if (i >= 0) {
        u.recuperacion.splice(i, 1);
        guardar();
        registro("c\xF3digo de recuperaci\xF3n usado", u.email);
      } else error = "C\xF3digo de recuperaci\xF3n incorrecto o ya usado.";
    } else error = "M\xE9todo no activado.";
    if (error) {
      if (!f.desdeEnlace) fallo(u.email, ip, true);
      return pantallaVerificar(req, res, f, { error });
    }
    return ir(res, terminar(req, res, f));
  }
  if (ruta.startsWith("/llave/") && metodo === "POST") {
    const f = flujoDe(req);
    const ses = sesionDe(req);
    const b = await leerCuerpo(req);
    const o = origen(req);
    if (!o.segura) return json(res, 400, { error: "Las llaves de acceso necesitan la direcci\xF3n segura (https)." });
    if (ruta === "/llave/opciones-entrar" || ruta === "/llave/entrar") {
      if (!f?.email || f.paso !== "verificar" || !csrfOk(f, b, req)) return json(res, 400, { error: "Vuelve a empezar." });
      const u2 = usuario(f.email);
      const mias = (u2.llaves || []).filter((l) => l.rpId === o.rpId);
      if (ruta === "/llave/opciones-entrar") {
        f.retoLlave = s.aleatorio(32);
        return json(res, 200, { challenge: f.retoLlave, rpId: o.rpId, timeout: 12e4, userVerification: "required", allowCredentials: mias.map((l) => ({ type: "public-key", id: l.id, transports: l.transportes })) });
      }
      const ip = ipCliente(req);
      const segundos = f.desdeEnlace ? 0 : bloqueada(u2.email, ip, true);
      if (segundos) return json(res, 429, { error: `Demasiados intentos. Espera ${segundos} s.` });
      const reto = f.retoLlave;
      delete f.retoLlave;
      const llave = mias.find((l) => l.id === b.credencial?.id);
      try {
        if (!reto || !llave) throw new Error("Esa llave no es de esta cuenta.");
        llave.contador = s.verificarEntrada(b.credencial, llave, { reto, origen: o.origen, rpId: o.rpId });
        llave.usada = (/* @__PURE__ */ new Date()).toISOString();
        guardar();
      } catch (e) {
        if (!f.desdeEnlace) fallo(u2.email, ip, true);
        return json(res, 400, { error: e.message });
      }
      return json(res, 200, { ok: true, ir: terminar(req, res, f) });
    }
    const dueno = f?.paso === "proteger" && csrfOk(f, b, req) ? f.email : null;
    if (!dueno) return json(res, 400, { error: "Vuelve a empezar." });
    const u = usuario(dueno);
    if (ruta === "/llave/opciones-crear") {
      f.retoAlta = s.aleatorio(32);
      return json(res, 200, {
        challenge: f.retoAlta,
        rp: { name: "NubeLocal", id: o.rpId },
        user: { id: s.b64u(Buffer.from(u.id)), name: u.email, displayName: u.nombre || u.email },
        pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -8 }, { type: "public-key", alg: -257 }],
        authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
        attestation: "none",
        timeout: 12e4,
        excludeCredentials: (u.llaves || []).filter((l) => l.rpId === o.rpId).map((l) => ({ type: "public-key", id: l.id }))
      });
    }
    if (ruta === "/llave/crear") {
      const reto = f.retoAlta;
      delete f.retoAlta;
      try {
        if (!reto) throw new Error("Vuelve a pulsar el bot\xF3n.");
        const llave = s.verificarRegistro(b.credencial, { reto, origen: o.origen, rpId: o.rpId });
        if ((u.llaves || []).some((l) => l.id === llave.id)) throw new Error("Esa llave ya estaba guardada.");
        u.llaves = [...u.llaves || [], { ...llave, nombre: String(b.nombre || "Llave").slice(0, 40), creada: (/* @__PURE__ */ new Date()).toISOString() }];
        guardar();
        registro("llave creada", u.email, o.rpId);
      } catch (e) {
        return json(res, 400, { error: e.message });
      }
      return json(res, 200, { ok: true, ir: "/puerta/proteger?ok=llave" });
    }
  }
  if (ruta.startsWith("/proteger")) {
    let f = flujoDe(req);
    const ses = sesionDe(req);
    if ((!f || f.paso !== "proteger") && ses) f = nuevoFlujo(req, res, { modo: "ajustes", email: ses.email, paso: "proteger", obligatorio: false });
    if (!f?.email || f.paso !== "proteger") return ir(res, "/puerta/entrar?ajustes");
    const u = usuario(f.email);
    if (metodo === "GET") {
      const ok = { llave: "Llave de acceso creada.", correo: "C\xF3digo por correo activado.", app: "App autenticadora activada." }[url.searchParams.get("ok")];
      return pantallaProteger(req, res, f, { ok });
    }
    const b = await leerCuerpo(req);
    if (!csrfOk(f, b, req)) return ir(res, "/puerta/proteger");
    if (ruta === "/proteger/correo/enviar") {
      if (!CFG.smtp) return pantallaProteger(req, res, f, { error: "Esta nube no tiene remitente de correo." });
      try {
        await enviarCodigo(u, f, "codigoAlta", "activar el c\xF3digo por correo");
      } catch (e) {
        registro("correo: fallo", e.message);
        return pantallaProteger(req, res, f, { error: `No se pudo enviar el correo: ${e.message}` });
      }
      return pantallaProteger(req, res, f, { ok: `C\xF3digo enviado a ${u.email}. Mira tambi\xE9n en spam.` });
    }
    if (ruta === "/proteger/correo") {
      const error = comprobarCodigoCorreo(f, "codigoAlta", b.codigo);
      if (error) return pantallaProteger(req, res, f, { error });
      u.correo = { activado: (/* @__PURE__ */ new Date()).toISOString() };
      guardar();
      return ir(res, "/puerta/proteger?ok=correo");
    }
    if (ruta === "/proteger/app") {
      const paso = f.app && s.comprobarTotp(f.app.secreto, b.codigo, 0);
      if (!paso) return pantallaProteger(req, res, f, { error: "Ese c\xF3digo no coincide. Mira que la hora del m\xF3vil est\xE9 bien y escribe el que sale ahora." });
      u.app = { secreto: f.app.secreto, ultimoPaso: paso, activado: (/* @__PURE__ */ new Date()).toISOString() };
      delete f.app;
      guardar();
      return ir(res, "/puerta/proteger?ok=app");
    }
    if (ruta === "/proteger/listo") {
      const m = metodos(u);
      if (!(f.modo === "asistente" ? m.correo || m.app : tieneMetodo(u))) return pantallaProteger(req, res, f, { error: "Activa al menos uno para seguir." });
      if (!(u.recuperacion || []).length) {
        const r = s.nuevosCodigosRecuperacion();
        u.recuperacion = r.hashes;
        guardar();
        f.paso = "recuperacion";
        f.codigosNuevos = r.codigos;
        return ir(res, "/puerta/recuperacion");
      }
      return ir(res, terminar(req, res, f, { renovar: f.modo !== "ajustes" }));
    }
  }
  if (ruta === "/recuperacion") {
    const f = flujoDe(req);
    if (!f?.email || f.paso !== "recuperacion") return ir(res, "/puerta/entrar");
    if (metodo === "GET") return html(res, 200, P.recuperacion({ csrf: f.csrf, codigos: f.codigosNuevos }));
    const b = await leerCuerpo(req);
    if (!csrfOk(f, b, req)) return ir(res, "/puerta/recuperacion");
    delete f.codigosNuevos;
    return ir(res, terminar(req, res, f, { renovar: f.modo !== "ajustes" }));
  }
  if (ruta.startsWith("/ajustes")) {
    const ses = sesionDe(req);
    if (!ses) return ir(res, "/puerta/entrar?ajustes");
    const u = usuario(ses.email);
    let f = flujoDe(req);
    if (!f || f.email !== u.email || f.modo !== "ajustes") f = nuevoFlujo(req, res, { modo: "ajustes", email: u.email, paso: "ajustes" });
    const pintar = (avisos = {}) => html(res, 200, P.ajustes({ csrf: f.csrf, email: u.email, metodos: metodos(u), llaves: u.llaves || [], quedan: (u.recuperacion || []).length, ...avisos }));
    if (metodo === "GET") return pintar();
    const b = await leerCuerpo(req);
    if (!csrfOk(f, b, req)) return pintar({ error: "La p\xE1gina hab\xEDa caducado. Vuelve a intentarlo." });
    if (Date.now() - ses.desde > 15 * MIN) {
      sesiones.delete(cookies(req).nl_sesion);
      return ir(res, "/puerta/entrar?ajustes");
    }
    if (ruta === "/ajustes/quitar") {
      const m = metodos(u);
      const cuantos = (m.correo ? 1 : 0) + (m.app ? 1 : 0) + (u.llaves || []).length;
      if (cuantos <= 1) return pintar({ error: "Es tu \xFAnico m\xE9todo: a\xF1ade otro antes de quitarlo." });
      const que = String(b.que || "");
      if (que === "correo") delete u.correo;
      else if (que === "app") delete u.app;
      else if (que.startsWith("llave:")) u.llaves = (u.llaves || []).filter((l) => l.id !== que.slice(6));
      guardar();
      return pintar({ ok: "Quitado." });
    }
    if (ruta === "/ajustes/recuperacion") {
      const r = s.nuevosCodigosRecuperacion();
      u.recuperacion = r.hashes;
      guardar();
      return html(res, 200, P.recuperacion({ csrf: f.csrf, codigos: r.codigos }).replace('action="/puerta/recuperacion"', 'action="/puerta/ajustes"').replace("Terminar", "Volver"));
    }
    return pintar();
  }
  if (ruta === "/salir") {
    const ses = sesionDe(req);
    sesiones.delete(cookies(req).nl_sesion);
    flujos.delete(cookies(req).nl_flujo);
    if (ses) {
      for (const [k, f] of flujos) if (f.email === ses.email) flujos.delete(k);
    }
    cookie(res, req, "nl_flujo", "", 0);
    cookie(res, req, "nl_sesion", "", 0);
    return ir(res, "/");
  }
  if (ruta === "/salud") return json(res, 200, { ok: true });
  return html(res, 404, P.mensaje("No existe", "Esta p\xE1gina no existe."));
}
var SALTO = /* @__PURE__ */ new Set(["connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "te", "trailer", "transfer-encoding", "upgrade"]);
function cabecerasHaciaNube(req) {
  const o = origen(req);
  const h = {};
  for (const [k, v] of Object.entries(req.headers)) if (!SALTO.has(k) && !k.startsWith("x-forwarded-")) h[k] = v;
  h["x-forwarded-for"] = ipCliente(req);
  h["x-forwarded-proto"] = o.origen.split(":")[0];
  h["x-forwarded-host"] = o.origen.replace(/^https?:\/\//, "");
  return h;
}
function rutaNormal(p) {
  let r = String(p || "");
  try {
    r = decodeURIComponent(r);
  } catch {
  }
  return r.toLowerCase().replace(/\\/g, "/").replace(/\/{2,}/g, "/").replace(/\/+$/, "") || "/";
}
function haciaNube(req, res, url) {
  const ruta = rutaNormal(url.pathname);
  if (req.method === "POST" && ruta === "/api/auth/login" && Object.keys(D.usuarios).length && !esAdmin(req)) {
    return json(res, 403, { message: "Entra con \xABEntrar con NubeLocal\xBB: la verificaci\xF3n en dos pasos es obligatoria." });
  }
  const reescribir = req.method === "POST" && ruta === "/api/oauth/authorize";
  const cab = cabecerasHaciaNube(req);
  if (reescribir) delete cab["accept-encoding"];
  const p = http.request({ host: CFG.destino.hostname, port: CFG.destino.port, method: req.method, path: req.url, headers: cab }, (r) => {
    const salida = {};
    for (const [k, v] of Object.entries(r.headers)) if (!SALTO.has(k)) salida[k] = v;
    if (!reescribir) {
      res.writeHead(r.statusCode, salida);
      return r.pipe(res);
    }
    let t = "";
    r.on("data", (c) => {
      t += c;
    });
    r.on("end", () => {
      const cuerpo = t.split(CFG.emisor).join(`${origen(req).origen}/puerta`);
      delete salida["content-length"];
      res.writeHead(r.statusCode, { ...salida, "content-length": Buffer.byteLength(cuerpo) });
      res.end(cuerpo);
    });
  });
  p.on("error", (e) => {
    if (!res.headersSent) json(res, 502, { message: "Tu nube est\xE1 arrancando. Prueba en un minuto." });
    else res.destroy();
    registro("nube no responde", e.message);
  });
  req.pipe(p);
}
var servidor = http.createServer(async (req, res) => {
  let url;
  try {
    url = new URL(req.url, "http://x");
  } catch {
    res.writeHead(400);
    return res.end();
  }
  const normal = rutaNormal(url.pathname);
  if (normal === "/puerta" || normal.startsWith("/puerta/")) {
    const reloj = setTimeout(() => {
      if (!res.headersSent) {
        res.writeHead(408, { Connection: "close" });
        res.end();
      }
      req.destroy();
    }, 6e4);
    res.on("close", () => clearTimeout(reloj));
    const ruta = url.pathname.replace(/^\/puerta/, "");
    const interna = ["/estilo.css", "/cliente.js", "/jwks", "/token", "/userinfo", "/salud", "/.well-known/openid-configuration"].includes(ruta);
    if (!interna && !esAdmin(req) && !flujoDe(req)?.desdeEnlace && demasiadas(req)) return html(res, 429, P.mensaje("Demasiados intentos", "Espera unos minutos y vuelve a intentarlo."));
    try {
      await rutaPuerta(req, res, url);
    } catch (e) {
      registro("error", e.stack || e.message);
      if (!res.headersSent) html(res, 500, P.mensaje("Algo ha fallado", "Vuelve a intentarlo en un momento."));
    }
    return;
  }
  haciaNube(req, res, url);
});
servidor.requestTimeout = 0;
servidor.headersTimeout = 6e4;
servidor.on("upgrade", (req, sock, cabeza) => {
  if (rutaNormal(String(req.url).split("?")[0]).startsWith("/puerta")) return sock.destroy();
  const arriba = net.connect(Number(CFG.destino.port), CFG.destino.hostname, () => {
    const lineas = [`${req.method} ${req.url} HTTP/${req.httpVersion}`];
    for (let i = 0; i < req.rawHeaders.length; i += 2) lineas.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
    arriba.write(`${lineas.join("\r\n")}\r
\r
`);
    if (cabeza?.length) arriba.write(cabeza);
    sock.pipe(arriba).pipe(sock);
  });
  arriba.on("error", () => sock.destroy());
  sock.on("error", () => arriba.destroy());
});
servidor.listen(CFG.puerto, "0.0.0.0", () => registro(`puerta lista en :${CFG.puerto} \u2192 ${CFG.destino.href} \xB7 correo ${CFG.smtp ? CFG.smtp.host : "sin remitente"}`));
