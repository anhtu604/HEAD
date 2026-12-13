"use strict";

// Oracle phần xuất tệp Excel (thiết kế mục 13): chạy SheetJS 0.18.5 bản vendor của HEAD 1.0 (legacy/src/vendor/xlsx.js)
// và hai hàm ô ngày của HEAD 1.0 (excelDateCell, aoaToSheetVi), ghi nội dung từng phần XML của tệp .xlsx để HEAD 2.0
// (Head.Export) so khớp. Hai nhóm ca:
//   - "report": sổ "Báo cáo 19 bảng" dựng như hàm la() của legacy/src/app.js (trang "Bo loc" rồi 19 bảng), với 19 bảng
//     lấy từ các lần chạy của oracle/out/epi.oracle.json và phần đầu trang "Bo loc" cho sẵn trong đầu vào;
//   - "sheet": trang dựng thẳng bằng aoa_to_sheet với các ô khó (ký tự đặc biệt, khoảng trắng, số lớn, ngày trước 1975…).
//
//   node oracle/export-probes.cjs [--out <thư mục>]   (cần chạy oracle/epi-probes.cjs trước)
//
// Mỗi ca nạp lại SheetJS: bảng định dạng số của SheetJS dùng chung cho mọi lần đọc, ghi trong một phiên, nên mỗi ca được
// ghi như lần ghi đầu tiên của một phiên mới.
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

// Đọc tệp zip: danh sách phần theo thứ tự thư mục trung tâm, nội dung UTF-8.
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
    parts.push({ path: name, content: data.toString("utf8") });
    off += 46 + nameLen + extraLen + commentLen;
  }
  return parts;
}

const localDate = (iso) => {
  if (!iso) return null;
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};

// Ô của đầu vào: { s } chữ, { n } số ("-0" là số âm 0), { d, z } ngày (mili giây UTC), null.
function decodeCell(c) {
  if (c === null) return null;
  if ("s" in c) return c.s;
  if ("n" in c) return c.n === "-0" ? -0 : c.n;
  return { t: "d", v: new Date(c.d), z: c.z };
}

