"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const XLSX = require("../src/vendor/xlsx.js");
const HEADLink = require("../src/modules/linkage/engine.js");
const HEADHmed = require("../src/modules/hmed/hmed.js");

const root = path.resolve(__dirname, "..");
const splitDir = path.join(root, "testdata", "hmed_split");

if (!fs.existsSync(path.join(splitDir, "expected.json"))) {
  require("./make-hmed-split.cjs").generate();
}

const expected = JSON.parse(fs.readFileSync(path.join(splitDir, "expected.json"), "utf8"));
const readBook = (fullPath) => XLSX.read(fs.readFileSync(fullPath), { type: "buffer" });
const readSplit = (name) => readBook(path.join(splitDir, name));

function stripDynamic(report) {
  const { insights, ...rest } = report;
  return rest;
}

// ------------------------------------------------------------------
// 1. Set (a): 3 disjoint files => EVERY KPI and HMED table IDENTICAL to original
// ------------------------------------------------------------------
const origWb = readBook(path.join(root, expected.sourceFile));
const parsedOrig = HEADHmed.parseHmedFiles([origWb], {
  xlsx: XLSX,
  link: HEADLink,
  fileNames: ["HMED_synth.xlsx"],
});
const repOrig = HEADHmed.computeReport(
  HEADHmed.prepareRecords(parsedOrig.patients, parsedOrig.meta.maxVisitDate, { link: HEADLink }),
  {},
);

const wbsA = expected.setA.files.map(readSplit);
const parsedA = HEADHmed.parseHmedFiles(wbsA, {
  xlsx: XLSX,
  link: HEADLink,
  fileNames: expected.setA.files,
});
const repA = HEADHmed.computeReport(
  HEADHmed.prepareRecords(parsedA.patients, parsedA.meta.maxVisitDate, { link: HEADLink }),
  {},
);

assert.equal(parsedA.patients.length, expected.setA.mergedTotal);
assert.equal(parsedA.meta.fileCount, 3);
assert.equal(parsedA.meta.mergedPatientsCount, 0);
assert.equal(parsedA.meta.suspectedDuplicates, 0);
assert.equal(parsedA.meta.maxVisitDate, parsedOrig.meta.maxVisitDate);
assert.equal(parsedA.meta.dateSpreadWarning, false);
assert.deepEqual(stripDynamic(repA), stripDynamic(repOrig), "Nạp gộp (a) phải cho mọi KPI và bảng HMED giống hệt file gốc");
assert.ok(
  parsedA.patients.every((p) => Array.isArray(p.sourceFile) && p.sourceFile.length === 1 && expected.setA.files.includes(p.sourceFile[0])),
  "Mỗi bệnh nhân trong (a) phải có sourceFile là mảng 1 tên file",
);

// Also verify via HEADLink.mergeHmed directly (the path used by Tab Ghép nối / Worker)
const mergedLinkA = HEADLink.mergeHmed(
  expected.setA.files.map((name, i) => HEADLink.parseHmed(wbsA[i], { xlsx: XLSX, fileName: name })),
);
const mergedLinkOrig = HEADLink.mergeHmed([HEADLink.parseHmed(origWb, { xlsx: XLSX, fileName: "HMED_synth.xlsx" })]);
assert.equal(mergedLinkA.patients.length, mergedLinkOrig.patients.length);
assert.equal(mergedLinkA.meta.mergedPatientsCount, 0);
assert.deepEqual(
  HEADLink.analyzeHmed(mergedLinkA.patients, "2024-07-01"),
  HEADLink.analyzeHmed(mergedLinkOrig.patients, "2024-07-01"),
  "analyzeHmed của (a) phải khớp hệt file gốc",
);
console.log("PASS 1: Set (a) 3 file không giao nhau khớp 100% KPI & bảng với file gốc (937 BN).");

// ------------------------------------------------------------------
// 2. Set (b): 20 exact duplicate patients across 2 files => gộp đúng 20
// ------------------------------------------------------------------
const wbsB = expected.setB.files.map(readSplit);
const parsedB = HEADHmed.parseHmedFiles(wbsB, {
  xlsx: XLSX,
  link: HEADLink,
  fileNames: expected.setB.files,
});
const repB = HEADHmed.computeReport(
  HEADHmed.prepareRecords(parsedB.patients, parsedB.meta.maxVisitDate, { link: HEADLink }),
  {},
);

