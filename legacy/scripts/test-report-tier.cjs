"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const zlib = require("node:zlib");
const XLSX = require("../src/vendor/xlsx.js");

const root = path.resolve(__dirname, "..");

function loadReportModules() {
  const ctx = { window: {}, TextEncoder, TextDecoder, Uint8Array, DataView, Date, Math, Number, String, Array, Object, Set, Map, RegExp, Error, console };
  const coreSrc = fs.readFileSync(path.join(root, "src", "modules", "report", "nd30-core.js"), "utf8");
  const xaSrc = fs.readFileSync(path.join(root, "src", "modules", "report-xa", "report-xa.js"), "utf8");
  const tierSrc = fs.readFileSync(path.join(root, "src", "modules", "report-tier", "report-tier.js"), "utf8");
  vm.runInNewContext(coreSrc, ctx, { filename: "nd30-core.js" });
  vm.runInNewContext(xaSrc, ctx, { filename: "report-xa.js" });
  vm.runInNewContext(tierSrc, ctx, { filename: "report-tier.js" });
  return {
    core: ctx.window.HEADNd30Core,
    xa: ctx.window.HEADReportXa,
    tier: ctx.window.HEADReportTier,
  };
}

const ENGLISH_MONTH_RE = /\b(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\b/i;
const ISO_DATE_RE = /\b\d{4}-\d{2}-\d{2}\b/;

function assertDocxChartsAndDates(docxParts, label, { minCharts = 1 } = {}) {
  const names = Object.keys(docxParts);
  const chartParts = names.filter((n) => /^word\/charts\/chart\d+\.xml$/.test(n)).sort();
  assert.ok(chartParts.length >= minCharts, `${label}: cần ít nhất ${minCharts} biểu đồ DrawingML trong word/charts/, thực tế ${chartParts.length}`);

  const mediaParts = names.filter((n) => n.startsWith("word/media/"));
  assert.equal(mediaParts.length, 0, `${label}: không được dùng ảnh biểu đồ trong word/media/ (tìm thấy: ${mediaParts.join(", ")})`);

  const ctXml = docxParts["[Content_Types].xml"].toString("utf8");
  const docRelsXml = docxParts["word/_rels/document.xml.rels"].toString("utf8");
  const docXml = docxParts["word/document.xml"].toString("utf8");
  const docText = extractDocxPlainText(docXml);

  assert.ok(!ISO_DATE_RE.test(docText), `${label}: document.xml còn chuỗi ngày ISO yyyy-mm-dd`);
  assert.ok(!ENGLISH_MONTH_RE.test(docText), `${label}: document.xml còn tên tháng tiếng Anh`);
  assert.ok(!/\bQ[1-4]\/\d{4}\b/.test(docText), `${label}: document.xml còn nhãn quý dạng Qn/YYYY thay vì Quý n/YYYY`);

  for (let i = 0; i < chartParts.length; i++) {
    const idx = i + 1;
    const cPath = `word/charts/chart${idx}.xml`;
    const cRelPath = `word/charts/_rels/chart${idx}.xml.rels`;
    const embPath = `word/embeddings/Microsoft_Excel_Worksheet${idx}.xlsx`;

    assert.ok(docxParts[cPath], `${label}: thiếu ${cPath}`);
    assert.ok(docxParts[cRelPath], `${label}: thiếu ${cRelPath}`);
    assert.ok(docxParts[embPath], `${label}: thiếu workbook nhúng ${embPath}`);

    const cXml = docxParts[cPath].toString("utf8");
    assertValidXml(cXml, `${label} ${cPath}`);
    assertValidXml(docxParts[cRelPath].toString("utf8"), `${label} ${cRelPath}`);
    assert.ok(!cXml.includes("majorGridlines"), `${label} ${cPath}: không được có c:majorGridlines`);
    assert.ok(!cXml.includes("minorGridlines"), `${label} ${cPath}: không được có c:minorGridlines`);
    assert.ok(cXml.includes("Times New Roman"), `${label} ${cPath}: thiếu font Times New Roman`);
    assert.ok(cXml.includes('val="vi-VN"'), `${label} ${cPath}: thiếu ngôn ngữ vi-VN`);
    assert.ok(cXml.includes("<c:numCache>"), `${label} ${cPath}: thiếu cache số c:numCache`);
    assert.ok(cXml.includes("<c:externalData "), `${label} ${cPath}: thiếu c:externalData trỏ tới workbook nhúng`);
    const dLblsBlocks = [...cXml.matchAll(/<c:dLbls>([\s\S]*?)<\/c:dLbls>/g)];
    assert.ok(dLblsBlocks.length >= 1, `${label} ${cPath}: thiếu c:dLbls`);
    for (const [, blk] of dLblsBlocks) {
      assert.match(blk, /<c:numFmt formatCode="[^"]+;;" sourceLinked="0"\/>/, `${label} ${cPath}: nhãn dữ liệu phải có định dạng ẩn số 0 (kết thúc bằng ;;)`);
    }
    assert.ok(ctXml.includes(`/word/charts/chart${idx}.xml`), `${label}: [Content_Types].xml thiếu Override cho chart${idx}.xml`);
    assert.ok(docRelsXml.includes(`charts/chart${idx}.xml`), `${label}: document.xml.rels thiếu rel cho chart${idx}.xml`);

    // Verify embedded Excel workbook is valid and readable by SheetJS
    const embWb = XLSX.read(docxParts[embPath], { type: "buffer" });
    assert.ok(embWb.SheetNames.includes("Sheet1"), `${label} ${embPath}: thiếu Sheet1`);
    const embRows = XLSX.utils.sheet_to_json(embWb.Sheets.Sheet1, { header: 1, defval: "" });
    assert.ok(embRows.length >= 2, `${label} ${embPath}: workbook nhúng không có dữ liệu`);
  }
}

function assertXlsxChartsAndGridlines(xlsxParts, wb, label, { minCharts = 1 } = {}) {
  const names = Object.keys(xlsxParts);
  const chartParts = names.filter((n) => /^xl\/charts\/chart\d+\.xml$/.test(n)).sort();
  assert.ok(chartParts.length >= minCharts, `${label} XLSX: cần ít nhất ${minCharts} biểu đồ gốc xl/charts/chart*.xml, thực tế ${chartParts.length}`);
  assert.ok(names.some((n) => /^xl\/drawings\/drawing\d+\.xml$/.test(n)), `${label} XLSX: thiếu xl/drawings/drawing*.xml`);

  const sheet1Xml = xlsxParts["xl/worksheets/sheet1.xml"].toString("utf8");
  assert.ok(sheet1Xml.includes('showGridLines="0"'), `${label} XLSX: sheet báo cáo đầu tiên phải tắt gridline (showGridLines="0")`);

  for (const cp of chartParts) {
    const cXml = xlsxParts[cp].toString("utf8");
    assertValidXml(cXml, `${label} XLSX ${cp}`);
    assert.ok(!cXml.includes("majorGridlines"), `${label} XLSX ${cp}: không được có majorGridlines`);
    assert.ok(!cXml.includes("minorGridlines"), `${label} XLSX ${cp}: không được có minorGridlines`);
    assert.ok(cXml.includes("Times New Roman"), `${label} XLSX ${cp}: thiếu font Times New Roman`);
    const dLblsBlocks = [...cXml.matchAll(/<c:dLbls>([\s\S]*?)<\/c:dLbls>/g)];
    assert.ok(dLblsBlocks.length >= 1, `${label} XLSX ${cp}: thiếu c:dLbls`);
    for (const [, blk] of dLblsBlocks) {
      assert.match(blk, /<c:numFmt formatCode="[^"]+;;" sourceLinked="0"\/>/, `${label} XLSX ${cp}: nhãn dữ liệu phải có định dạng ẩn số 0 (kết thúc bằng ;;)`);
    }
  }

  // Verify at least one real Date cell with dd/mm/yyyy on the report sheet
  const firstSheet = wb.Sheets[wb.SheetNames[0]];
  const dateCells = Object.entries(firstSheet)
    .filter(([k, cell]) => k[0] !== "!" && cell && cell.t === "d")
    .map(([, cell]) => cell);
  assert.ok(dateCells.length >= 1, `${label} XLSX: sheet báo cáo cần có ít nhất 1 ô ngày kiểu Date thật`);
  for (const cell of dateCells) {
    assert.equal(cell.z, "dd/mm/yyyy", `${label} XLSX: ô ngày phải có định dạng dd/mm/yyyy, nhận "${cell.z}"`);
  }
}

function unzipBuffer(rawBuf) {
  const buf = Buffer.isBuffer(rawBuf) ? rawBuf : Buffer.from(rawBuf);
  const out = {};
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65558); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  assert.ok(eocdOffset >= 0, "Invalid ZIP: missing EOCD");
  const cdCount = buf.readUInt16LE(eocdOffset + 10);
  let pos = buf.readUInt32LE(eocdOffset + 16);
  for (let i = 0; i < cdCount; i++) {
    assert.equal(buf.readUInt32LE(pos), 0x02014b50, "Invalid ZIP central directory signature");
    const method = buf.readUInt16LE(pos + 10);
    const compSize = buf.readUInt32LE(pos + 20);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localOffset = buf.readUInt32LE(pos + 42);
    const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString("utf8");
    pos += 46 + nameLen + extraLen + commentLen;

    assert.equal(buf.readUInt32LE(localOffset), 0x04034b50, "Invalid ZIP local header for " + name);
    const lNameLen = buf.readUInt16LE(localOffset + 26);
    const lExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const raw = buf.subarray(dataStart, dataStart + compSize);
    if (method === 0) out[name] = raw;
    else if (method === 8) out[name] = zlib.inflateRawSync(raw);
    else throw new Error("Unsupported ZIP compression method " + method + " for " + name);
  }
  return out;
}

