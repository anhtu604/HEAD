const assert = require("node:assert/strict");
const { existsSync, readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");
const XLSX = require("../src/vendor/xlsx.js");

const root = join(__dirname, "..");

function createSandbox() {
  const sandbox = {
    console,
    Intl,
    Math,
    Number,
    String,
    Array,
    Object,
    Map,
    Set,
    RegExp,
    Error,
    Date,
    JSON,
    Promise,
  };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;
  return sandbox;
}

function loadModuleEngine({ dataPath } = {}) {
  const metaJs = readFileSync(join(root, "src/modules/tt05/tt05-meta.js"), "utf8");
  const modJs = readFileSync(join(root, "src/modules/tt05/tt05.js"), "utf8");
  const sandbox = createSandbox();
  const ctx = vm.createContext(sandbox);
  const beforeKeys = new Set(Object.keys(sandbox));

  if (dataPath) {
    const dataJs = readFileSync(dataPath, "utf8");
    vm.runInContext(dataJs, ctx, { filename: "tt05-data.js" });
  } else {
    vm.runInContext(metaJs, ctx, { filename: "tt05-meta.js" });
  }
  vm.runInContext(modJs, ctx, { filename: "tt05.js" });

  const addedGlobals = Object.keys(sandbox).filter((k) => !beforeKeys.has(k));
  assert.deepStrictEqual(
    addedGlobals,
    ["HEADTT05"],
    "Expected only HEADTT05 global, got: " + addedGlobals.join(", "),
  );
  return sandbox.HEADTT05;
}

function loadOriginalReference(origHtmlPath) {
  const origHtml = readFileSync(origHtmlPath, "utf8");
  const mData = origHtml.match(/^const DATA = (.*);$/m);
  const mMeta = origHtml.match(/^const META = (.*);$/m);
  if (!mData || !mMeta) throw new Error("Could not extract DATA/META from _original_TT05.html");

  const startMark = "// ---------- constants ----------";
  const endMark = "// ---------- filters UI ----------";
  const i0 = origHtml.indexOf(startMark);
  const i1 = origHtml.indexOf(endMark);
  if (i0 < 0 || i1 < 0) throw new Error("Could not locate original calculation block");

  const calcBlock = origHtml.slice(i0, i1);
  const arvStart = origHtml.indexOf("function arvBalance(");
  const arvEnd = origHtml.indexOf("function subUnits(", arvStart);
  const arvBlock = origHtml.slice(arvStart, arvEnd);

  const script = `
    const DATA = ${mData[1]};
    const META = ${mMeta[1]};
    const localStorage = { getItem(){ return null; }, setItem(){}, removeItem(){} };
    const document = { documentElement: {} };
    const getComputedStyle = () => ({ getPropertyValue(){ return ""; } });
    ${calcBlock}
    ${arvBlock}
    refreshPeriods();
    globalThis.__orig = {
      DATA, META, UNITS, ROWS, PERIODS, state,
      scopeUnits, aggUnits, aggYear, estFor, prevP, pY, pQ, pOrd, pk, G, pct, arvBalance
    };
  `;
  const sandbox = { console, Intl, Math, Number, String, Array, Object, Map, Set, RegExp, Error, Date, JSON };
  sandbox.globalThis = sandbox;
  vm.runInContext(script, vm.createContext(sandbox), { filename: "_original_TT05.html" });
  return sandbox.__orig;
}

function approxEq(a, b, eps = 1e-9) {
  if (a === b) return true;
  if (a == null || b == null) return false;
  return Math.abs(a - b) <= eps;
}

function buildSyntheticTt05Workbook(periodLabel, provinceRows, cols) {
  const wb = XLSX.utils.book_new();
  const b1Col = cols.b1_ma_tuy_bkt[1];
  const b4TreatedCol = cols.b4_dang_dt[1];
  const b4ViralCol = cols.b4_tlvr12_xn[1];
  const b4SuppCol = cols.b4_tlvr12_ucche[1];

  const makeRow = (len, entries) => {
    const row = new Array(len).fill(null);
    for (const [ci, val] of entries) row[ci] = val;
    return row;
  };

  const b1Aoa = [
    ["BÁO CÁO HOẠT ĐỘNG PHÒNG, CHỐNG HIV/AIDS"],
    ["Bảng 1"],
    ["STT", "Đơn vị", "NSDMT nhận BKT"],
    [null, periodLabel],
    ...provinceRows.map((p, idx) =>
      makeRow(b1Col + 1, [
        [0, idx + 1],
        [1, p.name],
        [b1Col, p.bkt ?? 0],
      ]),
    ),
  ];

  const b4Len = Math.max(b4TreatedCol, b4ViralCol, b4SuppCol) + 1;
  const b4Aoa = [
    ["BÁO CÁO HOẠT ĐỘNG PHÒNG, CHỐNG HIV/AIDS"],
    ["Bảng 4"],
    ["STT", "Đơn vị"],
    [null, periodLabel],
    ...provinceRows.map((p, idx) =>
      makeRow(b4Len, [
        [0, idx + 1],
        [1, p.name],
        [b4TreatedCol, p.treated],
        [b4ViralCol, p.viralTested],
        [b4SuppCol, p.suppressed],
      ]),
    ),
  ];

  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(b1Aoa), "Bảng 1");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(b4Aoa), "Bảng 4");
  return wb;
}

