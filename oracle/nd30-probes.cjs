"use strict";

// Oracle phần ghi tệp của báo cáo theo NĐ30 (thiết kế mục 13.3): chạy ba mô-đun của HEAD 1.0
// (legacy/src/modules/report/nd30-core.js, report-xa/report-xa.js, report-tier/report-tier.js) cùng SheetJS 0.18.5 bản vendor,
// dựng tệp Word (.docx) và Excel (.xlsx) từ số liệu báo cáo, ghi nội dung từng phần để HEAD 2.0 so khớp. Số liệu lấy từ:
//   - các lượt của oracle/out/epi.oracle.json (trường nd30, do collectXaReportPayload và collectTierReportPayload ghi);
//   - các bộ số liệu dựng tay cho những nhánh mà lượt tổng hợp không đi qua (thể thức nhập tay, PHCR có cảnh báo, chuỗi
//     95-95-95 có số liệu, HMED đã ghép, Viện và trung ương có nhiều tỉnh, ký tự đặc biệt).
//
//   node oracle/nd30-probes.cjs [--out <thư mục>]   (cần chạy oracle/epi-probes.cjs trước)
//
// Tệp Word và Excel của HEAD 1.0 là tệp zip không nén, không ghi giờ, nên hai lần ghi cùng số liệu ra cùng tệp: ca Excel ghi
// thêm mã băm SHA-256 của cả tệp. Tệp Excel nhúng trong tệp Word (số liệu của biểu đồ) do SheetJS nén: ghi các phần của
// nó sau khi giải nén. Ca thứ ORACLE_FULL trở đi chỉ ghi mã băm của từng phần để tệp oracle không quá lớn.
process.env.TZ = "Asia/Ho_Chi_Minh";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const { loadLegacyApp, LEGACY } = require("./lib/legacy-app.cjs");

const ORACLE_FORMAT = 1;
const ORACLE_FULL = 24;
const XLSX_PATH = path.join(LEGACY, "src", "vendor", "xlsx.js");
const MODULES = ["report/nd30-core.js", "report-xa/report-xa.js", "report-tier/report-tier.js"];

function freshXlsx() {
  delete require.cache[require.resolve(XLSX_PATH)];
  return require(XLSX_PATH);
}

const sha = (buf) => crypto.createHash("sha256").update(buf).digest("hex");

// Đọc tệp zip: danh sách phần theo thứ tự thư mục trung tâm (nội dung là byte).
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
    parts.push({ path: name, data: method === 8 ? zlib.inflateRawSync(raw) : raw });
    off += 46 + nameLen + extraLen + commentLen;
  }
  return parts;
}

// Phần của tệp: nội dung UTF-8 (hoặc mã băm), tệp .xlsx nhúng ghi các phần của nó.
function describe(bytes, full) {
  return unzip(bytes).map(({ path: p, data }) =>
    p.endsWith(".xlsx")
      ? { path: p, parts: describe(data, full) }
      : full
        ? { path: p, content: data.toString("utf8") }
        : { path: p, sha256: sha(data), length: data.length },
  );
}

// Nạp ba mô-đun báo cáo vào cùng phạm vi với SheetJS, với window.HEADDateVi của HEAD 1.0 (app.js).
function loadReportModules(app) {
  const window = { HEADDateVi: app.dateVi };
  for (const rel of MODULES) {
    const src = fs.readFileSync(path.join(LEGACY, "src", "modules", rel), "utf8");
    new Function("window", src)(window);
  }
  return { core: window.HEADNd30Core, xa: window.HEADReportXa, tier: window.HEADReportTier };
}

// ---------- Số liệu dựng tay ----------

const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));

