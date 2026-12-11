"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const XLSX = require("../src/vendor/xlsx.js");

const root = path.resolve(__dirname, "..");

function loadDateViFromApp() {
  const src = fs.readFileSync(path.join(root, "src", "app.js"), "utf8");
  const startMarker = "/* @date-vi:start */";
  const endMarker = "/* @date-vi:end */";
  const sIdx = src.indexOf(startMarker);
  const eIdx = src.indexOf(endMarker);
  assert.ok(sIdx >= 0 && eIdx > sIdx, "Không tìm thấy khối @date-vi trong src/app.js");
  const block = src.slice(sIdx + startMarker.length, eIdx);
  const sandbox = { window: {} };
  vm.runInNewContext(block, sandbox, { filename: "src/app.js#date-vi" });
  const api = sandbox.window.HEADDateVi;
  assert.ok(api && typeof api.fmtDateVi === "function", "window.HEADDateVi chưa được xuất");
  return api;
}

function run() {
  const {
    fmtDateVi,
    fmtDateTimeVi,
    fmtMonthVi,
    fmtQuarterVi,
    excelDateCell,
    aoaToSheetVi,
  } = loadDateViFromApp();

  // 1. fmtDateVi: mốc 01/01, 31/12, năm nhuận, ngày/tháng 1 chữ số, chuỗi ISO & dd/mm/yyyy, ngày không hợp lệ
  const dateCases = [
    ["Đầu năm 01/01 (Date)", new Date(2025, 0, 1), "01/01/2025"],
    ["Cuối năm 31/12 (Date)", new Date(2025, 11, 31), "31/12/2025"],
    ["Năm nhuận 29/02/2024 (Date)", new Date(2024, 1, 29), "29/02/2024"],
    ["Đầu năm 01/01 (ISO)", "2026-01-01", "01/01/2026"],
    ["Cuối năm 31/12 (ISO)", "2026-12-31", "31/12/2026"],
    ["Năm nhuận 29/02/2024 (ISO)", "2024-02-29", "29/02/2024"],
    ["Năm nhuận 29/02/2000 (ISO)", "2000-02-29", "29/02/2000"],
    ["Ngày không nhuận 29/02/2026 -> fallback", "2026-02-29", "–"],
    ["Ngày không hợp lệ 31/04/2026 -> fallback", "31/04/2026", "–"],
    ["Ngày 1 chữ số 5/3/2025 -> 05/03/2025", "5/3/2025", "05/03/2025"],
    ["Chuỗi rỗng -> fallback", "", "–"],
    ["null -> fallback", null, "–"],
    ["Invalid Date -> fallback", new Date("invalid"), "–"],
  ];
  for (const [label, input, expected] of dateCases) {
    assert.equal(fmtDateVi(input), expected, `fmtDateVi thất bại ở [${label}]`);
  }
  assert.equal(fmtDateVi(null, "—"), "—", "fmtDateVi hỗ trợ fallback tùy chỉnh");

  // 2. fmtMonthVi: ngắn (T3/2025) & dài (Tháng 3/2025)
  assert.equal(fmtMonthVi(new Date(2025, 2, 15), { short: true }), "T3/2025");
  assert.equal(fmtMonthVi(new Date(2025, 2, 15)), "Tháng 3/2025");
  assert.equal(fmtMonthVi("2025-01", { short: true }), "T1/2025");
  assert.equal(fmtMonthVi("2025-01"), "Tháng 1/2025");
  assert.equal(fmtMonthVi("2025-12", { short: true }), "T12/2025");
  assert.equal(fmtMonthVi("2025-12"), "Tháng 12/2025");
  assert.equal(fmtMonthVi("03/2025", { short: true }), "T3/2025");
  assert.equal(fmtMonthVi("03/2025"), "Tháng 3/2025");
  assert.equal(fmtMonthVi({ year: 2024, month: 2 }, { short: true }), "T2/2024");
  assert.equal(fmtMonthVi({ year: 2024, month: 2 }), "Tháng 2/2024");
  assert.equal(fmtMonthVi("2025-13"), "–");

  // 3. fmtQuarterVi: Quý 3/2026
  assert.equal(fmtQuarterVi("2026-3"), "Quý 3/2026");
  assert.equal(fmtQuarterVi("2026-Q3"), "Quý 3/2026");
  assert.equal(fmtQuarterVi("2026Q3"), "Quý 3/2026");
  assert.equal(fmtQuarterVi("Q3/2026"), "Quý 3/2026");
  assert.equal(fmtQuarterVi("Quý 3/2026"), "Quý 3/2026");
  assert.equal(fmtQuarterVi(new Date(2025, 0, 1)), "Quý 1/2025");
  assert.equal(fmtQuarterVi(new Date(2025, 11, 31)), "Quý 4/2025");
  assert.equal(fmtQuarterVi(new Date(2024, 1, 29)), "Quý 1/2024");
  assert.equal(fmtQuarterVi({ year: 2026, quarter: 2 }), "Quý 2/2026");
  assert.equal(fmtQuarterVi("2026-5"), "–");

  // 4. fmtDateTimeVi: dd/mm/yyyy HH:mm
  assert.equal(fmtDateTimeVi(new Date(2025, 0, 1, 8, 5)), "01/01/2025 08:05");
  assert.equal(fmtDateTimeVi(new Date(2024, 1, 29, 23, 59)), "29/02/2024 23:59");
  assert.equal(fmtDateTimeVi(new Date(2025, 11, 31, 0, 0)), "31/12/2025 00:00");
  assert.equal(fmtDateTimeVi("2026-08-28 09:07"), "28/08/2026 09:07");

  // 5. Ô ngày trong Excel (SheetJS): kiểu ngày thật, z === "dd/mm/yyyy", không phải m/d/yy
  const wb = XLSX.utils.book_new();
  const rows = [
    ["Mốc", "Ngày thật (excelDateCell)", "Ngày thật (Date)", "Ngày giờ"],
    ["Đầu năm", excelDateCell("2025-01-01"), new Date(2025, 0, 1), excelDateCell(new Date(2025, 0, 1, 8, 5), true)],
    ["Năm nhuận", excelDateCell("2024-02-29"), new Date(2024, 1, 29), excelDateCell(new Date(2024, 1, 29, 14, 30), true)],
    ["Cuối năm", excelDateCell("2026-12-31"), new Date(2026, 11, 31), excelDateCell(new Date(2026, 11, 31, 23, 59), true)],
  ];
  const ws = aoaToSheetVi(XLSX, rows);
  XLSX.utils.book_append_sheet(wb, ws, "Ngay_VN");
  const buf = XLSX.write(wb, { bookType: "xlsx", type: "buffer", compression: true });
  const readBack = XLSX.read(buf, { type: "buffer", cellDates: true, cellNF: true });
  const sheet = readBack.Sheets.Ngay_VN;

  const expectedCells = [
    ["B2", "01/01/2025", "dd/mm/yyyy"],
    ["C2", "01/01/2025", "dd/mm/yyyy"],
    ["D2", "01/01/2025 08:05", "dd/mm/yyyy hh:mm"],
    ["B3", "29/02/2024", "dd/mm/yyyy"],
    ["C3", "29/02/2024", "dd/mm/yyyy"],
    ["D3", "29/02/2024 14:30", "dd/mm/yyyy hh:mm"],
    ["B4", "31/12/2026", "dd/mm/yyyy"],
    ["C4", "31/12/2026", "dd/mm/yyyy"],
    ["D4", "31/12/2026 23:59", "dd/mm/yyyy hh:mm"],
  ];
  for (const [ref, expW, expZ] of expectedCells) {
    const cell = sheet[ref];
    assert.ok(cell, `Thiếu ô ${ref}`);
    assert.equal(cell.t, "d", `Ô ${ref} phải là kiểu ngày thật (t="d"), nhận t="${cell.t}"`);
    assert.equal(cell.z, expZ, `Ô ${ref} phải có định dạng "${expZ}", nhận "${cell.z}"`);
    assert.equal(cell.w, expW, `Ô ${ref} hiển thị sai: kỳ vọng "${expW}", nhận "${cell.w}"`);
    assert.ok(!/m\/d\/yy/i.test(cell.z), `Ô ${ref} không được dùng định dạng Mỹ m/d/yy`);
  }

  console.log("PASS test-dates-vi: fmtDateVi, fmtMonthVi, fmtQuarterVi, fmtDateTimeVi (01/01, 31/12, năm nhuận) và ô ngày Excel dd/mm/yyyy.");
}

if (require.main === module) run();
module.exports = { run };
