"use strict";

// Sinh tệp TT05 giả (Thông tư 05/2023/TT-BYT, mẫu "Xuất theo biểu" của HIV-INFO) cho HEAD 2.1.0. Số liệu hoàn toàn
// hư cấu; tên tỉnh lấy từ danh mục hành chính, tên cơ sở là tên giả. Cấu trúc tiêu đề 9 biểu (chữ, ô gộp) lấy từ
// lib/tt05-layout.json, chép từ tệp xuất thật, không có số liệu. Cùng seed cho cùng tệp.
//
//   node oracle/make-synth-tt05.cjs [--seed 20261221] [--out oracle/out/tt05]
//
// Ghi ra:
//   tinh-<mã>.xlsx          tệp tuyến Tỉnh, 1 dòng tỉnh mỗi kỳ, kỳ xếp Q2, Q1, Q3 như tệp thật
//   tinh-<mã>-lietke.xlsx   tệp liệt kê: dòng tỉnh và dòng cơ sở, có cặp cơ sở tên cũ/mới ở Q1, hai cơ sở trùng tên,
//                           cơ sở trống toàn dòng ở Q3, dòng nhãn kỳ cộng cả tỉnh lẫn cơ sở
//   vien-gia.xlsx           tệp tuyến Viện: một nhóm tỉnh
//   tw.xlsx                 tệp tuyến TW: 34 tỉnh, kỳ xếp Q3, Q1, Q2
//   loi/<mã quy tắc>.xlsx   mỗi tệp lỗi chỉ vi phạm một quy tắc; thêm tệp biên không vi phạm
//   manifest.json           danh sách tệp, đơn vị, kỳ và các phát hiện mong đợi
//
// Bộ kiểm tra tham chiếu (lib/tt05-check.cjs) đọc lại từng tệp vừa ghi; nếu phát hiện khác manifest thì script dừng.
process.env.TZ = "Asia/Ho_Chi_Minh";

const fs = require("node:fs");
const path = require("node:path");
const { XLSX } = require("./lib/read-table.cjs");
const { LEGACY } = require("./lib/legacy-app.cjs");
const { LAYOUT, readWorkbook, checkFile, crossCheck } = require("./lib/tt05-check.cjs");

function parseArgs(argv) {
  const args = { seed: 20261221, out: path.join(__dirname, "out", "tt05") };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--seed") args.seed = Number(argv[++i]);
    else if (argv[i] === "--out") args.out = argv[++i];
  }
  return args;
}

// mulberry32, như make-synth-hivinfo.cjs.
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

const YEAR = 2026;
const QUARTERS = [1, 2, 3];
const label = (q) => `Quý ${q} - Năm ${YEAR}`;

function provinces() {
  const rows = JSON.parse(fs.readFileSync(path.join(LEGACY, "src", "data", "maprows.json"), "utf8"));
  const seen = new Map();
  for (const r of rows) if (!seen.has(r[0])) seen.set(r[0], r[3]);
  return [...seen].map(([name, code]) => ({ name, code })).sort((a, b) => a.code.localeCompare(b.code));
}

// ---------------------------------------------------------------------------------------------------------------
// Mô hình số liệu của một cơ sở qua các quý. Mỗi biểu là mảng giá trị đánh theo cột (1-based, cột 1–2 bỏ trống).
// Mọi ràng buộc đều là đẳng thức hoặc bất đẳng thức tuyến tính, nên dòng tỉnh = tổng cơ sở vẫn giữ đúng chúng.
// ---------------------------------------------------------------------------------------------------------------

const SHEET_COLS = Object.fromEntries(LAYOUT.sheets.map((s) => [s.name, s.cols]));
const B2_GROUPS = [3, 15, 27, 39, 51, 63, 75, 87, 99, 111, 123, 135, 147]; // >=15 tuổi; 63 = PNMT = 75 + 87
const B2_U15 = 159;
const B2_TOTAL = 171;
const B4_BLOCKS = { prev: 3, during: 10, fresh: 17, again: 24, inn: 31, out: 38, lost: 45, dead: 52, end: 59 };
const B4_VL = { t6: 66, s6: 73, ty: 80, sy: 87 };
const B5_BLOCKS = [3, 10, 17, 24, 31, 38, 45];

function blank(sheet) {
  return new Array(SHEET_COLS[sheet] + 1).fill(0);
}

// Khối 7 cột: dưới 15 (Tổng, Nam, Nữ), từ 15 (Tổng, Nam, Nữ), Tổng. cells = [u15 nam, u15 nữ, ≥15 nam, ≥15 nữ].
function put7(arr, base, cells) {
  const [um, uf, am, af] = cells;
  arr[base] = um + uf;
  arr[base + 1] = um;
  arr[base + 2] = uf;
  arr[base + 3] = am + af;
  arr[base + 4] = am;
  arr[base + 5] = af;
  arr[base + 6] = um + uf + am + af;
}

function putTmf(arr, base, m, f) {
  arr[base] = m + f;
  arr[base + 1] = m;
  arr[base + 2] = f;
}