assert.equal(parsedB.patients.length, expected.setB.mergedTotal);
assert.equal(parsedB.meta.mergedPatientsCount, 20, "Set (b) phải gộp đúng 20 bệnh nhân trùng");
assert.equal(parsedB.meta.suspectedDuplicates, 0);
assert.deepEqual(stripDynamic(repB), stripDynamic(repOrig), "Set (b) sau gộp 20 trùng phải khớp hệt KPI và bảng với file gốc");
const dupUuidSet = new Set(expected.setB.duplicateUuids);
const mergedDuplicatedPatients = parsedB.patients.filter((p) => dupUuidSet.has(p.uuid));
assert.equal(mergedDuplicatedPatients.length, 20);
assert.ok(
  mergedDuplicatedPatients.every(
    (p) => Array.isArray(p.sourceFile) && p.sourceFile.length === 2 && p.sourceFile[0] === "b_part1.xlsx" && p.sourceFile[1] === "b_part2.xlsx",
  ),
  "20 bệnh nhân trùng phải có sourceFile chứa đủ cả 2 tên file",
);
console.log("PASS 2: Set (b) gộp đúng 20 bệnh nhân trùng hệt, KPI & bảng khớp 100%, sourceFile đủ 2 tệp.");

// ------------------------------------------------------------------
// 3. Set (c): 10 OPC transfers across 2 old provinces => gộp đúng 10, không ai tính "Chuyển đi"
// ------------------------------------------------------------------
const wbsC = expected.setC.files.map(readSplit);
const parsedC1Only = HEADLink.parseHmed(wbsC[0], { xlsx: XLSX, fileName: expected.setC.files[0] });
const parsedC2Only = HEADLink.parseHmed(wbsC[1], { xlsx: XLSX, fileName: expected.setC.files[1] });
assert.equal(parsedC1Only.patients.length, 100);
assert.equal(parsedC2Only.patients.length, 110);

const mergedC = HEADLink.mergeHmed([parsedC1Only, parsedC2Only]);
assert.equal(mergedC.patients.length, 200, "100 + 110 - 10 chuyển OPC = 200 BN duy nhất");
assert.equal(mergedC.meta.mergedPatientsCount, 10, "Set (c) phải gộp đúng 10 bệnh nhân chuyển OPC");
assert.equal(mergedC.meta.transferMergedCount, 10, "Set (c) phải ghi nhận 10 ca nối chuyển OPC");
assert.deepEqual(mergedC.meta.transferMergedByKey, expected.setC.transferMergedByKey);
assert.equal(mergedC.meta.suspectedDuplicates, 0);

const transferCccds = new Set(expected.setC.transfers.map((t) => t.cccd));
const mergedTransfers = mergedC.patients.filter((p) => transferCccds.has(p.cccd));
assert.equal(mergedTransfers.length, 10, "Phải còn đúng 10 bệnh nhân chuyển OPC sau gộp");
for (const pt of mergedTransfers) {
  assert.deepEqual(pt.sourceFile, ["c_tinh_cu1.xlsx", "c_tinh_cu2.xlsx"]);
  assert.equal(pt.facility, "OPC Quận 1", "Phải lấy cơ sở của đợt điều trị mới nhất");
  assert.equal(pt.province, "TP. Hồ Chí Minh", "Phải lấy tỉnh của đợt điều trị mới nhất");
  assert.deepEqual(pt.visitDates, ["2024-01-05", "2024-03-01", "2024-03-20", "2024-05-01"], "Phải gộp đủ 4 lần khám từ cả 2 file");
  const stMay = HEADLink.classifyHmed(pt, "2024-05-01");
  const stJul = HEADLink.classifyHmed(pt, "2024-07-01");
  assert.equal(stMay, "Chuyển đến", "Tại 2024-05-01 phải xếp Chuyển đến (đang quản lý), không phải Chuyển đi");
  assert.equal(stJul, "Chuyển đến", "Tại 2024-07-01 phải xếp Chuyển đến (đang quản lý), không phải Chuyển đi");
  assert.notEqual(stMay, "Chuyển đi");
  assert.notEqual(stJul, "Chuyển đi");
  // Historical cutoff before transfer: still active at OPC 1
  const stFeb = HEADLink.classifyHmed(pt, "2024-02-01");
  assert.equal(stFeb, "Đang điều trị", "Trước ngày chuyển (2024-02-01) vẫn đang điều trị ở đợt cũ");
}