function buildOld2NewFromMaprows() {
  const maprows = JSON.parse(readFileSync(join(root, "src/data/maprows.json"), "utf8"));
  const clean = (x) =>
    String(x || "")
      .normalize("NFC")
      .replace(/\u00a0/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^(?:(?:thành\s+phố|tỉnh)\s+|tp\.\s*|tp\s+)/i, "")
      .replace(/\s*[-–—]\s*/g, " - ");
  const map = new Map();
  for (const r of maprows) {
    const nw = clean(r[0]);
    const old = clean(String(r[2] || "").replace(/^KV\s+/i, ""));
    assert.ok(old && nw, `Invalid maprows entry: ${JSON.stringify(r)}`);
    if (map.has(old)) {
      assert.strictEqual(map.get(old), nw, `Conflicting mapping for old province ${old}`);
    }
    map.set(old, nw);
  }
  return Object.fromEntries([...map.entries()].sort((a, b) => a[0].localeCompare(b[0], "vi")));
}

function runKvpnRegressionChecks() {
  const kvpnDataPath = join(root, "testdata/tt05-kvpn/tt05-data.js");
  const origHtmlPath = join(root, "testdata/tt05-kvpn/_original_TT05.html");
  if (!existsSync(kvpnDataPath) || !existsSync(origHtmlPath)) {
    console.log("SKIP (thiếu fixture KVPN)");
    return;
  }

  const mod = loadModuleEngine({ dataPath: kvpnDataPath });
  const orig = loadOriginalReference(origHtmlPath);
  const eng = mod.engine;

  assert.strictEqual(eng.KEYS.length, orig.DATA.keys.length, "Indicator key count mismatch");
  assert.strictEqual(eng.getPeriods().length, orig.PERIODS.length, "Period count mismatch");
  assert.deepStrictEqual([...eng.getPeriods()], [...orig.PERIODS], "Periods array mismatch");

  const latestQ = orig.PERIODS[orig.PERIODS.length - 1];
  const rows = [];

  const scenarios = [
    { name: "Toàn KVPN (8 tỉnh) – Quý mới nhất", state: { nw: "", old: "", years: new Set(), qs: new Set([1, 2, 3, 4]), svc: "bkt", view: "q", rng: "5", from: "", to: "" }, period: latestQ },
    { name: "TP. Hồ Chí Minh – Quý mới nhất", state: { nw: "Hồ Chí Minh", old: "", years: new Set(), qs: new Set([1, 2, 3, 4]), svc: "bkt", view: "q", rng: "5", from: "", to: "" }, period: latestQ },
    { name: "Đồng Tháp – Q4/2025", state: { nw: "Đồng Tháp", old: "", years: new Set(), qs: new Set([4]), svc: "bkt", view: "q", rng: "yq", from: "", to: "" }, period: "2025-4", years: [2025] },
    { name: "Bình Dương (tỉnh cũ) – Q2/2025", state: { nw: "Hồ Chí Minh", old: "Hồ Chí Minh|Bình Dương", years: new Set([2025]), qs: new Set([2]), svc: "bkt", view: "q", rng: "yq", from: "", to: "" }, period: "2025-2" },
  ];

  const kpiKeys = [
    ["b2_xn", "Người XN HIV"],
    ["b2_duong", "Người XN HIV (+)"],
    ["b4_dang_dt", "BN đang ĐT ARV"],
    ["b3_dang_dt", "BN đang ĐT Methadone"],
    ["b8_dang_dt", "KH đang ĐT PrEP"],
    ["b9_nguoi_tt", "Lượt người TT"],
  ];

  for (const sc of scenarios) {
    if (sc.years) sc.state.years = new Set(sc.years);
    orig.state.nw = sc.state.nw;
    orig.state.old = sc.state.old;
    orig.state.view = sc.state.view;

    const origUs = orig.scopeUnits();
    const modBundle = eng.computeKpis(sc.state);
    assert.strictEqual(modBundle.lp, sc.period, `${sc.name}: unexpected latest period ${modBundle.lp}`);

    const origCur = orig.aggUnits(origUs, sc.period);
    const origPrev = orig.aggUnits(origUs, orig.prevP(sc.period));

    for (const [k, label] of kpiKeys) {
      const kpi = modBundle.kpis.find((x) => x.key === k);
      const ov = orig.G(origCur, k);
      const opv = orig.G(origPrev, k);
      const od = ov != null && opv ? ((ov - opv) / opv) * 100 : null;
      assert.strictEqual(kpi.value, ov, `${sc.name} [${k}] value mismatch`);
      assert.strictEqual(kpi.prevValue, opv, `${sc.name} [${k}] prevValue mismatch`);
      assert.ok(approxEq(kpi.deltaPct, od, 1e-6), `${sc.name} [${k}] deltaPct mismatch`);
      rows.push({
        Scenario: sc.name,
        Period: sc.period,
        KPI: label,
        Module: kpi.value,
        Original: ov,
        Match: "PASS",
      });
    }

    const modBal = eng.arvBalance(modBundle.R[sc.period]);
    const origBal = orig.arvBalance(origCur);
    assert.strictEqual(modBal, origBal, `${sc.name}: ARV balance mismatch`);
  }

  // Year view checks (2025 full year + 2026 partial year)
  orig.state.nw = "";
  orig.state.old = "";
  const allUs = orig.scopeUnits();
  for (const y of [2025, 2026]) {
    const modY = eng.aggYear(eng.scopeUnits({ nw: "", old: "" }), y);
    const origY = orig.aggYear(allUs, y);
    for (const [k, label] of kpiKeys) {
      assert.strictEqual(modY[k] ?? null, origY[k] ?? null, `Year ${y} [${k}] mismatch`);
      assert.strictEqual(modY.__st[k] ?? null, origY.__st[k] ?? null, `Year ${y} [${k}] status mismatch`);
      rows.push({
        Scenario: `Toàn KVPN – Năm ${y}`,
        Period: `Y${y} (${modY.__qs.join(",")})`,
        KPI: label,
        Module: modY[k] ?? modY.__st[k],
        Original: origY[k] ?? origY.__st[k],
        Match: "PASS",
      });
    }
  }

  // Upload + resetData round-trip check
  const beforeCount = eng.getRows().size;
  eng.addUploadedRows([["Hồ Chí Minh", "", "2027-1", eng.KEYS.map((_, i) => (i === 0 ? 999 : null))]]);
  assert.strictEqual(eng.getUploadedCount(), 1, "Expected 1 uploaded row");
  assert.strictEqual(eng.getRows().size, beforeCount + 1, "Expected row count to increment");
  eng.resetData();
  assert.strictEqual(eng.getUploadedCount(), 0, "Expected uploaded count 0 after reset");
  assert.strictEqual(eng.getRows().size, beforeCount, "Expected row count restored after reset");

  // getTreatmentTotals pure read check: TP. Hồ Chí Minh, Q3-2026 (2026-3) vs manual sum
  assert.strictEqual(typeof mod.getTreatmentTotals, "function", "HEADTT05.getTreatmentTotals must be exported");
  const idxDangDt = eng.DATA.keys.indexOf("b4_dang_dt");
  const idxTlvrXn = eng.DATA.keys.indexOf("b4_tlvr12_xn");
  const idxTlvrUc = eng.DATA.keys.indexOf("b4_tlvr12_ucche");
  const hcmUnitIndices = new Set(
    eng.DATA.units.map((u, i) => (u.new === "Hồ Chí Minh" ? i : -1)).filter((i) => i >= 0),
  );
  const manualSum = (period) => {
    let dangDt = 0;
    let tlvrXn = 0;
    let tlvrUc = 0;
    for (const [uIdx, p, vals] of eng.DATA.rows) {
      if (p !== period || !hcmUnitIndices.has(uIdx)) continue;
      if (vals[idxDangDt] != null) dangDt += vals[idxDangDt];
      if (vals[idxTlvrXn] != null) tlvrXn += vals[idxTlvrXn];
      if (vals[idxTlvrUc] != null) tlvrUc += vals[idxTlvrUc];
    }
    return { dangDt, tlvrXn, tlvrUc };
  };
  const manualHcmQ3_2026 = manualSum("2026-3");
  const hcmQ3_2026 = mod.getTreatmentTotals({ provinces: ["TP. Hồ Chí Minh"], period: "2026-3" });
  assert.strictEqual(hcmQ3_2026.hasData, true);
  assert.strictEqual(hcmQ3_2026.period, "2026-3");
  assert.strictEqual(hcmQ3_2026.periodLabel, "Quý 3/2026");
  assert.strictEqual(hcmQ3_2026.treated, manualHcmQ3_2026.dangDt);
  assert.strictEqual(hcmQ3_2026.viralTested, manualHcmQ3_2026.tlvrXn);
  assert.strictEqual(hcmQ3_2026.suppressed, manualHcmQ3_2026.tlvrUc);
  assert.strictEqual(hcmQ3_2026.treated, 61970);
  assert.strictEqual(hcmQ3_2026.viralTested, 15615);
  assert.strictEqual(hcmQ3_2026.suppressed, 15284);
  assert.deepStrictEqual([...hcmQ3_2026.provinces], ["TP. Hồ Chí Minh"]);
  assert.deepStrictEqual([...hcmQ3_2026.missingProvinces], []);

  const manualHcmQ2_2024 = manualSum("2024-2");
  const hcmQ2_2024 = mod.getTreatmentTotals({ provinces: ["Hồ Chí Minh"], period: "2024-2" });
  assert.strictEqual(hcmQ2_2024.treated, manualHcmQ2_2024.dangDt);
  assert.strictEqual(hcmQ2_2024.viralTested, manualHcmQ2_2024.tlvrXn);
  assert.strictEqual(hcmQ2_2024.suppressed, manualHcmQ2_2024.tlvrUc);
  assert.strictEqual(hcmQ2_2024.treated, 55213);
  assert.strictEqual(hcmQ2_2024.units.length, 3);

  const mixed = mod.getTreatmentTotals({ provinces: ["TP. Hồ Chí Minh", "Hà Nội"], period: "2026-3" });
  assert.strictEqual(mixed.hasData, true);
  assert.strictEqual(mixed.treated, 61970);
  assert.deepStrictEqual([...mixed.provinces], ["TP. Hồ Chí Minh"]);
  assert.deepStrictEqual([...mixed.missingProvinces], ["Hà Nội"]);
  const missingOnly = mod.getTreatmentTotals({ provinces: ["Hà Nội"], period: "2026-3" });
  assert.strictEqual(missingOnly.hasData, false);
  assert.strictEqual(missingOnly.treated, null);
  assert.deepStrictEqual([...missingOnly.missingProvinces], ["Hà Nội"]);

  console.log(
    `TT05 KVPN Regression (testdata/tt05-kvpn): ${rows.length} KPI checks + ARV balance + Year rules + getTreatmentTotals PASS.`,
  );
  console.table(rows);
}

