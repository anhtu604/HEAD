const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const XLSX = require("../src/vendor/xlsx.js");
const link = require("../src/modules/linkage/engine.js");

const fixture = (...parts) => path.join(__dirname, "..", "testdata", ...parts);
const { normalize, validateIdOpc, classifyHmed } = link;

assert.equal(normalize.date(new Date(2024, 0, 1)), "2024-01-01");
assert.equal(normalize.date("31/02/2024"), "");
assert.equal(normalize.date(45292.5), "2024-01-01");
assert.equal(normalize.birthYear("9999", "1985"), 1985);
assert.equal(normalize.id("000-000-000.0"), "");
assert.equal(normalize.address("Thành phố Hồ Chí Minh"), "ho chi minh");
assert.deepEqual(validateIdOpc("082085123456.0", "Nam", 1985), { kind: "CCCD12", flags: [] });
assert.deepEqual(validateIdOpc("999384123456", "Nam", 1985).flags, [
  "Mã tỉnh không tồn tại trên CCCD",
  "Mâu thuẫn giới tính hoặc thế kỷ sinh trên CCCD",
  "Mâu thuẫn năm sinh trên CCCD",
]);
assert.equal(validateIdOpc("12345678a").flags[0], "Định dạng CMND/CCCD không hợp lệ");
assert.equal(validateIdOpc("Không rõ").kind, "EMPTY");
assert.equal(validateIdOpc("123456789").kind, "CMND9");
assert.equal(classifyHmed({hasEpisode: true, nextVisitDate: "2024-04-01"}, "2024-06-30"), "Đang điều trị");
assert.equal(classifyHmed({hasEpisode: true, nextVisitDate: "2024-04-01"}, "2024-07-01"), "Bỏ trị / Mất dấu");
assert.equal(classifyHmed({hasEpisode: true, nextVisitDate: "2024-04-01", lastVisitDate: "2024-05-01"}, "2024-07-01"), "Đang điều trị");
assert.equal(classifyHmed({hasEpisode: true, endReason: "Tử vong", nextVisitDate: "2024-01-01"}, "2024-07-01"), "Tử vong");
// Trạng thái "Thiếu ngày khám": có đợt, không có tình trạng ra khỏi chương trình, thiếu cả ngày khám và ngày hẹn
assert.equal(classifyHmed({hasEpisode: true, arvDate: "2024-01-01"}, "2024-07-01"), "Thiếu ngày khám");
assert.equal(classifyHmed({hasEpisode: true, patientType: "Bệnh nhân chuyển tuyến", arvDate: "2024-01-01"}, "2024-07-01"), "Thiếu ngày khám");
assert.equal(classifyHmed({hasEpisode: true, arvDate: "2024-01-01", endReason: "Tử vong"}, "2024-07-01"), "Tử vong");
assert.equal(classifyHmed({hasEpisode: true, arvDate: "2024-01-01", endReason: "Chuyển đi"}, "2024-07-01"), "Chuyển đi");
assert.equal(classifyHmed({hasEpisode: true, arvDate: "2024-01-01", endReason: "Bỏ trị"}, "2024-07-01"), "Bỏ trị / Mất dấu");
assert.equal(classifyHmed({hasEpisode: true, arvDate: "2024-01-01", lastVisitDate: "2024-06-01"}, "2024-07-01"), "Đang điều trị");
assert.equal(classifyHmed({hasEpisode: false}, "2024-07-01"), "Chưa có đợt điều trị");

const transfer = { hasEpisode: true, patientType: "Bệnh nhân chuyển tuyến", nextVisitDate: "2024-04-02" };
assert.equal(classifyHmed(transfer, "2024-07-01"), "Chuyển đến");
assert.equal(classifyHmed({ ...transfer, nextVisitDate: "2024-04-01" }, "2024-07-01"), "Bỏ trị / Mất dấu");
assert.equal(classifyHmed({ ...transfer, endReason: "Chuyển đi" }, "2024-07-01"), "Chuyển đi");

