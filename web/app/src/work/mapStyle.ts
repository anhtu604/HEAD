// Màu và thang đo của bản đồ do người dùng chọn (D11, 2.0.3): bảng màu, cách chia thang, số mức. Mỗi bản đồ có kiểu riêng:
// bản đồ dịch tễ tách chỉ số đếm ca và chỉ số tỷ lệ (thang khác nhau), bản đồ chất lượng một kiểu. Lưu theo tài khoản (prefs
// trong CSDL mã hóa, C# kiểm lại: SessionBridge, MapStyles.cs). Kiểu mặc định giữ đúng màu và thang của HEAD 1.0 (biến màu
// theo giao diện sáng, tối). Chế độ Cảnh báo dịch (PHCR) không đổi được: màu đỏ, vàng, xám mang nghĩa nghiệp vụ.
import { decimal } from "./analysis";
import { formatNumber } from "./work";

export type MapStyleKey = "epiCount" | "epiPercent" | "quality";
export const MAP_STYLE_KEYS: readonly MapStyleKey[] = ["epiCount", "epiPercent", "quality"];
export const mapStylePref = (key: MapStyleKey) => `ui.mapStyle.${key}`;

export type PaletteId = "blue" | "green" | "orange" | "purple" | "traffic";
export type ScaleMethod = "default" | "equal" | "quantile" | "custom";
export type MapStyle = { palette: PaletteId; method: ScaleMethod; levels: number; thresholds: number[] };
export type MapStyles = Record<MapStyleKey, MapStyle>;

export const MIN_LEVELS = 4;
export const MAX_LEVELS = 7;

/**
 * Bảng màu tuần tự 7 mức (theo ColorBrewer Blues, Greens, OrRd, Purples; Xanh–đỏ theo màu chất lượng của HEAD), nhạt đến
 * đậm. Mức n lấy đều trên 7 màu. Phép thử kiểm độ sáng giảm dần, hai màu kề nhau phân biệt được và màu đậm nhất đủ tương phản
 * với nền trắng.
 */
export const PALETTES: Readonly<Record<PaletteId, { label: string; colors: readonly string[] }>> = {
  blue: { label: "Xanh dương", colors: ["#eff3ff", "#c6dbef", "#9ecae1", "#6baed6", "#4292c6", "#2171b5", "#084594"] },
  green: { label: "Xanh lá", colors: ["#edf8e9", "#c7e9c0", "#a1d99b", "#74c476", "#41ab5d", "#238b45", "#005a32"] },
  orange: { label: "Cam đỏ", colors: ["#fef0d9", "#fdd49e", "#fdbb84", "#fc8d59", "#ef6548", "#d7301f", "#990000"] },
  purple: { label: "Tím", colors: ["#f2f0f7", "#dadaeb", "#bcbddc", "#9e9ac8", "#807dba", "#6a51a3", "#4a1486"] },
  traffic: { label: "Xanh – vàng – đỏ", colors: ["#f4fbef", "#ffe58a", "#fdc35c", "#fb9a45", "#ef6a3a", "#cf3324", "#8c0a0a"] },
};

/** Bảng màu chọn được của từng bản đồ; bảng đầu là mặc định. */
export const PALETTE_CHOICES: Readonly<Record<MapStyleKey, readonly PaletteId[]>> = {
  epiCount: ["blue", "green", "orange", "purple"],
  epiPercent: ["blue", "green", "orange", "purple"],
  quality: ["traffic", "orange", "purple", "blue"],
};

export const METHODS: readonly { value: ScaleMethod; label: string }[] = [
  { value: "default", label: "Mặc định" },
  { value: "equal", label: "Chia đều" },
  { value: "quantile", label: "Phân vị" },
  { value: "custom", label: "Tự nhập" },
];

export const defaultStyle = (key: MapStyleKey): MapStyle => ({ palette: PALETTE_CHOICES[key][0]!, method: "default", levels: 5, thresholds: [] });
export const defaultStyles = (): MapStyles => ({ epiCount: defaultStyle("epiCount"), epiPercent: defaultStyle("epiPercent"), quality: defaultStyle("quality") });

/** Kiểu đúng như mặc định (màu, thang của HEAD 1.0). */
export const isDefaultStyle = (key: MapStyleKey, s: MapStyle) => s.method === "default" && s.palette === PALETTE_CHOICES[key][0];

/** Khóa kiểu của một chỉ số trên bản đồ. */
export const styleKeyOf = (map: "epi" | "quality", kind: "count" | "percent"): MapStyleKey => (map === "quality" ? "quality" : kind === "count" ? "epiCount" : "epiPercent");

const isPercentKey = (key: MapStyleKey) => key !== "epiCount";

/**
 * Lỗi của một kiểu (null khi hợp lệ), cùng quy tắc với C# (MapStyles.Normalize): bảng màu của bản đồ, cách chia, số mức 4–7;
 * tự nhập thì đủ số mức − 1 ngưỡng, là số không âm (tỷ lệ không quá 100), tăng dần.
 */