function xaManual() {
  const base = {
    communeName: "Phường Tân Định & <Bến Nghé>",
    provinceName: "Thành phố Hồ Chí Minh",
    periodLabel: "2022–2026, tháng 1–11",
    cutoffDate: "30/11/2026",
    cutoffIso: "2026-11-30",
    hivSourceName: "HIV INFO 'tháng 11'.xlsx",
    hmedLoaded: true,
    hmedLinked: true,
    secondaryRemovedInScope: 1234,
    kpis: {
      total: 12345, alive: 9876, dead: 2100, unknown: 369, missingDx: 7, artUnknown: 12, missingArvStart: 3, connected: 9000,
      new12: 321, new12Range: "2025-12-01 – 30/11/2026", artN: 8765, artPct: "88,7%",
    },
    yearly5: [
      { year: 2022, label: "2022", male: 120, female: 40, unknown: 0, total: 160, isPartial: false },
      { year: 2023, label: "2023", male: 0, female: 0, unknown: 0, total: 0, isPartial: false },
      { year: 2024, label: "2024", male: 1234, female: 567, unknown: 3, total: 1804, isPartial: false },
      { year: 2025, label: "2025", male: 99, female: 101, unknown: 2, total: 202, isPartial: false },
      { year: 2026, label: "2026*", male: 50, female: 0, unknown: 0, total: 50, isPartial: true },
    ],
    yearly5Note: "*Năm 2026 tính đến ngày chốt số liệu 30/11/2026.",
    phcr: {
      available: true, alert: true, level: "red", evalMonthVi: "11/2026", A: 3, B: 4, C: 5, X: 21, mu: 4, sd: 1, sdLabel: "SD mẫu (n−1)",
      threshold: 6, excessOverMean: 2.5, meanPlusK: 6.5, monthT: 3, minMonthly: 2, hasSufficientBaseline: false,
      insufficientBaselineMessage: "Không đủ 48 tháng dữ liệu nền (cần từ 12/2022)", criteriaStatus: "Đỏ",
    },
    review: {
      htctCount: 15, missingIdCount: 1200, logicErrorCount: 0, dupCount: 4, dupDetail: "gộp 3 bước: 3; HT+NS+Giới: 1",
      rawAliveDenom: 9900, hmedLinked: true, hivOnlyNoArtCount: 77,
    },
  };
  const cases = [];
  cases.push(["xa-manual-full", base]);
  cases.push([
    "xa-manual-override",
    {
      ...base,
      headerOverride: {
        parentAgency: "  Ủy ban nhân dân   phường Tân Định thuộc thành phố Hồ Chí Minh ",
        issuingAgency: "Trạm Y tế phường Tân Định",
        signerTitle: "  Phó trưởng trạm phụ trách ",
        place: "Thành phố Hồ Chí Minh rất dài để thử cỡ chữ của dòng địa danh",
      },
      phcr: { ...base.phcr, level: "yellow", minMonthly: null, hasSufficientBaseline: true, sdLabel: "" },
      yearly5: base.yearly5.map((r) => ({ ...r, unknown: 0 })),
      kpis: { ...base.kpis, artPct: undefined, new12Range: "" },
      review: { ...base.review, hivOnlyNoArtCount: null, dupDetail: "" },
      secondaryRemovedInScope: 0,
    },
  ]);
  cases.push([
    "xa-manual-empty",
    {
      communeName: "",
      provinceName: "",
      cutoffDate: "xyz",
      cutoffIso: "",
      kpis: {},
      yearly5: [],
      phcr: { available: false },
      review: {},
      headerOverride: { parentAgency: "ỦY BAN NHÂN DÂN XÃ AN PHÚ ĐÔNG", issuingAgency: "TYT", signerTitle: "", place: "" },
    },
  ]);
  cases.push([
    "xa-manual-no-alert",
    {
      ...base,
      phcr: { ...base.phcr, alert: false, level: null, excessOverMean: 0, mu: 0.005, sd: 12.3456, threshold: 1e21, meanPlusK: -1.5 },
      kpis: { ...base.kpis, unknown: 0, missingDx: 0, connected: null, missingArvStart: 0, artUnknown: 0, alive: 0, artN: 0, artPct: "" },
      hmedLinked: false,
      hmedLoaded: true,
      hivSourceName: "",
    },
  ]);
  return cases;
}