function runEmptyAndScopeAndImportChecks() {
  const mod = loadModuleEngine();
  const eng = mod.engine;

  // 0. Empty DATA initialization must produce 0 errors
  assert.strictEqual(eng.KEYS.length, 115, "Expected 115 TT05 indicator keys");
  assert.strictEqual(eng.getRows().size, 0, "Default build must have 0 embedded rows");
  assert.strictEqual(eng.getPeriods().length, 0, "Default build must have 0 embedded periods");
  const emptyStatus = eng.getScopeDataStatus({ id: "TINH", area: { provinceCode: "01", provinceName: "Hà Nội" } });
  assert.strictEqual(emptyStatus.hasAnyData, false);
  assert.strictEqual(emptyStatus.hasScopeData, false);
  const emptyKpis = eng.computeKpis({ nw: "Hà Nội", old: "", years: new Set(), qs: new Set([1, 2, 3, 4]), svc: "bkt", view: "q", rng: "5", from: "", to: "" });
  assert.strictEqual(emptyKpis.lp, null);
  assert.deepStrictEqual([...emptyKpis.kpis], []);
  const emptyTotals = mod.getTreatmentTotals({ provinces: ["Hà Nội"] });
  assert.strictEqual(emptyTotals.hasData, false);
  assert.strictEqual(emptyTotals.treated, null);

  // 1. OLD2NEW_ALL matches src/data/maprows.json (63 old -> 34 new)
  const expectedOld2New = buildOld2NewFromMaprows();
  assert.strictEqual(Object.keys(expectedOld2New).length, 63, "Expected exactly 63 old provinces in maprows.json");
  assert.strictEqual(new Set(Object.values(expectedOld2New)).size, 34, "Expected exactly 34 new provinces in maprows.json");
  assert.deepStrictEqual({ ...mod.OLD2NEW_ALL }, expectedOld2New, "HEADTT05.OLD2NEW_ALL must match maprows.json 1:1");

  // 2. Pre-merger 63 old provinces + variants
  const oldVariants = {
    "Hồ Chí Minh": "TP. Hồ Chí Minh",
    "Huế": "Thừa Thiên - Huế",
    "Bà Rịa - Vũng Tàu": "Bà Rịa Vũng Tàu",
    "Đắk Lắk": "Đăk Lăk",
    "Đắk Nông": "Đăk Nông",
    "Hoà Bình": "Hòa Bình",
    "Khánh Hòa": "Khánh Hoà",
    "Thanh Hóa": "Thanh Hoá",
    "Hà Giang": "Tỉnh Hà Giang",
    "Cần Thơ": "Thành phố Cần Thơ",
    "Hà Nội": "TP.Hà Nội",
    "Quảng Ninh": "Qua\u0309ng Ninh",
  };
  const expectedByNew = new Map();
  const preMergerRowsInput = Object.entries(expectedOld2New).map(([oldName, newName], idx) => {
    const treated = 1000 + (idx + 1) * 37;
    const viralTested = 500 + (idx + 1) * 19;
    const suppressed = 450 + (idx + 1) * 17;
    const agg = expectedByNew.get(newName) || { treated: 0, viralTested: 0, suppressed: 0, count: 0 };
    agg.treated += treated;
    agg.viralTested += viralTested;
    agg.suppressed += suppressed;
    agg.count += 1;
    expectedByNew.set(newName, agg);
    return { name: oldVariants[oldName] || oldName, bkt: 10 + idx, treated, viralTested, suppressed };
  });
  const preWb = buildSyntheticTt05Workbook("Quý 1 - Năm 2025", preMergerRowsInput, eng.META.cols);
  const preParsed = eng.parseWorkbook(preWb, XLSX);
  assert.deepStrictEqual([...preParsed.filter((r) => r && r.err)], [], "Pre-merger 63-province workbook must have 0 errors");
  assert.strictEqual(preParsed.length, 63);
  eng.addUploadedRows(preParsed);
  for (const [newName, exp] of expectedByNew.entries()) {
    const totals = mod.getTreatmentTotals({ provinces: [newName], period: "2025-1" });
    assert.strictEqual(totals.hasData, true);
    assert.strictEqual(totals.treated, exp.treated);
    assert.strictEqual(totals.viralTested, exp.viralTested);
    assert.strictEqual(totals.suppressed, exp.suppressed);
    assert.strictEqual(totals.units.length, exp.count);
  }
  const hueWb = buildSyntheticTt05Workbook(
    "Quý 2 - Năm 2025",
    [{ name: "Thừa Thiên Huế", bkt: 5, treated: 321, viralTested: 210, suppressed: 199 }],
    eng.META.cols,
  );
  const hueParsed = eng.parseWorkbook(hueWb, XLSX);
  assert.strictEqual(hueParsed.length, 1);
  assert.strictEqual(hueParsed[0][0], "Huế");
  assert.strictEqual(hueParsed[0][1], "Huế");
  eng.resetData();

  // 3. Cumulative report rejection
  for (const label of ["6 tháng năm 2026", "9 tháng năm 2026", "12 tháng năm 2025", "Năm 2025"]) {
    const cumWb = buildSyntheticTt05Workbook(
      label,
      [{ name: "Hà Nội", bkt: 10, treated: 5000, viralTested: 4000, suppressed: 3900 }],
      eng.META.cols,
    );
    const expectedMsg = `File này là báo cáo lũy kế ${label} – app chỉ nhận báo cáo theo QUÝ (nhãn ‘Quý q - Năm yyyy’). Vui lòng xuất từng quý từ phần mềm TT05.`;
    assert.throws(
      () => eng.parseWorkbook(cumWb, XLSX),
      (err) => {
        assert.strictEqual(err.message, expectedMsg);
        return true;
      },
    );
  }
  const emptyPeriodWb = buildSyntheticTt05Workbook(
    "Báo cáo không có nhãn kỳ",
    [{ name: "Hà Nội", bkt: 1, treated: 100, viralTested: 80, suppressed: 75 }],
    eng.META.cols,
  );
  assert.throws(() => eng.parseWorkbook(emptyPeriodWb, XLSX), /không đọc được dòng số liệu hợp lệ/i);
  const zeroDataWb = buildSyntheticTt05Workbook("Quý 4 - Năm 2026", [], eng.META.cols);
  assert.throws(() => eng.parseWorkbook(zeroDataWb, XLSX), /không đọc được dòng số liệu hợp lệ/i);

  // 4. Post-merger 34 provinces + Tier scope verification (TINH Hà Nội, VIEN IPNT, TW)
  const newProvinces = [...new Set(Object.values(expectedOld2New))].sort((a, b) => a.localeCompare(b, "vi"));
  const postRowsInput = newProvinces.map((nw, idx) => ({
    name: nw,
    bkt: 20 + idx,
    treated: 2000 + (idx + 1) * 53,
    viralTested: 1200 + (idx + 1) * 29,
    suppressed: 1100 + (idx + 1) * 23,
  }));
  const postWb = buildSyntheticTt05Workbook("Quý 3 - Năm 2026", postRowsInput, eng.META.cols);
  const postParsed = eng.parseWorkbook(postWb, XLSX);
  assert.strictEqual(postParsed.length, 34);
  eng.addUploadedRows(postParsed);

  // 4a. TINH Hà Nội (01)
  const tierHN = { id: "TINH", area: { provinceCode: "01", provinceName: "Hà Nội" } };
  eng.setTier(tierHN);
  const hnOpts = eng.getPrimaryUnitOptions();
  assert.deepStrictEqual([...hnOpts.provinces], ["Hà Nội"], "TINH Hà Nội must only expose Hà Nội in primary selector");
  assert.strictEqual(hnOpts.hasAllOption, false);
  const hnCmp = eng.computeComparison("2026-3", false);
  assert.strictEqual(hnCmp.show, true);
  assert.strictEqual(hnCmp.primary.canonical, "Hà Nội");
  assert.strictEqual(hnCmp.region.instituteId, "NIHE");
  assert.strictEqual(hnCmp.region.count, 18, "NIHE region must sum all 18 provinces");
  assert.strictEqual(hnCmp.region.total, 18);
  assert.ok(hnCmp.region.label.includes("Vùng Viện VSDT Trung ương"), "Expected NIHE region label, got: " + hnCmp.region.label);
  assert.strictEqual(hnCmp.national.count, 34);
  assert.strictEqual(hnCmp.national.isFull34, true);
  assert.strictEqual(hnCmp.national.label, "Cả nước");
  assert.ok(hnCmp.region.data.b4_dang_dt > hnCmp.primary.data.b4_dang_dt);
  assert.ok(hnCmp.national.data.b4_dang_dt > hnCmp.region.data.b4_dang_dt);

  // 4b. VIEN Pasteur Nha Trang (IPNT): exactly 5 provinces
  const tierIpnt = { id: "VIEN", area: { institute: "IPNT" } };
  eng.setTier(tierIpnt);
  const ipntOpts = eng.getPrimaryUnitOptions();
  assert.strictEqual(ipntOpts.provinces.length, 5, "IPNT must have exactly 5 provinces");
  assert.deepStrictEqual(
    [...ipntOpts.provinces].sort((a, b) => a.localeCompare(b, "vi")),
    ["Đà Nẵng", "Huế", "Khánh Hòa", "Quảng Ngãi", "Quảng Trị"].sort((a, b) => a.localeCompare(b, "vi")),
  );
  const ipntCmp = eng.computeComparison("2026-3", false);
  assert.strictEqual(ipntCmp.region.count, 5);
  assert.strictEqual(ipntCmp.region.total, 5);
  assert.strictEqual(ipntCmp.national.count, 34);
  assert.strictEqual(ipntCmp.national.label, "Cả nước");

  // 4c. TW: 34 provinces, 4 Institute groups
  const tierTw = { id: "TW", area: {} };
  eng.setTier(tierTw);
  const twOpts = eng.getPrimaryUnitOptions();
  assert.strictEqual(twOpts.provinces.length, 34, "TW must have 34 provinces");
  assert.strictEqual(twOpts.groups.length, 4, "TW must group into 4 institutes");
  assert.deepStrictEqual(
    [...twOpts.groups].map((g) => g.provinces.length),
    [18, 5, 3, 8],
    "4 institutes must partition 34 provinces as 18/5/3/8",
  );
  const twCmp = eng.computeComparison("2026-3", false);
  assert.strictEqual(twCmp.institutes.length, 4);
  const sumInstTreated = twCmp.institutes.reduce((acc, it) => acc + it.data.b4_dang_dt, 0);
  assert.strictEqual(sumInstTreated, twCmp.national.data.b4_dang_dt, "Sum of 4 institutes must equal national total");

  // 4d. Partial file (< 34 provinces) must annotate "n/34 tỉnh có số liệu" and out-of-scope detection
  eng.resetData();
  const partialWb = buildSyntheticTt05Workbook(
    "Quý 3 - Năm 2026",
    [
      { name: "Thành phố Hà Nội", bkt: 50, treated: 5000, viralTested: 3000, suppressed: 2900 },
      { name: "Thành phố Hải Phòng", bkt: 30, treated: 3000, viralTested: 1800, suppressed: 1750 },
    ],
    eng.META.cols,
  );
  eng.addUploadedRows(eng.parseWorkbook(partialWb, XLSX));
  eng.setTier(tierHN);
  const partialCmp = eng.computeComparison("2026-3", false);
  assert.strictEqual(partialCmp.national.isFull34, false);
  assert.strictEqual(partialCmp.national.label, "2/34 tỉnh có số liệu");
  assert.strictEqual(partialCmp.region.count, 2);
  assert.strictEqual(partialCmp.region.total, 18);

  // Out-of-scope check: TINH TP.HCM when file only has Hà Nội & Hải Phòng
  const hcmMissingStatus = eng.getScopeDataStatus({ id: "TINH", area: { provinceCode: "79", provinceName: "TP. Hồ Chí Minh" } });
  assert.strictEqual(hcmMissingStatus.hasAnyData, true);
  assert.strictEqual(hcmMissingStatus.hasScopeData, false);
  eng.resetData();

  // 5. Verify generated synth workbooks (if present in testdata/synth/)
  const synthExpectedPath = join(root, "testdata/synth/tt05_expected.json");
  if (existsSync(synthExpectedPath)) {
    const synthExp = JSON.parse(readFileSync(synthExpectedPath, "utf8"));
    for (const [period, fname] of Object.entries(synthExp.files)) {
      const fpath = join(root, "testdata/synth", fname);
      assert.ok(existsSync(fpath), "Missing synth TT05 workbook: " + fpath);
      const wb = XLSX.read(readFileSync(fpath), { type: "buffer" });
      const parsed = eng.parseWorkbook(wb, XLSX);
      assert.deepStrictEqual([...parsed.filter((r) => r && r.err)], [], `Synth ${fname} must parse with 0 errors`);
      assert.strictEqual(parsed.length, synthExp.periods[period].provinceCount);
      eng.addUploadedRows(parsed);
    }
    eng.setTier(tierTw);
    const q3 = synthExp.periods["2026-3"];
    const hcmSynth = mod.getTreatmentTotals({ provinces: ["TP. Hồ Chí Minh"], period: "2026-3" });
    assert.strictEqual(hcmSynth.treated, q3.byNew["Hồ Chí Minh"].b4_dang_dt);
    assert.strictEqual(hcmSynth.viralTested, q3.byNew["Hồ Chí Minh"].b4_tlvr12_xn);
    assert.strictEqual(hcmSynth.suppressed, q3.byNew["Hồ Chí Minh"].b4_tlvr12_ucche);
    const twQ3 = eng.aggUnits(eng.scopeUnits({ nw: "", old: "" }), "2026-3");
    assert.strictEqual(twQ3.b4_dang_dt, q3.national.b4_dang_dt);
    assert.strictEqual(eng.arvBalance(twQ3), 0, "Synth Q3/2026 national ARV balance must be 0");
    eng.resetData();
  }

  console.log(
    "TT05 Scope & Empty & Synth Checks: empty init, 63->34 maprows parity, cumulative rejection, TINH Hà Nội (NIHE+national), VIEN IPNT (5 provinces), TW (34 provinces / 4 institutes), partial n/34 label, synth workbooks PASS.",
  );
}

try {
  runKvpnRegressionChecks();
  runEmptyAndScopeAndImportChecks();
} catch (err) {
  console.error("test-tt05 FAIL:", err.message || err);
  process.exitCode = 1;
}
