const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function loadPeriodApp(source) {
  const beforeUi = source.indexOf('  const chartExcelReportButton =');
  assert.ok(beforeUi > 0, "Locate the app code before shell event wiring");
  const nodes = new Map();
  const node = (id) => {
    if (!nodes.has(id)) nodes.set(id, { value: "", hidden: false, disabled: false });
    return nodes.get(id);
  };
  const window = {};
  vm.runInNewContext(source.slice(0, beforeUi) + `
    window.periodTest = {
      setData(records, cutoff) { j = dt = records; z = cutoff; Q = {}; },
      get lifeCutoff() { return reportLifeCutoff(); },
      classifyLifeAtCutoff, classifyArvAtCutoff, periodMatcher, validDeathEvent,
      prepare(period) { Object.assign(pendingPeriod, period); Pt(); },
      apply() { applyFilters(false); },
      setSelection(values) {
        K.sex = {
          opts: ["Nam", "Nữ"].map(v => ({ v, t: v })),
          host: { parentElement: { hidden: false } },
          active: () => values ? new Set(values) : null,
          selectedTexts: selected => [...selected],
        };
        Pt();
      },
      read() {
        const { A: totals } = mn();
        const context = En(null, totals);
        return {
          charts: ri(totals, context), reports: ci(totals, context), kpis: kn(totals),
          monthly: monthlyPeriodSpec(), casesInPeriod: Ae().length, deathsInPeriod: Sa().length,
          applied: { ...A }, selectedCount: At().length,
        };
      },
    };
  })();`, { window, document: { addEventListener() {}, querySelectorAll: () => [], getElementById: node },
    Date, console, clearTimeout });
  return { app: window.periodTest, applyButton: node("applyFilters"), pendingNote: node("filterPending") };
}

function run() {
  const source = fs.readFileSync(path.join(__dirname, "..", "src", "app.js"), "utf8");
  const { app, applyButton, pendingNote } = loadPeriodApp(source);
  const date = (year, month, day = 1) => new Date(year, month - 1, day);
  const cutoff = date(2026, 6, 30);
  const years = [2024, 2025, 2026];
  const dates = [
    [2024, 1], [2024, 6], [2024, 7], [2024, 9], [2024, 10], [2024, 12],
    [2025, 2], [2025, 3], [2025, 5], [2025, 8], [2025, 12],
    [2026, 1], [2026, 4], [2026, 6, 30], [2026, 7], [2026, 11],
  ];
  const records = dates.map(([year, month, day], index) => {
    const deathDate = index % 2 ? date(year, month, day) : null;
    return {
      flags: [],
      year: String(year), month, dxDate: date(year, month, day), birthYear: 1982,
      deathDate, deathYear: deathDate && String(year), deathMonth: deathDate && month,
      deathAge: "30–44", status: deathDate ? "Tử vong" : "Còn sống",
      sex: index % 2 ? "Nữ" : "Nam", age: "25–49", route: "Tình dục", risk: "MSM",
      commune: "Xã Mẫu", communeKey: "Tỉnh Mẫu|Xã Mẫu", province: "Tỉnh Mẫu", region: "Khu vực Mẫu",
    };
  });
  app.setData(records, cutoff);
  const same = { y1: 2024, y2: 2026, m1: 1, m2: 6, comparison: "same", years };
  app.prepare(same);
  app.apply();
  const plain = (value) => JSON.parse(JSON.stringify(value));
  const expectedByYear = (months, dateKey) => years.map((year) => records.filter((record) => {
    const value = record[dateKey];
    return value && value.getFullYear() === year && value <= cutoff && months.includes(value.getMonth() + 1);
  }).length);
  const checkYearly = (view, months) => {
    const diagnoses = expectedByYear(months, "dxDate");
    const deaths = expectedByYear(months, "deathDate");
    assert.deepEqual(plain(view.charts.trend.series[0].data), diagnoses);
    assert.deepEqual(plain(view.charts.trend.series[1].data), deaths);
    assert.deepEqual(plain(view.reports[1].rows.map((row) => row.slice(1, 3))),
      diagnoses.map((count, index) => [count, deaths[index]]));
    assert.deepEqual(plain(view.charts.periodCompare.series.map(({ data }) => data)),
      diagnoses.slice(-2).map((count, index) => [count, deaths.slice(-2)[index]]));
    assert.deepEqual(plain(view.charts.riskTrend.series[0].data), diagnoses);
  };
  const first = app.read();
  checkYearly(first, [1, 2, 3, 4, 5, 6]);
  assert.match(first.charts.trend.periodNote, /So sánh cùng kỳ tháng 1–6/);
  assert.equal(first.casesInPeriod, expectedByYear([1, 2, 3, 4, 5, 6], "dxDate").reduce((sum, n) => sum + n, 0));
  assert.equal(applyButton.disabled, true);
  assert.equal(pendingNote.hidden, true);

  app.prepare({ m1: 10, m2: 3 });
  assert.equal(applyButton.disabled, false);
  assert.equal(pendingNote.hidden, false);
  assert.deepEqual(plain(app.read()), plain(first), "Draft changes leave all output on applied filters");
  app.apply();
  const wrapped = app.read();
  // The selected report period includes Oct–Dec in past years. The annual
  // comparison uses Jan–Mar everywhere because the cutoff year ends in June.
  checkYearly(wrapped, [1, 2, 3]);
  assert.deepEqual(plain(wrapped.monthly.labels), ["Tháng 10", "Tháng 11", "Tháng 12", "Tháng 1", "Tháng 2", "Tháng 3"]);
  assert.equal(wrapped.casesInPeriod, expectedByYear([10, 11, 12, 1, 2, 3], "dxDate").reduce((sum, n) => sum + n, 0));
  assert.equal(app.lifeCutoff.getTime(), +date(2026, 3, 31));
  assert.equal(wrapped.kpis.total, records.filter((r) => r.dxDate <= app.lifeCutoff).length);
  assert.ok(wrapped.kpis.total < first.kpis.total);

  app.prepare({ comparison: "full" });
  assert.equal(app.read().applied.comparison, "same");
  app.apply();
  const full = app.read();
  checkYearly(full, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.equal(full.reports[1].rows.at(-1)[0], "2026 (đến 30/06/2026)");
  assert.equal(full.charts.periodCompare.series.at(-1).labels, undefined);
  assert.deepEqual(plain(full.monthly), plain(wrapped.monthly));

  app.prepare({ y2: 2025, comparison: "same" });
  app.apply();
  const historical = app.read();
  assert.deepEqual(plain(historical.charts.trend.series[0].data),
    expectedByYear([10, 11, 12, 1, 2, 3], "dxDate").slice(0, 2));
  assert.match(historical.charts.trend.periodNote, /tháng 10–12 và 1–3/);
  assert.equal(app.lifeCutoff.getTime(), +date(2025, 3, 31));
  assert.equal(historical.kpis.total, records.filter((r) => r.dxDate <= app.lifeCutoff).length);

  app.setSelection(["Nam"]);
  assert.equal(app.read().selectedCount, records.length);
  app.apply();
  assert.equal(app.read().selectedCount, records.filter((row) => row.sex === "Nam").length);
  assert.equal(applyButton.disabled, true);
  console.log("PASS test-period: same period, wrap, full year, cutoff, monthly totals, applied state");
}

if (require.main === module) run();
module.exports = { loadPeriodApp, run };