function tierBase() {
  const years = ["2022", "2023", "2024", "2025", "2026"];
  const yearHeaders = ["Nhóm", ...years.flatMap((y) => [`${y} n`, `${y} %`])];
  return {
    provinceName: "Tỉnh Đồng Nai",
    provinceCode: "75",
    info: {
      hivSourceName: "HIVINFO_<tong_hop>.xlsx",
      hmedLoaded: true,
      hmedLinked: false,
      tt05Loaded: true,
      dataCutoffDate: "30/11/2026",
      dataCutoffIso: "2026-11-30",
      periodLabel: "2022–2026, tháng 1–11",
      comparisonLabel: "So sánh cùng kỳ tháng 1–11 các năm (đến ngày 30/11)",
      milestoneDate: "30/11/2026",
      milestoneIso: "2026-11-30",
      filters: [["Giới tính", "Nam"], ["  Đối tượng ", " MSM,   NCMT "], ["bad"], "x", ["Kỳ", "2024-01-31 tới Q3/2025"]],
      secondaryRemovedInScope: 12,
      secondaryRemovedTotal: 40,
      dupTotal: 55,
      dupCCCD: 30,
      dupCMND: 20,
      dupXNKD: 5,
      dupSuspectTotal: 9,
      dupSuspectDetail: "gộp 3 bước: 5; xung đột CCCD: 4",
      dupHtnsg: 0,
      dupHtnsgGroups: 0,
      dedupUnmergedCount: 3,
    },
    kpis: {
      total: 23456, alive: 18000, dead: 5000, unknown: 456, new12: 789, new12Range: "01/12/2025 – 30/11/2026", popVal: 3220000,
      popSource: "dân số TB 2025 (Cục Thống kê)", ratePer100k: "559,0", artN: 15000, artPct: "83,3%", connected: 17000, missingDx: 3,
      missingArvStart: 2, artUnknown: 1, notes: "456 ca tử vong không rõ ngày – chưa tính vào còn sống/tử vong · 2026-11-30",
    },
    comparison: {
      mode: "TINH",
      title: "Số HIV còn sống, tử vong so với KVPN",
      localLabel: "Đồng Nai",
      localAlive: 18000,
      localDead: 5000,
      milestoneDate: "30/11/2026",
      national: { hasData: true, label: "Cả nước", alive: 250000, dead: 110000, refDateLabel: "30/09/2026", refDate: "2026-09-30", diffDays: 61 },
      region: { hasData: true, label: "Khu vực phía Nam", alive: 120000, dead: 50000, refDateLabel: "", refDate: "2026-11-30", diffDays: 0 },
      missing: true,
      missingNote: "Chưa nhập đủ số tham chiếu",
      periodNote: "Tính tại 2026-11-30",
      warnNote: "Số cả nước lệch mốc",
    },
    yearly5: {
      comparisonLabel: "",
      overview: { headers: ["Năm", "Mới phát hiện", "Tử vong", "TV/MPH"], rows: years.map((y, i) => [y, 100 + i * 37, 20 + i, `${(20 + i) / 1}%`]) },
      bySex: {
        headers: yearHeaders,
        rows: [
          ["Nam", ...years.flatMap((_, i) => [80 + i, "61,5%"])],
          ["Nữ", ...years.flatMap((_, i) => [40 - i, "30,8%"])],
          ["Khác/Không rõ", ...years.flatMap(() => ["1.234", "0,1%"])],
        ],
      },
      byRoute: { headers: yearHeaders, rows: [["Tình dục", ...years.flatMap(() => [5, "50,0%"])], ["Đường máu", ...years.flatMap(() => [5, "50,0%"])]] },
      byRisk: { headers: yearHeaders, rows: [] },
    },
    distribution: {
      byRegion: [
        { name: "Đồng Nai (cũ)", total: 20000, alive: 15000, dead: 4600, pct: "85,3%" },
        { name: "Bình Phước (cũ)", total: 3456, alive: 3000, dead: 400 },
        { name: "", total: 0, alive: 0, dead: 0, pct: "" },
      ],
      top5Communes: range(7, (i) => ({ name: i === 3 ? "" : `Phường ${i + 1}`, total: 500 - i * 10, alive: 400 - i * 9, dead: 90 - i })),
    },
    cascade959595: {
      available: true,
      sourceKind: "tt05",
      sourceLabel: "Số báo cáo TT05 (Bảng 4)",
      sourceSummary: "Số báo cáo TT05 (Bảng 4) · Kỳ Q3/2026 · Tỉnh: Đồng Nai",
      cutoffDate: "30/11/2026",
      periodLabel: "2026Q3",
      estimate: 21000,
      aliveHivInfo: 18000,
      treated: 15500,
      viralTested: 14000,
      suppressed: 13500,
      first95: "85,7%",
      second95: "86,1%",
      coverage: "90,3%",
      third95: "87,1%",
      notes: ["Số liệu điều trị lấy từ báo cáo tổng hợp TT05 (Bảng 4).", "  ", "Ghi chú hai."],
    },
    phcr: {
      available: true,
      evalMonthVi: "11/2026",
      sdLabel: "SD mẫu (n−1)",
      excessOverMean: 2.5,
      hasSufficientBaseline: false,
      insufficientBaselineMessage: "Không đủ 48 tháng dữ liệu nền (cần từ 12/2022)",
      alertedCommunes: [
        { commune: "Phường Tân Phong", level: "red", X: 21, mu: 4.25, sd: 1.333333, threshold: 6.916666, monthT: 3 },
        { commune: "Xã Phú Lý", level: "yellow", X: 9, mu: 2, sd: 0, threshold: 2, monthT: 0 },
      ],
      provinceSummary: [],
      totalAlertedCommunes: 2,
      totalRed: 1,
      totalYellow: 1,
    },
    quality: {
      partA: {
        headers: ["Chỉ số", "Số hồ sơ", "Mẫu số", "Tỷ lệ"],
        rows: [["Thiếu cả CMND/CCCD", 1200, 18000, "6,7%"], ["Thiếu Xã/Phường hiện tại", 0, 18000, "0,0%"]],
      },
      partB: { headers: ["Chỉ số", "Số hồ sơ / tỷ lệ"], rows: [["Số ca làm XNNM", "1.234 (45,6%)"]] },
      partC: { headers: [], rows: [["Ca có ≥1 lỗi logic", 77], ["Số ca nghi trùng (gộp 3 bước: 5)", 5]] },
    },
    problems: [
      { code: "XU_HUONG_TONG", level: "red", group: "Xu hướng", fact: "Ca mới tăng 45% so với cùng kỳ (2025-11-30).", question: "Có đợt xét nghiệm chủ động?" },
      { code: "PHCR_XA", level: "yellow", group: "Cảnh báo dịch", fact: "Xã Phú Lý vượt ngưỡng Q3/2026.", question: "Xác minh ổ dịch?" },
    ],
  };
}

