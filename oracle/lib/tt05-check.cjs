"use strict";

// Bộ kiểm tra tham chiếu cho tệp TT05 "Xuất theo biểu": đọc tệp theo đường dẫn tiêu đề (không theo vị trí cột) và chạy
// các quy tắc nhóm L thuần toán học của dự thảo Bộ quy tắc (đợt 0 của kế hoạch 2.1.0). Dùng để xác nhận tệp giả của
// make-synth-tt05.cjs có đúng các lỗi đã cài, và làm kết quả chuẩn cho bộ kiểm tra C# (G04). Ô trống không bao giờ được
// coi là 0: phép so sánh nào có ô trống thì bỏ qua.

const fs = require("node:fs");
const { XLSX } = require("./read-table.cjs");
const LAYOUT = require("./tt05-layout.json");

const PERIOD = /^Quý\s+([1-4])\s*(?:-?\s*Năm\s+|\/\s*)(\d{4})$/i;
const NO_RESULT = "Công thức chưa lưu kết quả";
const FIRST_HEADER_ROW = 3;
const LAST_HEADER_ROW = 8;
const FIRST_DATA_ROW = 9;

// Kỳ đọc từ tên tệp, cho tệp xuất không có nhãn kỳ (NT-05): "q1.24", "QuyII.2026", "Quý 1_2023". Không nhận ra thì null.
const FILE_PERIOD = /(?:quý|quy|q)[\s._-]*(iv|i{1,3}|[1-4])(?![a-z0-9])[\s._-]*(?:năm|nam)?[\s._-]*(\d{4}|\d{2})(?!\d)/i;
function periodFromFileName(file) {
  const stem = require("node:path").basename(file).replace(/\.[^.]*$/, "").normalize("NFC");
  const m = FILE_PERIOD.exec(stem);
  if (!m) return null;
  const q = { i: 1, 1: 1, ii: 2, 2: 2, iii: 3, 3: 3 }[m[1].toLowerCase()] || 4;
  const y = Number(m[2]);
  return `Quý ${q} - Năm ${y < 100 ? 2000 + y : y}`;
}

// Đường dẫn tiêu đề của từng cột: chữ ở dòng 3 đến lastRow (thường 8), ô gộp lấy chữ của ô góc trên trái, bỏ lặp liền kề.
function headerPaths(cols, textAt, merges, lastRow = LAST_HEADER_ROW) {
  const HEADER_ROWS = [];
  for (let r = FIRST_HEADER_ROW; r <= lastRow; r++) HEADER_ROWS.push(r);
  const grid = new Map();
  // Chữ tiêu đề so sau khi gom khoảng trắng: tệp HIV-INFO có "NCMT\t" ở Bảng 8.
  const norm = (t) => (t ? String(t).replace(/\s+/g, " ").trim() : null);
  for (const r of HEADER_ROWS) for (let c = 1; c <= cols; c++) {
    const t = norm(textAt(r, c));
    if (t) grid.set(`${r},${c}`, t);
  }
  for (const m of merges) {
    const t = norm(textAt(m.s.r + 1, m.s.c + 1));
    if (!t) continue;
    for (let r = m.s.r + 1; r <= m.e.r + 1; r++) for (let c = m.s.c + 1; c <= m.e.c + 1; c++) if (HEADER_ROWS.includes(r)) grid.set(`${r},${c}`, t);
  }
  const paths = [];
  for (let c = 3; c <= cols; c++) {
    const parts = [];
    for (const r of HEADER_ROWS) {
      const t = grid.get(`${r},${c}`);
      if (t && parts[parts.length - 1] !== t) parts.push(t);
    }
    paths[c] = parts.join(" > ");
  }
  return paths;
}

const LAYOUT_PATHS = Object.fromEntries(
  LAYOUT.sheets.map((s) => {
    const text = new Map(s.cells.map(([r, c, t]) => [`${r},${c}`, t]));
    return [s.name, headerPaths(s.cols, (r, c) => text.get(`${r},${c}`), s.merges.map((m) => XLSX.utils.decode_range(m)))];
  }),
);

function cellValue(cell) {
  if (!cell) return null;
  if (cell.t === "e") return cell.w || "#lỗi";
  // Ô có công thức mà tệp chưa lưu kết quả: báo ở S-06, không coi là ô trống. Công thức ra chuỗi rỗng vẫn là ô trống.
  if (cell.f && cell.t === "z") return NO_RESULT;
  if (cell.v === undefined || cell.v === null) return null;
  if (typeof cell.v === "number") return cell.v;
  const s = String(cell.v).trim();
  return s === "" ? null : s;
}

