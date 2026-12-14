"use strict";

// Oracle ghép nối HIV INFO – HMED và đối soát tử vong Sổ A6 (thiết kế mục 8.1, bước G1): chạy lõi HEAD 1.0
// (legacy/src/modules/linkage/engine.js) trên dữ liệu giả của make-synth-linkage.cjs, theo đúng luồng của tab Ghép nối:
//   1. HIV INFO qua luồng nạp của app.js (đọc bảng, loại ca phụ, gộp trùng 3 bước); worker nhận dòng gốc đã gộp
//      (`row._raw || row`), ngày chốt dữ liệu HIV INFO là Ngày XNKĐ mới nhất (bridge.getCutoffDate);
//   2. worker đọc từng tệp HMED (SheetJS 0.18.5, dense) rồi parseHmed, mergeHmed theo thứ tự nạp; ngày chốt mặc định là
//      ngày khám mới nhất của HMED;
//   3. lệnh "link": mapHivRecord, đọc và gộp Sổ A6, linkRecords, buildCombined, reconcileDeaths, so sánh từng cặp
//      (crossCheck), cascadePopulation; kết quả qua postMessage (structured clone);
//   4. luồng giao diện tính cascade959595 theo bộ lọc (nguồn sau ghép, hoặc nguồn TT05 với bản ghi Ne của app);
//   5. lệnh "export": buildExportWorkbooks theo từng loại tệp, tuyến không dùng Sổ A6 thì bỏ sheet và cột A6 như worker,
//      rồi XLSX.write.
// Cấu hình tuyến như tiers.json: tuyến xã dùng Sổ A6 và ẩn chuỗi 95-95-95, tuyến tỉnh không dùng Sổ A6, có chuỗi 95-95-95.
// Đồng hồ cố định 01/12/2026 15:30 (giờ Việt Nam).
//
//   node oracle/linkage-probes.cjs [--seed 20261214] [--out oracle/out/linkage.oracle.json]
process.env.TZ = "Asia/Ho_Chi_Minh";

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const zlib = require("node:zlib");
const { LEGACY, loadLegacyApp } = require("./lib/legacy-app.cjs");
const { readTable } = require("./lib/read-table.cjs");
const { makeLinkage, write, A6_CAUSES } = require("./make-synth-linkage.cjs");

const ORACLE_FORMAT = 1;
const NOW = Date.parse("2026-12-01T15:30:00+07:00");
const EXPORT_DATE = new Date(2026, 11, 1);
const XLSX_PATH = path.join(LEGACY, "src", "vendor", "xlsx.js");

function parseArgs(argv) {
  const args = { seed: 20261214, data: path.join(__dirname, "out", "linkage"), out: path.join(__dirname, "out", "linkage.oracle.json") };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--seed") args.seed = Number(argv[++i]);
    else if (argv[i] === "--data") args.data = argv[++i];
    else if (argv[i] === "--out") args.out = argv[++i];
    else throw new Error("Tham số không hợp lệ: " + argv[i]);
  }
  return args;
}

// SheetJS mới cho mỗi worker (bảng định dạng số của SheetJS đổi theo các sheet đã tạo trước đó).
function freshXlsx() {
  delete require.cache[require.resolve(XLSX_PATH)];
  return require(XLSX_PATH);
}

// engine.js trong một ngữ cảnh có đồng hồ cố định, như worker của tab Ghép nối. Mã nguồn đưa về LF.
function loadEngine() {
  const FixedDate = class extends Date {
    constructor(...args) {
      if (args.length) super(...args);
      else super(NOW);
    }
    static now() {
      return NOW;
    }
  };
  const window = {};
  const sandbox = { window, Date: FixedDate, Intl, console };
  vm.createContext(sandbox);
  const src = fs.readFileSync(path.join(LEGACY, "src", "modules", "linkage", "engine.js"), "utf8").replace(/\r\n/g, "\n");
  vm.runInContext(src, sandbox, { filename: "legacy/src/modules/linkage/engine.js" });
  return { link: window.HEADLink, EngineDate: FixedDate };
}

// structured clone sang ngữ cảnh của engine: Date thành Date của engine, đối tượng và mảng sao chép sâu.
function cloneInto(value, EngineDate) {
  if (value instanceof Date) return new EngineDate(value.getTime());
  if (Array.isArray(value)) return value.map((v) => cloneInto(v, EngineDate));
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = cloneInto(v, EngineDate);
    return out;
  }
  return value;
}

// Bản sao JSON thuần (postMessage về luồng giao diện).
const plain = (value) => (value === undefined ? null : JSON.parse(JSON.stringify(value)));

const localIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// HIV INFO qua luồng nạp của app.js.
async function loadHiv(file) {
  const app = loadLegacyApp();
  await app.loadCommuneMapping();
  const rawAll = readTable(file);
  const cols = Object.keys(rawAll[0]);
  const colMap = app.Ti(cols);
  const kept = [];
  const keptSrcs = [];
  rawAll.forEach((row, idx) => {
    if (colMap.caseType && app.dateUtils.isSecondaryCaseValue(row[colMap.caseType])) return;
    kept.push(row);
    keptSrcs.push(idx + 2);
  });
  app.setState({ colMap, exportDate: EXPORT_DATE });
  const dedup = app.wi(kept, cols, colMap, keptSrcs);
  const records = dedup.rows.map((row, i) => app.Ne(row, dedup.srcs[i], colMap));
  let cutoff = null;
  for (const rec of records) if (rec.dxDate && (!cutoff || rec.dxDate > cutoff)) cutoff = rec.dxDate;
  return {
    rows: records.map((rec) => rec._raw || rec), records, dataCutoff: cutoff ? localIso(cutoff) : "",
    summary: { rows: rawAll.length, kept: kept.length, deduped: records.length },
  };
}

