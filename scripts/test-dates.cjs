"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const XLSX = require("../src/vendor/xlsx.js");

const root = path.resolve(__dirname, "..");

function loadDateUtilsFromApp() {
  const src = fs.readFileSync(path.join(root, "src", "app.js"), "utf8");
  const startMarker = "/* @date-parser:start */";
  const endMarker = "/* @date-parser:end */";
  const sIdx = src.indexOf(startMarker);
  const eIdx = src.indexOf(endMarker);
  assert.ok(sIdx >= 0 && eIdx > sIdx, "Không tìm thấy khối @date-parser trong src/app.js");
  const block = src.slice(sIdx + startMarker.length, eIdx);
  const sandbox = { window: {} };
  vm.runInNewContext(block, sandbox, { filename: "src/app.js#date-parser" });
  const api = sandbox.window.HEADDateUtils;
  assert.ok(api && typeof api.parseViDate === "function", "window.HEADDateUtils.parseViDate chưa được xuất");
  return api;
}

function toIsoLocal(d) {
  if (!d || Object.prototype.toString.call(d) !== "[object Date]" || isNaN(d.getTime())) return null;
  return (
    String(d.getFullYear()) +
    "-" +
    String(d.getMonth() + 1).padStart(2, "0") +
    "-" +
    String(d.getDate()).padStart(2, "0")
  );
}

