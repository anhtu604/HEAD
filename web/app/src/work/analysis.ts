// Kết quả của analysis.run (AnalysisBridge.cs) và các hàm định dạng cho màn Tình hình dịch, Chất lượng dữ liệu.
import type { MapData } from "./communeMap";
import { formatDate, formatNumber } from "./work";

export type GeneralFilterKey = "province" | "region" | "communeKey" | "residence" | "sex" | "age" | "risk";
export type AdvancedFilterKey =
  | "route"
  | "ethnicity"
  | "lifeStatus"
  | "artStatus"
  | "aids"
  | "diagnosisFacility"
  | "treatmentFacility"
  | "screeningFacility"
  | "screeningProvince";
export type FilterKey = GeneralFilterKey | AdvancedFilterKey;
export type FilterSelection = Partial<Record<FilterKey, string[]>>;
export type FilterOption = { value: string; label: string; hint?: string | null };
export type FilterGroupOption = { value: string; isMember: (value: string) => boolean };
export type FilterDefinition = { key: FilterKey; label: string; title?: string; searchAlways?: boolean };
export type PeriodQuery = { y1: number; y2: number; m1: number; m2: number; full: boolean };
export type AnalysisQuery = { filter: FilterSelection; period: PeriodQuery | null; cutoff: string | null };

export type Count = { label: string; value: number };

/** Mã các biểu đồ của tab Tình hình dịch HEAD 1.0 mà màn vẽ từ đặc tả của C# (EpiCharts, cùng số với tệp xuất). */
export type EpiChartId =
  | "trend"
  | "monthlyPeriod"
  | "regionChart"
  | "periodCompare"
  | "riskTrend"
  | "communeTrend"
  | "sexNew"
  | "ageChart"
  | "routeChart"
  | "riskTrend2"
  | "aliveRisk"
  | "deadAge"
  | "deadRisk"
  | "deadCause";

/** Đặc tả một biểu đồ: tiêu đề theo tuyến, ghi chú kỳ, lời báo khi không có số (empty), nhãn và các dãy số. */
export type EpiChart = {
  kind?: "area" | "hbar";
  warning?: string | null;
  title: string;
  note: string;
  empty: string;
  labels: string[];
  series: { name: string; color?: string; data: (number | null)[]; labels?: string[] }[];
};

export type KvpnLevel = { label: string; hasData: boolean; alive: number | null; dead: number | null; date: string; stale: boolean };
export type KvpnInputs = { natAlive: string; natDead: string; natDate: string; regAlive: string; regDead: string; regDate: string };

/** So sánh với khu vực (tuyến xã: toàn tỉnh) và cả nước; số khu vực, cả nước do người dùng nhập (analysis.kvpnSet). */
export type CompareBlock = {
  mode: "XA" | "TINH" | "VIEN" | "TW";
  title: string;
  localName: string;
  alive: number;
  dead: number;
  region: KvpnLevel | null;
  national: KvpnLevel | null;
  missing: boolean;
  periodNote: string;
  warnNote: string;
  inputs: KvpnInputs;
};

export type PlaceRow = { key: string; name: string; province: string; total: number; alive: number; dead: number };

/** Trạng thái đủ cột cho một chỉ số KPI dựa trên ColumnMap (C#). */
export type KpiFieldAvailability = { available: boolean; missing: string[] };

export type KpiAvailabilityKey = "total" | "alive" | "dead" | "ratio" | "periodNew" | "periodDeaths" | "onArt" | "population" | "places";

export type KpiAvailability = Record<KpiAvailabilityKey, KpiFieldAvailability>;

export type FunnelStepId = "funnel.read" | "funnel.secondary" | "funnel.dedup" | "funnel.missingDx" | "funnel.outOfCutoff" | "funnel.counted";

export type FunnelStep = { id: FunnelStepId; label: string; title: string; count: number; kind: "read" | "drop" | "result" };

export const NO_DATA_LABEL = "Không có dữ liệu";

/** Ghi chú tên cột tiếng Việt cần bổ sung khi chỉ số KPI thiếu cột. */
export function missingColumnsNote(field: KpiFieldAvailability): string {
  return field.available || field.missing.length === 0 ? "" : `Thiếu cột: ${field.missing.join(", ")}`;
}

