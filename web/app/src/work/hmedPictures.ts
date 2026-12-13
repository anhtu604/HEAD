// Ảnh biểu đồ gửi kèm hai lệnh xuất của màn Phân tích HMED (hmed.exportExcel, hmed.exportSlides): HEAD 1.0 chụp các biểu
// đồ Chart.js đang hiện (captureChartPng, captureMapPng); HEAD 2.0 vẽ lại từng biểu đồ từ báo cáo thành SVG rời, màu của giao
// diện sáng (in và trình chiếu rõ, kể cả khi người dùng đang ở giao diện tối), rồi chuyển sang PNG trên canvas. Khóa ảnh như
// chartKeys của HEAD 1.0; C# đặt ảnh vào trang Excel và slide tương ứng.
import { EMPTY, type LegendItem, type MapShapes } from "./communeMap";
import { HMED_STATUSES, hmedMapClass, pct, type HmedMap, type HmedReport } from "./hmed";
import { LIGHT_COLORS, lightFill, mapSvg, svgToPng } from "./mapPicture";
import { formatNumber } from "./work";

export type HmedChartKey = "trend" | "status" | "facility" | "pyramid" | "risk" | "retention" | "overdue" | "vl" | "tb" | "ltbi" | "province" | "map";

/** Ảnh gửi qua cầu nối: PNG dạng base64 (không có tiền tố data:), tỷ lệ cao/rộng. */
export type HmedPicture = { png: string; ratio: number };

export type Svg = { svg: string; width: number; height: number };

const W = 760;
const FONT = "Aptos, 'Segoe UI', Arial, sans-serif";
const INK = LIGHT_COLORS["--color-ink"]!;
const MUTED = LIGHT_COLORS["--color-muted"]!;
const GRID = "#e3e8ee";
const BRAND = LIGHT_COLORS["--color-brand"]!;
const BLUES = ["--color-q1", "--color-q2", "--color-q3", "--color-q4", "--color-q5"].map((v) => LIGHT_COLORS[v]!);

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Ước lượng bề rộng chữ (không đo được phông trong ảnh SVG rời). */
const textWidth = (s: string, size = 12) => s.length * size * 0.53;

function clip(s: string, max: number): string {
  return s.length <= max ? s : s.slice(0, max - 1).trimEnd() + "…";
}

type TextOpts = { size?: number; anchor?: "start" | "middle" | "end"; weight?: number; fill?: string };

function text(x: number, y: number, s: string, o: TextOpts = {}): string {
  return `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${o.size ?? 12}"${o.anchor && o.anchor !== "start" ? ` text-anchor="${o.anchor}"` : ""}${o.weight ? ` font-weight="${o.weight}"` : ""} fill="${o.fill ?? INK}">${esc(s)}</text>`;
}

function frame(height: number, body: string[]): Svg {
  const h = Math.ceil(height);
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${h}"><rect width="${W}" height="${h}" fill="#ffffff"/>${body.join("")}</svg>`,
    width: W,
    height: h,
  };
}

/** Chú giải một hoặc nhiều dòng từ (x, y); trả chiều cao đã dùng. */
function legend(items: { color: string; label: string; line?: boolean }[], y: number, out: string[], x0 = 24): number {
  let x = x0;
  let row = 0;
  for (const it of items) {
    const w = 20 + textWidth(it.label) + 18;
    if (x > x0 && x + w > W - 16) {
      x = x0;
      row++;
    }
    const top = y + row * 22;
    out.push(
      it.line
        ? `<line x1="${x}" y1="${top + 8}" x2="${x + 14}" y2="${top + 8}" stroke="${it.color}" stroke-width="2.5"/><circle cx="${x + 7}" cy="${top + 8}" r="3" fill="${it.color}"/>`
        : `<rect x="${x}" y="${top + 3}" width="14" height="10" rx="3" fill="${it.color}"/>`,
      text(x + 20, top + 12, it.label, { fill: MUTED }),
    );
    x += w;
  }
  return items.length ? (row + 1) * 22 : 0;
}