function readBook(XLSX, file) {
  return XLSX.read(new Uint8Array(fs.readFileSync(file)), { type: "array", dense: true });
}

// Sổ A6 như parseFiles của worker: lỗi của một tệp dừng cả lệnh.
function parseA6Files(link, XLSX, files) {
  const sources = [];
  files.forEach((file, i) => {
    try {
      sources.push(link.parseA6(readBook(XLSX, file), { xlsx: XLSX }));
    } catch (error) {
      throw new Error("Sổ A6 (tệp " + (i + 1) + "): " + error.message);
    }
  });
  return sources;
}

// Lệnh "link" của worker.
function runLink(ctx, job) {
  const { link, EngineDate, patients } = ctx;
  const { cutoff, files, localProvince, includeCascade, includeA6, sources, dataCutoff } = job;
  const hiv = cloneInto(ctx.hivRows, EngineDate).map((row) => link.mapHivRecord(row));
  const a6Rows = includeA6 ? link.mergeA6(parseA6Files(link, freshXlsx(), files)) : [];
  const keyCache = new WeakMap();
  const lk = link.linkRecords(hiv, patients, { keyCache });
  const combined = link.buildCombined(hiv, patients, lk, cutoff, { localProvince });
  const a6Summary = link.reconcileDeaths(hiv, patients, a6Rows, lk, cutoff, { keyCache });
  const a6 = [];
  for (const row of a6Summary.cases) {
    if (row.a6Idx == null) continue;
    const { curProvince, curCommune, deathPlace, deathCause, icd } = a6Rows[row.a6Idx];
    a6[row.a6Idx] = { curProvince, curCommune, deathPlace, deathCause, icd };
    row.vnGroup = a6Rows[row.a6Idx].vnGroup;
  }
  const data = { hiv, patients, a6, link: lk, combined, cutoff, dataCutoff, a6Summary, sources, includeA6 };
  const fieldView = (record) => ({
    sex: record.sex, birthYear: record.birthYear, dxDate: record.dxDate,
    arvDate: record.firstArvDate || record.arvDate,
    permanent: [record.permCommune, record.permProvince].filter(Boolean).join(", "),
    current: [record.curCommune, record.curProvince].filter(Boolean).join(", "),
    risk: link.riskGroups(record.risk).join(", "),
  });
  const comparisons = lk.pairs.map((pair) => {
    const left = hiv[pair.hivIdx];
    const right = patients[pair.hmedIdx];
    const check = link.crossCheck({ hiv: left, hmed: right, cutoffDate: cutoff });
    return { ...pair, left: fieldView(left), right: fieldView(right), cmnd9: right.idCheck.kind === "CMND9", check };
  });
  for (const row of a6Summary.cases) row.demo = fieldView(hiv[row.hivIdx] || patients[row.hmedIdx]);
  const population = includeCascade ? link.cascadePopulation({
    hivRecords: data.hiv, hmedPatients: data.patients, linkResult: data.link, deaths: data.a6Summary,
    cutoffDate: data.cutoff, dataCutoff: data.dataCutoff, confirmed: [],
  }) : null;
  return {
    snapshot: data,
    value: plain({ link: lk, combined, a6Summary, comparisons, population, combinedSummary: link.summarizeCombined(combined) }),
    a6Rows: plain(a6Rows),
    hivMapped: plain(hiv),
  };
}

// Phần của gói zip theo thứ tự thư mục trung tâm (UTF-8).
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
    parts.push({ path: name, content: (method === 8 ? zlib.inflateRawSync(raw) : raw).toString("utf8") });
    off += 46 + nameLen + extraLen + commentLen;
  }
  return parts;
}

