"use strict";

// Oracle cho tổng hợp dịch tễ và KPI của HEAD 1.0 (app.js): mn (Kn trên dữ liệu phân tích, Re trên dữ liệu thô, ghép số
// gộp trùng và ca phụ), kn (KPI), reportKpiNotes (ghi chú KPI), Kn trên dữ liệu so sánh (Le), Kn theo tháng và Kn theo
// tháng tính "đến cùng ngày" (exportSameDay) như trang HTML nhúng. Bản TỈNH và bản VIỆN (ht) xen kẽ.
// Ghi oracle/out/epi.oracle.json.
//
//   node oracle/epi-probes.cjs [--out <thư mục>]
//
// Chưa gồm phạm vi tuyến (activeTier = null) và phần so sánh với số tham chiếu khu vực, cả nước.
process.env.TZ = "Asia/Ho_Chi_Minh";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { loadLegacyApp } = require("./lib/legacy-app.cjs");
const { readTable } = require("./lib/read-table.cjs");
const { toJson } = require("./run.cjs");
const synth = require("./make-synth-hivinfo.cjs");
const { recordTables, rng } = require("./pipeline-probes.cjs");
const { options, periodYears, randomPeriod, randomCutoff, randomSelection, setMinority } = require("./filter-probes.cjs");

const FORMAT = 1;
// Ngày xuất dữ liệu cố định, như pipeline-probes (cờ lỗi logic đọc ngày này).
const EXPORT_DATE = new Date(2026, 11, 1, 15, 30);

// Giá trị bổ sung cho bảng ngẫu nhiên (bộ ngẫu nhiên riêng, không làm đổi dữ liệu của các oracle khác): kết quả sinh
// phẩm nhanh, giới "Female" (chứa "male"), trạng thái ARV ngừng/mất dấu, ngày kết thúc ARV trùng các ngày chốt cố định,
// mã dân tộc dạng số (khóa dạng chỉ số mảng của đối tượng JS), đối tượng "Nghi ngờ" (nhóm Nghi ngờ AIDS nhưng ô gốc
// không có chữ AIDS).
const RAPID_VALUES = ["Nhiễm mới", "Nhiễm lâu", "recent", "Long-term", "", "Âm tính", "NHIỄM MỚI"];
const EXTRA = {
  sex: ["Female", "female", "FEMALE", "Male", "Nữ"],
  artStatus: ["Mất dấu", "Đã mất dấu", "Ngừng điều trị", "Tạm ngừng", "Dừng điều trị", "Lost to follow-up", "Stopped",
    "Transferred out", "Đã bỏ trị"],
  arvEnd1: ["31/12/2024", "29/02/2024", "01/01/2025", "28/02/2024", "01/03/2024"],
  ethnicity: ["01", "1", "10", "007", "0", "4294967295"],
  risk: ["Nghi ngờ", "nghi aids", "LAO PHỔI", "Bệnh nhân lao"],
};

function enrich(t, rand) {
  const { columns, rows } = t;
  const colMap = (field, names) => columns.find((c) => names.includes(c));
  const cols = {
    sex: colMap("sex", ["Giới tính", "Giới"]),
    artStatus: colMap("artStatus", ["Trạng thái điều trị hiện tại"]),
    arvEnd1: colMap("arvEnd1", ["Ngày kết thúc điều trị"]),
    ethnicity: colMap("ethnicity", ["Dân tộc"]),
    risk: colMap("risk", ["Đối tượng", "Đối tượng 2"]),
  };
  const dates = {
    dx: colMap("dx", ["Ngày XN khẳng định đầu tiên", "Ngày XNKĐ"]),
    arv: colMap("arv", ["Ngày điều trị ARV lần đầu", "Ngày ARV"]),
    death: colMap("death", ["Ngày tử vong"]),
    arvEnd2: colMap("arvEnd2", ["Ngày bỏ trị"]),
    arvEnd3: colMap("arvEnd3", ["Ngày chuyển đi"]),
  };
  const newColumns = [...columns];
  if (!cols.arvEnd1 && rand() < 0.5) newColumns.push((cols.arvEnd1 = "Ngày kết thúc điều trị"));
  // Bảng không có cột đối tượng luôn có cột sinh phẩm nhanh (bảng 15: dòng cần cả hai cột hiện "Không có trường").
  const rapid = !cols.risk || rand() < 0.6 ? "Kết quả XN bằng sinh phẩm nhanh" : null;
  if (rapid) newColumns.push(rapid);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const newRows = rows.map((row) => {
    const out = { ...row };
    for (const [field, values] of Object.entries(EXTRA)) {
      if (cols[field] && rand() < 0.3) out[cols[field]] = pick(values);
    }
    if (rapid) out[rapid] = pick(RAPID_VALUES);
    // Hồ sơ còn sống, bắt đầu ARV năm 2020, kết thúc đúng ngày chốt cố định (biên "kết thúc sau ngày chốt").
    if (cols.arvEnd1 && dates.dx && rand() < 0.3) {
      out[cols.arvEnd1] = pick(["31/12/2024", "29/02/2024"]);
      out[dates.dx] = "15/03/2020";
      if (dates.arv) out[dates.arv] = "01/04/2020";
      if (dates.death) out[dates.death] = "";
      if (dates.arvEnd2) out[dates.arvEnd2] = "";
      if (dates.arvEnd3) out[dates.arvEnd3] = "";
    }
    return out;
  });
  // Nơi lấy máu của nhóm lao/nghi AIDS đồng ý XNNM qua nhiều năm (bảng 16), cột họ tên, bảng không có cột giới (dòng
  // "Nghi trùng Họ tên + Năm sinh + Giới" của bảng 13 chỉ hiện khi có đủ ba cột).
  const consent = colMap("consent", ["Đồng ý làm XNNM"]) || (rand() < 0.5 ? "Đồng ý làm XNNM" : null);
  const site = colMap("site", ["Nơi lấy máu"]) || (consent ? "Nơi lấy máu" : null);
  for (const c of [consent, site]) if (c && !newColumns.includes(c)) newColumns.push(c);
  const name = rand() < 0.5 ? "Họ và tên" : null;
  if (name) newColumns.push(name);
  const dropSex = rand() < 0.3;
  const sexCols = dropSex ? newColumns.filter((c) => c === "Giới tính" || c === "Giới") : [];
  for (const row of newRows) {
    if (consent && site && cols.risk && dates.dx && rand() < 0.3) {
      row[cols.risk] = pick(["LAO PHỔI", "Bệnh nhân lao", "Người có triệu chứng nghi ngờ AIDS"]);
      row[consent] = pick(["Có", "có", "Không", "1"]);
      row[site] = pick(["BV Phổi", "TTYT Quận 1", "Bệnh viện Đa khoa", "BV Phổi", "Không rõ", ""]);
      row[dates.dx] = pick(["10/05/2018", "03/03/2021", "20/08/2023", "15/01/2024", "02/02/2016"]);
    }
    // Hồ sơ còn sống, đã bắt đầu ARV, trạng thái mất dấu, không có ngày kết thúc (ARV tại ngày chốt theo trạng thái).
    if (cols.artStatus && dates.dx && rand() < 0.1) {
      row[cols.artStatus] = pick(["Mất dấu", "Đã mất dấu", "mất dấu"]);
      row[dates.dx] = "15/03/2019";
      if (dates.arv) row[dates.arv] = "01/04/2019";
      for (const c of [cols.arvEnd1, dates.arvEnd2, dates.arvEnd3, dates.death]) if (c) row[c] = "";
    }
    if (name) row[name] = pick(["Nguyễn Văn A", "Trần Thị B", "Lê Văn C", "", "Phạm Thị D"]);
    for (const c of sexCols) delete row[c];
  }
  return { ...t, columns: newColumns.filter((c) => !sexCols.includes(c)), rows: newRows };
}

