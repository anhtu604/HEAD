// Màn Báo cáo (analysis.reports, analysis.exportReport trong AnalysisBridge.Reports.cs): các bảng của tab Báo cáo HEAD 1.0
// (bảng 1–12 tình hình dịch, 13–19 chất lượng dữ liệu) theo Bộ lọc chung, kỳ và ngày chốt, và sổ Excel "Báo cáo 19 bảng".
// Bảng 12b chỉ có ở tuyến trung ương; bảng 16, 18, 19 chỉ có khi tệp có các cột tương ứng.

/** Ô của bảng: số (hiển thị theo vi-VN) hoặc chữ đã định dạng sẵn ("49,5%", "—"); null là ô trống. */
export type ReportCell = number | string | null;

export type ReportTable = { title: string; headers: string[]; rows: ReportCell[][] };

/** Thể thức NĐ30 của báo cáo tuyến: cơ quan chủ quản, cơ quan ban hành, chức danh người ký. */
export type Nd30Header = { parentAgency: string; issuingAgency: string; signerTitle: string };

/**
 * Báo cáo theo NĐ30 của tuyến hiện tại (analysis.exportNd30, AnalysisBridge.Nd30.cs): tuyến xã có báo cáo rút gọn tuyến xã,
 * các tuyến khác có báo cáo tuyến tỉnh, khu vực hoặc toàn quốc kèm thể thức sửa được (giữ trong phiên, theo tuyến).
 */
export type Nd30Info =
  | { kind: "xa"; title: string; docx: string; xlsx: string }
  | { kind: "tier"; title: string; docx: string; xlsx: string; header: Nd30Header; defaults: Nd30Header };

export type ReportsResult = {
  /** Tên tệp mặc định của sổ Excel: Bao_cao_HIV_yyyymmdd.xlsx. */
  fileName: string;
  /** Tên tệp mặc định của Excel biểu đồ (HEAD_BieuDo_<tuyến>_yyyymmdd.xlsx) và trình chiếu (Trinh_chieu_HIV_yyyymmdd.pptx). */
  chartsFile: string;
  slidesFile: string;
  /** Tên tệp mặc định của trang HTML nhúng web: HIV_Dashboard_Nhung_Web_yyyymmdd.html. */
  embedFile: string;
  nd30: Nd30Info;
  /** Số bảng tình hình dịch (đứng trước các bảng chất lượng dữ liệu). */
  epiCount: number;
  /** Dòng "Bộ lọc đang áp dụng" ghi vào trang "Bo loc". */
  filters: { label: string; value: string }[];
  tables: ReportTable[];
};

/** Tiêu đề và bốn phần của trang HTML nhúng web (mặc định như HEAD 1.0: ba phần đầu bật, chất lượng dữ liệu tắt). */
export type EmbedOptions = { title: string; kpi: boolean; map: boolean; charts: boolean; quality: boolean };

export const DEFAULT_EMBED: EmbedOptions = { title: "Tình hình dịch HIV", kpi: true, map: true, charts: true, quality: false };

/** Kết quả analysis.embedCode: mã nhúng, số xã, số ô (xã × cư trú × giới × tuổi × đối tượng), dung lượng KB, tên tệp. */
export type EmbedCode = { code: string; communes: number; units: number; kb: number; fileName: string };

export type ExportResult = { cancelled: true } | { saved: true; fileName: string; folder: string };

/** 28 mã only hợp lệ của analysis.exportCharts (22 biểu đồ, 2 bản đồ mapSvg/qmapSvg và 3 thẻ chế độ "Trong kỳ"). */
export const CHART_EXPORT_IDS = [
  "overviewChart",
  "kvpnChart",
  "regionChart",
  "periodCompare",
  "trend",
  "monthlyPeriod",
  "riskTrend",
  "topHigh",
  "topLow",
  "communeTrend",
  "sexNew",
  "ageChart",
  "riskTrend2",
  "routeChart",
  "riskChart",
  "cascade",
  "newSexPeriod",
  "newAgePeriod",
  "newRoutePeriod",
  "newMovement",
  "aliveAgeSex",
  "aliveEthnicity",
  "aliveRisk",
  "deadAge",
  "deadRisk",
  "deadCause",
  "qualityRecentChart",
  "mapSvg",
  "qmapSvg",
] as const;

export type ChartExportId = (typeof CHART_EXPORT_IDS)[number];

export const CHART_EXPORT_ID_SET: ReadonlySet<string> = new Set(CHART_EXPORT_IDS);

