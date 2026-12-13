// Ảnh bản đồ gửi kèm lệnh xuất Excel biểu đồ và trình chiếu (analysis.exportCharts, analysis.exportSlides): giao diện vẽ bản đồ
// theo xã thành SVG rời (bản đồ, ô Côn Đảo, chú giải) rồi chuyển sang PNG trên canvas, như hàm ga() của HEAD 1.0. Ảnh luôn
// dùng màu của giao diện sáng để in và trình chiếu rõ, kể cả khi người dùng đang ở giao diện tối.
import { HATCH, metricFill, metricLegend, qualityFill, qualityLegend, type EpiMap, type LegendItem, type MapShapes, type QualityMap } from "./communeMap";

/** Chỉ số đang chọn của hai bản đồ (màn Tình hình dịch, Chất lượng dữ liệu); ảnh xuất vẽ đúng chỉ số này. */
export type MapChoice = { epi: string; quality: string };

export const DEFAULT_MAP_CHOICE: MapChoice = { epi: "cumulative", quality: "flag" };

/** Ảnh gửi qua cầu nối: mã chỉ số, PNG dạng base64 (không có tiền tố data:), tỷ lệ cao/rộng. */
export type MapPicture = { metric: string; png: string; ratio: number };

/** Màu của giao diện sáng (index.css, :root) cho các biến màu bản đồ; giữ đúng như index.css (có phép thử so). */
export const LIGHT_COLORS: Readonly<Record<string, string>> = {
  "--color-q1": "#e3f2fc",
  "--color-q2": "#b9dcf4",
  "--color-q3": "#7fbbe6",
  "--color-q4": "#3a8fd0",
  "--color-q5": "#005eaa",
  "--color-r1": "#e8f3ec",
  "--color-r2": "#fff1c2",
  "--color-r3": "#ffd27a",
  "--color-r4": "#f59e5b",
  "--color-r5": "#d9534f",
  "--color-map-empty": "#f3f6f9",
  "--color-map-nodata": "#e3e8ee",
  "--color-map-hatch": "#eef1f4",
  "--color-map-hatch-line": "#d5dbe2",
  "--color-ink": "#3a4a5c",
  "--color-muted": "#5c6c7f",
  // Màu của ảnh biểu đồ HMED (hmedPictures.ts).
  "--color-brand": "#005eaa",
  "--color-brand-soft": "#88c3ea",
  "--color-brand-pale": "#c0e9ff",
  "--color-ok": "#497d0c",
  "--color-warn": "#bb4d00",
  "--color-alarm": "#af4448",
  "--color-stop": "#29434e",
  "--color-rule": "rgba(0, 42, 76, 0.15)",
  "--color-s-a": "#005eaa",
  "--color-s-c": "#88c3ea",
  "--color-s-e": "#c9d3dc",
};

/** "var(--color-q3)" → "#7fbbe6"; mẫu gạch chéo → url(#h); màu đã là mã hex giữ nguyên. */
export function lightFill(fill: string): string {
  if (fill === HATCH) return "url(#h)";
  const m = /^var\((--[\w-]+)\)$/.exec(fill);
  return m ? (LIGHT_COLORS[m[1]!] ?? "#e3e8ee") : fill;
}

const escapeXml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Khung của bản đồ như MapView (viewBox 28 70 730 610); chú giải nằm dưới bản đồ, mỗi dòng cao 22.
const X0 = 28;
const Y0 = 70;
const W = 730;
const MAP_H = 610;
const ROW = 22;
const FONT = "Aptos, 'Segoe UI', Arial, sans-serif";

/** Ước lượng bề rộng chữ cỡ 12 (không đo được phông trong ảnh SVG rời). */
const textWidth = (s: string) => s.length * 6.4;

/** Xếp các ô chú giải thành dòng theo bề rộng bản đồ. */
export function legendRows(items: LegendItem[], width = W - 24): LegendItem[][] {
  const rows: LegendItem[][] = [];
  let row: LegendItem[] = [];
  let used = 0;
  for (const it of items) {
    const w = 22 + textWidth(it.label) + 18;
    if (row.length > 0 && used + w > width) {
      rows.push(row);
      row = [];
      used = 0;
    }
    row.push(it);
    used += w;
  }
  if (row.length) rows.push(row);
  return rows;
}