// Trả về { sheets: { tên: { missing?, mismatch?, blocks: [{ label, row, header, rows: [{ name, row, values }] }] } } }.
// values và header đánh theo cột của mẫu (layout); fileCol[c] là cột tương ứng trong tệp.
function readWorkbook(file) {
  const wb = XLSX.read(new Uint8Array(fs.readFileSync(file)), { type: "array", cellFormula: true, sheetStubs: true });
  const out = { file, sheets: {} };
  for (const spec of LAYOUT.sheets) {
    const ws = wb.Sheets[spec.name];
    if (!ws) {
      out.sheets[spec.name] = { missing: true };
      continue;
    }
    const range = XLSX.utils.decode_range(ws["!ref"]);
    const cols = range.e.c + 1;
    const textAt = (r, c) => {
      const v = cellValue(ws[XLSX.utils.encode_cell({ r: r - 1, c: c - 1 })]);
      return v === null ? null : String(v);
    };
    const hasNumber = (r) => {
      for (let c = 3; c <= cols; c++) if (num(cellValue(ws[XLSX.utils.encode_cell({ r: r - 1, c: c - 1 })]))) return true;
      return false;
    };
    // Dòng số liệu đầu tiên: dòng đầu tiên từ dòng 4 có số ở cột A hoặc ở cột số liệu (có tệp chỉ có tiêu đề đến dòng 7).
    let firstData = FIRST_DATA_ROW;
    for (let r = FIRST_HEADER_ROW + 1; r < FIRST_DATA_ROW && r <= range.e.r + 1; r++) {
      if (num(cellValue(ws[`A${r}`])) || hasNumber(r)) {
        firstData = r;
        break;
      }
    }
    const paths = headerPaths(cols, textAt, ws["!merges"] || [], Math.min(firstData - 1, LAST_HEADER_ROW));
    const fileCol = [];
    const used = new Set();
    const mismatch = [];
    for (let c = 3; c <= spec.cols; c++) {
      const want = LAYOUT_PATHS[spec.name][c];
      let found = -1;
      for (let k = 3; k <= cols; k++) if (!used.has(k) && paths[k] === want) { found = k; break; }
      if (found < 0) mismatch.push(want);
      else (used.add(found), (fileCol[c] = found));
    }
    if (mismatch.length) {
      out.sheets[spec.name] = { mismatch };
      continue;
    }
    const blocks = [];
    const loose = [];
    const fault = (v) => typeof v === "string" && (v === NO_RESULT || v.startsWith("#"));
    for (let r = firstData; r <= range.e.r + 1; r++) {
      const a = cellValue(ws[`A${r}`]);
      const b = cellValue(ws[`B${r}`]);
      // Dòng nhãn kỳ của tệp không có nhãn (NT-05): cột A, B trống nhưng có số tổng.
      const values = [];
      for (let c = 3; c <= spec.cols; c++) values[c] = cellValue(ws[XLSX.utils.encode_cell({ r: r - 1, c: fileCol[c] - 1 })]);
      if (a === null && b === null && !hasNumber(r) && !(blocks.length === 0 && values.some(fault))) continue;
      if (a === null) blocks.push({ label: b === null ? "" : String(b), row: r, header: values.map((v) => (fault(v) ? null : v)), rows: [] });
      else if (blocks.length) blocks[blocks.length - 1].rows.push({ name: String(b ?? "").trim(), row: r, values });
      // Đơn vị trước nhãn quý đầu tiên không thuộc quý nào.
      else if (b !== null || values.some((v) => v !== null)) loose.push(r);
    }
    // Chỉ lấy kỳ từ tên tệp khi biểu có đúng một khối không nhãn.
    const fallback = periodFromFileName(file);
    if (fallback && blocks.filter((x) => x.label === "").length === 1) {
      for (const x of blocks) if (x.label === "") Object.assign(x, { label: fallback, fromFileName: true });
    }
    out.sheets[spec.name] = { blocks, fileCol, ...(loose.length && { loose }) };
  }
  return out;
}

const num = (v) => typeof v === "number";

// ---------------------------------------------------------------------------------------------------------------
// Quy tắc theo biểu. Mỗi hàm nhận values (theo cột mẫu) và gọi bad(cột) khi vi phạm.
// ---------------------------------------------------------------------------------------------------------------

function sumOf(v, cols) {
  let s = 0;
  for (const c of cols) {
    if (!num(v[c])) return null;
    s += v[c];
  }
  return s;
}

function eq(v, lhs, rhs, bad) {
  const a = sumOf(v, lhs);
  const b = sumOf(v, rhs);
  if (a !== null && b !== null && a !== b) bad(lhs[0], lhs, rhs);
}

function le(v, small, big, bad) {
  const a = sumOf(v, small);
  const b = sumOf(v, big);
  if (a !== null && b !== null && a > b) bad(small[0], small, big);
}

const range = (from, n, step = 1) => Array.from({ length: n }, (_, i) => from + i * step);
const B2_GROUPS = [3, 15, 27, 39, 51, 63, 75, 87, 99, 111, 123, 135, 147];
const B2_ALL = [...B2_GROUPS, 159, 171];
const B4_BLOCKS = range(3, 13, 7);
const B5_BLOCKS = range(3, 7, 7);