/** Thang trục: mốc tròn (1, 2, 2,5, 5 × 10^k) để có khoảng 4 vạch. */
export function niceMax(max: number, ticks = 4): { top: number; step: number } {
  if (!(max > 0)) return { top: ticks, step: 1 };
  const raw = max / ticks;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const nice = step < 1 ? 1 : step;
  return { top: Math.ceil(max / nice) * nice, step: nice };
}

type Segment = { value: number; color: string };
type BarRow = { label: string; segments: Segment[]; note?: string };

/** Thanh ngang (một hoặc nhiều đoạn chồng), số ở cuối thanh. */
function horizontalBars(rows: BarRow[], items: { color: string; label: string }[] = []): Svg {
  const out: string[] = [];
  const labelW = 230;
  const x0 = 24 + labelW;
  const right = W - 24 - 110;
  const rowH = 26;
  let y = 16;
  const totals = rows.map((r) => r.segments.reduce((a, s) => a + s.value, 0));
  const max = Math.max(1, ...totals);
  rows.forEach((r, i) => {
    out.push(text(x0 - 10, y + 17, clip(r.label, 38), { anchor: "end" }));
    let x = x0;
    for (const s of r.segments) {
      if (s.value <= 0) continue;
      const w = ((right - x0) * s.value) / max;
      out.push(`<rect x="${x.toFixed(2)}" y="${y + 5}" width="${Math.max(0.5, w).toFixed(2)}" height="${rowH - 10}" fill="${s.color}"/>`);
      x += w;
    }
    out.push(text(x + 8, y + 17, r.note ?? formatNumber(totals[i]!), { fill: MUTED }));
    y += rowH;
  });
  out.push(`<line x1="${x0}" y1="12" x2="${x0}" y2="${y + 4}" stroke="${GRID}"/>`);
  y += 14;
  y += legend(items, y, out);
  return frame(y + 8, out);
}

type Series = { name: string; color: string; values: (number | null)[] };

/** Cột đứng theo nhóm, có thể kèm một đường; <c>percent</c> là trục 0–100%. */
function columns(categories: string[], series: Series[], line: Series | null, percent = false): Svg {
  const out: string[] = [];
  const left = 64;
  const right = W - 20;
  const top = 20;
  const plotH = 300;
  const bottom = top + plotH;
  const values = [...series, ...(line ? [line] : [])].flatMap((s) => s.values).filter((v): v is number => v != null);
  const { top: maxV, step } = percent ? { top: 100, step: 25 } : niceMax(Math.max(0, ...values));
  const yOf = (v: number) => bottom - (plotH * v) / maxV;
  for (let v = 0; v <= maxV + 1e-9; v += step) {
    const y = yOf(v);
    out.push(`<line x1="${left}" y1="${y.toFixed(2)}" x2="${right}" y2="${y.toFixed(2)}" stroke="${GRID}"/>`);
    out.push(text(left - 8, y + 4, percent ? `${formatNumber(v)}%` : formatNumber(v), { anchor: "end", size: 11, fill: MUTED }));
  }
  const n = Math.max(1, categories.length);
  const slot = (right - left) / n;
  const groupW = slot * 0.72;
  const barW = groupW / Math.max(1, series.length);
  const every = Math.max(1, Math.ceil(n / 14));
  categories.forEach((c, i) => {
    const x = left + slot * i + (slot - groupW) / 2;
    series.forEach((s, k) => {
      const v = s.values[i];
      if (v == null || v <= 0) return;
      const y = yOf(v);
      out.push(`<rect x="${(x + barW * k).toFixed(2)}" y="${y.toFixed(2)}" width="${Math.max(0.5, barW - 1).toFixed(2)}" height="${(bottom - y).toFixed(2)}" fill="${s.color}"/>`);
    });
    // Nhãn thưa dần khi nhiều cột, giữ nhãn cuối.
    if ((n - 1 - i) % every === 0) out.push(text(left + slot * i + slot / 2, bottom + 18, c, { anchor: "middle", size: 11, fill: MUTED }));
  });
  if (line) {
    const pts = line.values
      .map((v, i) => (v == null ? null : `${(left + slot * i + slot / 2).toFixed(2)},${yOf(v).toFixed(2)}`))
      .filter((p): p is string => p !== null);
    if (pts.length > 1) out.push(`<polyline points="${pts.join(" ")}" fill="none" stroke="${line.color}" stroke-width="2.5" stroke-linejoin="round"/>`);
    for (const p of pts) {
      const [cx, cy] = p.split(",");
      out.push(`<circle cx="${cx}" cy="${cy}" r="3" fill="${line.color}"/>`);
    }
  }
  out.push(`<line x1="${left}" y1="${bottom}" x2="${right}" y2="${bottom}" stroke="${MUTED}" stroke-width="0.8"/>`);
  let y = bottom + 34;
  y += legend([...series.map((s) => ({ color: s.color, label: s.name })), ...(line ? [{ color: line.color, label: line.name, line: true }] : [])], y, out, left);
  return frame(y + 8, out);
}

