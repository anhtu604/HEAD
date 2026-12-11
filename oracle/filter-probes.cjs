"use strict";

// Oracle cho bộ lọc và kỳ báo cáo của HEAD 1.0 (app.js): thứ tự so sánh chuỗi tiếng Việt (rt), danh sách lựa chọn của
// bộ lọc chung và bộ lọc nâng cao, kỳ báo cáo mặc định (setDefaultPeriod), nhãn kỳ (jt, gn, comparisonLabel), điều
// kiện thuộc kỳ (periodMatcher) và các tập bản ghi sau lọc (At, dn, Le, secInScope, Ae, Sa; hàm lọc Hn).
// Ghi oracle/out/filters.oracle.json.
//
//   node oracle/filter-probes.cjs [--out <thư mục>]
//
// Danh sách lựa chọn được dựng lại theo đúng biểu thức của _i và In (hai hàm này gắn với điều khiển giao diện nên không
// gọi trực tiếp được), dùng hàm so sánh rt, thứ tự nhóm tuổi Kt, thứ tự đối tượng Zn và hằng X của HEAD 1.0. Bộ lọc
// nâng cao gọi thẳng values()/advancedValues của HEAD 1.0. Chưa gồm phạm vi tuyến (activeTier = null) và hai bộ lọc HMED.
process.env.TZ = "Asia/Ho_Chi_Minh";

const fs = require("node:fs");
const path = require("node:path");
const { loadLegacyApp } = require("./lib/legacy-app.cjs");
const { readTable } = require("./lib/read-table.cjs");
const { toJson } = require("./run.cjs");
const synth = require("./make-synth-hivinfo.cjs");
const { recordTables, rng } = require("./pipeline-probes.cjs");

const FORMAT = 1;
const GENERAL_KEYS = ["province", "region", "communeKey", "residence", "sex", "age", "risk"];
const ADVANCED_KEYS = ["route", "ethnicity", "lifeStatus", "artStatus", "aids", "diagnosisFacility", "treatmentFacility"];

// Chuỗi để thử thứ tự so sánh: dấu tiếng Việt, hoa thường, Đ/D, số trong chuỗi (numeric), khoảng trắng, dấu câu,
// dạng tổ hợp (NFD), chuỗi rỗng và các giá trị đặc biệt của HEAD 1.0.
function collationPool() {
  const base = [
    "", " ", "a", "A", "á", "à", "ả", "ã", "ạ", "ă", "ắ", "â", "ấ", "b", "d", "D", "đ", "Đ", "e", "ê", "ế", "o", "ô", "ơ", "ờ",
    "u", "ư", "ừ", "y", "ỳ", "z", "An Giang", "an giang", "Bà Rịa", "Bắc Ninh", "Bạc Liêu", "Cà Mau", "Cần Thơ", "Đà Nẵng",
    "Đắk Lắk", "Điện Biên", "Hà Nội", "Hà Tĩnh", "Hải Phòng", "Hưng Yên", "Huế", "Khánh Hòa", "Khánh Hoà", "Lâm Đồng",
    "Thành phố Hồ Chí Minh", "Tỉnh Không Có", "Không xác định", "Không rõ", "Chưa mapping", "Khác", "Kinh", "Khmer",
    "Hoa", "Dân tộc thiểu số", "Xã 2", "Xã 10", "Xã 1", "Phường 02", "Phường 2", "Phường 11", "P.3", "P. 3", "Q1", "Q01",
    "1", "2", "10", "01", "1a", "1A", "a1", "a10", "a2", "Bệnh viện B", "PXN A", " PXN A ", "PXN-A", "PXN_A", "PXN.A",
    "Nam", "Nữ", "Không rõ giới", "Đang điều trị", "Đã chết", "dead", "Mất dấu", "Ngừng điều trị", "Ê-đê", "Ê Đê", "Ba Na",
    "BV Đa khoa", "BV đa khoa", "co", "có", "Có", "CO", "Cộ", "cố", "(Trống)", "-", "–", "...", "#1", "@x",
  ];
  const nfd = ["Đà Nẵng", "Hà Nội", "Khánh Hòa", "Ê-đê"].map((s) => s.normalize("NFD"));
  return [...base, ...nfd];
}

function unique(rows, key) {
  const seen = new Set();
  for (const row of rows) seen.add(row[key]);
  return [...seen];
}

