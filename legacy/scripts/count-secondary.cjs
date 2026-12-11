"use strict";

// Đếm độc lập số dòng "Ca phụ" từ tệp Excel HIV INFO bằng SheetJS có sẵn trong src/vendor/xlsx.js
const fs = require("node:fs");
const path = require("node:path");
const XLSX = require("../src/vendor/xlsx.js");

const root = path.resolve(__dirname, "..");
const targetFile = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(root, "testdata", "HIV_INFO_DATA_mau.xlsx");

function normalizeKey(v) {
  return String(v ?? "")
    .replace(/[\uFEFF\u200B-\u200D]/g, "")
    .replace(/\u00A0/g, " ")
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function main() {
  const buf = fs.readFileSync(targetFile);
  const wb = XLSX.read(buf, { type: "buffer", cellDates: true });
  const sheetName = wb.SheetNames.includes("DATA") ? "DATA" : wb.SheetNames[0];
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { defval: "", raw: false });
  const headers = rows.length ? Object.keys(rows[0]) : [];
  const col = headers.find((h) => {
    const k = normalizeKey(h);
    return k === "phanloaicacachinhphu" || k === "phanloaica" || k === "loaica";
  });
  const provCol = headers.find((h) => {
    const k = normalizeKey(h);
    return k === "tinhtphientai" || k === "tinhhientai" || k === "tinhht";
  });

  if (!col) {
    console.log(JSON.stringify({ file: path.basename(targetFile), sheet: sheetName, totalRows: rows.length, columnFound: false, caPhu: 0 }, null, 2));
    return;
  }

  let caChinh = 0;
  let caPhu = 0;
  let other = 0;
  const byProvince = new Map();
  for (const row of rows) {
    const k = normalizeKey(row[col]);
    if (k === "caphu") {
      caPhu++;
      const prov = provCol ? String(row[provCol] ?? "").trim() || "(Không rõ)" : "(Không rõ)";
      byProvince.set(prov, (byProvince.get(prov) || 0) + 1);
    } else if (k === "cachinh") {
      caChinh++;
    } else {
      other++;
    }
  }

  const provBreakdown = [...byProvince.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "vi"))
    .map(([province, count]) => ({ province, caPhu: count }));

  console.log("=== ĐẾM ĐỘC LẬP DÒNG 'CA PHỤ' TỪ FILE EXCEL ===");
  console.log("Tệp:", path.basename(targetFile), "| Sheet:", sheetName, "| Cột:", col);
  console.table([{ "Tổng dòng": rows.length, "Ca chính": caChinh, "Ca phụ": caPhu, "Khác/trống": other }]);
  if (provBreakdown.length) {
    console.log("Phân bố Ca phụ theo Tỉnh/TP hiện tại:");
    console.table(provBreakdown);
  }
}

if (require.main === module) main();
