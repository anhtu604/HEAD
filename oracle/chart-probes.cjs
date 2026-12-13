"use strict";

// Oracle phần ghi tệp Excel biểu đồ (thiết kế mục 13.4): chạy buildChartXlsx của HEAD 1.0 (legacy/src/app.js) với SheetJS
// 0.18.5 và JSZip 3.10.1 bản vendor, ghi nội dung từng phần của tệp HEAD_BieuDo để HEAD 2.0 so khớp. Biểu đồ lấy từ trường
// charts.excel của các lượt trong oracle/out/epi.oracle.json; trang bản đồ (ảnh PNG do giao diện vẽ, bảng số theo xã) và
// các bộ dựng tay cho tên trang khó, ô đặc biệt là đầu vào cho sẵn.
//
//   node oracle/chart-probes.cjs [--out <thư mục>]   (cần chạy oracle/epi-probes.cjs trước)
//
// JSZip nén lại cả gói và ghi giờ hiện tại vào từng mục, nên chỉ so nội dung từng phần (đã giải nén) và thứ tự của chúng.
process.env.TZ = "Asia/Ho_Chi_Minh";

const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const { loadLegacyApp, LEGACY } = require("./lib/legacy-app.cjs");

const ORACLE_FORMAT = 1;
const XLSX_PATH = path.join(LEGACY, "src", "vendor", "xlsx.js");

function freshXlsx() {
  delete require.cache[require.resolve(XLSX_PATH)];
  return require(XLSX_PATH);
}

function loadJsZip() {
  const vm = require("node:vm");
  const ctx = { console, setTimeout, clearTimeout, setImmediate, Uint8Array, ArrayBuffer, Promise, TextEncoder, TextDecoder };
  ctx.window = ctx;
  ctx.self = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(LEGACY, "src", "vendor", "pptxgen.js"), "utf8"), ctx);
  return ctx.JSZip;
}

// Phần của gói zip theo thứ tự thư mục trung tâm: XML là chữ, ảnh là base64.
function unzip(bytes) {
  const b = Buffer.from(bytes);
  let end = b.length - 22;
  while (b.readUInt32LE(end) !== 0x06054b50) end--;
  const count = b.readUInt16LE(end + 10);
  let off = b.readUInt32LE(end + 16);
  const parts = [];
  for (let k = 0; k < count; k++) {
    const method = b.readUInt16LE(off + 10);
    const size = b.readUInt32LE(off + 20);
    const nameLen = b.readUInt16LE(off + 28);
    const extraLen = b.readUInt16LE(off + 30);
    const commentLen = b.readUInt16LE(off + 32);
    const local = b.readUInt32LE(off + 42);
    const name = b.slice(off + 46, off + 46 + nameLen).toString("utf8");
    const start = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
    const raw = b.slice(start, start + size);
    const data = method === 8 ? zlib.inflateRawSync(raw) : raw;
    parts.push(/\.png$/.test(name) ? { path: name, base64: data.toString("base64") } : { path: name, content: data.toString("utf8") });
    off += 46 + nameLen + extraLen + commentLen;
  }
  return parts;
}