const institute = (over = {}) => ({
  id: "PASTEUR_HCM",
  name: "Viện Pasteur Thành phố Hồ Chí Minh",
  shortName: "Viện Pasteur TP.HCM",
  regionLabel: "Phía Nam",
  provinceCount: 20,
  ...over,
});

function provinceRows(n) {
  return range(n, (i) => ({
    province: i === 2 ? "Không xác định" : `Tỉnh số ${i + 1}`,
    total: 5000 - i * 150,
    alive: 4000 - i * 120,
    dead: 900 - i * 25,
    new12: 100 - i * 3,
    ratePer100k: i % 4 === 3 ? "—" : `${(300 - i * 7.3).toFixed(1).replace(".", ",")}`,
    artN: 3500 - i * 100,
    artPct: i % 5 === 4 ? "" : `${(80 + i * 0.4).toFixed(1).replace(".", ",")}%`,
  }));
}

function tierManual() {
  const base = tierBase();
  const cases = [];
  cases.push(["tinh-manual-full", { ...base, tier: "TINH", institute: institute() }]);
  cases.push([
    "tinh-manual-override",
    {
      ...base,
      tier: "tinh",
      institute: null,
      headerOverride: { parentAgency: "Sở Y tế tỉnh Đồng Nai", issuingAgency: "Trung tâm Kiểm soát bệnh tật tỉnh Đồng Nai", signerTitle: "Phó Giám đốc", place: "Đồng Nai" },
      comparison: {
        ...base.comparison,
        national: { hasData: true, label: "", alive: 5000000, dead: 0, refDateLabel: "", diffDays: 0 },
        region: null,
        missing: false,
        localLabel: "",
      },
      cascade959595: { available: false, sourceLabel: "", notes: ["  "] },
      phcr: { ...base.phcr, alertedCommunes: [], hasSufficientBaseline: true },
      problems: [],
      quality: { partA: { headers: ["a", "b"], rows: [] }, partB: { headers: [], rows: [] }, partC: { headers: ["Chỉ số", "Số hồ sơ"], rows: [] } },
      distribution: { byRegion: [], top5Communes: [] },
      yearly5: { comparisonLabel: "Cả năm", overview: { headers: [], rows: [] }, bySex: { headers: ["Nhóm"], rows: [["Nam"]] }, byRoute: null },
      info: { ...base.info, filters: [], dupSuspectTotal: null, dedupUnmergedCount: 0, secondaryRemovedTotal: 0, comparisonLabel: "" },
      kpis: { ...base.kpis, popVal: null, ratePer100k: "", notes: "" },
    },
  ]);
  cases.push([
    "tinh-manual-bysex-only",
    {
      ...base,
      tier: "TINH",
      comparison: { mode: "TINH", localAlive: 0, localDead: 0 },
      yearly5: {
        overview: { headers: ["Năm", "Mới phát hiện", "Tử vong", "TV/MPH"], rows: [["2025", 3, 1, "33,3%"]] },
        bySex: { headers: ["Nhóm", "2025 n", "2025 %", "2026 n", "2026 %"], rows: [["Nữ", 2, "66,7%", "1.234", "x"], ["Female?", 1, "33,3%", null, ""], ["X", 0, "", 0, ""]] },
        byRoute: { headers: ["Nhóm", "2025 n"], rows: [["Tình dục", 3]] },
        byRisk: { headers: ["Nhóm", "2025 n", "2025 %"], rows: [["MSM", 3, "100,0%"]] },
      },
      kpis: { alive: 0, artN: 0 },
      info: {},
    },
  ]);
  const vienBase = {
    ...base,
    tier: "VIEN",
    institute: institute(),
    comparison: {
      mode: "VIEN",
      title: "",
      localAlive: 60000,
      localDead: 20000,
      milestoneDate: "30/11/2026",
      national: { hasData: true, label: "Cả nước", alive: 250000, dead: 110000, refDateLabel: "30/11/2026", diffDays: 0 },
      region: { hasData: true, label: "Khu vực", alive: 1, dead: 1 },
    },
    provinceTable: {
      rows: provinceRows(18),
      totals: { total: 80000, alive: 60000, dead: 20000, new12: 1500, ratePer100k: "250,1", artN: 50000, artPct: "83,3%" },
      missingProvinces: ["Tỉnh Lâm Đồng", " ", "Tỉnh Khánh Hòa"],
    },
    yearly5: null,
    distribution: null,
    cascade959595: {
      available: true,
      sourceKind: "linked",
      sourceLabel: "",
      cutoffDate: "",
      periodLabel: "Q3/2026",
      estimate: "abc",
      aliveHivInfo: null,
      treated: 50000,
      viralTested: null,
      suppressed: 0,
      first95: "",
      notes: [],
    },
    phcr: {
      available: true,
      evalMonthVi: "",
      sdLabel: "SD tổng thể (n)",
      excessOverMean: 2,
      hasSufficientBaseline: true,
      alertedCommunes: [{ commune: "không được hiện" }],
      provinceSummary: [
        { province: "Tỉnh số 1", alertCount: 3, totalCommunesWithCases: 40, redCount: 1, yellowCount: 2, pctAlerted: "7,5%" },
        { province: "Tỉnh số 2", alertCount: 0, totalCommunesWithCases: 0, redCount: 0, yellowCount: 0 },
      ],
      totalAlertedCommunes: 3,
      totalRed: 1,
      totalYellow: 2,
    },
  };
  cases.push(["vien-manual-full", vienBase]);
  cases.push([
    "vien-manual-small",
    {
      ...vienBase,
      institute: institute({ id: "", shortName: "", name: "Viện Vệ sinh dịch tễ Tây Nguyên" }),
      headerOverride: { parentAgency: "", issuingAgency: "", signerTitle: "", place: "Buôn Ma Thuột" },
      comparison: { ...vienBase.comparison, national: { hasData: true, label: "Cả nước", alive: 25000000, dead: 30000000, refDateLabel: "01/01/2026", diffDays: 333 } },
      provinceTable: { rows: provinceRows(3), totals: null, missingProvinces: [] },
      phcr: { ...vienBase.phcr, provinceSummary: [vienBase.phcr.provinceSummary[0]] },
      cascade959595: { available: false },
    },
  ]);
  cases.push([
    "vien-manual-empty",
    { ...vienBase, institute: null, provinceTable: { rows: [] }, phcr: { available: false }, comparison: {}, problems: [], quality: {} },
  ]);
  const twBase = {
    ...vienBase,
    tier: "TW",
    institute: null,
    comparison: { mode: "TW", title: "Toàn quốc", localAlive: 200000, localDead: 90000, milestoneDate: "30/11/2026", national: { hasData: true, label: "Số đối chiếu cả nước", alive: 210000, dead: 95000, refDateLabel: "31/10/2026", diffDays: 30 } },
    provinceTable: { rows: provinceRows(34), totals: { total: 300000, alive: 200000, dead: 90000, new12: 4000, ratePer100k: "199,9", artN: 170000, artPct: "85,0%" }, missingProvinces: ["Tỉnh A", "Tỉnh B"] },
    instituteTable: {
      rows: [
        { id: "NIHE", name: "Viện Vệ sinh dịch tễ Trung ương", assignedProvinces: 15, activeProvinces: 12, total: 100000, alive: 70000, dead: 30000, new12: 1500, ratePer100k: "150,0", artPct: "84,0%", sharePct: "33,3%" },
        { id: "PI_HCM", name: "Viện Pasteur Thành phố Hồ Chí Minh", assignedProvinces: 11, activeProvinces: 11, total: 150000, alive: 100000, dead: 50000, new12: 2000, ratePer100k: "", artPct: "86,0%", sharePct: "50,0%" },
        { id: "OTHER", name: "Chưa xác định Viện / địa bàn", assignedProvinces: 0, activeProvinces: 0, total: 50000, alive: 30000, dead: 10000, new12: 500 },
      ],
      totals: { assignedProvinces: 34, activeProvinces: 23, total: 300000, alive: 200000, dead: 90000, new12: 4000, ratePer100k: "199,9", artPct: "85,0%" },
    },
  };
  cases.push(["tw-manual-full", twBase]);
  cases.push([
    "tw-manual-no-totals",
    {
      ...twBase,
      instituteTable: { rows: twBase.instituteTable.rows.slice(0, 2), totals: null },
      comparison: { mode: "TW", localAlive: 10, localDead: 0, national: { hasData: false } },
      provinceTable: { rows: provinceRows(15), missingProvinces: range(40, (i) => `Tỉnh thiếu ${i}`) },
      problems: range(12, (i) => ({ code: `C${i}`, level: i % 3 ? "yellow" : "red", group: `Nhóm ${i}`, fact: `Dữ kiện ${i} & <${i}>`, question: "" })),
      kpis: { ...twBase.kpis, notes: "" },
    },
  ]);
  cases.push(["tw-manual-empty", { tier: "TW", instituteTable: { rows: [] }, provinceTable: null, comparison: { localAlive: 0, localDead: 0 } }]);
  return cases;
}