const cascadeDate = "2024-07-01";
const cohort = [
  { status: "Còn sống", dxDate: "2020-01-01", birthYear: 1990, sex: "Nam", curProvince: "Tiền Giang" },
  { status: "Còn sống", dxDate: "2020-01-01", birthYear: 1990, sex: "Nam", curProvince: "Tiền Giang",
    treatStatus: "Đang điều trị", arvDate: "2021-01-01", vl: "<200", vlDate: "2023-07-01" },
  { status: "Còn sống", dxDate: "2020-01-01", birthYear: 1990, sex: "Nam" },
  { status: "Còn sống", dxDate: "2024-08-01", treatStatus: "Đang điều trị" },
  { status: "Tử vong", deathDate: "2024-08-01", dxDate: "2020-01-01", treatStatus: "Đang điều trị", arvDate: "2021-01-01", vl: "120", vlDate: "2023-06-30" },
  { status: "Còn sống", dxDate: "2020-01-01", treatStatus: "Đang điều trị", arvDate: "2021-01-01", vl: "120" },
  { status: "Còn sống", treatStatus: "Đang điều trị" },
  { status: "Còn sống", dxDate: "2020-01-01", treatStatus: "Đang điều trị" },
];
const knownOpc = [
  { ...transfer, arvDate: "2021-01-01", viralLoads: [{ date: "2024-04-01", result: "Không phát hiện" }, { date: "2024-08-01", result: "1000" }] },
  { hasEpisode: true, endReason: "Bỏ trị" },
  { hasEpisode: true, arvDate: "2022-01-01" },
];
const cascadeLink = {
  pairs: [{hivIdx: 0, hmedIdx: 0, tier: 1}, {hivIdx: 7, hmedIdx: 1, tier: 1}],
  unmatchedHiv: [1, 2, 3, 4, 5, 6], unmatchedHmed: [2], ambiguous: [],
};
const cascadeOptions = {
  hivRecords: cohort, hmedPatients: knownOpc, linkResult: cascadeLink,
  deaths: { cases: [{ hivIdx: 2, confirmedForCascade: true, standardDeathDate: "2024-06-01" }] },
  cutoffDate: cascadeDate, estimate: 10,
};
const cascade = link.cascade959595(cascadeOptions);
// Mẫu số người nhiễm HIV còn sống CHỈ loại tử vong theo HIV INFO (không trừ tử vong HMED/A6 ở deaths)
assert.deepEqual(
  [cascade.aliveHivInfo, cascade.aliveReconciled, cascade.treatedHmed, cascade.treatedHivInfo,
    cascade.viralTested, cascade.suppressed, cascade.below200, cascade.undetected],
  [6, 6, 1, 3, 2, 2, 2, 1],
);
assert.equal(cascade.first95, 0.6);
assert.equal(cascade.second95, 4 / 6);
assert.equal(cascade.third95, 0.5);
assert.equal(cascade.coverage, 0.5);
// Có đợt ARV đã bắt đầu và chưa kết thúc, dù hồ sơ thiếu ngày khám.
const missingVisitCascade = link.cascade959595({
  hivRecords: [{ status: "Còn sống", dxDate: "2020-01-01", treatStatus: "Đang điều trị" }],
  hmedPatients: [{ hasEpisode: true, arvDate: "2022-01-01" }],
  linkResult: { pairs: [{ hivIdx: 0, hmedIdx: 0, tier: 1 }], unmatchedHiv: [], unmatchedHmed: [], ambiguous: [] },
  cutoffDate: cascadeDate,
});
assert.equal(missingVisitCascade.aliveHivInfo, 1);
assert.equal(missingVisitCascade.treated, 1);
assert.equal(missingVisitCascade.second95, 1);
const slicedCascade = link.cascade959595({ ...cascadeOptions, filters: { province: "tien giang", sex: "Nam" } });
assert.equal(slicedCascade.aliveHivInfo, 2);
assert.equal(slicedCascade.second95, 1);
const vlBoundary = (vl, vlDate) => link.cascade959595({
  hivRecords: [{ ...cohort[1], vl, vlDate }], cutoffDate: cascadeDate,
});
assert.equal(vlBoundary("1.000", "2024-07-01").suppressed, 0);
assert.equal(vlBoundary("<1.000", "2024-07-01").suppressed, 1);
assert.equal(vlBoundary("200", "2024-07-01").below200, 0);
assert.equal(vlBoundary("0", "2024-07-01").below200, 1);
assert.equal(vlBoundary("120", "2024-07-02").viralTested, 0);