// Lệnh "export" của worker (chép nguyên văn phần bỏ sheet, cột Sổ A6 khi tuyến không dùng Sổ A6).
function runExport(ctx, snapshot, job) {
  const { link } = ctx;
  const XLSX = freshXlsx();
  const { hiv, patients, a6, link: lk, combined, cutoff, a6Summary, sources } = snapshot;
  const includeA6 = job.includeA6 !== undefined ? Boolean(job.includeA6) : snapshot.includeA6 !== false;
  if (!includeA6 && job.kind === "deaths") throw new Error("Tuyến hiện tại không sử dụng Sổ A6.");
  const exportSources = job.treatmentSourceNote ? { ...sources, treatment: job.treatmentSourceNote } : sources;
  const book = link.buildExportWorkbooks({
    hivRecords: hiv, hmedPatients: patients, a6Rows: includeA6 ? a6 : [], linkResult: lk, combined,
    cutoffDate: cutoff, deaths: a6Summary, exportKind: job.kind, sources: exportSources, xlsx: XLSX,
  });
  if (!includeA6) {
    const rebuildSheet = (headers, rows) => {
      const sheet = XLSX.utils.aoa_to_sheet([headers, ...rows], { dateNF: "dd/mm/yyyy" });
      for (const k of Object.keys(sheet)) {
        if (k[0] === "!") continue;
        if (sheet[k] && sheet[k].t === "d" && (!sheet[k].z || /m\/d\/yy/i.test(sheet[k].z))) {
          sheet[k].z = "dd/mm/yyyy";
        }
      }
      if (rows.length) sheet["!autofilter"] = { ref: sheet["!ref"] };
      sheet["!cols"] = headers.map(header => ({ wch: Math.min(55, Math.max(16, String(header).length + 3)) }));
      return sheet;
    };
    if (job.kind === "reconciliation") {
      const a6AlertSheet = "Canh_bao_A6_chua_cap_nhat_DT";
      const a6AlertIdx = book.SheetNames.indexOf(a6AlertSheet);
      if (a6AlertIdx >= 0) {
        book.SheetNames.splice(a6AlertIdx, 1);
        delete book.Sheets[a6AlertSheet];
      }
      const oldDeathSheet = "Doi_soat_tu_vong_3_file";
      const oldDeathIdx = book.SheetNames.indexOf(oldDeathSheet);
      if (oldDeathIdx >= 0 && book.Sheets[oldDeathSheet]) {
        const aoa = XLSX.utils.sheet_to_json(book.Sheets[oldDeathSheet], { header: 1, defval: "", raw: true });
        const headers = aoa[0] || [];
        const dropHeaders = new Set([
          "Tình huống", "Sổ A6", "Ngày tử vong A6", "A6 trừ HIV INFO (ngày)", "A6 trừ HMED (ngày)",
          "Nơi tử vong A6", "Nguyên nhân chính A6", "Mã VN (ICD)", "Nhóm HIV INFO đề xuất", "Mã nhóm HIV INFO",
        ]);
        const keep = headers.map((h, i) => dropHeaders.has(h) ? -1 : i).filter(i => i >= 0);
        const actionIdx = headers.indexOf("Hướng xử lý");
        const flagIdx = headers.indexOf("Cảnh báo");
        const hivIdxCol = headers.indexOf("HIV INFO");
        const hmedIdxCol = headers.indexOf("HMED");
        const diffIdx = headers.indexOf("HMED trừ HIV INFO (ngày)");
        const hivDateIdx = headers.indexOf("Ngày tử vong HIV INFO");
        const hmedDateIdx = headers.indexOf("Ngày tử vong HMED");
        const nextHeaders = keep.map(i => headers[i]);
        const nextRows = aoa.slice(1).map(row => keep.map(i => {
          const value = row[i];
          if (i === actionIdx && /sổ\s*a6/i.test(String(value || ""))) {
            if (row[hivIdxCol] === "Tử vong" && row[hmedIdxCol] === "Tử vong") {
              const hasDiff = (row[diffIdx] !== "" && row[diffIdx] !== 0) || !row[hivDateIdx] || !row[hmedDateIdx];
              return hasDiff ? "Đối chiếu ngày tử vong giữa HIV INFO và OPC" : "Khớp tử vong giữa HIV INFO và OPC";
            }
            return "Đối chiếu thông tin tử vong giữa HIV INFO và OPC";
          }
          if (i === flagIdx && value) {
            return String(value).split("; ").filter(part => !/sổ\s*a6/i.test(part)).join("; ");
          }
          return value;
        }));
        const newDeathSheet = "Doi_soat_tu_vong_HIV_OPC";
        book.SheetNames[oldDeathIdx] = newDeathSheet;
        delete book.Sheets[oldDeathSheet];
        book.Sheets[newDeathSheet] = rebuildSheet(nextHeaders, nextRows);
      }
    }
    if (job.kind === "combined" && book.Sheets["Ghi chu"]) {
      const aoa = XLSX.utils.sheet_to_json(book.Sheets["Ghi chu"], { header: 1, defval: "", raw: true });
      const headers = aoa[0] || ["Nội dung", "Giá trị"];
      const nextRows = aoa.slice(1)
        .filter(row => row[0] !== "Nguồn Sổ A6")
        .map(row => row[0] === "Ngày tử vong"
          ? [row[0], String(row[1] || "").replace(/A6,\s*sau đó\s*/i, "")]
          : row);
      book.Sheets["Ghi chu"] = rebuildSheet(headers, nextRows);
    }
  }
  return unzip(XLSX.write(book, { type: "array", bookType: "xlsx", compression: true }));
}

// Bộ lọc chuỗi 95-95-95 (ô chọn của giao diện) và số ước tính.
function cascadeCases(population) {
  const areas = (prefix) => [...new Set(population.map((r) => r[prefix + "Province"]).filter(Boolean))].sort();
  const commune = (prefix, province) => population.find((r) => r[prefix + "Province"] === province && r[prefix + "Commune"])?.[prefix + "Commune"] || "";
  const cur = areas("cur");
  const perm = areas("perm");
  const cases = [
    { name: "mặc định", filters: { residence: "current", province: "", commune: "", sex: "", ageGroup: "" }, estimate: "" },
    { name: "ước tính", filters: { residence: "current", province: "", commune: "", sex: "", ageGroup: "" }, estimate: "1500" },
    { name: "ước tính không hợp lệ", filters: { residence: "current" }, estimate: "12,5" },
    { name: "ước tính 0", filters: { residence: "current" }, estimate: "0" },
    { name: "thường trú", filters: { residence: "permanent", province: "", commune: "", sex: "", ageGroup: "" }, estimate: "900" },
    { name: "nữ", filters: { residence: "current", sex: "Nữ" }, estimate: "" },
    { name: "nhóm tuổi", filters: { residence: "current", ageGroup: "30–44" }, estimate: "" },
    { name: "tuổi không rõ", filters: { residence: "current", ageGroup: "Không rõ" }, estimate: "" },
  ];
  for (const province of cur.slice(0, 3)) {
    cases.push({ name: "tỉnh hiện tại " + province, filters: { residence: "current", province }, estimate: "" });
    const c = commune("cur", province);
    if (c) cases.push({ name: "xã hiện tại " + c, filters: { residence: "current", province, commune: c }, estimate: "40" });
  }
  for (const province of perm.slice(0, 2)) {
    cases.push({ name: "tỉnh thường trú " + province, filters: { residence: "permanent", province: province.replace(/^(Thành phố|Tỉnh) /, "") }, estimate: "" });
  }
  return cases;
}

