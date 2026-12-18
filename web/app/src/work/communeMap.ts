// Bản đồ theo xã: số liệu trong kết quả analysis.run (mục map), hình xã của analysis.mapShapes, tô màu và chú giải như
// HEAD 1.0 (hàm St, ti): đếm ca chia lớp theo bước tròn, tỷ lệ chia 5 khoảng 20%, tỷ lệ chất lượng chia 0 / 5 / 10 / 20%.
import { decimal } from "./analysis";
import { classOf, isDefaultStyle, paletteFive, scaleClasses, type MapStyle, type MapStyleKey, type ScaleClasses } from "./mapStyle";
import { formatNumber } from "./work";

/**
 * Cách tô của kiểu người dùng chọn (D11): chỉ đổi bảng màu (giữ thang của HEAD 1.0, 5 màu) hoặc thang mới (ngưỡng, màu, nhãn).
 * Không có (undefined) là kiểu mặc định: biến màu như trước.
 */
export type MapPaint = { colors?: string[]; classes?: ScaleClasses };

/** Cách tô của kiểu đã chọn trên các giá trị đang vẽ (trong bộ lọc; chỉ số đếm ca bỏ số 0). */
export function mapPaint(key: MapStyleKey, style: MapStyle | undefined, values: readonly (number | null)[], inFilter: readonly boolean[], percent: boolean): MapPaint | undefined {
  if (!style || isDefaultStyle(key, style)) return undefined;
  if (style.method === "default") return { colors: paletteFive(style.palette) };
  const shown = values.filter((v, i): v is number => v != null && Number.isFinite(v) && (inFilter[i] ?? false) && (percent || v > 0));
  return { classes: scaleClasses(shown, percent, style) };
}

export type MapScale = { step: number; labels: string[]; palette: number[] };

export type MapMetric = {
  id: string;
  label: string;
  kind: "count" | "percent";
  values: (number | null)[];
  scale?: MapScale;
};

export type MapQualityField = {
  id: string;
  label: string;
  available: boolean;
  values: (number | null)[];
  denominators: number[];
  bad: number[];
};

type MapCommon = {
  key: string;
  provinces: string[];
  unmatched: number;
  latest: string;
  inFilter: boolean[];
  communeKeys: string[][];
};

export type PhcrMapLevel = "red" | "yellow" | "ok" | "noBase";

export type PhcrMapUnit = {
  level: PhcrMapLevel;
  a: number;
  b: number;
  c: number;
  x: number;
  mean: number;
  sd: number;
  threshold: number;
  meanPlusK: number;
  excess: number;
  monthT: number;
  minMonthly: number | null;
  primaryMet: boolean;
  supplementMet: boolean;
  criteriaStatus: string;
};

export type EpiMapPhcr = {
  evalMonth: string;
  evalYm: string;
  windowAStart: string;
  sdLabel: string;
  excessOverMean: number;
  hasSufficientBaseline: boolean;
  baselineMessage: string;
  red: number;
  yellow: number;
  units: PhcrMapUnit[];
};

/**
 * Lớp tỉnh của bản đồ từ 2 tỉnh (C#: MapProvinceLayer, concept docs/concept/BanDoTinh.html): số theo Tỉnh/TP của hồ sơ, kể
 * cả hồ sơ chưa ghép được xã; mọi mảng theo thứ tự <c>provinces</c> (tên tỉnh như <c>province</c> của hình xã).
 */
type ProvinceLayer = {
  provinces: string[];
  /** Số hồ sơ không xác định được tỉnh nào của bản đồ. */
  unknown: number;
  inFilter: boolean[];
  /** Giá trị Tỉnh/TP của Bộ lọc chung ứng với tỉnh: bấm tỉnh để lọc theo tỉnh. */
  filterValues: string[][];
};
export type EpiProvinceLayer = ProvinceLayer & { metrics: MapMetric[] };
export type QualityProvinceLayer = ProvinceLayer & { fields: MapQualityField[] };

export type EpiMap = MapCommon & { metrics: MapMetric[]; phcr?: EpiMapPhcr | null; byProvince?: EpiProvinceLayer };
export type QualityMap = MapCommon & { fields: MapQualityField[]; byProvince?: QualityProvinceLayer };

/** Lớp của bản đồ nhiều tỉnh; nhớ ở prefs ui.mapLayer, lần đầu là lớp tỉnh. */
export type MapLayer = "province" | "commune";
export const DEFAULT_MAP_LAYER: MapLayer = "province";
export type MapData = { epi: EpiMap | null; quality: QualityMap | null };