// list: các quý liên tiếp đánh số từ 1; quý 5 là quý I của năm thứ hai (lũy tích của Bảng 1 bắt đầu lại).
function facilityModel(seed, scale, services, list = QUARTERS) {
  const r = rng(seed);
  const int = (max) => Math.floor(r() * (max + 1));
  const sc = (n) => Math.max(0, Math.round(n * scale));
  // Trạng thái tồn: ARV theo 4 ô tuổi-giới, Methadone theo giới, PrEP đang điều trị theo 5 nhóm.
  const arv = services.arv ? [sc(4 + int(6)), sc(3 + int(5)), sc(120 + int(200)), sc(50 + int(80))] : [0, 0, 0, 0];
  const mmt = services.mmt ? [sc(60 + int(90)), sc(2 + int(6))] : [0, 0];
  const prep = services.prep ? [sc(int(10)), sc(30 + int(60)), sc(int(8)), sc(int(6)), sc(5 + int(15))] : [0, 0, 0, 0, 0];
  const quarters = {};
  const starts = [];
  for (const q of list) {
    const s = {};
    // Bảng 1: 6 nhóm × (BKT, BCS, CBT); BKT chủ yếu cho người sử dụng ma túy.
    const b1 = blank("Bảng 1");
    for (let g = 0; g < 6; g++) {
      const base = 3 + 3 * g;
      b1[base] = g === 0 ? sc(80 + int(150)) : 0;
      b1[base + 1] = sc(int(g === 0 ? 120 : 200));
      b1[base + 2] = g === 2 || g === 3 ? sc(int(120)) : sc(int(4));
      for (let k = 0; k < 3; k++) b1[21 + k] += b1[base + k];
    }
    if (q % 4 !== 1) for (let c = 3; c <= 23; c++) b1[c] += quarters[q - 1]["Bảng 1"][c];
    s["Bảng 1"] = b1;

    // Bảng 2: mỗi nhóm × (lượt XN, lượt dương, người XN, người dương) × (Tổng, Nam, Nữ). Sinh riêng từng giới để
    // người ≤ lượt và dương ≤ XN đúng ở mọi cột.
    const b2 = blank("Bảng 2");
    const male = { 3: 0.92, 15: 0.08, 27: 1, 39: 0.5, 51: 0.35, 75: 0, 87: 0, 99: 0.75, 111: 0.9, 123: 0.55, 135: 1, 147: 0.5, [B2_U15]: 0.5 };
    const volume = { 3: 60, 15: 25, 27: 90, 39: 10, 51: 15, 75: 80, 87: 30, 99: 20, 111: 25, 123: 20, 135: 40, 147: 300, [B2_U15]: 15 };
    const posRate = { 3: 0.03, 15: 0.01, 27: 0.04, 39: 0.03, 51: 0.05, 75: 0.002, 87: 0.002, 99: 0.02, 111: 0.01, 123: 0.01, 135: 0.002, 147: 0.004, [B2_U15]: 0.01 };
    for (const base of [...B2_GROUPS.filter((b) => b !== 63), B2_U15]) {
      const tot = sc(volume[base] * (0.85 + 0.3 * r()));
      const parts = [];
      for (const pm of [male[base], 1 - male[base]]) {
        const lx = Math.round(tot * pm);
        const lowRisk = [75, 87, 135, 147].includes(base);
        const ld = lowRisk
          ? (!services.arv && (base === 75 || base === 87) ? 0 : Math.floor(lx * posRate[base]))
          : Math.min(lx, Math.round(lx * posRate[base] * (0.5 + r())) + (r() < posRate[base] * 10 && lx > 0 ? 1 : 0));
        const nx = Math.max(0, lx - int(Math.floor(lx * 0.05)));
        const nd = Math.min(nx, ld);
        parts.push([lx, ld, nx, nd]);
      }
      for (let k = 0; k < 4; k++) putTmf(b2, base + 3 * k, parts[0][k], parts[1][k]);
    }
    for (let c = 0; c < 12; c++) b2[63 + c] = b2[75 + c] + b2[87 + c];
    for (let c = 0; c < 12; c++) {
      let sum = 0;
      for (const base of B2_GROUPS) if (base !== 75 && base !== 87) sum += b2[base + c];
      b2[B2_TOTAL + c] = sum + b2[B2_U15 + c];
    }
    s["Bảng 2"] = b2;

    // Bảng 3: Methadone.
    const b3 = blank("Bảng 3");
    if (services.mmt) {
      for (let g = 0; g < 2; g++) mmt[g] = Math.max(0, mmt[g] + Math.round(mmt[g] * (r() - 0.45) * 0.08));
      const parts = mmt.map((d) => {
        const g6 = d - int(Math.floor(d * 0.12));
        const g12 = g6 - int(Math.floor(g6 * 0.1));
        const hiv = int(Math.floor(d * 0.1));
        const site = d - int(Math.floor(d * 0.3));
        const many = int(Math.floor(d * 0.4));
        const quit = int(Math.max(1, Math.floor(d * 0.04)));
        return [d, g6, g12, hiv, site, d - site, many, quit];
      });
      for (let k = 0; k < 8; k++) putTmf(b3, 3 + 3 * k, parts[0][k], parts[1][k]);
    }
    s["Bảng 3"] = b3;

    // Bảng 4: ARV. Mỗi ô tuổi-giới cân đối riêng nên dòng Tổng cũng cân đối.
    const b4 = blank("Bảng 4");
    const flows = { prev: [], fresh: [], again: [], inn: [], out: [], lost: [], dead: [], end: [] };
    for (let i = 0; i < 4; i++) {
      const prev = arv[i];
      const adult = i >= 2;
      const fresh = services.arv ? Math.round((0.75 + 0.25 * r()) * (adult ? Math.max(2, Math.round(prev * 0.03)) : 1)) : 0;
      const again = services.arv ? int(adult ? Math.max(1, Math.round(prev * 0.006)) : 0) : 0;
      const inn = services.arv ? int(Math.max(1, Math.round(prev * 0.01))) : 0;
      const out = inn;
      const lost = Math.min(prev - out, int(Math.round(prev * 0.008)));
      const dead = Math.min(prev - out - lost, int(Math.round(prev * 0.004)));
      const end = prev + fresh + again + inn - out - lost - dead;
      for (const [k, v] of Object.entries({ prev, fresh, again, inn, out, lost, dead, end })) flows[k].push(v);
      arv[i] = end;
    }
    for (const k of Object.keys(flows)) put7(b4, B4_BLOCKS[k], flows[k]);
    starts[q] = flows.fresh;
    const t6 = (starts[q - 2] ?? flows.fresh).map((v) => Math.round(v * 0.8));
    const s6 = t6.map((v) => v - int(Math.floor(v * 0.06)));
    const base = flows.prev.map((v, i) => v + flows.fresh[i] + flows.again[i] + flows.inn[i]);
    const ty = base.map((v) => int(Math.floor(v * 0.3)));
    const sy = ty.map((v) => v - int(Math.floor(v * 0.05)));
    put7(b4, B4_VL.t6, t6);
    put7(b4, B4_VL.s6, s6);
    put7(b4, B4_VL.ty, ty);
    put7(b4, B4_VL.sy, sy);
    s["Bảng 4"] = b4;

    // Bảng 5: lao tiềm ẩn, đồng nhiễm lao.
    const b5 = blank("Bảng 5");
    if (services.arv) {
      const start = flows.fresh.map((v) => v - int(Math.floor(v * 0.3)));
      const done = start.map((v) => int(v));
      const onArt = flows.end.map((v) => int(Math.floor(v * 0.03)));
      const onDone = onArt.map((v) => int(v));
      const tb = flows.end.map((v) => int(Math.floor(v * 0.004)));
      const tbStart = tb.map((v) => int(v));
      const tbArv = [0, 0, Math.min(int(1), b2[109]), Math.min(int(1), b2[110])]; // ≤ người dương tính nhóm lao (Bảng 2)
      [start, done, onArt, onDone, tb, tbStart, tbArv].forEach((cells, k) => put7(b5, B5_BLOCKS[k], cells));
    }
    s["Bảng 5"] = b5;

    // Bảng 6: dự phòng lây truyền mẹ con.
    const b6 = blank("Bảng 6");
    let births = 0;
    if (services.arv) {
      b6[4] = int(3);
      b6[5] = int(2) + b2[72];
      b6[6] = int(1);
      b6[3] = b6[4] + b6[5] + b6[6];
      b6[7] = int(b6[3]);
      b6[8] = b6[7] - int(Math.floor(b6[7] * 0.2));
      b6[9] = b6[7] - int(Math.floor(b6[7] * 0.3));
      b6[10] = 0;
      // Giữ tổng ba thời điểm, cân đối hai chiều B6-05 và số trẻ của mẫu sạch.
      b6[4] = b6[3] - b2[72];
      b6[5] = b2[72];
      b6[6] = 0;
      b6[7] = b6[3];
      births = b6[7];
    }
    s["Bảng 6"] = b6;

    // Bảng 7: chẩn đoán sớm trẻ dưới 18 tháng: 3 khối (Tổng, âm, dương, không xác định); khối 1 = khối 2 + khối 3.
    const b7 = blank("Bảng 7");
    if (services.arv) {
      let remaining = births;
      for (const bb of [7, 11]) {
        b7[bb + 1] = int(Math.min(bb === 7 ? 3 : 1, remaining)); // không vượt số trẻ đẻ sống (quy tắc R B7-03)
        b7[bb + 2] = remaining > b7[bb + 1] && r() < 0.05 ? 1 : 0;
        b7[bb + 3] = remaining > b7[bb + 1] + b7[bb + 2] && r() < 0.05 ? 1 : 0;
        b7[bb] = b7[bb + 1] + b7[bb + 2] + b7[bb + 3];
        remaining -= b7[bb];
      }
      for (let c = 0; c < 4; c++) b7[3 + c] = b7[7 + c] + b7[11 + c];
    }
    s["Bảng 7"] = b7;

    // Bảng 8: PrEP (Tổng, NCMT, MSM, PNBD, TG, Khác) × (mới, ít nhất 1 lần, đang điều trị cuối kỳ).
    const b8 = blank("Bảng 8");
    if (services.prep) {
      for (let g = 0; g < 5; g++) {
        const fresh = int(Math.max(1, Math.round(prep[g] * 0.25)));
        const atLeast = prep[g] + fresh;
        const current = atLeast - int(Math.floor(atLeast * 0.08));
        b8[4 + g] = fresh;
        b8[10 + g] = atLeast;
        b8[16 + g] = current;
        prep[g] = current;
      }
      for (const bb of [3, 9, 15]) b8[bb] = b8[bb + 1] + b8[bb + 2] + b8[bb + 3] + b8[bb + 4] + b8[bb + 5];
    }
    s["Bảng 8"] = b8;

    const b9 = blank("Bảng 9");
    b9[3] = sc(int(40));
    b9[4] = b9[3] * (5 + int(20));
    s["Bảng 9"] = b9;

    // Ô trống: khối "trong kỳ báo cáo" của Bảng 4 luôn trống trong tệp HIV-INFO; cơ sở không có dịch vụ thì trống cả biểu.
    for (let c = 0; c < 7; c++) b4[B4_BLOCKS.during + c] = null;
    if (!services.mmt) s["Bảng 3"] = s["Bảng 3"].map(() => null);
    if (!services.arv) for (const n of ["Bảng 4", "Bảng 5", "Bảng 6", "Bảng 7"]) s[n] = s[n].map(() => null);
    if (!services.prep) s["Bảng 8"] = s["Bảng 8"].map(() => null);
    quarters[q] = s;
  }
  return quarters;
}