// Sổ "Báo cáo 19 bảng": chép phần dựng sổ của hàm la() (legacy/src/app.js, từ "const kvpnExportNote" đến
// XLSX.write), thay biến trạng thái của HEAD 1.0 bằng đầu vào: meta (getTierMeta), kvpnInfo (En().kvpn), ve (tên tệp nguồn),
// reportLifeCutoff(), z (ngày chốt), un() (bộ lọc, kỳ báo cáo, so sánh), dedupUnmergedCount.
function reportWorkbook(XLSX, app, input) {
  const { excelDateCell, aoaToSheetVi, fmtDateVi } = app.excel;
  const w = app.epi.w;
  const reportDate = (date) => fmtDateVi(date, "—");
  const sn = (t) => fmtDateVi(t, "–");
  const meta = input.meta;
  const kvpnInfo = input.kvpn;
  const ve = input.source;
  const lifeCutoff = localDate(input.lifeCutoff);
  const z = localDate(input.cutoff);
  const created = new Date(input.created);
  const dedupUnmergedCount = input.unmerged;
  const dedupUnmergeLabel = () =>
    dedupUnmergedCount > 0 ? `Đã gỡ ${w(dedupUnmergedCount)} bản ghi khỏi gộp trùng theo quyết định người dùng` : "";
  const un = () => [...input.filters, ["Kỳ báo cáo", input.period], ["So sánh theo năm", input.comparison]];
  const Ht = { epi: input.tables.slice(0, input.epiCount), q: input.tables.slice(input.epiCount) };

  const kvpnExportNote = kvpnInfo
    ? kvpnInfo.missing
      ? kvpnInfo.missingNote
      : [kvpnInfo.periodNote, kvpnInfo.warnNote].filter(Boolean).join(" · ")
    : "";
  const kvpnFilterRows = [];
  if (kvpnInfo) {
    if (kvpnInfo.missing) {
      kvpnFilterRows.push(["Ghi chú đối chiếu (" + kvpnInfo.name + ")", kvpnInfo.missingNote]);
    } else {
      for (const lv of kvpnInfo.activeLevels || []) {
        kvpnFilterRows.push([
          "Số đối chiếu — " + lv.label,
          `Còn sống: ${w(lv.alive)} · Tử vong: ${w(lv.dead)} · Ngày tham chiếu: ${lv.refDateLabel}` +
            (lv.diffDays > 0 ? ` (lệch ${lv.diffDays} ngày)` : ""),
        ]);
      }
      if (kvpnExportNote) {
        kvpnFilterRows.push(["Ghi chú đối chiếu (" + kvpnInfo.name + ")", kvpnExportNote]);
      }
    }
  }
  const t = XLSX.utils.book_new(),
    e = new Set(),
    n = (r, o) => {
      let l =
        (r || "Bang_" + (o + 1))
          .replace(/[\\\/\?\*\[\]:]/g, " ")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 31) || "Bang_" + (o + 1);
      const c = l;
      let h = 2;
      for (; e.has(l);) {
        const d = "_" + h++;
        l = c.slice(0, 31 - d.length) + d;
      }
      return (e.add(l), l);
    },
    i = [
      ["BÁO CÁO SỐ LIỆU HIV — " + meta.fullLabel],
      [],
      ["Tuyến công tác", meta.label],
      ...(meta.areaLabel ? [["Đơn vị / Địa bàn", meta.areaLabel]] : []),
      ...(meta.compareLabel ? [["Phạm vi so sánh", meta.compareLabel]] : []),
      ...kvpnFilterRows,
      ["Nguồn", ve],
      ["Mốc kỳ báo cáo (tính tại)", excelDateCell(lifeCutoff) || reportDate(lifeCutoff)],
      ["Ngày chốt dữ liệu", excelDateCell(z) || sn(z)],
      ["Ngày tạo", excelDateCell(created, !0)],
      [],
      ["BỘ LỌC ĐANG ÁP DỤNG"],
      ...un(),
      ...(dedupUnmergedCount > 0 ? [["Ghi chú gộp trùng", dedupUnmergeLabel()]] : []),
    ];
  (XLSX.utils.book_append_sheet(t, aoaToSheetVi(XLSX, i), n("Bo loc", 0)),
    [...Ht.epi, ...Ht.q].forEach((r, o) => {
      const l = [[r.title], [], r.headers, ...r.rows],
        c = aoaToSheetVi(XLSX, l),
        h = [];
      (l
        .slice(2)
        .forEach((d) =>
          d.forEach((u, g) => {
            const len = u && typeof u === "object" && u.t === "d" ? (u.z && u.z.includes("hh") ? 18 : 12) : String(u ?? "").length;
            h[g] = Math.min(45, Math.max(h[g] || 10, len + 2));
          }),
        ),
        (c["!cols"] = h.map((d) => ({ wch: d }))),
        XLSX.utils.book_append_sheet(t, c, n(r.title, o + 1)));
    }));
  return XLSX.write(t, { bookType: "xlsx", type: "array", compression: !0 });
}

// JSZip 3.10.1 nằm đầu gói PptxGenJS của HEAD 1.0 (legacy/src/vendor/pptxgen.js), nạp vào window như trình duyệt.
function loadJsZip() {
  const vm = require("node:vm");
  const ctx = { console, setTimeout, clearTimeout, setImmediate, Uint8Array, ArrayBuffer, Promise, TextEncoder, TextDecoder };
  ctx.window = ctx;
  ctx.self = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(LEGACY, "src", "vendor", "pptxgen.js"), "utf8"), ctx);
  return ctx.JSZip;
}