export type MapShapeUnit = {
  code: string;
  name: string;
  province: string;
  region: string;
  island: boolean;
  d: string;
  box: number[];
};

/** Khung riêng của một đảo xa (không theo tỷ lệ) trong hình 1040 × 720. */
export type MapInset = { code: string; title: string; x: number; y: number; w: number; h: number };

/** Tên trên bản đồ: quần đảo vẽ đúng chỗ (dòng phụ là tỉnh, thành phố quản lý) hoặc vùng biển. */
export type MapLabel = { kind: "islands" | "sea"; text: string; sub: string | null; x: number; y: number };

export type MapShapes = { key: string; island: boolean; insets: MapInset[]; labels: MapLabel[]; units: MapShapeUnit[] };

/** Một nét vẽ của bản đồ: ranh (dưới), tô màu xã (bấm, trỏ được), lưới xã (trên). */
export type MapStroke = { kind: "border" | "fill" | "grid"; i: number; d: string; fill: string; stroke: string; width: number; opacity: number };

/** Đặc khu là huyện đảo; xã trong khung riêng cũng là đảo. */
export const isIsle = (u: MapShapeUnit) => u.island || u.name.startsWith("Đặc khu");

/** Ghi chú của bản đồ có khung riêng: các đảo vẽ riêng, không theo tỷ lệ. */
export function insetNote(shapes: MapShapes | null): string | null {
  if (!shapes || shapes.insets.length === 0) return null;
  return `* ${shapes.insets.map((i) => i.title).join(", ")} vẽ riêng, không theo tỷ lệ.`;
}

/**
 * Cách vẽ bản đồ theo xã (concept docs/concept/BanDoToanQuoc.html, duyệt 15/12/2026), dùng cho bản đồ trên màn và ảnh xuất.
 * Độ dày tính bằng điểm ảnh trên màn (nét không co giãn theo bản đồ), nhân k khi vẽ ảnh lớn. Mỗi tỉnh: nét ranh của các xã
 * (màu ranh, dày) vẽ trước, rồi tô màu xã với nét cùng màu tô để lấp khe giữa các xã; nửa trong của nét ranh bị màu tô phủ,
 * nửa ngoài nằm trên tỉnh vẽ sau thành ranh tỉnh, ở rìa thành đường bờ. Đảo có nét cùng màu dày hơn để không biến mất. Sau
 * cùng là lưới xã: bản đồ dày (trên 600 xã: nhiều tỉnh, toàn quốc) thì mảnh và nhạt để màu tô không bị viền trắng phủ mất;
 * ít xã thì rõ như trước. Trước đây mỗi xã có viền trắng 0,6 nên bản đồ toàn quốc mờ.
 */
export function mapStrokes(shapes: MapShapes, fillOf: (i: number) => string, k = 1, grid = true): MapStroke[] {
  const dense = shapes.units.length > 600;
  const out: MapStroke[] = [];
  const units = shapes.units;
  let start = 0;
  while (start < units.length) {
    let end = start;
    while (end < units.length && units[end]!.province === units[start]!.province) end++;
    for (let i = start; i < end; i++) {
      out.push({ kind: "border", i, d: units[i]!.d, fill: "none", stroke: "var(--color-map-border)", width: 2.2 * k, opacity: 1 });
    }
    for (let i = start; i < end; i++) {
      const fill = fillOf(i);
      out.push({ kind: "fill", i, d: units[i]!.d, fill, stroke: fill, width: (isIsle(units[i]!) ? 1.4 : 0.5) * k, opacity: 1 });
    }
    start = end;
  }
  // Lớp tỉnh không có lưới xã: mọi xã của tỉnh cùng màu, chỉ còn ranh tỉnh.
  if (!grid) return out;
  units.forEach((u, i) => {
    if (dense && isIsle(u)) return;
    out.push({ kind: "grid", i, d: u.d, fill: "none", stroke: "var(--color-surface)", width: (dense ? 0.3 : 0.8) * k, opacity: dense ? 0.5 : 1 });
  });
  return out;
}

/** Một ô chú giải: màu (biến CSS) và nhãn. */
export type LegendItem = { fill: string; label: string; pattern?: boolean };

/** Màu dùng chung: không có số, 0 ca, ngoài bộ lọc địa bàn (mẫu gạch chéo trong SVG). */
export const NO_DATA = "var(--color-map-nodata)";
export const EMPTY = "var(--color-map-empty)";
export const HATCH = "url(#map-hatch)";