// Kiểm tra treatmentSource cho cascade959595:
// 1. Không truyền treatmentSource -> kết quả giống hệt trước khi sửa
const cascadeWithoutSource = link.cascade959595(cascadeOptions);
assert.deepEqual(cascadeWithoutSource, {
  cutoffDate: cascadeDate,
  missingDx: 1,
  arvUnknown: 0,
  aliveHivInfo: 6,
  aliveReconciled: 6,
  treatedHmed: 1,
  treatedHivInfo: 3,
  viralTested: 2,
  testedHmed: 1,
  testedHivInfo: 1,
  interpretable: 2,
  suppressed: 2,
  below200: 2,
  undetected: 1,
  treated: 4,
  estimate: 10,
  first95: 6 / 10,
  second95: 4 / 6,
  third95: 2 / 4,
  coverage: 2 / 4,
});
assert.equal("treatmentSource" in cascadeWithoutSource, false);

// 2. Nguồn TT05 -> tử số 95 thứ hai = số truyền vào, 95 thứ ba = ức chế / đang điều trị, bao phủ = xn / đang điều trị
const cascadeTt05Normal = link.cascade959595({
  ...cascadeOptions,
  hivRecords: [...cohort, { dxDate: "2020-01-01", status: "Còn sống", deathDate: cascadeDate }],
  treatmentSource: {
    kind: "tt05",
    treated: 5,
    viralTested: 4,
    suppressed: 3,
    period: "2024-2",
    periodLabel: "Q2/2024",
    provinces: ["TP. Hồ Chí Minh"],
    units: [{ new: "Hồ Chí Minh", old: "Hồ Chí Minh" }],
  },
});
assert.equal(cascadeTt05Normal.cutoffDate, "2024-06-30");
assert.equal(cascadeTt05Normal.aliveHivInfo, 7);
assert.equal(cascadeTt05Normal.treated, 5);
assert.equal(cascadeTt05Normal.viralTested, 4);
assert.equal(cascadeTt05Normal.suppressed, 3);
assert.equal(cascadeTt05Normal.first95, 7 / 10);
assert.equal(cascadeTt05Normal.second95, 5 / 7);
assert.equal(cascadeTt05Normal.third95, 3 / 5);
assert.equal(cascadeTt05Normal.coverage, 4 / 5);
assert.equal(cascadeTt05Normal.treatmentSource.kind, "tt05");
assert.equal(cascadeTt05Normal.treatmentSource.period, "2024-2");

// 3. Tỷ lệ > 100% vẫn trả số thật, không cắt về 1 (100%)
const cascadeTt05Over100 = link.cascade959595({
  ...cascadeOptions,
  treatmentSource: {
    kind: "tt05",
    treated: 9,
    viralTested: 10,
    suppressed: 11,
    period: "2026-3",
    periodLabel: "Q3/2026",
    provinces: ["TP. Hồ Chí Minh"],
  },
});
assert.equal(cascadeTt05Over100.second95, 9 / 6);
assert.ok(cascadeTt05Over100.second95 > 1);
assert.equal(cascadeTt05Over100.coverage, 10 / 9);
assert.ok(cascadeTt05Over100.coverage > 1);
assert.equal(cascadeTt05Over100.third95, 11 / 9);
assert.ok(cascadeTt05Over100.third95 > 1);

