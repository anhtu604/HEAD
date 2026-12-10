"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");

function loadKvpnHarness() {
  const source = fs.readFileSync(path.join(root, "src", "app.js"), "utf8");
  const tiersJson = JSON.parse(fs.readFileSync(path.join(root, "src", "tiers", "tiers.json"), "utf8"));
  const beforeUi = source.indexOf("  const chartExcelReportButton =");
  assert.ok(beforeUi > 0, "Locate app code before shell event wiring");

  const nodes = new Map();
  const makeNode = (id) => ({
    id,
    value: "",
    hidden: false,
    disabled: false,
    readOnly: false,
    placeholder: "",
    textContent: "",
    parentElement: { hidden: false },
    closest: () => ({
      querySelector: (sel) => (sel === "h3" ? getEl("kvpnTitle") : null),
    }),
  });
  const getEl = (id) => {
    if (!nodes.has(id)) nodes.set(id, makeNode(id));
    return nodes.get(id);
  };

  const document = {
    activeElement: null,
    addEventListener() {},
    querySelectorAll: () => [],
    getElementById: getEl,
  };

  const ctxObj = {
    __HEAD_TIERS_DATA__: tiersJson,
    document,
    Date,
    console,
    clearTimeout,
    setTimeout,
    setImmediate,
    Uint8Array,
    ArrayBuffer,
  };
  vm.createContext(ctxObj);
  vm.runInContext("globalThis.window = globalThis;", ctxObj);
  vm.runInContext(fs.readFileSync(path.join(root, "src", "vendor", "xlsx.js"), "utf8"), ctxObj);
  vm.runInContext(fs.readFileSync(path.join(root, "src", "vendor", "pptxgen.js"), "utf8"), ctxObj);
  vm.runInContext(
    source.slice(0, beforeUi) +
      `
      window.kvpnTest = {
        setData(records, cutoff) {
          j = dt = records;
          z = cutoff;
          Q = {};
        },
        setTier(tier) {
          window.HEADTier = tier;
          applyTierUiToShell(tier);
          Q = {};
        },
        prepareAndApply(period) {
          Object.assign(pendingPeriod, period);
          Pt();
          applyFilters(false);
        },
        read() {
          const { A: totals, bench } = mn();
          const ctx = En(bench, totals);
          ctx.bench = bench;
          return {
            ctx,
            charts: ri(totals, ctx),
            excelSpecs: chartExcelSpecs("kvpnChart"),
          };
        },
        buildXlsx(spec) {
          return buildChartXlsx(window.XLSX, window.JSZip, {
            charts: [spec],
            filters: [["Tỉnh/TP", "TP. Hồ Chí Minh"]],
            cutoff: "17/09/2026",
            exportedAt: "09/12/2026 12:00:00",
          });
        },
        paSource: pa,
        colors: O,
      };
    })();`,
    ctxObj,
  );

  return { app: ctxObj.kvpnTest, getEl, document, JSZip: ctxObj.JSZip };
}

function makeSampleRecords() {
  const mk = (year, month, day, province, commune, status, deathDate = null) => ({
    flags: [],
    year: String(year),
    month,
    dxDate: new Date(year, month - 1, day),
    birthYear: 1990,
    deathDate,
    deathYear: deathDate ? String(deathDate.getFullYear()) : null,
    deathMonth: deathDate ? deathDate.getMonth() + 1 : null,
    deathAge: deathDate ? "30–44" : null,
    status,
    sex: "Nam",
    age: "25–49",
    route: "Tình dục",
    risk: "MSM",
    commune,
    communeKey: `${province}|${commune}`,
    province,
    provinceCode: province.includes("Hồ Chí Minh") ? "79" : "01",
    communeCode: commune.includes("Bến Thành") ? "001" : "002",
    region: "Khu vực Mẫu",
  });
  return [
    mk(2025, 3, 10, "TP. Hồ Chí Minh", "Phường Bến Thành", "Còn sống"),
    mk(2025, 6, 15, "TP. Hồ Chí Minh", "Phường Bến Thành", "Tử vong", new Date(2025, 9, 1)),
    mk(2026, 2, 20, "TP. Hồ Chí Minh", "Phường Tân Sơn Nhất", "Còn sống"),
    mk(2025, 4, 12, "Thành phố Hà Nội", "Phường Ba Đình", "Còn sống"),
  ];
}

