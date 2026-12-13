"use strict";

// Oracle hai tệp xuất của tab Phân tích HMED (bước H5): Tong_hop_HMED_yyyymmdd.xlsx (exportExcel) và
// Trinh_chieu_HMED_yyyymmdd.pptx (exportPpt) của legacy/src/modules/hmed/hmed.js. Chạy:
//   - buildExcelSheetsData của hmed.js (hàm ngày excelDateCell, aoaToSheetVi lấy từ HEADDateVi của legacy/src/app.js như khi
//     chạy trong ứng dụng), SheetJS 0.18.5 bản vendor, autoCols và embedPngsIntoXlsx (JSZip 3.10.1 trong pptxgen.js);
//   - phần dựng slide của exportPpt với PptxGenJS 4.0.1 bản vendor.
// Phần giao diện của exportExcel, exportPpt chép nguyên văn, trạng thái giao diện thay bằng đầu vào: bộ lọc
// (getFilterSummaryRows), tệp nguồn và gộp trùng (rawMeta), phiên bản và tuyến, chế độ biểu đồ xu hướng, dòng trạng thái bản
// đồ, ảnh biểu đồ (PNG nhỏ dựng sẵn; captureChartPng, captureMapPng). Báo cáo lấy từ oracle/out/hmed.oracle.json. Đồng hồ cố
// định theo từng ca. Ghi nội dung từng phần của hai tệp để HEAD 2.0 so khớp.
//
//   node oracle/hmed-export-probes.cjs [--out <thư mục>]   (cần chạy oracle/hmed-probes.cjs trước)
process.env.TZ = "Asia/Ho_Chi_Minh";

const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const vm = require("node:vm");
const { loadLegacyApp, LEGACY } = require("./lib/legacy-app.cjs");

const ORACLE_FORMAT = 1;
const XLSX_PATH = path.join(LEGACY, "src", "vendor", "xlsx.js");

function freshXlsx() {
  delete require.cache[require.resolve(XLSX_PATH)];
  return require(XLSX_PATH);
}

// Ngữ cảnh có đồng hồ cố định tại `now` (mili giây UTC) khi gọi Date không tham số.
function fixedDate(now) {
  return class FixedDate extends Date {
    constructor(...args) {
      if (args.length) super(...args);
      else super(now);
    }
    static now() {
      return now;
    }
  };
}

// hmed.js với HEADDateVi của ứng dụng (như khi chạy trong HEAD 1.0); phiên bản, bản dựng thay vào chỗ giữ như
// applyModulePlaceholders của legacy/scripts/build.mjs.
function loadHmed(now, dateVi, version, variant) {
  const window = { HEADDateVi: dateVi };
  const sandbox = { window, Date: fixedDate(now), Intl, console };
  vm.createContext(sandbox);
  for (const rel of ["linkage/engine.js", "hmed/hmed.js"]) {
    const src = fs
      .readFileSync(path.join(LEGACY, "src", "modules", rel), "utf8")
      .replace(/\r\n/g, "\n")
      .replaceAll("__VARIANT__", variant)
      .replaceAll("__VERSION__", version);
    vm.runInContext(src, sandbox, { filename: "legacy/src/modules/" + rel });
  }
  return window.HEADHmed;
}

// PptxGenJS và JSZip của nó trong một ngữ cảnh riêng, đồng hồ cố định.
function loadPptx(now) {
  const ctx = { console, setTimeout, clearTimeout, setImmediate, Uint8Array, ArrayBuffer, Promise, TextEncoder, TextDecoder, Date: fixedDate(now) };
  ctx.window = ctx;
  ctx.self = ctx;
  ctx.document = undefined;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(LEGACY, "src", "vendor", "pptxgen.js"), "utf8"), ctx);
  return { PptxGenJS: ctx.PptxGenJS, JSZip: ctx.JSZip };
}

