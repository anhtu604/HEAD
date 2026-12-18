// Phân tích HMED (hmed.run): kiểu kết quả theo HmedReport của Engine (computeReport của HEAD 1.0), truy vấn, định dạng.
import type { FilterOption } from "./analysis";
import { formatDate, formatNumber } from "./work";

export type HmedFilterKey = "facilities" | "provinces" | "communes" | "sexes" | "ages" | "risks";
export type HmedFilter = Partial<Record<HmedFilterKey, string[] | false>> & { arvFrom?: string; arvTo?: string };
export type HmedQuery = { filter: HmedFilter; cutoff: string | null; mapProvince: string | null };

export const emptyHmedQuery = (): HmedQuery => ({ filter: {}, cutoff: null, mapProvince: null });

/** Sáu bộ lọc nhiều mục, theo thứ tự của HEAD 1.0. */
export const HMED_FILTERS: { key: HmedFilterKey; label: string }[] = [
  { key: "facilities", label: "Cơ sở" },
  { key: "provinces", label: "Tỉnh thường trú" },
  { key: "communes", label: "Xã thường trú" },
  { key: "sexes", label: "Giới tính" },
  { key: "ages", label: "Nhóm tuổi" },
  { key: "risks", label: "Đối tượng" },
];

export type Retention = { eligible: number; retained: number; discontinued: number; unknown: number; rate: number | null };
export type RetentionSet = { m6: Retention; m12: Retention; m24: Retention };

export type HmedReport = {
  cutoffDate: string;
  kpi: {
    total: number;
    uniqueUuids: number;
    active: number;
    transferredIn: number;
    transferredInAll: number;
    managed: number;
    transferredOut: number;
    lost: number;
    lostByReason: number;
    lostByOverdue: number;
    missingVisit: number;
    deaths: number;
    noEpisode: number;
    arvUnknown: number;
    stopped: number;
    newInPeriod: number;
    newPeriodLabel: string;
    vl12mCount: number;
    vl12mPct: number | null;
    vlAnyManagedCount: number;
    vlUndatedManagedCount: number;
    vlSuppressedCount: number;
    vlInterpretableCount: number;
    vlSuppressedPct: number | null;
    vlUndetectedCount: number;
    vl12mSuppressedCount: number;
    vl12mInterpretableCount: number;
  };
  status6: Record<string, number>;
  byFacility: { facility: string; total: number; statuses: Record<string, number> }[];
  trend: {
    byQuarter: { key: string; label: string; newCount: number; allCount: number }[];
    byYear: { label: string; newCount: number; allCount: number }[];
  };
  pyramid: { bands: string[]; male: number[]; female: number[]; unknownAge: number; unknownSex: number; totalManaged: number };
  risk: { label: string; count: number; pct: number }[];
  retention: { overall: RetentionSet; byCohort: ({ cohort: string } & RetentionSet)[] };
  overdue: { le30: number; d31_90: number; gt90: number; onTime: number; noAppt: number; totalOverdue: number };
  vlByYear: { year: string; tested: number; suppressed: number; undetected: number; interpretable: number; supPct: number | null }[];
  tb: { withEpisode: number; managed: number; screened: number; treated: number; screenedPct: number | null; treatedPct: number | null };
  ltbi: { hasData: boolean; eligible: number; screened: number; treated: number; completed: number };
  jurisdiction: {
    localProvinceLabel: string;
    inProvince: number;
    outProvince: number;
    unknownProvince: number;
    byProvince: { normKey: string; province: string; count: number; isLocal: boolean }[];
    byCommune: { provinceNew: string; provinceLabel: string; communeNorm: string; communeLabel: string; count: number }[];
  };
  quality: {
    total: number;
    missingBirthYear: number;
    missingPermanentAddress: number;
    missingCurrentAddress: number;
    missingRisk: number;
    appointmentBeforeVisit: number;
    endDateNoReason: number;
    cmnd9: number;
    cccd12: number;
    cccdErrors: number;
    invalidFormat: number;
    cccdInvalidTotal: number;
    missingId: number;
    duplicateUuidRows: number;
    missingVisitOrAppointment: number;
    arvBeforeDiagnosis: number;
    episodeEndBeforeStart: number;
    idFlags: Record<string, number>;
  };
  insights: { level: "info" | "warn" | "high"; title: string; fact: string; question: string }[];
};

export type HmedMap = {
  provinces: { key: string; label: string; count: number; local: boolean }[];
  province: string;
  provinceName: string;
  shapeKey: string;
  counts: Record<string, number>;
  matched: number;
  unmatched: number;
  communesWithPatients: number;
  totalCommunes: number;
  step: number;
  legend: string[];
  top: { name: string; count: number }[];
};