// Verify same-day transfer tie-breaker with NEW UUID + CCCD (HMED creates new UUID when transferring OPC)
const sameDayOut = {
  uuid: "same-day-u1", caseCode: "A01", facility: "OPC A", province: "Bình Dương",
  name: "Nguyễn Văn Cùng Ngày", sex: "Nam", birthYear: 1990, id: "079090001122", cccd: "079090001122",
  hasEpisode: true, patientType: "Bệnh nhân mới", firstArvDate: "2022-01-01", arvDate: "2022-01-01",
  endDate: "2024-05-10", endReason: "Chuyển đi", lastVisitDate: "2024-05-10", nextVisitDate: "2024-06-10",
  episodeHistory: [{ startDate: "2022-01-01", endDate: "2024-05-10", endReason: "Chuyển đi", lastVisitDate: "2024-05-10", facility: "OPC A" }],
  visits: [{ date: "2024-05-10", nextDate: "2024-06-10" }], visitDates: ["2024-05-10"], viralLoads: [],
};
const sameDayIn = {
  uuid: "same-day-u2-new", caseCode: "B01", facility: "OPC B", province: "TP. Hồ Chí Minh",
  name: "Nguyễn Văn Cùng Ngày", sex: "Nam", birthYear: 1990, id: "079090001122", cccd: "079090001122",
  hasEpisode: true, patientType: "Bệnh nhân chuyển tuyến", firstArvDate: "2022-01-01", arvDate: "2024-05-10", transferFromDate: "2024-05-10",
  endDate: "", endReason: "", lastVisitDate: "2024-05-10", nextVisitDate: "2024-07-10",
  episodeHistory: [{ startDate: "2024-05-10", transferFromDate: "2024-05-10", firstArvDate: "2022-01-01", endDate: "", endReason: "", lastVisitDate: "2024-05-10", patientType: "Bệnh nhân chuyển tuyến", facility: "OPC B" }],
  visits: [{ date: "2024-05-10", nextDate: "2024-07-10" }], visitDates: ["2024-05-10"], viralLoads: [],
};
const sameDayMerged = HEADLink.mergeHmed([
  { fileName: "f1.xlsx", patients: [sameDayOut], meta: { facilities: ["OPC A"], provinces: ["Bình Dương"], maxVisitDate: "2024-05-10", sheetsFound: [] } },
  { fileName: "f2.xlsx", patients: [sameDayIn], meta: { facilities: ["OPC B"], provinces: ["TP. Hồ Chí Minh"], maxVisitDate: "2024-05-10", sheetsFound: [] } },
]);
assert.equal(sameDayMerged.patients.length, 1);
assert.equal(sameDayMerged.meta.transferMergedCount, 1);
assert.equal(sameDayMerged.meta.transferMergedByKey.cccd, 1);
assert.equal(HEADLink.classifyHmed(sameDayMerged.patients[0], "2024-05-10"), "Chuyển đến");

// Verify UUID only merges within the SAME OPC (same UUID across different OPCs with no transfer key does NOT merge)
const sameUuidDiffOpc = HEADLink.mergeHmed([
  { fileName: "u1.xlsx", patients: [{ uuid: "shared-uuid-only", caseCode: "A1", facility: "OPC A", name: "BN A", sex: "Nam", birthYear: 1990, hasEpisode: true, arvDate: "2022-01-01", endDate: "2024-03-01", endReason: "Chuyển đi", lastVisitDate: "2024-03-01" }], meta: { facilities: ["OPC A"], provinces: [], maxVisitDate: "2024-03-01", sheetsFound: [] } },
  { fileName: "u2.xlsx", patients: [{ uuid: "shared-uuid-only", caseCode: "B1", facility: "OPC B", name: "BN B", sex: "Nam", birthYear: 1990, hasEpisode: true, arvDate: "2024-03-10", transferFromDate: "2024-03-10", lastVisitDate: "2024-05-01" }], meta: { facilities: ["OPC B"], provinces: [], maxVisitDate: "2024-05-01", sheetsFound: [] } },
]);
assert.equal(sameUuidDiffOpc.patients.length, 2, "Cùng UUID nhưng khác cơ sở OPC và không có khóa chuyển thì KHÔNG được gộp");

