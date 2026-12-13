"use strict";

// Nạp phần logic của HEAD 1.0 (legacy/src/app.js) vào một vm, không chạy phần gắn sự kiện giao diện.
// Cách nạp giống legacy/scripts/test-logic-detail.cjs: cắt mã nguồn trước dòng gắn sự kiện đầu tiên rồi xuất
// các hàm cần thiết ra window.oracle. Mã HEAD 1.0 không bị sửa.

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { gzipSync } = require("node:zlib");

const LEGACY = path.resolve(__dirname, "..", "..", "legacy");
const UI_MARKER = "  const chartExcelReportButton =";

// Gói dữ liệu nhúng, mã hóa như legacy/scripts/build.mjs (gzip rồi base64 trong thẻ id="pl_<tên>").
const PAYLOADS = { pl_maprows: "src/data/maprows.json", pl_geo: "src/data/geo.json" };

function loadLegacyApp() {
  // Mã gốc trong git dùng LF; bản checkout trên Windows (autocrlf) thành CRLF. Đưa về LF để
  // các chuỗi nhiều dòng (mã chạy trang nhúng) giống nhau trên mọi hệ điều hành.
  const source = fs.readFileSync(path.join(LEGACY, "src", "app.js"), "utf8").replace(/\r\n/g, "\n");
  const cut = source.indexOf(UI_MARKER);
  if (cut < 0) throw new Error("Không tìm thấy điểm cắt trong legacy/src/app.js: " + UI_MARKER.trim());

  const nodes = new Map();
  const element = (id) => {
    if (!nodes.has(id)) {
      if (id in PAYLOADS) {
        const encoded = gzipSync(fs.readFileSync(path.join(LEGACY, PAYLOADS[id]))).toString("base64");
        nodes.set(id, { id, textContent: encoded });
      } else {
        nodes.set(id, { id, value: "", hidden: false, disabled: false, textContent: "", innerHTML: "" });
      }
    }
    return nodes.get(id);
  };
  // Cấu hình tuyến và phân công Viện, như trang chào nạp vào window.__HEAD_TIERS_DATA__.
  const window = { __HEAD_TIERS_DATA__: JSON.parse(fs.readFileSync(path.join(LEGACY, "src", "tiers", "tiers.json"), "utf8")) };
  const sandbox = {
    window,
    document: {
      addEventListener() {},
      querySelectorAll: () => [],
      querySelector: () => null,
      getElementById: element,
      createElement: () => ({ style: {}, setAttribute() {}, appendChild() {} }),
    },
    navigator: { userAgent: "node" },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    Date,
    Intl,
    console,
    setTimeout,
    clearTimeout,
    TextDecoder,
    performance,
    atob,
    Blob,
    Response,
    DecompressionStream,
    Uint8Array,
  };

  // Phần xuất thêm chạy trong cùng phạm vi IIFE nên thấy được các biến nội bộ (Ti, wi, Ne, Ri, Oi…).
  const exportBlock = `
    window.oracle = {
      Ti, wi, Ne, Ri, Oi, Tn,
      loadCommuneMapping: Te,
      zzBuildCccdConflictMap, zzComputeSuspectHtnsg,
      // Tổng hợp chất lượng dữ liệu (tab Chất lượng) và ngữ cảnh ngày chốt, kỳ báo cáo.
      Re, Ee, Hi, reportLifeCutoff,
      // Bộ lọc, kỳ báo cáo và các tập bản ghi sau lọc (oracle/filter-probes.cjs).
      filters: {
        rt, Kt, vn, Zn, X, fn, E, minorityOption, unknownFilterValue,
        advancedFilterDefinitions, advancedValues, Hn, validDeathEvent, oi,
        periodMatcher, monthInPeriod, periodMonths, monthLabel, comparisonMonthLimit,
        jt, He, gn, partialCutoffYear, comparisonLabel, setDefaultPeriod,
        pendingPeriod: () => ({ ...pendingPeriod, years: [...pendingPeriod.years] }),
        period: () => ({ ...A }),
        At, dn, Le, secInScope, Ae, Sa,
      },
      // Bản đồ theo xã (hàm St, oracle/epi-probes.cjs): địa giới (Be), chiếu (Xe), ghép hồ sơ (Ve), chỉ số (Qi), tỉnh
      // của bản đồ (_e), khu vực của xã (je), đường SVG rút gọn (ea), các vị từ chất lượng của bản đồ.
      map: {
        Be, Xe, Ve, Qi, _e, je, ea, On, ti, selectedFilter, aliveAtReportCutoff, zzRt, De, An, lt, N, E, yt, bt, me,
        priorYearDate, X, Cn, z: () => z, j: () => j,
      },
      // Danh sách hồ sơ của tab Chất lượng (zzQItems) và lời mô tả lỗi của từng hồ sơ (oracle/epi-probes.cjs).
      qualityLists: { zzQItems, logicErrorDetail, zzDupReasons, zzBuildCccdConflictMap },
      // Bảng của danh sách chất lượng xuất Excel (zzQExport, oracle/epi-probes.cjs và oracle/export-probes.cjs).
      qualityExport: { zzBuildQualityTable, zzSheetName, patchQualityXlsxBytes, zzExcelColLetters, isIdentifiedExportAllowed },
      // Danh sách gộp trùng xuất Excel (exportDedupExcel, oracle/export-probes.cjs).
      dedupExport: { HEADDedup, formatRawDateCell },
      // Tab Vấn đề (hàm sa): cảnh báo theo ngưỡng của tuyến, bộ máy PHCR (HEADAlerts), khoanh vùng (Vn), kiểm tra (Gt).
      issues: { sa, Vn, Gt, HEADAlerts, getPhcrOptions, catalog: _n, lastPhcr: () => lastPhcrResult },
      // Tổng hợp dịch tễ và KPI (oracle/epi-probes.cjs).
      epi: { Kn, kn, mn, reportKpiNotes, classifyArvAtCutoff, w },
      // 19 bảng báo cáo (tab Báo cáo, hàm ca): ci(A, En(bench, A)), pi(Q, pn(), Rn(dt)).
      reports: { ci, pi, En, pn, Rn, zzPopVal },
      // Số liệu của báo cáo theo NĐ30 (oracle/epi-probes.cjs): báo cáo tuyến xã, báo cáo tuyến tỉnh, Viện, trung ương.
      nd30: { collectXaReportPayload, collectTierReportPayload, summarizeSuspectDuplicates },
      // Số liệu biểu đồ của tab Tình hình dịch và Chất lượng (ri, Sn, monthlyPeriodSpec) và phần chuẩn hóa khi xuất
      // Excel biểu đồ, trình chiếu (chartExportSpec, chartExcelFromSpec; oracle/epi-probes.cjs).
      charts: {
        ri, Sn, di, monthlyPeriodSpec, chartExportSpec, chartExcelFromSpec, chartExportPeriodText, chartExportText,
        Yn, chartExcelEpi, chartExcelQuality, buildChartXlsx, addPptChartSlide, writeChartPptx,
      },
      // Trang HTML nhúng (Un, oracle/epi-probes.cjs): số liệu (fa), kiểm tra định danh (ya), mã chạy (pa) và kiểu (ma)
      // chép nguyên văn vào trang.
      embed: { fa, ya, pa: () => pa, ma: () => ma },
      // Hàm ngày kiểu Việt Nam mà các mô-đun báo cáo NĐ30 dùng (oracle/nd30-probes.cjs).
      dateVi: window.HEADDateVi,
      // Tuyến: phạm vi, thông tin so sánh, bảng 12b, số tham chiếu KVPN (oracle/epi-probes.cjs).
      tiersData: window.__HEAD_TIERS_DATA__,
      input: (id) => document.getElementById(id).value,
      // Phần tử giả của giao diện (ô đánh dấu, ô nhập, thẻ biểu đồ) để đặt trạng thái mà một hàm đọc từ giao diện.
      node: (id) => document.getElementById(id),
      tiers: {
        getCompareInfo, getTierMeta, getTierKey, isInTierScope, isInTierBenchScope, buildInstituteComparisonRows,
        kvpnDateMeta, kvpnComposeDateNotes, matchProvinceNameOrCode, matchCommuneNameOrCode, me,
        variant: () => ({ fi, ht }),
        autoDates: () => ({ reg: kvpnAutoDate, nat: natAutoDate }),
      },
      dateUtils: HEADDateUtils,
      // Ô ngày và trang của tệp Excel xuất (oracle/export-probes.cjs): excelDateCell, aoaToSheetVi.
      excel: { excelDateCell, aoaToSheetVi, fmtDateVi },
      // Hàm cơ bản cho phép so khớp từng hàm (oracle/probes.cjs).
      fn: { H, G, at, ne, ee, xe, P, Rt, Jn, Ce, $i, $e, wt, ke, ie, Ci, be },
      communeLookup: () => ({ byName: qn, byCode: an }),
      // Đặt các biến trạng thái toàn cục mà Ne/Ri đọc, như Bi() làm (app.js, hàm Bi).
      setState(state) {
        if ("colMap" in state) Xt = state.colMap;
        if ("exportDate" in state) Dn = state.exportDate;
        if ("dupStep" in state) nn = state.dupStep;
        if ("dupMaster" in state) zzDedupMaster = state.dupMaster;
        if ("cccdSame" in state) Mn = state.cccdSame;
        if ("cccdConflict" in state) zzCccdConflict = state.cccdConflict;
        if ("suspectHtnsg" in state) zzSuspectHtnsg = state.suspectHtnsg;
        // Tuyến đang chọn: như applyTierUiToShell (activeTier, bản TỈNH/VIỆN theo scope.legacyVariant của tuyến),
        // phần giao diện bỏ qua.
        if ("tier" in state) {
          window.HEADTier = state.tier;
          activeTier = state.tier;
          const legacy = state.tier?.config?.scope?.legacyVariant;
          if (legacy === "TINH" || legacy === "VIEN") {
            fi = legacy;
            ht = fi === "VIEN";
          }
        }
        // Ô nhập số tham chiếu KVPN và cả nước (giá trị, ngày) và ngày tự điền trước đó.
        if ("kvpnInputs" in state) {
          for (const [id, value] of Object.entries(state.kvpnInputs)) document.getElementById(id).value = value;
        }
        if ("kvpnAuto" in state) {
          kvpnAutoDate = state.kvpnAuto.reg;
          natAutoDate = state.kvpnAuto.nat;
        }
        // Ngày chốt (z) và kỳ báo cáo (A), như ô ngày chốt và bộ chọn kỳ của giao diện.
        if ("cutoff" in state) z = state.cutoff;
        if ("period" in state) A = { ...pendingPeriod, ...state.period };
        // Dữ liệu đã gộp trùng (j), dữ liệu thô (dt), ca phụ đã loại (secRemovedRecs), như cuối hàm Bi.
        if ("data" in state) {
          j = state.data.deduped;
          dt = state.data.raw;
          secRemovedRecs = state.data.secondary;
        }
        // Năm có trong dữ liệu cho kỳ mặc định (pendingPeriod.years, tính ở _i).
        if ("periodYears" in state) pendingPeriod.years = state.periodYears;
        // Bộ lọc đã áp dụng (appliedFilters): khóa → tập giá trị được chọn.
        if ("filters" in state) {
          for (const key of Object.keys(appliedFilters)) delete appliedFilters[key];
          for (const [key, values] of Object.entries(state.filters)) appliedFilters[key] = { selected: new Set(values) };
        }
        // Bản VIỆN (ht) hay bản TỈNH; số ca phụ đã loại (secRemovedTotal).
        if ("vien" in state) {
          fi = state.vien ? "VIEN" : "TINH";
          ht = state.vien;
        }
        if ("secTotal" in state) secRemovedTotal = state.secTotal;
        // Tên tệp HIV INFO đã nạp (ve), ghi ở dòng nguồn dữ liệu của báo cáo NĐ30.
        if ("source" in state) ve = state.source;
        // Chế độ giữ ca phụ, số hồ sơ đã gỡ khỏi gộp trùng, dân số nhập tay (khóa: các tỉnh nối bằng "|").
        if ("secKeep" in state) secKeepMode = state.secKeep;
        if ("unmerged" in state) dedupUnmergedCount = state.unmerged;
        if ("popOverride" in state) zzPopOv = state.popOverride;
        // Tham số PHCR (phcrState, như loadPhcrPreference): k, loại SD, tháng T chọn tay, ngưỡng tháng theo tỉnh.
        if ("phcr" in state) {
          phcrState.minExcess = state.phcr.minExcess;
          phcrState.sdMode = state.phcr.sdMode;
          phcrState.evalMonth = state.phcr.evalMonth;
          phcrState.minMonthlyByProvince = { ...state.phcr.minMonthlyByProvince };
        }
        // Kết quả lọc được nhớ trong Q; mọi thay đổi trạng thái xóa bộ nhớ này như refreshAppliedFilters.
        Q = {};
      },
    };
  })();`;

  vm.runInNewContext(source.slice(0, cut) + exportBlock, sandbox, { filename: "legacy/src/app.js" });
  return window.oracle;
}

module.exports = { loadLegacyApp, LEGACY };