function block7(v, base, bad) {
  eq(v, [base], [base + 1, base + 2], bad);
  eq(v, [base + 3], [base + 4, base + 5], bad);
  eq(v, [base + 6], [base, base + 3], bad);
}

// Ngưỡng mặc định của bộ quy tắc 0.2 (QĐ-T55): [ngưỡng, mẫu số tối thiểu]. Bằng đúng ngưỡng thì không báo.
const TH = {
  "B2-08": [0.01, 20],
  "B3-06": [0.1, 20],
  "B4-05": [1.5, 20],
  "B4-08": [0.9, 20],
  "B4-09": [0.03, 20],
  "B4-10": [0.1, 30],
  "B8-03": [1.1, 20],
  "B8-04": [0.7, 20],
  "K-01": [0.5, 30],
  "K-02": [0.5, 30],
  "K-03": [0.1, 30],
};
const EPS = 1e-9;
const above = (n, d, [t, min]) => num(n) && num(d) && d > 0 && d >= min && n / d > t + EPS;
const below = (n, d, [t, min]) => num(n) && num(d) && d > 0 && d >= min && n / d < t - EPS;

const RULES = {
  "Bảng 1": {
    "B1-01": (v, bad) => range(0, 3).forEach((k) => eq(v, [21 + k], range(3 + k, 6, 3), bad)),
    "B1-02": (v, bad) => [6, 9, 12, 15, 18].forEach((c) => num(v[c]) && v[c] !== 0 && bad(c, [c], [])),
  },
  "Bảng 2": {
    "B2-01": (v, bad) => B2_ALL.forEach((b) => range(0, 4).forEach((o) => eq(v, [b + 3 * o], [b + 3 * o + 1, b + 3 * o + 2], bad))),
    "B2-02": (v, bad) =>
      range(0, 12).forEach((c) => eq(v, [171 + c], [...B2_GROUPS.filter((b) => b !== 75 && b !== 87), 159].map((b) => b + c), bad)),
    "B2-03": (v, bad) => range(0, 12).forEach((c) => eq(v, [63 + c], [75 + c, 87 + c], bad)),
    "B2-04": (v, bad) =>
      B2_ALL.forEach((b) => range(0, 3).forEach((k) => (le(v, [b + 6 + k], [b + k], bad), le(v, [b + 9 + k], [b + 3 + k], bad)))),
    "B2-05": (v, bad) =>
      B2_ALL.forEach((b) => range(0, 3).forEach((k) => (le(v, [b + 3 + k], [b + k], bad), le(v, [b + 9 + k], [b + 6 + k], bad)))),
    "B2-06": (v, bad) =>
      [63, 75, 87].forEach((b) => range(0, 4).forEach((o) => num(v[b + 3 * o + 1]) && v[b + 3 * o + 1] !== 0 && bad(b + 3 * o + 1, [b + 3 * o + 1], []))),
    "B2-07": (v, bad) => [29, 32, 35, 38].forEach((c) => num(v[c]) && v[c] !== 0 && bad(c, [c], [])),
    "B2-08": (v, bad) => [63, 135, 147].forEach((b) => above(v[b + 3], v[b], TH["B2-08"]) && bad(b + 3, [b + 3], [b])),
  },
  "Bảng 3": {
    "B3-01": (v, bad) => range(0, 8).forEach((k) => eq(v, [3 + 3 * k], [4 + 3 * k, 5 + 3 * k], bad)),
    "B3-02": (v, bad) => range(0, 3).forEach((s) => (le(v, [9 + s], [6 + s], bad), le(v, [6 + s], [3 + s], bad))),
    "B3-03": (v, bad) => range(0, 3).forEach((s) => le(v, [12 + s], [3 + s], bad)),
    "B3-04": (v, bad) => range(0, 3).forEach((s) => eq(v, [3 + s], [15 + s, 18 + s], bad)),
    "B3-05": (v, bad) => range(0, 3).forEach((s) => le(v, [21 + s], [3 + s], bad)),
    "B3-06": (v, bad) => above(v[24], v[3], TH["B3-06"]) && bad(24, [24], [3]),
  },
  "Bảng 4": {
    "B4-01": (v, bad) => B4_BLOCKS.forEach((b) => block7(v, b, bad)),
    "B4-02": (v, bad) => {
      const s = sumOf(v, [9, 23, 30, 37]);
      const o = sumOf(v, [44, 51, 58]);
      if (s !== null && o !== null && num(v[65]) && v[65] !== s - o) bad(65, [65], [9, 23, 30, 37, -44, -51, -58]);
    },
    "B4-04": (v, bad) => range(0, 7).forEach((i) => (le(v, [73 + i], [66 + i], bad), le(v, [87 + i], [80 + i], bad))),
    "B4-02b": (v, bad) =>
      range(0, 6).forEach((a) => {
        const s = sumOf(v, [3 + a, 17 + a, 24 + a, 31 + a]);
        const o = sumOf(v, [38 + a, 45 + a, 52 + a]);
        if (s !== null && o !== null && num(v[59 + a]) && v[59 + a] !== s - o) bad(59 + a, [59 + a], [3 + a, 17 + a, 24 + a, 31 + a, -38 - a, -45 - a, -52 - a]);
      }),
    "B4-06": (v, bad) => le(v, [86], [9, 23, 30, 37], bad),
    // QĐ-T91: hai mốc là hai phát hiện. Phần sau dấu # chỉ để tách phát hiện, không phải mã.
    "B4-08": (v, bad) => below(v[79], v[72], TH["B4-08"]) && bad(79, [79], [72]),
    "B4-08#nam": (v, bad) => below(v[93], v[86], TH["B4-08"]) && bad(93, [93], [86]),
    "B4-09": (v, bad) => above(sumOf(v, [51, 58]), v[9], TH["B4-09"]) && bad(51, [51, 58], [9]),
  },
  "Bảng 5": {
    "B5-01": (v, bad) => B5_BLOCKS.forEach((b) => block7(v, b, bad)),
    "B5-05": (v, bad) => range(0, 7).forEach((i) => le(v, [24 + i], [17 + i], bad)),
    "B5-06": (v, bad) => range(0, 7).forEach((i) => le(v, [38 + i], [31 + i], bad)),
  },
  "Bảng 6": {
    "B7-04": (v,bad) => {
      const moms = sumOf(v,[4,5,6]);
      if (moms >= 20 && num(v[7]) && Math.abs(v[7]-moms) > moms / 10) bad(7, [7], [4, 5, 6]);
    },
    "B6-01": (v, bad) => eq(v, [3], [4, 5, 6], bad),
    "B6-02": (v, bad) => le(v, [8], [7], bad),
    "B6-03": (v, bad) => le(v, [9], [7], bad),
  },
  "Bảng 7": {
    "B7-01": (v, bad) => [3, 7, 11].forEach((b) => eq(v, [b], [b + 1, b + 2, b + 3], bad)),
    "B7-02": (v, bad) => range(0, 4).forEach((c) => eq(v, [3 + c], [7 + c, 11 + c], bad)),
  },
  "Bảng 8": {
    "B8-01": (v, bad) => [3, 9, 15].forEach((b) => eq(v, [b], range(b + 1, 5), bad)),
    "B8-02": (v, bad) => range(0, 6).forEach((g) => (le(v, [3 + g], [9 + g], bad), le(v, [15 + g], [9 + g], bad))),
    "B8-04": (v, bad) => below(v[15], v[9], TH["B8-04"]) && bad(15, [15], [9]),
  },
  "Bảng 9": {
    "B9-01": (v, bad) => le(v, [3], [4], bad),
  },
};