const sameUuidSameOpc = HEADLink.mergeHmed([
  { fileName: "u1.xlsx", patients: [{ uuid: "shared-uuid-same-opc", caseCode: "A1", facility: "OPC A", name: "BN A", sex: "Nam", birthYear: 1990, hasEpisode: true, arvDate: "2022-01-01", lastVisitDate: "2024-03-01" }], meta: { facilities: ["OPC A"], provinces: [], maxVisitDate: "2024-03-01", sheetsFound: [] } },
  { fileName: "u2.xlsx", patients: [{ uuid: "shared-uuid-same-opc", caseCode: "A1", facility: "OPC A", name: "BN A", sex: "Nam", birthYear: 1990, hasEpisode: true, arvDate: "2022-01-01", lastVisitDate: "2024-05-01" }], meta: { facilities: ["OPC A"], provinces: [], maxVisitDate: "2024-05-01", sheetsFound: [] } },
]);
assert.equal(sameUuidSameOpc.patients.length, 1, "Cùng UUID trong cùng một OPC vẫn phải gộp");
assert.equal(sameUuidSameOpc.meta.transferMergedCount, 0, "Gộp cùng OPC không tính là nối ca chuyển OPC");
console.log("PASS 3: Set (c) gộp đúng 10 ca chuyển OPC mang UUID mới qua CCCD, tình trạng theo đợt mới nhất, 0 ca Chuyển đi; UUID chỉ gộp cùng OPC.");

// ------------------------------------------------------------------
// 4. Remove one file => exact match with loading only remaining files (without re-reading)
// ------------------------------------------------------------------
const cachedParsedA = expected.setA.files.map((name, i) => HEADLink.parseHmed(wbsA[i], { xlsx: XLSX, fileName: name }));
const afterRemoveMiddle = HEADLink.mergeHmed([cachedParsedA[0], cachedParsedA[2]]);
const directTwoFiles = HEADHmed.parseHmedFiles([wbsA[0], wbsA[2]], {
  xlsx: XLSX,
  link: HEADLink,
  fileNames: [expected.setA.files[0], expected.setA.files[2]],
});
const repAfterRemove = HEADHmed.computeReport(
  HEADHmed.prepareRecords(afterRemoveMiddle.patients, afterRemoveMiddle.meta.maxVisitDate, { link: HEADLink }),
  {},
);
const repDirectTwo = HEADHmed.computeReport(
  HEADHmed.prepareRecords(directTwoFiles.patients, directTwoFiles.meta.maxVisitDate, { link: HEADLink }),
  {},
);
assert.equal(afterRemoveMiddle.patients.length, expected.setA.counts[0] + expected.setA.counts[2]);
assert.deepEqual(stripDynamic(repAfterRemove), stripDynamic(repDirectTwo), "Gỡ 1 file phải cho số liệu bằng đúng nạp 2 file còn lại");
console.log("PASS 4: Gỡ 1 file tính lại ngay từ cache, khớp 100% với nạp riêng các file còn lại.");

// ------------------------------------------------------------------
// 5. Invalid structure file rejected individually; valid files still load
// ------------------------------------------------------------------
const badMissingSheet = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(badMissingSheet, XLSX.utils.aoa_to_sheet([["STT", "Ghi chú"], [1, "Không phải HMED"]]), "Sheet1");
assert.throws(
  () => HEADLink.parseHmed(badMissingSheet, { xlsx: XLSX, fileName: "bad_sheet.xlsx" }),
  /THONG_TIN_BENH_NHAN_/,
);

const badMissingCol = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(
  badMissingCol,
  XLSX.utils.aoa_to_sheet([["Tiêu đề"], ["STT", "Họ tên", "Giới tính"], [1, "Nguyễn Văn A", "Nam"]]),
  "THONG_TIN_BENH_NHAN_",
);
assert.throws(
  () => HEADLink.parseHmed(badMissingCol, { xlsx: XLSX, fileName: "bad_col.xlsx" }),
  /Mã bệnh án/,
);

const badEpCol = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(
  badEpCol,
  XLSX.utils.aoa_to_sheet([["Tiêu đề"], ["STT", "Họ tên", "Mã bệnh án", "Mã UUID"], [1, "Nguyễn Văn A", "OPC1", "u1"]]),
  "THONG_TIN_BENH_NHAN_",
);
XLSX.utils.book_append_sheet(
  badEpCol,
  XLSX.utils.aoa_to_sheet([["Tiêu đề"], ["Mã UUID", "Ghi chú"], ["u1", "thiếu ngày bắt đầu"]]),
  "DOT_DIEU_TRI",
);
assert.throws(
  () => HEADLink.parseHmed(badEpCol, { xlsx: XLSX, fileName: "bad_ep.xlsx" }),
  /DOT_DIEU_TRI.*Ngày bắt đầu điều trị/,
);