const STATUS_COLORS = HMED_STATUSES.map((s) => lightFill(s.color));

/** Xu hướng bắt đầu ARV: cột bệnh nhân mới, đường mọi loại bệnh nhân; theo quý (20 quý gần nhất) hoặc theo năm. */
export function trendSvg(r: HmedReport, mode: "quarter" | "year"): Svg {
  const rows =
    mode === "year"
      ? r.trend.byYear.map((y) => ({ label: y.label, bar: y.newCount, line: y.allCount }))
      : r.trend.byQuarter.slice(-20).map((q) => ({ label: q.key.replace(/^\d{2}(\d{2})-Q(\d)$/, "Q$2/$1"), bar: q.newCount, line: q.allCount }));
  return columns(
    rows.map((x) => x.label),
    [{ name: "BN mới bắt đầu ARV", color: BRAND, values: rows.map((x) => x.bar) }],
    { name: "Tất cả loại BN bắt đầu ARV", color: LIGHT_COLORS["--color-warn"]!, values: rows.map((x) => x.line) },
  );
}

/** Cơ cấu trạng thái: vành khuyên và chú giải có số, tỷ lệ. */
export function statusSvg(r: HmedReport): Svg {
  const out: string[] = [];
  const total = r.kpi.total;
  const cx = 170;
  const rows = HMED_STATUSES.map((s, i) => ({ label: s.label, value: r.status6[s.label] ?? 0, color: STATUS_COLORS[i]! }));
  const height = Math.max(300, 40 + rows.length * 28);
  const cy = height / 2;
  const radius = 100;
  const c = 2 * Math.PI * radius;
  let offset = 0;
  out.push(`<circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="${GRID}" stroke-width="52"/>`);
  for (const s of rows) {
    if (s.value <= 0 || total <= 0) continue;
    const len = (c * s.value) / total;
    out.push(
      `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="${s.color}" stroke-width="52" stroke-dasharray="${len.toFixed(3)} ${(c - len).toFixed(3)}" stroke-dashoffset="${(-offset).toFixed(3)}" transform="rotate(-90 ${cx} ${cy})"/>`,
    );
    offset += len;
  }
  out.push(text(cx, cy - 2, formatNumber(total), { anchor: "middle", size: 26, weight: 300 }));
  out.push(text(cx, cy + 20, "bệnh nhân", { anchor: "middle", size: 12, fill: MUTED }));
  let y = cy - (rows.length * 28) / 2;
  for (const s of rows) {
    out.push(`<rect x="340" y="${y + 4}" width="14" height="10" rx="3" fill="${s.color}"/>`);
    out.push(text(362, y + 13, s.label));
    out.push(text(W - 90, y + 13, formatNumber(s.value), { anchor: "end", weight: 600 }));
    out.push(text(W - 24, y + 13, pct(s.value, total), { anchor: "end", fill: MUTED }));
    y += 28;
  }
  return frame(height, out);
}