// Các ô của hai vế, chỉ ghi khi gọi checkFile(..., { pairs: true }). Mỗi dòng số nhớ nó đọc từ đâu (origin); tỉnh sáp nhập nhớ mọi dòng tỉnh cũ.
const origin = new WeakMap();
function remember(wb) {
  for (const [name, sheet] of Object.entries(wb.sheets)) for (const b of sheet.blocks || []) {
    origin.set(b.header, [{ wb, name, sheet, row: b.row }]);
    for (const r of b.rows) origin.set(r.values, [{ wb, name, sheet, row: r.row }]);
  }
}
const cellText = (o, c, sign, home) =>
  `${sign < 0 ? "-" : ""}${o.wb === home ? "" : require("node:path").basename(o.wb.file) + "|"}${o.name}!${XLSX.utils.encode_cell({ r: o.row - 1, c: o.sheet.fileCol[c] - 1 })}`;
// ref: [dòng số, cột]; cột âm là trừ.
const side = (refs, home) => refs.flatMap(([values, c]) => origin.get(values).map((o) => cellText(o, Math.abs(c), c, home))).sort();

const a1 = (sheet, c, row) => XLSX.utils.encode_cell({ r: row - 1, c: sheet.fileCol[c] - 1 });

function collector(home = null) {
  const map = new Map();
  const add = (rule, sheet, period, unit, cell, left, right) => {
    const key = `${rule}|${sheet}|${period}|${unit}`;
    if (!map.has(key)) map.set(key, { rule: rule.split("#")[0], ...(rule.includes("#") && { part: rule.split("#")[1] }), sheet, period, unit, cells: [] });
    if (home && left) (map.get(key).pairs ??= []).push([side(left, home).join(" "), side(right, home).join(" ")].join(" = "));
    if (cell && !map.get(key).cells.includes(cell)) map.get(key).cells.push(cell);
  };
  return { add, list: () => [...map.values()] };
}