// Phần của gói zip theo thứ tự thư mục trung tâm; ảnh ghi base64, còn lại UTF-8.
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
    if (/\.(png|jpe?g)$/.test(name)) parts.push({ path: name, base64: data.toString("base64") });
    else parts.push({ path: name, content: data.toString("utf8") });
    off += 46 + nameLen + extraLen + commentLen;
  }
  return parts;
}

// Ảnh PNG nhỏ (w×h điểm ảnh) thay ảnh biểu đồ.
function fakePng(seed, w, h) {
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
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const rows = [];
  for (let y = 0; y < h; y++) {
    rows.push(0);
    for (let x = 0; x < w; x++) rows.push((seed * 29 + x) & 255, (y * 60) & 255, (seed + x * y) & 255);
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(Buffer.from(rows))), chunk("IEND", Buffer.alloc(0))]);
}

// Hàm định dạng của hmed.js (phần đầu tệp), dùng cho các câu chữ của giao diện được chép dưới đây.
const nfInt = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });
const fmtInt = (v) => (v == null || !Number.isFinite(v) ? "–" : nfInt.format(Math.round(v)));
const fmtPct = (num, den, digits = 1) => {
  if (!den || !Number.isFinite(num) || !Number.isFinite(den)) return "–";
  return ((num / den) * 100).toFixed(digits).replace(".", ",") + "%";
};
const fmtRate = (rate, digits = 1) =>
  rate == null || !Number.isFinite(rate) ? "–" : (rate * 100).toFixed(digits).replace(".", ",") + "%";

// autoCols (hmed.js), nguyên văn.
function autoCols(aoa) {
  const widths = [];
  for (const row of aoa) {
    if (!Array.isArray(row)) continue;
    row.forEach((cell, ci) => {
      const len =
        cell && typeof cell === "object" && cell.t === "d"
          ? (cell.z && cell.z.includes("hh") ? 18 : 12) + 2
          : String(cell ?? "").length + 2;
      widths[ci] = Math.min(48, Math.max(widths[ci] || 10, len));
    });
  }
  return widths.map((wch) => ({ wch }));
}

