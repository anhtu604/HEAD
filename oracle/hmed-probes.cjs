"use strict";

// Oracle phân tích HMED (thiết kế mục 8.1, bước H1): chạy lõi HEAD 1.0 (legacy/src/modules/linkage/engine.js và phần
// không giao diện của legacy/src/modules/hmed/hmed.js) trên các tệp HMED giả của make-synth-hmed.cjs, theo đúng luồng nạp
// của HEAD 1.0:
//   1. worker của tab Ghép nối đọc từng tệp bằng SheetJS 0.18.5 (XLSX.read, dense) rồi parseHmed;
//   2. mergeHmed các tệp đã nạp (theo thứ tự nạp), ngày chốt mặc định là ngày khám mới nhất của HMED;
//   3. phân loại từng bệnh nhân tại ngày chốt (classifyHmed, thêm trường status) và tóm tắt analyzeHmed;
//   4. kết quả gửi về luồng giao diện bằng postMessage (structured clone: mất thuộc tính không liệt kê maxVisitDate);
//   5. tab Phân tích HMED: prepareRecords tại ngày chốt, computeReport theo từng bộ lọc (kèm nhận định).
// Đồng hồ cố định 01/12/2026 15:30 (giờ Việt Nam): HEAD 1.0 lấy năm hiện tại để kiểm tra năm sinh và lấy ngày hôm nay
// khi không có ngày chốt.
//
//   node oracle/hmed-probes.cjs [--data oracle/out/hmed] [--out oracle/out/hmed.oracle.json]
process.env.TZ = "Asia/Ho_Chi_Minh";

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { LEGACY } = require("./lib/legacy-app.cjs");
const { makeFiles, write } = require("./make-synth-hmed.cjs");

const ORACLE_FORMAT = 1;
const NOW = Date.parse("2026-12-01T15:30:00+07:00");
const XLSX_PATH = path.join(LEGACY, "src", "vendor", "xlsx.js");

function parseArgs(argv) {
  const args = { data: path.join(__dirname, "out", "hmed"), out: path.join(__dirname, "out", "hmed.oracle.json"), seed: 20261213 };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--data") args.data = argv[++i];
    else if (argv[i] === "--out") args.out = argv[++i];
    else if (argv[i] === "--seed") args.seed = Number(argv[++i]);
  }
  return args;
}

function freshXlsx() {
  delete require.cache[require.resolve(XLSX_PATH)];
  return require(XLSX_PATH);
}

// Nạp engine.js và hmed.js vào một ngữ cảnh có đồng hồ cố định. Mã nguồn đưa về LF như legacy-app.cjs.
function loadModules() {
  const FixedDate = class extends Date {
    constructor(...args) {
      if (args.length) super(...args);
      else super(NOW);
    }
    static now() {
      return NOW;
    }
  };
  const window = {};
  const sandbox = { window, Date: FixedDate, Intl, console };
  vm.createContext(sandbox);
  for (const rel of ["linkage/engine.js", "hmed/hmed.js"]) {
    const src = fs.readFileSync(path.join(LEGACY, "src", "modules", rel), "utf8").replace(/\r\n/g, "\n");
    vm.runInContext(src, sandbox, { filename: "legacy/src/modules/" + rel });
  }
  return { link: window.HEADLink, hmed: window.HEADHmed };
}

// Bản sao JSON thuần (mảng, đối tượng của ngữ cảnh vm đổi thành của Node).
const plain = (value) => JSON.parse(JSON.stringify(value));

function parseFile(link, file) {
  const XLSX = freshXlsx();
  const bytes = new Uint8Array(fs.readFileSync(file));
  const name = path.basename(file);
  try {
    const workbook = XLSX.read(bytes, { type: "array", dense: true });
    const parsed = link.parseHmed(workbook, { xlsx: XLSX, fileName: name });
    return { name, parsed, out: { name, patients: plain(parsed.patients), maxVisitDate: parsed.patients.maxVisitDate, meta: plain(parsed.meta) } };
  } catch (error) {
    return { name, parsed: null, out: { name, error: error.message } };
  }
}

const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));

