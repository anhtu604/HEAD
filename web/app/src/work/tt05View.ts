// Kết quả của tt05.view, tt05.compare, tt05.annual (C#: Tt05Dashboard). Giao diện chỉ trình bày, không tính lại số nào.
import { LIGHT_COLORS, svgToPng } from "./mapPicture";

export type Unit = "Count" | "Percent" | "Ratio";
export type Figure = {
  unit: Unit; value?: number; num?: number; den?: number; small: boolean; over?: string; wrong: boolean;
  /** Số ước tính nhập tay: ngày nhập và nguồn, hoặc số tỉnh dùng số nhập tay. */
  typed?: string;
  reason?: string; period?: string; used: number; total: number; notes: string[];
};
/** Phát hiện "Cần sửa" gắn với một số. */
export type Flag = { file: number; code: string; sheet: string; period: string; unit: string; count: number };
export type Delta = { change?: number; text: string; reason?: string };
export type CardData = { id: string; label: string; unit: Unit; basis: string; figure: Figure; previous?: Delta; lastYear: Delta; flag?: Flag };
export type Line = { label: string; color: "a" | "b" | "c" | "d"; points: Figure[]; rate: boolean };
export type Chart = {
  id: string; title: string; sub: string; kind: "columns" | "line" | "bars"; unit: Unit; x: string[]; lines: Line[];
  target?: number; metrics: string[]; note?: string;
  /** Biểu đồ nhập tay được số ước tính: có chữ là đang thiếu số, rỗng là đã đủ. */
  estimates?: string;
};
export type TableRow = { label: string; cells: Figure[]; flags: (Flag | null)[]; total: boolean; sub: boolean };
export type Table = { id: string; title: string; head: string[]; rows: TableRow[]; note?: string };
export type Topic = { id: string; name: string; charts: Chart[]; tables: Table[]; notices: string[]; comment: string };
export type Goal = { name: string; label: string; figure: Figure; target: number; notes: string[] };
export type Explain = { name: string; about: string; formula: string; source: string; example: string; note: string };
export type Query = { year?: number; period?: string; province?: string; facility?: string; institute?: string };
export type Level = "facility" | "province" | "institute";
export type MetricOption = { id: string; label: string; topic: string; yearOnly: boolean; provinceOnly: boolean };
export type View = {
  periodLabel: string; single: boolean; area: string; empty: boolean; warnings: { title: string; detail: string }[]; notes: string[];
  cards: CardData[]; trends: Chart[]; cascade: Goal[]; topics: Topic[]; explain: Record<string, Explain>; source: string;
  query: Required<Query>;
  options: {
    years: number[]; whole: string; provinces: string[]; institutes: { id: string; name: string }[]; facilities: string[];
    levels: Level[]; metrics: MetricOption[];
  };
};
export type CompareRow = { name: string; figure: Figure; delta: Delta; flag?: Flag };
export type Ranking = {
  metric: string; label: string; unit: Unit; periodLabel: string; against: string; target?: number;
  rows: CompareRow[]; small: CompareRow[]; missing: CompareRow[]; total: CompareRow; notes: string[]; explain: Explain; source: string;
  lacksEstimates?: boolean;
};
export type AnnualFile = {
  id: number; fileName: string; years: number[];
  sheets: { number: number; name: string; status: "ok" | "missing" | "mismatch"; problems: string[] }[];
  differences: { table: number; year: number; province: string; cell: string; label: string; written: number; computed: number }[];
};

export const PERIODS = [["1", "Quý 1"], ["2", "Quý 2"], ["3", "Quý 3"], ["4", "Quý 4"], ["6", "6 tháng"], ["9", "9 tháng"], ["12", "Cả năm"]] as const;
export const LEVELS: Record<Level, string> = { facility: "Cơ sở", province: "Tỉnh", institute: "Viện" };

export const NO_VALUE = "Chưa có số";
const digits = (v: number, n: number) => v.toLocaleString("vi-VN", { minimumFractionDigits: n, maximumFractionDigits: n });
export const show = (v: number | undefined, unit: Unit) =>
  v === undefined ? NO_VALUE : unit === "Percent" ? digits(100 * v, 1) + "%" : digits(v, unit === "Ratio" ? 1 : 0);

/**
 * Tỷ lệ một chữ số thập phân, đúng nửa thì ra xa số 0, tính bằng số nguyên từ tử số và mẫu số (QĐ-T68, cùng quy tắc với Tt05Round ở C#).
 * Nhân 100 sau khi chia làm 23/80 thành 28,7%.
 */