// Dòng tỉnh = tổng các cơ sở; ô trống ở mọi cơ sở thì là 0, trừ khối luôn trống của Bảng 4.
function sumModels(models, list = QUARTERS) {
  const out = {};
  for (const q of list) {
    out[q] = {};
    for (const sheet of Object.keys(SHEET_COLS)) {
      const arr = blank(sheet);
      for (const m of models) m[q][sheet].forEach((v, c) => (arr[c] += v ?? 0));
      if (sheet === "Bảng 4") for (let c = 0; c < 7; c++) arr[B4_BLOCKS.during + c] = null;
      out[q][sheet] = arr;
    }
  }
  return out;
}

const SERVICE_PATTERNS = [
  { arv: true, mmt: true, prep: true },
  { arv: true, mmt: false, prep: true },
  { arv: true, mmt: false, prep: false },
  { arv: false, mmt: true, prep: false },
  { arv: false, mmt: false, prep: false },
  { arv: true, mmt: true, prep: false },
  { arv: false, mmt: false, prep: true },
];

function provinceUnits(seed, index, province, list = QUARTERS) {
  const r = rng(seed ^ Math.imul(index + 1, 0x9e3779b1));
  const count = 5 + Math.floor(r() * 4);
  const scale = 0.4 + r() * 1.6;
  const facilities = [];
  for (let f = 0; f < count; f++) {
    const services = SERVICE_PATTERNS[f % SERVICE_PATTERNS.length];
    const kind = services.arv ? "TTYT KV" : services.mmt ? "Cơ sở Methadone" : "Trạm Y tế";
    facilities.push({
      name: `${kind} Giả ${String(f + 1).padStart(2, "0")}`,
      model: facilityModel((seed + 7919 * (index + 1) + 104729 * (f + 1)) >>> 0, scale, services, list),
    });
  }
  return { ...province, facilities, model: sumModels(facilities.map((f) => f.model), list) };
}

// ---------------------------------------------------------------------------------------------------------------
// Ghi tệp "Xuất theo biểu".
// ---------------------------------------------------------------------------------------------------------------

const colName = (c) => XLSX.utils.encode_col(c - 1);

// blocks: [{ label, rows: [{ name, values: { sheet: arr } }] }]. Dòng nhãn kỳ: cột A trống, cột B là nhãn, các cột số
// là công thức SUM của các dòng đơn vị bên dưới (giá trị lưu sẵn = tổng mọi dòng, như HIV-INFO).
function buildWorkbook(blocks, opts = {}) {
  const wb = XLSX.utils.book_new();
  for (const spec of LAYOUT.sheets) {
    if (opts.dropSheet === spec.name) continue;
    const ws = {};
    for (const [r, c, text] of spec.cells) ws[XLSX.utils.encode_cell({ r: r - 1, c: c - 1 })] = { t: "s", v: text };
    if (opts.headerEdit && opts.headerEdit.sheet === spec.name) {
      const ref = opts.headerEdit.cell;
      ws[ref] = { t: "s", v: opts.headerEdit.text };
    }
    // shortHeader: biểu có tiêu đề đến dòng 7, số liệu từ dòng 8 (gặp ở tệp thật). noLabel: tệp không có nhãn kỳ (NT-05).
    let row = opts.shortHeader === spec.name ? 8 : 9;
    let stt = 0;
    for (const full of blocks) {
      // Đơn vị không có dòng ở biểu này thì values[tên biểu] là undefined (tệp xã: bệnh viện chỉ có ở Bảng 2).
      const block = { ...full, rows: full.rows.filter((u) => u.values[spec.name]) };
      const first = row + 1;
      const last = row + block.rows.length;
      ws[`B${row}`] = { t: "s", v: opts.noLabel ? "" : block.label };
      for (let c = 3; c <= spec.cols; c++) {
        let sum = 0;
        for (const u of block.rows) {
          const v = u.values[spec.name][c];
          if (typeof v === "number") sum += v;
        }
        ws[`${colName(c)}${row}`] = { t: "n", v: sum, f: `SUM(${colName(c)}${first}:${colName(c)}${last})` };
      }
      row++;
      if (!opts.continueStt) stt = 0;
      for (const u of block.rows) {
        ws[`A${row}`] = { t: "n", v: ++stt };
        ws[`B${row}`] = { t: "s", v: u.name };
        for (let c = 3; c <= spec.cols; c++) {
          const v = u.values[spec.name][c];
          ws[`${colName(c)}${row}`] = v === null || v === undefined ? { t: "s", v: "" } : typeof v === "number" ? { t: "n", v } : { t: "s", v: String(v) };
        }
        row++;
      }
    }
    ws["!ref"] = `A1:${colName(spec.cols)}${Math.max(row - 1, 8)}`;
    ws["!merges"] = spec.merges.map((m) => XLSX.utils.decode_range(m));
    ws["!cols"] = [{ wch: 6 }, { wch: 30 }];
    XLSX.utils.book_append_sheet(wb, ws, opts.rename?.[spec.name] ?? spec.name);
  }
  opts.edit?.(wb.Sheets);
  if (opts.swapSheets) {
    const [a, b] = opts.swapSheets.map((n) => wb.SheetNames.indexOf(n));
    [wb.SheetNames[a], wb.SheetNames[b]] = [wb.SheetNames[b], wb.SheetNames[a]];
  }
  return wb;
}

function writeWorkbook(wb, file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // compression false: SheetJS ghi ZIP không nén, không dấu thời gian thay đổi, nên cùng seed cho cùng byte.
  fs.writeFileSync(file, XLSX.write(wb, { type: "buffer", bookType: "xlsx", bookSST: true, compression: false }));
}

const clone = (v) => JSON.parse(JSON.stringify(v));

function provinceBlocks(p, order) {
  return order.map((q) => ({ label: label(q), rows: [{ name: p.name, values: clone(p.model[q]) }] }));
}

// ---------------------------------------------------------------------------------------------------------------
// Tệp lỗi: mỗi tệp sửa bản sao của tệp tỉnh để vi phạm đúng một quy tắc, giữ mọi quy tắc khác. Ô sửa mặc định ở kỳ Q2,
// là khối đầu tiên của tệp. expect: phát hiện mong đợi, ngoài các phát hiện của tệp gốc (tệp gốc không có).
// ---------------------------------------------------------------------------------------------------------------