// Bộ lọc của tab Phân tích HMED, dựng từ giá trị có thật trong dữ liệu đã chuẩn bị.
function filterSets(prepared) {
  const items = prepared.items;
  const uniq = (f) => [...new Set(items.map(f))].sort();
  const facilities = uniq((r) => r.facility);
  const provinces = uniq((r) => r.permProvDisplay);
  const communes = uniq((r) => r.communeKey);
  const count = (f) => {
    const m = new Map();
    for (const r of items) m.set(f(r), (m.get(f(r)) || 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([k]) => k);
  };
  const topProvince = count((r) => r.permProvDisplay)[0];
  const sets = [
    { name: "toàn bộ" },
    { name: "một cơ sở", facilities: facilities.slice(0, 1) },
    { name: "hai cơ sở", facilities: facilities.slice(-2) },
    { name: "tỉnh nhiều nhất", provinces: topProvince ? [topProvince] : [] },
    { name: "hai tỉnh", provinces: provinces.slice(0, 2) },
    { name: "ba xã", communes: count((r) => r.communeKey).slice(0, 3) },
    { name: "xã không rõ", communes: communes.filter((c) => /\|Không rõ$/.test(c)) },
    { name: "nữ", sexes: ["Nữ"] },
    { name: "giới không rõ", sexes: ["Không rõ"] },
    { name: "hai nhóm tuổi", ages: ["18–29", "30–44"] },
    { name: "tuổi không rõ", ages: ["Không rõ", "<18", "75+"] },
    { name: "MSM, NCMT", risks: ["MSM", "NCMT"] },
    { name: "đối tượng không rõ", risks: ["Không rõ"] },
    { name: "ARV 2020–2023", arvFrom: "2020-01-01", arvTo: "2023-12-31" },
    { name: "ARV từ 06/2025", arvFrom: "2025-06-01" },
    { name: "ARV đến 2015", arvTo: "2015-12-31" },
    { name: "kết hợp", facilities: facilities.slice(0, 2), sexes: ["Nam", "Không rõ"], risks: ["Tình dục khác giới", "MSM", "Khác"], arvFrom: "2018-01-01" },
    { name: "không khớp", facilities: ["Cơ sở không tồn tại"] },
  ];
  return sets;
}

const toFilters = (set) => {
  const f = {};
  for (const k of ["facilities", "provinces", "communes", "sexes", "ages", "risks"]) if (set[k]) f[k] = new Set(set[k]);
  if (set.arvFrom) f.arvFrom = set.arvFrom;
  if (set.arvTo) f.arvTo = set.arvTo;
  return f;
};

function runScenario(mods, parsedByName, scenario) {
  const { link, hmed } = mods;
  const sources = scenario.files.map((name) => parsedByName.get(name)).filter((p) => p && p.parsed);
  const merged = link.mergeHmed(sources.map((s) => ({ ...s.parsed, fileName: s.name })));
  const out = {
    name: scenario.name,
    files: scenario.files,
    merged: { patients: plain(merged.patients), maxVisitDate: merged.patients.maxVisitDate, meta: plain(merged.meta) },
    summaryLine: link.formatHmedSummary(merged.meta, merged.patients.length, sources.length),
    runs: [],
  };
  const defaultCutoff = merged.meta.maxVisitDate || "";
  for (const explicit of ["", ...scenario.cutoffs]) {
    const cutoff = explicit || defaultCutoff;
    // Worker: phân loại tại ngày chốt, rồi gửi về bằng structured clone.
    const classified = merged.patients.map((p) => ({ ...p, status: link.classifyHmed(p, cutoff) }));
    let analyze;
    try {
      analyze = plain(link.analyzeHmed(merged.patients, cutoff));
    } catch (error) {
      analyze = { error: error.message };
    }
    const received = structuredClone(classified);
    const prepared = hmed.prepareRecords(received, cutoff, { link });
    const run = {
      cutoffInput: explicit,
      cutoff,
      statuses: classified.map((p) => p.status),
      analyze,
      prepared: {
        cutoff: prepared.cutoff,
        start12m: prepared.start12m,
        localProvKey: prepared.localProvKey,
        localProvSet: [...prepared.localProvSet],
        opcProvs: plain(prepared.opcProvs),
        items: prepared.items.map((item) => {
          const { raw, ...rest } = item;
          return { idx: raw.idx, ...plain(rest) };
        }),
      },
      reports: [],
    };
    for (const set of filterSets(prepared)) {
      const report = hmed.computeReport(prepared, toFilters(set));
      run.reports.push({ filter: set, report: plain(report) });
    }
    out.runs.push(run);
  }
  return out;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const written = write(makeFiles(args.seed), args.data);
  const mods = loadModules();
  if (!mods.link || !mods.hmed) throw new Error("Không nạp được HEADLink hoặc HEADHmed.");

  const parsedByName = new Map();
  const files = [];
  for (const file of written) {
    const result = parseFile(mods.link, file);
    parsedByName.set(result.name, result);
    files.push(result.out);
  }

  const F = {
    BD: "HMED_BinhDuong_T11.xlsx", HCM: "HMED_HoChiMinh_T11.xlsx", LA: "HMED_LongAn_T09.xlsx",
    HCM2: "HMED_HoChiMinh_T11_ban2.xlsx", DN: "HMED_DongNai_T11.xlsx",
  };
  const cutoffs = ["2026-06-30", "2025-12-31", "2023-03-15"];
  const scenarios = [
    { name: "Bình Dương", files: [F.BD], cutoffs },
    { name: "Hồ Chí Minh", files: [F.HCM], cutoffs: ["2026-06-30"] },
    { name: "Long An (hệ ngày 1904, không có sheet đợt điều trị)", files: [F.LA], cutoffs: ["2026-11-27", "2025-12-31"] },
    { name: "Đồng Nai (sheet dự phòng lao riêng)", files: [F.DN], cutoffs: ["2026-06-30"] },
    { name: "Hồ Chí Minh xuất hai lần", files: [F.HCM, F.HCM2], cutoffs: ["2026-06-30"] },
    { name: "Bốn tỉnh cũ", files: [F.BD, F.HCM, F.LA, F.DN], cutoffs },
    { name: "Cả năm tệp", files: [F.BD, F.HCM, F.LA, F.HCM2, F.DN], cutoffs: ["2026-06-30"] },
    { name: "Thứ tự nạp khác", files: [F.DN, F.LA, F.BD], cutoffs: ["2025-12-31"] },
    { name: "Không có tệp", files: [], cutoffs: [] },
  ];
  const results = scenarios.map((s) => runScenario(mods, parsedByName, s));

  const oracle = {
    format: ORACLE_FORMAT,
    generatedBy: "oracle/hmed-probes.cjs",
    now: new Date(NOW).toISOString(),
    seed: args.seed,
    files,
    scenarios: results,
  };
  fs.mkdirSync(path.dirname(args.out), { recursive: true });
  fs.writeFileSync(args.out, JSON.stringify(oracle));
  const runs = results.reduce((s, r) => s + r.runs.length, 0);
  const reports = results.reduce((s, r) => s + r.runs.reduce((t, x) => t + x.reports.length, 0), 0);
  console.log(`${files.length} tệp, ${results.length} kịch bản gộp, ${runs} lượt phân tích, ${reports} báo cáo → ${args.out}`);
}

main();