const readBook = (...parts) => XLSX.read(fs.readFileSync(fixture(...parts)), { type: "buffer" });
const real = link.parseHmed(readBook("HMED_xoa_dinh_danh.xlsx"));
assert.equal(real.patients.length, 4337);
assert.equal(real.meta.sheetsFound.length, 5);
assert.ok(real.meta.maxVisitDate);
assert.ok(real.patients.every(p => !p.name && !p.id && !p.bhyt));


const { loadHivRows } = require("./make-synth-linkage.cjs");
const expected = JSON.parse(fs.readFileSync(fixture("synth", "expected.json"), "utf8"));
const hiv = loadHivRows();
const { patients: hmed, meta } = link.parseHmed(readBook("synth", "HMED_synth.xlsx"));
const a6Book = readBook("synth", "A6_synth.xlsx");
assert.deepEqual(a6Book.SheetNames, ["Sheet 1"]);
assert.equal(a6Book.Sheets["Sheet 1"].A6.v, "TT");
assert.equal(a6Book.Sheets["Sheet 1"].U7.v, 21);
const a6 = link.parseA6(a6Book);
assert.equal(a6[0].curProvince, "Tiền Giang");
assert.equal(a6[0].curCommune, "Xã Mẫu A6");
assert.equal(a6[0].birthDate.slice(5), "11-15");
assert.equal(a6[0].cccd.length, 12);
assert.equal(a6[4].vnGroup, "51");
assert.doesNotMatch(JSON.stringify(a6), /PHONETEST/);
assert.equal(link.mergeA6([a6, a6]).length, a6.length);
assert.equal(link.mergeA6([a6, [{ ...a6[0], deathDate: "2024-01-01" }]]).length, a6.length + 1);
const multiOpc = link.mergeHmed([{ patients: hmed, meta }, { patients: hmed, meta }]);
assert.equal(multiOpc.patients.length, hmed.length);
assert.equal(multiOpc.meta.duplicateRows, hmed.length);
assert.equal(hiv.length, expected.hivCount);
assert.equal(hmed.length, expected.hmedCount);
assert.equal(a6.length, expected.a6Count);
assert.equal(meta.sheetsFound.length, 5);
assert.equal(link.analyzeHmed(hmed).cutoffDate, meta.maxVisitDate);
assert.equal(link.analyzeHmed(real.patients).kpi.noEpisode, 914);
assert.equal(link.analyzeHmed(real.patients).quality.duplicateUuidRows, 14);
assert.equal(link.analyzeHmed(real.patients).cutoffDate, real.meta.maxVisitDate);

const cutoff = expected.cutoff;
const result = link.linkRecords(hiv, hmed);
const key = p => [p.tier, p.hivIdx, p.hmedIdx].join("|");
assert.deepEqual(result.pairs.map(key).sort(), expected.pairs.map(key).sort());
assert.deepEqual(result.ambiguous.map(({ hivIdxs, hmedIdxs, tier }) => ({ hivIdxs, hmedIdxs, tier })), expected.ambiguous);
assert.ok(result.ambiguous.every(row => row.label === "Khớp nhiều – cần xác minh"));
assert.equal(new Set(result.pairs.map(p => p.hivIdx)).size, expected.pairs.length);
assert.equal(new Set(result.pairs.map(p => p.hmedIdx)).size, expected.pairs.length);
assert.equal(new Set([...result.pairs.map(p => p.hivIdx), ...result.unmatchedHiv, ...result.ambiguous.flatMap(r => r.hivIdxs)]).size, hiv.length);
assert.equal(new Set([...result.pairs.map(p => p.hmedIdx), ...result.unmatchedHmed, ...result.ambiguous.flatMap(r => r.hmedIdxs)]).size, hmed.length);
const perTier = Array.from({ length: 5 }, (_, i) => {
  const tier = i + 1;
  const guessed = result.pairs.filter(p => p.tier === tier);
  const reference = new Set(expected.pairs.filter(p => p.tier === tier).map(key));
  const tp = guessed.filter(p => reference.has(key(p))).length;
  assert.ok(guessed.every(p => p.matchType === (tier === 1 ? "Trùng hoàn toàn" : "Nghi trùng")));
  return { tier, pairs: tp, precision: tp / guessed.length, recall: tp / reference.size };
});
assert.ok(perTier.every(row => row.precision === 1 && row.recall === 1));