// embedPngsIntoXlsx (hmed.js), nguyên văn trừ JSZip lấy từ tham số.
async function embedPngsIntoXlsx(JSZip, xlsxBytes, sheetDrawings) {
  if (!JSZip || !sheetDrawings.length) return xlsxBytes;

  const xmlHeader = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const officeRel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const packageRel = "http://schemas.openxmlformats.org/package/2006/relationships";
  const drawingNs = "http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing";
  const mainNs = "http://schemas.openxmlformats.org/drawingml/2006/main";
  const drawingType = "application/vnd.openxmlformats-officedocument.drawing+xml";

  const zip = await JSZip.loadAsync(xlsxBytes);
  const overrides = [];
  let imgCounter = 0;

  for (let dIdx = 0; dIdx < sheetDrawings.length; dIdx++) {
    const { sheetNumber, startCol, images } = sheetDrawings[dIdx];
    if (!images.length) continue;
    const drawingId = dIdx + 1;
    const sheetFile = `sheet${sheetNumber}.xml`;
    const sheetPath = `xl/worksheets/${sheetFile}`;
    const drawingFile = `drawing${drawingId}.xml`;

    const sheetSource = await zip.file(sheetPath)?.async("string");
    if (!sheetSource) continue;
    zip.file(sheetPath, sheetSource.replace("</worksheet>", `<drawing xmlns:r="${officeRel}" r:id="rId1"/></worksheet>`));
    zip.file(
      `xl/worksheets/_rels/${sheetFile}.rels`,
      xmlHeader + `<Relationships xmlns="${packageRel}"><Relationship Id="rId1" Type="${officeRel}/drawing" Target="../drawings/${drawingFile}"/></Relationships>`,
    );

    const rels = [];
    const anchors = [];
    let rowOffset = 1;
    for (let i = 0; i < images.length; i++) {
      imgCounter++;
      const rId = `rId${i + 1}`;
      const mediaName = `image${imgCounter}.png`;
      const img = images[i];
      const pxW = 760;
      const pxH = Math.round(pxW * img.ratio);
      zip.file(`xl/media/${mediaName}`, img.bytes);
      rels.push(`<Relationship Id="${rId}" Type="${officeRel}/image" Target="../media/${mediaName}"/>`);
      anchors.push(
        `<xdr:oneCellAnchor><xdr:from><xdr:col>${startCol}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${rowOffset}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>` +
          `<xdr:ext cx="${pxW * 9525}" cy="${pxH * 9525}"/>` +
          `<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${i + 2}" name="Chart ${imgCounter}"/><xdr:cNvPicPr/></xdr:nvPicPr>` +
          `<xdr:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>` +
          `<xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic>` +
          `<xdr:clientData/></xdr:oneCellAnchor>`,
      );
      rowOffset += Math.ceil(pxH / 20) + 3;
    }

    zip.file(
      `xl/drawings/${drawingFile}`,
      xmlHeader + `<xdr:wsDr xmlns:xdr="${drawingNs}" xmlns:a="${mainNs}" xmlns:r="${officeRel}">${anchors.join("")}</xdr:wsDr>`,
    );
    zip.file(
      `xl/drawings/_rels/${drawingFile}.rels`,
      xmlHeader + `<Relationships xmlns="${packageRel}">${rels.join("")}</Relationships>`,
    );
    overrides.push(`<Override PartName="/xl/drawings/${drawingFile}" ContentType="${drawingType}"/>`);
  }

  if (imgCounter > 0) {
    const typesPath = "[Content_Types].xml";
    const typesXml = await zip.file(typesPath).async("string");
    const pngDefault = typesXml.includes('Extension="png"') ? "" : '<Default Extension="png" ContentType="image/png"/>';
    zip.file(typesPath, typesXml.replace("</Types>", pngDefault + overrides.join("") + "</Types>"));
  }

  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

// Ảnh của đầu vào thành đối tượng như captureChartPng: { dataUrl, bytes, ratio }.
function image(input, key) {
  const im = input.images[key];
  if (!im) return null;
  const bytes = Uint8Array.from(Buffer.from(im.png, "base64"));
  return { dataUrl: "data:image/png;base64," + im.png, bytes, ratio: im.ratio };
}

// exportExcel: phần dựng sổ.
async function excel(hmed, XLSX, JSZip, input) {
  const report = input.report;
  const ns = { version: input.version, variant: input.variant };
  const rawMeta = input.meta;
  const wb = XLSX.utils.book_new();
  const sheets = hmed.buildExcelSheetsData(report, {
    filterSummary: input.filterRows,
    sources: rawMeta.files || [],
    dedupSummary: {
      mergedPatientsCount: rawMeta.mergedPatientsCount || 0,
      transferMergedCount: rawMeta.transferMergedCount || 0,
      transferMergedByKey: rawMeta.transferMergedByKey || null,
      suspectedDuplicates: rawMeta.suspectedDuplicates || 0,
      suspectedByReason: rawMeta.suspectedByReason || null,
    },
  });
  void ns;
  const mapPng = image(input, "map");
  const sheetDrawings = [];
  sheets.forEach((s, idx) => {
    const ws = input.aoaToSheetVi(XLSX, s.aoa);
    ws["!cols"] = autoCols(s.aoa.slice(1));
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
    const imgs = [];
    for (const ck of s.chartKeys || []) {
      const im = ck === "map" ? mapPng : image(input, ck);
      if (im) imgs.push(im);
    }
    if (imgs.length) {
      const maxCols = s.aoa.reduce((m, r) => Math.max(m, Array.isArray(r) ? r.length : 0), 3);
      sheetDrawings.push({ sheetNumber: idx + 1, startCol: maxCols + 1, images: imgs });
    }
  });
  const rawBytes = new Uint8Array(XLSX.write(wb, { bookType: "xlsx", type: "array", compression: true }));
  return embedPngsIntoXlsx(JSZip, rawBytes, sheetDrawings);
}

// Dòng phụ của các biểu đồ (renderCharts) và dòng trạng thái bản đồ (renderMapSection), chép nguyên văn.
function subtitles(report, input) {
  const fmtIsoVi = (iso) => {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "–";
    const [y, m, d] = iso.split("-");
    return `${d}/${m}/${y}`;
  };
  const { byFacility, trend, pyramid, overdue } = report;
  const trendMode = input.trendMode;
  const maxFac = 15;
  const facCount = byFacility.length > maxFac ? maxFac + 1 : byFacility.length;
  return {
    hmedTrendSub:
      trendMode === "year"
        ? `Số BN bắt đầu ARV theo năm (≤ ${fmtIsoVi(report.cutoffDate)}).`
        : `Số BN bắt đầu ARV theo quý${trend.byQuarter.length > 20 ? " (20 quý gần nhất)" : ""} (≤ ${fmtIsoVi(report.cutoffDate)}).`,
    hmedFacilitySub: `Hiển thị ${facCount} nhóm trên tổng ${byFacility.length} cơ sở điều trị.`,
    hmedPyramidSub:
      `BN đang quản lý: ${fmtInt(pyramid.totalManaged)} (Nam: ${fmtInt(pyramid.male.reduce((a, b) => a + b, 0))} · Nữ: ${fmtInt(pyramid.female.reduce((a, b) => a + b, 0))}` +
      (pyramid.unknownAge || pyramid.unknownSex ? ` · Thiếu tuổi/giới: ${fmtInt(pyramid.unknownAge + pyramid.unknownSex)}` : "") +
      ").",
    hmedOverdueSub:
      `Tổng quá hạn: ${fmtInt(overdue.totalOverdue)} BN (Đúng hẹn/chưa đến hạn: ${fmtInt(overdue.onTime)} · Thiếu ngày hẹn: ${fmtInt(overdue.noAppt)}).`,
    hmedMapStatus: input.mapStatus,
  };
}

// exportPpt: phần dựng slide, nguyên văn trừ các chỗ đọc giao diện.
async function slides(hmed, PptxGenJS, input) {
  const report = input.report;
  const ns = { version: input.version, variant: input.variant };
  const rawMeta = input.meta;
  const subs = subtitles(report, input);
  const $ = (id) => (id in subs ? { textContent: subs[id] } : null);
  const fmtIsoVi = input.fmtIsoVi;
  const buildPptSourceLine = hmed.buildPptSourceLine;
  const getFilterSummaryRows = () => input.filterRows;

  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.title = "Phân tích điều trị HMED";
  const { kpi, cutoffDate, quality, insights } = report;
  const tierMeta = input.tierMeta;
  const tierLabel = tierMeta?.fullLabel || ns.variant;
  const filterTxt = getFilterSummaryRows().map(([k, v]) => `${k}: ${v}`).join(" · ") || "Toàn bộ dữ liệu HMED";
  const footer = `Nguồn: HMED · HEAD v${ns.version} (${tierLabel}) · Ngày chốt ${fmtIsoVi(cutoffDate)}`;

  // Slide 1: Cover
  const sCover = pptx.addSlide();
  sCover.background = { color: "0F2A4A" };
  sCover.addText("PHÂN TÍCH ĐIỀU TRỊ ARV — HMED", {
    x: 0.7, y: 1.8, w: 11.9, h: 1.0, fontFace: "Arial", fontSize: 32, bold: true, color: "FFFFFF",
  });
  sCover.addText(`Ngày chốt số liệu: ${fmtIsoVi(cutoffDate)} · Tổng số hồ sơ: ${fmtInt(kpi.total)} BN`, {
    x: 0.7, y: 3.0, w: 11.9, h: 0.6, fontFace: "Arial", fontSize: 18, color: "B7D3F6",
  });
  sCover.addText(`Phạm vi lọc: ${filterTxt}`, {
    x: 0.7, y: 3.8, w: 11.9, h: 0.9, fontFace: "Arial", fontSize: 13, color: "DDE6F0",
  });
  sCover.addText(
    buildPptSourceLine({
      sources: rawMeta.files || [],
      dedupSummary: {
        mergedPatientsCount: rawMeta.mergedPatientsCount || 0,
        transferMergedCount: rawMeta.transferMergedCount || 0,
        transferMergedByKey: rawMeta.transferMergedByKey || null,
        suspectedDuplicates: rawMeta.suspectedDuplicates || 0,
        suspectedByReason: rawMeta.suspectedByReason || null,
      },
    }),
    { x: 0.7, y: 4.85, w: 11.9, h: 1.1, fontFace: "Arial", fontSize: 11.5, color: "B7D3F6" },
  );
  sCover.addText(`HEAD v${ns.version} (${tierLabel}) · Chỉ số tổng hợp, không định danh`, {
    x: 0.7, y: 6.6, w: 11.9, h: 0.4, fontFace: "Arial", fontSize: 11, color: "9BB3CC",
  });

  // Slide 2: 10 KPIs
  const sKpi = pptx.addSlide();
  sKpi.background = { color: "FFFFFF" };
  sKpi.addText("Tổng quan chỉ số điều trị HMED", {
    x: 0.5, y: 0.3, w: 12.3, h: 0.5, fontFace: "Arial", fontSize: 22, bold: true, color: "0F2A4A",
  });
  sKpi.addText(`Ngày chốt ${fmtIsoVi(cutoffDate)} · ${filterTxt}`, {
    x: 0.5, y: 0.8, w: 12.3, h: 0.35, fontFace: "Arial", fontSize: 11, color: "46556A",
  });
  const kpiItems = [
    ["Tổng BN", fmtInt(kpi.total), "173D66"],
    ["Đang điều trị (tại chỗ)", fmtInt(kpi.active), "1BAF7A"],
    ["Chuyển đến (đang ĐT)", fmtInt(kpi.transferredIn), "2A78D6"],
    ["Chuyển đi", fmtInt(kpi.transferredOut), "EDA100"],
    ["Bỏ trị / Mất dấu", fmtInt(kpi.lost), "EB6834"],
    ["Thiếu ngày khám", fmtInt(kpi.missingVisit), "6250D6"],
    ["Tử vong", fmtInt(kpi.deaths), "E34948"],
    ["Chưa có đợt ĐT", fmtInt(kpi.noEpisode), "8795A6"],
    ["Mới điều trị trong kỳ", fmtInt(kpi.newInPeriod), "2A78D6"],
    ["% XN TLVR (12 tháng)", fmtRate(kpi.vl12mPct), "2A78D6"],
    ["% ức chế TLVR", fmtRate(kpi.vlSuppressedPct), "008300"],
  ];
  kpiItems.forEach(([lbl, val, col], idx) => {
    const colIdx = idx % 6;
    const rowIdx = Math.floor(idx / 6);
    const x = 0.5 + colIdx * 2.08;
    const y = 1.5 + rowIdx * 2.4;
    sKpi.addShape(pptx.ShapeType.rect, { x, y, w: 1.94, h: 2.05, fill: { color: "F6F8FB" }, line: { color: "DDE3EA" } });
    sKpi.addShape(pptx.ShapeType.rect, { x, y, w: 1.94, h: 0.08, fill: { color: col } });
    sKpi.addText(lbl, { x: x + 0.1, y: y + 0.22, w: 1.74, h: 0.55, fontFace: "Arial", fontSize: 10.5, bold: true, color: "46556A" });
    sKpi.addText(val, { x: x + 0.1, y: y + 0.9, w: 1.74, h: 0.7, fontFace: "Arial", fontSize: 22, bold: true, color: "0F2A4A" });
  });
  sKpi.addText(footer, { x: 0.5, y: 7.1, w: 12.3, h: 0.3, fontFace: "Arial", fontSize: 9, color: "6B7889" });

  // Chart slides
  const mapPng = image(input, "map");
  const chartDefs = [
    ["trend", "Xu hướng bệnh nhân mới bắt đầu ARV", $("hmedTrendSub")?.textContent || ""],
    ["status", "Cơ cấu 7 trạng thái điều trị", "Phân nhóm loại trừ lẫn nhau (tổng 7 nhóm = Tổng BN)"],
    ["facility", "Trạng thái điều trị theo cơ sở (OPC)", $("hmedFacilitySub")?.textContent || ""],
    ["pyramid", "Tháp tuổi – giới BN đang quản lý", $("hmedPyramidSub")?.textContent || ""],
    ["risk", "Phân bố theo nhóm đối tượng", "Chuẩn hóa theo 16 nhóm đối tượng"],
    ["retention", "Giữ chân điều trị 6 / 12 / 24 tháng theo cohort", "Nhóm Bệnh nhân mới đủ thời gian quan sát tính đến ngày chốt"],
    ["overdue", "Quá hạn tái khám theo khoảng ngày", $("hmedOverdueSub")?.textContent || ""],
    ["vl", "Xét nghiệm tải lượng vi rút (TLVR) theo năm", "Số có XN, ức chế (<1.000) và không phát hiện"],
    ["tb", "Sàng lọc và điều trị lao", "Bằng chứng sàng lọc lao và điều trị lao"],
    ...(report.ltbi.hasData ? [["ltbi", "Điều trị lao tiềm ẩn (TPT)", "Số BN điều trị và hoàn thành lao tiềm ẩn"]] : []),
    ["province", "Phân bố BN đang điều trị theo tỉnh thường trú", `Trong tỉnh: ${fmtInt(report.jurisdiction.inProvince)} · Ngoại tỉnh: ${fmtInt(report.jurisdiction.outProvince)}`],
    ["map", "Bản đồ xã/phường BN đang điều trị (HMED)", $("hmedMapStatus")?.textContent || ""],
  ];

  let slideCount = 2;
  for (const [key, title, sub] of chartDefs) {
    const img = key === "map" ? mapPng : image(input, key);
    if (!img) continue;
    slideCount++;
    const s = pptx.addSlide();
    s.background = { color: "FFFFFF" };
    s.addText(title, { x: 0.45, y: 0.25, w: 12.4, h: 0.48, fontFace: "Arial", fontSize: 20, bold: true, color: "0F2A4A" });
    s.addText(sub, { x: 0.45, y: 0.74, w: 12.4, h: 0.35, fontFace: "Arial", fontSize: 11.5, color: "46556A" });
    const maxW = 12.3;
    const maxH = 5.65;
    let w = maxW;
    let h = w * img.ratio;
    if (h > maxH) {
      h = maxH;
      w = h / img.ratio;
    }
    s.addImage({ data: img.dataUrl, x: 0.5 + (maxW - w) / 2, y: 1.22, w, h });
    s.addText(`${footer} · Trang ${slideCount}`, { x: 0.45, y: 7.1, w: 12.4, h: 0.3, fontFace: "Arial", fontSize: 9, color: "6B7889" });
  }

  // Final slide: Quality & Key Insights
  slideCount++;
  const sEnd = pptx.addSlide();
  sEnd.background = { color: "FFFFFF" };
  sEnd.addText("Chất lượng dữ liệu & Nhận định rà soát HMED", {
    x: 0.45, y: 0.25, w: 12.4, h: 0.48, fontFace: "Arial", fontSize: 20, bold: true, color: "0F2A4A",
  });
  const qRows = [
    ["Tiêu chí chất lượng", "Số HS", "Tỷ lệ"],
    ["Thiếu năm sinh", fmtInt(quality.missingBirthYear), fmtPct(quality.missingBirthYear, quality.total)],
    ["Thiếu ĐC thường trú", fmtInt(quality.missingPermanentAddress), fmtPct(quality.missingPermanentAddress, quality.total)],
    ["Thiếu ĐC tạm trú", fmtInt(quality.missingCurrentAddress), fmtPct(quality.missingCurrentAddress, quality.total)],
    ["Thiếu nhóm đối tượng", fmtInt(quality.missingRisk), fmtPct(quality.missingRisk, quality.total)],
    ["Ngày hẹn < Ngày khám", fmtInt(quality.appointmentBeforeVisit), fmtPct(quality.appointmentBeforeVisit, quality.total)],
    ["Ngày KT thiếu lý do", fmtInt(quality.endDateNoReason), fmtPct(quality.endDateNoReason, quality.total)],
    ["CMND 9 số cần đổi CCCD", fmtInt(quality.cmnd9), fmtPct(quality.cmnd9, quality.total)],
    ["CCCD sai cấu trúc", fmtInt(quality.cccdInvalidTotal), fmtPct(quality.cccdInvalidTotal, quality.total)],
  ];
  sEnd.addTable(qRows, {
    x: 0.45, y: 0.95, w: 5.5, fontSize: 10.5, fontFace: "Arial",
    border: { pt: 0.5, color: "DDE3EA" },
    fill: { color: "FFFFFF" },
    color: "1B2733",
  });
  const insText = insights
    .slice(0, 4)
    .map((it) => `• ${it.title}\n  Dữ kiện: ${it.fact}\n  Câu hỏi: ${it.question}`)
    .join("\n\n");
  sEnd.addText(insText, {
    x: 6.2, y: 0.95, w: 6.65, h: 5.85, fontFace: "Arial", fontSize: 10, color: "1B2733", valign: "top",
  });
  sEnd.addText(`${footer} · Trang ${slideCount}`, { x: 0.45, y: 7.1, w: 12.4, h: 0.3, fontFace: "Arial", fontSize: 9, color: "6B7889" });

  const bytes = await pptx.write({ outputType: "uint8array" });
  return { bytes, slideCount };
}

const KEYS = ["trend", "status", "facility", "pyramid", "risk", "retention", "overdue", "vl", "tb", "ltbi", "province", "map"];
const LABELS = { facilities: "Cơ sở", provinces: "Tỉnh thường trú", communes: "Xã thường trú", sexes: "Giới tính", ages: "Nhóm tuổi", risks: "Đối tượng" };
const TIERS = [
  { variant: "Tuyến tỉnh", tierMeta: { fullLabel: "Tuyến tỉnh · Tỉnh Bình Dương" } },
  { variant: "Tuyến xã", tierMeta: { fullLabel: "Tuyến xã · Phường <Một> & 'Hai'" } },
  { variant: "Trung ương", tierMeta: null },
];

// getFilterSummaryRows: tên mục chọn theo thứ tự lựa chọn (ở đây theo thứ tự của bộ lọc), quá ba mục thì rút gọn.
function filterRows(set, items) {
  const commune = new Map(items.map((r) => [r.communeKey, r.permCommDisplay]));
  const rows = [];
  for (const key of Object.keys(LABELS)) {
    const values = set[key];
    if (!values || !values.length) continue;
    const names = key === "communes" ? values.map((v) => commune.get(v) || v) : values;
    rows.push([LABELS[key], names.length <= 3 ? names.join(", ") : `${names.slice(0, 2).join(", ")} (+${names.length - 2})`]);
  }
  const iso = (s) => s.split("-").reverse().join("/");
  if (set.arvFrom || set.arvTo) rows.push(["Bắt đầu ARV", `${set.arvFrom ? iso(set.arvFrom) : "…"} – ${set.arvTo ? iso(set.arvTo) : "…"}`]);
  return rows;
}

function caseInput(scenario, run, entry, seed) {
  const tier = TIERS[seed % TIERS.length];
  const images = {};
  KEYS.forEach((key, i) => {
    // Lần lượt thiếu một vài ảnh (biểu đồ chưa vẽ, bản đồ không có ranh giới), tỷ lệ cao/rộng khác nhau.
    if ((seed + i) % 7 === 3) return;
    const ratio = [0.5, 0.62, 0.692, 0.75, 1.1][(seed + i) % 5];
    images[key] = { png: fakePng(seed * 13 + i, 4 + (i % 3), 3 + (seed % 2)).toString("base64"), ratio };
  });
  const mapStatus = [
    "Đang hiển thị Bình Dương: đã ghép 1.234 BN đang quản lý vào 45/91 xã/phường (12 BN chưa khớp tên xã trên bản đồ) · Tổng đang quản lý toàn bộ lọc: 1.300 BN.",
    "Không tìm thấy ranh giới bản đồ cho tỉnh đã chọn.",
    "Không có bệnh nhân đang quản lý có địa chỉ thường trú để vẽ bản đồ.",
  ][seed % 3];
  return {
    scenario: scenario.name,
    filter: entry.filter.name,
    report: entry.report,
    meta: scenario.merged.meta,
    filterRows: filterRows(entry.filter, run.prepared.items),
    version: seed % 2 ? "2.0.0" : "2.1.0-beta.3",
    variant: tier.variant,
    tierMeta: tier.tierMeta,
    trendMode: seed % 4 === 1 ? "year" : "quarter",
    mapStatus,
    images,
    // 13/12/2026 10:20:30,456 giờ Việt Nam, mỗi ca lùi một ngày và thêm 37 phút.
    now: Date.UTC(2026, 11, 13, 3, 20, 30, 456) - seed * (86400000 - 37 * 60000),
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
  const hmedPath = path.join(args.out, "hmed.oracle.json");
  if (!fs.existsSync(hmedPath)) throw new Error("Chưa có " + hmedPath + ": chạy oracle/hmed-probes.cjs trước.");
  const oracle = JSON.parse(fs.readFileSync(hmedPath, "utf8"));
  const app = loadLegacyApp();
  const dateVi = app.dateVi;

  // Mỗi kịch bản: lượt ngày chốt mặc định với năm bộ lọc (toàn bộ, nữ, ARV 2020–2023, kết hợp, không khớp); các lượt khác
  // chỉ bộ lọc toàn bộ.
  const picked = [];
  for (const scenario of oracle.scenarios) {
    scenario.runs.forEach((run, r) => {
      const which = r === 0 ? [0, 7, 13, 16, 17] : [0];
      for (const k of which) if (run.reports[k]) picked.push([scenario, run, run.reports[k]]);
    });
  }

  const cases = [];
  for (const [seed, [scenario, run, entry]] of picked.entries()) {
    const input = caseInput(scenario, run, entry, seed);
    const hmed = loadHmed(input.now, dateVi, input.version, input.variant);
    const XLSX = freshXlsx();
    const { PptxGenJS, JSZip } = loadPptx(input.now);
    const run1 = { ...input, aoaToSheetVi: dateVi.aoaToSheetVi, fmtIsoVi: (iso) => dateVi.fmtDateVi(iso, "–") };
    // Ô "Thời điểm xuất" dùng new Date() của hmed.js (đồng hồ cố định); HEADDateVi chép lại thành ô ngày địa phương.
    const xlsx = await excel(hmed, XLSX, JSZip, run1);
    const deck = await slides(hmed, loadPptx(input.now).PptxGenJS, run1);
    const { report, meta, ...rest } = input;
    cases.push({
      name: `${input.scenario} · ${run.cutoff} · ${input.filter}`,
      input: { ...rest, scenarioIndex: oracle.scenarios.indexOf(scenario), runIndex: scenario.runs.indexOf(run), reportIndex: run.reports.indexOf(entry) },
      xlsx: unzip(xlsx),
      pptx: unzip(deck.bytes),
      slideCount: deck.slideCount,
    });
  }
  fs.mkdirSync(args.out, { recursive: true });
  const file = path.join(args.out, "hmed-export.oracle.json");
  fs.writeFileSync(file, JSON.stringify({ format: ORACLE_FORMAT, timezone: process.env.TZ, pptxgenjs: "4.0.1", sheetjs: "0.18.5", cases }));
  console.log(`Đã ghi ${file}: ${cases.length} ca.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
