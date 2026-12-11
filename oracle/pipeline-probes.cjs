"use strict";

// Oracle cho lớp nạp dữ liệu của HEAD 1.0 (app.js, hàm Bi, trước bước chuẩn hóa bản ghi Ne): nhận diện cột (Ti), loại ca
// phụ, cảnh báo định dạng ngày (inspectDateColumns), gộp trùng 3 bước (wi, có và không có quyết định gỡ trùng), nhóm
// nghi trùng Họ tên + Năm sinh + Giới tính (findSuspectHtnsg) và trùng CCCD khác người (Oi, zzBuildCccdConflictMap).
// Ghi oracle/out/pipeline.oracle.json.
//
//   node oracle/pipeline-probes.cjs [--out <thư mục>]
//
// Bộ đầu vào: tiêu đề cột sinh ngẫu nhiên từ các tên cột HEAD 1.0 chấp nhận, bảng nhỏ ngẫu nhiên có nhiều dòng trùng
// (giá trị lấy từ tập nhỏ có biến thể dấu, hoa thường, khoảng trắng, ô null, ô thiếu khóa), bảng lỗi và tệp HIV INFO giả.
process.env.TZ = "Asia/Ho_Chi_Minh";

const fs = require("node:fs");
const path = require("node:path");
const { loadLegacyApp, LEGACY } = require("./lib/legacy-app.cjs");
const { readTable } = require("./lib/read-table.cjs");
const { toJson } = require("./run.cjs");
const synth = require("./make-synth-hivinfo.cjs");

const FORMAT = 1;
const NBSP = String.fromCharCode(0xa0);
const ZWSP = String.fromCharCode(0x200b);
const BOM = String.fromCharCode(0xfeff);
const EMSP = String.fromCharCode(0x2003);
const IDSP = String.fromCharCode(0x3000);
const LSEP = String.fromCharCode(0x2028);

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Mọi chuỗi trong thân hàm Ti và danh sách arvEndColumns là tên cột HEAD 1.0 chấp nhận.
function acceptedHeaders() {
  const src = fs.readFileSync(path.join(LEGACY, "src", "app.js"), "utf8");
  const start = src.indexOf("const arvEndColumns = [");
  const end = src.indexOf("  function Ne(t, e, n) {", start);
  if (start < 0 || end < 0) throw new Error("Không tìm thấy hàm Ti trong legacy/src/app.js");
  const names = new Set();
  for (const m of src.slice(start, end).matchAll(/"([^"\\]+)"/g)) names.add(m[1]);
  return [...names];
}