// Sổ "Danh sách chất lượng dữ liệu": chép phần dựng sổ của zzQExport (legacy/src/app.js) đến patchQualityXlsxBytes, thay
// biến trạng thái bằng đầu vào như reportWorkbook; bảng của từng mục (zzBuildQualityTable) lấy từ qualityTables của
// epi.oracle.json.
async function qualityWorkbook(XLSX, app, JSZip, input) {
  const { excelDateCell, aoaToSheetVi, fmtDateVi } = app.excel;
  const { zzSheetName, patchQualityXlsxBytes, zzExcelColLetters } = app.qualityExport;
  const reportDate = (date) => fmtDateVi(date, "—");
  const sn = (t) => fmtDateVi(t, "–");
  const meta = input.meta;
  const ve = input.source;
  const lifeCutoff = localDate(input.lifeCutoff);
  const z = localDate(input.cutoff);
  const created = new Date(input.created);
  const un = () => [...input.filters, ["Kỳ báo cáo", input.period], ["So sánh theo năm", input.comparison]];
  const t = input.items;
  const e = XLSX.utils.book_new(),
    n = new Set(["muc luc"]),
    i = [
      ["DANH SÁCH CHẤT LƯỢNG DỮ LIỆU HIV INFO — " + meta.fullLabel],
      ["Tuyến công tác", meta.label],
      ...(meta.areaLabel ? [["Đơn vị / Địa bàn", meta.areaLabel]] : []),
      ["Nguồn", ve],
      ["Mốc kỳ báo cáo (tính tại)", excelDateCell(lifeCutoff) || reportDate(lifeCutoff)],
      ["Ngày chốt dữ liệu", excelDateCell(z) || sn(z)],
      ["Ngày tạo", excelDateCell(created, !0)],
      ["Chú thích", "Ô tô đỏ là trường gây lỗi"],
      [],
      ["BỘ LỌC ĐANG ÁP DỤNG"],
      ...un(),
      [],
      ["STT", "Nhóm", "Mục", "Số hồ sơ", "Sheet"],
    ],
    s = [],
    sheetPatches = [];
  t.forEach((o, l) => {
    const count = o.n;
    let h = "";
    if (count) {
      h = zzSheetName(o, l, n);
      const tbl = {
        aoa: [o.table.headers, ...o.table.rows.map((r) => r.map(decodeCell))],
        headers: o.table.headers,
        rows: o.table.rows,
        highlights: o.table.highlights.map((x) => new Set(x)),
        hasLogic: o.table.hasLogic,
        includePatientCode: o.table.patientCode,
      };
      const prefixRows = tbl.hasLogic
        ? [[`${o.sec} — ${o.label}`], ["Ô tô đỏ là trường gây lỗi"]]
        : [[`${o.sec} — ${o.label}`]];
      const sheetAoa = [...prefixRows, ...tbl.aoa];
      const headerRow0 = prefixRows.length;
      const dataStartRow1 = headerRow0 + 2;
      const sheetNum = s.length + 2;
      const highlightRefs = new Set();
      if (tbl.hasLogic) {
        tbl.highlights.forEach((colSet, rIdx) => {
          const excelRow1 = dataStartRow1 + rIdx;
          for (const cIdx of colSet) {
            highlightRefs.add(`${zzExcelColLetters(cIdx)}${excelRow1}`);
          }
        });
      }
      const freezeX = tbl.includePatientCode ? 3 : 2;
      const freezeY = headerRow0 + 1;
      s.push({
        name: h,
        aoa: sheetAoa,
        headers: tbl.headers,
        headerRow0,
        rowCount: tbl.rows.length,
        autoFilter: tbl.hasLogic,
      });
      sheetPatches.push({
        sheetNum,
        highlightRefs,
        freeze: { xSplit: freezeX, ySplit: freezeY },
      });
    }
    i.push([l + 1, o.sec, o.label, count, h || "(không có hồ sơ)"]);
  });
  const a = aoaToSheetVi(XLSX, i);
  ((a["!cols"] = [{ wch: 6 }, { wch: 30 }, { wch: 70 }, { wch: 10 }, { wch: 32 }]),
    XLSX.utils.book_append_sheet(e, a, "Muc luc"));
  for (const item of s) {
    const c = aoaToSheetVi(XLSX, item.aoa);
    c["!cols"] = item.headers.map((h) =>
      h === "STT"
        ? { wch: 7 }
        : h === "Mã BN"
          ? { wch: 16 }
          : h === "Dòng trong file HIV INFO"
            ? { wch: 12 }
            : h === "Số lỗi logic"
              ? { wch: 13 }
              : h === "Lỗi logic"
                ? { wch: 44 }
                : h === "Nội dung cần rà soát"
                  ? { wch: 48 }
                  : { wch: Math.min(30, Math.max(12, String(h).length + 2)) },
    );
    if (item.autoFilter && item.headers.length > 0) {
      const lastCol = zzExcelColLetters(item.headers.length - 1);
      const startRow1 = item.headerRow0 + 1;
      const endRow1 = startRow1 + item.rowCount;
      c["!autofilter"] = { ref: `A${startRow1}:${lastCol}${endRow1}` };
    }
    XLSX.utils.book_append_sheet(e, c, item.name);
  }
  const rawBytes = XLSX.write(e, { bookType: "xlsx", type: "array", compression: !0 });
  return patchQualityXlsxBytes(rawBytes, JSZip, sheetPatches);
}

