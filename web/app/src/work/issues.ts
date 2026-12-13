// Màn Vấn đề (analysis.issues, analysis.phcrSet trong AnalysisBridge.Issues.cs): cảnh báo Đỏ/Vàng của tab Vấn đề HEAD 1.0,
// PHCR theo xã/phường (dự thảo HD PHCR 01/12/2026, chưa ban hành), ngưỡng của tuyến, tham số PHCR của người dùng.
import type { PeriodQuery } from "./analysis";
import { decimal } from "./analysis";
import { formatNumber } from "./work";

export type Level = "red" | "yellow";

export type PhcrCommune = {
  province: string;
  commune: string;
  a: number;
  b: number;
  c: number;
  x: number;
  monthT: number;
  mean: number;
  sd: number;
  threshold: number;
  meanPlusK: number;
  excess: number;
  minMonthly: number | null;
  criteria: string;
  primary: boolean;
  supplement: boolean;
};

export type Issue = {
  id: string;
  code: string;
  label: string;
  /** Xã (PHCR, HTCT theo xã) hoặc tỉnh (HTCT theo tỉnh) của cảnh báo. */
  area: string | null;
  group: string;
  weight: number;
  level: Level;
  problem: string;
  count: number;
  /** "Tập trung ở đâu"; null với bản ghi trùng. */
  where: string | null;
  check: string;
  question: string;
  source: string;
  /** Mục danh sách hồ sơ (analysis.records); null khi không có hồ sơ. */
  list: string | null;
  phcr?: PhcrCommune;
};

export type PhcrParams = {
  minExcess: number;
  sdMode: "sample" | "population";
  /** "yyyy-MM"; rỗng là theo ngày chốt. */
  evalMonth: string;
  /** Ngưỡng ca tháng T nhập tay theo khóa tỉnh; null là không dùng ngưỡng tháng. */
  minMonthlyByProvince: Record<string, number | null>;
};

export type PhcrProvince = {
  province: string;
  key: string;
  suggested: number | null;
  minMonthly: number | null;
  communes: number;
  red: number;
  yellow: number;
};

export type IssuesResult = {
  cutoff: string | null;
  lifeCutoff: string | null;
  period: PeriodQuery & { label: string; comparisonLabel: string };
  tierLabel: string | null;
  red: number;
  yellow: number;
  issues: Issue[];
  quiet: { code: string; label: string; note: string | null }[];
  thresholds: { code: string; label: string; method: string; yellow: string; red: string }[];
  phcr: {
    params: PhcrParams;
    month: string;
    monthLabel: string;
    windows: Record<"a" | "b" | "c" | "x", [string, string]>;
    sdLabel: string;
    hasBaseline: boolean;
    baselineNote: string | null;
    communes: number;
    red: number;
    yellow: number;
    suggestionLabel: string;
    disclaimer: string;
    provinces: PhcrProvince[];
    byProvince: boolean;
  };
};

export type LevelFilter = "all" | Level;

/** Cảnh báo theo mức và nhóm đang chọn (nhóm "" là tất cả). */
export function visibleIssues(list: Issue[], level: LevelFilter, group: string): Issue[] {
  return list.filter((i) => (level === "all" || i.level === level) && (group === "" || i.group === group));
}

/** Các nhóm có cảnh báo, theo thứ tự xuất hiện. */
export function issueGroups(list: Issue[]): string[] {
  return [...new Set(list.map((i) => i.group))];
}

const PLACE_PREFIX = /^(xã|phường|thị trấn|đặc khu)\s/i;

/** Tên xã kèm "Xã" khi tên chưa có tiền tố, như lời cảnh báo PHCR của HEAD 1.0. */
export const placeName = (commune: string) => (PLACE_PREFIX.test(commune) ? commune : `Xã ${commune}`);

/** Tiêu đề và dòng nhóm của một cảnh báo. */
export function issueHeading(i: Issue): { title: string; caption: string } {
  if (i.code === "PHCR_XA" && i.phcr) return { title: `Cảnh báo dịch ${placeName(i.phcr.commune)}`, caption: `${i.group} · PHCR · ${i.phcr.province}` };
  if (i.code === "XA_HTCT" && i.area) return { title: `${i.label}`, caption: `${i.group} · ${i.area}` };
  return { title: i.label, caption: i.group };
}

const UNITS: Record<string, string> = { TRUNG: "bản ghi", LOI_LOGIC: "hồ sơ", TV_SOM: "người", XA_HTCT: "người" };

/** Số đếm bên phải dòng cảnh báo: "14 ca", "211 hồ sơ"… */
export const issueCount = (i: Issue) => `${formatNumber(i.count)} ${UNITS[i.code] ?? "ca"}`;

const CHECK_PREFIX = "Kiểm tra trước khi kết luận: ";

/** Phần "Kiểm tra trước khi kết luận" (bỏ đoạn khoanh vùng đã hiện riêng); null khi không có gì thêm. */
export function checkText(i: Issue): string | null {
  let c = i.check;
  if (i.where && c.startsWith(i.where)) c = c.slice(i.where.length).trim();
  if (c.startsWith(CHECK_PREFIX)) c = c.slice(CHECK_PREFIX.length);
  return c.length > 0 ? c[0]!.toUpperCase() + c.slice(1) : null;
}