function defects(p, order, all) {
  const list = [];
  const add = (rule, note, mutate, expect, opts = {}) => {
    const blocks = provinceBlocks(p, order);
    const v = blocks[0].rows[0].values;
    mutate(v, blocks);
    list.push({ rule, note, blocks, opts, expect: expect.map((e) => ({ rule, period: blocks[0].label, unit: p.name, ...e })) });
  };
  const bump = (arr, cols, d) => cols.forEach((c) => (arr[c] += d));

  add("S-01", "Thiếu Bảng 9", () => {}, [{ sheet: "Bảng 9", period: null, unit: null }], { dropSheet: "Bảng 9" });
  add("S-01", "Đổi chữ một tiêu đề cột của Bảng 3", () => {}, [{ sheet: "Bảng 3", period: null, unit: null }], {
    headerEdit: { sheet: "Bảng 3", cell: "L3", text: "Số bệnh nhân dương tính HIV" }, // ô gốc: "Số bệnh nhân HIV (+)"
  });
  add("S-02", "Nhãn kỳ không hợp lệ", (v, blocks) => (blocks[0].label = `Quý 5 - Năm ${YEAR}`), [
    { sheet: "*", period: `Quý 5 - Năm ${YEAR}`, unit: null },
  ]);
  add("S-02", "Không có nhãn kỳ, tên tệp không có quý", () => {}, [{ sheet: "*", period: "", unit: null }], { noLabel: true });
  add("S-06", "Số âm, số lẻ và chữ trong ô số (Bảng 9)", (v) => {
    v["Bảng 9"][3] = -3;
    v["Bảng 9"][4] = 12.5;
  }, [{ sheet: "Bảng 9", cells: ["C10"] }, { sheet: "Bảng 9", cells: ["D10"] }]);
  add("S-06", "Chữ trong ô số (Bảng 6)", (v) => (v["Bảng 6"][7] = "12a"), [{ sheet: "Bảng 6", cells: ["G10"] }]);

  add("S-06", "Ô lỗi, công thức chưa lưu kết quả, số dạng chữ và số quá lớn", () => {}, [
    { sheet: "Bảng 9", cells: ["C10", "D10"] }, { sheet: "Bảng 6", cells: ["G10"] }, { sheet: "Bảng 1", cells: ["F10"] },
    // Số quá lớn vẫn đọc được nên các phép so dùng nó cũng lệch theo.
    { rule: "B1-01", sheet: "Bảng 1", cells: ["U10"] }, { rule: "B1-02", sheet: "Bảng 1", cells: ["F10"] },
    { rule: "B1-03", sheet: "Bảng 1", period: label(3), cells: ["F14"] }, { rule: "S-04", sheet: "Bảng 1", unit: null, cells: ["F9"] },
  ], { edit: (s) => {
    s["Bảng 9"].C10 = { t: "e", v: 7, w: "#DIV/0!" };
    s["Bảng 9"].D10 = { t: "n", v: "", f: "1+2" };
    s["Bảng 6"].G10 = { t: "s", v: "1.200" };
    s["Bảng 1"].F10 = { t: "n", v: 9007199254740992 };
    // Chuỗi rỗng của công thức vẫn là ô trống. Ô lỗi ở dòng tổng HEAD không dùng nên không báo.
    s["Bảng 8"].C10 = { t: "str", v: "", f: '""' };
    s["Bảng 9"].C9 = { t: "e", v: 15, w: "#VALUE!" };
  } });
  add("S-02", "Đơn vị nằm trước nhãn quý đầu tiên", (v, blocks) => blocks.splice(1), [{ sheet: "Bảng 9", period: null, unit: null, cells: ["B9"] }], {
    edit: (s) => {
      // Đẩy khối quý 2 xuống một dòng, đặt một đơn vị vào chỗ dòng nhãn cũ.
      const ws = s["Bảng 9"];
      for (const c of ["A", "B", "C", "D"]) {
        ws[c + 11] = ws[c + 10];
        ws[c + 10] = ws[c + 9];
      }
      ws.A9 = { t: "n", v: 1 };
      ws.B9 = { t: "s", v: "Trạm Y tế Giả 09" };
      ws.C9 = { t: "n", v: 2 };
      ws.D9 = { t: "n", v: 5 };
      delete ws.A10;
      ws["!ref"] = "A1:D11";
    },
  });

  add("B1-01", "Cột Tổng BCS lệch +1", (v) => bump(v["Bảng 1"], [22], 1), [{ sheet: "Bảng 1", cells: ["V10"] }]);

  add("B2-01", "Nữ +1 mà Tổng không đổi (nhóm khác, lượt XN)", (v) => {
    bump(v["Bảng 2"], [149], 1); // nhóm khác, lượt XN, nữ
    bump(v["Bảng 2"], [173], 1); // dòng Tổng, lượt XN, nữ (giữ B2-02 đúng ở cột Nữ)
  }, [{ sheet: "Bảng 2", cells: ["EQ10", "FO10"] }]); // báo ở cột Tổng số (vế trái của Tổng = Nam + Nữ)
  add("B2-02", "Cột Tổng chung lệch (cả Tổng, Nam)", (v) => bump(v["Bảng 2"], [171, 172], 2), [
    { sheet: "Bảng 2", cells: ["FO10"] },
    { sheet: "Bảng 2", cells: ["FP10"] },
  ]);
  add("B2-03", "PNMT ≠ thai kỳ + chuyển dạ", (v) => {
    bump(v["Bảng 2"], [87, 89], 1); // chuyển dạ lượt XN nữ +1; PNMT và Tổng chung giữ nguyên
  }, [{ sheet: "Bảng 2", cells: ["BK10"] }, { sheet: "Bảng 2", cells: ["BM10"] }]);
  add("B2-04", "Số người XN > số lượt XN (người sử dụng ma túy, nam)", (v) => {
    const b = v["Bảng 2"];
    const d = Math.max(b[4] - b[10], b[3] - b[9], b[172] - b[178], b[171] - b[177]) + 1;
    bump(b, [9, 10, 177, 178], d); // người XN nam: nhóm và Tổng chung
  }, [{ sheet: "Bảng 2", cells: ["I10", "J10", "FU10", "FV10"] }]);
  add("B2-05", "Số lượt dương > số lượt XN (nhóm ma túy, nam)", (v) => {
    const b = v["Bảng 2"];
    const d = Math.max(b[4] - b[7], b[3] - b[6], b[172] - b[175], b[171] - b[174]) + 1;
    bump(b, [6, 7, 174, 175], d); // lượt dương nam: nhóm và Tổng chung
  }, [{ sheet: "Bảng 2", cells: ["F10", "G10", "FR10", "FS10"] }]);
  add("B2-06", "PNMT có Nam (thời kỳ mang thai, lượt XN)", (v) => {
    bump(v["Bảng 2"], [75, 76, 63, 64, 171, 172], 1);
  }, [{ sheet: "Bảng 2", cells: ["BL10"] }, { sheet: "Bảng 2", cells: ["BX10"] }]);

  add("B3-01", "Nam + Nữ ≠ Tổng (bỏ điều trị)", (v) => bump(v["Bảng 3"], [25], 1), [{ sheet: "Bảng 3", cells: ["X10"] }]);
  add("B3-02", "Trên 12 tháng > trên 6 tháng", (v) => {
    const b = v["Bảng 3"];
    const d = b[6] - b[9] + 1;
    bump(b, [9, 10], d);
  }, [{ sheet: "Bảng 3", cells: ["I10"] }, { sheet: "Bảng 3", cells: ["J10"] }]);
  add("B3-03", "HIV(+) > đang điều trị", (v) => {
    const b = v["Bảng 3"];
    const d = b[3] - b[12] + 1;
    bump(b, [12, 13], d);
  }, [{ sheet: "Bảng 3", cells: ["L10"] }, { sheet: "Bảng 3", cells: ["M10"] }]);
  add("B3-04", "Tại cơ sở điều trị + cấp phát ≠ đang điều trị", (v) => bump(v["Bảng 3"], [15, 16], 1), [
    { sheet: "Bảng 3", cells: ["C10", "D10"] },
  ]);
  add("B3-05", "Cấp nhiều ngày > đang điều trị", (v) => {
    const b = v["Bảng 3"];
    const d = b[3] - b[21] + 1;
    bump(b, [21, 22], d);
  }, [{ sheet: "Bảng 3", cells: ["U10"] }, { sheet: "Bảng 3", cells: ["V10"] }]);

  add("B4-01", "Tổng ≠ dưới 15 + từ 15 (XN tải lượng mốc 6 tháng)", (v) => bump(v["Bảng 4"], [72], 1), [{ sheet: "Bảng 4", cells: ["BT10"] }]);
  add("B4-02", "Lệch cân đối tổng khi không có chi tiết cuối kỳ", (v, blocks) => {
    blocks.pop();
    v["Bảng 4"].fill(null, 59, 65);
    v["Bảng 4"][65]++;
  }, [{ sheet: "Bảng 4", cells: ["BM10"] }]);
  add("B4-04", "Ức chế > có kết quả (6 tháng, ≥15 nữ)", (v) => {
    const b = v["Bảng 4"];
    const d = b[71] - b[78] + 1;
    bump(b, [76, 78, 79], d);
  }, [{ sheet: "Bảng 4", cells: ["BZ10"] }]);
  add("B4-06", "XN tải lượng hằng năm > đầu kỳ + nhận mới", (v) => {
    const b = v["Bảng 4"];
    const cap = b[9] + b[23] + b[30] + b[37];
    const d = cap - b[86] + 1;
    bump(b, [83, 84, 86], d);
    bump(b, [90, 91, 93], d);
  }, [{ sheet: "Bảng 4", cells: ["CH10"] }]);

  add("B5-01", "Tổng ≠ Nam + Nữ (dưới 15, lao bắt đầu ARV)", (v) => bump(v["Bảng 5"], [46], 1), [{ sheet: "Bảng 5", cells: ["AS10"] }]);
  add("B6-01", "PNMT điều trị ARV ≠ tổng 3 thời điểm", (v) => bump(v["Bảng 6"], [3], 1), [{ sheet: "Bảng 6", cells: ["C10"] }]);
  add("B7-01", "Tổng ≠ âm + dương + không xác định (khối 2–18 tháng)", (v) => bump(v["Bảng 7"], [11, 3], 1), [{ sheet: "Bảng 7", cells: ["K10"] }, { sheet: "Bảng 7", cells: ["C10"] }]);
  add("B7-02", "PCR lần 1 ≠ dưới 2 tháng + 2–18 tháng (âm tính)", (v) => bump(v["Bảng 7"], [3, 4], 1), [{ sheet: "Bảng 7", cells: ["D10"] }]);
  add("B8-01", "Tổng ≠ tổng 5 nhóm (mới)", (v, blocks) => {
    blocks.splice(1);
    bump(v["Bảng 8"], [3], 1);
  }, [{ sheet: "Bảng 8", cells: ["C10"] }]);
  add("B8-02", "Đang điều trị > ít nhất 1 lần (MSM)", (v, blocks) => {
    blocks.splice(1);
    const b = v["Bảng 8"];
    const d = b[11] - b[17] + 1;
    bump(b, [15, 17], d);
  }, [{ sheet: "Bảng 8", cells: ["Q10"] }]);
  // Giữ các tổng con khi sửa một ô nam từ 15 tuổi trở lên.
  const adult = (v, base, delta) => bump(v, [base + 3, base + 4, base + 6], delta);
  const expected = (sheet, ...cols) => [{ sheet: "Bảng " + sheet, cells: cols.map(c => colName(c) + "10") }];
  add("B1-02", "Phát BKT cho nhóm không tiêm chích", (v, blocks) => {
    bump(v["Bảng 1"], [6, 21], 1);
    // Dừng ở quý 2 để số BKT không giảm ở quý 3.
    blocks.pop();
  }, expected(1, 6));
  add("B1-03", "Lũy tích BKT giảm về 0", v => {
    const b = v["Bảng 1"];
    b[21] -= b[3];
    b[3] = 0;
  }, expected(1, 3, 21));
  add("B2-07", "MSM có lượt XN nữ", v => bump(v["Bảng 2"], [27, 29, 171, 173], 1), expected(2, 29));
  add("B2-08", "Dương tính nhóm nguy cơ thấp vượt 1%", v => {
    const b = v["Bảng 2"];
    bump(b, [150, 151, 174, 175], Math.floor(b[147] / 100) + 1 - b[150]);
  }, expected(2, 150));
  add("B3-06", "Bỏ Methadone vượt 10%", v => {
    const b = v["Bảng 3"];
    bump(b, [24, 25], Math.floor(b[3] / 10) + 1 - b[24]);
  }, expected(3, 24));
  add("B4-02b", "Tái điều trị lệch giới nhưng đúng tổng", v => {
    const b = v["Bảng 4"];
    adult(b, 24, 1);
    bump(b, [41, 43, 44], 1);
  }, expected(4, 63, 64));
  add("B4-03", "Đầu quý 2 khác cuối quý 1, tăng chuyển đi tương ứng", v => {
    adult(v["Bảng 4"], 3, 1);
    adult(v["Bảng 4"], 38, 1);
  }, expected(4, 6, 7, 9));
  add("B4-05", "XN 6 tháng quý 3 vượt 150% số mới quý 1", (v, blocks) => {
    // Đủ mẫu kể cả khi seed sinh tỉnh nhỏ. Tăng mới và chuyển đi cùng lượng
    // ở cả ba quý để không làm đổi cuối kỳ hoặc gây biến động K-01.
    const extra = Math.max(0, 20 - blocks[1].rows[0].values["Bảng 4"][23]);
    for (const block of blocks) {
      const row = block.rows[0].values["Bảng 4"];
      adult(row, 17, extra);
      adult(row, 38, extra);
    }
    const b = blocks[2].rows[0].values["Bảng 4"];
    const n = blocks[1].rows[0].values["Bảng 4"][23];
    const delta = Math.floor(1.5 * n) + 1 - b[72];
    adult(b, 66, delta);
    adult(b, 73, delta);
  }, [{ sheet: "Bảng 4", period: label(3), cells: ["BT14"] }]);

  // QĐ-T91: mỗi mốc xét riêng, có mẫu số riêng.
  const suppression = (total, suppressed, yearly = 30, low = 30) => v => {
    const b = v["Bảng 4"];
    for (const [base, n] of [[66, total], [73, suppressed], [80, yearly], [87, low]]) put7(b, base, [0, 0, n, 0]);
  };
  add("B4-08", "17/20 dưới 90%", suppression(20, 17), expected(4, 79));
  add("B4-08", "18/20 đúng 90%", suppression(20, 18), []);
  add("B4-08", "16/19 dưới mẫu số tối thiểu", suppression(19, 16), []);
  add("B4-08", "Cộng hai mốc dưới 90% nhưng mỗi mốc dưới 20 kết quả", suppression(19, 10, 19, 10), []);
  add("B4-08", "Mốc 6 tháng đạt, hằng năm 17/20", suppression(30, 30, 20, 17), [{ sheet: "Bảng 4", part: "nam", cells: ["CO10"] }]);
  add("B4-08", "Hai mốc đều dưới 90%: hai phát hiện", suppression(20, 17, 40, 20), [
    { sheet: "Bảng 4", part: "", cells: ["CA10"] }, { sheet: "Bảng 4", part: "nam", cells: ["CO10"] },
  ]);
  add("B4-09", "Bỏ trị và tử vong vượt 3%", v => {
    const b = v["Bảng 4"];
    const delta = Math.floor(0.03 * b[9]) + 1 - b[51] - b[58];
    adult(b, 45, delta);
    adult(b, 31, delta);
  }, expected(4, 51));
  add("B4-10", "Chuyển đến vượt chuyển đi trên toàn quốc", (v, blocks) => {
    blocks.splice(1);
    blocks[0].rows = all.map(u => ({ name: u.name, values: clone(u.model[2]) }));
    const delta = blocks[0].rows.reduce((sum, u) => sum + u.values["Bảng 4"][44], 30);
    const b = blocks[0].rows[0].values["Bảng 4"];
    adult(b, 31, delta);
    adult(b, 59, delta);
  }, [{ sheet: "Bảng 4", unit: null, cells: ["AK9"] }], { national: true });

  // Tăng ô Nam ≥15 đến khi tổng chung vượt giới hạn một đơn vị.
  const exceed = (b, base, limit) => adult(b, base, limit - b[base + 6] + 1);
  add("B5-02", "Bắt đầu LTA vượt ARV lần đầu", v => exceed(v["Bảng 5"], 3, v["Bảng 4"][23]), expected(5, 6, 7, 9));
  add("B5-03", "Hoàn thành LTA vượt tổng ba quý", (v, blocks) => {
    const limit = blocks.reduce((n, b) => n + b.rows[0].values["Bảng 5"][9], 0);
    exceed(blocks[2].rows[0].values["Bảng 5"], 10, limit);
  }, [{ sheet: "Bảng 5", period: label(3), cells: ["M14", "N14", "P14"] }]);
  add("B5-04", "Điều trị LTA vượt đang ARV", v => exceed(v["Bảng 5"], 17, v["Bảng 4"][65]), expected(5, 20, 21, 23));
  add("B5-05", "Hoàn thành LTA vượt điều trị", v => exceed(v["Bảng 5"], 24, v["Bảng 5"][23]), expected(5, 27, 28, 30));
  add("B5-06", "Điều trị lao vượt chẩn đoán", v => exceed(v["Bảng 5"], 38, v["Bảng 5"][37]), expected(5, 41, 42, 44));
  add("B5-07", "BN lao bắt đầu ARV vượt số dương tính nhóm lao", v => exceed(v["Bảng 5"], 45, v["Bảng 2"][108]), expected(5, 51));
  for (const [code, col] of [["B6-02", 8], ["B6-03", 9]])
    add(code, "Vượt số trẻ đẻ sống", v => v["Bảng 6"][col] = v["Bảng 6"][7] + 1, expected(6, col));
  add("B6-04", "Vượt PCR dương tính", v => v["Bảng 6"][10] = v["Bảng 7"][5] + 1, expected(6, 10));
  add("B6-05", "PNMT dương tính vượt số bắt đầu ARV", v => {
    // Chuyển thời điểm bắt đầu về trước thai kỳ, giữ tổng.
    const b = v["Bảng 6"];
    // Một lượt XN dương tính ở thai kỳ, đồng thời là một người dương tính.
    const x = v["Bảng 2"];
    for (const base of [75, 63, 171]) {
      bump(x, [base + 3, base + 5, base + 9, base + 11], 1);
    }
    b[4] = b[3];
    b[5] = b[6] = 0;
  }, expected(6, 5));
  add("S-10", "Tên đơn vị chỉ có số", (_,blocks) => {
    blocks[0].rows.push({name:"6", values:Object.fromEntries(LAYOUT.sheets.map(s=>[s.name,blank(s.name)]))});
  }, LAYOUT.sheets.map(s=>({sheet:s.name,unit:null,cells:["B11"]})));
  add("B7-04","Số trẻ vượt tổng số mẹ trên 10%",v=>{
    const b=v["Bảng 6"];
    b[4]+=30;
    b[3]+=30;
    b[7]=Math.floor(b[3]*1.1)+1;
  },expected(6,7));
  add("B7-03", "PCR vượt số sinh hai quý", (v, blocks) => {
    const b = v["Bảng 7"];
    bump(b, [3, 4, 7, 8], v["Bảng 6"][7] + blocks[1].rows[0].values["Bảng 6"][7] + 1 - b[3]);
  }, expected(7, 3));
  add("B8-03", "Ít nhất một lần vượt 110%", v => {
    const b = v["Bảng 8"];
    bump(b, [9, 11], Math.floor(b[9] / 10) + 1);
  }, expected(8, 9));
  add("B8-04", "Duy trì PrEP dưới 70%", (v, blocks) => {
    blocks.splice(1);
    const b = v["Bảng 8"];
    for (let g = 0; g < 5; g++) b[16 + g] = Math.floor(b[10 + g] / 2);
    b[15] = b.slice(16, 21).reduce((x, y) => x + y);
  }, expected(8, 15));
  add("B4-06b", "Bốn quý đều đạt nhưng cả năm có 600 kết quả trên 540 người", (v, blocks) => {
    blocks.push({ label: label(4), rows: clone(blocks[0].rows) });
    for (const block of blocks) {
      const b = block.rows[0].values["Bảng 4"] = blank("Bảng 4");
      for (const [base, n] of [[3,500], [31,10], [38,10], [59,500], [80,150], [87,150]])
        put7(b, base, [0, 0, n, 0]);
      for (const values of Object.values(block.rows[0].values)) if (values !== b) values.fill(null);
    }
  }, [{ sheet: "Bảng 4", period: `Năm ${YEAR}` }]);
  add("B7-05", "Hai quý 1/50 trẻ PCR lần 1 dương tính", (v, blocks) => {
    blocks.splice(2);
    for (const block of blocks) {
      const row = block.rows[0].values;
      row["Bảng 6"].fill(null);
      row["Bảng 7"] = blank("Bảng 7");
      const positive = block === blocks[0] ? 1 : 0;
      for (const c of [3,7]) row["Bảng 7"].splice(c, 3, 25, 25 - positive, positive);
    }
  }, [{ sheet: "Bảng 7", period: `Năm ${YEAR}`, cells: ["E10"] }]);
  add("B9-02", "Lượt người vượt ba lần dân số tỉnh", v => v["Bảng 9"][4] = 50000000, expected(9, 4));
  add("B9-01", "Số buổi vượt lượt người", v => v["Bảng 9"][3] = v["Bảng 9"][4] + 1, expected(9, 3));

  // Hai kỳ có quy mô Methadone đã biết, cả hai đều cân đối.
  const mmt = (before, now) => (v, blocks) => {
    blocks.pop();
    for (const [i, n] of [now, before].entries()) {
      const b = blocks[i].rows[0].values["Bảng 3"];
      b.fill(0);
      putTmf(b, 3, n, 0);
      putTmf(b, 15, n, 0);
    }
  };
  add("K-01", "Tăng hơn 50%", mmt(30, 46), expected(3, 3));
  add("K-01", "Tăng đúng 50%", mmt(30, 45), []);
  add("K-01", "Kỳ trước dưới 30", mmt(29, 46), []);
  add("K-02", "Tăng so với cùng quý năm trước", (v, blocks) => {
    const lastYear = clone(blocks[0]);
    lastYear.label = `Quý 2 - Năm ${YEAR - 1}`;
    const b = lastYear.rows[0].values["Bảng 3"];
    putTmf(b, 3, 3 * b[3], 0);
    putTmf(b, 15, b[3], 0);
    for (const base of [6, 9, 12, 18, 21, 24]) putTmf(b, base, 0, 0);
    blocks.push(lastYear);
  }, expected(3, 3));
  add("K-03", "Giảm hơn 10%", mmt(30, 26), expected(3, 3));
  return list;
}