// Viết đủ tên biến: Tailwind chỉ giữ biến màu của @theme khi thấy nguyên tên trong mã nguồn.
const BLUES = ["var(--color-q1)", "var(--color-q2)", "var(--color-q3)", "var(--color-q4)", "var(--color-q5)"];
const RAMP = ["var(--color-r1)", "var(--color-r2)", "var(--color-r3)", "var(--color-r4)", "var(--color-r5)"];
const blue = (i: number) => BLUES[i]!;
const ramp = (i: number) => RAMP[i]!;

/** Lớp đếm ca của một giá trị lớn hơn 0 (<c>color</c> của <c>ti</c>). */
export function countClass(value: number, scale: MapScale): number {
  return Math.min(scale.labels.length - 1, Math.max(0, Math.ceil(value / scale.step) - 1));
}

/** Mức tỷ lệ phần trăm: 0–<20, 20–<40, …, 80–100. */
export const percentLevel = (v: number) => Math.min(4, Math.floor(Math.max(0, Math.min(99.999, v)) / 20));

/** Mức tỷ lệ chất lượng: 0%, >0–<5%, 5–<10%, 10–<20%, ≥20%. */
export const qualityLevel = (v: number) => (v <= 0 ? 0 : v < 5 ? 1 : v < 10 ? 2 : v < 20 ? 3 : 4);

export const PERCENT_LABELS = ["0–<20%", "20–<40%", "40–<60%", "60–<80%", "80–100%"];
export const QUALITY_LABELS = ["0%", ">0–<5%", "5–<10%", "10–<20%", "≥20%"];

/** Màu của một xã trên bản đồ dịch tễ; <paramref name="paint"/> là kiểu người dùng chọn (D11). */
export function metricFill(metric: MapMetric, i: number, inFilter: boolean, paint?: MapPaint): string {
  if (!inFilter) return HATCH;
  const v = metric.values[i];
  if (v == null) return NO_DATA;
  if (metric.kind === "count" && v === 0) return EMPTY;
  if (paint?.classes) return paint.classes.colors[classOf(v, paint.classes)]!;
  const shade = (k: number) => paint?.colors?.[k] ?? blue(k);
  if (metric.kind === "percent") return shade(percentLevel(v));
  const scale = metric.scale!;
  return shade(scale.palette[countClass(v, scale)]!);
}

/** Màu của một xã trên bản đồ chất lượng. */
export function qualityFill(field: MapQualityField, i: number, inFilter: boolean, paint?: MapPaint): string {
  if (!inFilter) return HATCH;
  const v = field.values[i];
  if (v == null) return NO_DATA;
  if (paint?.classes) return paint.classes.colors[classOf(v, paint.classes)]!;
  return paint?.colors?.[qualityLevel(v)] ?? ramp(qualityLevel(v));
}

/** Chú giải của chỉ số dịch tễ; thêm ô "ngoài bộ lọc" khi có xã ngoài bộ lọc địa bàn. */
export function metricLegend(metric: MapMetric, outside: boolean, paint?: MapPaint): LegendItem[] {
  const shade = (k: number) => paint?.colors?.[k] ?? blue(k);
  const c = paint?.classes;
  const items: LegendItem[] =
    metric.kind === "percent"
      ? [...(c ? c.labels.map((label, i) => ({ fill: c.colors[i]!, label })) : PERCENT_LABELS.map((label, i) => ({ fill: shade(i), label }))), { fill: NO_DATA, label: "Không có số liệu" }]
      : [
          { fill: EMPTY, label: "0 ca" },
          ...(c ? c.labels.map((label, i) => ({ fill: c.colors[i]!, label })) : metric.scale!.labels.map((label, i) => ({ fill: shade(metric.scale!.palette[i]!), label }))),
        ];
  if (outside) items.push({ fill: HATCH, label: "Ngoài bộ lọc địa bàn", pattern: true });
  return items;
}

export function qualityLegend(outside: boolean, paint?: MapPaint): LegendItem[] {
  const c = paint?.classes;
  const items: LegendItem[] = [
    ...(c ? c.labels.map((label, i) => ({ fill: c.colors[i]!, label })) : QUALITY_LABELS.map((label, i) => ({ fill: paint?.colors?.[i] ?? ramp(i), label }))),
    { fill: NO_DATA, label: "Không có số liệu" },
  ];
  if (outside) items.push({ fill: HATCH, label: "Ngoài bộ lọc địa bàn", pattern: true });
  return items;
}

