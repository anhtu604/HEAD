"use strict";

// Oracle tệp trình chiếu Trinh_chieu_HIV (thiết kế mục 13.5): chạy phần dựng slide của hàm ua() và writeChartPptx của
// HEAD 1.0 (legacy/src/app.js) với PptxGenJS 4.0.1 bản vendor (legacy/src/vendor/pptxgen.js, kèm JSZip 3.10.1), đồng hồ
// đóng băng, rồi ghi nội dung từng phần của tệp (tệp Excel nhúng của biểu đồ cũng giải nén thành từng phần) để HEAD 2.0
// so khớp. Slide biểu đồ lấy từ trường charts.slides của các lượt trong oracle/out/epi.oracle.json; KPI, bộ lọc, ảnh bản đồ
// là đầu vào cho sẵn.
//
//   node oracle/pptx-probes.cjs [--out <thư mục>]   (cần chạy oracle/epi-probes.cjs trước)
process.env.TZ = "Asia/Ho_Chi_Minh";

const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const vm = require("node:vm");
const { loadLegacyApp, LEGACY } = require("./lib/legacy-app.cjs");

const ORACLE_FORMAT = 1;
// 13/12/2026 10:20:30 giờ Việt Nam.
const FIXED_NOW = Date.UTC(2026, 11, 13, 3, 20, 30, 456);

// PptxGenJS và JSZip của nó trong một ngữ cảnh riêng, Date trả về thời điểm cố định khi gọi không tham số.
function loadPptx() {
  const RealDate = Date;
  class FixedDate extends RealDate {
    constructor(...args) {
      if (args.length) super(...args);
      else super(FIXED_NOW);
    }
    static now() {
      return FIXED_NOW;
    }
  }
  const ctx = { console, setTimeout, clearTimeout, setImmediate, Uint8Array, ArrayBuffer, Promise, TextEncoder, TextDecoder, Date: FixedDate };
  ctx.window = ctx;
  ctx.self = ctx;
  ctx.document = undefined;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(LEGACY, "src", "vendor", "pptxgen.js"), "utf8"), ctx);
  return { PptxGenJS: ctx.PptxGenJS, JSZip: ctx.JSZip };
}

// Phần của gói zip theo thứ tự thư mục trung tâm; tệp .xlsx nhúng giải nén tiếp thành "parts", ảnh ghi base64.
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
    if (/\.xlsx$/.test(name)) parts.push({ path: name, parts: unzip(data) });
    else if (/\.(png|jpe?g)$/.test(name)) parts.push({ path: name, base64: data.toString("base64") });
    else parts.push({ path: name, content: data.toString("utf8") });
    off += 46 + nameLen + extraLen + commentLen;
  }
  return parts;
}

// Ảnh PNG nhỏ (6×4 điểm ảnh) làm ảnh bản đồ.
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
  ihdr.writeUInt32BE(6, 0);
  ihdr.writeUInt32BE(4, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const rows = [];
  for (let y = 0; y < 4; y++) {
    rows.push(0);
    for (let x = 0; x < 6; x++) rows.push((seed * 29 + x) & 255, (y * 60) & 255, (seed + x * y) & 255);
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(Buffer.from(rows))), chunk("IEND", Buffer.alloc(0))]);
}

const w = (t) => Number(t || 0).toLocaleString("vi-VN");