const summary = link.analyzeHmed(hmed, cutoff);
assert.deepEqual(summary.statuses, { ...expected.statuses, "Thiếu ngày khám": 0, "Chưa xác định ARV tại ngày chốt": 0, "Đã ngừng điều trị": 0 });
assert.equal(summary.kpi.transferredIn, expected.transferredIn);
assert.equal(summary.identity.cmnd9, 3);
assert.equal(summary.identity.cccdErrors, 1);
assert.equal(hmed[expected.invalidCccdIdx].idCheck.flags.length, 3);
assert.equal(summary.viralLoad.undetected, 1);
assert.equal(summary.tuberculosis.treated, 1);
for (const index of expected.overdueIndices) assert.equal(classifyHmed(hmed[index], cutoff), "Bỏ trị / Mất dấu");
assert.equal(hmed[0].endReason, "Tử vong");
assert.equal(hmed[0].regimen, "TDF/3TC/DTG");
assert.equal(hmed[0].lastVisitDate, "2024-05-01");

const firstHiv = hiv[expected.scenarios[0].hivIdx];
const check = link.crossCheck({ hiv: firstHiv, hmed: hmed[0], cutoffDate: cutoff });
assert.equal(check.dxDateDeltaDays, 1);
assert.ok(check.permanent.mismatch && check.current.mismatch);
assert.equal(check.risk, "different");
const missing = link.crossCheck({ hiv: { cmnd: "123456789", dxDate: "2024-01-15" },
  hmed: { hasEpisode: true, endReason: "Mất dấu", arvDate: "2024-01-01", risk: "MSM" }, cutoffDate: cutoff });
assert.equal(missing.cmnd, "missingOne");
assert.equal(missing.dxDate, "missingOne");
assert.equal(missing.dxDateDeltaDays, null);
assert.ok(missing.flags.includes("ARV trước XNKĐ"));

const deaths = link.reconcileDeaths(hiv, hmed, a6, result, cutoff);
assert.deepEqual(deaths.cases.filter(r => r.scenario).map(r => ({
  scenario: r.scenario, hivIdx: r.hivIdx, hmedIdx: r.hmedIdx, a6Idx: r.a6Idx, dateSource: r.deathDateSource,
})).sort((a, b) => a.scenario.localeCompare(b.scenario)), expected.scenarios.filter(row => row.scenario !== "TH2"));
const beforeDiagnosis = deaths.cases.find(row => row.a6Idx === 1);
assert.equal(beforeDiagnosis.hivStatus, "Ngoài quần thể tại ngày chốt");
assert.equal(beforeDiagnosis.scenario, "");
assert.equal(deaths.kpi.matchedThree, 1);
assert.equal(deaths.unmatchedA6, expected.unmatchedA6);
assert.equal(deaths.kpi.a6Deaths, expected.a6Matched);
assert.ok(deaths.cases.every(row => row.hivIdx != null || row.hmedIdx != null));
assert.ok(deaths.cases.find(row => row.scenario === "TH1").dateMismatch);
assert.ok(deaths.cases.find(row => row.scenario === "TH6").communityConfirmationPending);
const a6Hiv = deaths.cases.find(row => row.a6Idx === 3);
assert.equal(a6Hiv.hivIdx, expected.a6OnlyHiv);
assert.equal(a6Hiv.targetStatus, "Tử vong");
assert.equal(a6Hiv.proposedCause.label, "Tự tử");
assert.equal(link.mapDeathCause("J18.9").label, "Viêm phổi");
assert.equal(link.mapDeathCause("51. Suy thận (N17-N19)").label, "Bệnh khác");
assert.equal(link.mapDeathCause("2. Lao (A15-A19)").label, "Lao");
assert.equal(link.mapDeathCause("1. Nhiễm trùng (A00-B99)").needsReview, true);
assert.equal(link.mapDeathCause("A16.2").label, "Lao");
assert.equal(link.mapDeathCause("Y87.0").label, "Tự tử");
assert.equal(link.mapDeathCause("X42").needsReview, true);
assert.equal(link.mapDeathCause("X42", "Sốc do sử dụng ma túy quá liều").label, "Sốc do sử dụng ma túy quá liều");

