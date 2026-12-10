"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadPeriodApp } = require("./test-period.cjs");
const engine = require("../src/modules/linkage/engine.js");

const source = fs.readFileSync(path.join(__dirname, "../src/app.js"), "utf8");
const { app } = loadPeriodApp(source);
const day = (value) => {
  if (!value) return null;
  const parts = value.split("-").map(Number);
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  return date.getDate() === parts[2] && date.getMonth() === parts[1] - 1 ? date : null;
};
const cases = [
  { id: "A", dx: "2020-01-01", death: "2024-12-31", status: "dead", start: "2020-02-01" },
  { id: "B", dx: "2025-01-01", status: "alive", start: "2025-02-01" },
  { id: "C", dx: "2021-01-01", status: "dead" },
  { id: "D", dx: "2020-01-01", death: "2025-06-30", status: "alive", start: "2020-03-01" },
  { id: "E", dx: "2020-01-01", death: "2024-02-30", status: "dead" },
  { id: "F", dx: "2022-12-31", status: "", start: "2023-01-01" },
  { id: "G", dx: "2021-01-01", status: "alive", start: "2021-02-01", end: "2025-07-01" },
  { id: "H", dx: "2026-01-01", status: "alive", start: "2026-01-01" },
  { id: "I", dx: "", status: "alive" },
  { id: "J", dx: "2023-01-01", status: "alive", start: "2025-07-01" },
];
const toApp = (r) => {
  const dxDate = day(r.dx), deathDate = day(r.death);
  return { id: r.id, dxDate, deathDate, deathDateInvalid: Boolean(r.death && !deathDate), status: r.status,
    year: dxDate && String(dxDate.getFullYear()), month: dxDate && dxDate.getMonth() + 1,
    deathYear: deathDate && String(deathDate.getFullYear()), deathMonth: deathDate && deathDate.getMonth() + 1,
    arvDate: day(r.start), arvEndDate: day(r.end), artStatus: r.treatStatus,
    flags: [], province: "Tỉnh mẫu", commune: "Xã mẫu", communeKey: "Tỉnh mẫu|Xã mẫu", region: "Vùng mẫu", risk: "" };
};
const toEngine = (r) => ({ dxDate: r.dx, deathDate: r.death, status: r.status, arvDate: r.start, arvEndDate: r.end,
  treatStatus: r.treatStatus });
const cutoff = "2025-06-30";
const years = [2020, 2021, 2022, 2023, 2024, 2025];
const rows = cases.map(toApp);
app.setData(rows, day(cutoff));
for (const [T, total, expected] of [
  ["2022-12-31", 6, ["ADFG", "", "CE", "ADG"]],
  ["2024-12-31", 7, ["DFGJ", "A", "CE", "DFG"]],
  // G chuyển đi ngày 01/07, nên vẫn đang ARV ngày 30/06 như mã tham chiếu trong báo cáo.
  ["2025-06-30", 8, ["BFGJ", "AD", "CE", "BFG"]],
]) {
  const date = day(T);
  const groups = { alive: "", dead: "", unknown: "", art: "" };
  for (const r of cases) {
    const appRow = toApp(r), engRow = toEngine(r);
    const state = app.classifyLifeAtCutoff(appRow, date);
    const arv = app.classifyArvAtCutoff(appRow, date, day(cutoff));
    assert.equal(state, engine.classifyLifeAtCutoff(engRow, T), r.id + " " + T);
    assert.equal(arv, engine.classifyArvAtCutoff(engRow, T, cutoff), r.id + " ARV " + T);
    if (state !== "out") groups[state] += r.id;
    if (arv === "active") groups.art += r.id;
  }
  assert.deepEqual(Object.values(groups), expected, T);
  app.prepare({ y1: date.getFullYear(), y2: date.getFullYear(), m1: 1, m2: 12, years, comparison: "same" });
  app.apply();
  const kpis = app.read().kpis;
  assert.equal(kpis.total, total, T);
  assert.equal(kpis.total, kpis.alive + kpis.dead + kpis.unknown, T);
  assert.equal(kpis.alive, expected[0].length, T);
  assert.equal(kpis.dead, expected[1].length, T);
  assert.equal(kpis.unknown, expected[2].length, T);
  assert.equal(kpis.artN, expected[3].length, T);
  assert.equal(kpis.missingDx, 1, T);
}
const early = day("2025-06-15");
const current = toApp(cases[3]);
assert.equal(app.classifyLifeAtCutoff(current, early), "alive");
assert.equal(engine.classifyLifeAtCutoff(toEngine(cases[3]), "2025-06-15"), "alive");
app.setData([...rows, toApp({ id: "K", dx: "2020-01-01", death: "2024-06-30" })], early);
app.prepare({ y1: 2024, y2: 2025, m1: 6, m2: 6, years, comparison: "same" });
app.apply();
assert.equal(app.read().deathsInPeriod, 1, "Ca 30/06/2025 sau ngày chốt bị loại khỏi kỳ");
assert.deepEqual(Array.from(app.read().charts.trend.series[1].data), [0, 0], "Cùng kỳ hai năm chỉ đến 15/06");
const undatedEnd = { dx: "2020-01-01", start: "2020-02-01", treatStatus: "Chuyển đi" };
for (const [T, expected] of [["2024-12-31", "unknown"], [cutoff, "inactive"]]) {
  assert.equal(app.classifyArvAtCutoff(toApp(undatedEnd), day(T), day(cutoff)), expected);
  assert.equal(engine.classifyArvAtCutoff(toEngine(undatedEnd), T, cutoff), expected);
}
console.log("PASS test-alive-asof: A–J, 3 mốc, cân bằng lũy tích, cùng kỳ ngày 15/06 và kết thúc ARV thiếu ngày.");