function withFlags(app, recs) {
  for (const rec of recs) {
    rec.flags = app.Ri(rec);
    rec.anyLogic = rec.flags.some(Boolean);
  }
  return recs;
}

// Tuyến của lượt (như đối tượng window.HEADTier mà trang chào dựng): tên/mã tỉnh, xã lấy từ dữ liệu hoặc từ danh sách
// phân công Viện, có biến thể tên (tiền tố, chỉ có mã, không khớp); Viện có hoặc không có selectedInstitute, có mã Viện
// không tồn tại.
const TIER_IDS = ["TINH", "XA", "VIEN", "TW", null];
function randomTier(app, rand, deduped, k) {
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const id = TIER_IDS[(k + Math.floor(rand() * 5)) % 5];
  if (!id) return null;
  const reg = app.tiersData;
  const insts = reg.institutes.list;
  const area = { provinceCode: null, provinceName: null, communeCode: null, communeName: null, institute: null };
  const rec = pick(deduped);
  const instProv = pick(pick(insts).provinces);
  const province = pick([
    () => [rec.province, rec.provinceCode || null],
    () => [instProv.name, instProv.code],
    () => [null, rec.provinceCode || instProv.code],
    () => ["Tỉnh " + String(rec.province).replace(/^(Tỉnh|Thành phố)\s+/i, ""), null],
    () => ["Tỉnh Không Có", "99"],
    // Mã không đệm số 0 của một hồ sơ không có tên tỉnh (hồ sơ như vậy so theo mã, mã đệm 2 chữ số).
    () => {
      const noName = deduped.filter((r) => (!r.province || r.province === "Không xác định") && /^\s*0\d\s*$/.test(r.provinceCode || ""));
      return [null, String(Number((noName.length ? pick(noName) : rec).provinceCode || instProv.code))];
    },
  ])();
  if (id === "TINH" || id === "XA") [area.provinceName, area.provinceCode] = province;
  if (id === "XA") {
    [area.communeName, area.communeCode] = pick([
      () => [rec.commune, rec.communeCode || null],
      () => [rec.commune, null],
      () => [null, rec.communeCode || "00000"],
      () => [String(rec.commune).normalize("NFD"), null],
      () => ["Xã Không Có", null],
      // Khác tiền tố (trùng khóa thứ hai) và bỏ dấu (trùng khóa thứ ba).
      () => [String(rec.commune).replace(/^(Xã|Phường|Thị trấn|Đặc khu)\s+/i, "Phường "), null],
      () => [String(rec.commune).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D"), null],
    ])();
  }
  let selected = null;
  if (id === "VIEN") {
    const inst = pick([...insts, { id: "XYZ" }]);
    area.institute = inst.id;
    if (inst.provinces && rand() < 0.5) selected = inst;
  }
  const config = { ...reg.tiers[id] };
  if (selected) config.selectedInstitute = JSON.parse(JSON.stringify(selected));
  return { id, area, config };
}

const KVPN_NUMBERS = ["", "12345", "0", "abc", " 800 ", "1e3", "-5", "12.5", "4000", "Infinity"];
function kvpnState(rand, cutoffIso) {
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const dates = ["", cutoffIso, "2024-06-30", "31/12/2024", "01/09/2026", "xyz", "2026-12-01"];
  const auto = { reg: pick(["", cutoffIso, "2024-06-30"]), nat: pick(["", cutoffIso, "2024-06-30"]) };
  const inputs = {
    natAlive: pick(KVPN_NUMBERS),
    natDead: pick(KVPN_NUMBERS),
    natDate: pick([...dates, auto.nat]),
    kvpnAlive: pick(KVPN_NUMBERS),
    kvpnDead: pick(KVPN_NUMBERS),
    kvpnDate: pick([...dates, auto.reg]),
  };
  return { inputs, auto };
}

// Bản đồ theo xã của một lượt: phần tính số của hàm St (app.js), chép nguyên các bước, gọi các hàm của HEAD 1.0 (Be,
// _e, Xe, Ve, Qi, je, ea, vị từ chất lượng). Bỏ phần vẽ SVG và chế độ cảnh báo PHCR. Bản đồ dịch tễ tính trên dữ liệu
// phân tích (At), bản đồ chất lượng trên dữ liệu thô lọc theo ngày chốt của bản đồ (mặc định reportLifeCutoff, không quá
// ngày chốt z). Địa giới của mỗi tập tỉnh ghi một lần vào `geo` (khóa: mã tỉnh nối bằng dấu phẩy).
const QUALITY_FIELDS = ["missId", "missRoute", "resReview", "flag"];
async function mapProbe(app, dataset, geo) {
  const m = app.map;
  const f = app.filters;
  const shapes = await m.Be();
  const snapshotCutoff = app.reportLifeCutoff();
  const z = m.z();
  const out = {};
  for (const quality of [false, true]) {
    let qualityCutoff = null;
    if (quality) {
      let value = m.me(snapshotCutoff);
      if (m.yt(z) && m.bt(value) > z) value = m.me(z);
      qualityCutoff = m.bt(value) || snapshotCutoff;
    }
    const r = quality ? dataset.raw.filter(f.Hn(false, qualityCutoff)) : f.At();
    const o = m._e(shapes, r);
    if (!o.length) {
      out[quality ? "quality" : "epi"] = null;
      continue;
    }
    const l = m.Xe(o);
    const c = m.Ve(l, o);
    for (const y of l.units) y.rows = [];
    let h = 0;
    for (const y of r) c(y) || h++;
    const d = m.selectedFilter("region");
    const u = m.selectedFilter("communeKey");
    let g = () => true;
    if (d || u) {
      const y = new Set();
      for (const q of m.j()) (!d || d.has(q.region)) && (!u || u.has(q.communeKey)) && c(q, (S) => y.add(S));
      g = u ? (q) => y.has(q) : (q) => y.has(q) || d.has(m.je(q));
    }
    let p = null;
    for (const y of r) if (y.dxDate && (!p || y.dxDate > p)) p = y.dxDate;
    const latestFallback = !(qualityCutoff || snapshotCutoff || p);
    p = qualityCutoff || snapshotCutoff || p || new Date();
    const v = {
      latest: p,
      start12: m.priorYearDate(p, 1),
      ytdStart: new Date(p.getFullYear(), 0, 1),
      prevStart: new Date(p.getFullYear() - 1, 0, 1),
      prevEnd: m.priorYearDate(p),
      pset: new Set(f.Ae()),
    };
    const key = o.map((x) => x.code).join(",");
    if (!(key in geo)) {
      const compact = await m.ea(r);
      // Tập nhiều tỉnh chỉ ghi mã băm SHA-256 của các đường SVG (nối bằng "\n") để tệp oracle không quá lớn.
      const full = o.length === 1;
      const hash = (list) => crypto.createHash("sha256").update(list.join("\n")).digest("hex");
      geo[key] = {
        island: l.hasIsland,
        paths: hash(l.units.map((y) => y.d)),
        compact: hash(compact.units.map((y) => y.d)),
        units: l.units.map((y, i) => ({
          province: y.p.code,
          code: y.c.code,
          name: y.c.name,
          short: y.c.short,
          provinceName: y.p.name,
          ...(full ? { d: y.d, compact: compact.units[i].d } : {}),
          box: compact.units[i].b,
          region: compact.units[i].rg,
        })),
      };
    }
    const inF = l.units.map((y) => g(y));
    const run = { key, unmatched: h, latest: latestFallback ? null : p, inF };
    // Mã xã của hồ sơ ghép vào từng xã trên bản đồ (bấm xã để lọc), như ea.
    const keys = new Map();
    for (const row of r) c(row, (unit) => {
      let set = keys.get(unit);
      if (!set) keys.set(unit, (set = new Set()));
      set.add(row.communeKey);
    });
    run.keys = l.units.map((y) => [...(keys.get(y) || [])]);
    if (!quality) {
      run.metrics = Object.fromEntries(m.On.map(($) => [$.id, l.units.map((y, i) => (inF[i] ? m.Qi($.id, y.rows, v) : null))]));
    } else {
      const alive = r.filter((row) => m.aliveAtReportCutoff(row, qualityCutoff));
      for (const y of l.units) y.qrows = [];
      for (const row of alive) c(row, (unit, rec) => unit.qrows.push(rec));
      run.fields = {};
      for (const S of QUALITY_FIELDS) {
        const B = S === "missId" ? m.E("cccd") && m.E("cmnd") : S === "missRoute" ? m.E("route") : S === "resReview" ? m.E("resCurrent") : true;
        run.fields[S] = l.units.map((y, i) => {
          if (!inF[i]) return null;
          const V = y.qrows;
          let Y = 0;
          for (const it of V) {
            const bad = S === "missId" ? m.lt(m.N(it, "cccd")) && m.lt(m.N(it, "cmnd"))
              : S === "missRoute" ? m.zzRt(it)
              : S === "resReview" ? m.De(it)
              : it.anyLogic || m.An(it);
            if (bad) Y++;
          }
          return [B && V.length ? (100 * Y) / V.length : null, V.length, Y];
        });
      }
    }
    out[quality ? "quality" : "epi"] = run;
  }
  return out;
}

// Danh sách hồ sơ của tab Chất lượng (zzQItems): nhóm, nhãn, dữ liệu đã gộp hay thô, số hồ sơ, mã băm SHA-256 của số dòng
// theo thứ tự danh sách (nối bằng dấu phẩy); danh sách ngắn ghi thêm số dòng.
function qualityListsProbe(app) {
  return app.qualityLists.zzQItems().map((item) => {
    const srcs = item.f().map((row) => row._src);
    return {
      sec: item.sec,
      label: item.label,
      dedup: item.dedup,
      n: srcs.length,
      hash: crypto.createHash("sha256").update(srcs.join(",")).digest("hex"),
      ...(srcs.length <= 40 ? { srcs } : {}),
    };
  });
}

// Lời mô tả trên danh sách hồ sơ của mỗi dòng thô có cờ lỗi logic hoặc lý do trùng lặp: logicErrorDetail cho từng cờ của
// dòng, zzDupReasons (không chọn tuyến: được ghi mã bệnh nhân của dòng nghi trùng).
// Bảng của danh sách chất lượng khi xuất Excel (zzBuildQualityTable(item, rows, true) và tên trang zzSheetName như
// zzQExport): mỗi mục có tên trang, số hồ sơ, mã băm SHA-256 của bảng mã hóa JSON; bảng đầy đủ khi không quá 10 dòng hoặc
// khi full (lượt đầu của dữ liệu nhỏ, dùng làm đầu vào cho oracle/export-probes.cjs). Ô: { s } chữ, { n } số, { d, z }
// ngày (mili giây UTC, định dạng).
function qualityTablesProbe(app, full) {
  const q = app.qualityExport;
  const used = new Set(["muc luc"]);
  const cell = (c) =>
    c && typeof c === "object" && c.t === "d" ? { d: c.v.getTime(), z: c.z } : typeof c === "number" ? { n: c } : { s: String(c) };
  return app.qualityLists.zzQItems().map((item, idx) => {
    const rows = item.f();
    const tbl = q.zzBuildQualityTable(item, rows, true);
    const table = {
      headers: tbl.headers,
      rows: tbl.aoa.slice(1).map((r) => r.map(cell)),
      highlights: tbl.highlights.map((h) => [...h].sort((a, b) => a - b)),
      hasLogic: tbl.hasLogic,
      patientCode: tbl.includePatientCode,
    };
    const out = {
      sec: item.sec,
      label: item.label,
      sheet: rows.length ? q.zzSheetName(item, idx, used) : "",
      n: rows.length,
      hash: crypto.createHash("sha256").update(JSON.stringify(table)).digest("hex"),
    };
    if (full || rows.length <= 10) out.table = table;
    return out;
  });
}

function reasonsProbe(app, dataset, dupMaster) {
  const q = app.qualityLists;
  app.setState({
    colMap: dataset.colMap,
    exportDate: EXPORT_DATE,
    dupStep: dataset.state.dupStep,
    dupMaster,
    cccdSame: dataset.state.cccdSame,
    cccdConflict: q.zzBuildCccdConflictMap(dataset.raw),
    suspectHtnsg: dataset.state.suspect,
    tier: null,
  });
  const out = [];
  for (const row of dataset.raw) {
    const logic = [];
    row.flags.forEach((on, i) => on && logic.push([i, q.logicErrorDetail(row, i)]));
    const dup = q.zzDupReasons(row);
    if (logic.length || dup.length) out.push({ src: row._src, logic, dup });
  }
  return out;
}

// Tham số PHCR của lượt: ba lượt đầu mặc định (k = 2, SD mẫu, tháng T theo ngày chốt, ngưỡng tháng gợi ý); các lượt sau
// ngẫu nhiên: k (có số lẻ, số 0), SD tổng thể, tháng T chọn tay (có tháng thiếu nền, tháng sau ngày chốt), ngưỡng tháng
// nhập tay cho tỉnh của hồ sơ (khóa như normalizeProvinceKey, có giá trị trống để tắt).
const PHCR_RAND = rng(20261219);
function phcrState(app, rand, k, deduped) {
  const pick = (list) => list[Math.floor(rand() * list.length)];
  if (k < 3) return { minExcess: 2, sdMode: "sample", evalMonth: "", minMonthlyByProvince: {} };
  const H = app.issues.HEADAlerts;
  const months = deduped.filter((r) => r.dxDate).map((r) => H.defaultEvalMonth(r.dxDate)?.ym).filter(Boolean);
  const minMonthlyByProvince = {};
  for (const prov of new Set(deduped.map((r) => r.province))) {
    if (rand() < 0.6) minMonthlyByProvince[H.normalizeProvinceKey(prov)] = pick([1, 1, 2, 3, null, 4]);
  }
  if (rand() < 0.3) minMonthlyByProvince["ho chi minh"] = null;
  return {
    minExcess: pick([2, 2, 0, 1, 3, 2.5, 10]),
    sdMode: pick(["sample", "population"]),
    evalMonth: pick(["", "", months.length ? pick(months) : "", "2019-02", "2031-01", "2024-02"]),
    minMonthlyByProvince: rand() < 0.2 ? {} : minMonthlyByProvince,
  };
}

// Tiêu đề thẻ biểu đồ của tab Tình hình dịch (legacy/src/shell/head.html, các thẻ <h3> đổi theo tuyến trong
// applyTierUiToShell) và dòng phụ của hai thẻ "cao nhất", "thấp nhất". chartExcelSpecs đọc hai thứ này từ giao diện.
const CHART_H3 = {
  overviewChart: "Số HIV lũy tích, còn sống và tử vong",
  instituteCompareChart: "So sánh 4 khu vực Viện (theo QĐ 1108/QĐ-BYT ngày 21/4/2026)",
  periodCompare: "Số HIV mới phát hiện và tử vong giữa hai năm cuối kỳ",
  trend: "Xu hướng số ca HIV mới phát hiện và tử vong",
  riskTrend: "Xu hướng số ca HIV mới phát hiện theo nhóm đối tượng",
  monthlyPeriod: "Ca mới và tử vong theo tháng",
  sexNew: "Số HIV mới phát hiện theo giới tính",
  ageChart: "Số HIV mới phát hiện theo nhóm tuổi",
  riskTrend2: "Xu hướng số ca mới phát hiện theo nhóm đối tượng",
  routeChart: "Số HIV mới phát hiện theo đường lây",
  riskChart: "Số HIV mới phát hiện theo nhóm đối tượng",
  aliveAgeSex: "Phân bố ca nhiễm còn sống theo tuổi và giới tính",
  aliveEthnicity: "Số HIV còn sống theo dân tộc",
  aliveRisk: "Số HIV còn sống theo nhóm đối tượng",
  deadAge: "Phân bố ca tử vong theo nhóm tuổi",
  deadRisk: "Phân bố ca tử vong theo nhóm đối tượng",
  deadCause: "Phân bố ca tử vong theo nguyên nhân tử vong",
};
function chartHeading(id, tier, compare) {
  const t = tier?.id;
  const iphcm = t === "VIEN" && (!tier.area?.institute || tier.area.institute === "IPHCM");
  if (id === "kvpnChart") return compare.title;
  if (id === "regionChart") {
    return t === "XA" ? "Phân bố người nhiễm theo khu vực tỉnh cũ (toàn tỉnh)"
      : t === "VIEN" ? "Phân bố người nhiễm theo Tỉnh/thành phố"
      : t === "TW" ? "Phân bố người nhiễm theo Tỉnh/thành phố (toàn quốc)"
      : "Phân bố người nhiễm theo khu vực tỉnh cũ";
  }
  if (id === "topHigh") {
    return t === "XA" ? "Top 5 xã, phường cao nhất trong tỉnh"
      : t === "VIEN" ? (iphcm ? "Phân bố người nhiễm ở khu vực Đông Nam Bộ" : "Top 5 Tỉnh/TP có số ca nhiễm cao nhất trong khu vực")
      : t === "TW" ? "Top 5 Tỉnh/TP có số ca nhiễm cao nhất toàn quốc"
      : "Xã, phường có số ca nhiễm cao nhất";
  }
  if (id === "topLow") {
    return t === "XA" ? "5 xã, phường thấp nhất trong tỉnh"
      : t === "VIEN" ? (iphcm ? "Phân bố người nhiễm ở khu vực Tây Nam Bộ" : "5 Tỉnh/TP có số ca nhiễm thấp nhất trong khu vực")
      : t === "TW" ? "5 Tỉnh/TP có số ca nhiễm thấp nhất toàn quốc"
      : "Xã, phường có số ca nhiễm thấp nhất";
  }
  if (id === "communeTrend") {
    return t === "XA" ? "Xu hướng số ca HIV mới phát hiện tại các xã, phường trọng điểm trong tỉnh"
      : t === "VIEN" || t === "TW" ? "Xu hướng số ca HIV mới phát hiện tại tỉnh/thành phố"
      : "Xu hướng số ca HIV mới phát hiện tại các xã, phường trọng điểm";
  }
  return CHART_H3[id];
}
function chartSub(tier) {
  if (tier?.id === "XA") return "So sánh với toàn tỉnh và các xã/phường cùng tỉnh (không áp dụng khóa xã, có áp dụng lọc quần thể).";
  if (tier?.id === "VIEN" && (!tier.area?.institute || tier.area.institute === "IPHCM")) {
    return "So sánh vùng: không áp dụng lọc địa bàn, có áp dụng lọc giới/tuổi/đối tượng/cư trú.";
  }
  return "";
}

// Biểu đồ xuất Excel (chartExcelSpecs, không gồm hai bản đồ) và slide biểu đồ của trình chiếu (ua: tiêu đề kèm kỳ,
// dòng cảnh báo, số liệu đã chuẩn hóa) của lượt; tiêu đề, dòng phụ đọc từ giao diện theo chartHeading, chartSub.
function chartsProbe(app, tier) {
  const c = app.charts;
  const { A: aggregate, bench } = app.epi.mn();
  const years = app.filters.jt();
  const cutoff = app.map.z();
  const vien = app.tiers.variant().ht;
  const compare = app.tiers.getCompareInfo(tier);
  const epi = { ...c.ri(aggregate, { ...app.reports.En(bench, aggregate), bench }), monthlyPeriod: c.monthlyPeriodSpec() };
  const excel = [];
  const slides = [];
  for (const [, ids] of c.Yn) {
    for (const id of ids) {
      const source = epi[id];
      if (!source) continue;
      const title = source.title || chartHeading(id, tier, compare);
      const note = vien && (id === "topHigh" || id === "topLow")
        ? chartSub(tier)
        : [c.chartExportPeriodText(source.periodNote, years, cutoff), source.warnNote, source.note].filter(Boolean).join(" · ");
      excel.push(c.chartExcelFromSpec(source, c.chartExcelEpi, title, note));
      if (!(source.type === "treemap" ? source.items.some(([, count]) => count > 0) : source.labels.length)) continue;
      const spec = c.chartExportSpec(source, years);
      const periodNote = c.chartExportPeriodText(source.periodNote, years, cutoff);
      slides.push({
        title: (spec.title || chartHeading(id, tier, compare) || id) + (periodNote ? " • " + periodNote : ""),
        warn: source.warnNote ?? null,
        spec,
      });
    }
  }
  const spec = c.Sn(aggregate, app.reports.pn(), null);
  const missing = spec.labels.filter((_, i) => spec.series[0].labels[i] === "Không có trường");
  const note = "Năm phát hiện dùng trong cascade XNNM: Tất cả" + (missing.length ? ". Không có trường cho: " + missing.join(", ") + "." : ".");
  excel.push(c.chartExcelFromSpec(spec, c.chartExcelQuality, "Tình hình thực hiện XNNM (ca mới sau loại trùng)", note));
  return { excel, slides };
}

// Trang HTML nhúng (Un) của lượt: số liệu của trang (fa) và kết quả kiểm tra định danh (ya) với các tùy chọn, tiêu đề
// xen kẽ theo lượt (không dùng bộ ngẫu nhiên, để các phần khác của oracle không đổi). Tiêu đề thẻ biểu đồ đọc từ giao diện
// theo chartHeading. Tiêu đề lấy họ tên hoặc số CCCD của một hồ sơ thô để thấy trang bị chặn.
const EMBED_OPTIONS = [
  { kpi: true, map: true, charts: true, quality: false },
  { kpi: true, map: false, charts: true, quality: true },
  { kpi: false, map: true, charts: false, quality: true },
  { kpi: true, map: true, charts: true, quality: true },
  { kpi: true, map: true, charts: false, quality: false },
];
let embedCount = 0;
async function embedProbe(app, tier, dataset) {
  const v = embedCount++ % EMBED_OPTIONS.length;
  const opt = EMBED_OPTIONS[v];
  const fn = app.fn;
  const name = dataset.raw.map((r) => fn.H(app.map.N(r, "name"))).find((x) => x.length >= 5 && /\s/.test(x));
  const cccd = dataset.raw.map((r) => fn.H(app.map.N(r, "cccd")).replace(/\s+/g, "")).find((x) => /^\d{9,}$/.test(x));
  const title = [
    "Tình hình dịch HIV",
    "",
    name ?? "Tình hình dịch HIV",
    "  Báo cáo <HIV> & \"AIDS\" 'x'  ",
    cccd ? "Số liệu " + cccd : "Số liệu",
  ][v];
  for (const [id, on] of Object.entries(opt)) app.node("eo_" + id).checked = on;
  app.node("eo_title").value = title;
  const compare = app.tiers.getCompareInfo(tier);
  for (const [, ids] of app.charts.Yn) {
    for (const id of ids) {
      const heading = chartHeading(id, tier, compare);
      app.node(id).closest = () => ({ querySelector: () => ({ textContent: heading }) });
    }
  }
  const data = await app.embed.fa();
  return { opt, title, data, blocked: app.embed.ya(data, title) };
}

// Số liệu của báo cáo theo NĐ30 (collectXaReportPayload, collectTierReportPayload) của lượt, bỏ ngày giờ xuất
// (exportDateObj, giờ hiện tại). Lượt không có ngày chốt: HEAD 1.0 báo lỗi, ghi lời báo lỗi.
const ND30_SOURCES = ["HIVINFO_tong_hop.xlsx", "", "Danh sach <HIV> & 'AIDS'.xlsx"];
function nd30Probe(app) {
  const one = (build) => {
    try {
      const payload = build();
      delete payload.exportDateObj;
      return payload;
    } catch (err) {
      return { error: String(err && err.message) };
    }
  };
  return { xa: one(() => app.nd30.collectXaReportPayload()), tier: one(() => app.nd30.collectTierReportPayload(null)) };
}

// Tab Vấn đề của lượt (sa): mỗi cảnh báo (mã, mức, nhóm, trọng số, lời mô tả, hồ sơ liên quan, kiểm tra, khoanh vùng) và
// kết quả PHCR theo xã (lastPhcrResult) của lượt.
function issuesProbe(app) {
  const iss = app.issues;
  const srcHash = (rows) => crypto.createHash("sha256").update(rows.map((r) => r._src).join(",")).digest("hex");
  const issues = iss.sa().map((r) => ({
    code: r.code,
    level: r.level,
    group: r.group,
    weight: r.weight,
    problem: r.problem,
    n: r.subset.length,
    hash: srcHash(r.subset),
    ...(r.subset.length <= 40 ? { srcs: r.subset.map((x) => x._src) } : {}),
    check: r.check,
    where: iss.Vn(r.subset),
  }));
  const p = iss.lastPhcr();
  const phcr = p && {
    evalMonth: p.evalMonth,
    sdLabel: p.sdLabel,
    excessOverMean: p.excessOverMean,
    hasSufficientBaseline: p.hasSufficientBaseline,
    insufficientBaselineMessage: p.insufficientBaselineMessage,
    redCount: p.redCount,
    yellowCount: p.yellowCount,
    windows: p.windows && Object.fromEntries(["X", "A", "B", "C"].map((w) => [w, [p.windows[w].start.ym, p.windows[w].end.ym]])),
    communes: p.communes.map((c) => ({
      key: c.communeKey, province: c.province, commune: c.commune, total: c.totalCases,
      A: c.A, B: c.B, C: c.C, X: c.X, monthT: c.monthT, mean: c.mean, sd: c.sd, threshold: c.threshold,
      meanPlusK: c.meanPlusK, excess: c.excess, minMonthly: c.minMonthly, level: c.level, criteria: c.criteriaStatus,
      nX: c.rowsX.length, nT: c.rowsT.length,
    })),
    alerted: p.alerted.map((c) => c.communeKey),
    provinces: p.provinceSummary,
  };
  return { issues, phcr };
}

// Hàm đơn vị của bộ máy PHCR (HEADAlerts): khóa tỉnh, tháng, tháng T mặc định, tiêu chí trên số đếm, lời mô tả.
function phcrUnits(app, rand) {
  const H = app.issues.HEADAlerts;
  const names = [
    ...app.tiersData.institutes.list.flatMap((i) => i.provinces.map((p) => p.name)),
    "TP. Hồ Chí Minh", "Thành phố Hồ Chí Minh", "TPHCM", "tp ho chi minh", "Tỉnh Thừa Thiên Huế", "Thừa Thiên Huế",
    "  Tỉnh   Nghệ  An ", "Đắk Lắk", "ĐỒNG THÁP", "tp. Cần Thơ", "Tinh Lao Cai", "", "Không xác định", "Hà\tNội",
  ];
  const provinceKeys = names.map((n) => [n, H.normalizeProvinceKey(n), H.getSuggestedMinMonthly(n)]);
  const overrides = { "ho chi minh": null, "nghe an": 5, "ha noi": "4", "can tho": 0, "lao cai": 2.6, "da nang": "" };
  const effective = names.map((n) => H.getEffectiveMinMonthly(n, overrides));
  const yms = ["2026-11", "2026-1", "11/2026", "1/2026", "2026-13", "2026-00", "0/2026", " 2026-03 ", "abc", "", "2026/03"]
    .map((s) => [s, H.parseYearMonth(s)?.ym ?? null]);
  const dates = [
    new Date(2026, 10, 30), new Date(2026, 11, 31), new Date(2026, 0, 15), new Date(2024, 1, 29), new Date(2024, 1, 28),
    new Date(2025, 0, 31), new Date(2025, 0, 1),
  ].map((d) => [d, H.defaultEvalMonth(d)?.ym ?? null]);
  const counts = [];
  const pick = (list) => list[Math.floor(rand() * list.length)];
  for (let i = 0; i < 400; i++) {
    const c = {
      A: Math.floor(rand() * 12), B: Math.floor(rand() * 12), C: Math.floor(rand() * 12),
      X: Math.floor(rand() * 25), monthT: Math.floor(rand() * 6), hasSufficientBaseline: rand() < 0.85,
      requiredFromVi: pick(["", "01/2021"]),
    };
    // Trường hợp biên: X đúng bằng TB + 2SD hoặc TB + k.
    if (i % 10 === 0) { c.A = 4; c.B = 4; c.C = 4; c.X = pick([4, 6, 7]); }
    if (i % 10 === 1) { c.A = 1; c.B = 2; c.C = 3; c.X = pick([4, 5]); }
    const opts = {
      excessOverMean: pick([2, 0, 1, 2.5, 3, -1, "", "abc", undefined]),
      sdMode: pick(["sample", "population", "x"]),
      minMonthly: pick([undefined, null, "", 2, 3, 0, "4"]),
      provinceName: pick(["TP. Hồ Chí Minh", "Tỉnh Nghệ An", "Hà Nội"]),
      minMonthlyByProvince: overrides,
    };
    const r = H.evaluatePhcrCounts(c, opts);
    const item = { ...r, commune: pick(["An Lạc", "Phường Tân Định", "xã Bình Minh", "Thị trấn Củ Chi", ""]), province: pick(["Tỉnh A", "Không xác định", ""]),
      windows: H.getPhcrWindows(pick(["2026-11", "2025-01"])), evalMonthVi: "11/2026" };
    counts.push({ counts: c, opts: { ...opts, minMonthlyByProvince: undefined }, mean: r.mean, sd: r.sd, threshold: r.threshold, meanPlusK: r.meanPlusK,
      excess: r.excess, minMonthly: r.minMonthly, level: r.level, criteria: r.criteriaStatus, insufficient: r.insufficientBaselineMessage,
      item: { commune: item.commune, province: item.province, ym: item.windows.T.ym },
      message: H.formatPhcrMessage(item, { multiProvince: i % 2 === 0 }) });
  }
  return { provinceKeys, effective, yms, dates, counts };
}

// Ngưỡng ngẫu nhiên của 6 loại cảnh báo có ngưỡng theo tuyến (getTierThreshold), đủ các chế độ của sa(): lai mẫu nhỏ,
// phần trăm, đếm, chế độ lạ (rơi vào nhánh còn lại); có lúc thiếu luật hoặc thiếu trường con để thử giá trị mặc định.
function randomThresholds(rand) {
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const n = (list) => (rand() < 0.12 ? undefined : pick(list));
  const clean = (o) => JSON.parse(JSON.stringify(o));
  const hybrid = (small, big) => ({
    mode: "small_sample_hybrid", minDenomForPct: n([0, 5, 10, 20, 40]),
    smallSample: rand() < 0.1 ? undefined : { yellow: small(), red: small() },
    yellow: big(), red: big(),
  });
  const pct = (key) => () => ({ [key]: n([0, 1, 2, 5, 10, 20, 30, 50, 80]), minCount: n([0, 1, 2, 3, 5, 8]) });
  const cnt = () => ({ minCount: n([0, 1, 2, 3, 5, 10, 50]) });
  const out = {};
  const rules = {
    XU_HUONG_TONG: () => pick([
      () => hybrid(() => ({ minAbsDiff: n([0, 1, 3, 5]), minCurr: n([0, 2, 5, 8]) }), () => ({ absPct: n([0, 5, 10, 25, 50]), minAbsDiff: n([0, 1, 3, 5]) })),
      () => ({ mode: "percent", minPrev: n([0, 1, 10, 50, 200]), yellow: { absPct: n([0, 2, 5, 10]) }, red: { absPct: n([5, 10, 20, 40]) } }),
      () => ({ mode: "khac", yellow: { absPct: n([1, 5]) }, red: { absPct: n([10, 30]) } }),
    ])(),
    CHUA_ARV: () => pick([
      () => hybrid(cnt, pct("pct")),
      () => ({ mode: "percent", minDenom: n([0, 5, 20, 50]), yellow: { pct: n([5, 10, 20]) }, red: { pct: n([20, 40, 60]) } }),
    ])(),
    TV_SOM: () => pick([
      () => ({ mode: "percent", minDenom: n([0, 5, 20, 50]), yellow: { pct: n([0, 1, 2, 5]) }, red: { pct: n([2, 5, 10]) } }),
      () => ({ mode: "count", yellow: cnt(), red: cnt() }),
    ])(),
    XA_HTCT: () => {
      const r = pick([
        () => hybrid(cnt, pct("pct")),
        () => ({ mode: "percent", minDenom: n([0, 5, 20, 100]), yellow: { pct: n([5, 10, 20, 30]) }, red: { pct: n([20, 40, 60]) } }),
      ])();
      if (rand() < 0.35) r.unit = "province";
      return r;
    },
    LOI_LOGIC: () => pick([
      () => hybrid(cnt, pct("pct")),
      () => ({ mode: "percent", minDenom: n([0, 10, 100, 500]), yellow: { pct: n([0, 1, 2, 5]) }, red: { pct: n([2, 5, 8, 20]) } }),
      () => ({ mode: "count_yellow_percent_red", yellow: cnt(), red: { pct: n([1, 5, 10, 30]) } }),
    ])(),
    TRUNG: () => pick([
      () => ({ mode: "percent", minDenom: n([0, 10, 100, 500]), yellow: { pct: n([0, 0.5, 1, 2]) }, red: { pct: n([1, 3, 5]) } }),
      () => ({ mode: "count", yellow: cnt(), red: cnt() }),
    ])(),
  };
  for (const [code, make] of Object.entries(rules)) if (rand() >= 0.1) out[code] = clean(make());
  return out;
}

// Lượt riêng của tab Vấn đề: tuyến ngẫu nhiên (có lượt không chọn tuyến) với ngưỡng ngẫu nhiên, bộ lọc (có lượt chỉ một
// xã để mẫu số nhỏ), kỳ, ngày chốt, tham số PHCR ngẫu nhiên. Chỉ ghi kết quả sa() và PHCR.
const ISSUE_RAND = rng(20261220);
function issueRuns(app, dataset, count) {
  const rand = ISSUE_RAND;
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const f = app.filters;
  app.setState({ colMap: dataset.colMap, exportDate: EXPORT_DATE, data: dataset, filters: {}, cutoff: null, period: {}, tier: null });
  const opts = options(f, dataset.deduped);
  const years = periodYears(dataset.deduped);
  let z = null;
  for (const h of dataset.deduped) h.dxDate && (!z || h.dxDate > z) && (z = h.dxDate);
  app.setState({ periodYears: years, cutoff: z });
  f.setDefaultPeriod();
  const fallback = f.pendingPeriod();
  delete fallback.years;
  const out = [];
  for (let k = 0; k < count; k++) {
    const cutoff = k === 0 ? z : randomCutoff(rand, z);
    const period = k === 0 ? { ...fallback } : randomPeriod(rand, years, fallback);
    const selection = k % 4 === 0 ? {} : randomSelection(rand, opts);
    if (k % 4 === 1) {
      const communes = opts.cascade[0].communes.map((c) => c[0]);
      if (communes.length) selection.communeKey = [pick(communes)];
    }
    const base = randomTier(app, rand, dataset.deduped, k);
    const thresholds = k % 5 === 4 ? null : randomThresholds(rand);
    const tier = base && thresholds ? { ...base, config: { ...base.config, thresholds } } : base;
    const phcrNow = phcrState(app, PHCR_RAND, 3 + k, dataset.deduped);
    app.setState({
      colMap: dataset.colMap, exportDate: EXPORT_DATE, dupStep: dataset.state.dupStep, cccdSame: dataset.state.cccdSame,
      suspectHtnsg: dataset.state.suspect, secTotal: dataset.secondary.length, cutoff, period, filters: selection,
      secKeep: false, unmerged: 0, popOverride: {}, phcr: phcrNow,
    });
    app.setState({ tier });
    out.push({
      cutoff, period, selection,
      tier: tier && { id: tier.id, area: tier.area, selectedInstitute: tier.config.selectedInstitute?.id ?? null },
      thresholds: tier ? (thresholds ?? "registry") : null,
      phcrState: phcrNow,
      ...issuesProbe(app),
    });
  }
  return out;
}

async function runs(app, rand, dataset, count, geo) {
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const f = app.filters;
  const epi = app.epi;
  app.setState({ colMap: dataset.colMap, exportDate: EXPORT_DATE, data: dataset, filters: {}, cutoff: null, period: {} });
  const opts = options(f, dataset.deduped);
  const years = periodYears(dataset.deduped);
  let z = null;
  for (const h of dataset.deduped) h.dxDate && (!z || h.dxDate > z) && (z = h.dxDate);
  app.setState({ periodYears: years, cutoff: z });
  f.setDefaultPeriod();
  const fallback = f.pendingPeriod();
  delete fallback.years;

  const out = [];
  for (let k = 0; k < count; k++) {
    // Lượt đầu: ngày chốt, kỳ mặc định, không lọc; lượt 2, 3: ngày chốt 31/12/2024 và 29/02/2024 (trùng ngày kết thúc ARV
    // bổ sung), kỳ mặc định, không lọc; các lượt sau ngẫu nhiên.
    const fixed = [z, new Date(2024, 11, 31), new Date(2024, 1, 29)];
    const cutoff = k < 3 ? fixed[k] : randomCutoff(rand, z);
    const period = k < 3 ? { ...fallback } : randomPeriod(rand, years, fallback);
    const selection = k < 3 ? {} : randomSelection(rand, opts);
    // Bản đồ theo xã: mỗi lượt thứ ba có thêm bộ lọc khu vực, xã hoặc cả hai (xã ngoài bộ lọc tô gạch chéo).
    if (k >= 3 && k % 3 === 0) {
      const regions = opts.cascade[0].regions;
      const communes = opts.cascade[0].communes.map((c) => c[0]);
      const mode = Math.floor(rand() * 3);
      const some = (list, n) => [...new Set(Array.from({ length: n }, () => pick(list)))];
      if (mode !== 1 && regions.length) selection.region = some(regions, 1 + Math.floor(rand() * 2));
      if (mode !== 0 && communes.length) selection.communeKey = some(communes, 1 + Math.floor(rand() * 3));
    }
    const vien = k % 2 === 1;
    const secKeep = k % 5 === 4;
    const unmerged = k % 3 === 2 ? 1 + Math.floor(rand() * 9) : 0;
    // Lượt 3 trở đi có tuyến (bốn tuyến xen kẽ, có lượt không chọn tuyến).
    const tier = k < 3 ? null : randomTier(app, rand, dataset.deduped, k);
    app.setState({ filters: selection, cutoff, period, vien, tier });
    // Dân số nhập tay cho tập tỉnh của lượt (khóa như zzPopVal), ở một phần ba số lượt; có lượt nhập số 0.
    const popKey = app.reports.zzPopVal().k;
    const popOverride = k % 3 === 1 ? { [popKey]: pick([1234567, 250000, 0, 9876543]) } : {};
    app.setState({
      colMap: dataset.colMap,
      exportDate: EXPORT_DATE,
      dupStep: dataset.state.dupStep,
      cccdSame: dataset.state.cccdSame,
      suspectHtnsg: dataset.state.suspect,
      secTotal: dataset.secondary.length,
      vien,
      cutoff,
      period,
      filters: selection,
      secKeep,
      unmerged,
      popOverride,
      source: ND30_SOURCES[k % ND30_SOURCES.length],
    });
    app.setState({ tier });
    const tiers = app.tiers;
    const lifeCutoff = app.reportLifeCutoff();
    const kvpnIn = kvpnState(rand, lifeCutoff ? tiers.me(lifeCutoff) : "");
    app.setState({ kvpnInputs: kvpnIn.inputs, kvpnAuto: kvpnIn.auto });
    const phcrNow = phcrState(app, PHCR_RAND, k, dataset.deduped);
    app.setState({ phcr: phcrNow });
    const agg = epi.mn();
    const map = await mapProbe(app, dataset, geo);
    const rep = app.reports;
    const ctx = rep.En(agg.bench, agg.A);
    const reports = { epi: rep.ci(agg.A, ctx), q: rep.pi(agg.Q, rep.pn(), rep.Rn(dataset.raw)) };
    const compare = tiers.getCompareInfo(tier);
    const kpi = epi.kn(agg.A);
    const ee = app.Ee();
    out.push({
      cutoff,
      period,
      selection,
      vien,
      A: agg.A,
      kpi,
      notes: epi.reportKpiNotes(kpi),
      bench: epi.Kn(f.Le(), ee),
      monthly: epi.Kn(f.At(), ee, true),
      same: cutoff ? epi.Kn(f.At(), { ...ee, exportSameDay: true }, true) : null,
      secKeep,
      unmerged,
      popOverride,
      population: app.reports.zzPopVal(),
      reports,
      tier: tier && { id: tier.id, area: tier.area, selectedInstitute: tier.config.selectedInstitute?.id ?? null },
      variant: tiers.variant().fi,
      tierKey: tiers.getTierKey(tier),
      meta: tiers.getTierMeta(tier),
      compare: { ...compare, inst: compare.inst?.id ?? null },
      scope: dataset.deduped.filter((r) => tiers.isInTierScope(r, tier)).map((r) => r._src),
      benchScope: dataset.deduped.filter((r) => tiers.isInTierBenchScope(r, tier)).map((r) => r._src),
      kvpnInputs: kvpnIn.inputs,
      kvpnAuto: kvpnIn.auto,
      kvpn: ctx.kvpn,
      kvpnAfter: {
        auto: tiers.autoDates(),
        inputs: Object.fromEntries(Object.keys(kvpnIn.inputs).map((id) => [id, app.input(id)])),
      },
      instituteRows: ctx.instituteRows,
      map,
      lists: qualityListsProbe(app),
      qualityTables: qualityTablesProbe(app, k === 0 && dataset.raw.length <= 400),
      phcrState: phcrNow,
      ...issuesProbe(app),
      // Sau issuesProbe: hai hàm số liệu NĐ30 cũng ghi lại kết quả PHCR (lastPhcrResult).
      nd30: nd30Probe(app),
      charts: chartsProbe(app, tier),
      embed: k % 4 === 0 ? await embedProbe(app, tier, dataset) : null,
    });
  }
  return out;
}

async function main() {
  const args = { out: path.join(__dirname, "out") };
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--out") args.out = argv[++i];
    else throw new Error("Tham số không hợp lệ: " + argv[i]);
  }
  const offset = new Date(2026, 0, 1).getTimezoneOffset();
  if (offset !== -420) throw new Error(`Múi giờ không phải UTC+7 (offset ${offset}). Node chưa nhận TZ.`);

  const app = loadLegacyApp();
  await app.loadCommuneMapping();
  setMinority(app.filters.minorityOption);
  const rand = rng(20261215);
  const geo = {};

  // Tệp HIV INFO giả (bản xlsx): trạng thái gộp trùng, trùng CCCD, nghi trùng như hàm Bi.
  const dataDir = path.join(args.out, "epi");
  fs.mkdirSync(dataDir, { recursive: true });
  const files = [];
  for (const spec of [{ rows: 2000, seed: 20261211 }, { rows: 300, seed: 11 }]) {
    const written = synth.write(synth.make(spec), { out: dataDir, ...spec }).filter((file) => file.endsWith(".xlsx"));
    for (const file of written) {
      const rawAll = readTable(file);
      const cols = Object.keys(rawAll[0]);
      const colMap = app.Ti(cols);
      const kept = [];
      const keptSrcs = [];
      const sec = [];
      const secSrcs = [];
      rawAll.forEach((row, idx) => {
        if (colMap.caseType && app.dateUtils.isSecondaryCaseValue(row[colMap.caseType])) {
          sec.push(row);
          secSrcs.push(idx + 2);
        } else {
          kept.push(row);
          keptSrcs.push(idx + 2);
        }
      });
      app.setState({ colMap, exportDate: EXPORT_DATE });
      const dedup = app.wi(kept, cols, colMap, keptSrcs);
      const ne = (rows, srcs) => rows.map((row, i) => app.Ne(row, srcs[i], colMap));
      const raw = withFlags(app, ne(kept, keptSrcs));
      const dupStep = new Map();
      for (const group of dedup.audit) for (const src of group.removed) dupStep.set(src, group.step);
      const state = { dupStep, cccdSame: app.Oi(raw), suspect: app.zzComputeSuspectHtnsg(dedup.rows, dedup.srcs, colMap) };
      const dataset = { colMap, raw, deduped: ne(dedup.rows, dedup.srcs), secondary: ne(sec, secSrcs), state };
      const dupMaster = new Map();
      for (const group of dedup.audit) for (const src of group.removed) dupMaster.set(src, group.master);
      const reasons = reasonsProbe(app, dataset, dupMaster);
      files.push([{ file: path.basename(file), reasons }, await runs(app, rand, dataset, 14, geo), issueRuns(app, dataset, 24)]);
    }
  }

  // Bảng ngẫu nhiên của pipeline-probes (20 bảng đầu), chia như filter-probes, trạng thái trùng lặp giả lập.
  const stateRand = rng(20261216);
  const enrichRand = rng(20261217);
  const tables = [];
  for (const base of recordTables(rng(20261212)).slice(0, 20)) {
    const t = enrich(base, enrichRand);
    const colMap = app.Ti(t.columns);
    app.setState({ colMap, exportDate: EXPORT_DATE });
    const recs = withFlags(app, t.rows.map((row, i) => app.Ne(row, t.srcs[i], colMap)));
    const secondary = recs.filter((_, i) => i % 7 === 6);
    const raw = recs.filter((_, i) => i % 7 !== 6);
    const deduped = raw.filter((_, i) => i % 4 !== 3);
    const steps = ["CCCD", "CMND", "XNKĐ"];
    const dupStep = new Map();
    const cccdSame = new Set();
    const bySrc = new Map();
    for (const rec of raw) {
      if (stateRand() < 0.15) dupStep.set(rec._src, steps[Math.floor(stateRand() * 3)]);
      if (stateRand() < 0.1) cccdSame.add(rec._src);
      if (stateRand() < 0.1) bySrc.set(rec._src, { groupId: 1 + Math.floor(stateRand() * 5) });
    }
    const src = (list) => list.map((r) => r._src);
    const input = {
      ...t,
      rawSrcs: src(raw),
      dedupedSrcs: src(deduped),
      secondarySrcs: src(secondary),
      state: { dupStep: [...dupStep], cccdSame: [...cccdSame], suspectGroups: [...bySrc].map(([s, g]) => [s, g.groupId]) },
    };
    const state = { dupStep, cccdSame, suspect: { bySrc } };
    // Lời mô tả cờ lỗi logic (trạng thái trùng lặp của bảng là giả lập nên không ghi lý do trùng).
    app.setState({ colMap, exportDate: EXPORT_DATE });
    input.reasons = raw
      .map((row) => ({ src: row._src, logic: row.flags.flatMap((on, i) => (on ? [[i, app.qualityLists.logicErrorDetail(row, i)]] : [])) }))
      .filter((r) => r.logic.length);
    const tableData = { colMap, raw, deduped, secondary, state };
    // Trạng thái trùng lặp của bảng là giả lập: không có dòng giữ lại của gộp trùng và chi tiết trùng CCCD (không để sót
    // của tệp giả trước đó, dùng ở lý do trùng của danh sách chất lượng).
    app.setState({ dupMaster: new Map(), cccdConflict: new Map() });
    tables.push([input, await runs(app, rand, tableData, 8, geo), issueRuns(app, tableData, 8)]);
  }

  const result = {
    format: FORMAT,
    timezone: process.env.TZ,
    // Ngữ cảnh không có ngày chốt dùng ngày hiện tại.
    today: new Date(),
    exportDate: EXPORT_DATE,
    numbers: [0, 1, 12, 999, 1000, 1234, 12345, 123456, 1234567].map((n) => [n, app.epi.w(n)]),
    files,
    tables,
    // Thang màu của bản đồ đếm ca (ti): giá trị lớn nhất → bước, số lớp, nhãn, màu của từng lớp (chỉ số trong bảng màu
    // 5 mức Cn), lớp của các giá trị 0, 1, nửa giá trị lớn nhất, giá trị lớn nhất.
    scales: [0, 1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 19, 24, 25, 26, 49, 99, 100, 101, 249, 1234, 4999, 9999, 25001, 250000, 2.5]
      .map((x) => { const k = app.map.ti(x); return [x, k.st, k.n, Array.from({ length: k.n }, (_, i) => k.label(i)), k.cols.map((c) => app.map.Cn.indexOf(c)),
        [0, 1, x / 2, x].map((y) => k.cols.indexOf(k.color(y)))]; }),
    geo,
    phcrUnits: phcrUnits(app, rng(20261218)),
    // Mã chạy và kiểu của trang HTML nhúng, chép nguyên văn vào trang (HEAD 2.0 giữ hai chuỗi này làm tài nguyên).
    embedRuntime: { pa: app.embed.pa(), ma: app.embed.ma() },
  };
  const outFile = path.join(args.out, "epi.oracle.json");
  fs.writeFileSync(outFile, toJson(result) + "\n");
  const count = [...files, ...tables].reduce((a, [, r]) => a + r.length, 0);
  console.log(`${files.length} tệp và ${tables.length} bảng (${count} lượt tổng hợp) → ${outFile}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