// Lựa chọn bộ lọc chung, theo _i (tỉnh, giới, cư trú, nhóm tuổi, đối tượng) và In (khu vực, xã).
function generalOptions(f, j, provinceSel, regionSel) {
  const { rt, Kt, Zn, X } = f;
  const byProvince = provinceSel ? j.filter((r) => provinceSel.includes(r.province)) : j;
  const regions = unique(byProvince, "region").sort((a, r) => (a === "Chưa mapping") - (r === "Chưa mapping") || rt(a, r));
  const byRegion = regionSel ? byProvince.filter((r) => regionSel.includes(r.region)) : byProvince;
  const multi = new Set(byRegion.map((a) => a.province)).size > 1;
  const first = new Map();
  for (const a of byRegion) first.has(a.communeKey) || first.set(a.communeKey, a);
  const communes = [...first.values()]
    .sort((a, r) => (a.commune === X) - (r.commune === X) || rt(a.commune, r.commune) || rt(a.province, r.province))
    .map((a) => [a.communeKey, a.commune, multi ? a.province : ""]);
  return { regions, communes };
}

function options(f, j) {
  const { rt, Kt, Zn, X } = f;
  const provinces = unique(j, "province").sort((s, a) => (s === X) - (a === X) || rt(s, a));
  const result = {
    province: provinces,
    sex: unique(j, "sex").sort(rt),
    residence: unique(j, "residence").sort(rt),
    age: unique(j, "age").sort((s, a) => Kt.indexOf(s) - Kt.indexOf(a)),
    risk: unique(j, "risk").sort((s, a) => Zn(s) - Zn(a) || rt(s, a)),
    cascade: [],
    advanced: {},
  };
  // Khu vực và xã phụ thuộc lựa chọn tỉnh, khu vực đang chọn.
  const provinceSels = [null, provinces.slice(0, 1), provinces.slice(-2), ["Tỉnh Không Có Trong Dữ Liệu"]];
  for (const provinceSel of provinceSels) {
    const { regions } = generalOptions(f, j, provinceSel, null);
    for (const regionSel of [null, regions.slice(0, 1), regions.slice(1, 3)]) {
      result.cascade.push({ provinceSel, regionSel, ...generalOptions(f, j, provinceSel, regionSel) });
    }
  }
  for (const def of f.advancedFilterDefinitions) {
    if (!ADVANCED_KEYS.includes(def.key)) continue;
    const available = Boolean(def.columns?.some(f.E));
    const values = available ? (def.values?.() ?? f.advancedValues(def.value ?? ((row) => row[def.key]))) : [];
    result.advanced[def.key] = { available, values };
  }
  return result;
}

const day = (d) => (d ? new Date(d.getFullYear(), d.getMonth(), d.getDate()) : null);

function periodYears(j) {
  // Biểu thức của _i: năm XNKĐ và năm tử vong dạng 4 chữ số.
  return [...new Set(j.flatMap(({ year, deathYear }) => [year, deathYear]).filter((year) => /^\d{4}$/.test(year)))]
    .map(Number)
    .sort((a, b) => a - b);
}

function labels(f) {
  const A = f.period();
  return {
    years: f.jt(),
    label: f.gn(),
    months: f.periodMonths(A),
    monthsLabel: f.He(),
    comparison: f.comparisonLabel(),
    partialYear: f.partialCutoffYear(),
  };
}

function randomPeriod(rand, years, fallback) {
  const pick = (list) => list[Math.floor(rand() * list.length)];
  if (rand() < 0.25) return { ...fallback };
  const lo = years[0] ?? 2020;
  const hi = years.at(-1) ?? 2026;
  const a = lo - 1 + Math.floor(rand() * (hi - lo + 3));
  const b = lo - 1 + Math.floor(rand() * (hi - lo + 3));
  return {
    y1: Math.min(a, b),
    y2: Math.max(a, b),
    m1: 1 + Math.floor(rand() * 12),
    m2: 1 + Math.floor(rand() * 12),
    comparison: pick(["same", "full"]),
  };
}

function randomCutoff(rand, z) {
  const r = rand();
  if (r < 0.35) return z;
  if (r < 0.45) return null;
  if (r < 0.55) return new Date(2024, 11, 31);
  if (r < 0.65) return new Date(2024, 1, 29);
  return new Date(2016 + Math.floor(rand() * 11), Math.floor(rand() * 12), 1 + Math.floor(rand() * 28));
}