/** Số thứ tự, tên bảng và phần ghi chú sau dấu "•" của tiêu đề: "4. Ca mới theo nhóm tuổi • So sánh cùng kỳ…". */
export function splitTitle(title: string): { no: string; name: string; note: string } {
  const m = /^(\d+[a-z]?)\.\s*(.*)$/.exec(title);
  const rest = m ? m[2]! : title;
  const dot = rest.indexOf(" • ");
  return {
    no: m ? m[1]! : "",
    name: dot >= 0 ? rest.slice(0, dot) : rest,
    note: dot >= 0 ? rest.slice(dot + 3) : "",
  };
}

/** Chữ hiển thị của một ô: số theo vi-VN (tối đa 3 chữ số thập phân), chữ giữ nguyên, ô trống để trống. */
export function cellText(c: ReportCell): string {
  if (c === null) return "";
  return typeof c === "number" ? c.toLocaleString("vi-VN") : c;
}

/** Ô số (căn phải) hay chữ dạng số ("49,5%", "+12", "—"). */
export function numericCell(c: ReportCell): boolean {
  return typeof c === "number" || (typeof c === "string" && /^[+\-−]?[\d.,]+%?$|^—$|^–$/.test(c.trim()));
}

/**
 * Bảng dạng văn bản để dán vào Excel hoặc Word: tiêu đề, dòng trống, tiêu đề cột rồi các dòng, cách nhau bằng tab. Số không
 * nhóm hàng nghìn, phần thập phân dùng dấu phẩy như cách ghi số của Việt Nam.
 */
export function tableText(t: ReportTable): string {
  const cell = (c: ReportCell) =>
    c === null ? "" : typeof c === "number" ? String(c).replace(".", ",") : c.replace(/[\t\r\n]+/g, " ");
  return [t.title, "", t.headers.map(cell).join("\t"), ...t.rows.map((r) => r.map(cell).join("\t"))].join("\r\n");
}

/** Câu báo sau khi lưu: "Đã lưu Bao_cao_HIV_20261213.xlsx vào D:\Bao cao". */
export function savedMessage(r: ExportResult): string | null {
  return "saved" in r ? `Đã lưu ${r.fileName} vào ${r.folder}` : null;
}

/** Tên tệp mặc định theo ngày hôm nay như C# đặt: "Danh_sach_chat_luong_du_lieu_" → "Danh_sach_chat_luong_du_lieu_20261213.xlsx". */
export function datedFileName(prefix: string, now: Date = new Date()): string {
  const p2 = (n: number) => String(n).padStart(2, "0");
  return `${prefix}${now.getFullYear()}${p2(now.getMonth() + 1)}${p2(now.getDate())}.xlsx`;
}

/** Thể thức gửi kèm lệnh xuất: bỏ khoảng trắng hai đầu; ô để trống thì C# dùng thể thức mặc định của tuyến. */
export function nd30Header(h: Nd30Header): Nd30Header {
  return { parentAgency: h.parentAgency.trim(), issuingAgency: h.issuingAgency.trim(), signerTitle: h.signerTitle.trim() };
}

/** Kỳ báo cáo Phụ lục 4 (TT07/2023/TT-BYT): theo quý (Mục I–III) hoặc theo năm (bỏ Mục I). */
export type Tt07PeriodKind = "quarter" | "year";

export type Tt07Period =
  | { kind: "quarter"; year: number; quarter: 1 | 2 | 3 | 4 }
  | { kind: "year"; year: number; quarter?: null };

/** Sáu tùy chọn công thức Đ1–Đ6 của Phụ lục 4 (khớp AnalysisBridge.Tt07.cs & GIAO_VIEC.md). */
export type Tt07Options = {
  d1: "dx" | "entry" | "transfer";
  d2: "dxVsPerm" | "currentVsPerm" | "htct";
  d3: "dxDate" | "recentTestDate";
  d4: "includeSection3" | "exclude";
  d5: "current" | "permanent" | "dxPlace";
  d6: "includeInTotal" | "exclude";
};

export const DEFAULT_TT07_OPTIONS: Tt07Options = {
  d1: "dx",
  d2: "dxVsPerm",
  d3: "dxDate",
  d4: "includeSection3",
  d5: "current",
  d6: "includeInTotal",
};

export const TT07_INSUFFICIENT_DATA = "Không đủ dữ liệu";

export type Tt07FormulaField<K extends keyof Tt07Options = keyof Tt07Options> = {
  key: K;
  code: string;
  label: string;
  choices: { value: Tt07Options[K]; label: string; isDefault?: boolean }[];
};