/** Số hiện trong chú thích khi trỏ vào xã: "1.234 ca", "87,4%" hoặc "Chưa có số liệu". */
export function formatMapValue(v: number | null, kind: "count" | "percent"): string {
  if (v == null || !Number.isFinite(v)) return "Chưa có số liệu";
  return kind === "count" ? `${formatNumber(Math.round(v))} ca` : `${decimal(v)}%`;
}

/** Tên tỉnh bỏ "Tỉnh", "Thành phố", "TP." ở đầu (<c>Rt</c>). */
export const shortProvince = (name: string) => name.replace(/^(Tỉnh|Thành phố|TP\.?)\s+/i, "");

/** Tên vùng vẽ: tối đa 3 tỉnh thì ghi tên, nhiều hơn thì "N Tỉnh/TP". */
export const provincesLabel = (names: string[]) => (names.length <= 3 ? names.map(shortProvince).join(" + ") : `${names.length} Tỉnh/TP`);

/** "11/2026" từ ngày ISO. */
export const monthLabel = (iso: string) => `${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

export const PHCR_METRIC_ID = "phcr";

const ALERT_COLORS = {
  red: "var(--color-map-alert-red)",
  yellow: "var(--color-map-alert-yellow)",
  ok: "var(--color-map-alert-ok)",
  noBase: "var(--color-map-alert-nobase)",
} as const;

/** Màu của một xã trên bản đồ ở chế độ Cảnh báo dịch (PHCR). */
export function phcrFill(phcr: EpiMapPhcr, i: number, inFilter: boolean): string {
  if (!inFilter) return HATCH;
  const u = phcr.units[i];
  return u ? ALERT_COLORS[u.level] : NO_DATA;
}

/** Định dạng giữ nguyên độ chính xác của hệ số k đã lưu (dấu phẩy thập phân tiếng Việt, không làm tròn). */
export function formatPhcrParam(n: number): string {
  if (!Number.isFinite(n)) return "–";
  if (Number.isInteger(n)) return String(n);
  const raw = Math.abs(n) < 1e-6 ? n.toFixed(10).replace(/\.?0+$/, "") : String(n);
  return raw.replace(".", ",");
}

/** Chú giải chế độ Cảnh báo dịch (PHCR) trên bản đồ dịch tễ. */
export function phcrLegend(phcr: EpiMapPhcr, inFilter: readonly boolean[]): LegendItem[] {
  const k = formatPhcrParam(phcr.excessOverMean);
  const items: LegendItem[] = [
    { fill: ALERT_COLORS.red, label: `Đỏ: X > μ+2σ & X > μ+${k}` },
    { fill: ALERT_COLORS.yellow, label: "Vàng: tháng T ≥ ngưỡng tỉnh" },
    { fill: ALERT_COLORS.ok, label: "Không vượt ngưỡng" },
  ];
  const hasNoBase = !phcr.hasSufficientBaseline || inFilter.some((f, i) => f && phcr.units[i]?.level === "noBase");
  const hasNoData = inFilter.some((f, i) => f && phcrFill(phcr, i, true) === NO_DATA);
  const outside = inFilter.some((f) => !f);
  if (hasNoBase) items.push({ fill: ALERT_COLORS.noBase, label: "Không đủ 48 tháng nền" });
  if (hasNoData) items.push({ fill: NO_DATA, label: "Không có dữ liệu" });
  if (outside) items.push({ fill: HATCH, label: "Ngoài bộ lọc địa bàn", pattern: true });
  return items;
}

/** Xã/phường có cảnh báo Đỏ/Vàng (Đỏ trước, sau đó vượt TB, X, tháng T), tối đa n xã. */
export function phcrTopUnits(phcr: EpiMapPhcr, inFilter: boolean[], n = 10): number[] {
  const alerted: { i: number; u: PhcrMapUnit }[] = [];
  for (let i = 0; i < phcr.units.length; i++) {
    const u = phcr.units[i];
    if (inFilter[i] && u && (u.level === "red" || u.level === "yellow")) {
      alerted.push({ i, u });
    }
  }
  alerted.sort(
    (a, b) =>
      (a.u.level === "red" ? 0 : 1) - (b.u.level === "red" ? 0 : 1) ||
      b.u.excess - a.u.excess ||
      b.u.x - a.u.x ||
      b.u.monthT - a.u.monthT ||
      a.i - b.i,
  );
  return alerted.slice(0, n).map((x) => x.i);
}

/** Dòng chú thích chi tiết thông số PHCR khi trỏ vào xã trên bản đồ. */
export function phcrTooltipLines(u: PhcrMapUnit, evalMonth: string): [string, string] {
  const fmt = (v: number) => (Number.isInteger(v) ? String(v) : decimal(v, 2).replace(/,?0+$/, ""));
  const monthPart = `tháng ${evalMonth}=${formatNumber(u.monthT)} ca${u.minMonthly != null ? ` (≥${fmt(u.minMonthly)})` : ""}`;
  return [
    `X=${formatNumber(u.x)} ca · A/B/C=${formatNumber(u.a)}/${formatNumber(u.b)}/${formatNumber(u.c)} · TB=${fmt(u.mean)} · SD=${fmt(u.sd)}`,
    `Ngưỡng TB+2SD=${fmt(u.threshold)} · ${monthPart} — ${u.criteriaStatus}`,
  ];
}

/** Mười xã có giá trị lớn nhất (lớn hơn 0), giữ thứ tự xã khi bằng nhau. */
export function topUnits(values: (number | null)[], n = 10): number[] {
  return values
    .map((v, i) => [v, i] as const)
    .filter((x): x is readonly [number, number] => x[0] != null && x[0] > 0)
    .sort((a, b) => b[0] - a[0])
    .slice(0, n)
    .map(([, i]) => i);
}

/** Tỉnh (chỉ số trong provinces) của từng xã của hình; −1 khi tỉnh của xã không có trong lớp tỉnh. */
export function unitProvinces(shapes: MapShapes, provinces: string[]): number[] {
  const at = new Map(provinces.map((p, i) => [p, i]));
  return shapes.units.map((u) => at.get(u.province) ?? -1);
}

/** Màu từng xã của hình: lớp xã theo xã; lớp tỉnh (có groups) mọi xã của tỉnh mang màu của tỉnh. */
export function unitFills(shapes: MapShapes, groups: number[] | null, fillOf: (i: number) => string): string[] {
  return groups ? groups.map((p) => (p < 0 ? NO_DATA : fillOf(p))) : shapes.units.map((_, i) => fillOf(i));
}

/** Lớp đang vẽ của bản đồ dịch tễ: lớp tỉnh khi đã chọn và bản đồ có lớp tỉnh; chỉ số theo lớp đó. Chế độ PHCR luôn ở lớp xã. */
export function epiLayer(map: EpiMap, metricId: string, layer: MapLayer) {
  if (metricId === PHCR_METRIC_ID && map.phcr) {
    return { prov: null as EpiProvinceLayer | null, metric: map.metrics[0], inFilter: map.inFilter };
  }
  const prov = layer === "province" ? (map.byProvince ?? null) : null;
  const metrics = prov ? prov.metrics : map.metrics;
  return { prov, metric: metrics.find((m) => m.id === metricId) ?? metrics[0], inFilter: prov ? prov.inFilter : map.inFilter };
}

/** Lớp đang vẽ của bản đồ chất lượng; available: chỉ lấy chỉ số tệp có cột (ảnh xuất). */
export function qualityLayer(map: QualityMap, fieldId: string, layer: MapLayer, available = false) {
  const prov = layer === "province" ? (map.byProvince ?? null) : null;
  const fields = prov ? prov.fields : map.fields;
  const field = available
    ? (fields.find((f) => f.id === fieldId && f.available) ?? fields.find((f) => f.available))
    : (fields.find((f) => f.id === fieldId) ?? fields[0]);
  return { prov, field, inFilter: prov ? prov.inFilter : map.inFilter };
}

/** Ghi chú của lớp tỉnh: cách tính, hồ sơ chưa ghép được xã (đã tính vào tỉnh), hồ sơ chưa rõ tỉnh. */
export function provinceNotes(unmatched: number, prov: { unknown: number }): string[] {
  const inProvince = Math.max(0, unmatched - prov.unknown);
  return [
    inProvince > 0 ? `Tính theo Tỉnh/TP của hồ sơ, gồm cả ${formatNumber(inProvince)} hồ sơ chưa ghép được vào ranh giới xã.` : "Tính theo Tỉnh/TP của hồ sơ.",
    ...(prov.unknown > 0 ? [`${formatNumber(prov.unknown)} hồ sơ chưa xác định được Tỉnh/TP.`] : []),
  ];
}

/** Bấm vào xã: lọc theo các khóa xã của hồ sơ trong xã; bấm lại xã đang lọc duy nhất thì bỏ lọc xã. */
export function toggleCommune(current: string[] | undefined, keys: string[]): string[] {
  if (keys.length === 0) return current ?? [];
  const same = current !== undefined && current.length === keys.length && keys.every((k) => current.includes(k));
  return same ? [] : keys;
}