// Nguồn TT05 (số đang điều trị, có tải lượng, ức chế của một quý) với bản ghi Ne của app.
const TT05_SOURCES = [
  { kind: "tt05", endDate: "2025-12-31", treated: 820, viralTested: 700, suppressed: 650, period: "2025-Q4", periodLabel: "Quý 4/2025", provinces: ["Thành phố Hồ Chí Minh"], missingProvinces: [], units: ["PKNT Giả định HCM-1"] },
  { kind: "tt05", endDate: "", treated: "910", viralTested: "", suppressed: "-3", period: "2026-Q2", periodLabel: "Quý 2/2026", provinces: ["Tỉnh Đồng Nai", "Thành phố Hồ Chí Minh"], missingProvinces: ["Tỉnh Tây Ninh"], units: [] },
  { kind: "tt05", treated: 0, viralTested: 0, suppressed: 0, period: "2026 Q3" },
  { kind: "tt05", endDate: "30/09/2024", treated: "abc", viralTested: null, suppressed: 12.5, period: "2024Q3", provinces: "không phải mảng" },
];

// Trường hợp biên của ghép nối, đối soát từng cặp, bộ dữ liệu chung, trên dữ liệu tự dựng (bên HIV INFO qua mapHivRecord,
// giá trị là chữ như dòng gốc; bên HMED của phép ghép chỉ có các trường định danh).
function edgeCases(link, patients, hiv, comparisons, cutoff) {
  const L = (o) => ({ name: "Nguyễn Văn An", birthYear: "1980", sex: "Nam", ...o });
  const R = (o) => ({ name: "Nguyễn Văn An", birthYear: 1980, sex: "Nam", ...o });
  const A = "079080000001";
  const C = "079080000003";
  const B = "023456781";
  const linkSpecs = [
    { name: "thành phần liên thông, chỉ số vào không theo thứ tự", a6: false,
      left: [L({ cccd: A }), L({ cccd: C }), L({ cmnd: B }), L({ cccd: A })],
      right: [R({ cmnd: B }), R({ cccd: A, cmnd: B })] },
    { name: "CCCD có cờ không dùng ở tầng 1", a6: false,
      left: [L({ cccd: "079085000001", dxDate: "2020-01-01" }), L({ name: "Lê Thị Bình", sex: "Nữ", cccd: "079180000002" })],
      right: [R({ cccd: "079085000001", dxDate: "01/01/2020" }), R({ name: "Lê Thị Bình", sex: "Nữ", cccd: "079180000002" })] },
    { name: "khớp nhiều ở tầng ngày XNKĐ, BHYT", a6: false,
      left: [L({ dxDate: "2019-05-05" }), L({ dxDate: "05/05/2019" }), L({ bhyt: "dn4791234567890" }), L({ bhyt: "GD-479-1234" })],
      right: [R({ dxDate: "2019-05-05", bhyt: "DN4791234567890" }), R({ bhyt: "GD4791234" })] },
    { name: "thiếu họ tên, năm sinh hoặc giới", a6: false,
      left: [L({ name: "Không rõ", cccd: A }), L({ birthYear: "", birthDate: "12/03/1980", cccd: A }), L({ sex: "", cccd: A }), L({ birthYear: "1899", cccd: A })],
      right: [R({ cccd: A }), R({ cccd: A, birthYear: null })] },
  ];
  for (const a6 of [true, false]) {
    linkSpecs.push({ name: "địa chỉ hiện tại so với thường trú" + (a6 ? " (Sổ A6)" : ""), a6,
      left: [L({ curProvince: "Long An", curCommune: "Xã Mỹ Lạc" }),
        L({ name: "Trần Hùng", permProvince: "Đồng Nai", permCommune: "Biên Hòa", curProvince: "Đồng Nai", curCommune: "Tân Phong" })],
      right: [R({ permProvince: "Tỉnh Long An", permCommune: "Mỹ Lạc" }),
        R({ name: "Trần Hùng", curProvince: "Tỉnh Đồng Nai", curCommune: "Phường Tân Phong" })] });
  }
  const linkCases = linkSpecs.map((c) => ({ ...c, result: plain(link.linkRecords(c.left, c.right, { a6: c.a6 })) }));

  // Đối soát một cặp khi hồ sơ HIV INFO đổi vài trường (giá trị đã chuẩn hóa), ở hai ngày chốt.
  const VARIANTS = [
    {},
    { status: "Tử vong", deathDate: "", treatStatus: "Đang điều trị" },
    { dxDate: "2020-01-01", deathDate: "2020-01-01", treatStatus: "Đang điều trị" },
    { deathDate: "2025-06-01", treatStatus: "Đang điều trị ARV" },
    { deathDateInvalid: true, deathDate: "", treatStatus: "Đang dùng ARV" },
    { treatStatus: "Chuyển đến", arvDate: "2000-01-01" },
    { treatStatus: "Chưa điều trị", dxDate: "" },
    { cmnd: "123456789", risk: "", permProvince: "", curCommune: "Khác" },
    { treatStatus: "Không điều trị", dxDate: "2030-01-01" },
    { status: "Còn sống", deathDate: "", deathDateInvalid: false, treatStatus: "đang điều trị" },
  ];
  const perStatus = new Map();
  const picked = comparisons.filter((c) => {
    const n = perStatus.get(c.check.hmedStatus) || 0;
    perStatus.set(c.check.hmedStatus, n + 1);
    return n < 2;
  });
  const checkCases = [];
  for (const c of picked) for (const variant of VARIANTS) for (const cut of [cutoff, "2025-12-31"]) {
    checkCases.push({ hivIdx: c.hivIdx, hmedIdx: c.hmedIdx, cutoff: cut, variant,
      result: plain(link.crossCheck({ hiv: { ...hiv[c.hivIdx], ...variant }, hmed: patients[c.hmedIdx], cutoffDate: cut })) });
  }

  // Bộ dữ liệu chung: địa bàn bổ sung từ bên kia, phạm vi trong tỉnh, ngoại tỉnh, nhóm tuổi tại ngày tử vong.
  const byStatus = (status) => patients[comparisons.find((c) => c.check.hmedStatus === status).hmedIdx];
  const active = byStatus("Đang điều trị");
  const dead = byStatus("Tử vong");
  const moved = byStatus("Chuyển đến");
  const H = (o) => ({ name: "Nguyễn Văn An", birthYear: "1980", sex: "Nam", dxDate: "2015-03-04", ...o });
  const hivRows = [
    H({ permProvince: "Long An", permCommune: "", curProvince: "", curCommune: "Xã A" }),
    H({ deathDate: "2020-02-02", permProvince: "Long An", permCommune: "Xã B" }),
    H({ dxDate: "2030-01-01" }),
    H({ sex: "", birthYear: "", status: "Tử vong" }),
    H({ curProvince: "Tây Ninh", curCommune: "" }),
  ];
  const basePatients = [
    { ...active, permProvince: "", permCommune: "Xã Mỹ Lạc", curProvince: "Tỉnh Long An", curCommune: "", province: "Long An" },
    { ...dead, permProvince: "Đồng Nai", permCommune: "", province: "Đồng Nai", birthYear: 1950 },
    { ...active, permProvince: "", province: "Long An" },
    { ...moved, permProvince: "Tỉnh Long An", permCommune: "Xã C", province: "Long An" },
    { ...dead, birthYear: 2010, sex: "Nữ", curProvince: "Tây Ninh", curCommune: "Xã D" },
  ];
  const lk = {
    pairs: [{ hivIdx: 0, hmedIdx: 0, tier: 1 }, { hivIdx: 4, hmedIdx: 4, tier: 3 }],
    ambiguous: [{ hivIdxs: [3], hmedIdxs: [3], tier: 2 }],
    unmatchedHiv: [1, 2], unmatchedHmed: [1, 2],
  };
  const combinedCases = [];
  for (const [label, localProvince, pts] of [
    ["không có tỉnh tham chiếu, nhiều tỉnh", "", basePatients],
    ["tỉnh tham chiếu Long An", "Long An", basePatients],
    ["một tỉnh HMED", "", basePatients.map((p) => ({ ...p, province: "Tỉnh Long An" }))],
  ]) {
    for (const cut of [cutoff, "2019-12-31"]) {
      const combined = link.buildCombined(hivRows, pts, lk, cut, { localProvince });
      combinedCases.push({ name: label + " @" + cut, cutoff: cut, localProvince, patients: plain(pts), link: lk,
        combined: plain(combined), summary: plain(link.summarizeCombined(combined)) });
    }
  }
  // Đối soát tử vong trên bộ nhỏ: Sổ A6 khớp HMED ở tầng 1 khi cặp HIV INFO – HMED khớp tầng 1 (dùng cho 95-95-95), dòng A6
  // khớp nhiều ở HIV INFO làm hồ sơ của cặp phải xác minh, tử vong đúng ngày chốt và sau ngày chốt, cầu nối, HMED tử vong
  // không rõ ngày, nguyên nhân tử vong ghi "Mã 7".
  const A6 = (o) => ({ idx: 0, sheet: "A6", name: "", sex: "Nam", vnGroup: "", paper: false, birthDate: "", birthYear: 1980, cccd: "", cmnd: "",
    bhyt: "", dxDate: "", permProvince: "", permCommune: "", curProvince: "", curCommune: "", permAddress: "", curAddress: "",
    deathDate: "", deathPlace: "", deathCause: "", icd: "", ...o });
  const P = (base, o) => ({ ...base, birthYear: 1980, sex: "Nam", cccd: "", cmnd: "", id: "", bhyt: "", dxDate: "", permProvince: "",
    permCommune: "", curProvince: "", curCommune: "", ...o });
  const deathHiv = [
    H({ name: "Phan Văn Một", cmnd: "111111111", permProvince: "Long An", permCommune: "Xã Một" }),
    H({ name: "Võ Thị Hai", birthYear: "1975", sex: "Nữ", cccd: "079175000020", dxDate: "2010-01-01" }),
    H({ name: "Võ Thị Hai", birthYear: "1975", sex: "Nữ", dxDate: "2010-01-01" }),
    H({ name: "Đỗ Văn Ba", cccd: "079080000030" }),
    H({ name: "Đỗ Văn Bốn", cccd: "079080000040" }),
    H({ name: "Lý Văn Năm", cccd: "079080000050", dxDate: "2016-06-06" }),
    H({ name: "Mai Văn Sáu", cccd: "079080000060", status: "Tử vong", deathDate: "2026-03-03", deathCause: "Mã 7 - Không rõ" }),
    H({ name: "Hà Văn Bảy", cccd: "079080000070", deathDate: "2026-02-02", deathCause: "0" }),
  ];
  const deathPatients = [
    P(active, { name: "Phan Văn Một", cccd: "079080000010", cmnd: "111111111" }),
    P(active, { name: "Võ Thị Hai", birthYear: 1975, sex: "Nữ", cccd: "079175000020", bhyt: "HC4790000000002", dxDate: "2011-11-11" }),
    P(dead, { name: "Lý Văn Năm", permProvince: "Tây Ninh", permCommune: "Xã Năm", dxDate: "2017-07-07" }),
    P(dead, { name: "Mai Văn Sáu", cccd: "079080000060", endDate: "" }),
    P(dead, { name: "Hà Văn Bảy", cccd: "079080000070" }),
  ];
  const deathA6 = [
    A6({ name: "Phan Văn Một", cccd: "079080000010", deathDate: "2026-10-01", curProvince: "Long An", curCommune: "Xã Một", icd: "40. Bệnh mạch máu não" }),
    A6({ name: "Võ Thị Hai", birthYear: 1975, sex: "Nữ", dxDate: "2010-01-01", deathDate: "2026-09-09" }),
    A6({ name: "Võ Thị Hai", birthYear: 1975, sex: "Nữ", bhyt: "HC4790000000002", deathDate: "2026-09-10" }),
    A6({ name: "Đỗ Văn Ba", cccd: "079080000030", deathDate: cutoff }),
    A6({ name: "Đỗ Văn Bốn", cccd: "079080000040", deathDate: "2026-11-30" }),
    A6({ name: "Lý Văn Năm", cccd: "079080000050", curProvince: "Tây Ninh", curCommune: "Xã Năm", deathDate: "2026-08-08", icd: "B20", deathCause: "AIDS" }),
    A6({ name: "Hà Văn Bảy", cccd: "079080000070", deathDate: "2026-02-03", icd: "X70", deathCause: "Tai nạn" }),
  ].map((row, idx) => ({ ...row, idx }));
  const deathLink = link.linkRecords(deathHiv, deathPatients);
  const deathCases = [cutoff, "2026-09-09"].map((cut) => ({
    cutoff: cut, result: plain(link.reconcileDeaths(deathHiv, deathPatients, deathA6, deathLink, cut)),
  }));

  // Gộp Sổ A6: họ tên viết khác cùng khóa, ô trống được điền (cả giấy báo tử, năm sinh), khác ngày sinh, thiếu ngày sinh.
  const mergeSources = [
    [A6({ name: "Lê Văn A", birthDate: "1960-01-01", birthYear: null, deathDate: "2026-01-05", sheet: "Tệp 1" }),
      A6({ name: "Trần B", deathDate: "2026-02-02", paper: true })],
    [A6({ name: "LE VAN A", birthDate: "1960-01-01", birthYear: 1960, deathDate: "2026-01-05", paper: true, cccd: "001060000001", icd: "B20", vnGroup: "1" }),
      A6({ name: "Lê Văn A", birthDate: "1961-01-01", deathDate: "2026-01-05" }),
      A6({ name: "Trần B", deathDate: "2026-02-02", cmnd: "123456789" }),
      A6({ name: "Lê  Văn  A", birthDate: "1960-01-01", deathDate: "2026-01-05", curProvince: "Long An", deathPlace: "Tại nhà" })],
  ].map((rows) => rows.map((row, idx) => ({ ...row, idx })));
  const mergeCase = { sources: mergeSources, result: plain(link.mergeA6(mergeSources)) };

  return {
    linkCases, checkCases, combinedHiv: hivRows, combinedCases,
    deathHiv, deathPatients: plain(deathPatients), deathA6, deathLink: plain(deathLink), deathCases, mergeCase,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const offset = new Date(2026, 0, 1).getTimezoneOffset();
  if (offset !== -420) throw new Error(`Múi giờ không phải UTC+7 (offset ${offset}). Node chưa nhận TZ.`);

  const data = makeLinkage(args.seed);
  const files = write(data, args.data);
  const hivData = await loadHiv(files.hiv);
  const { link, EngineDate } = loadEngine();

  // HMED: đọc từng tệp trong worker, gộp theo thứ tự nạp.
  const hmedSources = files.hmed.map((file) => {
    const XLSX = freshXlsx();
    const name = path.basename(file);
    return { name, parsed: link.parseHmed(readBook(XLSX, file), { xlsx: XLSX, fileName: name }) };
  });
  const merged = link.mergeHmed(hmedSources.map((s) => ({ ...s.parsed, fileName: s.name })));
  const hmedCutoff = merged.meta.maxVisitDate || hivData.dataCutoff;
  const provinces = merged.meta.provinces || [];
  const ctx = { link, EngineDate, hivRows: hivData.rows, patients: merged.patients };

  // Từng tệp Sổ A6 riêng (cả tệp lỗi), và gộp các tệp hợp lệ.
  const a6Files = files.a6.map((file) => {
    const XLSX = freshXlsx();
    try {
      return { name: path.basename(file), rows: plain(link.parseA6(readBook(XLSX, file), { xlsx: XLSX })) };
    } catch (error) {
      return { name: path.basename(file), error: error.message };
    }
  });
  {
    const XLSX = freshXlsx();
    try {
      link.parseA6(readBook(XLSX, files.a6Error), { xlsx: XLSX });
      a6Files.push({ name: path.basename(files.a6Error), rows: [] });
    } catch (error) {
      a6Files.push({ name: path.basename(files.a6Error), error: error.message });
    }
  }

  const hivName = path.basename(files.hiv);
  const hmedNames = files.hmed.map((f) => path.basename(f));
  const a6Names = files.a6.map((f) => path.basename(f));
  const xa = (cutoff, a6, extra = {}) => ({
    tier: "XA", cutoff, files: a6, localProvince: "", includeCascade: false, includeA6: true, dataCutoff: hivData.dataCutoff,
    sources: { hiv: hivName, hmed: hmedNames, a6: a6.map((f) => path.basename(f)) }, ...extra,
  });
  const tinh = (cutoff, localProvince, extra = {}) => ({
    tier: "TINH", cutoff, files: [], localProvince, includeCascade: true, includeA6: false, dataCutoff: hivData.dataCutoff,
    sources: { hiv: hivName, hmed: hmedNames }, ...extra,
  });
  const runSpecs = [
    { name: "xã, ngày chốt mặc định", job: xa(hmedCutoff, files.a6), exports: ["reconciliation", "warnings", "combined", "deaths"] },
    { name: "xã, ngày chốt 31/12/2025", job: xa("2025-12-31", files.a6) },
    { name: "xã, ngày chốt 30/06/2024", job: xa("2024-06-30", files.a6.slice(0, 2)) },
    { name: "xã, không có Sổ A6", job: xa(hmedCutoff, []) },
    { name: "xã, Sổ A6 có tệp lỗi", job: xa(hmedCutoff, [...files.a6, files.a6Error]) },
    { name: "tỉnh, ngày chốt mặc định", job: tinh(hmedCutoff, ""), exports: ["reconciliation", "warnings", "combined"], cascade: true },
    { name: "tỉnh, tỉnh tham chiếu " + provinces[0], job: tinh(hmedCutoff, provinces[0] || ""), cascade: true },
    { name: "tỉnh, tỉnh tham chiếu " + provinces[1], job: tinh("2025-12-31", provinces[1] || ""), cascade: true },
    { name: "tỉnh, ngày chốt 30/06/2024", job: tinh("2024-06-30", ""), cascade: true },
  ];

  const runs = [];
  let hivMapped = null;
  let firstSnapshot = null;
  for (const spec of runSpecs) {
    const { tier, cutoff, localProvince, includeCascade, includeA6, sources, dataCutoff } = spec.job;
    const out = { name: spec.name, job: { tier, cutoff, a6Files: spec.job.files.map((f) => path.basename(f)), localProvince, includeCascade, includeA6, sources, dataCutoff } };
    let result;
    try {
      result = runLink(ctx, spec.job);
    } catch (error) {
      out.error = error.message;
      runs.push(out);
      continue;
    }
    if (!hivMapped) hivMapped = result.hivMapped;
    if (!firstSnapshot) firstSnapshot = result.snapshot;
    out.a6Rows = result.a6Rows;
    out.result = result.value;
    if (spec.cascade) {
      out.cascades = cascadeCases(result.value.population).map((c) => ({
        ...c,
        result: plain(link.cascade959595({ cutoffDate: cutoff, population: result.value.population, hivRecords: undefined, estimate: c.estimate, filters: c.filters, treatmentSource: undefined })),
      }));
      const records = cloneInto(hivData.records.map(({ r, ...rest }) => rest), EngineDate);
      out.tt05 = TT05_SOURCES.map((source, i) => {
        const filters = i === 1 ? { residence: "current", province: provinces[0] || "" } : { residence: i === 3 ? "permanent" : "current" };
        return { source, filters, estimate: i ? "2000" : "", result: plain(link.cascade959595({ cutoffDate: cutoff, population: result.value.population, hivRecords: records, estimate: i ? "2000" : "", filters, treatmentSource: source })) };
      });
    }
    if (spec.exports) {
      out.exports = {};
      for (const kind of spec.exports) {
        out.exports[kind] = runExport(ctx, result.snapshot, { kind, includeA6, treatmentSourceNote: "Bản ghi sau ghép HIV INFO – HMED" });
      }
      if (!includeA6) {
        try {
          runExport(ctx, result.snapshot, { kind: "deaths", includeA6 });
        } catch (error) {
          out.exports.deathsError = error.message;
        }
      }
    }
    runs.push(out);
  }

  const edges = edgeCases(link, merged.patients, hivMapped, runs[0].result.comparisons, hmedCutoff);

  // Tệp xuất của lượt đầu với vài hồ sơ HMED đang điều trị đã ghép được sửa tay (kết quả ghép, bộ dữ liệu chung, đối soát tử
  // vong giữ nguyên): hạn BHYT đúng ngày chốt, có thẻ không có hạn, có hạn không có thẻ; năm sinh khác HIV INFO; CCCD và CMND
  // cùng 9 số nhưng khác nhau.
  const exportEdges = (() => {
    const active = runs[0].result.comparisons.filter((c) => c.check.hmedStatus === "Đang điều trị").slice(0, 3);
    const born = (c) => (Number(hivMapped[c.hivIdx].birthYear) || 1980) + 1;
    const patches = [
      { hmedIdx: active[0].hmedIdx, patch: { bhyt: "DN4797912345670", bhytExpiry: firstSnapshot.cutoff, birthYear: born(active[0]) } },
      { hmedIdx: active[1].hmedIdx, patch: { bhyt: "DN4797912345671", bhytExpiry: "", id: "023456781", cmnd: "023456782" } },
      { hmedIdx: active[2].hmedIdx, patch: { bhyt: "", bhytExpiry: "2027-01-01", birthYear: null } },
    ];
    const patients = firstSnapshot.patients.slice();
    for (const { hmedIdx, patch } of patches) patients[hmedIdx] = { ...patients[hmedIdx], ...patch };
    const snapshot = { ...firstSnapshot, patients };
    const exports = {};
    for (const kind of ["reconciliation", "warnings"]) {
      exports[kind] = runExport(ctx, snapshot, { kind, includeA6: true, treatmentSourceNote: "Bản ghi sau ghép HIV INFO – HMED" });
    }
    return { run: runs[0].name, patches, exports };
  })();
  // mapHivRecord trên bản ghi của app (nguồn TT05 của chuỗi 95-95-95): dòng gốc trước, trường bản ghi app sau.
  const mappedApp = cloneInto(hivData.records.map(({ r, ...rest }) => rest), EngineDate).map((rec) => plain(link.mapHivRecord(rec)));

  // mapHivRecord trên các dòng tự dựng: tên cột viết khác (bỏ dấu, chữ hoa, tên trường), cột trùng nghĩa, nhiều cột ngày
  // kết thúc điều trị, ngày tử vong không hợp lệ, giá trị "không rõ".
  const mapCases = [
    { "Họ tên": "  Nguyễn  Văn   An ", "Giới tính": "male", "Ngày sinh": "05/06/1980", "Số CCCD": "079 080 001 234", "CMND": "12345678.0",
      "Thẻ BHYT": "dn-4-79-1234567890", "Ngày XNKĐ": "2020-01-02", "Ngày ARV": "", "Ngày điều trị ARV lần đầu": "03/02/2020",
      "Ngày kết thúc điều trị": "10/10/2025", "Ngày chuyển đi": "01/09/2025", "Ngày tử vong": "abc", "Trạng thái 2": "Tử vong",
      "Đối tượng": "NCMT; MD", "Tỉnh thường trú": " TP. Hồ Chí Minh ", "Xã thường trú": "Phường  Bến Nghé" },
    { "Mã BN": "X1", "Họ và tên": "không rõ", "Giới": "F", "Năm sinh": "1890", "Ngày sinh": "1990", "Ngày tử vong": "31/02/2024",
      "Tỉnh HT": "TP. HCM", "Xã HT": "P. 1", "Tỉnh hiện tại": "Khác", "Trạng thái điều trị": "Bỏ trị", "Nguyên nhân TV": "AIDS" },
    { "HO VA TEN": "Lê Thị B", "gioi": "Nữ", "NAM SINH": "1975", "ngay xnkd": "1/2/2003", "Trang thai dieu tri": "Đang điều trị",
      "Tai luong virus": "<200", "Ngay XN TLVR": "15/03/2024", "Ngày ngừng điều trị": "2024-02-30", "Ngày bỏ trị": "20/01/2024" },
    { "name": "Phạm B", "sex": "Nữ", "birthYear": "2001", "cccd": "079301000001", "arvEndDate": "2024-05-05", "Ngày bỏ trị": "2024-04-04",
      "status": "Còn sống", "Trạng thái người nhiễm": "Tử vong", "risk": "", "Đối tượng 2": "Vợ/chồng/bạn tình của NNHIV" },
    { "Họ tên": "Trần C", "Năm sinh": "85", "Ngày sinh": "", "Giới tính": "Nam", "Số CMND": "023 456 789", "Số thẻ BHYT": "GD4797912345678",
      "Ngày XN khẳng định đầu tiên": "31/12/2019", "Ngày tử vong": "01/01/2019", "Cơ sở điều trị hiện tại": "  OPC   Quận 1 " },
    {},
  ];
  const mapped = mapCases.map((row) => ({ row, result: plain(link.mapHivRecord(row)) }));

  // Ánh xạ nguyên nhân tử vong: mọi cặp mã VN (ICD) và nguyên nhân của bộ dữ liệu giả.
  const icds = [...new Set(A6_CAUSES.map(([, icd]) => icd).concat(["A15 - A19", "b20.1", "J12-J18; X70", "C22", "Y85", "R96", "O80", "N18", "Z99", "40. Đột quỵ", "51 . Suy thận mạn", "79. Già yếu", "12. Tai nạn khác (V01)", "B01-B03", "b01 - b03; X70", "Z00–Z02"]))];
  const causes = [...new Set(A6_CAUSES.map(([cause]) => cause).concat(["Chết do AIDS", "Bệnh do HIV", "mắc lao phổi", "Tự sát", "Sốc heroin", "khác: ung thư", "Sốt về chiều tối"]))];
  const deathCauses = [];
  for (const icd of icds) for (const cause of causes) deathCauses.push({ icd, cause, result: plain(link.mapDeathCause(icd, cause)) });

  const result = {
    format: ORACLE_FORMAT,
    legacy: "HEAD 1.0 (legacy/src/modules/linkage/engine.js, worker của legacy/src/modules/linkage/ui.js)",
    timezone: process.env.TZ,
    now: new Date(NOW).toISOString(),
    seed: args.seed,
    hiv: { file: hivName, ...hivData.summary, dataCutoff: hivData.dataCutoff, mapped: hivMapped, mappedApp, mapCases: mapped },
    hmed: { files: hmedNames, patients: merged.patients.length, maxVisitDate: merged.patients.maxVisitDate || "", meta: plain(merged.meta) },
    a6Files,
    edges,
    exportEdges,
    deathCauses,
    runs,
  };
  fs.mkdirSync(path.dirname(args.out), { recursive: true });
  fs.writeFileSync(args.out, JSON.stringify(result) + "\n");
  const ok = runs.filter((r) => !r.error);
  console.log(`Đã ghi ${args.out}: ${runs.length} lượt (${runs.length - ok.length} lỗi), ` +
    ok.map((r) => `${r.result.link.pairs.length} cặp/${r.result.link.ambiguous.length} khớp nhiều/${r.result.a6Summary.cases.length} ca tử vong`).join("; ") +
    `; ${deathCauses.length} cặp nguyên nhân tử vong.`);
}

main().catch((error) => {
  console.error(error.stack || String(error));
  process.exit(1);
});
