// Ảnh bản đồ gửi kèm lệnh xuất Excel biểu đồ và trình chiếu (analysis.exportCharts, analysis.exportSlides): giao diện vẽ bản đồ
// theo xã thành SVG rời (bản đồ, khung riêng của đảo xa, tên quần đảo, chú giải) rồi chuyển sang PNG trên canvas, như hàm ga()
// của HEAD 1.0; cách vẽ như bản đồ trên màn (mapStrokes, concept BanDoToanQuoc). Ảnh luôn dùng màu của giao diện sáng để in
// và trình chiếu rõ, kể cả khi người dùng đang ở giao diện tối.
import {
  DEFAULT_MAP_LAYER,
  epiLayer,
  HATCH,
  PHCR_METRIC_ID,
  mapPaint,
  mapStrokes,
  metricFill,
  metricLegend,
  phcrFill,
  phcrLegend,
  qualityFill,
  qualityLayer,
  qualityLegend,
  unitFills,
  unitProvinces,
  type EpiMap,
  type LegendItem,
  type MapLayer,
  type MapShapes,
  type QualityMap,
} from "./communeMap";
import { styleKeyOf, type MapStyles } from "./mapStyle";

/**
 * Chỉ số đang chọn của hai bản đồ (màn Tình hình dịch, Chất lượng dữ liệu), lớp của bản đồ nhiều tỉnh và tầng đang xem (D10,
 * tuyến Trung ương, Viện); ảnh xuất vẽ đúng như vậy.
 */
export type MapChoice = { epi: string; quality: string; layer: MapLayer; path?: string | undefined; styles?: MapStyles | undefined };

export const DEFAULT_MAP_CHOICE: MapChoice = { epi: "cumulative", quality: "flag", layer: DEFAULT_MAP_LAYER };

/**
 * Ảnh gửi qua cầu nối: mã chỉ số, PNG dạng base64 (không có tiền tố data:), tỷ lệ cao/rộng. Thêm từ 2.0.3 (D10): lớp đang vẽ
 * (bảng của trang Excel theo tỉnh khi ở lớp tỉnh) và tầng đang xem ("Toàn quốc › Tỉnh X", chỉ ở tuyến Trung ương, Viện).
 */
export type MapPicture = { metric: string; png: string; ratio: number; layer?: MapLayer; path?: string };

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
  "--color-map-alert-red": "#c62828",
  "--color-map-alert-yellow": "#e6a100",
  "--color-map-alert-ok": "#e8f3ec",
  "--color-map-alert-nobase": "#dfe5ec",
  "--color-map-empty": "#f3f6f9",
  "--color-map-nodata": "#e3e8ee",
  "--color-map-hatch": "#eef1f4",
  "--color-map-hatch-line": "#d5dbe2",
  "--color-map-border": "#8da3b8",
  "--color-map-label": "#2f6694",
  "--color-surface": "#ffffff",
  "--color-canvas": "#edf9ff",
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
  "--color-divider": "rgba(0, 42, 76, 0.07)",
  "--color-surface-2": "rgba(0, 94, 170, 0.07)",
  "--color-s-a": "#005eaa",
  "--color-s-b": "#bb4d00",
  "--color-s-c": "#88c3ea",
  "--color-s-d": "#29434e",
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

/**
 * Nét trên ảnh dày gấp K lần nét trên màn: ảnh rộng 1800 điểm, bản đồ trên màn thường rộng 650–750 điểm. Nét không co giãn
 * (vector-effect) nên độ dày tính theo điểm của ảnh.
 */
const K = 2.5;