// Phần dựng slide của ua(): bìa, Tổng quan (8 thẻ KPI), bản đồ (ảnh), một slide cho mỗi biểu đồ có số liệu. Biến trạng thái
// của HEAD 1.0 thay bằng đầu vào: meta (getTierMeta), un() (filters), reportLifeCutoff(), z, Oe (kpi), zzPopVal() (rate),
// reportKpiNotes(Oe) (kpiNotes), pe (version), reportDate(new Date()) (today), ảnh bản đồ, Ke/chartExportSpec (slides).
async function slideshow(app, PptxGenJS, JSZip, input) {
  const { addPptChartSlide, writeChartPptx, chartExportText } = app.charts;
  const meta = input.meta;
  const r = new PptxGenJS();
  r.layout = "LAYOUT_WIDE";
  r.title = chartExportText("Tình hình dịch HIV — " + meta.fullLabel);
  r.theme = { headFontFace: "Aptos", bodyFontFace: "Aptos", lang: "vi-VN" };
  const o = "0F2A4A";
  const l = "Aptos";
  const c = input.filters.map(([b, T]) => chartExportText(`${b}: ${T}`)).join(" · ");
  const h = `${meta.fullLabel} · Tính tại ${input.lifeCutoff} · Ngày chốt dữ liệu ${input.cutoff} · ${c}`;
  const d = r.addSlide();
  d.background = { color: o };
  d.addText("Tình hình dịch HIV", { x: 0.7, y: 2.0, w: 12, h: 0.95, fontFace: l, fontSize: 40, bold: !0, color: "FFFFFF" });
  d.addText(chartExportText(meta.fullLabel), { x: 0.7, y: 2.95, w: 12, h: 0.55, fontFace: l, fontSize: 20, color: "E8EEF6" });
  d.addText(chartExportText(h), { x: 0.7, y: 3.6, w: 12, h: 1.2, fontFace: l, fontSize: 15, color: "C9D6E6", valign: "top" });
  d.addText(`Nguồn: HIV INFO · HIV Surveillance Dashboard v${input.version} (${meta.shortLabel}) · ${input.today}`,
    { x: 0.7, y: 6.6, w: 12, h: 0.4, fontFace: l, fontSize: 11, color: "9FB3CC" });
  const u = input.kpi;
  const g = r.addSlide();
  g.addText("Tổng quan", { x: 0.5, y: 0.3, w: 12.3, h: 0.6, fontFace: l, fontSize: 24, bold: !0, color: o });
  [
    ["Lũy tích", w(u.total), "2A78D6"],
    ["Còn sống", w(u.alive), "1BAF7A"],
    ["Tử vong", w(u.dead), "EB6834"],
    ["Tỷ số còn sống/tử vong", u.ratio, "8795A6"],
    ["Tỷ lệ kết nối điều trị", u.artPct, "173D66"],
    ["Tỷ lệ nhiễm HIV/100.000 dân", u.rate, "6250D6"],
    ["Số xã/phường", w(u.ncomm), "8795A6"],
    ["Số bản ghi trùng đã gộp", w(u.dup), "8795A6"],
  ].forEach(([b, T, f], m) => {
    const x = 0.5 + (m % 4) * 3.1;
    const k = 1.4 + Math.floor(m / 4) * 2.4;
    g.addShape(r.ShapeType.rect, { x, y: k, w: 2.95, h: 2, fill: { color: "FFFFFF" }, line: { color: "DDE3EA" } });
    g.addShape(r.ShapeType.rect, { x, y: k, w: 0.12, h: 2, fill: { color: f }, line: { color: f } });
    g.addText(b, { x: x + 0.3, y: k + 0.25, w: 2.55, h: 0.5, fontFace: l, fontSize: 14, color: "46556A" });
    g.addText(T, { x: x + 0.3, y: k + 0.8, w: 2.55, h: 0.9, fontFace: l, fontSize: 32, bold: !0, color: "1B2733" });
  });
  g.addText(chartExportText([`Tính tại ${input.lifeCutoff}`, input.kpiNotes].filter(Boolean).join(" · ")),
    { x: 0.5, y: 6.45, w: 12.3, h: 0.4, fontFace: l, fontSize: 10, color: "6B7889" });
  if (input.map) {
    addPptChartSlide(r, {
      title: "Bản đồ chỉ số HIV theo xã/phường — " + input.map.metric,
      footer: h,
      image: { data: "data:image/png;base64," + input.map.png, ratio: input.map.ratio },
    });
  }
  const chartSpecs = [];
  for (const slide of input.slides) {
    addPptChartSlide(r, { title: slide.title, warn: slide.warn ?? undefined, footer: h, spec: slide.spec });
    chartSpecs.push(slide.spec);
  }
  return writeChartPptx(r, JSZip, chartSpecs);
}

const METAS = [
  { fullLabel: "Tuyến tỉnh · Tỉnh Thử", shortLabel: "Tỉnh" },
  { fullLabel: "Tuyến xã · Phường <Một> & 'Hai'", shortLabel: "Xã" },
  { fullLabel: "Trung ương", shortLabel: "TW" },
];
const FILTERS = [
  [],
  [["Giới tính", "Nam"], ["Kỳ báo cáo", "2024–2026, tháng 1–11"]],
  [["Xã/Phường", "Phường A, Phường <B> & 'C'"], ["Nhóm tuổi", "15–24"]],
];