function randomSelection(rand, opts) {
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const pools = {
    province: opts.province,
    region: opts.cascade[0].regions,
    communeKey: opts.cascade[0].communes.map((c) => c[0]),
    residence: opts.residence,
    sex: opts.sex,
    age: opts.age,
    risk: opts.risk,
  };
  for (const [key, { available, values }] of Object.entries(opts.advanced)) if (available) pools[key] = values;
  const keys = Object.keys(pools).filter((k) => pools[k].length);
  const selection = {};
  const count = Math.floor(rand() * 4);
  for (let i = 0; i < count; i++) {
    const key = pick(keys);
    const values = new Set();
    const n = 1 + Math.floor(rand() * 3);
    for (let k = 0; k < n; k++) values.add(pick(pools[key]));
    if (rand() < 0.1) values.add("Không có trong dữ liệu");
    selection[key] = [...values];
  }
  // Nhóm "Dân tộc thiểu số" của bộ lọc dân tộc.
  if (pools.ethnicity && rand() < 0.15) selection.ethnicity = [f_minority, ...(rand() < 0.5 ? ["Không rõ"] : [])];
  return selection;
}
let f_minority = "";

function scenarios(app, rand, dataset) {
  const f = app.filters;
  app.setState({ colMap: dataset.colMap, data: dataset, filters: {}, cutoff: null, period: {} });
  const opts = options(f, dataset.deduped);
  const years = periodYears(dataset.deduped);
  let z = null;
  for (const h of dataset.deduped) h.dxDate && (!z || h.dxDate > z) && (z = h.dxDate);

  // Kỳ mặc định với ngày chốt mặc định và không có ngày chốt.
  const defaults = [];
  for (const cutoff of [z, null, new Date(2024, 0, 31)]) {
    app.setState({ periodYears: years, cutoff });
    f.setDefaultPeriod();
    const p = f.pendingPeriod();
    defaults.push({ cutoff, period: { y1: p.y1, y2: p.y2, m1: p.m1, m2: p.m2, comparison: p.comparison } });
  }
  const fallback = defaults[0].period;

  const runs = [];
  for (let k = 0; k < 40; k++) {
    const cutoff = randomCutoff(rand, z);
    const period = randomPeriod(rand, years, fallback);
    const selection = randomSelection(rand, opts);
    app.setState({ cutoff, period, filters: selection });
    const srcs = (rows) => rows.map((r) => r._src);
    runs.push({
      cutoff,
      period,
      selection,
      labels: labels(f),
      sets: {
        analysis: srcs(f.At()),
        raw: srcs(f.dn()),
        bench: srcs(f.Le()),
        secondary: srcs(f.secInScope()),
        periodNew: srcs(f.Ae()),
        periodDeaths: srcs(f.Sa()),
      },
    });
  }
  return { options: opts, years, defaults, runs };
}

function matcherCases(app, rand) {
  const f = app.filters;
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const cases = [];
  for (let k = 0; k < 4000; k++) {
    const period = {
      y1: 2018 + Math.floor(rand() * 6),
      y2: 2020 + Math.floor(rand() * 7),
      m1: 1 + Math.floor(rand() * 12),
      m2: 1 + Math.floor(rand() * 12),
      comparison: pick(["same", "full"]),
    };
    const cutoff = rand() < 0.15 ? null : new Date(2019 + Math.floor(rand() * 8), Math.floor(rand() * 12), 1 + Math.floor(rand() * 31));
    const annual = rand() < 0.5;
    const y = 2017 + Math.floor(rand() * 11);
    const m = Math.floor(rand() * 14) - (rand() < 0.05 ? 1 : 0);
    const r = rand();
    const year = r < 0.05 ? "" : String(y);
    const month = rand() < 0.05 ? null : m;
    let date = null;
    if (rand() < 0.85 && month >= 1 && month <= 12) date = new Date(y, month - 1, 1 + Math.floor(rand() * 31));
    // Ngày rơi đúng ngày chốt và ngày kế tiếp.
    if (cutoff && rand() < 0.2) {
      date = new Date(cutoff.getFullYear(), cutoff.getMonth(), cutoff.getDate() + Math.floor(rand() * 2));
    }
    const ys = date && rand() < 0.9 ? String(date.getFullYear()) : year;
    const ms = date && rand() < 0.9 ? date.getMonth() + 1 : month;
    cases.push({ period, cutoff, annual, year: ys, month: ms, date, match: f.periodMatcher(period, cutoff, annual)(ys, ms, date) });
  }
  return cases;
}