/** Trạng thái theo cơ sở: 15 cơ sở nhiều bệnh nhân nhất và "Cơ sở khác", thanh chồng theo trạng thái. */
export function facilitySvg(r: HmedReport): Svg {
  const top = r.byFacility.slice(0, 15);
  const rest = r.byFacility.slice(15);
  const rows = top.map((f) => ({ label: f.facility, statuses: f.statuses }));
  if (rest.length) {
    const sum: Record<string, number> = {};
    for (const f of rest) for (const [k, v] of Object.entries(f.statuses)) sum[k] = (sum[k] ?? 0) + v;
    rows.push({ label: `Cơ sở khác (${formatNumber(rest.length)})`, statuses: sum });
  }
  const used = HMED_STATUSES.map((s, i) => ({ ...s, color: STATUS_COLORS[i]! })).filter((s) => rows.some((x) => (x.statuses[s.label] ?? 0) > 0));
  return horizontalBars(
    rows.map((x) => ({ label: x.label, segments: HMED_STATUSES.map((s, i) => ({ value: x.statuses[s.label] ?? 0, color: STATUS_COLORS[i]! })) })),
    used.map((s) => ({ color: s.color, label: s.label })),
  );
}

/** Tháp tuổi bệnh nhân đang quản lý: Nam bên trái, Nữ bên phải. */
export function pyramidSvg(r: HmedReport): Svg {
  const out: string[] = [];
  const p = r.pyramid;
  const male = LIGHT_COLORS["--color-s-a"]!;
  const female = LIGHT_COLORS["--color-s-c"]!;
  const mid = W / 2;
  const half = mid - 120;
  const max = Math.max(1, ...p.male, ...p.female);
  const rowH = 34;
  let y = 16;
  // Nhóm tuổi cao ở trên như tháp dân số.
  for (let i = p.bands.length - 1; i >= 0; i--) {
    const m = p.male[i] ?? 0;
    const f = p.female[i] ?? 0;
    const wm = (half * m) / max;
    const wf = (half * f) / max;
    out.push(`<rect x="${(mid - 36 - wm).toFixed(2)}" y="${y + 5}" width="${wm.toFixed(2)}" height="${rowH - 10}" fill="${male}"/>`);
    out.push(`<rect x="${mid + 36}" y="${y + 5}" width="${wf.toFixed(2)}" height="${rowH - 10}" fill="${female}"/>`);
    out.push(text(mid, y + 21, p.bands[i]!, { anchor: "middle", weight: 600 }));
    out.push(text(mid - 42 - wm, y + 21, formatNumber(m), { anchor: "end", fill: MUTED }));
    out.push(text(mid + 42 + wf, y + 21, formatNumber(f), { fill: MUTED }));
    y += rowH;
  }
  y += 14;
  const sum = (a: number[]) => a.reduce((x, v) => x + v, 0);
  y += legend(
    [
      { color: male, label: `Nam ${formatNumber(sum(p.male))}` },
      { color: female, label: `Nữ ${formatNumber(sum(p.female))}` },
    ],
    y,
    out,
  );
  return frame(y + 8, out);
}

/** Nhóm đối tượng: số lượt hồ sơ và tỷ lệ trên tổng bệnh nhân. */
export function riskSvg(r: HmedReport): Svg {
  const unknown = LIGHT_COLORS["--color-s-e"]!;
  return horizontalBars(
    r.risk.map((x) => ({
      label: x.label,
      segments: [{ value: x.count, color: x.label === "Không rõ" ? unknown : BRAND }],
      note: `${formatNumber(x.count)} (${pct(x.count, r.kpi.total)})`,
    })),
  );
}