// Simulate multi-file batch with 1 invalid + 2 valid files
function simulateBatchLoad(existing, incomingFiles) {
  const seenNS = new Set(existing.map((e) => e.name + "\0" + e.size));
  const seenHash = new Set(existing.map((e) => e.hash));
  const accepted = [];
  const skipped = [];
  const rejected = [];
  for (const f of incomingFiles) {
    const ns = f.name + "\0" + f.bytes.byteLength;
    const hash = HEADLink.sha256Hex(f.bytes);
    if (seenNS.has(ns) || seenHash.has(hash)) {
      skipped.push({ name: f.name });
      continue;
    }
    try {
      const wb = XLSX.read(f.bytes, { type: "buffer" });
      const parsed = HEADLink.parseHmed(wb, { xlsx: XLSX, fileName: f.name });
      accepted.push({ name: f.name, size: f.bytes.byteLength, hash, parsed });
      seenNS.add(ns);
      seenHash.add(hash);
    } catch (err) {
      rejected.push({ name: f.name, reason: err.message });
    }
  }
  return { list: existing.concat(accepted), accepted, skipped, rejected };
}

const bytesA1 = fs.readFileSync(path.join(splitDir, "a_part1.xlsx"));
const bytesA2 = fs.readFileSync(path.join(splitDir, "a_part2.xlsx"));
const bytesBad = XLSX.write(badMissingCol, { type: "buffer", bookType: "xlsx" });

const batch1 = simulateBatchLoad([], [
  { name: "a_part1.xlsx", bytes: bytesA1 },
  { name: "bad_col.xlsx", bytes: bytesBad },
  { name: "a_part2.xlsx", bytes: bytesA2 },
]);
assert.equal(batch1.accepted.length, 2, "2 file hợp lệ vẫn phải nạp bình thường");
assert.equal(batch1.rejected.length, 1, "1 file sai cấu trúc phải bị từ chối riêng");
assert.equal(batch1.rejected[0].name, "bad_col.xlsx");
assert.match(batch1.rejected[0].reason, /Mã bệnh án/);
console.log("PASS 5: File sai cấu trúc (thiếu sheet/cột) bị từ chối riêng và nêu rõ thiếu gì; file hợp lệ vẫn nạp.");

// ------------------------------------------------------------------
// 6. Duplicate file re-upload skipped (same name+size OR renamed same hash)
// ------------------------------------------------------------------
const batch2 = simulateBatchLoad(batch1.list, [
  { name: "a_part1.xlsx", bytes: bytesA1 },
  { name: "a_part1_copy_renamed.xlsx", bytes: Buffer.from(bytesA1) },
]);
assert.equal(batch2.accepted.length, 0);
assert.equal(batch2.skipped.length, 2, "File trùng tên+kích thước và file đổi tên nhưng cùng nội dung SHA-256 đều phải bị bỏ qua");
console.log("PASS 6: Nạp lại file trùng (trùng tên+size và trùng mã băm SHA-256) bị bỏ qua đúng.");

// ------------------------------------------------------------------
// 7. Suspected cross-file duplicates (ambiguous => NOT merged, counted as L)
// ------------------------------------------------------------------
const suspFile1 = {
  fileName: "susp1.xlsx",
  meta: { facilities: ["OPC 1"], provinces: ["Tỉnh A"], maxVisitDate: "2024-05-01", sheetsFound: [] },
  patients: [
    // Pair 1: same CMND 9 số across 2 files (different UUID & facility) -> suspected, NOT auto-merged
    { uuid: "u-s1", caseCode: "C1", facility: "OPC 1", province: "Tỉnh A", name: "Nguyễn Văn Mơ Hồ", sex: "Nam", birthYear: 1985, id: "123456789", cmnd: "123456789", idCheck: { kind: "CMND9", flags: [] }, hasEpisode: true, arvDate: "2023-01-01", lastVisitDate: "2024-05-01" },
    // Pair 2: same Name + BirthYear + Sex + dxDate across 2 files (no ID) -> suspected, NOT auto-merged
    { uuid: "u-s2", caseCode: "C2", facility: "OPC 1", province: "Tỉnh A", name: "Trần Thị Nghi Trùng", sex: "Nữ", birthYear: 1990, id: "", idCheck: { kind: "EMPTY", flags: [] }, dxDate: "2021-06-15", hasEpisode: true, arvDate: "2021-07-01", lastVisitDate: "2024-05-01" },
  ],
};
const suspFile2 = {
  fileName: "susp2.xlsx",
  meta: { facilities: ["OPC 2"], provinces: ["Tỉnh B"], maxVisitDate: "2024-05-01", sheetsFound: [] },
  patients: [
    { uuid: "u-s3", caseCode: "D1", facility: "OPC 2", province: "Tỉnh B", name: "NGUYEN VAN MO HO", sex: "Nam", birthYear: 1985, id: "123456789", cmnd: "123456789", idCheck: { kind: "CMND9", flags: [] }, hasEpisode: true, arvDate: "2023-02-01", lastVisitDate: "2024-05-01" },
    { uuid: "u-s4", caseCode: "D2", facility: "OPC 2", province: "Tỉnh B", name: "tran thi nghi trung", sex: "Nữ", birthYear: 1990, id: "", idCheck: { kind: "EMPTY", flags: [] }, dxDate: "2021-06-15", hasEpisode: true, arvDate: "2021-08-01", lastVisitDate: "2024-05-01" },
  ],
};
const mergedSusp = HEADLink.mergeHmed([suspFile1, suspFile2]);
assert.equal(mergedSusp.patients.length, 4, "Khớp mơ hồ / chồng lấn tuyệt đối không tự động gộp");
assert.equal(mergedSusp.meta.mergedPatientsCount, 0);
assert.equal(mergedSusp.meta.transferMergedCount, 0);
assert.equal(mergedSusp.meta.suspectedDuplicates, 2, "Phải đếm đúng 2 nhóm nghi trùng giữa các file");
assert.deepEqual(mergedSusp.meta.suspectedByReason, { "đợt điều trị chồng lấn": 2 });
console.log("PASS 7: Khớp chồng lấn > 30 ngày không gộp, đếm đúng 2 nghi trùng kèm lý do 'đợt điều trị chồng lấn'.");