function caseInput(slides, seed) {
  const meta = METAS[seed % METAS.length];
  const kpi = {
    total: 1000 * seed + 17, alive: 900 * seed, dead: seed ? 100 * seed + 17 : 0,
    ratio: seed ? (900 * seed / (100 * seed + 17)).toFixed(2).replace(".", ",") : "–",
    artPct: seed % 4 === 3 ? "—" : (40 + seed % 7) + ",5%",
    rate: seed % 5 === 4 ? "—" : (12.345 * seed).toFixed(1).replace(".", ","),
    ncomm: 3 * seed, dup: seed % 2 ? 0 : 7 * seed + 1001,
  };
  const png = seed % 3 === 1 ? null : fakePng(seed);
  return {
    meta,
    filters: FILTERS[seed % FILTERS.length],
    lifeCutoff: "30/11/2026",
    cutoff: seed % 4 === 2 ? "—" : "30/11/2026",
    version: "2.0.0",
    today: "13/12/2026",
    kpi,
    kpiNotes: seed % 2 ? "3 ca tử vong không rõ ngày – chưa tính vào còn sống/tử vong · 2 hồ sơ thiếu/sai ngày XNKĐ" : "",
    map: png ? { metric: ["Còn sống", "Tỷ lệ điều trị ARV trên người còn sống"][seed % 2], png: png.toString("base64"), ratio: [0.692, 0.62, 1.3][seed % 3] } : null,
    slides,
  };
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
  const epi = JSON.parse(fs.readFileSync(epiPath, "utf8"), (_, v) =>
    v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === 1 && typeof v.$number === "string" ? Number(v.$number) : v);
  const app = loadLegacyApp();
  const cases = [];
  let seed = 0;
  for (const [i, file] of epi.files.entries()) {
    for (const [k, run] of file[1].entries()) {
      if (k % 4) continue;
      cases.push({ name: `file${i}-run${k}`, input: caseInput(run.charts.slides, seed++) });
    }
  }
  for (const [i, table] of epi.tables.entries()) {
    if (i % 3) continue;
    cases.push({ name: `table${i}-run1`, input: caseInput(table[1][1].charts.slides, seed++) });
  }
  // Slide biểu đồ dựng tay: nhãn dữ liệu riêng, trục phụ, tròn, vành khuyên, đường, không số liệu.
  const bar = (extra) => ({ id: "x", type: "bar", title: "", note: "", yTitle: "", y2Title: "", labels: ["A", "B"], series: [{ name: "Số ca", color: "#2a78d6", data: [1, 2] }], ...extra });
  cases.push({ name: "manual", input: caseInput([
    { title: "Nhãn riêng • Tính tại 30/11/2026", warn: "Cảnh báo <số> & 'tham chiếu'", spec: bar({ series: [{ name: "A", color: "#123456", data: [3, null], labels: ["3 (50,0%)", ""] }] }) },
    { title: "Trục phụ", warn: null, spec: bar({ type: "combo", yTitle: "Số ca", y2Title: "Tỷ lệ (%)", series: [
      { name: "Ca", color: "#2a78d6", data: [5, 7] }, { name: "Tỷ lệ", color: "#eb6834", data: [12.5, 40], y2: true, line: true }] }) },
    { title: "Trục phụ không đường", warn: null, spec: bar({ series: [{ name: "Ca", color: "#2a78d6", data: [5, 7] }, { name: "Tỷ lệ", color: "#eb6834", data: [12.5, 99], y2: true }] }) },
    { title: "Tròn", warn: null, spec: bar({ type: "pie", series: [{ name: "Phần", colors: ["#2a78d6", "#1baf7a"], data: [3, 4] }] }) },
    { title: "Vành khuyên", warn: null, spec: bar({ type: "doughnut", series: [{ name: "Phần", colors: ["#2a78d6", "#1baf7a"], data: [3, 4] }] }) },
    { title: "Đường", warn: null, spec: bar({ type: "line", labels: Array.from({ length: 14 }, (_, i) => "T" + (i + 1)), series: [{ name: "Ca", color: "#2a78d6", data: Array.from({ length: 14 }, (_, i) => i * 3) }] }) },
    { title: "Không số liệu", warn: null, spec: bar({ note: "Không có ca", labels: [], series: [] }) },
    { title: "Rất dài ".repeat(12), warn: null, spec: bar({ type: "stack", series: [{ name: "A", color: "#2a78d6", data: [1, 2] }, { name: "B", color: "zz", data: [3, 4] }] }) },
  ], 5) });

  for (const c of cases) {
    // PptxGenJS đánh số biểu đồ bằng bộ đếm chung của thư viện: mỗi tệp dùng một bản nạp mới, như lần xuất đầu tiên.
    const { PptxGenJS, JSZip } = loadPptx();
    const bytes = await slideshow(app, PptxGenJS, JSZip, c.input);
    c.parts = unzip(bytes);
  }
  fs.mkdirSync(args.out, { recursive: true });
  const file = path.join(args.out, "pptx.oracle.json");
  const enc = (_, v) => typeof v === "number" && (!Number.isFinite(v) || Object.is(v, -0)) ? { $number: Object.is(v, -0) ? "-0" : String(v) } : v;
  fs.writeFileSync(file, JSON.stringify({ format: ORACLE_FORMAT, timezone: process.env.TZ, pptxgenjs: "4.0.1", now: FIXED_NOW, cases }, enc));
  console.log(`Đã ghi ${file}: ${cases.length} tệp.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