// Strict XML well-formedness validator (tags balanced, valid entities, no raw unescaped '<' in text/attr)
function assertValidXml(xml, label) {
  assert.ok(typeof xml === "string" && xml.length > 0, label + ": empty XML");
  const stripped = xml
    .replace(/^<\?xml[^?]*\?>\s*/, "")
    .replace(/<!--[\s\S]*?-->/g, "");
  const stack = [];
  const tokenRe = /<\/?([A-Za-z_][\w:.-]*)((?:\s+[A-Za-z_][\w:.-]*\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>/g;
  let lastIndex = 0;
  let match;
  while ((match = tokenRe.exec(stripped)) !== null) {
    const textBetween = stripped.slice(lastIndex, match.index);
    assert.ok(!textBetween.includes("<") && !textBetween.includes(">"), `${label}: malformed angle bracket near index ${match.index}`);
    const badAmp = textBetween.replace(/&(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);/g, "");
    assert.ok(!badAmp.includes("&"), `${label}: unescaped ampersand in text near index ${match.index}`);
    lastIndex = tokenRe.lastIndex;

    const full = match[0];
    const tag = match[1];
    const selfClose = match[3] === "/";
    if (full.startsWith("</")) {
      const open = stack.pop();
      assert.equal(open, tag, `${label}: mismatched closing tag </${tag}>, expected </${open || "NONE"}>`);
    } else if (!selfClose) {
      stack.push(tag);
    }
  }
  const trailing = stripped.slice(lastIndex).trim();
  assert.equal(trailing, "", `${label}: unexpected trailing content after root element`);
  assert.equal(stack.length, 0, `${label}: unclosed XML tags: ${stack.join(", ")}`);
}

function decodeXmlEntities(s) {
  return String(s || "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function extractDocxPlainText(docXml) {
  return [...docXml.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)]
    .map((m) => decodeXmlEntities(m[1]))
    .join(" ");
}

const BAIT_PII = [
  "NGUYỄN VĂN MỒI THỬ",
  "Trần Thị Bí Mật",
  "079091009999",
  "212345678",
  "DN4792109876543",
  "BN-99887766",
  "0909888777",
  "Số 99 Đường Bí Mật, Tổ 12, Khu phố 5",
];

function attachBaitPii(payload) {
  return {
    ...payload,
    hoTen: BAIT_PII[0],
    patientName: BAIT_PII[1],
    cccd: BAIT_PII[2],
    cmnd: BAIT_PII[3],
    bhyt: BAIT_PII[4],
    maBn: BAIT_PII[5],
    dienThoai: BAIT_PII[6],
    diaChi: BAIT_PII[7],
    records: [
      {
        hoTen: BAIT_PII[0],
        cccd: BAIT_PII[2],
        cmnd: BAIT_PII[3],
        bhyt: BAIT_PII[4],
        maBn: BAIT_PII[5],
        phone: BAIT_PII[6],
        address: BAIT_PII[7],
      },
    ],
    info: {
      ...payload.info,
      hoTen: BAIT_PII[0],
      cccd: BAIT_PII[2],
    },
    kpis: {
      ...payload.kpis,
      hoTen: BAIT_PII[1],
      bhyt: BAIT_PII[4],
      phone: BAIT_PII[6],
    },
  };
}

function makeBasePayload(tier) {
  const base = {
    tier,
    exportDateObj: new Date("2026-12-09T10:00:00Z"),
    info: {
      hivSourceName: "HIV_INFO_DATA_mau.xlsx",
      hmedLoaded: true,
      hmedLinked: tier === "TINH",
      tt05Loaded: true,
      dataCutoffDate: "30/11/2026",
      dataCutoffIso: "2026-11-30",
      periodLabel: "2022–2026 (Tháng 1–12)",
      comparisonLabel: "Cùng khoảng tháng 1–11",
      milestoneDate: "30/11/2026",
      milestoneIso: "2026-11-30",
      filters: [["Giới tính", "Nam, Nữ"]],
      secondaryRemovedInScope: 15,
      secondaryRemovedTotal: 20,
      dupTotal: 14,
      dupCCCD: 8,
      dupCMND: 4,
      dupXNKD: 2,
      dedupUnmergedCount: 3,
    },
    kpis: {
      total: 12345,
      alive: 9876,
      dead: 2400,
      unknown: 69,
      new12: 543,
      new12Range: "01/12/2025 – 30/11/2026",
      popVal: 13800000,
      popSource: "dân số TB 2025 (Cục Thống kê)",
      ratePer100k: "71,6",
      artN: 8888,
      artPct: "90,0%",
      connected: 9100,
      missingDx: 12,
      missingArvStart: 5,
      artUnknown: 11,
      notes: "69 ca tử vong không rõ ngày · 12 hồ sơ thiếu/sai ngày XNKĐ",
    },
    quality: {
      partA: {
        headers: ["Chỉ số", "Số hồ sơ", "Mẫu số", "Tỷ lệ"],
        rows: [
          ["Thiếu cả CMND/CCCD", 120, 9876, "1,2%"],
          ["Sai định dạng CCCD", 15, 9756, "0,2%"],
          ["Thiếu Xã/Phường hiện tại", 8, 9876, "0,1%"],
        ],
      },
      partB: {
        headers: ["Chỉ số", "Số hồ sơ / tỷ lệ"],
        rows: [
          ["Được làm XNNM (KQ XN sinh phẩm nhanh: Nhiễm mới/Nhiễm lâu)", 410],
          ["1. Tỷ lệ BN lao hoặc nghi ngờ AIDS đồng ý làm XNNM", "12,2%"],
          ["4. Số RTRI (+) thiếu kết luận nhiễm mới (tỷ lệ)", "3,5%"],
        ],
      },
      partC: {
        headers: ["Chỉ số", "Số hồ sơ"],
        rows: [
          ["1. Không có thực tế nhưng có số CCCD/CMND/BHYT", 21],
          ["2. Đối tượng nguy cơ không phù hợp với đường lây truyền", 9],
          ["Hồ sơ có ít nhất 1 lỗi logic", 30],
        ],
      },
    },
    problems: [
      {
        code: "XU_HUONG_TONG",
        level: "red",
        group: "Xu hướng",
        fact: "Ca HIV mới phát hiện trong kỳ 2026 TĂNG 24% so với 2025 (543 so với 438 ca).",
        question: "Thay đổi do số người được xét nghiệm thay đổi hay do tỷ lệ dương tính thay đổi?",
      },
      {
        code: "LOI_LOGIC",
        level: "yellow",
        group: "Chất lượng",
        fact: "30 hồ sơ dữ liệu thô còn sống có ít nhất 1 cờ logic cần xác minh (0,3%).",
        question: "Lỗi do nhập liệu hay do dữ liệu nguồn? Ưu tiên xác minh loại lỗi nào trước?",
      },
    ],
  };

  if (tier === "TINH") {
    return {
      ...base,
      provinceName: "TP. Hồ Chí Minh",
      provinceCode: "79",
      institute: { id: "IPHCM", name: "Viện Pasteur TP. Hồ Chí Minh", shortName: "Viện Pasteur TP.HCM" },
      comparison: {
        mode: "TINH",
        localLabel: "Hồ Chí Minh (theo bộ lọc)",
        localAlive: 9876,
        localDead: 2400,
        milestoneDate: "30/11/2026",
        national: { hasData: true, label: "Cả nước", alive: 245000, dead: 115000, refDateLabel: "31/10/2026", diffDays: 30 },
        region: { hasData: true, label: "KVPN (Pasteur TP.HCM)", alive: 82000, dead: 31000, refDateLabel: "15/11/2026", diffDays: 15 },
        missing: false,
        periodNote: "Số liệu Cả nước lệch 30 ngày; Khu vực lệch 15 ngày.",
      },
      yearly5: {
        comparisonLabel: "Cùng khoảng tháng 1–11",
        overview: {
          headers: ["Năm", "Mới phát hiện", "Tử vong", "TV/MPH"],
          rows: [
            ["2022", 400, 90, "0,225"],
            ["2023", 420, 85, "0,202"],
            ["2024", 430, 80, "0,186"],
            ["2025", 438, 75, "0,171"],
            ["2026*", 543, 70, "0,129"],
          ],
        },
        bySex: {
          headers: ["Nhóm", "2022 n", "2022 %", "2023 n", "2023 %", "2024 n", "2024 %", "2025 n", "2025 %", "2026* n", "2026* %"],
          rows: [
            ["Nam", 320, "80,0%", 340, "81,0%", 350, "81,4%", 360, "82,2%", 450, "82,9%"],
            ["Nữ", 80, "20,0%", 80, "19,0%", 80, "18,6%", 78, "17,8%", 93, "17,1%"],
          ],
        },
        byRoute: {
          headers: ["Nhóm", "2022 n", "2022 %", "2023 n", "2023 %", "2024 n", "2024 %", "2025 n", "2025 %", "2026* n", "2026* %"],
          rows: [
            ["Tình dục", 350, "87,5%", 370, "88,1%", 380, "88,4%", 390, "89,0%", 490, "90,2%"],
            ["Đường máu", 40, "10,0%", 40, "9,5%", 40, "9,3%", 38, "8,7%", 43, "7,9%"],
          ],
        },
        byRisk: {
          headers: ["Nhóm", "2022 n", "2022 %", "2023 n", "2023 %", "2024 n", "2024 %", "2025 n", "2025 %", "2026* n", "2026* %"],
          rows: [
            ["MSM", 210, "52,5%", 230, "54,8%", 240, "55,8%", 255, "58,2%", 330, "60,8%"],
            ["Tình dục khác giới", 140, "35,0%", 140, "33,3%", 140, "32,6%", 135, "30,8%", 160, "29,5%"],
          ],
        },
      },
      distribution: {
        byRegion: [
          { name: "KV TP.HCM", total: 9500, alive: 7600, dead: 1850, pct: "77,0%" },
          { name: "KV Bình Dương", total: 1845, alive: 1476, dead: 350, pct: "14,9%" },
          { name: "KV Bà Rịa - Vũng Tàu", total: 1000, alive: 800, dead: 200, pct: "8,1%" },
        ],
        top5Communes: [
          { name: "Phường Cầu Ông Lãnh", total: 420, alive: 330, dead: 88 },
          { name: "Phường Bến Thành", total: 315, alive: 250, dead: 64 },
          { name: "Phường An Lạc", total: 290, alive: 230, dead: 59 },
          { name: "Phường Tân Định", total: 240, alive: 190, dead: 48 },
          { name: "Xã Bình Chánh", total: 210, alive: 170, dead: 40 },
        ],
      },
      cascade959595: {
        available: true,
        sourceKind: "linked",
        sourceLabel: "Bản ghi sau ghép HIV INFO – HMED",
        sourceSummary: "Bản ghi sau ghép HIV INFO – HMED (HMED: 8.500 · bổ sung từ HIV INFO: 388)",
        cutoffDate: "30/11/2026",
        periodLabel: "",
        estimate: 10800,
        aliveHivInfo: 9876,
        treated: 8888,
        viralTested: 8200,
        suppressed: 7999,
        first95: "91,4%",
        second95: "90,0%",
        coverage: "92,3%",
        third95: "90,0%",
        notes: [],
      },
      phcr: {
        available: true,
        evalMonthVi: "11/2026",
        sdLabel: "SD mẫu (n−1)",
        excessOverMean: 2,
        hasSufficientBaseline: true,
        insufficientBaselineMessage: "",
        alertedCommunes: [
          { commune: "Phường Cầu Ông Lãnh", level: "red", X: 28, mu: 14.33, sd: 2.52, threshold: 19.37, monthT: 5 },
          { commune: "Phường An Lạc", level: "yellow", X: 16, mu: 12.0, sd: 2.0, threshold: 16.0, monthT: 3 },
        ],
        totalAlertedCommunes: 2,
        totalRed: 1,
        totalYellow: 1,
      },
    };
  }

  if (tier === "VIEN") {
    return {
      ...base,
      institute: { id: "IPHCM", name: "Viện Pasteur TP. Hồ Chí Minh", shortName: "Viện Pasteur TP.HCM", regionLabel: "Miền Nam", provinceCount: 8 },
      comparison: {
        mode: "VIEN",
        localLabel: "KVPN (Pasteur TP.HCM)",
        localAlive: 9876,
        localDead: 2400,
        milestoneDate: "30/11/2026",
        national: { hasData: true, label: "Cả nước", alive: 245000, dead: 115000, refDateLabel: "31/10/2026", diffDays: 30 },
        region: null,
        missing: false,
        periodNote: "Cả nước lệch 30 ngày so với mốc báo cáo.",
      },
      provinceTable: {
        rows: [
          { province: "TP. Hồ Chí Minh", total: 8000, alive: 6400, dead: 1550, new12: 350, ratePer100k: "46,4", artN: 5760, artPct: "90,0%" },
          { province: "Đồng Nai", total: 4345, alive: 3476, dead: 850, new12: 193, ratePer100k: "77,4", artN: 3128, artPct: "90,0%" },
        ],
        totals: { total: 12345, alive: 9876, dead: 2400, new12: 543, ratePer100k: "54,0", artN: 8888, artPct: "90,0%" },
        missingProvinces: ["Tây Ninh", "Cà Mau"],
      },
      cascade959595: {
        available: true,
        sourceKind: "tt05",
        sourceLabel: "Số báo cáo TT05 (Bảng 4)",
        sourceSummary: "Số báo cáo TT05 (Bảng 4) · Kỳ Q3/2026 · Tỉnh: TP. Hồ Chí Minh, Đồng Nai",
        cutoffDate: "30/11/2026",
        periodLabel: "Q3/2026",
        estimate: null,
        aliveHivInfo: 9876,
        treated: 8700,
        viralTested: 8100,
        suppressed: 7900,
        first95: "—",
        second95: "88,1%",
        coverage: "93,1%",
        third95: "90,8%",
        notes: ["Số liệu điều trị lấy từ báo cáo tổng hợp TT05 (Bảng 4)."],
      },
      phcr: {
        available: true,
        evalMonthVi: "11/2026",
        sdLabel: "SD mẫu (n−1)",
        excessOverMean: 2,
        hasSufficientBaseline: true,
        insufficientBaselineMessage: "",
        // Bait commune name that MUST NOT appear in VIEN output!
        alertedCommunes: [
          { commune: "XA_BI_MAT_KHONG_DUOC_HIEN_VIEN", level: "red", X: 99, mu: 5, sd: 1, threshold: 7, monthT: 10 },
        ],
        provinceSummary: [
          { province: "TP. Hồ Chí Minh", alertCount: 4, totalCommunesWithCases: 120, redCount: 2, yellowCount: 2, pctAlerted: "3,3%" },
          { province: "Đồng Nai", alertCount: 2, totalCommunesWithCases: 80, redCount: 1, yellowCount: 1, pctAlerted: "2,5%" },
        ],
        totalAlertedCommunes: 6,
        totalRed: 3,
        totalYellow: 3,
      },
    };
  }

  // TW
  return {
    ...base,
    comparison: {
      mode: "TW",
      localLabel: "Toàn quốc (theo bộ lọc)",
      localAlive: 9876,
      localDead: 2400,
      milestoneDate: "30/11/2026",
      national: null,
      region: null,
      missing: true,
      missingNote: "Chưa nhập số đối chiếu cả nước.",
    },
    instituteTable: {
      rows: [
        { id: "NIHE", name: "Viện Vệ sinh dịch tễ Trung ương", assignedProvinces: 18, activeProvinces: 2, total: 4000, alive: 3200, dead: 780, new12: 180, ratePer100k: "36,1", artPct: "89,5%", sharePct: "32,4%" },
        { id: "IPNT", name: "Viện Pasteur Nha Trang", assignedProvinces: 5, activeProvinces: 1, total: 1000, alive: 800, dead: 190, new12: 43, ratePer100k: "26,1", artPct: "91,0%", sharePct: "8,1%" },
        { id: "TIHE", name: "Viện Vệ sinh dịch tễ Tây Nguyên", assignedProvinces: 3, activeProvinces: 1, total: 845, alive: 676, dead: 160, new12: 30, ratePer100k: "23,7", artPct: "88,0%", sharePct: "6,8%" },
        { id: "IPHCM", name: "Viện Pasteur TP. Hồ Chí Minh", assignedProvinces: 8, activeProvinces: 1, total: 6500, alive: 5200, dead: 1270, new12: 290, ratePer100k: "37,7", artPct: "90,5%", sharePct: "52,7%" },
      ],
      totals: { assignedProvinces: 34, activeProvinces: 5, total: 12345, alive: 9876, dead: 2400, new12: 543, ratePer100k: "34,2", artPct: "90,0%" },
    },
    provinceTable: {
      rows: [
        { province: "TP. Hồ Chí Minh", total: 6500, alive: 5200, dead: 1270, new12: 290, ratePer100k: "37,7", artN: 4706, artPct: "90,5%" },
        { province: "Hà Nội", total: 4000, alive: 3200, dead: 780, new12: 180, ratePer100k: "36,1", artN: 2864, artPct: "89,5%" },
        { province: "Đà Nẵng", total: 1000, alive: 800, dead: 190, new12: 43, ratePer100k: "26,1", artN: 728, artPct: "91,0%" },
        { province: "Đắk Lắk", total: 845, alive: 676, dead: 160, new12: 30, ratePer100k: "23,7", artN: 595, artPct: "88,0%" },
      ],
      totals: { total: 12345, alive: 9876, dead: 2400, new12: 543, ratePer100k: "34,2", artN: 8888, artPct: "90,0%" },
      missingProvinces: ["Cao Bằng", "Lai Châu"],
    },
    cascade959595: { available: false }, // Test "chưa có dữ liệu" path
    phcr: {
      available: true,
      evalMonthVi: "11/2026",
      sdLabel: "SD mẫu (n−1)",
      excessOverMean: 2,
      hasSufficientBaseline: true,
      insufficientBaselineMessage: "",
      alertedCommunes: [
        { commune: "XA_BI_MAT_KHONG_DUOC_HIEN_TW", level: "red", X: 99, mu: 5, sd: 1, threshold: 7, monthT: 10 },
      ],
      provinceSummary: [
        { province: "TP. Hồ Chí Minh", alertCount: 5, totalCommunesWithCases: 120, redCount: 3, yellowCount: 2, pctAlerted: "4,2%" },
        { province: "Hà Nội", alertCount: 3, totalCommunesWithCases: 110, redCount: 1, yellowCount: 2, pctAlerted: "2,7%" },
      ],
      totalAlertedCommunes: 8,
      totalRed: 4,
      totalYellow: 4,
    },
  };
}

function extractDocxHeaderBlock(docXml) {
  const firstSecIdx = docXml.indexOf("I. Thông tin chung");
  assert.ok(firstSecIdx > 0, "document.xml missing 'I. Thông tin chung'");
  const headXml = docXml.slice(0, firstSecIdx);
  const tblMatch = headXml.match(/<w:tbl\b[^>]*>[\s\S]*?<\/w:tbl>/);
  assert.ok(tblMatch, "document.xml missing header table");
  const rows = [...tblMatch[0].matchAll(/<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/g)].map((rm) =>
    [...rm[1].matchAll(/<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/g)].map((cm) => extractDocxPlainText(cm[1]).trim()),
  );
  const afterTbl = headXml.slice(tblMatch.index + tblMatch[0].length);
  return {
    fullText: extractDocxPlainText(headXml),
    tableRows: rows,
    afterTableText: extractDocxPlainText(afterTbl),
  };
}

function extractXlsxHeaderText(sheet) {
  const aoa = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
  const sec1Idx = aoa.findIndex((r) => String(r[0] || "").trim().toUpperCase().startsWith("I. THÔNG TIN CHUNG"));
  assert.ok(sec1Idx > 0, "Excel sheet missing 'I. THÔNG TIN CHUNG'");
  const hdrRows = aoa.slice(0, sec1Idx);
  const leftText = hdrRows.map((r) => String(r[0] || "").trim()).filter(Boolean).join(" ");
  const rightText = hdrRows
    .map((r) => r.slice(1).map((v) => String(v || "").trim()).filter(Boolean).join(" "))
    .filter(Boolean)
    .join(" ");
  return leftText + " " + rightText;
}

function run() {
  const { tier: reportTier, xa: reportXa } = loadReportModules();

  // 0. Check no localStorage in report modules & tiers.json moved 3 reports to available
  for (const rel of [
    "src/modules/report/nd30-core.js",
    "src/modules/report-xa/report-xa.js",
    "src/modules/report-tier/report-tier.js",
  ]) {
    const src = fs.readFileSync(path.join(root, rel), "utf8");
    assert.ok(!/\b(?:localStorage|sessionStorage)\b/.test(src), rel + " must not use localStorage/sessionStorage");
  }
  const tiersJson = JSON.parse(fs.readFileSync(path.join(root, "src", "tiers", "tiers.json"), "utf8"));
  assert.ok(tiersJson.tiers.TINH.reports.available.some((r) => r.id === "bao_cao_dinh_ky_cdc_word"), "TINH must have bao_cao_dinh_ky_cdc_word in available");
  assert.ok(!tiersJson.tiers.TINH.reports.missing.some((r) => r.id === "bao_cao_dinh_ky_cdc_word"), "TINH must remove bao_cao_dinh_ky_cdc_word from missing");
  assert.ok(tiersJson.tiers.VIEN.reports.available.some((r) => r.id === "bao_cao_tong_hop_vien"), "VIEN must have bao_cao_tong_hop_vien in available");
  assert.ok(!tiersJson.tiers.VIEN.reports.missing.some((r) => r.id === "bao_cao_tong_hop_vien"), "VIEN must remove bao_cao_tong_hop_vien from missing");
  assert.ok(tiersJson.tiers.TW.reports.available.some((r) => r.id === "bao_cao_tong_hop_quoc_gia"), "TW must have bao_cao_tong_hop_quoc_gia in available");
  assert.ok(!tiersJson.tiers.TW.reports.missing.some((r) => r.id === "bao_cao_tong_hop_quoc_gia"), "TW must remove bao_cao_tong_hop_quoc_gia from missing");

  // 1. Check XA report has no "dự thảo", blank NĐ30 formal header ("......"), native Word & Excel charts
  const xaPayload = {
    communeName: "Phường Cầu Ông Lãnh",
    provinceName: "TP. Hồ Chí Minh",
    periodLabel: "2022–2026",
    cutoffDate: "30/11/2026",
    cutoffIso: "2026-11-30",
    exportDateObj: new Date("2026-12-09T10:00:00Z"),
    kpis: { total: 100, alive: 80, dead: 20, new12: 5, new12Range: "01/12/2025 – 30/11/2026", artN: 72, artPct: "90,0%" },
    yearly5: [
      { year: 2022, label: "2022", male: 3, female: 1, total: 4 },
      { year: 2023, label: "2023", male: 5, female: 2, total: 7 },
      { year: 2024, label: "2024", male: 4, female: 2, total: 6 },
      { year: 2025, label: "2025", male: 6, female: 1, total: 7 },
      { year: 2026, label: "2026*", male: 4, female: 0, total: 4 },
    ],
    phcr: { available: false },
    review: { htctCount: 2, missingIdCount: 1, logicErrorCount: 0, dupCount: 0 },
  };
  assert.equal(reportXa.formatParentHeader(), "ỦY BAN NHÂN DÂN XÃ/PHƯỜNG ......");
  assert.equal(reportXa.formatUnitHeader(), "TRẠM Y TẾ XÃ/PHƯỜNG ......");
  const xaDoc = unzipBuffer(reportXa.buildDocxBytes(xaPayload, XLSX));
  const xaDocXml = xaDoc["word/document.xml"].toString("utf8");
  const xaCoreXml = xaDoc["docProps/core.xml"].toString("utf8");
  assertValidXml(xaDocXml, "XA document.xml");
  assertValidXml(xaCoreXml, "XA core.xml");
  assert.ok(!/dự\s*thảo/i.test(xaDocXml), "XA Word must not contain 'dự thảo'");
  assertDocxChartsAndDates(xaDoc, "XA", { minCharts: 1 });
  const xaHdr = extractDocxHeaderBlock(xaDocXml);
  assert.ok(xaHdr.fullText.includes("ỦY BAN NHÂN DÂN XÃ/PHƯỜNG ......"), "XA header missing ỦY BAN NHÂN DÂN XÃ/PHƯỜNG ......");
  assert.ok(xaHdr.fullText.includes("TRẠM Y TẾ XÃ/PHƯỜNG ......"), "XA header missing TRẠM Y TẾ XÃ/PHƯỜNG ......");
  assert.ok(xaHdr.tableRows[1][0].includes("/BC-TYT"), "XA header missing /BC-TYT");
  assert.equal(xaHdr.tableRows[1][1], "......, ngày ... tháng ... năm 20...", "XA place/date line mismatch");
  assert.ok(
    xaHdr.afterTableText.includes("Tình hình dịch HIV/AIDS trên địa bàn xã/phường ...... đến ngày 30/11/2026"),
    "XA trích yếu mismatch",
  );
  assert.ok(xaHdr.fullText.includes("......"), "XA header must contain ......");
  for (const localTok of ["Cầu Ông Lãnh", "Hồ Chí Minh"]) {
    assert.ok(!xaHdr.fullText.toLocaleLowerCase("vi-VN").includes(localTok.toLocaleLowerCase("vi-VN")), `XA header leaked local name: ${localTok}`);
    assert.ok(!xaCoreXml.toLocaleLowerCase("vi-VN").includes(localTok.toLocaleLowerCase("vi-VN")), `XA core.xml leaked local name: ${localTok}`);
  }
  const xaDocText = extractDocxPlainText(xaDocXml);
  assert.ok(xaDocText.includes("Phường Cầu Ông Lãnh") && xaDocText.includes("TP. Hồ Chí Minh"), "XA data section (Mục I) must keep commune/province names");
  assert.ok(xaDocText.includes("- UBND xã/phường ...... (để b/c);"), "XA Nơi nhận must use xã/phường ......");
  const xaWordChartXml = xaDoc["word/charts/chart1.xml"].toString("utf8");
  assert.ok(xaWordChartXml.includes('formatCode="#,##0;-#,##0;;"'), "XA Word chart phải dùng định dạng nhãn ẩn số 0 #,##0;-#,##0;;");
  assert.ok(xaWordChartXml.includes('<c:dLbl><c:idx val="4"/><c:delete val="1"/></c:dLbl>'), "XA Word chart phải ẩn riêng nhãn điểm 0 (Nữ 2026)");
  const xaXlsxBytes = reportXa.buildXlsxBytes(XLSX, xaPayload);
  const xaXlsxParts = unzipBuffer(xaXlsxBytes);
  const xaWb = XLSX.read(Buffer.from(xaXlsxBytes), { type: "buffer", cellDates: true, cellNF: true });
  assertXlsxChartsAndGridlines(xaXlsxParts, xaWb, "XA", { minCharts: 1 });
  const xaXlsxHdrText = extractXlsxHeaderText(xaWb.Sheets.Bao_cao_tuyen_xa);
  assert.ok(xaXlsxHdrText.includes("ỦY BAN NHÂN DÂN") && xaXlsxHdrText.includes("XÃ/PHƯỜNG ......"), "XA XLSX header missing ỦY BAN NHÂN DÂN XÃ/PHƯỜNG ......");
  assert.ok(xaXlsxHdrText.includes("TRẠM Y TẾ"), "XA XLSX header missing TRẠM Y TẾ");
  assert.ok(xaXlsxHdrText.includes("......, ngày ... tháng ... năm 20..."), "XA XLSX header missing blank place/date");
  assert.ok(
    xaXlsxHdrText.includes("Tình hình dịch HIV/AIDS trên địa bàn xã/phường ...... đến ngày 30/11/2026"),
    "XA XLSX header missing blank trích yếu",
  );
  for (const localTok of ["Cầu Ông Lãnh", "Hồ Chí Minh"]) {
    assert.ok(!xaXlsxHdrText.toLocaleLowerCase("vi-VN").includes(localTok.toLocaleLowerCase("vi-VN")), `XA XLSX header leaked local name: ${localTok}`);
  }
  const xaExcelChartXml = xaXlsxParts["xl/charts/chart1.xml"].toString("utf8");
  assert.ok(xaExcelChartXml.includes('formatCode="#,##0;-#,##0;;"'), "XA Excel chart phải dùng định dạng nhãn ẩn số 0 #,##0;-#,##0;;");
  assert.ok(xaExcelChartXml.includes('<c:dLbl><c:idx val="4"/><c:delete val="1"/></c:dLbl>'), "XA Excel chart phải ẩn riêng nhãn điểm 0 (Nữ 2026)");
  // XA custom override check
  const xaCustomDoc = unzipBuffer(
    reportXa.buildDocxBytes(
      {
        ...xaPayload,
        headerOverride: {
          parentAgency: "ỦY BAN NHÂN DÂN PHƯỜNG TÙY CHỈNH",
          issuingAgency: "TRẠM Y TẾ PHƯỜNG TÙY CHỈNH",
          signerTitle: "PHÓ TRƯỞNG TRẠM",
          place: "Phường Tùy Chỉnh",
        },
      },
      XLSX,
    ),
  );
  const xaCustomText = extractDocxPlainText(xaCustomDoc["word/document.xml"].toString("utf8"));
  assert.ok(xaCustomText.includes("ỦY BAN NHÂN DÂN PHƯỜNG TÙY CHỈNH"), "XA override parentAgency not applied");
  assert.ok(xaCustomText.includes("TRẠM Y TẾ PHƯỜNG TÙY CHỈNH"), "XA override issuingAgency not applied");
  assert.ok(xaCustomText.includes("PHÓ TRƯỞNG TRẠM"), "XA override signerTitle not applied");
  assert.ok(xaCustomText.includes("Phường Tùy Chỉnh, ngày ... tháng ... năm 20..."), "XA override place not applied");

  const expectedByTier = {
    TINH: {
      docxFile: "Bao_cao_HIV_tuyen_tinh_20261209.docx",
      xlsxFile: "Bao_cao_HIV_tuyen_tinh_20261209.xlsx",
      headings: [
        "I. Thông tin chung",
        "II. Chỉ số chính",
        "III. So sánh Cả nước – Khu vực – Tỉnh",
        "IV. Ca mới phát hiện theo năm (5 năm gần nhất)",
        "V. Phân bố theo khu vực (tỉnh cũ) và 5 xã/phường cao nhất",
        "VI. Chuỗi 95-95-95",
        "VII. Cảnh báo dịch PHCR",
        "VIII. Chất lượng dữ liệu",
        "IX. Nhận xét, kiến nghị",
      ],
      mustContain: [
        "SỞ Y TẾ ......",
        "TRUNG TÂM KIỂM SOÁT BỆNH TẬT",
        "GIÁM ĐỐC",
        "......, ngày ... tháng ... năm 20...",
        "Tình hình dịch HIV/AIDS trên địa bàn tỉnh/thành phố ...... đến ngày 30/11/2026",
        "- UBND tỉnh/thành phố ...... (để b/c);",
        "- Sở Y tế ...... (để b/c);",
        "Đã gỡ 3 bản ghi",
        "12.345",
        "9.876",
        "2.400",
        "543",
        "71,6",
        "8.888 (90,0%)",
        "lệch 30 ngày",
        "lệch 15 ngày",
        "KV TP.HCM",
        "Phường Cầu Ông Lãnh",
        "Bản ghi sau ghép HIV INFO – HMED",
        "Đây là tín hiệu cảnh báo, cần xác minh.",
        "Thiếu cả CMND/CCCD",
      ],
      headerMustContain: [
        "SỞ Y TẾ ......",
        "TRUNG TÂM KIỂM SOÁT BỆNH TẬT",
        "/BC-KSBT",
        "......, ngày ... tháng ... năm 20...",
        "Tình hình dịch HIV/AIDS trên địa bàn tỉnh/thành phố ...... đến ngày 30/11/2026",
      ],
      headerForbidden: ["Hồ Chí Minh", "Cầu Ông Lãnh"],
      coreForbidden: ["Hồ Chí Minh", "Cầu Ông Lãnh"],
      mustNotContain: [],
      expectedSheets: ["Bao_cao", "Chi_so_chinh", "So_sanh_3_cap", "Ca_moi_gioi", "Ca_moi_duong_lay", "Ca_moi_doi_tuong", "Phan_bo_khu_vuc", "Top_5_xa", "Chuoi_95_95_95", "Canh_bao_PHCR", "CLDL_Thieu_TT", "CLDL_XNNM", "CLDL_Loi_logic", "Nhan_xet_Van_de"],
    },
    VIEN: {
      docxFile: "Bao_cao_HIV_khu_vuc_IPHCM_20261209.docx",
      xlsxFile: "Bao_cao_HIV_khu_vuc_IPHCM_20261209.xlsx",
      headings: [
        "I. Thông tin chung",
        "II. Chỉ số chính",
        "III. So sánh Khu vực với Cả nước",
        "IV. Tổng hợp số liệu theo từng tỉnh/thành phố thuộc khu vực Viện",
        "V. Chuỗi 95-95-95",
        "VI. Cảnh báo dịch PHCR theo tỉnh/thành phố",
        "VII. Chất lượng dữ liệu",
        "VIII. Nhận xét, kiến nghị",
      ],
      mustContain: [
        "BỘ Y TẾ",
        "VIỆN PASTEUR",
        "VIỆN TRƯỞNG",
        "......, ngày ... tháng ... năm 20...",
        "Tình hình dịch HIV/AIDS khu vực Viện Pasteur TP. Hồ Chí Minh phụ trách đến ngày 30/11/2026",
        "Đã gỡ 3 bản ghi",
        "12.345",
        "9.876",
        "Đồng Nai",
        "77,4",
        "Số báo cáo TT05 (Bảng 4)",
        "Quý 3/2026",
        "Đây là tín hiệu cảnh báo, cần xác minh.",
      ],
      headerMustContain: [
        "BỘ Y TẾ",
        "VIỆN PASTEUR",
        "......, ngày ... tháng ... năm 20...",
        "Tình hình dịch HIV/AIDS khu vực Viện Pasteur TP. Hồ Chí Minh phụ trách đến ngày 30/11/2026",
      ],
      headerForbidden: ["Đồng Nai", "Tây Ninh", "Cà Mau", "Hà Nội", "Khánh Hòa", "Đắk Lắk"],
      coreForbidden: ["Hồ Chí Minh", "Đồng Nai", "Tây Ninh", "Cà Mau"],
      mustNotContain: ["XA_BI_MAT_KHONG_DUOC_HIEN_VIEN"],
      expectedSheets: ["Bao_cao", "Chi_so_chinh", "So_sanh_KV_CN", "Theo_tinh_KV", "Chuoi_95_95_95", "PHCR_theo_tinh", "CLDL_Thieu_TT", "CLDL_XNNM", "CLDL_Loi_logic", "Nhan_xet_Van_de"],
    },
    TW: {
      docxFile: "Bao_cao_HIV_toan_quoc_20261209.docx",
      xlsxFile: "Bao_cao_HIV_toan_quoc_20261209.xlsx",
      headings: [
        "I. Thông tin chung",
        "II. Chỉ số chính",
        "III. So sánh số liệu toàn quốc (đối chiếu)",
        "IV. Tổng hợp theo 4 Viện khu vực (theo QĐ 1108/QĐ-BYT)",
        "V. Tổng hợp theo từng tỉnh/thành phố toàn quốc",
        "VI. Chuỗi 95-95-95",
        "VII. Cảnh báo dịch PHCR theo tỉnh/thành phố",
        "VIII. Chất lượng dữ liệu",
        "IX. Nhận xét, kiến nghị",
      ],
      mustContain: [
        "BỘ Y TẾ",
        "CỤC PHÒNG BỆNH",
        "CỤC TRƯỞNG",
        "......, ngày ... tháng ... năm 20...",
        "Tình hình dịch HIV/AIDS toàn quốc đến ngày 30/11/2026",
        "Viện Vệ sinh dịch tễ Trung ương",
        "Viện Pasteur Nha Trang",
        "Viện Vệ sinh dịch tễ Tây Nguyên",
        "Viện Pasteur TP. Hồ Chí Minh",
        "Hà Nội",
        "Đà Nẵng",
        "Đắk Lắk",
        "chưa có dữ liệu",
        "Đây là tín hiệu cảnh báo, cần xác minh.",
      ],
      headerMustContain: [
        "BỘ Y TẾ",
        "CỤC PHÒNG BỆNH",
        "/BC-PB",
        "......, ngày ... tháng ... năm 20...",
        "Tình hình dịch HIV/AIDS toàn quốc đến ngày 30/11/2026",
      ],
      headerForbidden: ["Hà Nội", "Hồ Chí Minh", "Đà Nẵng", "Đắk Lắk"],
      coreForbidden: ["Hà Nội", "Hồ Chí Minh", "Đà Nẵng", "Đắk Lắk"],
      mustNotContain: ["XA_BI_MAT_KHONG_DUOC_HIEN_TW"],
      expectedSheets: ["Bao_cao", "Chi_so_chinh", "So_sanh_Ca_nuoc", "Theo_4_Vien", "Theo_tinh_TQ", "Chuoi_95_95_95", "PHCR_theo_tinh", "CLDL_Thieu_TT", "CLDL_XNNM", "CLDL_Loi_logic", "Nhan_xet_Van_de"],
    },
  };

  for (const tierId of ["TINH", "VIEN", "TW"]) {
    const exp = expectedByTier[tierId];
    const payload = attachBaitPii(makeBasePayload(tierId));

    // Filename checks
    assert.equal(reportTier.getExportFilename(payload, "docx"), exp.docxFile, tierId + " docx filename mismatch");
    assert.equal(reportTier.getExportFilename(payload, "xlsx"), exp.xlsxFile, tierId + " xlsx filename mismatch");

    // 1. DOCX checks
    const docxBytes = reportTier.buildDocxBytes(payload, XLSX);
    assert.ok(docxBytes.length > 5000, tierId + " docx too small");
    const docxParts = unzipBuffer(docxBytes);
    for (const part of [
      "[Content_Types].xml",
      "_rels/.rels",
      "word/_rels/document.xml.rels",
      "word/document.xml",
      "word/styles.xml",
      "word/header1.xml",
      "word/header2.xml",
      "docProps/core.xml",
    ]) {
      assert.ok(docxParts[part], `${tierId} DOCX missing ${part}`);
      assertValidXml(docxParts[part].toString("utf8"), `${tierId} DOCX ${part}`);
    }
    const minCharts = 2;
    assertDocxChartsAndDates(docxParts, tierId, { minCharts });

    if (tierId === "TINH" || tierId === "VIEN") {
      const cmpChartXml = docxParts["word/charts/chart1.xml"].toString("utf8");
      assert.ok(cmpChartXml.includes('<c:barDir val="bar"/>'), `${tierId} DOCX chart1 (so sánh) phải là thanh ngang`);
      assert.match(cmpChartXml, /<c:numFmt formatCode="0\.00?%;-0\.00?%;;" sourceLinked="0"\/>/, `${tierId} DOCX chart1 (so sánh) phải dùng nhãn % ẩn số 0`);
      const cachedNums = [...cmpChartXml.matchAll(/<c:numCache>[\s\S]*?<\/c:numCache>/g)]
        .flatMap((m) => [...m[0].matchAll(/<c:v>([^<]+)<\/c:v>/g)].map((v) => Number(v[1])));
      assert.ok(cachedNums.length >= 2, `${tierId} DOCX chart1 phải có giá trị % trong numCache`);
      assert.ok(cachedNums.every((n) => Number.isFinite(n) && n >= 0 && n <= 1), `${tierId} DOCX chart1 phải vẽ tỷ trọng % (0..1), không vẽ số tuyệt đối: ${cachedNums.join(", ")}`);
      assert.ok(!cmpChartXml.includes("<c:v>245000</c:v>") && !cmpChartXml.includes("<c:v>82000</c:v>"), `${tierId} DOCX chart1 không được chứa số tuyệt đối của cả nước/khu vực`);
    }

    const docXml = docxParts["word/document.xml"].toString("utf8");
    const stylesXml = docxParts["word/styles.xml"].toString("utf8");
    const coreXml = docxParts["docProps/core.xml"].toString("utf8");
    const docText = extractDocxPlainText(docXml);

    // Formal NĐ30 header & core.xml checks: blank local names ("......"), no payload province/commune name
    const hdrBlock = extractDocxHeaderBlock(docXml);
    assert.ok(hdrBlock.fullText.includes("......"), `${tierId} DOCX formal header must contain ......`);
    assert.equal(hdrBlock.tableRows[1][1], "......, ngày ... tháng ... năm 20...", `${tierId} DOCX place/date must be blank`);
    for (const hTok of exp.headerMustContain) {
      assert.ok(hdrBlock.fullText.includes(hTok), `${tierId} DOCX formal header missing: ${hTok}`);
    }
    for (const badLocal of exp.headerForbidden) {
      assert.ok(
        !hdrBlock.fullText.toLocaleLowerCase("vi-VN").includes(badLocal.toLocaleLowerCase("vi-VN")),
        `${tierId} DOCX formal header leaked local name: ${badLocal}`,
      );
    }
    for (const badCore of exp.coreForbidden) {
      assert.ok(
        !coreXml.toLocaleLowerCase("vi-VN").includes(badCore.toLocaleLowerCase("vi-VN")),
        `${tierId} DOCX core.xml leaked local name: ${badCore}`,
      );
    }

    // NĐ30 geometry & font checks
    assert.ok(docXml.includes('w:w="11906"') && docXml.includes('w:h="16838"'), tierId + ": missing A4 page size");
    assert.ok(docXml.includes('w:top="1134"') && docXml.includes('w:left="1701"') && docXml.includes('w:right="1134"') && docXml.includes('w:bottom="1134"'), tierId + ": missing NĐ30 margins");
    assert.ok(docXml.includes("<w:titlePg/>"), tierId + ": missing titlePg for page numbers from page 2");
    assert.ok(docXml.includes("Times New Roman") && stylesXml.includes("Times New Roman"), tierId + ": missing Times New Roman");
    assert.ok(docText.includes("BÁO CÁO"), tierId + ": missing BÁO CÁO");
    assert.ok(docText.includes("Nơi nhận:"), tierId + ": missing Nơi nhận");

    for (const h of exp.headings) {
      assert.ok(docText.includes(h), `${tierId} DOCX missing heading: ${h}`);
    }
    for (const token of exp.mustContain) {
      assert.ok(docText.includes(token), `${tierId} DOCX missing expected content: ${token}`);
    }
    for (const forbidden of [...BAIT_PII, ...exp.mustNotContain]) {
      for (const [partName, raw] of Object.entries(docxParts)) {
        assert.ok(!raw.toString("utf8").includes(forbidden), `${tierId} DOCX ${partName} leaked forbidden token: ${forbidden}`);
      }
    }

    // 2. XLSX checks
    const xlsxBytes = reportTier.buildXlsxBytes(XLSX, payload);
    assert.ok((xlsxBytes.byteLength || xlsxBytes.length) > 2000, tierId + " xlsx too small");
    const xlsxParts = unzipBuffer(xlsxBytes);
    for (const [partName, raw] of Object.entries(xlsxParts)) {
      if (partName.endsWith(".xml") || partName.endsWith(".rels")) {
        assertValidXml(raw.toString("utf8"), `${tierId} XLSX ${partName}`);
      }
      for (const forbidden of [...BAIT_PII, ...exp.mustNotContain]) {
        assert.ok(!raw.toString("utf8").includes(forbidden), `${tierId} XLSX ${partName} leaked forbidden token: ${forbidden}`);
      }
    }
    const wb = XLSX.read(Buffer.from(xlsxBytes), { type: "buffer", cellDates: true, cellNF: true });
    assertXlsxChartsAndGridlines(xlsxParts, wb, tierId, { minCharts });
    if (tierId === "TINH" || tierId === "VIEN") {
      const cmpXlsxChartXml = xlsxParts["xl/charts/chart1.xml"].toString("utf8");
      assert.ok(cmpXlsxChartXml.includes('<c:barDir val="bar"/>'), `${tierId} XLSX chart1 (so sánh) phải là thanh ngang`);
      assert.match(cmpXlsxChartXml, /<c:numFmt formatCode="0\.00?%;-0\.00?%;;" sourceLinked="0"\/>/, `${tierId} XLSX chart1 (so sánh) phải dùng nhãn % ẩn số 0`);
      assert.ok(!cmpXlsxChartXml.includes("<c:v>245000</c:v>") && !cmpXlsxChartXml.includes("<c:v>82000</c:v>"), `${tierId} XLSX chart1 không được chứa số tuyệt đối của cả nước/khu vực`);
    }
    for (const sName of exp.expectedSheets) {
      assert.ok(wb.SheetNames.includes(sName), `${tierId} XLSX missing sheet: ${sName} (got ${wb.SheetNames.join(", ")})`);
    }
    const baoCaoAoa = XLSX.utils.sheet_to_json(wb.Sheets.Bao_cao, { header: 1, defval: "" });
    const baoCaoText = baoCaoAoa.flat().map((v) => String(v)).join(" ");
    const baoCaoHdrText = extractXlsxHeaderText(wb.Sheets.Bao_cao);
    assert.ok(baoCaoHdrText.includes("......"), `${tierId} XLSX Bao_cao header must contain ......`);
    for (const hTok of exp.headerMustContain) {
      assert.ok(baoCaoHdrText.includes(hTok), `${tierId} XLSX Bao_cao header missing: ${hTok}`);
    }
    for (const badLocal of exp.headerForbidden) {
      assert.ok(
        !baoCaoHdrText.toLocaleLowerCase("vi-VN").includes(badLocal.toLocaleLowerCase("vi-VN")),
        `${tierId} XLSX Bao_cao header leaked local name: ${badLocal}`,
      );
    }
    assert.ok(baoCaoText.includes("BÁO CÁO"), tierId + " XLSX Bao_cao missing BÁO CÁO");
    assert.ok(baoCaoText.includes("12345"), tierId + " XLSX Bao_cao missing KPI total 12345");
    assert.ok(baoCaoText.includes("9876"), tierId + " XLSX Bao_cao missing KPI alive 9876");
    assert.ok(baoCaoText.includes("Đây là tín hiệu cảnh báo, cần xác minh."), tierId + " XLSX Bao_cao missing PHCR disclaimer");
  }

  // 3. Verify comparison chart is omitted when no reference numbers exist (TINH without refs; TW with refs draws %)
  const tinhNoRefPayload = makeBasePayload("TINH");
  tinhNoRefPayload.comparison = {
    ...tinhNoRefPayload.comparison,
    national: null,
    region: null,
    missing: true,
    missingNote: "Chưa nhập số đối chiếu khu vực và cả nước.",
  };
  const tinhNoRefDocx = unzipBuffer(reportTier.buildDocxBytes(tinhNoRefPayload, XLSX));
  const tinhNoRefWordCharts = Object.keys(tinhNoRefDocx).filter((n) => /^word\/charts\/chart\d+\.xml$/.test(n));
  assert.equal(tinhNoRefWordCharts.length, 1, "TINH không có số tham chiếu: không vẽ biểu đồ so sánh (chỉ còn 1 biểu đồ 5 năm)");
  assert.ok(extractDocxPlainText(tinhNoRefDocx["word/document.xml"].toString("utf8")).includes("9.876"), "TINH không có số tham chiếu vẫn giữ bảng số");
  const tinhNoRefXlsx = unzipBuffer(reportTier.buildXlsxBytes(XLSX, tinhNoRefPayload));
  const tinhNoRefExcelCharts = Object.keys(tinhNoRefXlsx).filter((n) => /^xl\/charts\/chart\d+\.xml$/.test(n));
  assert.equal(tinhNoRefExcelCharts.length, 1, "TINH XLSX không có số tham chiếu: không vẽ biểu đồ so sánh (chỉ còn 1 biểu đồ 5 năm)");

  const twWithRefPayload = makeBasePayload("TW");
  twWithRefPayload.comparison = {
    ...twWithRefPayload.comparison,
    national: { hasData: true, label: "Cả nước", alive: 245000, dead: 115000, refDateLabel: "31/10/2026", diffDays: 30 },
    missing: false,
  };
  const twWithRefDocx = unzipBuffer(reportTier.buildDocxBytes(twWithRefPayload, XLSX));
  const twWithRefCharts = Object.keys(twWithRefDocx).filter((n) => /^word\/charts\/chart\d+\.xml$/.test(n));
  assert.equal(twWithRefCharts.length, 3, "TW có số đối chiếu cả nước phải vẽ đủ 3 biểu đồ");
  assert.ok(twWithRefDocx["word/charts/chart1.xml"].toString("utf8").includes('<c:barDir val="bar"/>'), "TW biểu đồ so sánh dùng thanh ngang %");
  assert.match(twWithRefDocx["word/charts/chart1.xml"].toString("utf8"), /0\.00?%;-0\.00?%;;/, "TW biểu đồ so sánh dùng nhãn % ẩn số 0");

  // 4. Test defaultHeaderConfig returns "......" defaults and custom headerOverride applies user input (all tiers)
  const defTinh = reportTier.defaultHeaderConfig("TINH", { provinceName: "TP. Hồ Chí Minh" });
  assert.equal(defTinh.parentAgency, "SỞ Y TẾ ......");
  assert.equal(defTinh.issuingAgency, "TRUNG TÂM KIỂM SOÁT BỆNH TẬT");
  assert.equal(defTinh.place, "......");
  const defVien = reportTier.defaultHeaderConfig("VIEN", {
    provinceName: "Đồng Nai",
    institute: { id: "IPHCM", name: "Viện Pasteur TP. Hồ Chí Minh" },
  });
  assert.equal(defVien.parentAgency, "BỘ Y TẾ");
  assert.equal(defVien.issuingAgency, "VIỆN PASTEUR TP. HỒ CHÍ MINH");
  assert.equal(defVien.place, "......");
  const defTw = reportTier.defaultHeaderConfig("TW");
  assert.equal(defTw.parentAgency, "BỘ Y TẾ");
  assert.equal(defTw.issuingAgency, "CỤC PHÒNG BỆNH");
  assert.equal(defTw.place, "......");
  const defXa = reportTier.defaultHeaderConfig("XA");
  assert.equal(defXa.parentAgency, "ỦY BAN NHÂN DÂN XÃ/PHƯỜNG ......");
  assert.equal(defXa.issuingAgency, "TRẠM Y TẾ XÃ/PHƯỜNG ......");
  assert.equal(defXa.place, "......");

  for (const tierId of ["TINH", "VIEN", "TW"]) {
    const customPayload = {
      ...makeBasePayload(tierId),
      headerOverride: {
        parentAgency: `CƠ QUAN CHỦ QUẢN ${tierId} TÙY CHỈNH`,
        issuingAgency: `CƠ QUAN BAN HÀNH ${tierId} TÙY CHỈNH`,
        signerTitle: "PHÓ THỦ TRƯỞNG",
        place: "Địa danh tùy chỉnh",
      },
    };
    const customDocText = extractDocxPlainText(unzipBuffer(reportTier.buildDocxBytes(customPayload, XLSX))["word/document.xml"].toString("utf8"));
    assert.ok(customDocText.includes(`CƠ QUAN CHỦ QUẢN ${tierId} TÙY CHỈNH`), `${tierId}: Override parentAgency not applied in DOCX`);
    assert.ok(customDocText.includes(`CƠ QUAN BAN HÀNH ${tierId} TÙY CHỈNH`), `${tierId}: Override issuingAgency not applied in DOCX`);
    assert.ok(customDocText.includes("PHÓ THỦ TRƯỞNG"), `${tierId}: Override signerTitle not applied in DOCX`);
    assert.ok(customDocText.includes("Địa danh tùy chỉnh, ngày ... tháng ... năm 20..."), `${tierId}: Override place not applied in DOCX`);

    const customWb = XLSX.read(Buffer.from(reportTier.buildXlsxBytes(XLSX, customPayload)), { type: "buffer" });
    const customXlsxHdrText = extractXlsxHeaderText(customWb.Sheets.Bao_cao);
    const customXlsxAllText = XLSX.utils.sheet_to_json(customWb.Sheets.Bao_cao, { header: 1, defval: "" }).flat().join(" ");
    assert.ok(customXlsxHdrText.includes(`CƠ QUAN CHỦ QUẢN ${tierId} TÙY CHỈNH`), `${tierId}: Override parentAgency not applied in XLSX`);
    assert.ok(customXlsxHdrText.includes(`CƠ QUAN BAN HÀNH ${tierId} TÙY CHỈNH`), `${tierId}: Override issuingAgency not applied in XLSX`);
    assert.ok(customXlsxAllText.includes("PHÓ THỦ TRƯỞNG"), `${tierId}: Override signerTitle not applied in XLSX`);
    assert.ok(customXlsxHdrText.includes("Địa danh tùy chỉnh, ngày ... tháng ... năm 20..."), `${tierId}: Override place not applied in XLSX`);
  }

  console.log("PASS test-report-tier: XA/TINH/VIEN/TW docx+xlsx valid XML, blank NĐ30 headers (......), core.xml clean, native charts, vi dates, headings, KPI parity, header override, zero PII leakage.");
}

run();