// Số liệu của các lượt trong epi.oracle.json: mọi lượt của hai tệp giả, lượt 3–4 của mỗi bảng ngẫu nhiên. Mỗi lượt cho
// một bộ số liệu tuyến xã và một bộ tuyến tỉnh/Viện/trung ương (bỏ lượt báo lỗi).
function runPayloads(epi) {
  const out = [];
  epi.files.forEach((pair, f) => pair[1].forEach((r, k) => out.push([`file${f}-${k}`, r.nd30])));
  epi.tables.forEach((pair, t) => pair[1].slice(3, 5).forEach((r, k) => out.push([`table${t}-${k + 3}`, r.nd30])));
  const cases = [];
  for (const [name, nd30] of out) {
    if (!nd30.xa.error) cases.push([`xa-${name}`, "xa", nd30.xa]);
    if (!nd30.tier.error) cases.push([`tier-${name}`, "tier", nd30.tier]);
  }
  return cases;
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
  const epi = JSON.parse(fs.readFileSync(epiPath, "utf8"));
  const app = loadLegacyApp();
  const mods = loadReportModules(app);

  const specs = [
    ...xaManual().map(([name, p]) => [name, "xa", p]),
    ...tierManual().map(([name, p]) => [name, "tier", p]),
    ...runPayloads(epi),
  ];
  const cases = [];
  specs.forEach(([name, kind, payload], k) => {
    // Giờ xuất: 13/12/2026 09:05:07.123 giờ Việt Nam, lệch thêm k lần 7 giờ 13 phút (có ca qua nửa đêm, qua năm mới).
    const exportUtcMs = Date.UTC(2026, 11, 13, 2, 5, 7, 123) + k * 25980000;
    const full = k < ORACLE_FULL;
    const mod = kind === "xa" ? mods.xa : mods.tier;
    const entry = { name, kind, exportUtcMs, payload, files: {} };
    for (const ext of ["docx", "xlsx"]) {
      const p = { ...payload, exportDateObj: new Date(exportUtcMs) };
      const XLSX = freshXlsx();
      const bytes = ext === "docx" ? mod.buildDocxBytes(p, XLSX) : mod.buildXlsxBytes(XLSX, p);
      const fileName =
        kind === "xa"
          ? `Bao_cao_HIV_tuyen_xa_${mods.core.fmtDateStamp(p.exportDateObj)}.${ext}`
          : mods.tier.getExportFilename(p, ext);
      entry.files[ext] = { fileName, sha256: sha(Buffer.from(bytes)), length: bytes.length, parts: describe(bytes, full) };
    }
    cases.push(entry);
  });

  // Hàm đơn vị của lõi NĐ30: số nguyên, số thập phân, ngày dạng dd/mm/yyyy, quý, đổi ngày trong câu, tên trang.
  const core = mods.core;
  const used = new Set();
  // Số không hữu hạn ghi dạng { $number } như oracle/run.cjs.
  const enc = (v) => (typeof v === "number" && !Number.isFinite(v) ? { $number: String(v) } : v);
  const units = {
    fmtInt: [0, 1, -1, 999, 1000, 1234.5, 1235.5, -1234.5, 12345678, 1e21, NaN, Infinity, null, "12", "abc", -0.4].map((v) => [enc(v), core.fmtInt(v)]),
    fmtDec: [0, 1.005, 2.675, -0.005, 1e21, 123.456, NaN, null, "3.14159", -2.5].map((v) => [enc(v), core.fmtDec(v, 2)]),
    cutoff: [
      ["30/11/2026", "2026-11-30"], ["1/2/2026", ""], ["xyz", ""], ["", ""], [null, null], ["2026-02-30", ""], ["31/02/2026", ""],
      ["30/11/2026", "2026-11-31"], ["5/6/2026 10:20", ""], ["2026-11-30T10:00:00Z", ""],
    ].map(([d, iso]) => [d, iso, core.formatCutoffDdMmYyyy(d, iso)]),
    quarter: ["2026Q3", "2026-Q1", "2026-4", "Q2/2026", "Quý 4-2025", "2026-11-30", "abc", "", null, "2026Q5"].map((v) => [v, core.formatQuarterVi(v)]),
    dates: ["Từ 2026-01-31 đến Q3/2026", "2026-1-31", "x2026-01-31", "Q5/2026", null, "Q12026"].map((v) => [v, core.normalizeDisplayDatesVi(v)]),
    sheetNames: ["Bao_cao", "Bao_cao", "Bao_cao", "Tên/có:ký*tự?[lạ]", "  ", "Một tên rất dài vượt quá ba mươi mốt ký tự", "Một tên rất dài vượt quá ba mươi mốt ký tự"].map((v) => [v, core.sanitizeSheetName(v, "Bang", used)]),
  };

  fs.mkdirSync(args.out, { recursive: true });
  const file = path.join(args.out, "nd30.oracle.json");
  fs.writeFileSync(file, JSON.stringify({ format: ORACLE_FORMAT, timezone: process.env.TZ, xlsx: "0.18.5", full: ORACLE_FULL, units, cases }));
  console.log(`Đã ghi ${file}: ${cases.length} ca (${(fs.statSync(file).size / 1e6).toFixed(1)} MB).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