// ------------------------------------------------------------------
// 8. Date spread warning (> 30 days) & default cutoff = max across all files
// ------------------------------------------------------------------
const skewMerged = HEADLink.mergeHmed([
  { ...suspFile1, meta: { ...suspFile1.meta, maxVisitDate: "2024-05-01" } },
  { ...suspFile2, meta: { ...suspFile2.meta, maxVisitDate: "2024-03-01" } },
]);
assert.equal(skewMerged.meta.maxVisitDate, "2024-05-01");
assert.equal(skewMerged.meta.minMaxVisitDate, "2024-03-01");
assert.equal(skewMerged.meta.maxDateSpreadDays, 61);
assert.equal(skewMerged.meta.dateSpreadWarning, true);

const noSkewMerged = HEADLink.mergeHmed([
  { ...suspFile1, meta: { ...suspFile1.meta, maxVisitDate: "2024-05-01" } },
  { ...suspFile2, meta: { ...suspFile2.meta, maxVisitDate: "2024-04-10" } },
]);
assert.equal(noSkewMerged.meta.maxDateSpreadDays, 21);
assert.equal(noSkewMerged.meta.dateSpreadWarning, false);
console.log("PASS 8: Ngày chốt mặc định lấy maxVisitDate toàn bộ file; cảnh báo đúng khi lệch > 30 ngày.");

// ------------------------------------------------------------------
// 9. Excel & PPTX report metadata lists only filenames + merged duplicate count (zero PII)
// ------------------------------------------------------------------
const excelSheets = HEADHmed.buildExcelSheetsData(repB, {
  sources: ["C:\\secret\\path\\b_part1.xlsx", "/tmp/b_part2.xlsx"],
  dedupSummary: { mergedPatientsCount: 20, suspectedDuplicates: 2 },
});
const overviewText = JSON.stringify(excelSheets[0].aoa);
assert.ok(overviewText.includes("b_part1.xlsx; b_part2.xlsx"), "Excel phải liệt kê tên các file nguồn");
assert.ok(!overviewText.includes("secret"), "Excel chỉ ghi tên file, không ghi đường dẫn");
assert.ok(overviewText.includes("20"), "Excel phải ghi số bệnh nhân trùng đã gộp");

const pptLine = HEADHmed.buildPptSourceLine({
  sources: ["C:\\secret\\b_part1.xlsx", "b_part2.xlsx"],
  dedupSummary: { mergedPatientsCount: 20, suspectedDuplicates: 2 },
});
assert.ok(pptLine.includes("b_part1.xlsx; b_part2.xlsx"));
assert.ok(!pptLine.includes("secret"));
assert.ok(pptLine.includes("20"));
console.log("PASS 9: Báo cáo Excel và PPTX liệt kê đúng tên file nguồn và số trùng đã gộp (không đường dẫn, không định danh).");