// ---------------------------------------------------------------------------------------------------------------

// G06c: các ca độc lập với manifest 0.2, có cả nhiều lỗi đồng thời và đối chứng.
function regression(out, all) {
  const unit = (name, cells = {}) => {
    const values = {};
    for (const s of LAYOUT.sheets) values[s.name] = Object.assign(blank(s.name).fill(null), cells[s.name.slice(5)] || {});
    return { name, values };
  };
  const save = (name, rows, period = label(2)) => {
    const wb = buildWorkbook([{ label: period, rows }]);
    writeWorkbook(wb, path.join(out, "g06c", name + ".xlsx"));
  };
  const city = "Thành phố Cần Thơ", a = all[0].name;
  for (let q = 1; q <= 4; q++)
    save("q" + q, [unit(a, {4:{9:q === 2 ? 120 : 118,65:118}})], label(q));
  save("override", [unit(a, {4:{65:120}})], label(1));
  save("old", [unit(city,{4:{65:50}}), unit("Sóc Trăng",{4:{65:30}}), unit("Hậu Giang",{4:{65:40}})], "Quý 2 - Năm 2025");
  save("partial", [unit(city,{4:{65:50}}), unit("Sóc Trăng",{4:{65:30}})], "Quý 2 - Năm 2025");
  save("new", [unit(city,{4:{9:120}})], "Quý 3 - Năm 2025");
  save("new-lech", [unit(city,{4:{9:125}})], "Quý 3 - Năm 2025"); // khác tổng ba tỉnh cũ (50 + 30 + 40)
  save("multi", [unit(a,{1:{6:2,9:3},2:{29:3,32:4,72:1},4:{37:70,44:30},6:{4:18,5:2,6:0,7:23}})]);
  save("annual", [unit(a,{1:{6:3},2:{29:4},4:{9:30,51:10,58:3,17:2},5:{3:3}})], "12 tháng năm 2024");
  save("empty",[unit(a)]);
  save("zero",[unit(a,{4:{9:0,65:0}})]);
  save("invalid",[unit(a,{7:{3:10}}),unit("6",{7:{3:5}}),unit("")]);
  const fac = (name,n) => unit(name,{4:{9:n,65:n},9:{3:n}});
  const rows = [unit(a),fac("Điểm giả A",12),fac("Điểm giả B",25),unit(city),fac("Điểm giả A",40)];
  const mixed = buildWorkbook([{label:label(2),rows}]);
  const different = buildWorkbook([{label:label(2),rows:[rows[0],rows[2],rows[1],fac("Điểm giả C",5),rows[3],rows[4]]}]);
  mixed.Sheets["Bảng 4"] = different.Sheets["Bảng 4"];
  const dup = buildWorkbook([{label:label(2),rows:[...rows,fac("Điểm giả A",35)]}]);
  mixed.Sheets["Bảng 9"] = dup.Sheets["Bảng 9"];
  writeWorkbook(mixed,path.join(out,"g06c","mixed.xlsx"));
  save("other",[unit(city,{4:{9:90}})]);
  const tw = (q) => ({label:`Quý ${q%4+1} - Năm ${2025+Math.floor(q/4)}`,rows:all.map(p => ({name:p.name,values:p.model[1+q%3]}))});
  save("twPast",tw(3).rows,"Quý 4 - Năm 2024");
  writeWorkbook(buildWorkbook(Array.from({length:8},(_,i)=>tw(i))),path.join(out,"g06c","tw8.xlsx"));
  const sample = name => readWorkbook(path.join(out,"g06c",name+".xlsx"));
  const assert = require("node:assert/strict");
  const run = (name, ...history) => checkFile(sample(name), "tw", history.map(sample));
  const multi = run("multi");
  for (const rule of ["B1-02","B2-07"]) assert.equal(multi.find(x=>x.rule===rule).cells.length,2);
  for (const rule of ["B6-05","B7-04"]) assert.ok(multi.some(x=>x.rule===rule));
  assert.ok(!multi.some(x=>x.rule==="B4-10"));
  assert.ok(run("annual").some(x=>x.rule==="B5-02"));
  assert.ok(run("annual").every(x=>["B2-07","S-02","B5-02"].includes(x.rule)));
  assert.ok(run("invalid").some(x=>x.rule==="S-10"));
  assert.equal(run("mixed").filter(x=>x.rule==="S-03").length,1);
  assert.ok(run("q2","q1","q3","q4").some(x=>x.rule==="B4-03"));
  assert.ok(!run("q2","q1","override").some(x=>x.rule==="B4-03"));
  for(const prior of ["old","partial"]) assert.ok(!run("new",prior).some(x=>x.rule==="B4-03"));
  assert.deepEqual(crossCheck(sample("q2"),sample("other")),[]);
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  fs.rmSync(args.out, { recursive: true, force: true });
  const all = provinces().map((p, i) => provinceUnits(args.seed, i, p));
  regression(args.out, all);
  const manifest = { seed: args.seed, form: LAYOUT.form, files: [] };
  const record = (file, kind, meta, expect) => {
    const rel = path.relative(args.out, file).split(path.sep).join("/");
    manifest.files.push({ file: rel, kind, ...meta, expect: expect && mergeExpect(expect) });
  };

  // Tệp tỉnh: tỉnh đầu danh sách theo mã.
  const P = all[0];
  const order = [2, 1, 3];
  const tinhFile = path.join(args.out, `tinh-${P.code}.xlsx`);
  writeWorkbook(buildWorkbook(provinceBlocks(P, order)), tinhFile);
  record(tinhFile, "tinh", { units: [P.name], periods: order.map(label) }, []);

  // Tệp liệt kê: dòng tỉnh rồi các cơ sở; Q1 có thêm 2 dòng tên cũ (trùng số với cơ sở 1, 2), cơ sở 3 và 4 cùng tên,
  // cơ sở cuối trống toàn dòng ở Q3 (số thật bằng 0, đã chuyển hết bệnh nhân).
  const fac = P.facilities.map((f) => ({ ...f, model: clone(f.model) }));
  fac[3].name = fac[2].name;
  // Hai cơ sở trùng tên dùng cùng chuỗi B1 vì tra kỳ trước theo tên.
  for (const q of QUARTERS) fac[3].model[q]["Bảng 1"] = clone(fac[2].model[q]["Bảng 1"]);
  // Cơ sở chỉ làm truyền thông ngừng hoạt động, không làm giảm số lũy tích tỉnh.
  const quiet = { name: "Điểm truyền thông giả", model: clone(fac[0].model) };
  fac.push(quiet);
  for (const q of QUARTERS) {
    for (const sheet of Object.keys(SHEET_COLS)) {
      if (sheet !== "Bảng 9") quiet.model[q][sheet].fill(null);
    }
  }
  for (const sheet of Object.keys(SHEET_COLS)) quiet.model[3][sheet] = quiet.model[3][sheet].map(() => null);
  const provQ = sumModels(fac.map((f) => f.model));
  const lkBlocks = order.map((q) => {
    const rows = [{ name: P.name, values: clone(provQ[q]) }];
    fac.forEach((f, i) => {
      rows.push({ name: f.name, values: clone(f.model[q]) });
      if (q === 1 && i < 2) rows.push({ name: f.name.replace("Giả", "Giả (tên cũ)"), values: clone(f.model[q]) });
    });
    return { label: label(q), rows };
  });
  const lkFile = path.join(args.out, `tinh-${P.code}-lietke.xlsx`);
  writeWorkbook(buildWorkbook(lkBlocks, { continueStt: false }), lkFile);
  record(lkFile, "lietke", { units: [P.name], facilities: fac.map((f) => f.name), periods: order.map(label) }, null);

  // Tính trực tiếp trên mô hình trước khi ghi Excel, độc lập với bộ đọc và bộ kiểm tra.
  function pcr(unit, quarters) {
    const rows = quarters.map(v => v["Bảng 7"]).filter(b => Number.isFinite(b[3]) && Number.isFinite(b[5]));
    const total = c => rows.reduce((n, b) => n + b[c], 0);
    return total(3) >= 20 && total(5) / total(3) >= 0.02
      ? [{ rule: "B7-05", sheet: "Bảng 7", period: `Năm ${YEAR}`, unit, cells: [] }] : [];
  }
  const pcrOf = p => pcr(p.name, order.map(q => p.model[q]));

  // Tệp Viện: 8 tỉnh giả định cùng một vùng; tệp TW: 34 tỉnh.
  const vien = all.filter((_, i) => i % 4 === 1).slice(0, 8);
  const vienFile = path.join(args.out, "vien-gia.xlsx");
  writeWorkbook(buildWorkbook(order.map((q) => ({ label: label(q), rows: vien.map((p) => ({ name: p.name, values: clone(p.model[q]) })) }))), vienFile);
  record(vienFile, "vien", { units: vien.map((p) => p.name), periods: order.map(label) }, vien.flatMap(pcrOf));

  const twOrder = [3, 1, 2];
  const twFile = path.join(args.out, "tw.xlsx");
  writeWorkbook(buildWorkbook(twOrder.map((q) => ({ label: label(q), rows: all.map((p) => ({ name: p.name, values: clone(p.model[q]) })) }))), twFile);
  record(twFile, "tw", { units: all.map((p) => p.name), periods: twOrder.map(label) }, all.flatMap(pcrOf));

  // Tệp đổi chỗ hai cột (tiêu đề và số cùng đổi): đọc theo tiêu đề thì vẫn đúng, không có phát hiện.
  const swapFile = path.join(args.out, "doi-cot.xlsx");
  const swapWb = buildWorkbook(provinceBlocks(P, order));
  swapColumns(swapWb.Sheets["Bảng 1"], "C", "D");
  writeWorkbook(swapWb, swapFile);
  record(swapFile, "tinh", { units: [P.name], periods: order.map(label), note: "Bảng 1: đổi chỗ cột C và D" }, []);

  // Tệp tuyến Viện trước sáp nhập 2025: dòng đầu là tỉnh vẫn giữ tên, các dòng sau là tên tỉnh cũ (cách viết khác nhau).
  // Tỉnh cũ phải được nhận là tỉnh, không phải cơ sở của dòng trước (không có S-08).
  const formerNames = ["Tỉnh Lâm Đồng", "Tỉnh Bình Phước", "Tỉnh Bà Rịa - Vũng Tàu", "Tỉnh Thừa Thiên Huế", "Tỉnh Hoà Bình", "Tỉnh Đăk Nông", "Tỉnh Long An"];
  const former = formerNames.map((name, i) => ({ name, model: all[(i * 5 + 2) % all.length].model }));
  const formerFile = path.join(args.out, "vien-tinh-cu.xlsx");
  writeWorkbook(buildWorkbook(order.map((q) => ({ label: label(q), rows: former.map((p) => ({ name: p.name, values: clone(p.model[q]) })) }))), formerFile);
  record(formerFile, "vien", { units: formerNames, periods: order.map(label), note: "tên tỉnh trước sáp nhập 2025" }, former.filter(p => p.name === "Tỉnh Thừa Thiên Huế").flatMap(pcrOf));

  // Tệp có Bảng 3 tiêu đề đến dòng 7, số liệu từ dòng 8: vẫn đọc đủ cột, không có phát hiện.
  const shortFile = path.join(args.out, "tieu-de-ngan.xlsx");
  writeWorkbook(buildWorkbook(provinceBlocks(P, order), { shortHeader: "Bảng 3" }), shortFile);
  record(shortFile, "tinh", { units: [P.name], periods: order.map(label), note: "Bảng 3: số liệu từ dòng 8" }, []);

  // Tệp một quý không có nhãn kỳ, tên tệp có quý: kỳ lấy từ tên tệp (S-09, mức thông tin).
  const noLabelFile = path.join(args.out, `khong-nhan_q2.${String(YEAR).slice(2)}.xlsx`);
  writeWorkbook(buildWorkbook(provinceBlocks(P, [2]), { noLabel: true }), noLabelFile);
  record(noLabelFile, "tinh", { units: [P.name], periods: [label(2)], note: "không có nhãn kỳ, kỳ lấy từ tên tệp" }, [
    { rule: "S-09", sheet: "*", period: label(2), unit: null },
  ]);

  // Tệp tỉnh khác số với tệp TW (C-01): sửa đồng đều để mọi quy tắc trong tệp vẫn đúng.
  const c01 = provinceBlocks(P, order);
  const v = c01[0].rows[0].values["Bảng 9"];
  v[3] += 1;
  const c01File = path.join(args.out, "loi", "C-01.xlsx");
  writeWorkbook(buildWorkbook(c01), c01File);
  record(c01File, "tinh", { units: [P.name], periods: order.map(label), compareWith: "tw.xlsx", rule: "C-01" }, [
    { rule: "C-01", sheet: "Bảng 9", period: label(2), unit: P.name, cells: ["C10"] },
  ]);

  const counts = {};
  for (const d of defects(P, order, all)) {
    counts[d.rule] = (counts[d.rule] || 0) + 1;
    const file = path.join(args.out, "loi", `${d.rule}${counts[d.rule] > 1 ? `-${counts[d.rule]}` : ""}.xlsx`);
    writeWorkbook(buildWorkbook(d.blocks, d.opts), file);
    record(file, d.opts.national ? "tw" : "tinh", {
      units: d.blocks[0].rows.map((u) => u.name), periods: d.blocks.map((b) => b.label), rule: d.rule, note: d.note,
    }, d.rule === "B7-03" ? [...d.expect, ...pcr(P.name, d.blocks.map(b => b.rows[0].values))] : d.expect);
  }

  // Đọc lại mọi tệp bằng bộ kiểm tra tham chiếu. Tệp liệt kê lấy phát hiện của bộ kiểm tra làm kết quả mong đợi, sau khi
  // xác nhận có đủ các loại đã cài (S-03, S-04, S-05, S-07, S-08).
  const parsed = {};
  let failed = 0;
  for (const entry of manifest.files) {
    const wb = readWorkbook(path.join(args.out, entry.file));
    parsed[entry.file] = wb;
    const found = checkFile(wb, entry.kind);
    if (entry.compareWith) found.push(...crossCheck(wb, readWorkbook(path.join(args.out, entry.compareWith))));
    if (entry.expect === null) {
      const rules = new Set(found.map((f) => f.rule));
      for (const need of ["S-03", "S-04", "S-05", "S-07", "S-08"]) {
        if (!rules.has(need)) {
          console.error(`${entry.file}: thiếu phát hiện ${need}`);
          failed++;
        }
      }
      const unexpected = found.filter((f) => !["S-03", "S-04", "S-05", "S-07", "S-08"].includes(f.rule));
      for (const f of unexpected) console.error(`${entry.file}: phát hiện ngoài dự kiến ${JSON.stringify(f)}`);
      failed += unexpected.length;
      entry.expect = found;
      continue;
    }
    const key = (f) => `${f.rule}|${f.part || ""}|${f.sheet}|${f.period}|${f.unit}`;
    const want = new Set(entry.expect.map(key));
    const got = new Set(found.map(key));
    for (const k of want) if (!got.has(k)) (console.error(`${entry.file}: không thấy ${k}`), failed++);
    for (const f of found) if (!want.has(key(f))) (console.error(`${entry.file}: phát hiện thừa ${JSON.stringify(f)}`), failed++);
    // Ô đã cài lỗi phải nằm trong các ô bộ kiểm tra báo; manifest ghi đủ các ô bộ kiểm tra báo, để bộ C# so cả ô.
    for (const e of entry.expect) {
      const f = found.find((x) => key(x) === key(e));
      for (const c of e.cells || []) if (f && !f.cells.includes(c)) (console.error(`${entry.file}: ${key(e)} không có ô ${c}`), failed++);
    }
    if (!failed) entry.expect = found;
  }
  // C-01 trên tệp tỉnh gốc và tệp TW: phải khớp.
  const same = crossCheck(parsed[`tinh-${P.code}.xlsx`], parsed["tw.xlsx"]);
  if (same.length) (console.error("tinh và tw lệch:", same.slice(0, 3)), failed++);

  fs.writeFileSync(path.join(args.out, "manifest.json"), JSON.stringify(manifest, null, 1) + "\n");

  // Kết quả đọc của bộ kiểm tra tham chiếu cho các tệp không cài lỗi, để bộ đọc C# so từng ô (G01).
  const dump = {};
  for (const entry of manifest.files.filter((f) => !f.file.startsWith("loi/"))) {
    const wb = parsed[entry.file];
    dump[entry.file] = Object.fromEntries(
      Object.entries(wb.sheets).map(([name, sh]) => [
        name,
        sh.blocks
          ? sh.blocks.map((b) => ({
              label: b.label,
              row: b.row,
              header: b.header.slice(3),
              rows: b.rows.map((u) => ({ name: u.name, row: u.row, values: u.values.slice(3) })),
            }))
          : null,
      ]),
    );
  }
  fs.writeFileSync(path.join(args.out, "parsed.json"), JSON.stringify(dump) + "\n");
  if (failed) {
    console.error(`make-synth-tt05: ${failed} sai khác so với dự kiến`);
    process.exit(1);
  }
  console.log(`make-synth-tt05: ${manifest.files.length} tệp → ${args.out}`);
  require("./lib/tt05-xa.cjs").make({ seed: args.seed, out: path.join(args.out, "xa"), province: P, order, tools: { facilityModel, sumModels, buildWorkbook, writeWorkbook, provinceBlocks, clone, label, rng } });
}

