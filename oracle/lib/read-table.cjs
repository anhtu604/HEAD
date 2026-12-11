"use strict";

// Đọc tệp Excel/CSV đúng như HEAD 1.0 (app.js, hàm ki): nhận diện BOM UTF-8/UTF-16 cho CSV, đọc bằng SheetJS bản
// vendor của legacy với cellDates, chọn sheet DATA nếu có (không thì sheet đầu), sheet_to_json với defval "" và raw false.

const fs = require("node:fs");
const path = require("node:path");
const { LEGACY } = require("./legacy-app.cjs");

const XLSX = require(path.join(LEGACY, "src", "vendor", "xlsx.js"));

function readTable(file) {
  const bytes = fs.readFileSync(file);
  let workbook;
  if (/\.csv$/i.test(file)) {
    let encoding = "utf-8";
    let offset = 0;
    if (bytes.length >= 2 && bytes[0] === 255 && bytes[1] === 254) {
      encoding = "utf-16le";
      offset = 2;
    } else if (bytes.length >= 2 && bytes[0] === 254 && bytes[1] === 255) {
      encoding = "utf-16be";
      offset = 2;
    } else if (bytes.length >= 3 && bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191) {
      offset = 3;
    }
    const text = new TextDecoder(encoding).decode(bytes.subarray(offset)).replace(/^﻿/, "");
    workbook = XLSX.read(text, { type: "string", cellDates: true });
  } else {
    workbook = XLSX.read(new Uint8Array(bytes), { type: "array", cellDates: true });
  }
  const sheet = workbook.SheetNames.indexOf("DATA") >= 0 ? "DATA" : workbook.SheetNames[0];
  return XLSX.utils.sheet_to_json(workbook.Sheets[sheet], { defval: "", raw: false });
}

module.exports = { readTable, XLSX };