export type PopulationInfo = {
  key: string;
  default: number;
  value: number;
  overridden: boolean;
  missing: string[];
  subProvince?: boolean;
};

/** Chuẩn hóa ô nhập dân số ("2.500.000", "2 500 000", "2500000" → 2500000); null khi rỗng hoặc không hợp lệ. */
export function cleanPopulationInput(raw: string): number | null {
  const s = raw.replace(/[.\s]/g, "");
  if (!/^\d{1,12}$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 1 ? n : null;
}

/** Chuỗi 95-95-95. lacking: số người cần thêm để đạt 95% ở từng bước (C#); tested, interpretable: đã xét nghiệm tải lượng, có kết quả đọc được. */
export type Cascade = {
  key: string; estimate: number | null; estimateYear?: number | null; estimateSource?: string; estimateConflict?: string | null;
  alive: number; treated: number; suppressed: number; rates: (number | null)[];
  lacking: (number | null)[]; tested: number | null; interpretable: number | null;
};

export type MovementRow = { label: string; before: number; after: number; unknown: boolean };
export type MovementGroupId = "risk" | "age" | "route" | "area";
/** Ca mới hai năm cuối kỳ theo nhóm. comparable false: so cả năm mà năm cuối chưa đủ tháng. */
export type Movement = {
  previous: string; year: string; before: number; after: number; comparable: boolean;
  groups: { id: MovementGroupId; label: string; rows: MovementRow[] }[];
};

export type EpiResult = {
  total: number;
  alive: number;
  dead: number;
  unknownDeath: number;
  ratio: string;
  onArt: number;
  communeCount: number;
  unmapped: number;
  availability: KpiAvailability;
  funnel: FunnelStep[];
  notes: string;
  firstYear: number | null;
  population: { value: number; perHundredK: number; key?: string; default?: number; overridden?: boolean; missing?: string[] } | null;
  cascade?: Cascade;
  populationInfo?: PopulationInfo;
  periodNew: number;
  periodDeaths: number;
  change: { year: string; previous: string; percent: number } | null;
  /** Null khi kỳ chỉ có một năm. */
  movement: Movement | null;
  years: { year: string; label: string; newCases: number; deaths: number }[];
  communes: PlaceRow[];
  /** Tuyến Viện, trung ương: xếp hạng theo tỉnh; các tuyến khác rỗng. */
  provinces: PlaceRow[];
  bench: { label: string; total: number; alive: number; dead: number } | null;
  newAge: Count[];
  newSex: Count[];
  newRoute: Count[];
  newRisk: Count[];
  pyramid: { label: string; male: number; female: number; unknown: number }[];
  ethnicity: Count[];
  charts: Partial<Record<EpiChartId, EpiChart>>;
  compare: CompareBlock;
};

export type QualityResult = {
  records: number;
  alive: number;
  aliveIssue: number;
  anyIssue: number;
  /** Bản ghi đã gộp theo bước; groups: số nhóm theo bước có hồ sơ trong phạm vi. */
  dedup: { total: number; cccd: number; cmnd: number; xnkd: number; groups: { cccd: number; cmnd: number; xnkd: number } };
  cccdChecked: boolean;
  cccdInvalid: number;
  cccdPresent: number;
  cccdConflict: number;
  suspectAvailable: boolean;
  suspect: number;
  suspectGroups: number;
  secondary: number;
  /** Giữ ca phụ khi phân tích (Cài đặt › Dữ liệu). */
  keepSecondary: boolean;
  /** Bản ghi đã gỡ khỏi gộp trùng theo quyết định người dùng (cả tệp). */
  unmerged: number;
  /** Cặp loại trừ gộp trùng đang áp dụng. */
  exclusions: number;
  /** id: mục danh sách hồ sơ (analysis.records); null khi mục không có danh sách. */
  missing: { id: string | null; label: string; count: number | null; base: number }[];
  logic: { id: string; label: string; count: number; allRecords: boolean }[];
  logicAny: number;
  /** Chuỗi XNNM của các năm trong kỳ (cộng dồn) và của từng năm phát hiện (values theo thứ tự của steps). */
  xnnm: { years: string; steps: Count[]; byYear: { year: number; values: number[] }[] } | null;
  /** Cảnh báo cột ngày sai định dạng của tệp đang dùng (câu hiển thị). */
  dateWarnings: string[];
  /** Nghi trùng theo cờ HIV INFO; null khi tệp không có cột. */
  suspectFlag: number | null;
  /** Bảng 15 của sổ báo cáo, trên dữ liệu đã gộp trùng; null khi tệp không có cột kết quả XN sinh phẩm nhanh. */
  recent: { tested: number; tbAids: number | null; rtri: number; rtriNoConclusion: number | null } | null;
  /** Nơi lấy máu XNNM của BN lao, nghi ngờ AIDS theo năm XNKĐ; null khi tệp không có cột. */
  sites: { site: string; year: number; count: number }[] | null;
  /** Thời gian chuyển GSCB của ca mới 12 tháng gần nhất; null khi tệp không có cột. */
  transfer: { base: number; labels: string[]; counts: number[] } | null;
  /** 10 xã có hồ sơ có cờ nhiều nhất (bảng C1); null khi tệp không có cột Xã/Phường hiện tại. */
  communes: QualityCommune[] | null;
  /** Đối chiếu tỉnh sàng lọc với tỉnh XN khẳng định (LECH-39); null khi thiếu cột tỉnh sàng lọc hoặc tỉnh XNKĐ. */
  screeningVsDx?: ScreeningVsDx | null;
};

export type ScreeningDxPair = {
  screening: string;
  dx: string;
  count: number;
  different: boolean;
};

export type ScreeningVsDx = {
  total: number;
  same: number;
  different: number;
  unknown: number;
  pairs: ScreeningDxPair[];
};

export type QualityCommune = {
  /** Khóa xã dùng cho bộ lọc communeKey. */
  key: string;
  name: string;
  region: string;
  alive: number;
  noId: number;
  route: number;
  residence: number;
  flagged: number;
};

export type AnalysisResult = {
  dedupEnabled?: boolean;
  dataset: { fileName: string; exportDate: string | null; rowCount: number };
  inScope: number;
  cutoff: string | null;
  defaultCutoff: string | null;
  lifeCutoff: string;
  period: PeriodQuery & { label: string; comparisonLabel: string };
  dataYears: number[];
  filters: { options: Partial<Record<FilterKey, FilterOption[]>>; applied: FilterSelection };
  epi: EpiResult;
  quality: QualityResult;
  /** Bản đồ theo xã: số liệu theo thứ tự xã của analysis.mapShapes. */
  map: MapData;
};

/** Thứ tự và nhãn của các bộ lọc chung trên thanh lọc (HTCT: hiện trạng cư trú theo tỉnh hiện tại). */
export const FILTERS: FilterDefinition[] = [
  { key: "province", label: "Tỉnh" },
  { key: "communeKey", label: "Địa bàn" },
  { key: "region", label: "Khu vực" },
  { key: "residence", label: "HTCT", title: "Hiện trạng cư trú theo tỉnh hiện tại" },
  { key: "sex", label: "Giới tính" },
  { key: "age", label: "Nhóm tuổi" },
  { key: "risk", label: "Đối tượng" },
];

/** Chín bộ lọc nâng cao dựa trên cột của HIV INFO (cơ sở và nơi/tỉnh sàng lọc luôn có ô tìm). */
export const ADVANCED_FILTERS: FilterDefinition[] = [
  { key: "route", label: "Đường lây" },
  { key: "ethnicity", label: "Dân tộc" },
  { key: "lifeStatus", label: "Tình trạng sống" },
  { key: "artStatus", label: "Tình trạng ARV" },
  { key: "aids", label: "AIDS" },
  { key: "diagnosisFacility", label: "Cơ sở XNKĐ", title: "Cơ sở xét nghiệm khẳng định / nơi phát hiện", searchAlways: true },
  { key: "treatmentFacility", label: "Cơ sở điều trị", title: "Cơ sở điều trị hiện tại", searchAlways: true },
  { key: "screeningFacility", label: "Nơi sàng lọc", title: "Cơ sở xét nghiệm sàng lọc / nơi lấy máu", searchAlways: true },
  { key: "screeningProvince", label: "Tỉnh sàng lọc", title: "Tỉnh/TP nơi lấy máu / xét nghiệm sàng lọc", searchAlways: true },
];

export const MINORITY_ETHNICITY = "Dân tộc thiểu số";

/** Nhóm gộp "Dân tộc thiểu số" của bộ lọc dân tộc (giữ nguyên Kinh và Không rõ tách riêng). */
export const ETHNICITY_GROUP: FilterGroupOption = {
  value: MINORITY_ETHNICITY,
  isMember: (v) => v !== "Kinh" && v !== MINORITY_ETHNICITY && v !== "Không rõ",
};

const ADVANCED_KEY_SET = new Set<string>(ADVANCED_FILTERS.map((f) => f.key));

export const emptyQuery = (): AnalysisQuery => ({ filter: {}, period: null, cutoff: null });

/** Giá trị hiện trên viên lọc: "Tất cả", tên mục đã chọn, hoặc "N mục" (gộp các dân tộc thuộc "Dân tộc thiểu số"). */
export function filterValue(selected: string[] | undefined, options: FilterOption[] | undefined, groupOption?: FilterGroupOption): string {
  if (!selected || selected.length === 0) return "Tất cả";
  const chosen = new Set(selected);
  if (groupOption && chosen.has(groupOption.value) && options) {
    const collapsed = options.filter((o) => chosen.has(o.value) && !groupOption.isMember(o.value));
    if (collapsed.length === 1) return collapsed[0]!.label;
    if (collapsed.length > 1) return `${collapsed.length} mục`;
  }
  if (selected.length === 1) return options?.find((o) => o.value === selected[0])?.label ?? selected[0]!;
  return `${selected.length} mục`;
}

export const activeFilterCount = (f: FilterSelection, includeEmpty = false) =>
  Object.values(f).filter((v) => v && (includeEmpty || v.length > 0)).length;

export const activeAdvancedFilterCount = (f: FilterSelection, includeEmpty = false) =>
  Object.entries(f).filter(([k, v]) => ADVANCED_KEY_SET.has(k) && v && (includeEmpty || v.length > 0)).length;

/** Đổi tập giá trị của một bộ lọc; bỏ chọn hết thì xóa khóa. Đổi tỉnh, khu vực thì bỏ xã đã chọn (danh sách xã đổi theo). */
export function setFilter(f: FilterSelection, key: FilterKey, values: string[], noneSelected = false): FilterSelection {
  const next: FilterSelection = { ...f };
  if (values.length === 0 && !noneSelected) delete next[key];
  else next[key] = values;
  if (key === "province" || key === "region") delete next.communeKey;
  return next;
}

/** "87,4%", một chữ số thập phân; mẫu số 0 là "—". */
export function percent(part: number, whole: number, digits = 1): string {
  if (!whole) return "—";
  return `${(Math.round((part / whole) * 100 * 10 ** digits) / 10 ** digits).toLocaleString("vi-VN", { maximumFractionDigits: digits })}%`;
}

export const decimal = (n: number, digits = 1) => n.toLocaleString("vi-VN", { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** "+6,2%" hoặc "−3,0%". */
export function signedPercent(p: number): string {
  const v = decimal(Math.abs(p));
  return p > 0 ? `+${v}%` : p < 0 ? `−${v}%` : "0%";
}

export const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

/** "2021–2025 · tháng 1–12" cho viên Kỳ báo cáo. */
export function periodPill(p: PeriodQuery): string {
  const years = p.y1 === p.y2 ? String(p.y1) : `${p.y1}–${p.y2}`;
  const months = p.m1 === p.m2 ? `tháng ${p.m1}` : `tháng ${p.m1}–${p.m2}`;
  return `${years} · ${months}`;
}

export function headerLine(r: AnalysisResult): string {
  return `HIV INFO xuất ${formatDate(r.dataset.exportDate)} · ${formatNumber(r.dataset.rowCount)} dòng · tính đến ngày chốt ${formatDate(r.lifeCutoff)}`;
}

/** Thang tròn cho trục: 0, bước, 2 bước, 3 bước với bước là số "đẹp" (1, 2, 2,5, 5 × 10^n). */
export function niceTicks(max: number, count = 3): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * mag >= raw) ?? 10) * mag;
  const ticks: number[] = [];
  for (let v = 0; v < max + step; v += step) ticks.push(Math.round(v * 100) / 100);
  return ticks;
}