function headerVariants(name) {
  const out = [name, name.toUpperCase(), name.toLowerCase(), " " + name + " ", name.normalize("NFD")];
  out.push(name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D"));
  out.push(name.replace(/ /g, "  "), name.replace(/ /g, NBSP), '"' + name + '"', name.replace(/\//g, " / "));
  out.push(name + " (cũ)", "Tỉnh " + name, name.replace(/ /g, ""), name + ZWSP);
  return out;
}

function columnSets(rand) {
  const accepted = acceptedHeaders();
  const extra = ["STT", "Ghi chú", "Họ tên mẹ", "Ngày sinh", "Tỉnh", "Xã", "Mã", "Ngày", "__EMPTY", "__EMPTY_1", "1", "2024"];
  const pool = [...new Set([...accepted.flatMap(headerVariants), ...extra])];
  const sets = [Object.keys(synth.make({ rows: 1, seed: 1 })[0]), accepted, [...accepted].reverse(), [], extra];
  for (const name of accepted) sets.push([name], headerVariants(name));
  for (let k = 0; k < 600; k++) {
    const n = 1 + Math.floor(rand() * 40);
    const set = new Set();
    for (let i = 0; i < n; i++) set.add(pool[Math.floor(rand() * pool.length)]);
    sets.push([...set]);
  }
  return sets;
}

const NAMES = ["Nguyễn Văn An", "nguyen van an", "NGUYỄN VĂN AN", " Nguyễn  Văn An ", "Nguyễn Văn An".normalize("NFD"),
  "Trần Thị Bình", "Tran Thi Binh", "Lê Đức", "LE DUC", "Đỗ Thị Hà", "", " ", ZWSP, "Không rõ", "na", "N/A", "chưa rõ"];
const SEXES = ["Nam", "nam", "NAM", " Nam", "Nữ", "nu", "NỮ", "", "Không rõ", "không xác định"];
const BIRTHS = ["1980", "1980 ", "1980.0", "1990", "1965", "", "Không xác định", "n/a", "80"];
const CCCDS = ["001080000001", "001 080 000 001", "001-080-000-001", "079090000002", "079090000002" + NBSP, "", " ", "0010800000O1",
  "001080" + EMSP + "000001", "001080" + IDSP + "000001", "001080\t000001", "0790" + LSEP + "90000002", ZWSP + "079090000002", "khong ro"];
const CMNDS = ["123456789", "123 456 789", "987654321", "", BOM + "987654321"];
const DATES = ["03/04/2020", "3/4/2020", "2020-04-03", "03-04-2020", "43924", "43924.75", "03/04/20", "31/02/2020", "01/01/1965",
  "15/06/1969", "01/01/1970", "02/01/1970", "31/12/1969", "", "Không rõ", "abc", "1/1/1950", "04/25/2020", "2020-04-03 08:00",
  "3/4/2020 25:00", "—", "12/13/2020", "00/04/2020", "21915", "25569", "25570"];
const ETHNIC = ["Kinh", "", " ", "Tày", "Khmer", ZWSP];
const NOTES = ["", "a", " ", NBSP, "ghi chú", "0"];
const CASE_TYPES = ["Ca chính", "Ca phụ", "ca phu", " CA PHỤ ", "Ca phụ".normalize("NFD"), "", "Ca phụ 2", "caphu"];

function dedupCases(rand) {
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const chance = (p) => rand() < p;
  const STEPS = ["CCCD", "CMND", "XNKĐ"];
  const cases = [];
  for (let k = 0; k < 800; k++) {
    const columns = [];
    const gen = {};
    const add = (names, pool, p = 0.9) => {
      if (!chance(p)) return;
      const name = pick(names);
      if (columns.includes(name)) return;
      columns.push(name);
      gen[name] = pool;
    };
    add(["Mã bệnh nhân", "Mã BN"], null, 0.8);
    add(["Họ và tên", "Họ tên", "HỌ VÀ TÊN"], NAMES, 0.95);
    add(["Giới tính", "Giới"], SEXES, 0.95);
    add(["Năm sinh"], BIRTHS, 0.95);
    add(["Số CCCD", "CCCD"], CCCDS, 0.8);
    add(["Số CMND", "CMND"], CMNDS, 0.7);
    add(["Ngày XN khẳng định đầu tiên", "Ngày XNKĐ"], DATES, 0.85);
    add(["Dân tộc"], ETHNIC, 0.6);
    add(["Ghi chú"], NOTES, 0.5);
    add(["1"], NOTES, 0.15);
    add(["Ngày điều trị ARV lần đầu", "Ngày ARV"], DATES, 0.4);
    add(["Phân loại ca (Ca chính/phụ)"], CASE_TYPES, 0.3);
    // Bảng nhỏ lấy từ vài "người" gốc để tạo nhiều dòng trùng theo từng bước.
    const people = Array.from({ length: 1 + Math.floor(rand() * 6) }, () => {
      const p = {};
      for (const c of columns) p[c] = gen[c] ? pick(gen[c]) : "BN-" + Math.floor(rand() * 5);
      return p;
    });
    const n = 2 + Math.floor(rand() * 30);
    const rows = [];
    for (let i = 0; i < n; i++) {
      const base = pick(people);
      const row = {};
      for (const c of columns) {
        const r = rand();
        if (r < 0.03) continue; // khóa không có trong đối tượng (undefined)
        if (r < 0.05) row[c] = null;
        else if (r < 0.75 || !gen[c]) row[c] = c.startsWith("Mã") ? "BN-" + Math.floor(rand() * 8) : base[c];
        else row[c] = pick(gen[c]);
      }
      rows.push(row);
    }
    const srcs = [];
    let src = 2;
    for (let i = 0; i < n; i++) {
      src += chance(0.2) ? 1 + Math.floor(rand() * 3) : 0;
      srcs.push(src);
      src++;
    }
    let exclusions;
    if (chance(0.4)) {
      exclusions = [];
      const m = 1 + Math.floor(rand() * 8);
      for (let i = 0; i < m; i++) exclusions.push({ step: pick(STEPS), srcA: pick(srcs), srcB: pick(srcs) });
    }
    cases.push({ columns, rows, srcs, exclusions });
  }
  return cases;
}

// Bảng nhỏ cho các nhánh lỗi và các trường hợp thiếu cột của hàm Bi.
function intakeTables() {
  const row = (o) => o;
  return [
    { name: "empty", columns: [], rows: [] },
    { name: "no-province", columns: ["Họ và tên", "Xã/Phường hiện tại"], rows: [row({ "Họ và tên": "A", "Xã/Phường hiện tại": "X" })] },
    { name: "no-commune", columns: ["Tỉnh/TP hiện tại", "Họ và tên"], rows: [row({ "Tỉnh/TP hiện tại": "P", "Họ và tên": "A" })] },
    {
      name: "commune-code-only",
      columns: ["Tỉnh HT", "Mã Xã HT", "Phân loại ca"],
      rows: [
        row({ "Tỉnh HT": "P", "Mã Xã HT": "1", "Phân loại ca": "Ca phụ" }),
        row({ "Tỉnh HT": "P", "Mã Xã HT": "2", "Phân loại ca": "Ca chính" }),
      ],
    },
    {
      name: "all-secondary",
      columns: ["Tỉnh/TP hiện tại", "Xã/Phường hiện tại", "Loại ca"],
      rows: [row({ "Tỉnh/TP hiện tại": "P", "Xã/Phường hiện tại": "X", "Loại ca": "ca phụ" })],
    },
    {
      name: "row0-missing-key",
      columns: ["Tỉnh/TP hiện tại", "Xã/Phường hiện tại", "Ngày XNKĐ"],
      rows: [row({ "Tỉnh/TP hiện tại": "P", "Xã/Phường hiện tại": "X" }), row({ "Tỉnh/TP hiện tại": "P", "Xã/Phường hiện tại": "X", "Ngày XNKĐ": "13/25/2020" })],
    },
  ];
}

// Oi và zzBuildCccdConflictMap chỉ đọc dòng gốc (_raw) qua cột nhận diện (Xt) và số dòng nguồn (_src) của bản ghi Ne.
function cccdConflicts(app, rows, srcs, colMap) {
  app.setState({ colMap });
  const recs = rows.map((r, i) => ({ _raw: r, _src: srcs[i] }));
  return { same: app.Oi(recs), conflicts: app.zzBuildCccdConflictMap(recs) };
}

// Các bước của Bi() từ Ti tới Oi, như oracle/run.cjs.
function intake(app, rawAll, keepSecondary) {
  try {
    if (!rawAll.length) throw new Error("File không có dữ liệu");
    const cols = Object.keys(rawAll[0]);
    const colMap = app.Ti(cols);
    if (!colMap.province) throw new Error("Không nhận diện được Tỉnh/TP hiện tại.");
    if (!colMap.commune && !colMap.communeCode) throw new Error("Không nhận diện được tên hoặc mã Xã/Phường hiện tại.");
    const keptRows = [];
    const keptSrcs = [];
    const secondary = [];
    rawAll.forEach((row, idx) => {
      if (colMap.caseType && !keepSecondary && app.dateUtils.isSecondaryCaseValue(row[colMap.caseType])) secondary.push(idx + 2);
      else {
        keptRows.push(row);
        keptSrcs.push(idx + 2);
      }
    });
    const dateFormatWarnings = app.dateUtils.inspectDateColumns(keptRows, colMap);
    const dedup = app.wi(keptRows, cols, colMap, keptSrcs);
    const suspect = app.zzComputeSuspectHtnsg(dedup.rows, dedup.srcs, colMap);
    const cccd = cccdConflicts(app, keptRows, keptSrcs, colMap);
    return { columns: cols, colMap, secondary, keptSrcs, dateFormatWarnings, dedup, suspect, cccd };
  } catch (err) {
    return { error: err.message };
  }
}

function main() {
  const args = { out: path.join(__dirname, "out") };
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--out") args.out = argv[++i];
    else throw new Error("Tham số không hợp lệ: " + argv[i]);
  }
  const offset = new Date(2026, 0, 1).getTimezoneOffset();
  if (offset !== -420) throw new Error(`Múi giờ không phải UTC+7 (offset ${offset}). Node chưa nhận TZ.`);

  const app = loadLegacyApp();
  const rand = rng(20261211);

  const columns = columnSets(rand).map((set) => [set, app.Ti(set)]);

  const dedup = dedupCases(rand).map((c) => {
    const colMap = app.Ti(c.columns);
    const result = app.wi(c.rows, c.columns, colMap, c.srcs, c.exclusions);
    return [
      c,
      {
        colMap,
        dateFormatWarnings: app.dateUtils.inspectDateColumns(c.rows, colMap),
        secondary: c.rows.map((r) => (colMap.caseType ? app.dateUtils.isSecondaryCaseValue(r[colMap.caseType]) : false)),
        dedup: result,
        suspect: app.zzComputeSuspectHtnsg(result.rows, result.srcs, colMap),
        cccd: cccdConflicts(app, c.rows, c.srcs, colMap),
      },
    ];
  });

  const tables = intakeTables().map((t) => [t, intake(app, t.rows, false)]);

  // Tệp HIV INFO giả: hai cỡ, mỗi cỡ một bản xlsx và một bản CSV UTF-16LE; bản lớn chạy thêm chế độ giữ ca phụ.
  const dataDir = path.join(args.out, "pipeline");
  fs.mkdirSync(dataDir, { recursive: true });
  const files = [];
  for (const spec of [{ rows: 2000, seed: 20261211 }, { rows: 300, seed: 11 }]) {
    const written = synth.write(synth.make(spec), { out: dataDir, ...spec });
    for (const file of written) {
      const raw = readTable(file);
      files.push([{ file: path.basename(file), keepSecondary: false }, intake(app, raw, false)]);
      if (spec.rows === 2000) files.push([{ file: path.basename(file), keepSecondary: true }, intake(app, raw, true)]);
    }
  }

  const result = { format: FORMAT, timezone: process.env.TZ, columns, dedup, tables, files };
  const outFile = path.join(args.out, "pipeline.oracle.json");
  fs.writeFileSync(outFile, toJson(result) + "\n");
  let groups = 0;
  let conflicts = 0;
  for (const [, r] of dedup) {
    groups += r.dedup.audit.length;
    conflicts += r.cccd.same.size;
  }
  console.log(
    `${columns.length} bộ tiêu đề, ${dedup.length} bảng gộp trùng (${groups} nhóm, ${conflicts} dòng trùng CCCD khác người), ${tables.length} bảng lỗi, ${files.length} lượt tệp → ${outFile}`,
  );
}

main();