/** Giữ chân 6, 12, 24 tháng theo năm bắt đầu ARV (tỷ lệ %), cột cuối là tổng cộng. */
export function retentionSvg(r: HmedReport): Svg {
  const rows = [...r.retention.byCohort.map((c) => ({ label: c.cohort, set: c })), { label: "Tổng", set: r.retention.overall }];
  const val = (x: { rate: number | null }) => (x.rate == null ? null : Math.round(x.rate * 1000) / 10);
  return columns(
    rows.map((x) => x.label),
    [
      { name: "Giữ chân 6 tháng", color: BLUES[4]!, values: rows.map((x) => val(x.set.m6)) },
      { name: "Giữ chân 12 tháng", color: BLUES[3]!, values: rows.map((x) => val(x.set.m12)) },
      { name: "Giữ chân 24 tháng", color: BLUES[2]!, values: rows.map((x) => val(x.set.m24)) },
    ],
    null,
    true,
  );
}

/** Quá hạn tái khám theo khoảng ngày. */
export function overdueSvg(r: HmedReport): Svg {
  const o = r.overdue;
  return horizontalBars([
    { label: "Quá hạn ≤ 30 ngày", segments: [{ value: o.le30, color: LIGHT_COLORS["--color-r3"]! }] },
    { label: "Quá hạn 31 – 90 ngày", segments: [{ value: o.d31_90, color: LIGHT_COLORS["--color-r4"]! }] },
    { label: "Quá hạn > 90 ngày", segments: [{ value: o.gt90, color: LIGHT_COLORS["--color-r5"]! }] },
    { label: "Đúng hẹn / chưa đến hạn", segments: [{ value: o.onTime, color: LIGHT_COLORS["--color-ok"]! }] },
    { label: "Thiếu ngày hẹn", segments: [{ value: o.noAppt, color: LIGHT_COLORS["--color-s-e"]! }] },
  ]);
}

/** Tải lượng vi rút theo năm: có xét nghiệm, ức chế, không phát hiện. */
export function vlSvg(r: HmedReport): Svg {
  const rows = r.vlByYear;
  return columns(
    rows.map((v) => v.year),
    [
      { name: "Có XN TLVR", color: BRAND, values: rows.map((v) => v.tested) },
      { name: "Ức chế (<1.000)", color: BLUES[2]!, values: rows.map((v) => v.suppressed) },
      { name: "Không phát hiện", color: LIGHT_COLORS["--color-ok"]!, values: rows.map((v) => v.undetected) },
    ],
    null,
  );
}

/** Sàng lọc và điều trị lao trên bệnh nhân có đợt điều trị. */
export function tbSvg(r: HmedReport): Svg {
  const t = r.tb;
  return horizontalBars([
    { label: "BN có đợt điều trị", segments: [{ value: t.withEpisode, color: BRAND }] },
    { label: "Được sàng lọc lao", segments: [{ value: t.screened, color: BLUES[3]! }], note: `${formatNumber(t.screened)} (${pct(t.screened, t.withEpisode)})` },
    { label: "Điều trị lao", segments: [{ value: t.treated, color: LIGHT_COLORS["--color-warn"]! }], note: `${formatNumber(t.treated)} (${pct(t.treated, t.withEpisode)})` },
  ]);
}

/** Lao tiềm ẩn: bệnh nhân đang quản lý chưa mắc lao, được sàng lọc, điều trị, hoàn thành. */
export function ltbiSvg(r: HmedReport): Svg {
  const l = r.ltbi;
  return horizontalBars([
    { label: "BN đang quản lý chưa mắc lao", segments: [{ value: l.eligible, color: BRAND }] },
    { label: "Được sàng lọc", segments: [{ value: l.screened, color: BLUES[3]! }] },
    { label: "Được điều trị lao tiềm ẩn", segments: [{ value: l.treated, color: BLUES[2]! }] },
    { label: "Hoàn thành lao tiềm ẩn", segments: [{ value: l.completed, color: LIGHT_COLORS["--color-ok"]! }] },
  ]);
}