function strip(recs) {
  return recs.map((r) => r._src);
}

async function main() {
  const args = { out: path.join(__dirname, "out") };
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--out") args.out = argv[++i];
    else throw new Error("Tham số không hợp lệ: " + argv[i]);
  }
  const offset = new Date(2026, 0, 1).getTimezoneOffset();
  if (offset !== -420) throw new Error(`Múi giờ không phải UTC+7 (offset ${offset}). Node chưa nhận TZ.`);

  const app = loadLegacyApp();
  await app.loadCommuneMapping();
  const f = app.filters;
  f_minority = f.minorityOption;

  const pool = collationPool();
  const sorted = [...pool].sort(f.rt);
  const signs = pool.map((a) => pool.map((b) => Math.sign(f.rt(a, b))));

  const rand = rng(20261214);

  // Tệp HIV INFO giả (bản xlsx), như pipeline-probes; bản 2000 dòng không giữ ca phụ để có tập ca phụ đã loại.
  const dataDir = path.join(args.out, "filters");
  fs.mkdirSync(dataDir, { recursive: true });
  const files = [];
  for (const spec of [{ rows: 2000, seed: 20261211 }, { rows: 300, seed: 11 }]) {
    const written = synth.write(synth.make(spec), { out: dataDir, ...spec }).filter((file) => file.endsWith(".xlsx"));
    for (const file of written) {
      const rawAll = readTable(file);
      const cols = Object.keys(rawAll[0]);
      const colMap = app.Ti(cols);
      const kept = [];
      const keptSrcs = [];
      const sec = [];
      const secSrcs = [];
      rawAll.forEach((row, idx) => {
        if (colMap.caseType && app.dateUtils.isSecondaryCaseValue(row[colMap.caseType])) {
          sec.push(row);
          secSrcs.push(idx + 2);
        } else {
          kept.push(row);
          keptSrcs.push(idx + 2);
        }
      });
      app.setState({ colMap });
      const dedup = app.wi(kept, cols, colMap, keptSrcs);
      const ne = (rows, srcs) => rows.map((row, i) => app.Ne(row, srcs[i], colMap));
      const dataset = { colMap, raw: ne(kept, keptSrcs), deduped: ne(dedup.rows, dedup.srcs), secondary: ne(sec, secSrcs) };
      files.push([{ file: path.basename(file) }, scenarios(app, rand, dataset)]);
    }
  }

  // Bảng ngẫu nhiên của pipeline-probes (20 bảng đầu), chia giả lập: dòng thứ 7, 14… là ca phụ đã loại, phần còn lại là
  // dữ liệu thô, dữ liệu đã gộp trùng bỏ bớt một phần tư dữ liệu thô (để có giá trị chỉ có ở dữ liệu thô).
  const tables = recordTables(rng(20261212)).slice(0, 20).map((t) => {
    const colMap = app.Ti(t.columns);
    app.setState({ colMap });
    const recs = t.rows.map((row, i) => app.Ne(row, t.srcs[i], colMap));
    const secondary = recs.filter((_, i) => i % 7 === 6);
    const raw = recs.filter((_, i) => i % 7 !== 6);
    const deduped = raw.filter((_, i) => i % 4 !== 3);
    const input = { ...t, rawSrcs: strip(raw), dedupedSrcs: strip(deduped), secondarySrcs: strip(secondary) };
    return [input, scenarios(app, rand, { colMap, raw, deduped, secondary })];
  });

  const result = {
    format: FORMAT,
    timezone: process.env.TZ,
    // Kỳ mặc định khi không có ngày chốt và không có năm dùng năm hiện tại.
    today: new Date(),
    constants: { minorityOption: f.minorityOption, routes: f.fn, ages: f.Kt, risks: f.vn },
    collation: { pool, sorted, signs },
    matcher: matcherCases(app, rand),
    files,
    tables,
  };
  const outFile = path.join(args.out, "filters.oracle.json");
  fs.writeFileSync(outFile, toJson(result) + "\n");
  const runs = [...files, ...tables].reduce((a, [, r]) => a + r.runs.length, 0);
  console.log(`${pool.length} chuỗi so sánh, ${result.matcher.length} ca kỳ báo cáo, ${files.length} tệp và ${tables.length} bảng (${runs} lượt lọc) → ${outFile}`);
}

module.exports = { options, periodYears, randomPeriod, randomCutoff, randomSelection, setMinority: (v) => (f_minority = v) };

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
