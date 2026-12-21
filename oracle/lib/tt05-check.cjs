"use strict";

// Bộ kiểm tra tham chiếu cho tệp TT05 "Xuất theo biểu": đọc tệp theo đường dẫn tiêu đề (không theo vị trí cột) và chạy
// các quy tắc nhóm L thuần toán học của dự thảo Bộ quy tắc (đợt 0 của kế hoạch 2.1.0). Dùng để xác nhận tệp giả của
// make-synth-tt05.cjs có đúng các lỗi đã cài, và làm kết quả chuẩn cho bộ kiểm tra C# (G04). Ô trống không bao giờ được
// coi là 0: phép so sánh nào có ô trống thì bỏ qua.

const fs = require("node:fs");
const { XLSX } = require("./read-table.cjs");
const LAYOUT = require("./tt05-layout.json");

const PERIOD = /^Quý ([1-4]) - Năm (\d{4})$/;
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
  if (!cell || cell.v === undefined || cell.v === null) return null;
  if (typeof cell.v === "number") return cell.v;
  const s = String(cell.v).trim();
  return s === "" ? null : s;
}

// Trả về { sheets: { tên: { missing?, mismatch?, blocks: [{ label, row, header, rows: [{ name, row, values }] }] } } }.
// values và header đánh theo cột của mẫu (layout); fileCol[c] là cột tương ứng trong tệp.
function readWorkbook(file) {
  const wb = XLSX.read(new Uint8Array(fs.readFileSync(file)), { type: "array", cellFormula: false });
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
    for (let r = firstData; r <= range.e.r + 1; r++) {
      const a = cellValue(ws[`A${r}`]);
      const b = cellValue(ws[`B${r}`]);
      // Dòng nhãn kỳ của tệp không có nhãn (NT-05): cột A, B trống nhưng có số tổng.
      if (a === null && b === null && !hasNumber(r)) continue;
      const values = [];
      for (let c = 3; c <= spec.cols; c++) values[c] = cellValue(ws[XLSX.utils.encode_cell({ r: r - 1, c: fileCol[c] - 1 })]);
      if (a === null) blocks.push({ label: b === null ? "" : String(b), row: r, header: values, rows: [] });
      else if (blocks.length) blocks[blocks.length - 1].rows.push({ name: String(b), row: r, values });
    }
    // Chỉ lấy kỳ từ tên tệp khi biểu có đúng một khối không nhãn.
    const fallback = periodFromFileName(file);
    if (fallback && blocks.filter((x) => x.label === "").length === 1) {
      for (const x of blocks) if (x.label === "") Object.assign(x, { label: fallback, fromFileName: true });
    }
    out.sheets[spec.name] = { blocks, fileCol };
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
  if (a !== null && b !== null && a !== b) bad(lhs[0]);
}

