(() => {
  "use strict";

  const XML_NS_W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const XML_NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const XML_NS_CT = "http://schemas.openxmlformats.org/package/2006/content-types";
  const XML_NS_RELS = "http://schemas.openxmlformats.org/package/2006/relationships";
  const XML_REL_DOC = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument";
  const XML_REL_STYLES = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles";
  const XML_REL_HEADER = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/header";
  const XML_REL_CORE = "http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties";
  const XML_NS_CP = "http://schemas.openxmlformats.org/package/2006/metadata/core-properties";
  const XML_NS_DC = "http://purl.org/dc/elements/1.1/";
  const XML_NS_DCTERMS = "http://purl.org/dc/terms/";
  const XML_NS_XSI = "http://www.w3.org/2001/XMLSchema-instance";
  const XML_NS_WP = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
  const XML_NS_A = "http://schemas.openxmlformats.org/drawingml/2006/main";
  const XML_NS_C = "http://schemas.openxmlformats.org/drawingml/2006/chart";
  const XML_NS_XDR = "http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing";
  const XML_REL_CHART = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart";
  const XML_REL_PACKAGE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/package";
  const XML_REL_DRAWING = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing";
  const XML_CT_CHART = "application/vnd.openxmlformats-officedocument.drawingml.chart+xml";
  const XML_CT_DRAWING = "application/vnd.openxmlformats-officedocument.drawing+xml";
  const XML_CT_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

  const PHCR_DISCLAIMER = "Đây là tín hiệu cảnh báo, cần xác minh.";
  const FONT_NAME = "Times New Roman";
  // A4: 210mm x 297mm = 11906 x 16838 dxa
  // NĐ30 margins: top 20mm (1134), bottom 20mm (1134), left 30mm (1701), right 20mm (1134)
  // Printable width = 9071 dxa
  const PRINT_WIDTH = 9071;

  const encoder = new TextEncoder();
  const decoder = typeof TextDecoder !== "undefined" ? new TextDecoder("utf-8") : null;

  function decodeUtf8(bytes) {
    if (decoder) return decoder.decode(bytes);
    let out = "";
    let i = 0;
    while (i < bytes.length) {
      const b = bytes[i++];
      if (b < 0x80) out += String.fromCharCode(b);
      else if (b < 0xe0) out += String.fromCharCode(((b & 0x1f) << 6) | (bytes[i++] & 0x3f));
      else if (b < 0xf0) out += String.fromCharCode(((b & 0x0f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f));
      else {
        const cp = (((b & 0x07) << 18) | ((bytes[i++] & 0x3f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f)) - 0x10000;
        out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
      }
    }
    return out;
  }

  function unzipStore(rawInput) {
    const bytes = rawInput instanceof Uint8Array ? rawInput : new Uint8Array(rawInput);
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65558); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) throw new Error("ZIP không hợp lệ (thiếu EOCD).");
    const cdCount = dv.getUint16(eocd + 10, true);
    let pos = dv.getUint32(eocd + 16, true);
    const files = {};
    for (let i = 0; i < cdCount; i++) {
      if (dv.getUint32(pos, true) !== 0x02014b50) throw new Error("ZIP không hợp lệ (sai chữ ký CD).");
      const method = dv.getUint16(pos + 10, true);
      const compSize = dv.getUint32(pos + 20, true);
      const nameLen = dv.getUint16(pos + 28, true);
      const extraLen = dv.getUint16(pos + 30, true);
      const commentLen = dv.getUint16(pos + 32, true);
      const localOff = dv.getUint32(pos + 42, true);
      const name = decodeUtf8(bytes.subarray(pos + 46, pos + 46 + nameLen));
      pos += 46 + nameLen + extraLen + commentLen;
      if (method !== 0) throw new Error("Chỉ hỗ trợ đọc ZIP không nén (method 0), gặp method " + method + " ở " + name);
      const lName = dv.getUint16(localOff + 26, true);
      const lExtra = dv.getUint16(localOff + 28, true);
      const dataStart = localOff + 30 + lName + lExtra;
      files[name] = bytes.slice(dataStart, dataStart + compSize);
    }
    return files;
  }

  const CRC_TABLE = (() => {
    const tbl = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let j = 0; j < 8; j++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      tbl[i] = c >>> 0;
    }
    return tbl;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function zipStore(files) {
    const chunks = [];
    const centrals = [];
    let offset = 0;
    for (const [name, raw] of Object.entries(files)) {
      const data = typeof raw === "string" ? encoder.encode(raw) : raw;
      const nameBytes = encoder.encode(name);
      const crc = crc32(data);

      const header = new Uint8Array(30 + nameBytes.length);
      const hv = new DataView(header.buffer);
      hv.setUint32(0, 0x04034b50, true);
      hv.setUint16(4, 20, true);
      hv.setUint16(6, 0x0800, true); // UTF-8 filename flag
      hv.setUint16(8, 0, true); // Store (no compression)
      hv.setUint32(14, crc, true);
      hv.setUint32(18, data.length, true);
      hv.setUint32(22, data.length, true);
      hv.setUint16(26, nameBytes.length, true);
      header.set(nameBytes, 30);

      const central = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(central.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint32(42, offset, true);
      central.set(nameBytes, 46);

      chunks.push(header, data);
      centrals.push(central);
      offset += header.length + data.length;
    }

    const centralSize = centrals.reduce((sum, c) => sum + c.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, centrals.length, true);
    ev.setUint16(10, centrals.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);

    const out = new Uint8Array(offset + centralSize + 22);
    let pos = 0;
    for (const part of chunks) {
      out.set(part, pos);
      pos += part.length;
    }
    for (const part of centrals) {
      out.set(part, pos);
      pos += part.length;
    }
    out.set(eocd, pos);
    return out;
  }

  function escXml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }

  function fmtInt(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) return "0";
    return Math.round(v).toLocaleString("vi-VN");
  }

  function fmtDec(n, digits = 2) {
    const v = Number(n);
    if (!Number.isFinite(v)) return "–";
    return v.toFixed(digits).replace(".", ",");
  }

  function fmtDateStamp(dateObj) {
    const d = dateObj instanceof Date && !Number.isNaN(dateObj.getTime()) ? dateObj : new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}${m}${day}`;
  }

  function formatNd30DateBlank(place) {
    const loc = String(place || "").trim() || "......";
    return `${loc}, ngày ... tháng ... năm 20...`;
  }

  function formatCutoffDdMmYyyy(cutoffDate, cutoffIso) {
    if (window.HEADDateVi && typeof window.HEADDateVi.fmtDateVi === "function") {
      const fromIso = cutoffIso ? window.HEADDateVi.fmtDateVi(cutoffIso, "") : "";
      if (fromIso) return fromIso;
      const fromDate = cutoffDate ? window.HEADDateVi.fmtDateVi(cutoffDate, "") : "";
      if (fromDate) return fromDate;
    }
    const isoMatch = String(cutoffIso || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (isoMatch) return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
    const viMatch = String(cutoffDate || "").trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (viMatch) return `${viMatch[1].padStart(2, "0")}/${viMatch[2].padStart(2, "0")}/${viMatch[3]}`;
    return String(cutoffDate || "—");
  }

  function formatQuarterVi(val) {
    if (!val) return "";
    if (window.HEADDateVi && typeof window.HEADDateVi.fmtQuarterVi === "function") {
      return window.HEADDateVi.fmtQuarterVi(val, String(val));
    }
    const s = String(val).trim();
    let m = /^(\d{4})-?Q?([1-4])$/i.exec(s);
    if (m) return `Quý ${m[2]}/${m[1]}`;
    m = /^(?:Q|Quý\s*)([1-4])[\/-](\d{4})$/i.exec(s);
    if (m) return `Quý ${m[1]}/${m[2]}`;
    return s;
  }

  function normalizeDisplayDatesVi(text) {
    if (text == null) return "";
    return String(text)
      .replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, "$3/$2/$1")
      .replace(/\bQ([1-4])\/(\d{4})\b/g, "Quý $1/$2");
  }

  function excelDateCell(val, withTime = false) {
    if (window.HEADDateVi && typeof window.HEADDateVi.excelDateCell === "function") {
      return window.HEADDateVi.excelDateCell(val, withTime);
    }
    if (val instanceof Date && !Number.isNaN(val.getTime())) {
      const v = withTime ? val : new Date(val.getFullYear(), val.getMonth(), val.getDate());
      return { t: "d", v, z: withTime ? "dd/mm/yyyy hh:mm" : "dd/mm/yyyy" };
    }
    const s = String(val || "").trim();
    let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (m) return { t: "d", v: new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])), z: "dd/mm/yyyy" };
    m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
    if (m) return { t: "d", v: new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1])), z: "dd/mm/yyyy" };
    return "";
  }

  function aoaToSheetVi(XLSX, aoa, opts = {}) {
    if (window.HEADDateVi && typeof window.HEADDateVi.aoaToSheetVi === "function") {
      return window.HEADDateVi.aoaToSheetVi(XLSX, aoa, opts);
    }
    const ws = XLSX.utils.aoa_to_sheet(aoa, { dateNF: "dd/mm/yyyy", ...opts });
    for (const key of Object.keys(ws)) {
      if (key[0] === "!") continue;
      const cell = ws[key];
      if (cell && cell.t === "d" && (!cell.z || /m\/d\/yy/i.test(cell.z))) {
        cell.z = "dd/mm/yyyy";
      }
    }
    return ws;
  }

  function sanitizeSheetName(raw, fallback, usedSet) {
    let base = String(raw || fallback || "Sheet")
      .replace(/[\\/?*[\]:]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 31) || String(fallback || "Sheet");
    let name = base;
    let idx = 2;
    while (usedSet && usedSet.has(name)) {
      const suffix = "_" + idx++;
      name = base.slice(0, 31 - suffix.length) + suffix;
    }
    if (usedSet) usedSet.add(name);
    return name;
  }

  function rPrXml({ sz = 26, bold = false, italic = false, underline = false, color = "000000" } = {}) {
    return (
      "<w:rPr>" +
      `<w:rFonts w:ascii="${FONT_NAME}" w:hAnsi="${FONT_NAME}" w:cs="${FONT_NAME}"/>` +
      (bold ? "<w:b/><w:bCs/>" : "") +
      (italic ? "<w:i/><w:iCs/>" : "") +
      (underline ? '<w:u w:val="single"/>' : "") +
      `<w:color w:val="${color}"/>` +
      `<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>` +
      "</w:rPr>"
    );
  }

  function runXml(text, opts = {}) {
    return `<w:r>${rPrXml(opts)}<w:t xml:space="preserve">${escXml(text)}</w:t></w:r>`;
  }

  function pXml(
    runs,
    {
      align = "left",
      before = 0,
      after = 120,
      line = 276,
      keepNext = false,
      borderBottom = false,
      borderTop = false,
      indentLeft = null,
      indentRight = null,
    } = {},
  ) {
    const runsMarkup = Array.isArray(runs) ? runs.join("") : runXml(runs);
    const bdrParts = [];
    if (borderTop) bdrParts.push('<w:top w:val="single" w:sz="6" w:space="1" w:color="000000"/>');
    if (borderBottom) bdrParts.push('<w:bottom w:val="single" w:sz="6" w:space="1" w:color="000000"/>');
    const pBdr = bdrParts.length ? `<w:pBdr>${bdrParts.join("")}</w:pBdr>` : "";
    const indAttrs = [];
    if (indentLeft != null) indAttrs.push(`w:left="${indentLeft}"`);
    if (indentRight != null) indAttrs.push(`w:right="${indentRight}"`);
    const indXml = indAttrs.length ? `<w:ind ${indAttrs.join(" ")}/>` : "";
    return (
      "<w:p>" +
      "<w:pPr>" +
      (keepNext ? "<w:keepNext/>" : "") +
      pBdr +
      `<w:spacing w:before="${before}" w:after="${after}" w:line="${line}" w:lineRule="auto"/>` +
      indXml +
      `<w:jc w:val="${align}"/>` +
      "</w:pPr>" +
      runsMarkup +
      "</w:p>"
    );
  }

  function ruleLineXml(indentSide, { before = 0, after = 0, line = 240, keepNext = false } = {}) {
    return pXml([], {
      align: "center",
      before,
      after,
      line,
      keepNext,
      borderTop: true,
      indentLeft: indentSide,
      indentRight: indentSide,
    });
  }

  function headingXml(text) {
    return pXml([runXml(text, { sz: 28, bold: true })], {
      align: "left",
      before: 180,
      after: 120,
      line: 276,
      keepNext: true,
    });
  }

  function subHeadingXml(text) {
    return pXml([runXml(text, { sz: 26, bold: true })], {
      align: "left",
      before: 120,
      after: 80,
      line: 276,
      keepNext: true,
    });
  }

  function cellXml(paragraphs, { width, fill = null, vAlign = "center", borders = null, colSpan = 1 } = {}) {
    const tcPr =
      "<w:tcPr>" +
      `<w:tcW w:w="${width}" w:type="dxa"/>` +
      (colSpan > 1 ? `<w:gridSpan w:val="${colSpan}"/>` : "") +
      (borders || "") +
      (fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>` : "") +
      `<w:vAlign w:val="${vAlign}"/>` +
      "</w:tcPr>";
    const body = Array.isArray(paragraphs) ? paragraphs.join("") : paragraphs;
    return `<w:tc>${tcPr}${body}</w:tc>`;
  }

  function tableXml(colWidths, rowsMarkup, { bordered = true, cellPadV = 50, cellPadH = 85 } = {}) {
    const totalW = colWidths.reduce((a, b) => a + b, 0);
    const borders = bordered
      ? "<w:tblBorders>" +
        ["top", "left", "bottom", "right", "insideH", "insideV"]
          .map((side) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="000000"/>`)
          .join("") +
        "</w:tblBorders>"
      : "<w:tblBorders>" +
        ["top", "left", "bottom", "right", "insideH", "insideV"]
          .map((side) => `<w:${side} w:val="none" w:sz="0" w:space="0" w:color="auto"/>`)
          .join("") +
        "</w:tblBorders>";
    const grid = "<w:tblGrid>" + colWidths.map((w) => `<w:gridCol w:w="${w}"/>`).join("") + "</w:tblGrid>";
    const tblPr =
      "<w:tblPr>" +
      `<w:tblW w:w="${totalW}" w:type="dxa"/>` +
      '<w:tblLayout w:type="fixed"/>' +
      borders +
      `<w:tblCellMar><w:top w:w="${cellPadV}" w:type="dxa"/><w:bottom w:w="${cellPadV}" w:type="dxa"/><w:left w:w="${cellPadH}" w:type="dxa"/><w:right w:w="${cellPadH}" w:type="dxa"/></w:tblCellMar>` +
      "</w:tblPr>";
    return `<w:tbl>${tblPr}${grid}${rowsMarkup.join("")}</w:tbl>`;
  }

  function trXml(cells, { isHeader = false } = {}) {
    return `<w:tr><w:trPr><w:cantSplit/>${isHeader ? "<w:tblHeader/>" : ""}</w:trPr>${cells.join("")}</w:tr>`;
  }

  function buildNd30HeaderParts({
    parentLines,
    unitLines,
    docNumberText = "Số:        /BC-…",
    placeDate,
    subjectLine,
    agencySz = 26,
    placeDateSz = 26,
    hdrWidths = [3650, 5421],
  }) {
    const pLines = (Array.isArray(parentLines) ? parentLines : [String(parentLines || "")]).filter(Boolean);
    const uLines = (Array.isArray(unitLines) ? unitLines : [String(unitLines || "")]).filter(Boolean);
    const leftTopParagraphs = [
      ...pLines.map((lineText, idx) =>
        pXml([runXml(lineText, { sz: agencySz, bold: false })], {
          align: "center",
          before: 0,
          after: idx === pLines.length - 1 ? 40 : 0,
          line: 240,
        }),
      ),
      ...uLines.map((lineText, idx) =>
        pXml([runXml(lineText, { sz: agencySz, bold: true })], {
          align: "center",
          before: 0,
          after: idx === uLines.length - 1 ? 100 : 0,
          line: 240,
        }),
      ),
      ruleLineXml(1080, { before: 0, after: 0, line: 240 }),
    ];

    const headerTable = tableXml(
      hdrWidths,
      [
        trXml([
          cellXml(leftTopParagraphs, { width: hdrWidths[0], vAlign: "top" }),
          cellXml(
            [
              pXml([runXml("CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM", { sz: 24, bold: true })], {
                align: "center",
                before: 0,
                after: 20,
                line: 240,
              }),
              pXml([runXml("Độc lập - Tự do - Hạnh phúc", { sz: 26, bold: true })], {
                align: "center",
                before: 0,
                after: 40,
                line: 240,
              }),
              ruleLineXml(1120, { before: 0, after: 0, line: 240 }),
            ],
            { width: hdrWidths[1], vAlign: "top" },
          ),
        ]),
        trXml([
          cellXml(
            [
              pXml([runXml(docNumberText, { sz: 26 })], {
                align: "center",
                before: 0,
                after: 0,
                line: 240,
              }),
            ],
            { width: hdrWidths[0], vAlign: "top" },
          ),
          cellXml(
            [
              pXml([runXml(placeDate, { sz: placeDateSz, italic: true })], {
                align: "center",
                before: 0,
                after: 0,
                line: 240,
              }),
            ],
            { width: hdrWidths[1], vAlign: "top" },
          ),
        ]),
      ],
      { bordered: false, cellPadV: 10, cellPadH: 5 },
    );

    return [
      headerTable,
      pXml([runXml("BÁO CÁO", { sz: 28, bold: true })], {
        align: "center",
        before: 180,
        after: 40,
        line: 260,
        keepNext: true,
      }),
      pXml([runXml(subjectLine, { sz: 28, bold: true })], {
        align: "center",
        before: 20,
        after: 60,
        line: 260,
        keepNext: true,
      }),
      ruleLineXml(2900, { before: 0, after: 60, line: 240, keepNext: true }),
    ];
  }

  function buildBlankBoxXml(lineCount = 4) {
    const dots = "...............................................................................................................................";
    const blankLines = [];
    for (let i = 0; i < lineCount; i++) {
      blankLines.push(pXml([runXml(dots, { sz: 26 })], { before: 40, after: 40, line: 280 }));
    }
    return tableXml([PRINT_WIDTH], [trXml([cellXml(blankLines, { width: PRINT_WIDTH, vAlign: "top" })])], {
      bordered: true,
      cellPadV: 60,
      cellPadH: 100,
    });
  }

  function buildNd30SignatureParts({
    recipientLines,
    signerTitle,
    sigWidths = [4800, 4271],
  }) {
    const recips = Array.isArray(recipientLines) ? recipientLines : [];
    const spacer = pXml([runXml("", { sz: 26 })], { before: 120, after: 0, line: 240 });
    const sigTable = tableXml(
      sigWidths,
      [
        trXml([
          cellXml(
            [
              pXml([runXml("Nơi nhận:", { sz: 24, bold: true, italic: true })], {
                align: "left",
                before: 20,
                after: 20,
                line: 240,
              }),
              ...recips.map((lineText, idx) =>
                pXml([runXml(lineText, { sz: 22 })], {
                  align: "left",
                  before: 0,
                  after: idx === recips.length - 1 ? 0 : 20,
                  line: 240,
                }),
              ),
            ],
            { width: sigWidths[0], vAlign: "top" },
          ),
          cellXml(
            [
              pXml([runXml(String(signerTitle || "").toLocaleUpperCase("vi-VN"), { sz: 28, bold: true })], {
                align: "center",
                before: 20,
                after: 0,
                line: 240,
              }),
              pXml([runXml("", { sz: 26 })], { align: "center", before: 0, after: 0, line: 240 }),
              pXml([runXml("", { sz: 26 })], { align: "center", before: 0, after: 0, line: 240 }),
              pXml([runXml("", { sz: 26 })], { align: "center", before: 0, after: 0, line: 240 }),
              pXml([runXml("", { sz: 26 })], { align: "center", before: 0, after: 0, line: 240 }),
              pXml([runXml("", { sz: 28, bold: true })], { align: "center", before: 0, after: 0, line: 240 }),
            ],
            { width: sigWidths[1], vAlign: "top" },
          ),
        ]),
      ],
      { bordered: false, cellPadV: 20, cellPadH: 30 },
    );
    return [spacer, sigTable];
  }

  function buildSectPr() {
    return (
      "<w:sectPr>" +
      '<w:headerReference w:type="default" r:id="rId2"/>' +
      '<w:headerReference w:type="first" r:id="rId3"/>' +
      '<w:pgSz w:w="11906" w:h="16838"/>' +
      '<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1701" w:header="567" w:footer="708" w:gutter="0"/>' +
      "<w:titlePg/>" +
      "</w:sectPr>"
    );
  }

  function colLetter(idx) {
    let n = idx + 1;
    let s = "";
    while (n > 0) {
      const r = (n - 1) % 26;
      s = String.fromCharCode(65 + r) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  function quoteSheetName(name) {
    const clean = String(name || "Sheet1");
    return /^[A-Za-z0-9_]+$/.test(clean) ? clean : "'" + clean.replace(/'/g, "''") + "'";
  }

  function chartTxPrXml(szHundredths = 1000, { bold = false, color = "1F2937" } = {}) {
    return (
      "<c:txPr>" +
      "<a:bodyPr/>" +
      "<a:lstStyle/>" +
      "<a:p><a:pPr>" +
      `<a:defRPr sz="${szHundredths}"${bold ? ' b="1"' : ""}>` +
      `<a:solidFill><a:srgbClr val="${color}"/></a:solidFill>` +
      `<a:latin typeface="${FONT_NAME}"/><a:ea typeface="${FONT_NAME}"/><a:cs typeface="${FONT_NAME}"/>` +
      "</a:defRPr>" +
      "</a:pPr><a:endParaRPr lang=\"vi-VN\"/></a:p>" +
      "</c:txPr>"
    );
  }

  function chartTitleXml(text, szHundredths = 1200) {
    if (!text) return "";
    return (
      "<c:title>" +
      "<c:tx><c:rich>" +
      "<a:bodyPr/><a:lstStyle/>" +
      "<a:p><a:pPr><a:defRPr/></a:pPr>" +
      "<a:r>" +
      `<a:rPr lang="vi-VN" sz="${szHundredths}" b="1">` +
      '<a:solidFill><a:srgbClr val="0F2A4A"/></a:solidFill>' +
      `<a:latin typeface="${FONT_NAME}"/><a:ea typeface="${FONT_NAME}"/><a:cs typeface="${FONT_NAME}"/>` +
      "</a:rPr>" +
      `<a:t>${escXml(text)}</a:t>` +
      "</a:r>" +
      "</a:p>" +
      "</c:rich></c:tx>" +
      "<c:layout/>" +
      '<c:overlay val="0"/>' +
      "</c:title>"
    );
  }

  function chartStrCacheXml(values) {
    const pts = values
      .map((v, idx) => `<c:pt idx="${idx}"><c:v>${escXml(v == null ? "" : String(v))}</c:v></c:pt>`)
      .join("");
    return `<c:strCache><c:ptCount val="${values.length}"/>${pts}</c:strCache>`;
  }

  function chartNumCacheXml(values, formatCode = "#,##0") {
    const pts = values
      .map((v, idx) => {
        const n = Number(v);
        if (!Number.isFinite(n)) return "";
        return `<c:pt idx="${idx}"><c:v>${n}</c:v></c:pt>`;
      })
      .join("");
    return `<c:numCache><c:formatCode>${escXml(formatCode)}</c:formatCode><c:ptCount val="${values.length}"/>${pts}</c:numCache>`;
  }

  function buildSimpleXlsxBytes(headers, rows) {
    const allRows = [headers, ...rows];
    const lastCol = colLetter(Math.max(0, headers.length - 1));
    const dim = `A1:${lastCol}${Math.max(1, allRows.length)}`;
    const rowXmls = allRows
      .map((row, rIdx) => {
        const rNum = rIdx + 1;
        const cells = row
          .map((val, cIdx) => {
            const ref = `${colLetter(cIdx)}${rNum}`;
            if (typeof val === "number" && Number.isFinite(val)) {
              return `<c r="${ref}"><v>${val}</v></c>`;
            }
            return `<c r="${ref}" t="inlineStr"><is><t>${escXml(val == null ? "" : String(val))}</t></is></c>`;
          })
          .join("");
        return `<row r="${rNum}">${cells}</row>`;
      })
      .join("");

    const sheetXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      `<dimension ref="${dim}"/>` +
      '<sheetViews><sheetView tabSelected="1" workbookViewId="0"/></sheetViews>' +
      `<sheetData>${rowXmls}</sheetData>` +
      "</worksheet>";

    const wbXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${XML_NS_R}">` +
      '<sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets>' +
      "</workbook>";

    const wbRels =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      `<Relationships xmlns="${XML_NS_RELS}">` +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
      "</Relationships>";

    const rootRels =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      `<Relationships xmlns="${XML_NS_RELS}">` +
      `<Relationship Id="rId1" Type="${XML_REL_DOC}" Target="xl/workbook.xml"/>` +
      "</Relationships>";

    const ctXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      `<Types xmlns="${XML_NS_CT}">` +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      "</Types>";

    return zipStore({
      "[Content_Types].xml": ctXml,
      "_rels/.rels": rootRels,
      "xl/workbook.xml": wbXml,
      "xl/_rels/workbook.xml.rels": wbRels,
      "xl/worksheets/sheet1.xml": sheetXml,
    });
  }

  function buildEmbeddedXlsxBytes(chartSpec, XLSX) {
    const categories = (chartSpec.categories || []).map((c) => String(c ?? ""));
    const series = chartSpec.series || [];
    const headers = [chartSpec.categoryHeader || "Nhóm", ...series.map((s) => String(s.name || "Chuỗi"))];
    const pctFmt = chartSpec.isPercent ? (chartSpec.axisFormatCode || "0.0%") : null;
    const rows = categories.map((cat, rIdx) => [
      cat,
      ...series.map((s) => {
        const v = Number(s.data?.[rIdx]);
        const num = Number.isFinite(v) ? v : 0;
        return pctFmt && XLSX && XLSX.utils ? { t: "n", v: num, z: pctFmt } : num;
      }),
    ]);
    if (XLSX && XLSX.utils && typeof XLSX.write === "function") {
      const wb = XLSX.utils.book_new();
      const ws = aoaToSheetVi(XLSX, [headers, ...rows]);
      XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
      const raw = XLSX.write(wb, { bookType: "xlsx", type: "array", compression: true });
      return raw instanceof Uint8Array ? raw : new Uint8Array(raw);
    }
    return buildSimpleXlsxBytes(headers, rows);
  }

  // DrawingML chart XML (shared for Word & Excel). Strictly NO gridlines, Times New Roman, Vietnamese numbers.
  function buildChartXml(chartSpec, { forWord = true, sheetRef = null } = {}) {
    const kind = chartSpec.kind || "col-clustered";
    const horizontal = kind === "bar-clustered" || kind === "bar-stacked";
    const stacked = kind === "col-stacked" || kind === "bar-stacked";
    const barDir = horizontal ? "bar" : "col";
    const grouping = stacked ? "stacked" : "clustered";
    const overlap = stacked ? 100 : -15;
    const dLblPos = stacked ? "ctr" : "outEnd";
    const categories = (chartSpec.categories || []).map((c) => String(c ?? ""));
    const series = chartSpec.series || [];
    const defaultPalette = ["2A78D6", "E87BA4", "1BAF7A", "EB6834", "6F7E91", "157F8C"];
    const isPercent = Boolean(chartSpec.isPercent);
    const axisFormatCode = chartSpec.axisFormatCode || (isPercent ? "0.0%" : "#,##0");
    const labelFormatCode = chartSpec.labelFormatCode || (isPercent ? "0.0%;-0.0%;;" : "#,##0;-#,##0;;");

    const sRef = sheetRef || {
      sheetName: "Sheet1",
      headerRow: 1,
      dataStartRow: 2,
      dataEndRow: Math.max(2, categories.length + 1),
      catCol: 0,
      seriesCols: series.map((_, idx) => idx + 1),
    };
    const qSheet = quoteSheetName(sRef.sheetName);
    const catColLet = colLetter(sRef.catCol ?? 0);
    const catRange = `${qSheet}!$${catColLet}$${sRef.dataStartRow}:$${catColLet}$${sRef.dataEndRow}`;
    const catCache = chartStrCacheXml(categories);

    const seriesXmlList = series.map((s, idx) => {
      const colIdx = Array.isArray(sRef.seriesCols) && sRef.seriesCols[idx] != null ? sRef.seriesCols[idx] : idx + 1;
      const colLet = colLetter(colIdx);
      const txRange = `${qSheet}!$${colLet}$${sRef.headerRow}`;
      const valRange = `${qSheet}!$${colLet}$${sRef.dataStartRow}:$${colLet}$${sRef.dataEndRow}`;
      const hex = String(s.color || defaultPalette[idx % defaultPalette.length]).replace(/^#/, "").toUpperCase();
      const values = categories.map((_, rIdx) => {
        const v = Number(s.data?.[rIdx]);
        return Number.isFinite(v) ? v : 0;
      });
      const labelColor = stacked ? "FFFFFF" : "1F2937";
      const zeroDLbls = values
        .map((v, rIdx) => (v === 0 ? `<c:dLbl><c:idx val="${rIdx}"/><c:delete val="1"/></c:dLbl>` : ""))
        .join("");
      const dLbls =
        "<c:dLbls>" +
        zeroDLbls +
        `<c:numFmt formatCode="${escXml(labelFormatCode)}" sourceLinked="0"/>` +
        chartTxPrXml(900, { bold: true, color: labelColor }) +
        `<c:dLblPos val="${dLblPos}"/>` +
        '<c:showLegendKey val="0"/>' +
        '<c:showVal val="1"/>' +
        '<c:showCatName val="0"/>' +
        '<c:showSerName val="0"/>' +
        '<c:showPercent val="0"/>' +
        '<c:showBubbleSize val="0"/>' +
        "</c:dLbls>";
      return (
        "<c:ser>" +
        `<c:idx val="${idx}"/>` +
        `<c:order val="${idx}"/>` +
        `<c:tx><c:strRef><c:f>${escXml(txRange)}</c:f>${chartStrCacheXml([String(s.name || "")])}</c:strRef></c:tx>` +
        `<c:spPr><a:solidFill><a:srgbClr val="${hex}"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr>` +
        '<c:invertIfNegative val="0"/>' +
        dLbls +
        `<c:cat><c:strRef><c:f>${escXml(catRange)}</c:f>${catCache}</c:strRef></c:cat>` +
        `<c:val><c:numRef><c:f>${escXml(valRange)}</c:f>${chartNumCacheXml(values, axisFormatCode)}</c:numRef></c:val>` +
        "</c:ser>"
      );
    });

    const catAxId = 1001;
    const valAxId = 1002;
    const barChartXml =
      "<c:barChart>" +
      `<c:barDir val="${barDir}"/>` +
      `<c:grouping val="${grouping}"/>` +
      '<c:varyColors val="0"/>' +
      seriesXmlList.join("") +
      '<c:gapWidth val="80"/>' +
      `<c:overlap val="${overlap}"/>` +
      `<c:axId val="${catAxId}"/>` +
      `<c:axId val="${valAxId}"/>` +
      "</c:barChart>";

    // Strictly NO c:majorGridlines and NO c:minorGridlines
    const catAxXml =
      "<c:catAx>" +
      `<c:axId val="${catAxId}"/>` +
      `<c:scaling><c:orientation val="${horizontal ? "maxMin" : "minMax"}"/></c:scaling>` +
      '<c:delete val="0"/>' +
      `<c:axPos val="${horizontal ? "l" : "b"}"/>` +
      '<c:majorTickMark val="none"/>' +
      '<c:minorTickMark val="none"/>' +
      '<c:tickLblPos val="nextTo"/>' +
      '<c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="BFBFBF"/></a:solidFill></a:ln></c:spPr>' +
      chartTxPrXml(1000) +
      `<c:crossAx val="${valAxId}"/>` +
      '<c:crosses val="min"/>' +
      '<c:auto val="1"/>' +
      '<c:lblAlgn val="ctr"/>' +
      '<c:lblOffset val="100"/>' +
      "</c:catAx>";

    const valAxXml =
      "<c:valAx>" +
      `<c:axId val="${valAxId}"/>` +
      '<c:scaling><c:orientation val="minMax"/><c:min val="0"/></c:scaling>' +
      '<c:delete val="0"/>' +
      `<c:axPos val="${horizontal ? "b" : "l"}"/>` +
      `<c:numFmt formatCode="${escXml(axisFormatCode)}" sourceLinked="0"/>` +
      '<c:majorTickMark val="none"/>' +
      '<c:minorTickMark val="none"/>' +
      '<c:tickLblPos val="nextTo"/>' +
      '<c:spPr><a:ln><a:noFill/></a:ln></c:spPr>' +
      chartTxPrXml(1000) +
      `<c:crossAx val="${catAxId}"/>` +
      `<c:crosses val="${horizontal ? "max" : "min"}"/>` +
      '<c:crossBetween val="between"/>' +
      "</c:valAx>";

    const legendXml =
      series.length > 1
        ? "<c:legend>" +
          '<c:legendPos val="b"/>' +
          "<c:layout/>" +
          '<c:overlay val="0"/>' +
          chartTxPrXml(1000) +
          "</c:legend>"
        : "";

    const externalDataXml = forWord ? '<c:externalData r:id="rId1"><c:autoUpdate val="0"/></c:externalData>' : "";

    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      `<c:chartSpace xmlns:c="${XML_NS_C}" xmlns:a="${XML_NS_A}" xmlns:r="${XML_NS_R}">` +
      '<c:date1904 val="0"/>' +
      '<c:lang val="vi-VN"/>' +
      '<c:roundedCorners val="0"/>' +
      "<c:chart>" +
      chartTitleXml(chartSpec.title || "", 1200) +
      '<c:autoTitleDeleted val="0"/>' +
      `<c:plotArea><c:layout/>${barChartXml}${catAxXml}${valAxXml}<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr></c:plotArea>` +
      legendXml +
      '<c:plotVisOnly val="1"/>' +
      '<c:dispBlanksAs val="gap"/>' +
      "</c:chart>" +
      '<c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr>' +
      chartTxPrXml(1000) +
      externalDataXml +
      "</c:chartSpace>"
    );
  }

  function buildWordChartParagraphXml({ rId, docPrId, name, cx = 5580000, cy = 3000000 }) {
    return (
      "<w:p>" +
      '<w:pPr><w:spacing w:before="100" w:after="140" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr>' +
      "<w:r><w:drawing>" +
      '<wp:inline distT="0" distB="0" distL="0" distR="0">' +
      `<wp:extent cx="${Math.round(cx)}" cy="${Math.round(cy)}"/>` +
      '<wp:effectExtent l="0" t="0" r="0" b="0"/>' +
      `<wp:docPr id="${docPrId}" name="${escXml(name || "BieuDo" + docPrId)}"/>` +
      "<wp:cNvGraphicFramePr/>" +
      "<a:graphic>" +
      `<a:graphicData uri="${XML_NS_C}">` +
      `<c:chart r:id="${escXml(rId)}"/>` +
      "</a:graphicData>" +
      "</a:graphic>" +
      "</wp:inline>" +
      "</w:drawing></w:r>" +
      "</w:p>"
    );
  }

  function buildXlsxDrawingXml(entries) {
    const anchors = entries
      .map((item, idx) => {
        const id = idx + 2;
        const a = item.anchor;
        const rId = `rId${idx + 1}`;
        const label = escXml(item.chartSpec?.title || "BieuDo" + (idx + 1));
        return (
          "<xdr:twoCellAnchor>" +
          `<xdr:from><xdr:col>${a.fromCol}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${a.fromRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>` +
          `<xdr:to><xdr:col>${a.toCol}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${a.toRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>` +
          "<xdr:graphicFrame macro=\"\">" +
          `<xdr:nvGraphicFramePr><xdr:cNvPr id="${id}" name="${label}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>` +
          '<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>' +
          "<a:graphic>" +
          `<a:graphicData uri="${XML_NS_C}">` +
          `<c:chart xmlns:c="${XML_NS_C}" xmlns:r="${XML_NS_R}" r:id="${rId}"/>` +
          "</a:graphicData>" +
          "</a:graphic>" +
          "</xdr:graphicFrame>" +
          "<xdr:clientData/>" +
          "</xdr:twoCellAnchor>"
        );
      })
      .join("");
    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      `<xdr:wsDr xmlns:xdr="${XML_NS_XDR}" xmlns:a="${XML_NS_A}" xmlns:r="${XML_NS_R}">${anchors}</xdr:wsDr>`
    );
  }

  function patchXlsxReportBytes(baseBytes, { hideGridLinesSheets = [], sheetCharts = [] } = {}) {
    const files = unzipStore(baseBytes);
    const hideSet = new Set(hideGridLinesSheets);

    for (const sheetIdx of hideSet) {
      const sheetPath = `xl/worksheets/sheet${sheetIdx}.xml`;
      if (!files[sheetPath]) continue;
      let xml = decodeUtf8(files[sheetPath]);
      if (xml.includes("showGridLines=")) {
        xml = xml.replace(/showGridLines="1"/g, 'showGridLines="0"');
      } else {
        xml = xml.replace(/<sheetView\b/, '<sheetView showGridLines="0"');
      }
      files[sheetPath] = encoder.encode(xml);
    }

    const ctOverrides = [];
    let chartCounter = 0;
    let drawingCounter = 0;

    for (const group of sheetCharts) {
      if (!group || !Array.isArray(group.charts) || !group.charts.length) continue;
      const sheetIdx = group.sheetIndex;
      const sheetPath = `xl/worksheets/sheet${sheetIdx}.xml`;
      if (!files[sheetPath]) continue;

      drawingCounter++;
      const drawingName = `drawing${drawingCounter}.xml`;
      const drawingPath = `xl/drawings/${drawingName}`;
      const drawingRelsPath = `xl/drawings/_rels/${drawingName}.rels`;
      const sheetRelsPath = `xl/worksheets/_rels/sheet${sheetIdx}.xml.rels`;

      // Attach <drawing r:id="rId1"/> to worksheet
      let sheetXml = decodeUtf8(files[sheetPath]);
      if (!sheetXml.includes("<drawing ")) {
        sheetXml = sheetXml.replace("</worksheet>", '<drawing r:id="rId1"/></worksheet>');
        files[sheetPath] = encoder.encode(sheetXml);
      }

      files[sheetRelsPath] = encoder.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          `<Relationships xmlns="${XML_NS_RELS}">` +
          `<Relationship Id="rId1" Type="${XML_REL_DRAWING}" Target="../drawings/${drawingName}"/>` +
          "</Relationships>",
      );

      const drawingRels = [];
      group.charts.forEach((item, idx) => {
        chartCounter++;
        const chartFile = `chart${chartCounter}.xml`;
        const chartPath = `xl/charts/${chartFile}`;
        files[chartPath] = encoder.encode(
          buildChartXml(item.chartSpec, { forWord: false, sheetRef: item.sheetRef || null }),
        );
        drawingRels.push(
          `<Relationship Id="rId${idx + 1}" Type="${XML_REL_CHART}" Target="../charts/${chartFile}"/>`,
        );
        ctOverrides.push(`<Override PartName="/${chartPath}" ContentType="${XML_CT_CHART}"/>`);
      });

      files[drawingPath] = encoder.encode(buildXlsxDrawingXml(group.charts));
      files[drawingRelsPath] = encoder.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          `<Relationships xmlns="${XML_NS_RELS}">${drawingRels.join("")}</Relationships>`,
      );
      ctOverrides.push(`<Override PartName="/${drawingPath}" ContentType="${XML_CT_DRAWING}"/>`);
    }

    if (ctOverrides.length && files["[Content_Types].xml"]) {
      const ct = decodeUtf8(files["[Content_Types].xml"]).replace("</Types>", ctOverrides.join("") + "</Types>");
      files["[Content_Types].xml"] = encoder.encode(ct);
    }

    return zipStore(files);
  }

  function wrapDocumentXml(parts, { hasCharts = false } = {}) {
    const body = Array.isArray(parts) ? parts.join("") : String(parts || "");
    const extraNs = hasCharts
      ? ` xmlns:wp="${XML_NS_WP}" xmlns:a="${XML_NS_A}" xmlns:c="${XML_NS_C}"`
      : "";
    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      `<w:document xmlns:w="${XML_NS_W}" xmlns:r="${XML_NS_R}"${extraNs}>` +
      `<w:body>${body}${buildSectPr()}</w:body>` +
      "</w:document>"
    );
  }

  function buildHeaderDefaultXml() {
    const rPr = rPrXml({ sz: 26 });
    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      `<w:hdr xmlns:w="${XML_NS_W}">` +
      "<w:p>" +
      '<w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr>' +
      `<w:r>${rPr}<w:fldChar w:fldCharType="begin"/></w:r>` +
      `<w:r>${rPr}<w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>` +
      `<w:r>${rPr}<w:fldChar w:fldCharType="separate"/></w:r>` +
      `<w:r>${rPr}<w:t>2</w:t></w:r>` +
      `<w:r>${rPr}<w:fldChar w:fldCharType="end"/></w:r>` +
      "</w:p>" +
      "</w:hdr>"
    );
  }

  function buildHeaderFirstXml() {
    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      `<w:hdr xmlns:w="${XML_NS_W}">` +
      '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr></w:p>' +
      "</w:hdr>"
    );
  }

  function buildStylesXml() {
    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      `<w:styles xmlns:w="${XML_NS_W}">` +
      "<w:docDefaults>" +
      "<w:rPrDefault><w:rPr>" +
      `<w:rFonts w:ascii="${FONT_NAME}" w:hAnsi="${FONT_NAME}" w:cs="${FONT_NAME}"/>` +
      '<w:color w:val="000000"/>' +
      '<w:sz w:val="26"/><w:szCs w:val="26"/>' +
      '<w:lang w:val="vi-VN"/>' +
      "</w:rPr></w:rPrDefault>" +
      '<w:pPrDefault><w:pPr><w:spacing w:before="0" w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault>' +
      "</w:docDefaults>" +
      '<w:style w:type="paragraph" w:default="1" w:styleId="Normal">' +
      '<w:name w:val="Normal"/>' +
      "</w:style>" +
      "</w:styles>"
    );
  }

  function buildCoreXml({ title, creator, exportDateObj }) {
    const dt = exportDateObj instanceof Date && !Number.isNaN(exportDateObj.getTime()) ? exportDateObj : new Date();
    const iso = dt.toISOString();
    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      `<cp:coreProperties xmlns:cp="${XML_NS_CP}" xmlns:dc="${XML_NS_DC}" xmlns:dcterms="${XML_NS_DCTERMS}" xmlns:xsi="${XML_NS_XSI}">` +
      `<dc:title>${escXml(title || "Báo cáo tình hình dịch HIV/AIDS")}</dc:title>` +
      `<dc:creator>${escXml(creator || "HEAD")}</dc:creator>` +
      `<dcterms:created xsi:type="dcterms:W3CDTF">${escXml(iso)}</dcterms:created>` +
      `<dcterms:modified xsi:type="dcterms:W3CDTF">${escXml(iso)}</dcterms:modified>` +
      "</cp:coreProperties>"
    );
  }

  function packDocx({ documentXml, title, creator, exportDateObj, charts = [], XLSX = null }) {
    const chartList = Array.isArray(charts) ? charts : [];
    const ctXlsxDefault = chartList.length
      ? `<Default Extension="xlsx" ContentType="${XML_CT_XLSX}"/>`
      : "";
    const ctChartOverrides = chartList
      .map((_, i) => `<Override PartName="/word/charts/chart${i + 1}.xml" ContentType="${XML_CT_CHART}"/>`)
      .join("");
    const contentTypes =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      `<Types xmlns="${XML_NS_CT}">` +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      ctXlsxDefault +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
      '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>' +
      '<Override PartName="/word/header2.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>' +
      '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
      ctChartOverrides +
      "</Types>";
    const rootRels =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      `<Relationships xmlns="${XML_NS_RELS}">` +
      `<Relationship Id="rId1" Type="${XML_REL_DOC}" Target="word/document.xml"/>` +
      `<Relationship Id="rId2" Type="${XML_REL_CORE}" Target="docProps/core.xml"/>` +
      "</Relationships>";
    const chartDocRels = chartList
      .map((ch, i) => `<Relationship Id="${escXml(ch.rId || "rId" + (4 + i))}" Type="${XML_REL_CHART}" Target="charts/chart${i + 1}.xml"/>`)
      .join("");
    const docRels =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      `<Relationships xmlns="${XML_NS_RELS}">` +
      `<Relationship Id="rId1" Type="${XML_REL_STYLES}" Target="styles.xml"/>` +
      `<Relationship Id="rId2" Type="${XML_REL_HEADER}" Target="header1.xml"/>` +
      `<Relationship Id="rId3" Type="${XML_REL_HEADER}" Target="header2.xml"/>` +
      chartDocRels +
      "</Relationships>";

    const zipEntries = {
      "[Content_Types].xml": contentTypes,
      "_rels/.rels": rootRels,
      "word/_rels/document.xml.rels": docRels,
      "word/styles.xml": buildStylesXml(),
      "word/header1.xml": buildHeaderDefaultXml(),
      "word/header2.xml": buildHeaderFirstXml(),
      "docProps/core.xml": buildCoreXml({ title, creator, exportDateObj }),
      "word/document.xml": documentXml,
    };

    chartList.forEach((ch, i) => {
      const idx = i + 1;
      const embName = `Microsoft_Excel_Worksheet${idx}.xlsx`;
      zipEntries[`word/charts/chart${idx}.xml`] = buildChartXml(ch.spec, { forWord: true });
      zipEntries[`word/charts/_rels/chart${idx}.xml.rels`] =
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        `<Relationships xmlns="${XML_NS_RELS}">` +
        `<Relationship Id="rId1" Type="${XML_REL_PACKAGE}" Target="../embeddings/${embName}"/>` +
        "</Relationships>";
      zipEntries[`word/embeddings/${embName}`] = buildEmbeddedXlsxBytes(ch.spec, XLSX);
    });

    return zipStore(zipEntries);
  }

  window.HEADNd30Core = Object.freeze({
    XML_NS_W,
    XML_NS_R,
    XML_NS_CT,
    XML_NS_RELS,
    XML_REL_DOC,
    XML_REL_STYLES,
    XML_REL_HEADER,
    XML_REL_CORE,
    XML_NS_CP,
    XML_NS_DC,
    XML_NS_DCTERMS,
    XML_NS_XSI,
    XML_NS_WP,
    XML_NS_A,
    XML_NS_C,
    XML_NS_XDR,
    PHCR_DISCLAIMER,
    FONT_NAME,
    PRINT_WIDTH,
    crc32,
    zipStore,
    unzipStore,
    escXml,
    fmtInt,
    fmtDec,
    fmtDateStamp,
    formatNd30DateBlank,
    formatCutoffDdMmYyyy,
    formatQuarterVi,
    normalizeDisplayDatesVi,
    excelDateCell,
    aoaToSheetVi,
    sanitizeSheetName,
    rPrXml,
    runXml,
    pXml,
    ruleLineXml,
    headingXml,
    subHeadingXml,
    cellXml,
    tableXml,
    trXml,
    buildNd30HeaderParts,
    buildBlankBoxXml,
    buildNd30SignatureParts,
    buildSectPr,
    buildChartXml,
    buildEmbeddedXlsxBytes,
    buildWordChartParagraphXml,
    patchXlsxReportBytes,
    wrapDocumentXml,
    buildHeaderDefaultXml,
    buildHeaderFirstXml,
    buildStylesXml,
    buildCoreXml,
    packDocx,
  });
})();