const base = { name: "Mẫu kiểm cạnh", sex: "Nam", birthYear: 1985 };
const left = { ...base, cccd: "082085111111", dxDate: "2024-01-01", status: "Còn sống" };
const right = { ...base, cmnd: "123456789", hasEpisode: true, endReason: "Tử vong", endDate: "2024-06-01" };
const entry = { ...base, cccd: left.cccd, cmnd: right.cmnd, deathDate: "2024-06-02" };
const bridged = link.reconcileDeaths([left], [right], [entry], undefined, cutoff);
assert.equal(bridged.scenarios.TH2, 1);
assert.equal(bridged.cases[0].a6HivTier, 1);
assert.equal(bridged.cases[0].a6HmedTier, 1);
const conflict = link.reconcileDeaths([left], [right, { ...base, dxDate: left.dxDate, hasEpisode: true }], [entry], undefined, cutoff);
assert.equal(conflict.ambiguousA6, 1);
assert.ok(conflict.cases.every(row => row.a6Idx == null));
const multi = link.linkRecords([left], [right, { ...right, cccd: left.cccd }, { ...base, cccd: left.cccd }]);
assert.equal(multi.pairs.length, 0);
assert.equal(multi.ambiguous[0].hmedIdxs.length, 2);

assert.equal(normalize.birthYear(null, 2099), null);
assert.equal(normalize.date(0, true), "1904-01-01");
assert.equal(normalize.date("2024-02-29T23:30:00-05:00"), "2024-02-29");
assert.equal(normalize.date("29/02/2023"), "");
assert.throws(() => link.analyzeHmed([], "31/02/2024"), /Ngày chốt/);
const compact = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(compact, XLSX.utils.aoa_to_sheet([
  ["Tiêu đề"], [], ["Họ và tên", "Ngày tháng năm sinh/Năm sinh", "Nam", "Nữ", "Địa chỉ (xã/tỉnh)", "Ngày chết", "ICD"],
  ["Mẫu", "1985", "", "x", "Cai Lậy/Tiền Giang", "01/07/2024", "B20"],
]), "Tử vong");
const a6Compact = link.parseA6(compact)[0];
assert.equal(a6Compact.curProvince, "Tiền Giang");
assert.equal(a6Compact.curCommune, "Cai Lậy");
assert.equal(a6Compact.sex, "Nữ");
assert.equal(a6Compact.birthYear, 1985);
assert.equal(a6Compact.deathDate, cutoff);
assert.throws(() => link.parseA6(readBook("synth", "HMED_synth.xlsx")), /Không tìm thấy/);
const noFollowup = { firstArvDate: "2023-01-31", patientType: "Bệnh nhân mới", hasEpisode: true,
  episodeHistory: [{ startDate: "2023-01-31", endDate: "", lastVisitDate: "2023-07-30" }] };
const withFollowup = { ...noFollowup, visitDates: ["2023-07-31"] };
const retained = link.analyzeHmed([noFollowup, withFollowup], cutoff).retention.months6;
assert.deepEqual(retained, { eligible: 2, retained: 1, discontinued: 0, unknown: 1, rate: 1 });

