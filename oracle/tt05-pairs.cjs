"use strict";

// Các ô hai vế của từng phép so sai, tính độc lập với C#: bảng vế của từng quy tắc viết riêng trong lib/tt05-check.cjs, địa chỉ lấy từ cột
// tìm thấy theo tiêu đề. Chạy sau make-synth-tt05.cjs, tt05-boundary.cjs, tt05-indicators.cjs và tt05-region.cjs. Ghi
// oracle/out/tt05/pairs.json: mỗi tình huống gồm tệp đang kiểm, các tệp quý khác, tệp đối chiếu và phát hiện kèm phép so
// "ô vế trái = ô vế phải" (ô sắp theo chữ, dấu - là trừ, "tệp|" khi ô thuộc tệp khác).

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { readWorkbook, checkFile, crossCheck } = require("./lib/tt05-check.cjs");

const OUT = path.join(__dirname, "out", "tt05");
const cache = new Map();
const read = (file) => cache.get(file) ?? cache.set(file, readWorkbook(path.join(OUT, file))).get(file);

const cases = [];
const covered = new Set();
function run(file, kind = "tw", history = [], compare = null) {
  const wb = read(file);
  const found = checkFile(wb, kind, history.map(read), { pairs: true });
  if (compare) found.push(...crossCheck(wb, read(compare), { pairs: true }));
  for (const f of found) if (f.pairs) covered.add(f.rule);
  cases.push({ file, kind, history, compare, findings: found.map(({ cells, ...f }) => ({ ...f, pairs: f.pairs ?? [] })) });
}

for (const f of JSON.parse(fs.readFileSync(path.join(OUT, "manifest.json"), "utf8")).files) run(f.file, f.kind, [], f.compareWith ?? null);
const g = (name) => `g06c/${name}.xlsx`;
for (const name of ["invalid", "mixed", "multi", "tw8", "zero"]) run(g(name));
run(g("q2"), "tw", [g("q1"), g("q3"), g("q4")], g("other"));
run(g("q4"), "tw", [g("q1"), g("q2"), g("q3")]);
run(g("new"), "tw", [g("old")], g("override"));
run(g("new-lech"), "tw", [g("old")], g("override"));
run(g("tw8"), "tw", [g("twPast")]);
// Tệp lệch cột: là tệp đang kiểm, rồi là tệp đối chiếu.
run("doi-cot.xlsx", "tinh", [], "tinh-01-lietke.xlsx");
run("tinh-01-lietke.xlsx", "tinh", [], "doi-cot.xlsx");
run("boundary/b.xlsx", "tw", ["boundary/old.xlsx", "boundary/a.xlsx"]);
run("indicators/sap-nhap-2.xlsx", "tw", ["indicators/sap-nhap-1.xlsx"]);
run("indicators/sap-nhap-3.xlsx", "tw", ["indicators/sap-nhap-1.xlsx", "indicators/sap-nhap-2.xlsx"]);
run("indicators/toan-quoc-2.xlsx", "tw", ["indicators/toan-quoc-1.xlsx"]);
run("indicators/tinh-2.xlsx", "tinh", ["indicators/tinh-1.xlsx"]);
run("region/co-so.xlsx", "tw", ["region/ca-nuoc.xlsx"]);

// Mọi quy tắc có phép so phải có mặt, trong đó có vế gồm nhiều dòng tỉnh cũ và ô thuộc tệp khác.
const none = /^(S-01|S-02|S-03|S-05|S-06|S-07|S-09|S-10)$/;
const all = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "src", "Head.Engine", "Data", "tt05-rules.json"), "utf8")).rules.map((r) => r.code);
assert.deepEqual(all.filter((c) => !none.test(c) && !covered.has(c)), []);
const pairs = cases.flatMap((c) => c.findings.flatMap((f) => f.pairs));
assert.ok(pairs.some((p) => p.includes("|")));
const column = (cell) => cell.match(/!([A-Z]+)\d+$/)?.[1];
const moved = (p) => { const [l, r] = p.split(" = ").map(column); return l && r && l !== r; };
for (const key of ["file", "compare"]) assert.ok(cases.some((c) => c[key] === "doi-cot.xlsx" && c.findings.some((f) => f.rule === "C-01" && f.pairs.some(moved))));
assert.ok(cases.some((c) => c.findings.some((f) => /^(B4-03|C-01|K-)/.test(f.rule) && f.pairs.some((p) => p.split(" = ")[1].split(".xlsx|").length > 2))));
fs.writeFileSync(path.join(OUT, "pairs.json"), JSON.stringify(cases) + "\n");
console.log(`Đạt ${cases.length} tình huống, ${pairs.length} phép so.`);