// ------------------------------------------------------------------
// 10. Real de-identified HMED (4,337 rows) 3-way disjoint split parity
// ------------------------------------------------------------------
const realPath = path.join(root, "testdata", "HMED_xoa_dinh_danh.xlsx");
if (fs.existsSync(realPath)) {
  const realWb = readBook(realPath);
  const parsedReal = HEADLink.parseHmed(realWb, { xlsx: XLSX, fileName: "HMED_xoa_dinh_danh.xlsx" });
  // Group patients by connected (uuid, facility+caseCode) so disjoint split has zero overlap
  const uf = parsedReal.patients.map((_, i) => i);
  const ufRoot = (i) => (uf[i] === i ? i : (uf[i] = ufRoot(uf[i])));
  const seenKey = new Map();
  parsedReal.patients.forEach((pt, i) => {
    const ks = [
      pt.uuid && "u:" + pt.uuid,
      pt.caseCode && pt.facility && "c:" + pt.facility + "|" + pt.caseCode.toUpperCase(),
    ].filter(Boolean);
    for (const k of ks) {
      if (seenKey.has(k)) uf[ufRoot(i)] = ufRoot(seenKey.get(k));
      else seenKey.set(k, i);
    }
  });
  const byComp = new Map();
  parsedReal.patients.forEach((pt, i) => {
    const r = ufRoot(i);
    if (!byComp.has(r)) byComp.set(r, []);
    byComp.get(r).push(pt);
  });
  const buckets = [[], [], []];
  let idx = 0;
  for (const list of byComp.values()) {
    buckets[idx % 3].push(...list);
    idx++;
  }
  const sourcesReal3 = buckets.map((pts, bi) => ({
    fileName: `real_part${bi + 1}.xlsx`,
    patients: pts.map((p) => ({ ...p, sourceFile: [`real_part${bi + 1}.xlsx`] })),
    meta: {
      facilities: [...new Set(pts.map((p) => p.facility).filter(Boolean))],
      provinces: [...new Set(pts.map((p) => p.province).filter(Boolean))],
      sheetsFound: parsedReal.meta.sheetsFound,
      maxVisitDate: pts.reduce((m, p) => (p.lastVisitDate > m ? p.lastVisitDate : m), ""),
    },
  }));
  const mergedReal1 = HEADLink.mergeHmed([parsedReal]);
  const mergedReal3 = HEADLink.mergeHmed(sourcesReal3);
  const repReal1 = HEADHmed.computeReport(HEADHmed.prepareRecords(mergedReal1.patients, mergedReal1.meta.maxVisitDate, { link: HEADLink }), {});
  const repReal3 = HEADHmed.computeReport(HEADHmed.prepareRecords(mergedReal3.patients, mergedReal3.meta.maxVisitDate, { link: HEADLink }), {});
  assert.equal(mergedReal3.patients.length, mergedReal1.patients.length);
  assert.equal(mergedReal3.meta.mergedPatientsCount, 0);
  assert.deepEqual(stripDynamic(repReal3), stripDynamic(repReal1), "Chia 3 phần file HMED thật xóa định danh phải khớp 100% KPI & bảng");
  console.log("PASS 10: File thật HMED_xoa_dinh_danh.xlsx chia 3 phần khớp 100% KPI & bảng (" + mergedReal3.patients.length + " BN).");
}

// ------------------------------------------------------------------
// 11. Set (d): OPC transfers with NEW UUIDs (within-file & cross-file, 4 keys + 3-hop chain + 5 decoys)
// ------------------------------------------------------------------
assert.ok(expected.setD, "expected.json phải có bộ (d)");
const wbsD = expected.setD.files.map(readSplit);
const parsedD1 = HEADLink.parseHmed(wbsD[0], { xlsx: XLSX, fileName: expected.setD.files[0] });
const parsedD2 = HEADLink.parseHmed(wbsD[1], { xlsx: XLSX, fileName: expected.setD.files[1] });
assert.equal(parsedD1.patients.length, expected.setD.counts[0]);
assert.equal(parsedD2.patients.length, expected.setD.counts[1]);

// 11a. Within-file transfer linking on d_file1.xlsx alone
const mergedD1Only = HEADLink.mergeHmed([parsedD1]);
assert.equal(mergedD1Only.patients.length, expected.setD.withinFileOnlyFile1.mergedTotal, "Trong cùng 1 file d_file1 phải nối đúng 9 ca chuyển OPC");
assert.equal(mergedD1Only.meta.transferMergedCount, expected.setD.withinFileOnlyFile1.transferMergedCount);
assert.deepEqual(mergedD1Only.meta.transferMergedByKey, expected.setD.withinFileOnlyFile1.transferMergedByKey);
assert.equal(mergedD1Only.meta.suspectedDuplicates, expected.setD.withinFileOnlyFile1.suspectedDuplicates);