export function styleError(key: MapStyleKey, s: MapStyle): string | null {
  if (!PALETTE_CHOICES[key].includes(s.palette)) return "Bảng màu không hợp lệ.";
  if (!METHODS.some((m) => m.value === s.method)) return "Cách chia thang không hợp lệ.";
  if (!Number.isInteger(s.levels) || s.levels < MIN_LEVELS || s.levels > MAX_LEVELS) return `Số mức phải từ ${MIN_LEVELS} đến ${MAX_LEVELS}.`;
  if (s.method !== "custom") return s.thresholds.length === 0 ? null : "Chỉ nhập ngưỡng khi chọn Tự nhập.";
  if (s.thresholds.length !== s.levels - 1) return `Cần đủ ${s.levels - 1} ngưỡng cho ${s.levels} mức.`;
  if (s.thresholds.some((t) => !Number.isFinite(t) || t < 0)) return "Ngưỡng phải là số không âm.";
  if (isPercentKey(key) && s.thresholds.some((t) => t > 100)) return "Ngưỡng tỷ lệ không quá 100%.";
  for (let i = 1; i < s.thresholds.length; i++) if (!(s.thresholds[i]! > s.thresholds[i - 1]!)) return "Các ngưỡng phải tăng dần.";
  return null;
}

/** Đọc kiểu đã lưu; sai hoặc chưa lưu thì mặc định. */
export function parseStyle(key: MapStyleKey, raw: unknown): MapStyle {
  if (!raw || typeof raw !== "object") return defaultStyle(key);
  const o = raw as Partial<MapStyle>;
  const s: MapStyle = {
    palette: o.palette as PaletteId,
    method: o.method as ScaleMethod,
    levels: Number(o.levels),
    thresholds: Array.isArray(o.thresholds) ? o.thresholds.map(Number) : [],
  };
  return styleError(key, s) === null ? s : defaultStyle(key);
}

/** Màu của n mức, lấy đều trên 7 màu của bảng. */
export function paletteColors(palette: PaletteId, n: number): string[] {
  const all = PALETTES[palette].colors;
  return Array.from({ length: n }, (_, i) => all[Math.round((i * (all.length - 1)) / Math.max(1, n - 1))]!);
}

/** Màu thay cho biến màu mặc định khi chỉ đổi bảng màu (giữ thang của HEAD 1.0, 5 mức). */
export function paletteFive(palette: PaletteId): string[] {
  return paletteColors(palette, 5);
}

/** Thang đã tính: các ngưỡng tăng dần (mức k khi giá trị ≥ ngưỡng thứ k), màu và nhãn của từng mức. */
export type ScaleClasses = { thresholds: number[]; colors: string[]; labels: string[] };

const unit = (v: number, percent: boolean) => (percent ? `${decimal(v, 1).replace(/,0$/, "")}%` : formatNumber(v));

/** Mức của một giá trị theo thang đã tính. */
export function classOf(v: number, c: ScaleClasses): number {
  let k = 0;
  while (k < c.thresholds.length && v >= c.thresholds[k]!) k++;
  return k;
}

/**
 * Ngưỡng theo cách chia trên các giá trị đang vẽ (trong bộ lọc, có số; chỉ số đếm ca bỏ số 0 vì 0 ca có màu riêng). Chia đều:
 * tỷ lệ chia 0–100%, đếm ca chia 0 tới giá trị lớn nhất (làm tròn lên số nguyên). Phân vị: ngưỡng tại các phân vị của giá trị.
 * Ngưỡng trùng nhau (ít giá trị khác nhau) được gộp nên có thể ít mức hơn số đã chọn.
 */
export function scaleThresholds(values: readonly number[], percent: boolean, style: MapStyle): number[] {
  const n = style.levels;
  if (style.method === "custom") return [...style.thresholds];
  let raw: number[] = [];
  if (style.method === "equal") {
    const max = percent ? 100 : Math.max(0, ...values);
    raw = Array.from({ length: n - 1 }, (_, i) => ((i + 1) * max) / n).map((t) => (percent ? Math.round(t * 10) / 10 : Math.ceil(t)));
  } else if (style.method === "quantile") {
    const sorted = [...values].sort((a, b) => a - b);
    if (sorted.length === 0) return [];
    raw = Array.from({ length: n - 1 }, (_, i) => {
      const at = ((i + 1) * sorted.length) / n;
      const v = sorted[Math.min(sorted.length - 1, Math.floor(at))]!;
      return percent ? Math.round(v * 10) / 10 : Math.ceil(v);
    });
  }
  const out: number[] = [];
  for (const t of raw) if (t > 0 && (out.length === 0 || t > out[out.length - 1]!)) out.push(t);
  return out;
}

/** Thang của một kiểu không mặc định: ngưỡng, màu, nhãn ("<t1", "t1–<t2", …, "≥tn"). */
export function scaleClasses(values: readonly number[], percent: boolean, style: MapStyle): ScaleClasses {
  const thresholds = scaleThresholds(values, percent, style);
  const k = thresholds.length + 1;
  const colors = paletteColors(style.palette, k);
  const labels = Array.from({ length: k }, (_, i) => {
    if (k === 1) return percent ? "Mọi tỷ lệ" : "Mọi số ca";
    if (i === 0) return `<${unit(thresholds[0]!, percent)}`;
    if (i === k - 1) return `≥${unit(thresholds[i - 1]!, percent)}`;
    return `${unit(thresholds[i - 1]!, percent)}–<${unit(thresholds[i]!, percent)}`;
  });
  return { thresholds, colors, labels };
}