// Sổ danh sách chất lượng của các lượt đầu (dữ liệu nhỏ) trong epi.oracle.json: mọi mục có bảng đầy đủ.
function qualityCases(epi) {
  const runs = [];
  for (const group of ["files", "tables"]) {
    for (const pair of epi[group]) {
      for (const r of pair[1]) {
        if (r.qualityTables && r.qualityTables.every((q) => !q.n || q.table)) runs.push(r);
      }
    }
  }
  return runs.map((r, k) => {
    const cutoff = r.cutoff && r.cutoff.$date ? r.cutoff.$date.slice(0, 10) : null;
    return {
      name: `quality-${k}`,
      kind: "quality",
      input: {
        meta: r.meta,
        source: SOURCES[k % SOURCES.length],
        lifeCutoff: k % 4 === 1 ? null : cutoff,
        cutoff: k % 5 === 3 ? null : cutoff,
        created: Date.UTC(2026, 11, 13, 7, 41, 3, 500) + k * 3600000,
        filters: FILTER_SETS[k % FILTER_SETS.length],
        period: `${r.period.y1}–${r.period.y2}, tháng ${r.period.m1}–${r.period.m2}`,
        comparison: k % 2 ? "Cả năm" : `So sánh cùng kỳ tháng ${r.period.m1}–${r.period.m2} các năm`,
        items: r.qualityTables.map((q) => ({ sec: q.sec, label: q.label, n: q.n, table: q.table || null })),
      },
    };
  });
}

// Sổ "Danh sách gộp trùng": chép exportDedupExcel (legacy/src/app.js) khi chưa có quyết định gỡ trùng (dedupPending và
// dedupUnmergedSrcs rỗng), phạm vi đang xem (dn()) thay bằng danh sách số dòng của đầu vào.
function dedupWorkbook(XLSX, app, input) {
  const { excelDateCell, aoaToSheetVi } = app.excel;
  const { HEADDedup, formatRawDateCell } = app.dedupExport;
  const { H } = app.fn;
  const bt = app.map.bt;
  const { Xt, vi, rawBySrc } = input.state;
  const inScopeSrcs = new Set(input.scope);
  const inScopeGroups = vi.filter((g) => {
    const mems = g.members || g.rows || [g.master, ...(g.removed || [])];
    return mems.some((src) => inScopeSrcs.has(src));
  });
  const header = ["Nhóm", "Bước", "Khóa đầy đủ", "Vai trò", "Dòng file", "Mã BN", "Họ tên", "Giới", "Năm sinh", "CCCD", "CMND", "Ngày XNKĐ", "Trạng thái gỡ"];
  const rows = [header];
  let groupNo = 0;
  const pushRow = (num, step, fullKey, role, src, statusText) => {
    const rec = rawBySrc.get(src);
    const raw = (rec && rec._raw) || {};
    rows.push([
      num,
      HEADDedup.STEP_LABELS[step] || step,
      fullKey,
      role,
      src,
      Xt.patientCode ? H(raw[Xt.patientCode]) : "",
      Xt.name ? H(raw[Xt.name]) : "",
      Xt.sex ? H(raw[Xt.sex]) : "",
      Xt.birth ? H(raw[Xt.birth]) : "",
      Xt.cccd ? H(raw[Xt.cccd]) : "",
      Xt.cmnd ? H(raw[Xt.cmnd]) : "",
      rec && rec.dxDate ? excelDateCell(rec.dxDate) : Xt.dx ? excelDateCell(bt(raw[Xt.dx])) || formatRawDateCell(raw[Xt.dx]) : "",
      statusText,
    ]);
  };
  for (const g of inScopeGroups) {
    groupNo++;
    const sel = new Set();
    const fullKey = HEADDedup.formatGroupKey(g, { reveal: true });
    const mems = g.members || [g.master, ...(g.removed || [])];
    for (const src of mems) {
      const isMaster = src === g.master;
      const statusText = isMaster ? "Đang gộp" : sel.has(src) ? "Chọn gỡ (chưa áp dụng)" : "Đang gộp";
      pushRow(groupNo, g.step, fullKey, isMaster ? "Ca chính" : "Đã gộp", src, statusText);
    }
  }
  const wb = XLSX.utils.book_new();
  const ws = aoaToSheetVi(XLSX, rows);
  ws["!cols"] = [8, 12, 44, 11, 11, 16, 24, 9, 10, 16, 14, 13, 22].map((wch) => ({ wch }));
  XLSX.utils.book_append_sheet(wb, ws, "Danh sach gop trung");
  return XLSX.write(wb, { bookType: "xlsx", type: "array", compression: !0 });
}