export function share(num: number, den: number, scale: number): string {
  const top = BigInt(num) * BigInt(scale) * 20n, down = BigInt(den);
  const tenths = ((top < 0n ? -top : top) + down) / (down * 2n);
  return `${top < 0n && tenths > 0n ? "-" : ""}${(tenths / 10n).toLocaleString("vi-VN")},${tenths % 10n}`;
}

/** Số của một ô hay một điểm trên biểu đồ. */
export function shown(f: Figure): string {
  if (f.value === undefined || f.unit === "Count" || !Number.isSafeInteger(f.num) || !Number.isSafeInteger(f.den) || f.den! <= 0) return show(f.value, f.unit);
  return f.unit === "Percent" ? share(f.num!, f.den!, 100) + "%" : share(f.num!, f.den!, 1);
}

/** "36 / 40"; rỗng khi số không phải tỷ lệ. */
export const parts = (f: Figure) => (f.unit !== "Count" && f.num !== undefined && f.den !== undefined ? `${show(f.num, "Count")} / ${show(f.den, "Count")}` : "");

/** Vạch chia trục số lượng: 3–6 vạch, bước tròn, không lẻ dưới 1. */
export function ticks(max: number): number[] {
  const raw = Math.max(1, max) / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, [1, 2, 2.5, 5, 10].map((k) => k * power).find((s) => s >= raw && (power > 1 || s !== 2.5)) ?? 10 * power);
  const list = [0];
  while (list.at(-1)! < max || list.length < 2) list.push(list.at(-1)! + step);
  return list;
}

const escapeXml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Bẻ dòng theo số ký tự ước lượng (SVG không tự xuống dòng). */
export function wrap(text: string, max: number): string[] {
  const lines = [""];
  for (const word of text.split(" ")) {
    const last = lines.at(-1)!;
    if (last && last.length + word.length + 1 > max) lines.push(word);
    else lines[lines.length - 1] = last ? last + " " + word : word;
  }
  return lines;
}

export type PictureText = { title: string; sub: string; legend: { label: string; color: string }[]; foot: string[] };

/** SVG rời của biểu đồ đang hiện, thêm tên, chú giải, nguồn và luôn dùng màu sáng để dán vào văn bản. */
export function chartSvg(plot: string, width: number, height: number, text: PictureText): { svg: string; width: number; height: number } {
  const per = Math.floor(width / 6.6);
  const out: string[] = [];
  let y = 0;
  const line = (s: string, size: number, color: string, bold = false) => {
    y += size + 7;
    out.push(`<text x="16" y="${y}" font-size="${size}"${bold ? ' font-weight="700"' : ""} fill="${LIGHT_COLORS[color]}">${escapeXml(s)}</text>`);
  };
  y = 8;
  line(text.title, 17, "--color-ink", true);
  for (const s of wrap(text.sub, per)) if (s) line(s, 12, "--color-muted");
  if (text.legend.length > 1) {
    y += 22;
    let x = 16;
    for (const item of text.legend) {
      const w = 34 + item.label.length * 6.6;
      if (x > 16 && x + w > width + 16) (x = 16), (y += 19);
      out.push(`<rect x="${x}" y="${y - 10}" width="12" height="12" rx="3" fill="${LIGHT_COLORS[`--color-s-${item.color}`]}"/><text x="${x + 17}" y="${y}" font-size="12" fill="${LIGHT_COLORS["--color-ink"]}">${escapeXml(item.label)}</text>`);
      x += w;
    }
  }
  const top = y + 8;
  y = top + height;
  for (const s of text.foot.flatMap((f) => wrap(f, per))) line(s, 11, "--color-muted");
  const inner = plot.replace(/var\((--[\w-]+)\)/g, (_, name: string) => LIGHT_COLORS[name] ?? "#3a4a5c");
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width + 32} ${y + 14}" font-family="Aptos, 'Segoe UI', Arial, sans-serif"><rect width="100%" height="100%" fill="#ffffff"/>${out.join("")}<g transform="translate(16 ${top})">${inner}</g></svg>`,
    width: width + 32,
    height: y + 14,
  };
}

export async function chartPicture(svg: SVGSVGElement, text: PictureText): Promise<string> {
  const box = svg.viewBox.baseVal;
  const made = chartSvg(svg.innerHTML, box.width, box.height, text);
  return (await svgToPng(made.svg, made.width, made.height)).png;
}