async function run() {
  const { app, getEl, JSZip } = loadKvpnHarness();
  const records = makeSampleRecords();
  const cutoffT = new Date(2026, 8, 17); // 17/09/2026

  const natAlive = getEl("natAlive");
  const natDead = getEl("natDead");
  const natDate = getEl("natDate");
  const regAlive = getEl("kvpnAlive");
  const regDead = getEl("kvpnDead");
  const regDate = getEl("kvpnDate");
  const titleEl = getEl("kvpnTitle");
  const regLevelEl = getEl("kvpnLevelLabel");
  const natRow = getEl("natInputs");
  const regRow = getEl("kvpnInputs");
  const regDateWrap = getEl("kvpnDateWrap");

  // 1. Tỉnh thuộc Pasteur HCM (TP.HCM, 79): điền sẵn số KVPN, ô cả nước trống, chỉ hiện 2 cột Khu vực -> Tỉnh
  app.setData(records, cutoffT);
  app.setTier({
    id: "TINH",
    area: { provinceCode: "79", provinceName: "TP. Hồ Chí Minh" },
    config: { scope: { legacyVariant: "TINH" } },
  });
  app.prepareAndApply({ y1: 2025, y2: 2026, m1: 1, m2: 9, comparison: "same", years: [2025, 2026] });

  assert.equal(titleEl.textContent, "Số HIV còn sống, tử vong: Tỉnh so với khu vực và cả nước");
  assert.equal(regLevelEl.textContent, "KVPN (Pasteur TP.HCM · 8 tỉnh)");
  assert.equal(regAlive.value, "151394", "Pasteur HCM province must prefill KVPN alive=151394");
  assert.equal(regDead.value, "47977", "Pasteur HCM province must prefill KVPN dead=47977");
  assert.equal(natAlive.value, "", "National alive must default to empty");
  assert.equal(natDead.value, "", "National dead must default to empty");
  assert.equal(natRow.hidden, false);
  assert.equal(regRow.hidden, false);

  // Case: Chỉ khu vực + ô ngày trống mặc định bằng T
  regDate.value = "";
  natDate.value = "";
  const regOnly = app.read();
  assert.equal(regDate.value, "2026-09-17", "Blank region ref date must auto-fill with cutoff T");
  assert.equal(natDate.value, "2026-09-17", "Blank national ref date must auto-fill with cutoff T");
  assert.equal(regOnly.ctx.kvpn.missing, false);
  assert.equal(regOnly.charts.kvpnChart.series.length, 2, "Only region filled -> hide national, draw 2 columns");
  assert.equal(regOnly.charts.kvpnChart.series[0].name, "KVPN (Pasteur TP.HCM · 8 tỉnh)");
  assert.deepEqual(Array.from(regOnly.charts.kvpnChart.series[0].data), [151394, 47977]);
  assert.equal(regOnly.charts.kvpnChart.series[0].labels, undefined, "Region has no % cả nước when national absent");
  assert.equal(regOnly.charts.kvpnChart.series[1].name, "TP. Hồ Chí Minh (theo bộ lọc)");
  assert.equal(regOnly.charts.kvpnChart.series[1].labels[0], "2 (0,0% khu vực)");
  assert.equal(regOnly.charts.kvpnChart.periodNote, "Tính tại 17/09/2026");
  assert.equal(regOnly.charts.kvpnChart.warnNote, undefined);

  // 2. Đủ 3 cấp: Cả nước -> Khu vực -> Tỉnh
  natAlive.value = "250000";
  natDead.value = "110000";
  natDate.value = "2026-09-17";
  regDate.value = "2026-09-17";
  const all3 = app.read();
  assert.equal(all3.ctx.kvpn.missing, false);
  assert.equal(all3.charts.kvpnChart.series.length, 3, "All 3 levels -> 3 columns");
  assert.equal(all3.charts.kvpnChart.series[0].name, "Cả nước");
  assert.equal(all3.charts.kvpnChart.series[1].name, "KVPN (Pasteur TP.HCM · 8 tỉnh)");
  assert.equal(all3.charts.kvpnChart.series[2].name, "TP. Hồ Chí Minh (theo bộ lọc)");
  assert.deepEqual(Array.from(all3.charts.kvpnChart.series[0].data), [250000, 110000]);
  assert.deepEqual(Array.from(all3.charts.kvpnChart.series[1].data), [151394, 47977]);
  assert.deepEqual(Array.from(all3.charts.kvpnChart.series[2].data), [2, 1]);
  assert.equal(all3.charts.kvpnChart.series[1].labels[0], "151.394 (60,6% cả nước)");
  assert.equal(all3.charts.kvpnChart.series[1].labels[1], "47.977 (43,6% cả nước)");
  assert.equal(all3.charts.kvpnChart.series[2].labels[0], "2 (0,0% khu vực · 0,0% cả nước)");
  assert.equal(all3.charts.kvpnChart.series[2].labels[1], "1 (0,0% khu vực · 0,0% cả nước)");
  assert.equal(all3.charts.kvpnChart.series[0].color, app.colors.cmpNational);
  assert.equal(all3.charts.kvpnChart.series[1].color, app.colors.cmpRegion);
  assert.equal(all3.charts.kvpnChart.series[2].color, app.colors.cmpLocal);
  assert.equal(all3.charts.kvpnChart.periodNote, "Tính tại 17/09/2026");
  assert.equal(all3.charts.kvpnChart.warnNote, undefined);

  // 3. Mỗi cấp một ngày tham chiếu khác nhau: khu vực lệch 5 ngày, cả nước lệch 79 ngày (<= 90 ngày -> không cảnh báo)
  regDate.value = "2026-09-12"; // diff 5d
  natDate.value = "2026-06-30"; // diff 79d
  const diffMultiOk = app.read();
  assert.equal(
    diffMultiOk.charts.kvpnChart.periodNote,
    "Tỉnh tính tại 17/09/2026; khu vực tại 12/09/2026 (lệch 5 ngày); cả nước tại 30/06/2026 (lệch 79 ngày)",
  );
  assert.equal(diffMultiOk.charts.kvpnChart.warnNote, undefined);
  assert.equal(
    diffMultiOk.excelSpecs[0].note,
    "Tỉnh tính tại 17/09/2026; khu vực tại 12/09/2026 (lệch 5 ngày); cả nước tại 30/06/2026 (lệch 79 ngày)",
  );

  // Boundary: đúng 90 ngày (19/06/2026) -> không cảnh báo
  natDate.value = "2026-06-19"; // diff 90d
  const diff90 = app.read();
  assert.equal(diff90.ctx.kvpn.national.diffDays, 90);
  assert.equal(diff90.ctx.kvpn.stale, false);
  assert.equal(diff90.charts.kvpnChart.warnNote, undefined);

  // Một cấp lệch hơn 90 ngày: khu vực lệch 5 ngày, cả nước lệch 120 ngày -> cảnh báo nêu đúng "cả nước"
  natDate.value = "2026-05-20"; // diff 120d
  const diffNatStale = app.read();
  assert.equal(diffNatStale.ctx.kvpn.region.diffDays, 5);
  assert.equal(diffNatStale.ctx.kvpn.national.diffDays, 120);
  assert.equal(diffNatStale.ctx.kvpn.stale, true);
  assert.deepEqual(Array.from(diffNatStale.ctx.kvpn.staleLevels), ["cả nước"]);
  assert.equal(
    diffNatStale.charts.kvpnChart.periodNote,
    "Tỉnh tính tại 17/09/2026; khu vực tại 12/09/2026 (lệch 5 ngày); cả nước tại 20/05/2026 (lệch 120 ngày)",
  );
  assert.equal(
    diffNatStale.charts.kvpnChart.warnNote,
    "Số tham chiếu cả nước cách mốc báo cáo hơn 90 ngày, so sánh chỉ mang tính tham khảo",
  );
  assert.equal(
    diffNatStale.excelSpecs[0].note,
    "Tỉnh tính tại 17/09/2026; khu vực tại 12/09/2026 (lệch 5 ngày); cả nước tại 20/05/2026 (lệch 120 ngày) · Số tham chiếu cả nước cách mốc báo cáo hơn 90 ngày, so sánh chỉ mang tính tham khảo",
  );

  // Verify native Excel chart XML carries 3 series, custom <c:dLbls>, and date+warning note
  const xlsxBytes = await app.buildXlsx(diffNatStale.excelSpecs[0]);
  const xlsxZip = await JSZip.loadAsync(xlsxBytes);
  const chartXml = await xlsxZip.file("xl/charts/chart1.xml").async("string");
  assert.equal((chartXml.match(/<c:ser>/g) || []).length, 3, "Excel native chart must have 3 <c:ser>");
  assert.ok(chartXml.includes("151.394 (60,6% cả nước)"), "Excel native chart must include region % cả nước dLbl");
  assert.ok(chartXml.includes("2 (0,0% khu vực · 0,0% cả nước)"), "Excel native chart must include province multi-% dLbl");
  const sheet2Xml = await xlsxZip.file("xl/worksheets/sheet2.xml").async("string");
  assert.ok(sheet2Xml.includes("khu vực tại 12/09/2026 (lệch 5 ngày)"), "Excel sheet must include per-level date note");
  assert.ok(sheet2Xml.includes("Số tham chiếu cả nước cách mốc báo cáo hơn 90 ngày"), "Excel sheet must include stale warning");

  // Cả hai cấp lệch >90 ngày -> cảnh báo nêu cả "khu vực và cả nước"
  regDate.value = "2026-06-18"; // diff 91d
  const diffBothStale = app.read();
  assert.deepEqual(Array.from(diffBothStale.ctx.kvpn.staleLevels), ["khu vực", "cả nước"]);
  assert.equal(
    diffBothStale.charts.kvpnChart.warnNote,
    "Số tham chiếu khu vực và cả nước cách mốc báo cáo hơn 90 ngày, so sánh chỉ mang tính tham khảo",
  );

  // 4. Chỉ cả nước (xóa khu vực) -> ẩn cột Khu vực, chỉ vẽ Cả nước -> Tỉnh; cảnh báo chỉ nêu cả nước
  regAlive.value = "";
  regDead.value = "47977";
  const natOnly = app.read();
  assert.equal(natOnly.ctx.kvpn.missing, false);
  assert.equal(natOnly.charts.kvpnChart.series.length, 2, "Only national filled -> hide region, draw 2 columns");
  assert.equal(natOnly.charts.kvpnChart.series[0].name, "Cả nước");
  assert.equal(natOnly.charts.kvpnChart.series[1].name, "TP. Hồ Chí Minh (theo bộ lọc)");
  assert.equal(natOnly.charts.kvpnChart.series[1].labels[0], "2 (0,0% cả nước)");
  assert.equal(
    natOnly.charts.kvpnChart.periodNote,
    "Tỉnh tính tại 17/09/2026; cả nước tại 20/05/2026 (lệch 120 ngày)",
  );
  assert.equal(
    natOnly.charts.kvpnChart.warnNote,
    "Số tham chiếu cả nước cách mốc báo cáo hơn 90 ngày, so sánh chỉ mang tính tham khảo",
  );

  // 5. Thiếu cả hai cấp -> hiện dòng nhắc đúng câu chữ
  natAlive.value = "";
  natDead.value = "";
  regAlive.value = "";
  regDead.value = "";
  const missBoth = app.read();
  assert.equal(missBoth.ctx.kvpn.missing, true);
  assert.equal(missBoth.charts.kvpnChart.series.length, 0);
  assert.equal(
    missBoth.charts.kvpnChart.note,
    "Nhập số còn sống và số tử vong của cả nước hoặc khu vực để so sánh",
  );
  assert.equal(missBoth.charts.kvpnChart.warnNote, undefined);

  // Auto-date follows cutoff T when user did not customize dates
  regAlive.value = "151394";
  regDead.value = "47977";
  regDate.value = "";
  natDate.value = "";
  app.read();
  assert.equal(regDate.value, "2026-09-17");
  assert.equal(natDate.value, "2026-09-17");
  app.setData(records, new Date(2026, 7, 20)); // 20/08/2026
  app.read();
  assert.equal(regDate.value, "2026-08-20", "Auto-filled region date must follow updated cutoff T");
  assert.equal(natDate.value, "2026-08-20", "Auto-filled national date must follow updated cutoff T");
  app.setData(records, cutoffT);

  // 6. Tỉnh phía Bắc (Hà Nội, 01): nhãn "Khu vực miền Bắc (VSDT TW · 18 tỉnh)", ô trống
  app.setTier({
    id: "TINH",
    area: { provinceCode: "01", provinceName: "Thành phố Hà Nội" },
    config: { scope: { legacyVariant: "TINH" } },
  });
  assert.equal(titleEl.textContent, "Số HIV còn sống, tử vong: Tỉnh so với khu vực và cả nước");
  assert.equal(regLevelEl.textContent, "Khu vực miền Bắc (VSDT TW · 18 tỉnh)");
  assert.equal(regAlive.value, "", "Northern province must have blank region alive");
  assert.equal(regDead.value, "", "Northern province must have blank region dead");
  assert.equal(natAlive.value, "", "Northern province must have blank national alive");
  assert.equal(natDead.value, "", "Northern province must have blank national dead");
  const hnEmpty = app.read();
  assert.equal(hnEmpty.ctx.kvpn.missing, true);
  assert.equal(
    hnEmpty.charts.kvpnChart.note,
    "Nhập số còn sống và số tử vong của cả nước hoặc khu vực để so sánh",
  );

  // Nhập số khu vực miền Bắc lệch 100 ngày -> vẽ 2 cột + cảnh báo nêu khu vực
  regAlive.value = "80000";
  regDead.value = "20000";
  regDate.value = "2026-06-09"; // diff 100d
  const hnReg = app.read();
  assert.equal(hnReg.charts.kvpnChart.series.length, 2);
  assert.equal(hnReg.charts.kvpnChart.series[0].name, "Khu vực miền Bắc (VSDT TW · 18 tỉnh)");
  assert.equal(hnReg.charts.kvpnChart.series[1].name, "Hà Nội (theo bộ lọc)");
  assert.equal(hnReg.charts.kvpnChart.series[1].labels[0], "1 (0,0% khu vực)");
  assert.equal(
    hnReg.charts.kvpnChart.periodNote,
    "Tỉnh tính tại 17/09/2026; khu vực tại 09/06/2026 (lệch 100 ngày)",
  );
  assert.equal(
    hnReg.charts.kvpnChart.warnNote,
    "Số tham chiếu khu vực cách mốc báo cáo hơn 90 ngày, so sánh chỉ mang tính tham khảo",
  );

  // Verify IPNT (Đà Nẵng 48) and TIHE (Đắk Lắk 66) labels too
  app.setTier({
    id: "TINH",
    area: { provinceCode: "48", provinceName: "Đà Nẵng" },
    config: { scope: { legacyVariant: "TINH" } },
  });
  assert.equal(regLevelEl.textContent, "Khu vực Nam Trung Bộ (Pasteur Nha Trang · 5 tỉnh)");
  app.setTier({
    id: "TINH",
    area: { provinceCode: "66", provinceName: "Đắk Lắk" },
    config: { scope: { legacyVariant: "TINH" } },
  });
  assert.equal(regLevelEl.textContent, "Khu vực Tây Nguyên (VSDT Tây Nguyên · 3 tỉnh)");

  // 7. Tuyến Viện (NIHE): 2 cột Cả nước -> Khu vực của Viện, nhãn cột khu vực có "% cả nước"
  app.setTier({
    id: "VIEN",
    area: { institute: "NIHE" },
    config: { scope: { legacyVariant: "VIEN" } },
  });
  assert.equal(titleEl.textContent, "Số HIV còn sống, tử vong: Khu vực so với cả nước");
  assert.equal(natRow.hidden, false);
  assert.equal(regRow.hidden, true, "VIEN must hide regional manual input row");
  const vienMiss = app.read();
  assert.equal(vienMiss.ctx.kvpn.missing, true);
  assert.equal(vienMiss.charts.kvpnChart.note, "Nhập số còn sống và số tử vong của cả nước để so sánh");

  natAlive.value = "250000";
  natDead.value = "110000";
  natDate.value = "2026-09-12"; // diff 5d
  const vienDrawn = app.read();
  assert.equal(vienDrawn.ctx.kvpn.missing, false);
  assert.equal(vienDrawn.charts.kvpnChart.series.length, 2, "VIEN must draw 2 columns");
  assert.equal(vienDrawn.charts.kvpnChart.series[0].name, "Cả nước");
  assert.equal(vienDrawn.charts.kvpnChart.series[1].name, "Khu vực miền Bắc (VSDT TW · 18 tỉnh)");
  assert.equal(vienDrawn.charts.kvpnChart.series[1].labels[0], "1 (0,0% cả nước)");
  assert.equal(
    vienDrawn.charts.kvpnChart.periodNote,
    "Khu vực tính tại 17/09/2026; cả nước tại 12/09/2026 (lệch 5 ngày)",
  );

  // 8. Tuyến Xã: không đổi (xã so với toàn tỉnh, tự tính)
  app.setTier({
    id: "XA",
    area: { provinceCode: "79", provinceName: "TP. Hồ Chí Minh", communeCode: "001", communeName: "Phường Bến Thành" },
    config: { scope: { legacyVariant: "TINH" } },
  });
  assert.equal(natRow.hidden, true, "XA must hide national input row");
  assert.equal(regRow.hidden, false);
  assert.equal(regDateWrap.hidden, true, "XA must hide ref date input");
  const xaRes = app.read();
  assert.equal(xaRes.ctx.kvpn.missing, false);
  assert.equal(xaRes.charts.kvpnChart.series.length, 2);
  assert.equal(xaRes.charts.kvpnChart.series[0].name, "Toàn tỉnh Hồ Chí Minh");
  assert.equal(xaRes.charts.kvpnChart.series[1].name, "Địa phương (theo bộ lọc)");
  assert.equal(xaRes.charts.kvpnChart.series[1].labels[0], "1 (50,0%)");
  assert.equal(xaRes.charts.kvpnChart.periodNote, "Tính tại 17/09/2026");
  assert.equal(xaRes.charts.kvpnChart.warnNote, undefined);

  // 9. Verify embedded HTML export source carries 3-col logic, cmp theme colors, periodNote, warnNote
  assert.match(app.paSource, /cmpNational/, "HTML export must include cmpNational color");
  assert.match(app.paSource, /cmpRegion/, "HTML export must include cmpRegion color");
  assert.match(app.paSource, /cmpLocal/, "HTML export must include cmpLocal color");
  assert.match(app.paSource, /kv\.periodNote/, "HTML export must propagate kvpn.periodNote");
  assert.match(app.paSource, /kv\.warnNote/, "HTML export must propagate kvpn.warnNote");
  assert.match(app.paSource, /% khu vực/, "HTML export must format % khu vực labels");
  assert.match(app.paSource, /% cả nước/, "HTML export must format % cả nước labels");
  assert.match(app.paSource, /hx-wnote/, "HTML export must render warning block");
  assert.doesNotMatch(app.paSource, /Cần số đối chiếu cùng mốc/, "HTML export must not keep old strict message");

  console.log(
    "PASS test-kvpn: 3-col TINH (all 3, reg-only, nat-only, missing both), multi-date & >90d per-level warnings, NIHE/IPHCM/IPNT/TIHE labels, VIEN 2-col, XA unchanged, Excel XML dLbls & HTML export.",
  );
}

if (require.main === module) {
  run().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
module.exports = { run };