const combined = link.buildCombined(hiv, hmed, result, cutoff);
const joint = link.summarizeCombined(combined);
assert.equal(combined.length, hiv.length + hmed.length - result.pairs.length - hiv.filter(row => {
  const dx = link.mapHivRecord(row).dxDate;
  return !dx || dx > cutoff;
}).length);
assert.equal(joint.counts.reduce((acc, row) => acc + row.count, 0), combined.length);
assert.equal(joint.treatmentConnection.alive, combined.filter(row => row.hivStatus === "Còn sống").length);
assert.equal(joint.treatmentConnection.connected, result.pairs.filter(
  p => link.classifyLifeAtCutoff(hiv[p.hivIdx], cutoff) === "alive" && ["Đang điều trị", "Chuyển đến"].includes(classifyHmed(hmed[p.hmedIdx], cutoff))).length);
assert.ok(combined.some(row => row.jurisdiction === "Trong tỉnh"));
assert.ok(combined.some(row => row.jurisdiction === "Ngoại tỉnh"));
for (const rows of [result.pairs, result.ambiguous, combined, joint.counts, deaths.cases]) {
  assert.ok(rows.every(row => ["name", "patientCode", "caseCode", "idNumber", "phone", "cccd", "cmnd", "uuid", "deathCause"]
    .every(field => !(field in row))));
}

const PHONE_SENTINEL = "0999888777666_PHONETEST";
const exportBooks = link.buildExportWorkbooks({
  hivRecords: hiv.map(row => ({ ...row, "Số điện thoại": PHONE_SENTINEL })),
  hmedPatients: hmed.map(row => ({ ...row, phone: PHONE_SENTINEL })),
  a6Rows: a6, linkResult: result, deaths, combined, cutoffDate: cutoff,
  sources: { hiv: "HIV INFO mẫu", hmed: ["OPC A", "OPC B"], a6: "A6 mẫu" }, xlsx: XLSX,
});
assert.deepEqual(Object.values(exportBooks).map(book => book.SheetNames.length), [6, 5, 2, 2]);
assert.deepEqual(exportBooks.reconciliation.SheetNames, ["Tong_hop_trang_thai", "Danh_sach_quan_ly_hien_tai",
  "Doi_soat_tu_vong_3_file", "Canh_bao_A6_chua_cap_nhat_DT", "Lech_trang_thai_OPC_DT", "Chua_ghep_duoc"]);
assert.deepEqual(exportBooks.warnings.SheetNames, ["Canh_bao_Doi_CCCD", "Lech_Dia_chi_Thuong_tru",
  "Lech_Dia_chi_Hien_tai", "Lech_Doi_tuong", "Lech_Ngay_XNKD"]);
for (const workbook of Object.values(exportBooks)) {
  const binary = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
  const roundTrip = XLSX.read(binary, { type: "buffer" });
  assert.ok(roundTrip.SheetNames.length);
  for (const sheet of roundTrip.SheetNames) {
    const text = XLSX.utils.sheet_to_csv(roundTrip.Sheets[sheet]);
    assert.doesNotMatch(text, /số điện thoại|SĐT|PHONETEST/i);
  }
  if (roundTrip.Sheets["Ghi chu"]) {
    const noteCsv = XLSX.utils.sheet_to_csv(roundTrip.Sheets["Ghi chu"]);
    assert.match(noteCsv, /Tài liệu chứa thông tin định danh – bảo mật/);
    assert.match(noteCsv, /Nguồn số đang điều trị/);
  }
}
const excelDeaths = XLSX.utils.sheet_to_json(exportBooks.deaths.Sheets.Doi_soat_tu_vong_A6);
assert.equal(excelDeaths.length, expected.a6Matched);
assert.doesNotMatch(JSON.stringify(excelDeaths), /chỉ sổ a6 mẫu/i);
const management = XLSX.utils.sheet_to_json(exportBooks.reconciliation.Sheets.Danh_sach_quan_ly_hien_tai);
assert.equal(management.length, summary.kpi.active + summary.kpi.transferredIn);
const historical = classifyHmed({ hasEpisode: true, arvDate: "2024-08-01",
  episodeHistory: [{ startDate: "2022-01-01", endDate: "2024-05-01", endReason: "Chuyển đi" }],
}, "2024-07-01");
assert.equal(historical, "Chuyển đi");
assert.ok(XLSX.utils.sheet_to_csv(exportBooks.combined.Sheets.Bo_du_lieu_chung).includes(hmed[0].caseCode));