/** SVG rời của bản đồ: nền trắng, các xã theo màu, ranh tỉnh, khung riêng của đảo xa, tên quần đảo, chú giải; lớp tỉnh không có lưới xã. */
export function mapSvg(
  shapes: MapShapes,
  fills: string[],
  legend: LegendItem[],
  grid = true,
  path?: string,
): { svg: string; width: number; height: number } {
  const rows = legendRows(legend);
  // Tầng đang xem (D10) là một dòng chữ trên chú giải.
  const top = path ? ROW : 0;
  const height = MAP_H + 12 + top + rows.length * ROW + 8;
  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${X0} ${Y0} ${W} ${height}">`,
    `<defs><pattern id="h" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="${LIGHT_COLORS["--color-map-hatch"]}"/><line x1="0" y1="0" x2="0" y2="6" stroke="${LIGHT_COLORS["--color-map-hatch-line"]}" stroke-width="2"/></pattern>`,
    `<pattern id="hl" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="4" height="4" fill="${LIGHT_COLORS["--color-map-hatch"]}"/><line x1="0" y1="0" x2="0" y2="4" stroke="${LIGHT_COLORS["--color-map-hatch-line"]}" stroke-width="1.5"/></pattern></defs>`,
    `<rect x="${X0}" y="${Y0}" width="${W}" height="${height}" fill="#ffffff"/>`,
  );
  const label = `font-family="${FONT}" font-style="italic" font-weight="700" fill="${LIGHT_COLORS["--color-map-label"]}"`;
  for (const b of shapes.insets) {
    parts.push(
      `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="8" fill="${LIGHT_COLORS["--color-canvas"]}" stroke="#d5dde6"/>`,
      `<text x="${b.x + 10}" y="${b.y + 18}" font-size="12" ${label}>${escapeXml(b.title)}*</text>`,
    );
  }
  parts.push(`<g stroke-linejoin="round">`);
  for (const p of mapStrokes(shapes, (i) => fills[i] ?? "var(--color-map-nodata)", K, grid)) {
    const opacity = p.opacity === 1 ? "" : ` stroke-opacity="${p.opacity}"`;
    parts.push(
      `<path d="${p.d}" fill="${p.fill === "none" ? "none" : lightFill(p.fill)}" fill-rule="evenodd" stroke="${lightFill(p.stroke)}" stroke-width="${+p.width.toFixed(2)}"${opacity} vector-effect="non-scaling-stroke"/>`,
    );
  }
  parts.push(`</g>`);
  for (const l of shapes.labels) {
    parts.push(
      l.kind === "sea"
        ? `<text x="${l.x}" y="${l.y}" text-anchor="middle" font-size="14" letter-spacing="3" opacity="0.5" ${label}>${escapeXml(l.text)}</text>`
        : `<text x="${l.x}" y="${l.y}" text-anchor="middle" font-size="13" ${label}>${escapeXml(l.text)}` +
            (l.sub ? `<tspan x="${l.x}" dy="13" font-size="10.5" opacity="0.8">${escapeXml(l.sub)}</tspan>` : "") +
            `</text>`,
    );
  }
  if (path) {
    parts.push(
      `<text x="${X0 + 12}" y="${Y0 + MAP_H + 12 + 12}" font-family="${FONT}" font-size="12" font-weight="700" fill="${LIGHT_COLORS["--color-ink"]}">${escapeXml(path)}</text>`,
    );
  }
  rows.forEach((row, r) => {
    let x = X0 + 12;
    const y = Y0 + MAP_H + 12 + top + r * ROW;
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

/** Ảnh bản đồ dịch tễ theo chỉ số và lớp đã chọn (hoặc chế độ Cảnh báo dịch PHCR theo xã); null khi không có bản đồ. */
export async function epiMapPicture(
  map: EpiMap | null,
  shapes: MapShapes | null,
  metricId: string,
  layer: MapLayer = "commune",
  path?: string,
  styles?: MapStyles,
): Promise<MapPicture | null> {
  if (!map || !shapes) return null;
  const extra = path ? { path } : {};
  if (metricId === PHCR_METRIC_ID && map.phcr) {
    const fills = map.inFilter.map((f, i) => phcrFill(map.phcr!, i, f));
    const { svg, width, height } = mapSvg(shapes, fills, phcrLegend(map.phcr, map.inFilter), true, path);
    return { metric: PHCR_METRIC_ID, ...(await svgToPng(svg, width, height)), layer: "commune", ...extra };
  }
  const { prov, metric, inFilter } = epiLayer(map, metricId, layer);
  if (!metric) return null;
  const groups = prov ? unitProvinces(shapes, prov.provinces) : null;
  const key = styleKeyOf("epi", metric.kind);
  const paint = mapPaint(key, styles?.[key], metric.values, inFilter, metric.kind === "percent");
  const fills = unitFills(shapes, groups, (i) => metricFill(metric, i, inFilter[i] ?? false, paint));
  const { svg, width, height } = mapSvg(shapes, fills, metricLegend(metric, inFilter.some((f) => !f), paint), !groups, path);
  return { metric: metric.id, ...(await svgToPng(svg, width, height)), layer: prov ? "province" : "commune", ...extra };
}

/** Ảnh bản đồ chất lượng theo chỉ số và lớp đã chọn (chỉ số tệp không có cột thì dùng chỉ số đầu có cột). */
export async function qualityMapPicture(
  map: QualityMap | null,
  shapes: MapShapes | null,
  fieldId: string,
  layer: MapLayer = "commune",
  path?: string,
  styles?: MapStyles,
): Promise<MapPicture | null> {
  if (!map || !shapes) return null;
  const { prov, field, inFilter } = qualityLayer(map, fieldId, layer, true);
  if (!field) return null;
  const groups = prov ? unitProvinces(shapes, prov.provinces) : null;
  const paint = mapPaint("quality", styles?.quality, field.values, inFilter, true);
  const fills = unitFills(shapes, groups, (i) => qualityFill(field, i, inFilter[i] ?? false, paint));
  const { svg, width, height } = mapSvg(shapes, fills, qualityLegend(inFilter.some((f) => !f), paint), !groups, path);
  return { metric: field.id, ...(await svgToPng(svg, width, height)), layer: prov ? "province" : "commune", ...(path ? { path } : {}) };
}