export const TT07_FORMULA_FIELDS: readonly Tt07FormulaField[] = [
  {
    key: "d1",
    code: "Đ1",
    label: "Ngày phát hiện mới",
    choices: [
      { value: "dx", label: "Ngày XNKĐ (mặc định)", isDefault: true },
      { value: "entry", label: "Ngày nhập liệu" },
      { value: "transfer", label: "Ngày chuyển GSCB" },
    ],
  },
  {
    key: "d2",
    code: "Đ2",
    label: "Ngoại tỉnh",
    choices: [
      { value: "dxVsPerm", label: "Tỉnh XNKĐ khác tỉnh thường trú (mặc định)", isDefault: true },
      { value: "currentVsPerm", label: "Tỉnh hiện tại khác tỉnh thường trú" },
      { value: "htct", label: "Theo hiện trạng cư trú (HTCT)" },
    ],
  },
  {
    key: "d3",
    code: "Đ3",
    label: "Nhiễm mới theo phương cách (RITA)",
    choices: [
      { value: "dxDate", label: "Theo ngày XNKĐ (mặc định)", isDefault: true },
      { value: "recentTestDate", label: "Theo ngày XNNM" },
    ],
  },
  {
    key: "d4",
    code: "Đ4",
    label: "Tử vong không rõ ngày",
    choices: [
      { value: "includeSection3", label: "Không tính mục I–II, tính mục III (mặc định)", isDefault: true },
      { value: "exclude", label: "Không tính" },
    ],
  },
  {
    key: "d5",
    code: "Đ5",
    label: "Phạm vi địa bàn",
    choices: [
      { value: "current", label: "Địa bàn hiện tại (mặc định)", isDefault: true },
      { value: "permanent", label: "Thường trú" },
      { value: "dxPlace", label: "Nơi XNKĐ" },
    ],
  },
  {
    key: "d6",
    code: "Đ6",
    label: "Giới tính không rõ",
    choices: [
      { value: "includeInTotal", label: "Tính vào Tổng, ghi chú số ca (mặc định)", isDefault: true },
      { value: "exclude", label: "Bỏ khỏi Tổng" },
    ],
  },
] as const;

export type Tt07Row = {
  id: string;
  order: string;
  label: string;
  isSubRow: boolean;
  male: number | null;
  female: number | null;
  total: number | null;
  unknownSex: number;
  available: boolean;
  allMissing: boolean;
  missingColumns: string[];
};

export type Tt07Section = {
  id: string;
  roman: string;
  title: string;
  rows: Tt07Row[];
};

export type Tt07Result = {
  period: { kind: Tt07PeriodKind; year: number; quarter: number | null; label: string; start: string; end: string };
  dataCutoff: string | null;
  effectiveCutoff: string;
  cutoffDisplay: string;
  recipient: string;
  docx: string;
  xlsx: string;
  header: Nd30Header;
  headerDefaults: Nd30Header;
  options: Tt07Options;
  defaults: Tt07Options;
  formulaDescriptions: string[];
  scopeAvailable: boolean;
  scopeMissingColumns: string[];
  unknownDeathCount: number;
  availableYears: number[];
  filters: { label: string; value: string }[];
  sections: Tt07Section[];
  notes: string[];
};

/** Kiểm tra tùy chọn đang dùng có khác mặc định không. */
export function isCustomTt07Options(opt: Tt07Options): boolean {
  return (
    opt.d1 !== DEFAULT_TT07_OPTIONS.d1 ||
    opt.d2 !== DEFAULT_TT07_OPTIONS.d2 ||
    opt.d3 !== DEFAULT_TT07_OPTIONS.d3 ||
    opt.d4 !== DEFAULT_TT07_OPTIONS.d4 ||
    opt.d5 !== DEFAULT_TT07_OPTIONS.d5 ||
    opt.d6 !== DEFAULT_TT07_OPTIONS.d6
  );
}

/** Chép bảng Phụ lục 4 dạng văn bản phân tách tab để dán vào Word/Excel (ô thiếu ghi "Không đủ dữ liệu", không ghi 0). */
export function tt07TableText(r: Tt07Result): string {
  const num = (v: number | null) => (v === null ? TT07_INSUFFICIENT_DATA : String(v));
  const lines = [
    `Phụ lục 4 – TT07 (${r.period.label})`,
    `Kính gửi: ${r.recipient}`,
    `Thời gian chốt số liệu: ${r.cutoffDisplay}`,
    "",
    ["TT", "Chỉ tiêu", "Nam", "Nữ", "Tổng"].join("\t"),
  ];
  for (const sec of r.sections) {
    lines.push(`${sec.roman}. ${sec.title}`);
    for (const row of sec.rows) {
      lines.push([row.order, row.isSubRow ? `  ${row.label}` : row.label, num(row.male), num(row.female), num(row.total)].join("\t"));
    }
  }
  return lines.join("\r\n");
}