// Ảnh PNG giả của bản đồ (8×5 điểm ảnh), đủ để kiểm tra cách nhúng ảnh.
function fakePng(seed) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const x of buf) c = crcTable[(c ^ x) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(8, 0);
  ihdr.writeUInt32BE(5, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const rows = [];
  for (let y = 0; y < 5; y++) {
    rows.push(0);
    for (let x = 0; x < 8; x++) rows.push((seed * 37 + x * 11) & 255, (y * 50) & 255, (seed * 13 + x * y) & 255);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(Buffer.from(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// Trang bản đồ như chartExcelMap: tiêu đề "<tiêu đề thẻ> — <chỉ số>", ghi chú, bảng số theo xã, ảnh.
function mapChart(kind, seed) {
  const quality = kind === "quality";
  const outbreak = !quality && seed % 3 === 2;
  const headers = outbreak
    ? ["Tỉnh", "Xã", "A", "B", "C", "μ", "σ", "Ngưỡng", "X", "X−μ", "Ca tháng T", "Tiêu chí đạt"]
    : quality ? ["Tỉnh/TP", "Xã/Phường", "Tỷ lệ", "Hồ sơ có vấn đề", "Mẫu số"] : ["Tỉnh/TP", "Xã/Phường", "Số ca còn sống"];
  const rows = [];
  for (let i = 0; i < 3 + (seed % 5); i++) {
    const row = ["Tỉnh Thử " + (seed % 2), `Phường <${i}> & "Một"`];
    if (outbreak) row.push(i, i + 1, 2, i ? 1.5 : null, i ? 0.71 : null, i ? 2.92 : null, i * 2, i ? 0.5 : null, i, i % 2 ? "Có" : "Không");
    else if (quality) row.push(i % 2 ? null : 0.125 * i, i % 2 ? null : i, 8 + i);
    else row.push(i % 3 ? 10 * i + seed : null);
    rows.push(row);
  }
  const png = fakePng(seed);
  return {
    title: quality ? "Bản đồ cảnh báo chất lượng dữ liệu — Thiếu cả CCCD/CMND"
      : outbreak ? "Bản đồ chỉ số HIV theo xã/phường — Cảnh báo dịch" : "Bản đồ chỉ số HIV theo xã/phường — Số ca còn sống",
    tab: quality ? "Chất lượng dữ liệu" : "Tình hình dịch",
    note: seed % 4 === 1 ? "" : "Tính tại 30/11/2026 · 2 xã chưa ghép được",
    table: { headers, rows, percentages: !outbreak && quality ? [2] : [] },
    image: { bytes: new Uint8Array(png), ratio: [0.62, 0.692, 1.4, 0.5][seed % 4] },
    png: png.toString("base64"),
  };
}

const FILTERS = [
  [["Tuyến / Địa bàn", "Tuyến tỉnh · Tỉnh Thử"], ["Kỳ báo cáo", "2022–2026, tháng 1–11"], ["So sánh theo năm", "Cùng kỳ tháng 1–11 các năm"]],
  [["Tuyến / Địa bàn", "Trung ương"], ["Giới tính", "Nam"], ["Xã/Phường", "Phường A, Phường <B> & 'C'"], ["Kỳ báo cáo", "2024"], ["So sánh theo năm", "Cả năm"]],
  [["Tuyến / Địa bàn", "Tuyến xã · Xã Thử"]],
];

function cases(epi) {
  const out = [];
  let n = 0;
  for (const [i, file] of epi.files.entries()) {
    for (const [k, run] of file[1].entries()) {
      if (k % 3) continue;
      out.push({ name: `file${i}-run${k}`, run: [i, k], seed: n++ });
    }
  }
  for (const [i, table] of epi.tables.entries()) {
    if (i % 2) continue;
    out.push({ name: `table${i}-run3`, table: [i, 3], seed: n++ });
  }
  return out;
}

function chartsOf(epi, c) {
  if (c.run) return epi.files[c.run[0]][1][c.run[1]].charts.excel;
  return epi.tables[c.table[0]][1][c.table[1]].charts.excel;
}

// Ca dựng tay: tên trang trùng, quá 31 ký tự, có ký tự cấm, dấu nháy, rỗng; ô chữ dài; chuỗi rỗng.
function manualCases() {
  const bar = (title, extra = {}) => ({
    id: "x", type: "bar", title, tab: "Tình hình dịch", note: "", yTitle: "Số ca", y2Title: "",
    labels: ["A", "B"], series: [{ name: "Số ca", color: "#2a78d6", data: [1, 2] }], ...extra,
  });
  return [
    {
      name: "naming",
      charts: [
        bar("Mục lục"),
        bar("History"),
        bar("Biểu đồ rất dài dài dài dài dài dài dài dài dài dài dài"),
        bar("Biểu đồ rất dài dài dài dài dài dài dài dài dài dài dài"),
        bar("'Trong nháy' [a/b]: c? d*"),
        bar(""),
        bar("x".repeat(30) + "😀y"),
        bar("Ký tự\u0001 điều khiển", { note: "Ghi chú 2026-01-05 và Dec 3, 2025", labels: ["2026-02-03", "Jan 2026"] }),
        bar("Không có số liệu", { labels: [], series: [] }),
        bar("Trống chuỗi", { series: [] }),
      ],
    },
  ];
}

async function main() {
  const args = { out: path.join(__dirname, "out") };
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--out") args.out = argv[++i];
    else throw new Error("Tham số không hợp lệ: " + argv[i]);
  }
  if (new Date(2026, 0, 1).getTimezoneOffset() !== -420) throw new Error("Oracle phải chạy với múi giờ UTC+7 (Asia/Ho_Chi_Minh)");
  const epiPath = path.join(args.out, "epi.oracle.json");
  if (!fs.existsSync(epiPath)) throw new Error("Chưa có " + epiPath + ": chạy oracle/epi-probes.cjs trước.");
  // Số đặc biệt của epi.oracle.json ({ $number }) trở lại thành số (-0 của tháp tuổi).
  const epi = JSON.parse(fs.readFileSync(epiPath, "utf8"), (_, v) =>
    v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === 1 && typeof v.$number === "string" ? Number(v.$number) : v);
  const app = loadLegacyApp();
  const JSZip = loadJsZip();
  const result = [];
  const all = [...cases(epi).map((c) => ({ ...c, charts: chartsOf(epi, c) })), ...manualCases().map((c, i) => ({ ...c, seed: 1000 + i }))];
  for (const c of all) {
    const maps = c.seed % 3 === 0 ? [] : c.seed % 3 === 1 ? ["epi"] : ["epi", "quality"];
    const charts = c.charts.map((x) => ({ ...x }));
    const mapCharts = maps.map((kind, i) => mapChart(kind, c.seed + i));
    if (mapCharts[1]) {
      const qi = charts.findIndex(({ tab }) => tab === "Chất lượng dữ liệu");
      charts.splice(qi < 0 ? charts.length : qi, 0, mapCharts[1]);
    }
    if (mapCharts[0]) charts.unshift(mapCharts[0]);
    const filters = FILTERS[c.seed % FILTERS.length];
    const cutoff = c.seed % 5 === 4 ? "—" : "30/11/2026";
    const exportedAt = "13:05:09 13/12/2026";
    const bytes = await app.charts.buildChartXlsx(freshXlsx(), JSZip, { charts, filters, cutoff, exportedAt });
    result.push({
      name: c.name,
      input: {
        charts: charts.map(({ image, ...x }) => (image ? { ...x, ratio: image.ratio } : x)),
        filters,
        cutoff,
        exportedAt,
      },
      parts: unzip(bytes),
    });
  }
  fs.mkdirSync(args.out, { recursive: true });
  const file = path.join(args.out, "chart.oracle.json");
  // Số không hữu hạn và -0 ghi dạng { $number } như oracle/run.cjs.
  const enc = (_, v) => typeof v === "number" && (!Number.isFinite(v) || Object.is(v, -0)) ? { $number: Object.is(v, -0) ? "-0" : String(v) } : v;
  fs.writeFileSync(file, JSON.stringify({ format: ORACLE_FORMAT, timezone: process.env.TZ, cases: result }, enc));
  console.log(`Đã ghi ${file}: ${result.length} sổ.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