// Danh sách gộp trùng của các tệp HIV INFO giả trong out/epi (do epi-probes.cjs ghi): gộp trùng như hàm Bi, phạm vi là
// mọi hồ sơ, hồ sơ của một tỉnh, và một hồ sơ trong mỗi bảy hồ sơ.
function dedupCases(app, epi) {
  const { readTable } = require("./lib/read-table.cjs");
  const cases = [];
  for (const pair of epi.files) {
    const file = pair[0].file;
    const rawAll = readTable(path.join(__dirname, "out", "epi", file));
    const cols = Object.keys(rawAll[0]);
    const colMap = app.Ti(cols);
    const kept = [];
    const keptSrcs = [];
    rawAll.forEach((row, idx) => {
      if (!(colMap.caseType && app.dateUtils.isSecondaryCaseValue(row[colMap.caseType]))) {
        kept.push(row);
        keptSrcs.push(idx + 2);
      }
    });
    app.setState({ colMap });
    const dedup = app.wi(kept, cols, colMap, keptSrcs);
    const raw = kept.map((row, i) => app.Ne(row, keptSrcs[i], colMap));
    const deduped = dedup.rows.map((row, i) => app.Ne(row, dedup.srcs[i], colMap));
    const state = { Xt: colMap, vi: dedup.audit, rawBySrc: new Map(raw.map((h) => [h._src, h])) };
    const province = deduped.map((r) => r.province).filter(Boolean).sort()[0];
    const scopes = [
      ["all", deduped.map((r) => r._src)],
      ["province", deduped.filter((r) => r.province === province).map((r) => r._src)],
      ["every7", deduped.filter((r, i) => i % 7 === 0).map((r) => r._src)],
    ];
    for (const [label, scope] of scopes) {
      cases.push({ name: `dedup-${file}-${label}`, kind: "dedup", input: { file, scope }, state });
    }
  }
  return cases;
}

function sheetWorkbook(XLSX, app, input) {
  const wb = XLSX.utils.book_new();
  for (const s of input.sheets) {
    const ws = app.excel.aoaToSheetVi(XLSX, s.rows.map((r) => r.map(decodeCell)));
    if (s.cols) ws["!cols"] = s.cols.map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(wb, ws, s.name);
  }
  return XLSX.write(wb, { bookType: "xlsx", type: "array", compression: !0 });
}

// Phần đầu trang "Bo loc" của các ca từ epi.oracle.json: lần lượt đủ các dạng (không có ngày, có số gỡ gộp trùng,
// tên tệp có ký tự XML đặc biệt, nhiều dòng bộ lọc).
const FILTER_SETS = [
  [],
  [["Tỉnh/TP", "Tỉnh Đồng Nai"], ["Giới tính", "Nam"]],
  [["Xã/Phường", "Xã Tân Khai, Phường Bình Phước, Xã Lộc Ninh và 4 mục khác"], ["Nhóm tuổi", "Loại ca <15"]],
  [["Đối tượng", "MSM, NCMT"], ["Cư trú", "Đang cư trú"], ["Khu vực", "KVPN"]],
];
const SOURCES = ["HIVINFO_tong_hop.xlsx", "Danh sach HIV & AIDS <2026>.xlsx", "  du lieu 'cu'.csv", "HIV_INFO.xlsx"];