/** SVG rời của bản đồ: nền trắng, các xã theo màu, ô Côn Đảo, chú giải. */
export function mapSvg(shapes: MapShapes, fills: string[], legend: LegendItem[]): { svg: string; width: number; height: number } {
  const rows = legendRows(legend);
  const height = MAP_H + 12 + rows.length * ROW + 8;
  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${X0} ${Y0} ${W} ${height}">`,
    `<defs><pattern id="h" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="${LIGHT_COLORS["--color-map-hatch"]}"/><line x1="0" y1="0" x2="0" y2="6" stroke="${LIGHT_COLORS["--color-map-hatch-line"]}" stroke-width="2"/></pattern>`,
    `<pattern id="hl" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="4" height="4" fill="${LIGHT_COLORS["--color-map-hatch"]}"/><line x1="0" y1="0" x2="0" y2="4" stroke="${LIGHT_COLORS["--color-map-hatch-line"]}" stroke-width="1.5"/></pattern></defs>`,
    `<rect x="${X0}" y="${Y0}" width="${W}" height="${height}" fill="#ffffff"/>`,
  );
  if (shapes.island) {
    parts.push(
      `<rect x="590" y="535" width="160" height="140" rx="4" fill="#ffffff" stroke="#d5dde6"/>`,
      `<text x="600" y="552" font-family="${FONT}" font-size="11" font-weight="600" fill="${LIGHT_COLORS["--color-muted"]}">Côn Đảo*</text>`,
    );
  }
  parts.push(`<g stroke="#ffffff" stroke-width="0.6" stroke-linejoin="round">`);
  shapes.units.forEach((u, i) => {
    parts.push(`<path d="${u.d}" fill="${lightFill(fills[i] ?? "var(--color-map-nodata)")}" fill-rule="evenodd"/>`);
  });
  parts.push(`</g>`);
  rows.forEach((row, r) => {
    let x = X0 + 12;
    const y = Y0 + MAP_H + 12 + r * ROW;
    for (const it of row) {
      const fill = it.pattern ? "url(#hl)" : lightFill(it.fill);
      parts.push(
        `<rect x="${x}" y="${y + 3}" width="14" height="10" rx="3" fill="${fill}" stroke="#d5dde6" stroke-width="0.6"/>`,
        `<text x="${x + 20}" y="${y + 12}" font-family="${FONT}" font-size="12" fill="${LIGHT_COLORS["--color-muted"]}">${escapeXml(it.label)}</text>`,
      );
      x += 22 + textWidth(it.label) + 18;
    }
  });
  parts.push(`</svg>`);
  return { svg: parts.join(""), width: W, height };
}

/** SVG → PNG trên canvas, rộng 1800 điểm như HEAD 1.0; trả base64 và tỷ lệ cao/rộng. */
export async function svgToPng(svg: string, width: number, height: number, pixels = 1800): Promise<{ png: string; ratio: number }> {
  const h = Math.round((pixels * height) / width);
  const sized = svg.replace("<svg ", `<svg width="${pixels}" height="${h}" `);
  const img = new Image();
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(sized);
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = pixels;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Không vẽ được ảnh bản đồ.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, pixels, h);
  ctx.drawImage(img, 0, 0, pixels, h);
  const url = canvas.toDataURL("image/png");
  return { png: url.slice(url.indexOf(",") + 1), ratio: h / pixels };
}

/** Ảnh bản đồ dịch tễ theo chỉ số đã chọn; null khi không có bản đồ. */
export async function epiMapPicture(map: EpiMap | null, shapes: MapShapes | null, metricId: string): Promise<MapPicture | null> {
  const metric = map?.metrics.find((m) => m.id === metricId) ?? map?.metrics[0];
  if (!map || !shapes || !metric) return null;
  const fills = map.inFilter.map((f, i) => metricFill(metric, i, f));
  const { svg, width, height } = mapSvg(shapes, fills, metricLegend(metric, map.inFilter.some((f) => !f)));
  return { metric: metric.id, ...(await svgToPng(svg, width, height)) };
}

/** Ảnh bản đồ chất lượng theo chỉ số đã chọn (chỉ số tệp không có cột thì dùng chỉ số đầu có cột). */
export async function qualityMapPicture(map: QualityMap | null, shapes: MapShapes | null, fieldId: string): Promise<MapPicture | null> {
  const field = map?.fields.find((f) => f.id === fieldId && f.available) ?? map?.fields.find((f) => f.available);
  if (!map || !shapes || !field) return null;
  const fills = map.inFilter.map((f, i) => qualityFill(field, i, f));
  const { svg, width, height } = mapSvg(shapes, fills, qualityLegend(map.inFilter.some((f) => !f)));
  return { metric: field.id, ...(await svgToPng(svg, width, height)) };
}