const maprows = require(require("./legacy-app.cjs").LEGACY + "/src/data/maprows.json");
const norm = s => s.toLowerCase().replace(/^(thành phố|tỉnh|tp\.?)\s+/,"").normalize("NFD")
  .replace(/đ/g,"d").replace(/[^a-z0-9]/g,"").replace(/^thuathienhue$/,"hue");
const former = new Map(maprows.map(([now,,area]) => [norm(area.slice(3)), norm(now)]));
const modern = new Set(former.values());
// Bảng dân số sẵn có trong bản tham chiếu HEAD 1.0, đọc độc lập với C#.
const popTable = fs.readFileSync(require("node:path").join(__dirname, "../../legacy/src/app.js"), "utf8").split("zzPOP = {")[1].split("};")[0];
const population = new Map([...popTable.matchAll(/"([^"]+)": (\d+)/g)].map(([,name,n]) => [norm(name), Number(n)]));
const valid = name => !/^[\d\s]*$/.test(name);
const localLogic = new Set("B1-01 B2-01 B2-02 B2-03 B2-04 B2-05 B2-06 B2-07 B3-01 B3-02 B3-03 B3-04 B3-05 B4-01 B4-02 B4-04 B4-06 B5-01 B6-01 B7-02 B8-01 B8-02".split(" "));

function tagged(block) {
  let province = null;
  return block.rows.filter(r => valid(r.name)).map(r => {
    const top = former.has(norm(r.name)) || modern.has(norm(r.name));
    if (top) province = r.name;
    const place = top ? null : province;
    return { ...r, place, id:JSON.stringify([norm(place || r.name), place ? r.name : null]),
      display:place ? r.name + " (" + place + ")" : r.name };
  });
}

// Lưu từng ứng viên. Chỉ so khi khóa xác định đúng một dòng.
function table(wb) {
  const index = new Map();
  for (const [name,sheet] of Object.entries(wb.sheets)) for (const b of sheet.blocks || []) {
    const q = quarterIndex(b.label);
    if (q === null) continue;
    const key = name + "/" + q;
    if (!index.has(key)) index.set(key,new Map());
    const units = tagged(b);
    const provinces = units.filter(x=>!x.place).map(x=>norm(x.name));
    const rows = index.get(key);
    const area = provinces.some(p=>former.has(p)&&!modern.has(p)) ? "old" :
      q>=2025*4+2 || [...modern].every(p=>provinces.includes(p)) ? "new" : "unknown";
    for (const u of units) {
      if (!rows.has(u.id)) rows.set(u.id,[]);
      rows.get(u.id).push({...u,area});
    }
  }
  return index;
}

function checkFile(wb, kind, history = [], { pairs = false } = {}) {
  const out = collector(pairs ? wb : null);
  if (pairs) [wb, ...history].forEach(remember);
  const tables = [wb,...history.slice().reverse()].map(table);
  for (const spec of LAYOUT.sheets) {
    const sheet = wb.sheets[spec.name];
    if (!sheet.blocks) { out.add("S-01", spec.name, null, null); continue; }
    for (const r of sheet.loose || []) out.add("S-02", spec.name, null, null, "B" + r);
    for (const block of sheet.blocks) {
      const period = block.label, quarterly = PERIOD.test(period);
      if (!quarterly) out.add("S-02","*",period,null);
      if (block.fromFileName) out.add("S-09","*",period,null);
      for (const r of block.rows) if (!valid(r.name)) out.add("S-10",spec.name,period,null,"B"+r.row);
      const rows = tagged(block);
      for (const u of rows) {
        for (let c = 3; c <= spec.cols; c++) {
          const v = u.values[c];
          if (v !== null && (!num(v) || v < 0 || !Number.isInteger(v) || v > Number.MAX_SAFE_INTEGER)) out.add("S-06", spec.name, period, u.display, a1(sheet, c, u.row));
        }
        for (const [rule, fn] of Object.entries(RULES[spec.name])) if (quarterly || localLogic.has(rule))
          fn(u.values, (c, left, right) => out.add(rule, spec.name, period, u.display, a1(sheet, c, u.row), left.map((x) => [u.values, x]), right.map((x) => [u.values, x])));
      }
      function totals(code,parent,children) {
        for(let c=3;c<=spec.cols;c++) {
          const ns=children.map(u=>u.values[c]).filter(num);
          if(ns.length && num(parent.values[c]) && ns.reduce((x,y)=>x+y,0)!==parent.values[c])
            out.add(code,spec.name,period,parent.name,a1(sheet,c,parent.row),[[parent.values,c]],children.filter(u=>u.values[c]!==null).map(u=>[u.values,c]));
        }
      }
      const top = rows.filter(u=>!u.place);
      const uncertain=new Set();
      let parent;
      for(const r of block.rows) {
        if(!valid(r.name)) uncertain.add(parent);
        else if(top.some(t=>t.row===r.row)) parent=r.row;
      }
      if (quarterly && !uncertain.size) totals("S-04",{values:block.header,row:block.row,name:null},top);
      for(const prov of top) if(!uncertain.has(prov.row)) totals("S-08",prov,rows.filter(u=>u.place===prov.name));
    }
  }
  provinceChecks(wb,out,tables);
  linkedChecks(wb,out,tables);
  unitChecks(wb,out,tables);
  if (kind==="tw") nationalChecks(wb,out);
  return out.list();
}

const quarterIndex = (label) => {
  const m = PERIOD.exec(label);
  return m ? Number(m[2]) * 4 + Number(m[1]) - 1 : null;
};

function previousValues(tables,sheet,q,u,name,k) {
  const own=tables[0].get(sheet+"/"+q);
  if(own?.get(u.id)?.length!==1) return [];
  const pool=(k?tables:tables.slice(0,1)).map(t=>t.get(name+"/"+(q-k))).filter(Boolean);
  return resolve(pool,own.get(u.id)[0],k>0);
}

function resolve(pool,u,boundary) {
  const key=norm(u.place||u.name);
  const parts=[...former].filter(([,now])=>now===(former.get(key)||key)).map(([old])=>JSON.stringify([old,null]));
  if(boundary && !parts.length) return [];
  const direct=pool.find(m=>m.has(u.id))?.get(u.id);
  let matches=[direct];
  if(boundary && parts.length>1 && u.area!==direct?.[0]?.area) {
    if(u.area!=="new" || u.place || (direct && direct[0].area!=="old")) return [];
    matches=parts.map(id=>pool.find(m=>m.get(id)?.[0]?.area==="old")?.get(id));
  }
  if(matches.some(group=>group?.length!==1)) return [];
  if(matches.length===1) return matches[0][0].values;
  const total = matches[0][0].values.map((_,c)=>matches.every(g=>num(g[0].values[c]))
    ? matches.reduce((s,g)=>s+g[0].values[c],0):null);
  if (origin.has(matches[0][0].values)) origin.set(total, matches.flatMap(g => origin.get(g[0].values)));
  return total;
}

function provinceChecks(wb, out, tables) {
  for (const name of ["Bảng 7", "Bảng 9"]) {
    const sheet = wb.sheets[name];
    const series = new Map();
    for (const t of tables) for (const [key, rows] of t) {
      if (!key.startsWith(name + "/")) continue;
      const q = Number(key.split("/")[1]);
      for (const list of rows.values()) {
        const u = list[0];
        if (u.place) continue;
        const raw = norm(u.name), place = former.get(raw) || raw;
        const group = place + "/" + Math.floor(q / 4);
        if (!series.has(group)) series.set(group, new Map());
        const year = series.get(group);
        if (!year.has(q)) year.set(q, new Map());
        if (!year.get(q).has(raw)) year.get(q).set(raw,{ list, t });
      }
    }
    for (const [group, year] of series) {
      const place = group.split("/")[0];
      const parts = [...former].filter(([,p]) => p === place).map(([p]) => p);
      let tests = 0, positive = 0, anchor;
      const used = [];
      for (const [q, rows] of [...year].sort(([a],[b])=>a-b)) {
        const direct = rows.get(place);
        const items = parts.length <= 1 || direct?.list[0].area === "new" ? [direct] :
          parts.map(k => rows.get(k)?.list[0].area === "old" ? rows.get(k) : null);
        if (!items.length || items.some(x => x?.list.length !== 1)) continue;
        const first = items[0], unit = first.list[0];
        const sum = c => items.every(x => num(x.list[0].values[c])) ? items.reduce((s,x)=>s+x.list[0].values[c],0) : null;
        if (name === "Bảng 7") {
          anchor = first;
          if (num(sum(3)) && num(sum(5))) { tests += sum(3); positive += sum(5); used.push(...items.map(x=>x.list[0].values)); }
        } else if (first.t === tables[0] && population.get(place) >= 20 && sum(4) > 3 * population.get(place)) {
          out.add("B9-02",name,`Quý ${q%4+1} - Năm ${Math.floor(q/4)}`,unit.display,a1(sheet,4,unit.row),items.map(x=>[x.list[0].values,4]),[]);
        }
      }
      if (anchor?.t === tables[0] && tests >= 20 && positive * 50 >= tests)
        out.add("B7-05",name,"Năm " + group.split("/")[1],anchor.list[0].display,a1(sheet,5,anchor.list[0].row),used.map(v=>[v,5]),used.map(v=>[v,3]));
    }
  }
}

function linkedChecks(wb,out,tables) {
  for (const spec of LAYOUT.sheets) {
    const sheet = wb.sheets[spec.name];
    if (!sheet.blocks) continue;
    for (const block of sheet.blocks) {
      const q = quarterIndex(block.label);
      if (q === null) {
        if (spec.name !== "Bảng 5" || !block.label.trim()) continue;
        const same = name => (wb.sheets[name].blocks||[]).filter(b=>b.label===block.label).flatMap(tagged);
        const left=same(spec.name), right=same("Bảng 4");
        for (const u of tagged(block)) {
          const match=right.filter(r=>r.id===u.id);
          if(match.length!==1 || left.filter(r=>r.id===u.id).length!==1) continue;
          for(let c=3;c<=9;c++) {
            const limit=match[0].values[c+14];
            if(num(limit)&&num(u.values[c])&&u.values[c]>limit)
              out.add("B5-02",spec.name,block.label,u.display,a1(sheet,c,u.row),[[u.values,c]],[[match[0].values,c+14]]);
          }
        }
        continue;
      }
      for (const u of tagged(block)) {
        const at = (name,k=0) => previousValues(tables,spec.name,q,u,name,k);
        const v = u.values;
        const bad = (rule, c, left, right) => out.add(rule, spec.name, block.label, u.display, a1(sheet, c, u.row), left, right);
        const sum = (cells) => {
          let s = 0;
          for (const x of cells) {
            if (!num(x)) return null;
            s += x;
          }
          return s;
        };
        const read = (refs) => sum(refs.map(([values, col]) => values[col]));
        // flip: số quý này nằm ở vế lớn (số cộng dồn không được giảm), khi báo thì đặt nó bên trái.
        const leq = (rule, a, b, c, flip = false) => {
          const x = read(a);
          const y = read(b);
          if (x !== null && y !== null && x > y) bad(rule, c, flip ? b : a, flip ? a : b);
        };
        const change = (rule, c, k, down) => {
          const now = v[c];
          const past = at(spec.name, k), before = past[c];
          const [t, min] = TH[rule];
          if (!num(now) || !num(before) || before <= 0 || before < min) return;
          const r = (now - before) / before;
          if (down ? -r > t + EPS : Math.abs(r) > t + EPS) bad(rule, c, [[v, c]], [[past, c]]);
        };
        const sameYear = Math.floor(q / 4) === Math.floor((q - 1) / 4);
        if (spec.name === "Bảng 1" && sameYear) {
          const p = at("Bảng 1", 1);
          for (let c = 3; c <= 23; c++) leq("B1-03", [[p, c]], [[v, c]], c, true);
        }
        if (spec.name === "Bảng 2") {
          change("K-01", 171, 1, false);
          change("K-02", 171, 4, false);
        }
        if (spec.name === "Bảng 3") {
          change("K-01", 3, 1, false);
          change("K-02", 3, 4, false);
          change("K-03", 3, 1, true);
        }
        if (spec.name === "Bảng 4") {
          // T88: lấy duy nhất tồn đầu quý I. Ba luồng nhận và số xét nghiệm cộng cả năm.
          if (q % 4 === 3) {
            const year = [3, 2, 1, 0].map(lag => at("Bảng 4", lag));
            const total = col => year.reduce((sum, row) => sum + row[col], 0);
            if (num(year[0][9]) && year.every(row => [23, 30, 37, 86].every(c => num(row[c])))
              && total(86) > year[0][9] + total(23) + total(30) + total(37))
              out.add("B4-06b", spec.name, "Năm " + Math.floor(q / 4), u.display, a1(sheet, 86, u.row),
                year.map(row => [row, 86]), [[year[0], 9], ...year.flatMap(row => [[row, 23], [row, 30], [row, 37]])]);
          }
          const p = at("Bảng 4", 1);
          for (let i = 0; i < 7; i++) {
            const x = v[3 + i];
            const y = p[59 + i];
            if (num(x) && num(y) && x !== y) bad("B4-03", 3 + i, [[v, 3 + i]], [[p, 59 + i]]);
          }
          const started = at("Bảng 4", 2);
          if (above(v[72], started[23], TH["B4-05"])) bad("B4-05", 72, [[v, 72]], [[started, 23]]);
          change("K-01", 23, 1, false);
          change("K-02", 23, 4, false);
          change("K-03", 65, 1, true);
        }
        if (spec.name === "Bảng 5") {
          const b4 = at("Bảng 4");
          for (let i = 0; i < 7; i++) {
            leq("B5-02", [[v, 3 + i]], [[b4, 17 + i]], 3 + i);
            leq("B5-03", [[v, 10 + i]], [[v, 3 + i], [at("Bảng 5", 1), 3 + i], [at("Bảng 5", 2), 3 + i]], 10 + i);
            leq("B5-04", [[v, 17 + i]], [[b4, 59 + i]], 17 + i);
          }
          leq("B5-07", [[v, 51]], [[at("Bảng 2"), 108]], 51);
        }
        if (spec.name === "Bảng 6") {
          leq("B6-04", [[v, 10]], [[at("Bảng 7"), 5]], 10);
          const tested=at("Bảng 2"), hiv=tested[72], art=sum([v[5],v[6]]);
          if (num(hiv) && num(art) && hiv!==art) bad("B6-05",5,[[tested,72]],[[v,5],[v,6]]);
        }
        if (spec.name === "Bảng 7") leq("B7-03", [[v, 3]], [[at("Bảng 6"), 7], [at("Bảng 6", 1), 7]], 3);
        if (spec.name === "Bảng 8") {
          const p = at("Bảng 8", 1);
          for (let g = 0; g < 6; g++) leq("B8-03", [[p, 15 + g], [v, 3 + g]], [[v, 9 + g]], 9 + g, true);
          const base = sum([p[15], v[3]]);
          if (above(v[9], base, TH["B8-03"])) bad("B8-03", 9, [[v, 9]], [[p, 15], [v, 3]]);
          change("K-01", 15, 1, false);
          change("K-02", 15, 4, false);
          change("K-03", 15, 1, true);
        }
      }
    }
  }
}

// B4-10: số toàn quốc mỗi kỳ (tệp TW): chuyển đến và chuyển đi chênh nhau quá ngưỡng, tính trên số lớn hơn.
function nationalChecks(wb, out) {
  const sheet = wb.sheets["Bảng 4"];
  if (!sheet.blocks) return;
  const [t, min] = TH["B4-10"];
  for (const block of sheet.blocks) {
    let inn = 0;
    let outs = 0;
    const top=tagged(block).filter(r=>!r.place);
    const names=new Set(top.map(r=>norm(r.name)));
    if(!PERIOD.test(block.label) || names.size!==top.length ||
      ![former,modern].some(set=>set.size===names.size && [...names].every(n=>set.has(n))) ||
      top.some(r=>!num(r.values[37])||!num(r.values[44]))) continue;
    for(const u of top) {
      if (num(u.values[37])) inn += u.values[37];
      if (num(u.values[44])) outs += u.values[44];
    }
    const big = Math.max(inn, outs);
    if (big > 0 && big >= min && Math.abs(inn - outs) / big > t + EPS) out.add("B4-10", "Bảng 4", block.label, null, a1(sheet, 37, block.row), top.map(u => [u.values, 37]), top.map(u => [u.values, 44]));
  }
}

function unitChecks(wb,out,tables) {
  const periods=new Map();
  for(const [name,sheet] of Object.entries(wb.sheets)) for(const b of sheet.blocks||[]) {
    const period=quarterIndex(b.label) ?? Symbol();
    if(!periods.has(period)) periods.set(period,new Map());
    const registry=periods.get(period);
    for(const r of tagged(b)) {
      if(!registry.has(r.id)) registry.set(r.id,{r,label:b.label, entries:{}, duplicate:false});
      const item=registry.get(r.id);
      if(item.entries[name]) {
        out.add("S-03","*",b.label,r.display);
        item.duplicate=true;
      }
      item.entries[name]=r.values;
    }
  }
  for(const [q,registry] of periods) {
    if(typeof q!=="number") continue;
    const seen=new Map();
    for(const {r,label,entries,duplicate} of registry.values()) {
      if(duplicate) continue;
      const values=Object.values(entries).flat();
      if(r.place && values.some(n=>num(n)&&n!==0)) {
        const hash=JSON.stringify([r.place,entries]);
        if(!seen.has(hash)) seen.set(hash,[]);
        for(const other of seen.get(hash)) out.add("S-05","*",label,other+" | "+r.name+" ("+r.place+")");
        seen.get(hash).push(r.name);
      }
      if(!values.some(x=>x!=null) && Object.keys(entries).some(name => {
        return previousValues(tables,name,q,r,name,1).some(x=>x!=null);
      })) out.add("S-07","*",label,r.display);
    }
  }
}

function crossCheck(a,b,{pairs=false}={}) {
  if (pairs) [a,b].forEach(remember);
  const out=collector(pairs ? a : null), first=table(a), second=table(b);
  for(const [k,rows] of first) for(const [id,items] of rows) {
    if(items.length!==1 || !second.has(k)) continue;
    const other=resolve([second.get(k)],items[0],true);
    if(!other.length) continue;
    const name=k.split("/")[0], row=items[0];
    const block=a.sheets[name].blocks.find(x=>quarterIndex(x.label)===Number(k.split("/")[1]));
    for(let c=3;c<row.values.length;c++) if(row.values[c]!==other[c])
      out.add("C-01",name,block.label,row.display,a1(a.sheets[name],c,row.row),[[row.values,c]],[[other,c]]);
  }
  return out.list();
}

module.exports = { LAYOUT, LAYOUT_PATHS, readWorkbook, checkFile, crossCheck };