function reportCases(epi) {
  const runs = [];
  for (const file of epi.files) for (const r of file[1]) if (r.reports) runs.push(r);
  return runs.map((r, k) => {
    const cutoff = r.cutoff && r.cutoff.$date ? r.cutoff.$date.slice(0, 10) : null;
    return {
      name: `report-${k}`,
      kind: "report",
      input: {
        meta: r.meta,
        kvpn: r.kvpn,
        source: SOURCES[k % SOURCES.length],
        lifeCutoff: k % 4 === 1 ? null : cutoff,
        cutoff: k % 7 === 3 ? null : cutoff,
        // 13/12/2026 09:05:07.123 giờ Việt Nam, lệch thêm k giờ 17 phút giữa các ca.
        created: Date.UTC(2026, 11, 13, 2, 5, 7, 123) + k * 61020000,
        filters: FILTER_SETS[k % FILTER_SETS.length],
        period: `${r.period.y1}–${r.period.y2}, tháng ${r.period.m1}–${r.period.m2}`,
        comparison: k % 2 ? "Cả năm" : `So sánh cùng kỳ tháng ${r.period.m1}–${r.period.m2} các năm (đến ngày 21/12)`,
        unmerged: r.unmerged,
        epiCount: r.reports.epi.length,
        tables: [...r.reports.epi, ...r.reports.q],
      },
    };
  });
}

// Bảng có tiêu đề khó đặt tên trang: trùng tên, ký tự cấm, quá 31 ký tự, rỗng, chỉ có ký tự cấm.
function namingCase() {
  const t = (title, rows) => ({ title, headers: ["Chỉ số", "Năm 2025", "Ghi chú rất dài để thử độ rộng cột tối đa của Excel xuất ra"], rows });
  const tables = [
    t("Bảng A", [["x", 1, "a"], ["y", 2.5, ""]]),
    t("Bảng A", [["x", 123456789, "49,5%"]]),
    t("Bảng A", [["x", 0.1 + 0.2, "—"]]),
    t("Tỷ lệ [%] / tổng: *?*", [["x", -3, "a\\b"]]),
    t("Một tiêu đề rất dài vượt quá ba mươi mốt ký tự cho phép", [["x", 1e21, "z"]]),
    t("Một tiêu đề rất dài vượt quá ba mươi mốt ký tự khác", [["x", 1.5e-7, "z"]]),
    t("", [["x", 7, "z"]]),
    t("[]:*?/\\", [["x", 8, "z"]]),
    t("  Khoảng   trắng\tvà\nxuống dòng  ", [["Dòng\nhai", 9, "  cách  "]]),
    t("Bo loc", [["x", 10, "z"]]),
  ];
  return {
    name: "report-naming",
    kind: "report",
    input: {
      meta: { id: "XA", label: "Tuyến xã", shortLabel: "Xã", areaLabel: "Xã A & B, Tỉnh <C>", fullLabel: "Tuyến xã — Xã A", compareLabel: "" },
      kvpn: {
        mode: "XA", name: "Tỉnh C", missing: false, missingNote: "", periodNote: "Tính tại 30/11/2026", warnNote: "Cảnh báo 'thử'",
        activeLevels: [{ label: "Tỉnh C", alive: 1234567, dead: 0, refDateLabel: "30/11/2026", diffDays: 0 },
          { label: "Cả nước", alive: 2500.5, dead: 12.25, refDateLabel: "01/09/2026", diffDays: 90 }],
      },
      source: "nguon.xlsx",
      lifeCutoff: "2026-11-30",
      cutoff: "2026-11-30",
      created: Date.UTC(2026, 11, 31, 16, 59, 59, 999),
      filters: [["Tỉnh/TP", "A & B"]],
      period: "2026, tháng 1–11",
      comparison: "So sánh cùng kỳ tháng 1–11 các năm",
      unmerged: 1234,
      epiCount: 4,
      tables,
    },
  };
}