/** Tỉnh thường trú của bệnh nhân đang quản lý: 15 tỉnh nhiều nhất, tô theo trong tỉnh, ngoại tỉnh, không rõ. */
export function provinceSvg(r: HmedReport): Svg {
  const inside = BRAND;
  const outside = LIGHT_COLORS["--color-brand-soft"]!;
  const unknown = LIGHT_COLORS["--color-s-e"]!;
  const managed = r.kpi.managed;
  return horizontalBars(
    r.jurisdiction.byProvince.slice(0, 15).map((p) => ({
      label: p.province,
      segments: [{ value: p.count, color: !p.normKey ? unknown : p.isLocal ? inside : outside }],
      note: `${formatNumber(p.count)} (${pct(p.count, managed)})`,
    })),
    [
      { color: inside, label: "Trong tỉnh" },
      { color: outside, label: "Ngoại tỉnh" },
      ...(r.jurisdiction.byProvince.some((p) => !p.normKey) ? [{ color: unknown, label: "Không rõ" }] : []),
    ],
  );
}

/** Bản đồ xã của tỉnh đang chọn: số bệnh nhân đang quản lý theo thang 5 lớp. */
export function hmedMapSvg(map: HmedMap, shapes: MapShapes): Svg {
  const blues = ["var(--color-q1)", "var(--color-q2)", "var(--color-q3)", "var(--color-q4)", "var(--color-q5)"];
  const fills = shapes.units.map((u) => {
    const n = map.counts[u.code] ?? 0;
    return n > 0 ? blues[hmedMapClass(n, map.step)]! : EMPTY;
  });
  const items: LegendItem[] = [{ fill: EMPTY, label: "0 BN" }, ...map.legend.map((label, i) => ({ fill: blues[i]!, label }))];
  return mapSvg(shapes, fills, items);
}

/** Các ảnh biểu đồ (trừ bản đồ) theo thứ tự trang; lao tiềm ẩn chỉ có khi báo cáo có số liệu. */
export function hmedChartSvgs(r: HmedReport, mode: "quarter" | "year"): Partial<Record<HmedChartKey, Svg>> {
  const charts: Partial<Record<HmedChartKey, Svg>> = {
    trend: trendSvg(r, mode),
    status: statusSvg(r),
    facility: facilitySvg(r),
    pyramid: pyramidSvg(r),
    risk: riskSvg(r),
    retention: retentionSvg(r),
    overdue: overdueSvg(r),
    vl: vlSvg(r),
    tb: tbSvg(r),
    province: provinceSvg(r),
  };
  if (r.ltbi.hasData) charts.ltbi = ltbiSvg(r);
  return charts;
}

/**
 * Ảnh PNG của mọi biểu đồ (rộng 1520 điểm, gấp đôi khung 760 của ảnh HEAD 1.0). Biểu đồ không vẽ được thì bỏ qua: tệp xuất
 * không có ảnh đó, như HEAD 1.0 khi không chụp được biểu đồ. Bản đồ cần địa giới của tỉnh (<c>loadShapes</c>).
 */
export async function hmedPictures(
  report: HmedReport,
  map: HmedMap | null,
  mode: "quarter" | "year",
  loadShapes: (key: string) => Promise<MapShapes>,
): Promise<Partial<Record<HmedChartKey, HmedPicture>>> {
  const out: Partial<Record<HmedChartKey, HmedPicture>> = {};
  const svgs = hmedChartSvgs(report, mode);
  for (const [key, s] of Object.entries(svgs) as [HmedChartKey, Svg][]) {
    try {
      out[key] = await svgToPng(s.svg, s.width, s.height, 1520);
    } catch {
      // Bỏ ảnh này.
    }
  }
  if (map?.shapeKey) {
    try {
      const s = hmedMapSvg(map, await loadShapes(map.shapeKey));
      out.map = await svgToPng(s.svg, s.width, s.height);
    } catch {
      // Bỏ ảnh bản đồ.
    }
  }
  return out;
}

