// Bản đồ theo xã: số liệu trong kết quả analysis.run (mục map), hình xã của analysis.mapShapes, tô màu và chú giải như
// HEAD 1.0 (hàm St, ti): đếm ca chia lớp theo bước tròn, tỷ lệ chia 5 khoảng 20%, tỷ lệ chất lượng chia 0 / 5 / 10 / 20%.
import { decimal } from "./analysis";
import { formatNumber } from "./work";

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

export type EpiMap = MapCommon & { metrics: MapMetric[] };
export type QualityMap = MapCommon & { fields: MapQualityField[] };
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
export function mapStrokes(shapes: MapShapes, fillOf: (i: number) => string, k = 1): MapStroke[] {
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

/** Màu của một xã trên bản đồ dịch tễ. */
export function metricFill(metric: MapMetric, i: number, inFilter: boolean): string {
  if (!inFilter) return HATCH;
  const v = metric.values[i];
  if (v == null) return NO_DATA;
  if (metric.kind === "percent") return blue(percentLevel(v));
  if (v === 0) return EMPTY;
  const scale = metric.scale!;
  return blue(scale.palette[countClass(v, scale)]!);
}

/** Màu của một xã trên bản đồ chất lượng. */
export function qualityFill(field: MapQualityField, i: number, inFilter: boolean): string {
  if (!inFilter) return HATCH;
  const v = field.values[i];
  return v == null ? NO_DATA : ramp(qualityLevel(v));
}

/** Chú giải của chỉ số dịch tễ; thêm ô "ngoài bộ lọc" khi có xã ngoài bộ lọc địa bàn. */
export function metricLegend(metric: MapMetric, outside: boolean): LegendItem[] {
  const items: LegendItem[] =
    metric.kind === "percent"
      ? [...PERCENT_LABELS.map((label, i) => ({ fill: blue(i), label })), { fill: NO_DATA, label: "Không có số liệu" }]
      : [{ fill: EMPTY, label: "0 ca" }, ...metric.scale!.labels.map((label, i) => ({ fill: blue(metric.scale!.palette[i]!), label }))];
  if (outside) items.push({ fill: HATCH, label: "Ngoài bộ lọc địa bàn", pattern: true });
  return items;
}

export function qualityLegend(outside: boolean): LegendItem[] {
  const items: LegendItem[] = [...QUALITY_LABELS.map((label, i) => ({ fill: ramp(i), label })), { fill: NO_DATA, label: "Không có số liệu" }];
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

/** Mười xã có giá trị lớn nhất (lớn hơn 0), giữ thứ tự xã khi bằng nhau. */
export function topUnits(values: (number | null)[], n = 10): number[] {
  return values
    .map((v, i) => [v, i] as const)
    .filter((x): x is readonly [number, number] => x[0] != null && x[0] > 0)
    .sort((a, b) => b[0] - a[0])
    .slice(0, n)
    .map(([, i]) => i);
}

/** Bấm vào xã: lọc theo các khóa xã của hồ sơ trong xã; bấm lại xã đang lọc duy nhất thì bỏ lọc xã. */
export function toggleCommune(current: string[] | undefined, keys: string[]): string[] {
  if (keys.length === 0) return current ?? [];
  const same = current !== undefined && current.length === keys.length && keys.every((k) => current.includes(k));
  return same ? [] : keys;
}