function le(v, small, big, bad) {
  const a = sumOf(v, small);
  const b = sumOf(v, big);
  if (a !== null && b !== null && a > b) bad(small[0]);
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

const RULES = {
  "Bảng 1": {
    "B1-01": (v, bad) => range(0, 3).forEach((k) => eq(v, [21 + k], range(3 + k, 6, 3), bad)),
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
      [63, 75, 87].forEach((b) => range(0, 4).forEach((o) => num(v[b + 3 * o + 1]) && v[b + 3 * o + 1] !== 0 && bad(b + 3 * o + 1))),
  },
  "Bảng 3": {
    "B3-01": (v, bad) => range(0, 8).forEach((k) => eq(v, [3 + 3 * k], [4 + 3 * k, 5 + 3 * k], bad)),
    "B3-02": (v, bad) => range(0, 3).forEach((s) => (le(v, [9 + s], [6 + s], bad), le(v, [6 + s], [3 + s], bad))),
    "B3-03": (v, bad) => range(0, 3).forEach((s) => le(v, [12 + s], [3 + s], bad)),
    "B3-04": (v, bad) => range(0, 3).forEach((s) => eq(v, [3 + s], [15 + s, 18 + s], bad)),
    "B3-05": (v, bad) => range(0, 3).forEach((s) => le(v, [21 + s], [3 + s], bad)),
  },
  "Bảng 4": {
    "B4-01": (v, bad) => B4_BLOCKS.forEach((b) => block7(v, b, bad)),
    "B4-02": (v, bad) => {
      const s = sumOf(v, [9, 23, 30, 37]);
      const o = sumOf(v, [44, 51, 58]);
      if (s !== null && o !== null && num(v[65]) && v[65] !== s - o) bad(65);
    },
    "B4-04": (v, bad) => range(0, 7).forEach((i) => (le(v, [73 + i], [66 + i], bad), le(v, [87 + i], [80 + i], bad))),
    "B4-06": (v, bad) => le(v, [86], [9, 23, 30, 37], bad),
  },
  "Bảng 5": {
    "B5-01": (v, bad) => B5_BLOCKS.forEach((b) => block7(v, b, bad)),
  },
  "Bảng 6": {
    "B6-01": (v, bad) => eq(v, [3], [4, 5, 6], bad),
  },
  "Bảng 7": {
    "B7-01": (v, bad) => [3, 7, 11].forEach((b) => eq(v, [b], [b + 1, b + 2, b + 3], bad)),
    "B7-02": (v, bad) => range(0, 4).forEach((c) => eq(v, [3 + c], [7 + c, 11 + c], bad)),
  },
  "Bảng 8": {
    "B8-01": (v, bad) => [3, 9, 15].forEach((b) => eq(v, [b], range(b + 1, 5), bad)),
    "B8-02": (v, bad) => range(0, 6).forEach((g) => (le(v, [3 + g], [9 + g], bad), le(v, [15 + g], [9 + g], bad))),
  },
  "Bảng 9": {},
};

const a1 = (sheet, c, row) => XLSX.utils.encode_cell({ r: row - 1, c: sheet.fileCol[c] - 1 });

function collector() {
  const map = new Map();
  const add = (rule, sheet, period, unit, cell) => {
    const key = `${rule}|${sheet}|${period}|${unit}`;
    if (!map.has(key)) map.set(key, { rule, sheet, period, unit, cells: [] });
    if (cell && !map.get(key).cells.includes(cell)) map.get(key).cells.push(cell);
  };
  return { add, list: () => [...map.values()] };
}

// kind: tinh, vien, tw (mọi dòng là đơn vị cùng cấp) hoặc lietke (dòng đầu mỗi kỳ là tỉnh, sau đó là cơ sở).
function checkFile(wb, kind) {
  const out = collector();
  for (const spec of LAYOUT.sheets) {
    const sheet = wb.sheets[spec.name];
    if (sheet.missing || sheet.mismatch) {
      out.add("S-01", spec.name, null, null);
      continue;
    }
    for (const block of sheet.blocks) {
      if (!PERIOD.test(block.label)) out.add("S-02", "*", block.label, null);
      if (block.fromFileName) out.add("S-09", "*", block.label, null);
      const period = block.label;
      for (const u of block.rows) {
        for (let c = 3; c <= spec.cols; c++) {
          const v = u.values[c];
          if (v !== null && (!num(v) || v < 0 || !Number.isInteger(v))) out.add("S-06", spec.name, period, u.name, a1(sheet, c, u.row));
        }
        for (const [rule, fn] of Object.entries(RULES[spec.name])) fn(u.values, (c) => out.add(rule, spec.name, period, u.name, a1(sheet, c, u.row)));
      }
      // S-04: dòng nhãn kỳ = tổng các đơn vị cấp trên cùng (tệp liệt kê: chỉ dòng tỉnh).
      const top = kind === "lietke" ? block.rows.slice(0, 1) : block.rows;
      for (let c = 3; c <= spec.cols; c++) {
        let s = 0;
        for (const u of top) if (num(u.values[c])) s += u.values[c];
        const h = block.header[c];
        if (num(h) && h !== s) out.add("S-04", spec.name, period, null, a1(sheet, c, block.row));
      }
      // S-08: tỉnh = tổng cơ sở.
      if (kind === "lietke" && block.rows.length > 1) {
        const [prov, ...facs] = block.rows;
        for (let c = 3; c <= spec.cols; c++) {
          if (!num(prov.values[c])) continue;
          let s = 0;
          for (const f of facs) if (num(f.values[c])) s += f.values[c];
          if (s !== prov.values[c]) out.add("S-08", spec.name, period, prov.name, a1(sheet, c, prov.row));
        }
      }
    }
  }
  if (kind === "lietke") unitChecks(wb, out);
  return out.list();
}

// S-03 trùng tên, S-05 hai cơ sở cùng số liệu, S-07 có số kỳ trước mà kỳ này trống toàn bộ. Xét trên mọi biểu.
function unitChecks(wb, out) {
  const byPeriod = new Map(); // nhãn kỳ → [{ name, key, any }] theo thứ tự dòng (giống nhau ở mọi biểu)
  for (const spec of LAYOUT.sheets) {
    const sheet = wb.sheets[spec.name];
    if (!sheet.blocks) continue;
    for (const block of sheet.blocks) {
      if (!byPeriod.has(block.label)) byPeriod.set(block.label, block.rows.slice(1).map((u) => ({ name: u.name, key: [], any: false, nonzero: false })));
      const units = byPeriod.get(block.label);
      block.rows.slice(1).forEach((u, i) => {
        units[i].key.push(JSON.stringify(u.values.slice(3)));
        for (const v of u.values) {
          if (v !== null && v !== undefined) units[i].any = true;
          if (num(v) && v !== 0) units[i].nonzero = true;
        }
      });
    }
  }
  for (const [period, units] of byPeriod) {
    const names = new Map();
    for (const u of units) names.set(u.name, (names.get(u.name) || 0) + 1);
    for (const [name, n] of names) if (n > 1) out.add("S-03", "*", period, name);
    for (let i = 0; i < units.length; i++)
      for (let j = i + 1; j < units.length; j++)
        if (units[i].nonzero && units[i].name !== units[j].name && units[i].key.join("|") === units[j].key.join("|"))
          out.add("S-05", "*", period, `${units[i].name} | ${units[j].name}`);
  }
  const chrono = [...byPeriod.keys()].filter((l) => PERIOD.test(l)).sort((a, b) => {
    const [, qa, ya] = PERIOD.exec(a);
    const [, qb, yb] = PERIOD.exec(b);
    return ya - yb || qa - qb;
  });
  for (let k = 1; k < chrono.length; k++) {
    const before = new Map(byPeriod.get(chrono[k - 1]).map((u) => [u.name, u]));
    for (const u of byPeriod.get(chrono[k])) if (!u.any && before.get(u.name)?.any) out.add("S-07", "*", chrono[k], u.name);
  }
}

// C-01: cùng đơn vị, cùng kỳ ở hai tệp phải cùng số. Phát hiện ghi theo tệp a.
function crossCheck(a, b) {
  const out = collector();
  for (const spec of LAYOUT.sheets) {
    const sa = a.sheets[spec.name];
    const sb = b.sheets[spec.name];
    if (!sa.blocks || !sb.blocks) continue;
    const index = new Map();
    for (const block of sb.blocks) for (const u of block.rows) index.set(`${block.label}|${u.name}`, u);
    for (const block of sa.blocks)
      for (const u of block.rows) {
        const o = index.get(`${block.label}|${u.name}`);
        if (!o) continue;
        for (let c = 3; c <= spec.cols; c++) if (u.values[c] !== o.values[c]) out.add("C-01", spec.name, block.label, u.name, a1(sa, c, u.row));
      }
  }
  return out.list();
}

module.exports = { LAYOUT, LAYOUT_PATHS, readWorkbook, checkFile, crossCheck };
