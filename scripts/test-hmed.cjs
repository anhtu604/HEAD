"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const XLSX = require("../src/vendor/xlsx.js");
const HEADLink = require("../src/modules/linkage/engine.js");
const HEADHmed = require("../src/modules/hmed/hmed.js");

const root = path.resolve(__dirname, "..");
const readWorkbook = (...parts) => XLSX.read(fs.readFileSync(path.join(root, ...parts)), { type: "buffer" });

function fold(v) {
  return String(v ?? "")
    .replace(/[\uFEFF\u200B-\u200D]/g, "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
}

// Independent count of latest endReason directly from raw HMED workbook sheets
function independentEndReasonCount(wb, targetFoldRe) {
  const personRows = XLSX.utils.sheet_to_json(wb.Sheets["THONG_TIN_BENH_NHAN_"], { header: 1, raw: true, defval: "" });
  const epRows = XLSX.utils.sheet_to_json(wb.Sheets["DOT_DIEU_TRI"], { header: 1, raw: true, defval: "" });
  const pHead = personRows[1];
  const eHead = epRows[1];
  const col = (head, name) => head.findIndex((h) => fold(h) === fold(name));

  const pUuid = col(pHead, "Mã UUID của bệnh nhân");
  const pReason = col(pHead, "Lý do kết thúc điều trị");
  const pStart = col(pHead, "Ngày bắt đầu điều trị");
  const pType = col(pHead, "Loại bệnh nhân");

  const eUuid = col(eHead, "Mã UUID của bệnh nhân");
  const eReason = col(eHead, "Lý do kết thúc điều trị");
  const eStart = col(eHead, "Ngày bắt đầu điều trị");
  const eEnd = col(eHead, "Ngày kết thúc điều trị");
  const eVisit = col(eHead, "Ngày khám cuối cùng");
  const eArv = col(eHead, "Ngày bắt đầu ĐT thuốc kháng HIV");
  const eTrans = col(eHead, "Ngày chuyển đến cơ sở hiện tại");

  const d = (v) => HEADLink.normalize.date(v, !!wb.Workbook?.WBProps?.date1904);
  const byUuid = new Map();
  for (let i = 2; i < epRows.length; i++) {
    const r = epRows[i];
    const u = String(r[eUuid] || "").trim().toLowerCase();
    if (!u) continue;
    const item = {
      order: [d(r[eStart]) || d(r[eTrans]) || d(r[eArv]) || d(r[eVisit]) || d(r[eEnd]), d(r[eEnd]) || d(r[eVisit])].join("|"),
      reason: String(r[eReason] || "").trim(),
    };
    if (!byUuid.has(u)) byUuid.set(u, []);
    byUuid.get(u).push(item);
  }

  const uuidCounts = new Map();
  const uuidsWithEp = new Set();
  for (let i = 3; i < personRows.length; i++) {
    const r = personRows[i];
    const u = String(r[pUuid] || "").trim().toLowerCase();
    if (!u) continue;
    uuidCounts.set(u, (uuidCounts.get(u) || 0) + 1);
    if (r[pType] || r[pStart] || r[pReason]) uuidsWithEp.add(u);
  }

  let count = 0;
  for (let i = 3; i < personRows.length; i++) {
    const r = personRows[i];
    const u = String(r[pUuid] || "").trim().toLowerCase();
    if (!u && !r[1]) continue;
    const isEmptyDup = (uuidCounts.get(u) || 0) > 1 && uuidsWithEp.has(u) && !r[pType] && !r[pStart] && !r[pReason];
    const eps = isEmptyDup ? [] : byUuid.get(u) || [];
    const latest = eps.slice().sort((a, b) => a.order.localeCompare(b.order)).at(-1);
    const reason = latest ? latest.reason : String(r[pReason] || "").trim();
    if (targetFoldRe.test(fold(reason))) count++;
  }
  return count;
}

// 1. Test on real de-identified Tiền Giang HMED file
const realWb = readWorkbook("testdata", "HMED_xoa_dinh_danh.xlsx");
const parsedReal = HEADHmed.parseHmedFiles([realWb], {
  xlsx: XLSX,
  link: HEADLink,
  fileNames: ["HMED_xoa_dinh_danh.xlsx"],
});
const prepReal = HEADHmed.prepareRecords(parsedReal.patients, parsedReal.meta.maxVisitDate, { link: HEADLink });
const reportReal = HEADHmed.computeReport(prepReal, {});
const baseline = HEADLink.analyzeHmed(parsedReal.patients);

console.log("=== KẾT QUẢ PHÂN TÍCH HMED (testdata/HMED_xoa_dinh_danh.xlsx) ===");
console.log("Ngày chốt:", reportReal.cutoffDate);
console.log("KPI tổng hợp:", {
  tongBN: reportReal.kpi.total,
  uuidDuyNhat: reportReal.kpi.uniqueUuids,
  dangDieuTriTaiCho: reportReal.kpi.active,
  chuyenDenDangDT: reportReal.kpi.transferredIn,
  tongDangQuanLy: reportReal.kpi.managed,
  chuyenDi: reportReal.kpi.transferredOut,
  boTriMatDau: reportReal.kpi.lost,
  boTriLyDoKT: reportReal.kpi.lostByReason,
  boTriQuaHen90: reportReal.kpi.lostByOverdue,
  thieuNgayKham: reportReal.kpi.missingVisit,
  tuVong: reportReal.kpi.deaths,
  chuaCoDotDT: reportReal.kpi.noEpisode,
  moiDieuTriTrongKy: reportReal.kpi.newInPeriod,
  kyMoiDT: reportReal.kpi.newPeriodLabel,
  tlvr12m: `${reportReal.kpi.vl12mCount}/${reportReal.kpi.managed} (${(reportReal.kpi.vl12mPct * 100).toFixed(1)}%)`,
  ucCheTlvr: `${reportReal.kpi.vlSuppressedCount}/${reportReal.kpi.vlInterpretableCount} (${(reportReal.kpi.vlSuppressedPct * 100).toFixed(1)}%)`,
});
console.log("Cơ cấu 7 trạng thái:", reportReal.status6);
console.log("Quá hạn tái khám:", reportReal.overdue);
console.log("Giữ chân tổng hợp:", {
  m6: `${reportReal.retention.overall.m6.retained}/${reportReal.retention.overall.m6.retained + reportReal.retention.overall.m6.discontinued} (${(reportReal.retention.overall.m6.rate * 100).toFixed(1)}%, chưa XĐ: ${reportReal.retention.overall.m6.unknown})`,
  m12: `${reportReal.retention.overall.m12.retained}/${reportReal.retention.overall.m12.retained + reportReal.retention.overall.m12.discontinued} (${(reportReal.retention.overall.m12.rate * 100).toFixed(1)}%, chưa XĐ: ${reportReal.retention.overall.m12.unknown})`,
  m24: `${reportReal.retention.overall.m24.retained}/${reportReal.retention.overall.m24.retained + reportReal.retention.overall.m24.discontinued} (${(reportReal.retention.overall.m24.rate * 100).toFixed(1)}%, chưa XĐ: ${reportReal.retention.overall.m24.unknown})`,
});
console.log("Địa bàn đang QL:", {
  tinhCoSo: reportReal.jurisdiction.localProvinceLabel,
  trongTinh: reportReal.jurisdiction.inProvince,
  ngoaiTinh: reportReal.jurisdiction.outProvince,
  khongRoTinh: reportReal.jurisdiction.unknownProvince,
});
console.log("Chất lượng dữ liệu:", {
  thieuNamSinh: reportReal.quality.missingBirthYear,
  thieuDCThuongTru: reportReal.quality.missingPermanentAddress,
  thieuDCTamTru: reportReal.quality.missingCurrentAddress,
  thieuDoiTuong: reportReal.quality.missingRisk,
  henNhoHonKham: reportReal.quality.appointmentBeforeVisit,
  coNgayKTThieuLyDo: reportReal.quality.endDateNoReason,
  cmnd9: reportReal.quality.cmnd9,
  cccdSaiCauTruc: reportReal.quality.cccdInvalidTotal,
});

// Core assertions on real dataset
assert.equal(reportReal.kpi.total, 4337, "Tổng hồ sơ HMED thật phải = 4.337 (4.330 UUID duy nhất + 7 dòng lặp giữ nguyên theo HEADLink.parseHmed)");
assert.equal(reportReal.kpi.uniqueUuids, 4330, "Số UUID duy nhất phải = 4.330");

const sumStatus6 = HEADHmed.STATUS6_ORDER.reduce((acc, st) => acc + reportReal.status6[st], 0);
assert.equal(sumStatus6, 4337, "Tổng 6 trạng thái loại trừ lẫn nhau phải = 4.337");
assert.equal(reportReal.kpi.active, baseline.kpi.active, "Đang điều trị phải khớp HEADLink active (2.227)");
assert.equal(reportReal.kpi.transferredIn, baseline.kpi.transferredIn, "Chuyển đến phải khớp HEADLink transferredIn (442)");
assert.equal(reportReal.kpi.managed, baseline.kpi.active + baseline.kpi.transferredIn, "Tổng đang quản lý = Đang ĐT + Chuyển đến (2.669)");

// Also verify deduplicated mergeHmed output (as produced by Codex's source loader)
if (typeof HEADLink.mergeHmed === "function") {
  const merged = HEADLink.mergeHmed([HEADLink.parseHmed(realWb, { xlsx: XLSX })]);
  const prepMerged = HEADHmed.prepareRecords(merged.patients, merged.meta.maxVisitDate, { link: HEADLink });
  const repMerged = HEADHmed.computeReport(prepMerged, {});
  const sumMerged = HEADHmed.STATUS6_ORDER.reduce((acc, st) => acc + repMerged.status6[st], 0);
  assert.equal(repMerged.kpi.total, 4337 - merged.meta.duplicateRows, "Sau mergeHmed khử dòng lặp UUID/Mã BA phải khớp 4.337 - duplicateRows");
  assert.equal(sumMerged, repMerged.kpi.total, "Tổng 6 trạng thái sau khử trùng phải bằng tổng BN sau mergeHmed");
  console.log("Kiểm tra sau mergeHmed (khử " + merged.meta.duplicateRows + " dòng lặp UUID/Mã BA): PASS", { total: repMerged.kpi.total, status6: repMerged.status6 });
}
assert.equal(reportReal.kpi.transferredOut, baseline.kpi.transferredOut);
assert.equal(reportReal.kpi.lost, baseline.kpi.lost);
assert.equal(reportReal.kpi.missingVisit, baseline.kpi.missingVisit);
assert.equal(reportReal.kpi.deaths, baseline.kpi.deaths);
assert.equal(reportReal.kpi.noEpisode, baseline.kpi.noEpisode);

// Unit test riêng cho trạng thái "Thiếu ngày khám" (không tính đang điều trị, không tính mất dấu)
const mvPatients = [
  { idx: 0, hasEpisode: true, patientType: "Bệnh nhân mới", arvDate: "2024-01-01", lastVisitDate: "", nextVisitDate: "", endReason: "" },
  { idx: 1, hasEpisode: true, patientType: "Bệnh nhân chuyển tuyến", arvDate: "2024-01-01", lastVisitDate: "", nextVisitDate: "", endReason: "" },
  { idx: 2, hasEpisode: true, patientType: "Bệnh nhân mới", arvDate: "2024-01-01", lastVisitDate: "", nextVisitDate: "", endReason: "Tử vong" },
  { idx: 3, hasEpisode: true, patientType: "Bệnh nhân mới", arvDate: "2024-01-01", lastVisitDate: "", nextVisitDate: "", endReason: "Chuyển đi" },
  { idx: 4, hasEpisode: true, patientType: "Bệnh nhân mới", arvDate: "2024-01-01", lastVisitDate: "", nextVisitDate: "", endReason: "Bỏ trị" },
  { idx: 5, hasEpisode: false, patientType: "", arvDate: "", lastVisitDate: "", nextVisitDate: "", endReason: "" },
];
const mvRep = HEADHmed.computeReport(HEADHmed.prepareRecords(mvPatients, "2024-07-01", { link: HEADLink }), {});
assert.equal(mvRep.kpi.missingVisit, 2, "Phải tách đúng 2 hồ sơ Thiếu ngày khám (gồm cả chuyển tuyến thiếu ngày)");
assert.equal(mvRep.kpi.managed, 0, "Thiếu ngày khám không được tính là đang điều trị");
assert.equal(mvRep.kpi.lost, 1, "Chỉ ca có lý do Bỏ trị là mất dấu; Thiếu ngày khám không tính là mất dấu");
assert.equal(mvRep.kpi.deaths, 1);
assert.equal(mvRep.kpi.transferredOut, 1);
assert.equal(mvRep.kpi.noEpisode, 1);

const historicalPatients = [
  { ...mvPatients[3], maxVisitDate: "2025-06-30", lastVisitDate: "2024-06-01",
    endReason: "Chuyển đi", vl: "50", vlDate: "",
    viralLoads: [{ date: "2024-05-01", result: "2000" }, { date: "2025-06-30", result: "50" }] },
  { ...mvPatients[0], arvDate: "2025-01-01", lastVisitDate: "2025-06-30" },
  { ...mvPatients[1], vl: "0", lastVisitDate: "2024-05-01", endDate: "2024-06-30", endReason: "Ngừng điều trị" },
];
const historicalPrep = HEADHmed.prepareRecords(historicalPatients, "2024-06-30", { link: HEADLink });
const historicalReport = HEADHmed.computeReport(historicalPrep, {});
assert.equal(historicalReport.kpi.total, 2, "Loại ca bắt đầu sau mốc khỏi tổng");
assert.equal(historicalReport.kpi.arvUnknown, 1, "Kết thúc không ngày cần xác minh tại mốc lịch sử");
assert.equal(historicalReport.kpi.stopped, 1, "Ngày kết thúc đúng mốc được tính đã ngừng");
assert.equal(historicalPrep.items[0].vl.date, "2024-05-01");
assert.equal(historicalPrep.items[0].vl.suppressed, false);
assert.equal(historicalPrep.items[1].vl.hasTest, false, "TLVR thiếu ngày bị loại");
const dataDay = HEADHmed.computeReport(HEADHmed.prepareRecords(historicalPatients, "2025-06-30", { link: HEADLink }), {});
assert.equal(dataDay.kpi.transferredOut, 1, "Ngày chốt dữ liệu dùng lý do kết thúc gốc");
assert.equal(dataDay.kpi.arvUnknown, 0);

console.log("Kiểm tra trạng thái 'Thiếu ngày khám': PASS", mvRep.status6);
assert.equal(reportReal.kpi.lostByReason + reportReal.kpi.lostByOverdue, reportReal.kpi.lost);
assert.equal(reportReal.kpi.lostByOverdue, reportReal.overdue.gt90);
assert.equal(reportReal.tb.screened, baseline.tuberculosis.screened);
assert.equal(reportReal.tb.treated, baseline.tuberculosis.treated);
assert.deepEqual(reportReal.retention.overall.m6, baseline.retention.months6);
assert.deepEqual(reportReal.retention.overall.m12, baseline.retention.months12);
assert.ok(reportReal.retention.overall.m24.eligible > 0, "Phải tính được giữ chân 24 tháng");
assert.equal(reportReal.jurisdiction.inProvince, 2511, "Số đang quản lý trong tỉnh loại đợt có ngày kết thúc thiếu lý do");

// Independent direct verification from raw workbook
const directDeaths = independentEndReasonCount(realWb, /tu vong|da chet/);
const directTransOut = independentEndReasonCount(realWb, /chuyen di/);
const directLostReason = independentEndReasonCount(realWb, /bo tri|mat dau/);
assert.equal(reportReal.kpi.deaths, directDeaths, "So độc lập Tử vong trực tiếp từ workbook");
assert.equal(reportReal.kpi.transferredOut, directTransOut, "So độc lập Chuyển đi trực tiếp từ workbook");
assert.equal(reportReal.kpi.lostByReason, directLostReason, "So độc lập Bỏ trị/Mất dấu có lý do KT trực tiếp từ workbook");
console.log("Đối chiếu độc lập từ file gốc: PASS", { directDeaths, directTransOut, directLostReason });

// Verify aggregate Excel sheet generator has no PII/caseCode
const sheets = HEADHmed.buildExcelSheetsData(reportReal, { sources: ["HMED_xoa_dinh_danh.xlsx"] });
assert.equal(sheets.length, 8);
const sampleCaseCode = parsedReal.patients[0].caseCode;
const serialized = JSON.stringify(sheets);
assert.ok(!sampleCaseCode || !serialized.includes(sampleCaseCode), "File Excel tổng hợp tuyệt đối không chứa Mã bệnh án");

// 2. Test on synthetic HMED file (verifies CMND9 & invalid CCCD via HEADLink.validateIdOpc)
const synthWb = readWorkbook("testdata", "synth", "HMED_synth.xlsx");
const parsedSynth = HEADHmed.parseHmedFiles([synthWb], { xlsx: XLSX, link: HEADLink, fileNames: ["HMED_synth.xlsx"] });
const prepSynth = HEADHmed.prepareRecords(parsedSynth.patients, "2024-07-01", { link: HEADLink });
const reportSynth = HEADHmed.computeReport(prepSynth, {});
const sumSynth = HEADHmed.STATUS6_ORDER.reduce((acc, st) => acc + reportSynth.status6[st], 0);
assert.equal(sumSynth, reportSynth.kpi.total);
assert.equal(reportSynth.quality.cmnd9, 3, "HMED_synth phải phát hiện đúng 3 CMND 9 số");
assert.equal(reportSynth.quality.cccdErrors, 1, "HMED_synth phải phát hiện đúng 1 CCCD 12 số sai cấu trúc");
console.log("Kiểm tra HMED_synth (CMND9/CCCD): PASS", {
  total: reportSynth.kpi.total,
  cmnd9: reportSynth.quality.cmnd9,
  cccdErrors: reportSynth.quality.cccdErrors,
});

// 3. Performance benchmark on 20,000 patients
const big = [];
while (big.length < 20000) {
  for (const p of parsedReal.patients) {
    big.push(p);
    if (big.length >= 20000) break;
  }
}
const t0 = Date.now();
const prepBig = HEADHmed.prepareRecords(big, parsedReal.meta.maxVisitDate, { link: HEADLink });
const t1 = Date.now();
const repBig = HEADHmed.computeReport(prepBig, {});
const t2 = Date.now();
const repFiltered = HEADHmed.computeReport(prepBig, { sexes: new Set(["Nam"]), arvFrom: "2022-01-01", arvTo: "2026-10-30" });
const t3 = Date.now();
assert.equal(repBig.kpi.total, 20000);
assert.ok(repFiltered.kpi.total > 0 && repFiltered.kpi.total < 20000);
console.log("Hiệu năng 20.000 BN:", {
  prepareMs: t1 - t0,
  computeAllMs: t2 - t1,
  computeFilteredMs: t3 - t2,
});
assert.ok(t2 - t0 < 2000, "Xử lý 20.000 BN phải nhanh (< 2000ms)");

console.log("ALL HMED TESTS PASSED.");