// Trang dựng thẳng: ký tự đặc biệt, khoảng trắng đầu cuối, ký tự điều khiển, số lớn nhỏ, ngày ở các thời kỳ múi giờ khác
// nhau của Việt Nam, dòng trống đầu trang, ô null, độ rộng cột lẻ, trang một ô, trang trống.
function sheetCases() {
  const S = (s) => ({ s }), N = (n) => ({ n }), D = (d, z) => ({ d, z });
  const local = (y, m, d, h = 0, mi = 0, s = 0, ms = 0) => new Date(y, m, d, h, mi, s, ms).getTime();
  return [
    {
      name: "sheet-text",
      kind: "sheet",
      input: {
        sheets: [{
          name: "Chữ & <ký tự>",
          cols: [10, 12.5, 45, 3],
          rows: [
            [S("a&b<c>d\"e'f")],
            [S(" đầu"), S("cuối "), S("\tTab"), S("giữa  hai"), S(" nbsp"), S("x　")],
            [S("dòng\nmới"), S("cr\rlf"), S("\u0001\u0008\u000b\u001f"), S(""), null, S("—–·")],
            [S("😀 emoji"), S("﻿bom"), S("Tiếng Việt có dấu: ỡ ự ậ")],
          ],
        }],
      },
    },
    {
      name: "sheet-numbers",
      kind: "sheet",
      input: {
        sheets: [{
          name: "So",
          rows: [
            [N(0), N("-0"), N(-1), N(1.5), N(0.1 + 0.2), N(1 / 3)],
            [N(1e21), N(1e-7), N(123456789012345680000), N(-2.5e-12), N(9007199254740993), N(46356)],
            [N(1e300), N(5e-324), N(100), N(12345.678)],
          ],
        }],
      },
    },
    {
      name: "sheet-dates",
      kind: "sheet",
      input: {
        sheets: [{
          name: "Ngay",
          rows: [
            [D(local(2026, 10, 30), "dd/mm/yyyy"), D(local(2026, 11, 13, 9, 5, 7, 123), "dd/mm/yyyy hh:mm")],
            [D(local(1900, 0, 1), "dd/mm/yyyy"), D(local(1900, 2, 1), "dd/mm/yyyy"), D(local(1899, 11, 31), "dd/mm/yyyy")],
            [D(local(1944, 5, 1), "dd/mm/yyyy"), D(local(1960, 5, 1), "dd/mm/yyyy"), D(local(1975, 5, 13), "dd/mm/yyyy")],
            [D(local(1911, 3, 30, 23), "dd/mm/yyyy hh:mm"), D(local(1911, 4, 1), "yyyy-mm-dd"), D(local(2000, 1, 29), "dd/mm/yyyy")],
          ],
        }, {
          name: "Ngay 2",
          rows: [[D(local(2024, 1, 29), "yyyy-mm-dd")], [D(local(2024, 1, 29, 23, 59), "dd/mm/yyyy hh:mm")]],
        }],
      },
    },
    {
      name: "sheet-shape",
      kind: "sheet",
      input: {
        sheets: [
          { name: "Một ô", rows: [[S("x")]] },
          { name: "Trống", rows: [] },
          { name: "Dòng trống", rows: [[], [], [null, S("b")], [], [N(1), null, null]] },
          { name: "Chỉ null", rows: [[null], [null, null]] },
          { name: "Rộng", cols: [10.25, 0, 254], rows: Array.from({ length: 3 }, (_, r) => Array.from({ length: 30 }, (_, c) => N(r * 30 + c))) },
          { name: "A'b", rows: [[S("x")]] },
        ],
      },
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
  const epi = JSON.parse(fs.readFileSync(epiPath, "utf8"));
  const app = loadLegacyApp();

  const JSZip = loadJsZip();
  const cases = [...reportCases(epi), namingCase(), ...sheetCases(), ...qualityCases(epi), ...dedupCases(app, epi)];
  for (const c of cases) {
    const XLSX = freshXlsx();
    const bytes =
      c.kind === "report" ? reportWorkbook(XLSX, app, c.input)
        : c.kind === "quality" ? await qualityWorkbook(XLSX, app, JSZip, c.input)
          : c.kind === "dedup" ? dedupWorkbook(XLSX, app, { ...c.input, state: c.state })
          : sheetWorkbook(XLSX, app, c.input);
    c.parts = unzip(bytes);
    delete c.state;
  }

  fs.mkdirSync(args.out, { recursive: true });
  const file = path.join(args.out, "export.oracle.json");
  fs.writeFileSync(file, JSON.stringify({ format: ORACLE_FORMAT, timezone: process.env.TZ, xlsx: "0.18.5", cases }));
  console.log(`Đã ghi ${file}: ${cases.length} ca.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