function run() {
  const utils = loadDateUtilsFromApp();
  const { parseViDate, detectDateFormatIssue, inspectDateColumns, isSecondaryCaseValue } = utils;

  const cases = [
    ["1. Ô kiểu Date của Excel (local)", new Date(2026, 3, 3, 14, 30, 0), "2026-04-03"],
    ["2. Ô kiểu Date không hợp lệ", new Date("invalid"), null],
    ["3. Số serial Excel (46115 → 03/04/2026)", 46115, "2026-04-03"],
    ["4. Số serial Excel có phần giờ (45292.5 → 01/01/2024)", 45292.5, "2024-01-01"],
    ["4a. Serial Excel dạng văn bản sau khi đọc XLSX", "45292.50000", "2024-01-01"],
    ["5. Số serial Excel lỗi Lotus 1900 (60)", 60, null],
    ["6. Chuỗi dd/mm/yyyy với ngày ≤ 12 (03/04/2026 → 3/4, không phải 4/3)", "03/04/2026", "2026-04-03"],
    ["7. Chuỗi dd/mm/yyyy với ngày ≤ 12 (01/12/2025 → 1/12)", "01/12/2025", "2025-12-01"],
    ["8. Chuỗi d/m/yyyy (3/4/2026)", "3/4/2026", "2026-04-03"],
    ["9. Chuỗi dd-mm-yyyy (03-04-2026)", "03-04-2026", "2026-04-03"],
    ["10. Chuỗi dd.mm.yyyy (03.04.2026)", "03.04.2026", "2026-04-03"],
    ["11. Chuỗi yyyy-mm-dd (2026-04-03)", "2026-04-03", "2026-04-03"],
    ["12. Chuỗi có giờ dd/mm/yyyy hh:mm:ss (03/04/2026 14:25:09)", "03/04/2026 14:25:09", "2026-04-03"],
    ["13. Chuỗi có giờ d/m/yyyy hh:mm (3/4/2026 08:05)", "3/4/2026 08:05", "2026-04-03"],
    ["14. Chuỗi ISO có giờ (2026-04-03T14:25:09+07:00)", "2026-04-03T14:25:09+07:00", "2026-04-03"],
    ["15. Ngày không tồn tại 31/02/2026 (không trôi sang tháng 3)", "31/02/2026", null],
    ["16. Ngày không tồn tại 29/02/2026 (năm không nhuận)", "29/02/2026", null],
    ["17. Ngày nhuận hợp lệ 29/02/2024", "29/02/2024", "2024-02-29"],
    ["18. Ngày không tồn tại 31/04/2026", "31/04/2026", null],
    ["19. Ngày không tồn tại 2026-02-31", "2026-02-31", null],
    ["20. Định dạng lạ mm/dd/yyyy (04/25/2026) không tự đoán", "04/25/2026", null],
    ["21. Năm 2 chữ số (03/04/26 → 2026-04-03)", "03/04/26", "2026-04-03"],
    ["22. Năm 2 chữ số thế kỷ trước (15/08/98 → 1998-08-15)", "15/08/98", "1998-08-15"],
    ["23. Năm 2 chữ số với d/m/yy (3/4/26)", "3/4/26", "2026-04-03"],
    ["24. Năm 2 chữ số không hợp lệ (31/02/26)", "31/02/26", null],
    ["25. Chuỗi rỗng ''", "", null],
    ["26. Chuỗi chỉ có dấu cách / NBSP", "  \u00A0 \t ", null],
    ["27. Chuỗi có dấu cách đầu cuối ('  03/04/2026  ')", "  03/04/2026  ", "2026-04-03"],
    ["28. Giá trị null / undefined", null, null],
  ];

  const rows = [];
  for (const [name, input, expected] of cases) {
    const got = toIsoLocal(parseViDate(input));
    assert.equal(got, expected, `Thất bại ở [${name}]: kỳ vọng ${expected}, thực tế ${got}`);
    rows.push({
      "Trường hợp": name,
      "Đầu vào": input instanceof Date ? (isNaN(input) ? "Invalid Date" : input.toISOString()) : JSON.stringify(input),
      "Kỳ vọng": expected ?? "null",
      "Kết quả": got ?? "null",
      "Trạng thái": "PASS",
    });
  }

  // Kiểm tra phát hiện định dạng lạ (mm/dd) không tự đoán
  assert.equal(detectDateFormatIssue("04/25/2026")?.kind, "mmdd");
  assert.equal(detectDateFormatIssue("12/31/2025")?.kind, "mmdd");
  assert.equal(detectDateFormatIssue("31/02/2026")?.kind, "invalid_calendar");
  assert.equal(detectDateFormatIssue("03/04/2026"), null);
  assert.equal(detectDateFormatIssue(""), null);
  assert.equal(detectDateFormatIssue("Không rõ"), null);

  const mockWarnings = inspectDateColumns(
    [
      { dxCol: "03/04/2026" },
      { dxCol: "04/25/2026" },
      { dxCol: "12/31/2025" },
      { dxCol: "31/02/2026" },
    ],
    { dx: "dxCol" },
  );
  assert.equal(mockWarnings.length, 1);
  assert.equal(mockWarnings[0].mmddCount, 2);
  assert.equal(mockWarnings[0].invalidCount, 1);

  // Kiểm tra nhận diện "Ca phụ"
  assert.equal(isSecondaryCaseValue("Ca phụ"), true);
  assert.equal(isSecondaryCaseValue("  CA   PHỤ  "), true);
  assert.equal(isSecondaryCaseValue("ca phu"), true);
  assert.equal(isSecondaryCaseValue("Ca chính"), false);
  assert.equal(isSecondaryCaseValue(""), false);

  // Kiểm tra dữ liệu mẫu HIV_INFO_DATA_mau.xlsx cho quy tắc lỗi logic #9 (chỉ xét Ngày XN khẳng định)
  const samplePath = path.join(root, "testdata", "HIV_INFO_DATA_mau.xlsx");
  const stat = fs.statSync(samplePath);
  const exportDate = new Date(stat.mtimeMs);
  const wb = XLSX.read(fs.readFileSync(samplePath), { type: "buffer", cellDates: true });
  const sn = wb.SheetNames.includes("DATA") ? "DATA" : wb.SheetNames[0];
  const sampleRows = XLSX.utils.sheet_to_json(wb.Sheets[sn], { defval: "", raw: false });
  const keptRows = sampleRows.filter((r) => !isSecondaryCaseValue(r["Phân loại ca (Ca chính/phụ)"]));
  let flaggedAll = 0;
  let flaggedAlive = 0;
  let updateAfterExport = 0;
  let communeReqAfterExport = 0;
  for (const r of keptRows) {
    const dx = parseViDate(r["Ngày XN khẳng định đầu tiên"]);
    const isAlive = /^(còn sống|alive)$/i.test(String(r["Trạng thái người nhiễm"] || "").trim());
    if (!dx || dx > exportDate) {
      flaggedAll++;
      if (isAlive) flaggedAlive++;
    }
    const upd = parseViDate(r["Ngày cập nhật"]);
    if (upd && upd > exportDate) updateAfterExport++;
    const req = parseViDate(r["Ngày xã yêu cầu cập nhật"]);
    if (req && req > exportDate) communeReqAfterExport++;
  }
  const sampleWarnings = inspectDateColumns(keptRows, {
    dx: "Ngày XN khẳng định đầu tiên",
    arv: "Ngày điều trị ARV lần đầu",
    death: "Ngày tử vong",
    aidsDate: "Ngày chẩn đoán AIDS",
    transferSurveillanceDate: "Ngày chuyển giám sát ca bệnh",
  });
  assert.equal(sampleWarnings.length, 0, "Dữ liệu mẫu không có cảnh báo định dạng mm/dd");
  assert.equal(flaggedAll, 0, "Dữ liệu mẫu có 0 ca bị gắn cờ lỗi ngày XNKĐ");

  console.table(rows);
  console.log("=== KIỂM TRA QUY TẮC LỖI LOGIC #9 TRÊN DỮ LIỆU MẪU ===");
  console.log({
    tongDongSauLoaiCaPhu: keptRows.length,
    ngayXuatFileMtime: toIsoLocal(exportDate),
    caGanCoNgayXNKD_ToanBo: flaggedAll,
    caGanCoNgayXNKD_ConSong: flaggedAlive,
    soDongNgayCapNhatSauNgayXuat_KhongXet: updateAfterExport,
    soDongNgayXaYeuCauSauNgayXuat_KhongXet: communeReqAfterExport,
    canhBaoDinhDangLa: sampleWarnings.length,
  });
  console.log(`PASS: Toàn bộ ${rows.length} trường hợp đọc ngày + kiểm tra định dạng lạ + quy tắc lỗi #9 đạt yêu cầu.`);
}

if (require.main === module) run();