// 11b. Combined d_file1.xlsx + d_file2.xlsx (both within-file and cross-file transfers)
const mergedD = HEADLink.mergeHmed([parsedD1, parsedD2]);
assert.equal(mergedD.patients.length, expected.setD.mergedTotal, "Bộ (d) tổng BN sau nối phải đúng expected.setD.mergedTotal");
assert.equal(mergedD.meta.mergedPatientsCount, expected.setD.mergedCrossFile, "Số BN gộp liên file phải khớp");
assert.equal(mergedD.meta.transferMergedCount, expected.setD.transferMergedCount, "Tổng số ca chuyển OPC đã nối phải khớp");
assert.deepEqual(mergedD.meta.transferMergedByKey, expected.setD.transferMergedByKey, "Số ca nối theo từng khóa CCCD/CMND/BHYT/HT+NS+Giới+XNKĐ phải khớp");
assert.equal(mergedD.meta.suspectedDuplicates, expected.setD.suspectedDuplicates, "Tổng số nhóm nghi trùng phải khớp 5 ca mồi");
assert.deepEqual(mergedD.meta.suspectedByReason, expected.setD.suspectedByReason, "Lý do nghi trùng theo nhóm phải khớp");

// Every transfer case must exist once (with destination UUID), never classified as "Chuyển đi", keeping earliest firstArvDate & merged visits
const byUuidD = new Map(mergedD.patients.map((p) => [p.uuid, p]));
for (const tr of expected.setD.transfers) {
  assert.ok(!byUuidD.has(tr.oldUuid), `UUID cũ ${tr.oldUuid} của ca ${tr.code} không được tồn tại rời rạc sau khi nối`);
  const pt = byUuidD.get(tr.newUuid);
  assert.ok(pt, `Phải giữ hồ sơ sau nối cho ca ${tr.code} (${tr.newUuid})`);
  assert.equal(pt.facility, tr.expectedFacility, `Ca ${tr.code} phải lấy cơ sở đích ${tr.expectedFacility}`);
  assert.equal(pt.firstArvDate, tr.expectedFirstArvDate, `Ca ${tr.code} phải giữ firstArvDate sớm nhất ${tr.expectedFirstArvDate}`);
  assert.deepEqual(pt.sourceFile, tr.expectedFiles, `Ca ${tr.code} phải có sourceFile đúng`);
  const stMay = HEADLink.classifyHmed(pt, "2024-05-01");
  const stJul = HEADLink.classifyHmed(pt, "2024-07-01");
  assert.equal(stMay, "Chuyển đến", `Ca ${tr.code} tại 2024-05-01 phải là Chuyển đến, không phải Chuyển đi`);
  assert.equal(stJul, "Chuyển đến", `Ca ${tr.code} tại 2024-07-01 phải là Chuyển đến, không phải Chuyển đi`);
  assert.notEqual(stMay, "Chuyển đi");
  assert.notEqual(stJul, "Chuyển đi");
  assert.ok(pt.visitDates.length >= 3, `Ca ${tr.code} phải gộp lịch sử khám từ các cơ sở (có ${pt.visitDates.length} lượt)`);
}

// Verify all 5 decoys remained UNMERGED (every single decoy UUID still present)
for (const dec of expected.setD.decoys) {
  for (const u of dec.uuids) {
    assert.ok(byUuidD.has(u), `Ca mồi ${dec.kind} (${u}) tuyệt đối không được gộp`);
  }
}

// Verify summary line formatting for Set (d) includes transfer breakdown by key and suspected reasons
const summaryLineD = HEADLink.formatHmedSummary(mergedD.meta, mergedD.patients.length, 2);
assert.equal(
  summaryLineD,
  "Đã nạp 2 file · 68 bệnh nhân · gộp 9 bệnh nhân trùng giữa các file · nối 17 ca chuyển OPC (CCCD 5 · CMND 4 · BHYT 4 · HT+NS+Giới+XNKĐ 4) · 5 nghi trùng (khớp nhiều hồ sơ 1 · mâu thuẫn thông tin 2 · đợt điều trị chồng lấn 1 · cùng cơ sở 1)",
);
console.log("PASS 11: Set (d) nối đúng 17 ca chuyển OPC mang UUID mới (CCCD 5 · CMND 4 · BHYT 4 · HT+NS+Giới+XNKĐ 4), giữ nguyên 5 nhóm mồi nghi trùng, 0 ca chuyển bị tính Chuyển đi.");

console.log("ALL HMED MULTIFILE TESTS PASSED.");
