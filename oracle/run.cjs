"use strict";

// Oracle HEAD 1.0: chạy các bước dữ liệu của HEAD 1.0 trên một tệp HIV INFO và xuất JSON kết quả chuẩn để HEAD 2.0
// so khớp (thiết kế mục 16.1). Thứ tự các bước giống hàm Bi() trong legacy/src/app.js.
//
//   node oracle/run.cjs <tệp .xlsx|.csv> [--out <thư mục>] [--export-date yyyy-mm-dd] [--keep-secondary]
//
// Múi giờ cố định Asia/Ho_Chi_Minh như máy người dùng, vì HEAD 1.0 phụ thuộc giờ địa phương (Phụ lục B, LECH-01).
process.env.TZ = "Asia/Ho_Chi_Minh";

const fs = require("node:fs");
const path = require("node:path");
const { loadLegacyApp } = require("./lib/legacy-app.cjs");
const { readTable } = require("./lib/read-table.cjs");

const ORACLE_FORMAT = 1;

function parseArgs(argv) {
  const args = { file: null, out: path.join(__dirname, "out"), exportDate: null, keepSecondary: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--out") args.out = argv[++i];
    else if (a === "--export-date") args.exportDate = argv[++i];
    else if (a === "--keep-secondary") args.keepSecondary = true;
    else if (!args.file) args.file = a;
    else throw new Error("Tham số không hợp lệ: " + a);
  }
  if (!args.file) throw new Error("Thiếu tệp dữ liệu. Cách dùng: node oracle/run.cjs <tệp> [--out <thư mục>]");
  return args;
}

function localIso(date) {
  if (Number.isNaN(date.getTime())) return "Invalid Date";
  const p = (n, w = 2) => String(n).padStart(w, "0");
  return (
    `${p(date.getFullYear(), 4)}-${p(date.getMonth() + 1)}-${p(date.getDate())}` +
    `T${p(date.getHours())}:${p(date.getMinutes())}:${p(date.getSeconds())}.${p(date.getMilliseconds(), 3)}`
  );
}

// Ngày ghi theo giờ địa phương kèm tiền tố, để phân biệt với chuỗi; Map và Set ghi thành mảng có thứ tự.
// Kiểm tra theo nhãn kiểu, không dùng instanceof: Map, Set do mã HEAD 1.0 tạo thuộc realm của vm.
const tag = (v) => Object.prototype.toString.call(v);
function toJson(value) {
  return JSON.stringify(
    value,
    function replacer(key, v) {
      const original = this[key];
      if (tag(original) === "[object Date]") return { $date: localIso(original) };
      if (tag(original) === "[object Map]") return { $map: [...original.entries()] };
      if (tag(original) === "[object Set]") return { $set: [...original] };
      if (typeof original === "number" && !Number.isFinite(original)) return { $number: String(original) };
      if (Object.is(original, -0)) return { $number: "-0" };
      return v;
    },
    2,
  );
}