export type HmedResult = {
  source: { files: number; patients: number; summary: string; maxVisitDate: string };
  cutoff: string;
  defaultCutoff: string | null;
  options: Record<HmedFilterKey, FilterOption[]>;
  report: HmedReport;
  map: HmedMap | null;
};

/** Trạng thái điều trị theo thứ tự của HEAD 1.0 (STATUS6_ORDER) và màu (concept đã duyệt). */
export const HMED_STATUSES: { label: string; color: string }[] = [
  { label: "Đang điều trị", color: "var(--color-brand)" },
  { label: "Chuyển đến", color: "var(--color-q4)" },
  { label: "Chuyển đi", color: "var(--color-brand-soft)" },
  { label: "Bỏ trị / Mất dấu", color: "var(--color-warn)" },
  { label: "Thiếu ngày khám", color: "var(--color-muted)" },
  { label: "Tử vong", color: "var(--color-alarm)" },
  { label: "Chưa có đợt điều trị", color: "var(--color-rule)" },
  { label: "Chưa xác định ARV tại ngày chốt", color: "var(--color-brand-pale)" },
  { label: "Đã ngừng điều trị", color: "var(--color-stop)" },
];

/** fmtPct của HEAD 1.0: "12,3%"; mẫu số 0 là "–". */
export function pct(part: number, whole: number): string {
  if (!whole || !Number.isFinite(part) || !Number.isFinite(whole)) return "–";
  return rate(part / whole);
}

/** fmtRate: tỷ lệ 0–1 thành "12,3%"; không có là "–". */
export function rate(r: number | null | undefined): string {
  return r == null || !Number.isFinite(r) ? "–" : `${(r * 100).toFixed(1).replace(".", ",")}%`;
}

/** Số bộ lọc đang đặt (kể cả khoảng ngày bắt đầu ARV). */
export function hmedFilterCount(f: HmedFilter, includeEmpty = false): number {
  return HMED_FILTERS.filter(({ key }) => {
    const selection = f[key];
    return selection === false ? includeEmpty : Boolean(selection?.length);
  }).length + (f.arvFrom || f.arvTo ? 1 : 0);
}

/** Đặt một bộ lọc; đổi tỉnh thì bỏ các xã không còn thuộc tỉnh đã chọn (danh sách xã theo tỉnh). */
export function setHmedFilter(f: HmedFilter, key: HmedFilterKey, values: string[], noneSelected = false): HmedFilter {
  const next: HmedFilter = { ...f, [key]: noneSelected ? false : values };
  if (values.length === 0 && !noneSelected) delete next[key];
  if (key === "provinces" && next.communes) {
    const keep = next.communes.filter((c) => next.provinces === undefined || (next.provinces !== false && next.provinces.includes(c.split("|")[0]!)));
    if (keep.length > 0) next.communes = keep;
    else delete next.communes;
  }
  return next;
}

/** Giá trị trên viên khoảng ngày bắt đầu ARV: "Tất cả", "01/01/2020 – 31/12/2023", "Từ 01/06/2025", "Đến 31/12/2015". */
export function arvRangePill(f: HmedFilter): string {
  if (f.arvFrom && f.arvTo) return `${formatDate(f.arvFrom)} – ${formatDate(f.arvTo)}`;
  if (f.arvFrom) return `Từ ${formatDate(f.arvFrom)}`;
  if (f.arvTo) return `Đến ${formatDate(f.arvTo)}`;
  return "Tất cả";
}

/** Nhãn bậc của thang bản đồ HMED: lớp của một số BN lớn hơn 0 (buildCountLegendScale). */
export function hmedMapClass(count: number, step: number): number {
  return Math.min(4, Math.max(0, Math.ceil(count / step) - 1));
}

/** Dòng nguồn ở đầu màn: "3 tệp · 852 bệnh nhân sau gộp · khám đến 29/11/2026". */
/** Tên hai tệp xuất như HEAD 1.0: theo ngày chốt bỏ gạch nối (Tong_hop_HMED_20261128.xlsx, Trinh_chieu_HMED_….pptx). */
export function hmedExportFiles(cutoff: string): { excel: string; slides: string } {
  const day = cutoff.replace(/-/g, "") || "HMED";
  return { excel: `Tong_hop_HMED_${day}.xlsx`, slides: `Trinh_chieu_HMED_${day}.pptx` };
}

export function hmedSourceLine(r: HmedResult): string {
  const parts = [`${formatNumber(r.source.files)} tệp`, `${formatNumber(r.source.patients)} bệnh nhân sau gộp`];
  if (r.source.maxVisitDate) parts.push(`khám đến ${formatDate(r.source.maxVisitDate)}`);
  return parts.join(" · ");
}