const vm = require("node:vm");
const browser = { window: {}, XLSX };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../src/modules/linkage/engine.js"), "utf8"), browser);
assert.equal(typeof browser.window.HEADLink.linkRecords, "function");
assert.equal(browser.window.HEADLink.parseA6(compact).length, 1);
const synthCascade = link.cascade959595({
  hivRecords: hiv, hmedPatients: hmed, linkResult: result, deaths, cutoffDate: cutoff, estimate: 1500,
});
assert.equal(synthCascade.aliveHivInfo, 1112);
assert.equal(synthCascade.aliveReconciled, 1112);
assert.equal(synthCascade.treatedHmed, 328);
assert.equal(synthCascade.treatedHivInfo, 161);
assert.equal(synthCascade.treated, 489);
const report = {
  real: link.analyzeHmed(real.patients).kpi, synth: summary.kpi, cutoff: real.meta.maxVisitDate,
  synthCascade: {
    aliveHivInfo: synthCascade.aliveHivInfo,
    treatedHmed: synthCascade.treatedHmed,
    treatedHivInfo: synthCascade.treatedHivInfo,
    treated: synthCascade.treated,
    first95: synthCascade.first95,
    second95: synthCascade.second95,
    third95: synthCascade.third95,
    viralTested: synthCascade.viralTested,
    suppressed: synthCascade.suppressed,
  },
  input: { hiv: hiv.length, hmed: hmed.length, a6: a6.length }, perTier, ambiguous: result.ambiguous.length,
  scenarios: deaths.scenarios, mortality: deaths.kpi, exportSheetCounts: Object.values(exportBooks).map(book => book.SheetNames.length),
};
function benchmark() {
  const tagged = (name, block) => name + " Mẫu " + block.toString(36);
  const leftRows = Array.from({ length: 20 }, (_, block) => hiv.map(row => ({
    ...row, "Họ tên": tagged(row["Họ tên"], block),
  }))).flat();
  const rightRows = Array.from({ length: 22 }, (_, block) => hmed.map(row => ({
    ...row, name: tagged(row.name, block), caseCode: block + "-" + row.caseCode, uuid: block + "-" + row.uuid,
  }))).flat().slice(0, 20_000);
  const mortalityRows = Array.from({ length: 20 }, (_, block) => a6.map(row => ({
    ...row, name: tagged(row.name, block),
  }))).flat();
  const start = performance.now();
  const normalized = leftRows.map(row => link.mapHivRecord(row));
  const keyCache = new WeakMap();
  const paired = link.linkRecords(normalized, rightRows, { keyCache });
  const joint = link.buildCombined(normalized, rightRows, paired, cutoff);
  const death = link.reconcileDeaths(normalized, rightRows, mortalityRows, paired, cutoff, { keyCache });
  const cascade = link.cascade959595({ hivRecords: normalized, hmedPatients: rightRows, linkResult: paired, deaths: death, cutoffDate: cutoff });
  assert.equal(paired.pairs.length, 18_000);
  assert.equal(death.kpi.a6Deaths, 80);
  return { hiv: leftRows.length, hmed: rightRows.length, a6: mortalityRows.length, pairs: paired.pairs.length,
    combined: joint.length, treated: cascade.treated, elapsedMs: Math.round(performance.now() - start) };
}
report.benchmark = benchmark;
if (require.main === module) {
  if (process.argv.includes("--benchmark")) console.table(benchmark());
  console.table({ "HMED thật": report.real, "HMED giả lập": report.synth });
  console.log("Chuỗi 95-95-95 trên bộ synth:", report.synthCascade);
  console.table(perTier);
  console.table(deaths.scenarios);
  console.log("PASS – HMED, 5 tầng ghép, TH1–TH6, cờ CCCD và workbook xuất.");
}
module.exports = report;