async function run(args) {
  const offset = new Date(2026, 0, 1).getTimezoneOffset();
  if (offset !== -420) throw new Error(`Múi giờ không phải UTC+7 (offset ${offset}). Node chưa nhận TZ.`);

  const app = loadLegacyApp();
  await app.loadCommuneMapping();
  const rawAll = readTable(args.file);
  if (!rawAll.length) throw new Error("File không có dữ liệu");

  const cols = Object.keys(rawAll[0]);
  const colMap = app.Ti(cols);
  if (!colMap.province) throw new Error("Không nhận diện được Tỉnh/TP hiện tại.");
  if (!colMap.commune && !colMap.communeCode) throw new Error("Không nhận diện được tên hoặc mã Xã/Phường hiện tại.");

  // Bước 0: loại ca phụ trước khi gộp trùng.
  const keptRows = [];
  const keptSrcs = [];
  const secondarySrcs = [];
  rawAll.forEach((row, idx) => {
    if (colMap.caseType && !args.keepSecondary && app.dateUtils.isSecondaryCaseValue(row[colMap.caseType])) {
      secondarySrcs.push(idx + 2);
    } else {
      keptRows.push(row);
      keptSrcs.push(idx + 2);
    }
  });
  const dateFormatWarnings = app.dateUtils.inspectDateColumns(keptRows, colMap);

  // Ngày xuất tệp: HEAD 1.0 lấy lastModified của tệp; oracle cho đặt cố định để kết quả lặp lại được.
  const exportDate = args.exportDate
    ? new Date(...args.exportDate.split("-").map((n, i) => (i === 1 ? Number(n) - 1 : Number(n))))
    : fs.statSync(args.file).mtime;
  app.setState({ colMap, exportDate });

  // Bước 1: gộp trùng 3 bước.
  const dedup = app.wi(keptRows, cols, colMap, keptSrcs);
  const dupStep = new Map();
  const dupMaster = new Map();
  for (const group of dedup.audit) {
    for (const src of group.removed) {
      dupStep.set(src, group.step);
      dupMaster.set(src, group.master);
    }
  }
  const suspectHtnsg = app.zzComputeSuspectHtnsg(dedup.rows, dedup.srcs, colMap);
  app.setState({ dupStep, dupMaster, suspectHtnsg });

  // Bước 2: chuẩn hóa bản ghi trên dữ liệu thô (dt) và dữ liệu đã lọc trùng (j).
  const raw = keptRows.map((row, i) => app.Ne(row, keptSrcs[i], colMap));
  const deduped = dedup.rows.map((row, i) => app.Ne(row, dedup.srcs[i], colMap));

  // Bước 3: trùng CCCD khác người và các cờ lỗi logic (trên dữ liệu thô).
  const cccdSame = app.Oi(raw);
  const cccdConflict = app.zzBuildCccdConflictMap(raw);
  app.setState({ cccdSame, cccdConflict });
  for (const rec of raw) {
    rec.flags = app.Ri(rec);
    rec.anyLogic = rec.flags.some(Boolean);
  }

  // Bước 4: ngày chốt mặc định là Ngày XNKĐ mới nhất trên dữ liệu đã lọc trùng.
  let cutoff = null;
  for (const rec of deduped) if (rec.dxDate && (!cutoff || rec.dxDate > cutoff)) cutoff = rec.dxDate;

  const strip = (rec) => {
    // Bỏ tham chiếu tới dòng gốc (đã có ở mục input) để tệp gọn; giữ mọi trường đã tính.
    const { r, ...rest } = rec;
    return rest;
  };

  const result = {
    format: ORACLE_FORMAT,
    legacy: "HEAD 1.0 (legacy/src/app.js)",
    timezone: process.env.TZ,
    input: { file: path.basename(args.file), rows: rawAll.length, columns: cols },
    colMap,
    exportDate,
    steps: {
      secondary: { removedSrcs: secondarySrcs, keepSecondary: args.keepSecondary },
      dateFormatWarnings,
      dedup: { audit: dedup.audit, keptCount: dedup.rows.length, keptSrcs: dedup.srcs, suspectHtnsg },
      records: { raw: raw.map(strip), deduped: deduped.map(strip) },
      cccd: { sameCccdDifferentPerson: cccdSame, conflicts: cccdConflict },
      logicFlagNames: app.Tn,
      cutoff,
    },
  };

  fs.mkdirSync(args.out, { recursive: true });
  const outFile = path.join(args.out, path.basename(args.file).replace(/\.[^.]+$/, "") + ".oracle.json");
  fs.writeFileSync(outFile, toJson(result) + "\n");
  return { outFile, result };
}

if (require.main === module) {
  (async () => {
  try {
    const { outFile, result } = await run(parseArgs(process.argv.slice(2)));
    const s = result.steps;
    console.log(
      `${result.input.rows} dòng · ca phụ ${s.secondary.removedSrcs.length} · sau gộp trùng ${s.dedup.keptCount}` +
        ` · nhóm trùng ${s.dedup.audit.length} · có cờ logic ${s.records.raw.filter((r) => r.anyLogic).length}` +
        `\n→ ${outFile}`,
    );
  } catch (e) {
    console.error(e.stack || String(e));
    process.exit(1);
  }
  })();
}

module.exports = { run, parseArgs, toJson };