/** Bốn cột A, B, C, X của biểu đồ PHCR và hai ngưỡng (TB + 2 SD, TB + k). */
export function phcrBars(c: PhcrCommune, windows: IssuesResult["phcr"]["windows"]) {
  const range = (w: [string, string]) => `${w[0]}–${w[1]}`;
  return {
    bars: [
      { key: "A", value: c.a, range: range(windows.a), current: false },
      { key: "B", value: c.b, range: range(windows.b), current: false },
      { key: "C", value: c.c, range: range(windows.c), current: false },
      { key: "X", value: c.x, range: range(windows.x), current: true },
    ],
    threshold: c.threshold,
    meanPlusK: c.meanPlusK,
    max: Math.max(c.a, c.b, c.c, c.x, c.threshold, c.meanPlusK, 1),
  };
}

/** Số có phần thập phân viết kiểu Việt ("2,5"); số nguyên giữ nguyên. */
export const plain = (n: number) => (Number.isInteger(n) ? String(n) : decimal(n, 2).replace(/,?0+$/, ""));

/** Các dòng của thẻ Tham số PHCR. */
export function phcrRows(r: IssuesResult): { k: string; v: string }[] {
  const p = r.phcr;
  const k = plain(p.params.minExcess);
  const tiers = p.provinces.map((x) => x.minMonthly).filter((m): m is number => m !== null);
  const yellow =
    p.provinces.length === 1
      ? tiers.length
        ? `Ca tháng T ≥ ${plain(tiers[0]!)}`
        : "Không dùng ngưỡng tháng"
      : tiers.length
        ? `Ca tháng T ≥ ngưỡng của tỉnh (${tiers.length}/${p.provinces.length} tỉnh có ngưỡng)`
        : "Không dùng ngưỡng tháng";
  return [
    { k: "Tháng đánh giá T", v: p.params.evalMonth ? `${p.monthLabel} (chọn tay)` : `${p.monthLabel} (theo ngày chốt)` },
    { k: "Cửa sổ so sánh", v: "4 × 12 tháng" },
    { k: "Đỏ", v: `X > TB + 2 SD và X > TB + ${k}` },
    { k: "Vàng", v: yellow },
    { k: "Độ lệch chuẩn", v: p.params.sdMode === "population" ? "Tổng thể (n)" : "Mẫu (n − 1)" },
    { k: "Số tháng nền tối thiểu", v: "48" },
  ];
}

/** "MM/YYYY" hoặc "YYYY-MM" → "YYYY-MM"; sai thì null (như parseYearMonth của HEAD 1.0). */
export function parseMonth(text: string): string | null {
  const s = text.trim();
  const iso = /^(\d{4})-(\d{1,2})$/.exec(s);
  const vi = /^(\d{1,2})\/(\d{4})$/.exec(s);
  const [y, m] = iso ? [Number(iso[1]), Number(iso[2])] : vi ? [Number(vi[2]), Number(vi[1])] : [0, 0];
  return m >= 1 && m <= 12 ? `${y}-${String(m).padStart(2, "0")}` : null;
}

/** "YYYY-MM" → "MM/YYYY". */
export const monthLabel = (ym: string) => (/^\d{4}-\d{2}$/.test(ym) ? `${ym.slice(5)}/${ym.slice(0, 4)}` : ym);

/** Bản nháp của hộp thoại tham số PHCR (giá trị dạng chữ như người dùng gõ). */
export type PhcrDraft = { k: string; sdMode: "sample" | "population"; byCutoff: boolean; month: string; provinces: Record<string, string> };

export function draftOf(r: IssuesResult): PhcrDraft {
  const p = r.phcr.params;
  const provinces: Record<string, string> = {};
  for (const x of r.phcr.provinces) {
    if (x.key in p.minMonthlyByProvince) provinces[x.key] = String(p.minMonthlyByProvince[x.key] ?? 0);
  }
  return { k: plain(p.minExcess), sdMode: p.sdMode, byCutoff: !p.evalMonth, month: p.evalMonth ? monthLabel(p.evalMonth) : "", provinces };
}

/** Lỗi của bản nháp, theo ô; rỗng là hợp lệ. */
export function draftErrors(d: PhcrDraft): Record<string, string> {
  const e: Record<string, string> = {};
  const k = Number(d.k.replace(",", "."));
  if (d.k.trim() === "" || !Number.isFinite(k) || k < 0 || k > 1000) e.k = "Nhập số từ 0 đến 1000.";
  if (!d.byCutoff && parseMonth(d.month) === null) e.month = "Nhập tháng dạng MM/YYYY.";
  for (const [key, v] of Object.entries(d.provinces)) {
    const n = Number(v.replace(",", "."));
    if (v.trim() !== "" && (!Number.isFinite(n) || n < 0)) e[key] = "Nhập số ca không âm.";
  }
  return e;
}

/**
 * Tham số gửi analysis.phcrSet. Ô ngưỡng tháng để trống: dùng gợi ý của dự thảo (không lưu); nhập 0: không dùng ngưỡng
 * tháng cho tỉnh đó.
 */
export function paramsOf(d: PhcrDraft, keep: Record<string, number | null> = {}): PhcrParams {
  const byProvince: Record<string, number | null> = { ...keep };
  for (const [key, v] of Object.entries(d.provinces)) {
    if (v.trim() === "") delete byProvince[key];
    else byProvince[key] = Number(v.replace(",", ".")) > 0 ? Math.round(Number(v.replace(",", "."))) : null;
  }
  return {
    minExcess: Number(d.k.replace(",", ".")),
    sdMode: d.sdMode,
    evalMonth: d.byCutoff ? "" : (parseMonth(d.month) ?? ""),
    minMonthlyByProvince: byProvince,
  };
}