// Gộp các phát hiện cùng (quy tắc, biểu, kỳ, đơn vị); danh sách ô là hợp của các ô.
function mergeExpect(list) {
  const map = new Map();
  for (const e of list) {
    const key = `${e.rule}|${e.part || ""}|${e.sheet}|${e.period}|${e.unit}`;
    if (!map.has(key)) map.set(key, { ...e, cells: [...(e.cells || [])] });
    else for (const c of e.cells || []) if (!map.get(key).cells.includes(c)) map.get(key).cells.push(c);
  }
  return [...map.values()];
}

function swapColumns(ws, a, b) {
  const range = XLSX.utils.decode_range(ws["!ref"]);
  // Từ dòng 6 (tiêu đề cấp cuối) trở xuống: dòng 3–5 là tiêu đề gộp chung của nhóm, giữ nguyên.
  for (let r = 5; r <= range.e.r; r++) {
    const ra = `${a}${r + 1}`;
    const rb = `${b}${r + 1}`;
    const ca = ws[ra];
    const cb = ws[rb];
    // Công thức của dòng nhãn kỳ phải theo cột mới.
    for (const [cell, from, to] of [[ca, a, b], [cb, b, a]]) if (cell && cell.f) cell.f = cell.f.split(`${from}`).join(`${to}`);
    if (cb) ws[ra] = cb;
    else delete ws[ra];
    if (ca) ws[rb] = ca;
    else delete ws[rb];
  }
}

if (require.main === module) main();

module.exports = { provinces, provinceUnits, buildWorkbook, writeWorkbook, clone };
