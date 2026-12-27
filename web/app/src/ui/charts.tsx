// Biểu đồ SVG tự vẽ theo concept Tình hình dịch, Chất lượng dữ liệu (thiết kế 12.3). Chỉ dùng token màu, không thư viện.
import type { ReactNode } from "react";
import { decimal, niceTicks } from "../work/analysis";
import { formatNumber } from "../work/work";
import { CHART_LABEL_HALO, denseKeyIndices, LabelPlacer, shouldDenseSample, type PlacedLabel, type Point } from "./chartLabels";

/** Vòng tỷ lệ: nền nhạt, cung màu theo phần trăm, chữ ở giữa (truyền rõ hoặc tự hiện % khi bật nhãn số liệu). */
export function Ring({ part, whole, size = 68, stroke = 7, label, center, tone = "ok", showLabels = true }: {
  part: number;
  whole: number;
  size?: number;
  stroke?: number;
  label: string;
  center?: string | undefined;
  tone?: "ok" | "warn" | "brand";
  showLabels?: boolean;
}) {
  const r = size / 2 - stroke / 2 - 1;
  const c = 2 * Math.PI * r;
  const share = whole > 0 ? Math.min(1, Math.max(0, part / whole)) : 0;
  const color = tone === "ok" ? "var(--color-ok)" : tone === "warn" ? "var(--color-warn)" : "var(--color-brand)";
  const autoCenter = center ?? (showLabels && whole > 0 && size >= 56 ? `${Math.round(share * 100)}%` : undefined);
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} className="flex-none">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-divider)" strokeWidth={stroke} />
      {share > 0 ? (
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${(share * c).toFixed(1)} ${c.toFixed(1)}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      ) : null}
      {autoCenter ? (
        <text
          x={size / 2}
          y={size / 2 + size * 0.07}
          textAnchor="middle"
          data-chart-label={center === undefined ? "ring" : undefined}
          className="fill-ink font-semibold"
          style={{ fontSize: size * (center === undefined ? 0.21 : 0.2) }}
        >
          {autoCenter}
        </text>
      ) : null}
    </svg>
  );
}

export const DONUT_PALETTE = [
  "var(--color-s-a)",
  "var(--color-s-c)",
  "var(--color-s-b)",
  "var(--color-s-d)",
] as const;

export const DONUT_UNKNOWN_COLOR = "var(--color-s-e)";

export type DonutSlice = {
  label: string;
  value: number;
  color: string;
  isUnknown: boolean;
};

const isUnknownDonutLabel = (label: string) => label.trim().toLowerCase() === "không rõ";
const isOtherDonutLabel = (label: string) => label.trim().toLowerCase() === "khác";

/**
 * Chuẩn bị danh sách lát cho biểu đồ vành khuyên (tối đa 5 lát): bỏ nhóm có value <= 0; "Không rõ" luôn đứng cuối
 * với màu xám (--color-s-e); các nhóm còn lại sắp giảm dần theo value (giữ thứ tự ban đầu khi bằng nhau) và gộp
 * nhóm dư (cùng "Khác" sẵn có nếu có) thành 1 lát "Khác" khi vượt giới hạn.
 */
export function prepareDonutSlices(
  rows: readonly { label: string; value: number }[],
  colors?: Readonly<Record<string, string>>,
): DonutSlice[] {
  let unknown = 0;
  let unknownLabel = "Không rõ";
  const known: { label: string; value: number }[] = [];

  for (const r of rows) {
    if (!Number.isFinite(r.value) || r.value <= 0) continue;
    if (isUnknownDonutLabel(r.label)) {
      if (unknown === 0) unknownLabel = r.label.trim() || "Không rõ";
      unknown += r.value;
    } else {
      known.push({ label: r.label, value: r.value });
    }
  }

  known.sort((a, b) => b.value - a.value);

  const maxKnown = unknown > 0 ? 4 : 5;
  let grouped: { label: string; value: number; isUnknown: boolean }[];
  if (known.length > maxKnown) {
    const nonOther = known.filter((r) => !isOtherDonutLabel(r.label));
    const existingOther = known.filter((r) => isOtherDonutLabel(r.label)).reduce((s, r) => s + r.value, 0);
    const kept = nonOther.slice(0, maxKnown - 1);
    const rest = nonOther.slice(maxKnown - 1).reduce((s, r) => s + r.value, 0);
    const otherSum = existingOther + rest;
    grouped = kept.map((r) => ({ label: r.label, value: r.value, isUnknown: false }));
    if (otherSum > 0) {
      grouped.push({ label: "Khác", value: otherSum, isUnknown: false });
    }
  } else {
    grouped = known.map((r) => ({ label: r.label, value: r.value, isUnknown: false }));
  }

  if (unknown > 0) {
    grouped.push({ label: unknownLabel, value: unknown, isUnknown: true });
  }

  const used = new Set<string>();
  const explicit: (string | undefined)[] = grouped.map((s) => {
    if (s.isUnknown) return DONUT_UNKNOWN_COLOR;
    const c = colors?.[s.label];
    if (c) {
      used.add(c);
      return c;
    }
    return undefined;
  });

  const assigned: string[] = new Array<string>(grouped.length);
  for (let i = 0; i < grouped.length; i++) {
    const preset = explicit[i];
    if (preset) {
      assigned[i] = preset;
      continue;
    }
    const unused = DONUT_PALETTE.find((c) => !used.has(c));
    if (unused) {
      used.add(unused);
      assigned[i] = unused;
    } else {
      const prev = i > 0 ? assigned[i - 1] : undefined;
      const first = i === grouped.length - 1 ? assigned[0] : undefined;
      assigned[i] = DONUT_PALETTE.find((c) => c !== prev && c !== first) ?? DONUT_PALETTE[i % DONUT_PALETTE.length]!;
    }
  }

  return grouped.map((s, i) => ({
    label: s.label,
    value: s.value,
    color: assigned[i]!,
    isUnknown: s.isUnknown,
  }));
}

function donutSlicePath(cx: number, cy: number, outerR: number, innerR: number, startAngle: number, endAngle: number): string {
  const sweep = endAngle - startAngle;
  if (sweep >= Math.PI * 2 - 1e-6) {
    return [
      `M ${cx} ${cy - outerR}`,
      `A ${outerR} ${outerR} 0 1 1 ${cx} ${cy + outerR}`,
      `A ${outerR} ${outerR} 0 1 1 ${cx} ${cy - outerR}`,
      "Z",
      `M ${cx} ${cy - innerR}`,
      `A ${innerR} ${innerR} 0 1 0 ${cx} ${cy + innerR}`,
      `A ${innerR} ${innerR} 0 1 0 ${cx} ${cy - innerR}`,
      "Z",
    ].join(" ");
  }
  const large = sweep > Math.PI ? 1 : 0;
  const f = (n: number) => n.toFixed(2);
  const ox0 = cx + outerR * Math.cos(startAngle);
  const oy0 = cy + outerR * Math.sin(startAngle);
  const ox1 = cx + outerR * Math.cos(endAngle);
  const oy1 = cy + outerR * Math.sin(endAngle);
  const ix1 = cx + innerR * Math.cos(endAngle);
  const iy1 = cy + innerR * Math.sin(endAngle);
  const ix0 = cx + innerR * Math.cos(startAngle);
  const iy0 = cy + innerR * Math.sin(startAngle);
  return `M ${f(ox0)} ${f(oy0)} A ${outerR} ${outerR} 0 ${large} 1 ${f(ox1)} ${f(oy1)} L ${f(ix1)} ${f(iy1)} A ${innerR} ${innerR} 0 ${large} 0 ${f(ix0)} ${f(iy0)} Z`;
}

/** Biểu đồ vành khuyên SVG thuần (tối đa 5 lát, "Không rõ" luôn đứng cuối màu xám), tổng ở giữa và chú giải bên cạnh. */
export function Donut({
  rows,
  label,
  total,
  sublabel = "ca mới",
  colors,
  size = 176,
  showLabels = true,
}: {
  rows: readonly { label: string; value: number }[];
  label: string;
  total?: number;
  sublabel?: string;
  colors?: Readonly<Record<string, string>>;
  size?: number;
  showLabels?: boolean;
}) {
  const slices = prepareDonutSlices(rows, colors);
  const sliceSum = slices.reduce((s, r) => s + r.value, 0);
  const displayTotal = total ?? sliceSum;
  const cx = size / 2;
  const cy = size / 2;
  const outerR = size / 2 - 6;
  const innerR = Math.round(outerR * 0.56);
  const midR = (outerR + innerR) / 2;

  let angle = -Math.PI / 2;
  const arcs = slices.map((s) => {
    const startAngle = angle;
    const sweep = sliceSum > 0 ? (s.value / sliceSum) * Math.PI * 2 : 0;
    const endAngle = startAngle + sweep;
    angle = endAngle;
    const share = displayTotal > 0 ? s.value / displayTotal : 0;
    const pctText = displayTotal > 0 ? `${decimal(share * 100, 1)}%` : "—";
    const midAngle = startAngle + sweep / 2;
    return {
      ...s,
      share,
      pctText,
      d: donutSlicePath(cx, cy, outerR, innerR, startAngle, endAngle),
      lx: cx + midR * Math.cos(midAngle),
      ly: cy + midR * Math.sin(midAngle),
    };
  });

  const totalText = formatNumber(displayTotal);
  const totalFontSize = totalText.length > 6 ? 16 : totalText.length > 5 ? 18 : 21;

  return (
    <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-4">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} className="flex-none">
        {arcs.length === 0 ? (
          <circle cx={cx} cy={cy} r={midR} fill="none" stroke="var(--color-divider)" strokeWidth={outerR - innerR} />
        ) : (
          arcs.map((s) => (
            <path
              key={s.label}
              data-donut-slice={s.label}
              d={s.d}
              fill={s.color}
              stroke={arcs.length > 1 ? "var(--color-surface)" : "none"}
              strokeWidth={arcs.length > 1 ? 1.5 : 0}
              strokeLinejoin="round"
            >
              <title>{`${s.label}: ${formatNumber(s.value)} ca (${s.pctText})`}</title>
            </path>
          ))
        )}
        <text
          x={cx}
          y={cy - 6}
          textAnchor="middle"
          dominantBaseline="central"
          data-donut-total=""
          className="fill-ink font-semibold tabular-nums"
          style={{ fontSize: totalFontSize }}
        >
          {totalText}
        </text>
        <text
          x={cx}
          y={cy + 13}
          textAnchor="middle"
          dominantBaseline="central"
          className="fill-muted"
          style={{ fontSize: 12 }}
        >
          {sublabel}
        </text>
        {showLabels && displayTotal > 0
          ? arcs.map((s) =>
              s.share >= 0.05 ? (
                <text
                  key={`label-${s.label}`}
                  x={s.lx.toFixed(1)}
                  y={s.ly.toFixed(1)}
                  textAnchor="middle"
                  dominantBaseline="central"
                  data-chart-label="donut"
                  className="pointer-events-none fill-ink font-semibold"
                  style={{ fontSize: 10.5 }}
                  {...CHART_LABEL_HALO}
                >
                  {s.pctText}
                </text>
              ) : null,
            )
          : null}
      </svg>
      <div className="flex min-w-[210px] flex-1 flex-col gap-2">
        {arcs.map((s) => (
          <div key={s.label} data-donut-legend={s.label} className="flex items-baseline gap-2.5 text-body">
            <span aria-hidden className="size-2.5 flex-none self-center rounded-[3px]" style={{ background: s.color }} />
            <span className="min-w-0 flex-1">{s.label}</span>
            <b className="shrink-0 font-semibold tabular-nums">{`${formatNumber(s.value)} · ${s.pctText}`}</b>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Thanh mảnh tỷ lệ (`.pb` của concept). tone "death": màu tử vong của biểu đồ (--color-s-b). */
export function Meter({ share, className = "", tone = "brand" }: { share: number; className?: string; tone?: "brand" | "soft" | "warn" | "death" | undefined }) {
  const w = `${Math.max(0, Math.min(1, share)) * 100}%`;
  return (
    <span aria-hidden className={`block h-1 overflow-hidden rounded-[2px] bg-divider ${className}`}>
      <span className={`block h-full rounded-[2px] ${tone === "warn" ? "bg-warn" : tone === "death" ? "bg-s-b" : tone === "soft" ? "bg-s-c" : "bg-brand"}`} style={{ width: w }} />
    </span>
  );
}

/** Chú giải một chuỗi: ô màu hoặc vạch, nhãn. */
/** edge: viền của ô màu, dùng khi cột trên biểu đồ cũng có viền. */
export function Legend({ color, label, line, edge }: { color: string; label: string; line?: boolean; edge?: string }) {
  return (
    <span className="flex items-center gap-1.5 text-footnote text-muted">
      <span aria-hidden className={line ? "h-[3px] w-3.5 rounded-[2px]" : "size-2.5 rounded-[3px]"} style={{ background: color, boxShadow: edge ? `inset 0 0 0 1px ${edge}` : undefined }} />
      {label}
    </span>
  );
}

const svgPoints = (points: readonly Point[]) => points.map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`).join(" ");

type YearRow = { label: string; bar: number; line: number };

/**
 * Cột ca mới theo năm và đường tử vong, chung một trục (<paramref name="tip"/>: chú thích khi trỏ vào cột). rate: đường đứt tỷ lệ
 * tử vong/ca mới (%) theo trục phải, khi đó số của cột nằm ở chân cột để nhường chỗ cho đường; short: nhãn rút gọn dưới cột; showLabels: hiện số trên cột và điểm đường (chống chồng chữ,
 * quá dày chỉ hiện điểm đầu, cuối và cao nhất).
 */
export function YearChart({ rows, label, tip, rate, short, showLabels = true }: {
  rows: YearRow[];
  label: string;
  tip?: (r: YearRow) => string;
  rate?: (number | null)[] | undefined;
  short?: (s: string) => string;
  showLabels?: boolean;
}) {
  const W = 620;
  const H = 258;
  const left = 44;
  const right = rate ? 46 : 12;
  const base = 224;
  const top = 26;
  const max = Math.max(1, ...rows.map((r) => Math.max(r.bar, r.line)));
  const ticks = niceTicks(max);
  const scale = (base - top) / ticks[ticks.length - 1]!;
  const slot = (W - left - right) / Math.max(1, rows.length);
  const barW = Math.min(40, slot * 0.6);
  // Cột hẹp (nhiều quý): ghi nhãn cách quãng, tính từ cột cuối, để nhãn không chồng nhau.
  const every = Math.max(1, Math.ceil(40 / slot));
  const x = (i: number) => left + slot * i + slot / 2;
  const y = (v: number) => base - v * scale;
  const linePts = rows.map((r, i): Point => [x(i), y(r.line)]);
  const line = svgPoints(linePts);
  const rateTicks = rate ? niceTicks(Math.max(1, ...rate.map((v) => v ?? 0))) : [];
  const ry = (v: number) => base - ((base - top) * v) / (rateTicks[rateTicks.length - 1] ?? 1);
  const ratePts = rate ? rate.flatMap((v, i): Point[] => (v === null ? [] : [[x(i), ry(v)]])) : [];

  const barLabels: (PlacedLabel & { key: string })[] = [];
  const rateLabels: (PlacedLabel & { key: string })[] = [];
  const lineLabels: (PlacedLabel & { key: string })[] = [];
  if (showLabels && rows.length > 0) {
    const dense = shouldDenseSample(rows.length, slot, 34, 12);
    const barKeys = dense ? denseKeyIndices(rows.map((r) => r.bar)) : null;
    const lineKeys = dense ? denseKeyIndices(rows.map((r) => r.line)) : null;
    const rateKeys = rate && dense ? denseKeyIndices(rate) : null;
    const placer = new LabelPlacer(left + 2, W - right - 2, 4, base - 2);
    placer.avoidLine(linePts);
    placer.avoidLine(ratePts);
    // Trên hoặc dưới điểm, xa dần khi đường dốc.
    const around = (py: number) => [py - 8, py + 14, py - 12, py + 18, py - 16, py - 20];

    // Số ở chân cột khi mọi điểm trên đường đều cách chân đủ xa; không thì cả biểu đồ ghi ở đầu cột cho thẳng hàng.
    const atFoot = [...linePts, ...ratePts].every(([, py]) => py <= base - 23) && rate !== undefined;

    rows.forEach((r, i) => {
      if (r.bar <= 0 || (barKeys && !barKeys.has(i))) return;
      const topY = y(r.bar);
      const tall = base - topY >= 24;
      const candidates = [...(atFoot && tall ? [base - 8] : []), topY - 6, ...(tall ? [topY + 14] : [])];
      const placed = placer.tryPlace(x(i), candidates, formatNumber(r.bar), 10.5);
      if (placed) barLabels.push({ ...placed, key: `bar-${i}` });
    });

    if (rate) {
      rate.forEach((v, i) => {
        if (v === null || (rateKeys && !rateKeys.has(i))) return;
        const py = ry(v);
        const text = `${v.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
        const placed = placer.tryPlace(x(i), around(py), text, 10);
        if (placed) rateLabels.push({ ...placed, key: `rate-${i}` });
      });
    }

    rows.forEach((r, i) => {
      if (r.line <= 0 || (lineKeys && !lineKeys.has(i))) return;
      const py = y(r.line);
      const placed = placer.tryPlace(x(i), around(py), formatNumber(r.line), 10);
      if (placed) lineLabels.push({ ...placed, key: `line-${i}` });
    });
  }

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={label}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={left} x2={W - right} y1={y(t)} y2={y(t)} stroke="var(--color-divider)" />
          <text x={left - 8} y={y(t) + 4} textAnchor="end" className="fill-muted" style={{ fontSize: 11 }}>
            {formatNumber(t)}
          </text>
        </g>
      ))}
      {rows.map((r, i) => (
        <g key={r.label}>
          <rect x={x(i) - barW / 2} y={y(r.bar)} width={barW} height={Math.max(0, base - y(r.bar))} rx={5} fill="var(--color-s-c)" stroke="var(--color-s-a)">
            <title>{tip ? tip(r) : `${r.label}: ${formatNumber(r.bar)} ca mới, ${formatNumber(r.line)} tử vong`}</title>
          </rect>
          {(rows.length - 1 - i) % every === 0 ? (
            <text x={x(i)} y={H - 8} textAnchor="middle" className="fill-muted" style={{ fontSize: 11 }}>
              {short ? short(r.label) : r.label}
            </text>
          ) : null}
        </g>
      ))}
      {rows.length > 1 ? <polyline points={line} fill="none" stroke="var(--color-s-b)" strokeWidth={2.5} strokeLinejoin="round" /> : null}
      {rows.map((r, i) => (
        <circle key={r.label} cx={x(i)} cy={y(r.line)} r={3.5} fill="var(--color-surface)" stroke="var(--color-s-b)" strokeWidth={2}>
          <title>{`${r.label}: ${formatNumber(r.line)}`}</title>
        </circle>
      ))}
      {rate ? (
        <g>
          {rateTicks.map((t) => (
            <text key={t} x={W - right + 8} y={ry(t) + 4} className="fill-muted" style={{ fontSize: 11 }}>
              {t.toLocaleString("vi-VN")}%
            </text>
          ))}
          {ratePts.length > 1 ? (
            <polyline points={svgPoints(ratePts)} fill="none" stroke="var(--color-s-d)" strokeWidth={2} strokeDasharray="5 4" strokeLinejoin="round" />
          ) : null}
          {rate.map((v, i) =>
            v === null ? null : (
              <circle key={i} cx={x(i)} cy={ry(v)} r={3} fill="var(--color-surface)" stroke="var(--color-s-d)" strokeWidth={1.75}>
                <title>{`${rows[i]?.label ?? ""}: tử vong / ca mới ${v.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`}</title>
              </circle>
            ),
          )}
        </g>
      ) : null}
      {barLabels.map((l) => (
        <text
          key={l.key}
          x={l.x}
          y={l.y}
          textAnchor="middle"
          data-chart-label="bar"
          className="pointer-events-none fill-ink font-semibold"
          style={{ fontSize: 10.5 }}
          {...CHART_LABEL_HALO}
        >
          {l.text}
        </text>
      ))}
      {rateLabels.map((l) => (
        <text
          key={l.key}
          x={l.x}
          y={l.y}
          textAnchor="middle"
          data-chart-label="rate"
          className="pointer-events-none fill-ink font-semibold"
          style={{ fontSize: 10 }}
          {...CHART_LABEL_HALO}
        >
          {l.text}
        </text>
      ))}
      {lineLabels.map((l) => (
        <text
          key={l.key}
          x={l.x}
          y={l.y}
          textAnchor="middle"
          data-chart-label="line"
          className="pointer-events-none fill-ink font-semibold"
          style={{ fontSize: 10 }}
          {...CHART_LABEL_HALO}
        >
          {l.text}
        </text>
      ))}
    </svg>
  );
}

/** Cột đứng theo nhóm (nhóm tuổi), số trên đầu cột. */
/** highlight: cột được nêu trong câu kết luận; các cột khác nhạt đi. Không có thì mọi cột cùng màu. */
export function Columns({ rows, label, showLabels = true, highlight }: { rows: { label: string; value: number }[]; label: string; showLabels?: boolean; highlight?: string | undefined }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div role="img" aria-label={label} className="flex h-[150px] items-end gap-3.5 pt-2">
      {rows.map((r) => (
        <div key={r.label} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
          {showLabels ? (
            <span data-chart-label="column" className="text-[11px] font-semibold text-ink tabular-nums">
              {formatNumber(r.value)}
            </span>
          ) : null}
          <span className={`w-full max-w-10 rounded-t-[6px] rounded-b-[2px] ${highlight && r.label !== highlight ? "bg-s-c" : "bg-s-a"}`} style={{ height: `${(r.value / max) * 100}px` }} />
          <span className="text-caption text-muted">{r.label}</span>
        </div>
      ))}
    </div>
  );
}

export const SERIES = ["var(--color-s-a)", "var(--color-s-c)", "var(--color-s-b)", "var(--color-s-d)", "var(--color-s-e)"];

/** Thanh chồng 100% và danh sách nhãn, tỷ lệ bên dưới; hiện % ngay trong đoạn đủ rộng khi bật nhãn số liệu. */
export function StackBar({ rows, label, format, showLabels = true }: {
  rows: { label: string; value: number }[];
  label: string;
  format: (v: number) => string;
  showLabels?: boolean;
}) {
  const total = rows.reduce((s, r) => s + r.value, 0);
  return (
    <>
      <div role="img" aria-label={label} className={`flex gap-0.5 overflow-hidden rounded-[7px] ${showLabels ? "h-5" : "h-3.5"}`}>
        {rows.map((r, i) => {
          if (r.value <= 0 || total <= 0) return null;
          const pct = (r.value / total) * 100;
          return (
            <span
              key={r.label}
              className="flex items-center justify-center overflow-hidden"
              style={{ width: `${pct}%`, background: SERIES[i % SERIES.length] }}
            >
              {showLabels && pct >= 15 ? (
                <span
                  data-chart-label="stackbar"
                  className="pointer-events-none rounded bg-surface/85 px-1 text-[10px] leading-tight font-semibold text-ink tabular-nums"
                >
                  {Math.round(pct)}%
                </span>
              ) : null}
            </span>
          );
        })}
      </div>
      <div className="flex flex-col gap-2">
        {rows.map((r, i) => (
          <span key={r.label} className="flex items-center gap-2.5 text-body">
            <span aria-hidden className="size-2.5 flex-none rounded-[3px]" style={{ background: SERIES[i % SERIES.length] }} />
            <span className="flex-1">{r.label}</span>
            <b className="font-semibold tabular-nums">{format(r.value)}</b>
          </span>
        ))}
      </div>
    </>
  );
}

/** Danh sách thanh ngang: nhãn, số, thanh tỷ lệ so với dòng lớn nhất. */
export function BarList({ rows, aside, tone, highlight }: { highlight?: string | undefined; rows: { label: string; value: number }[]; aside?: (v: number) => ReactNode; tone?: "brand" | "death" }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="flex flex-col gap-3">
      {rows.map((r) => (
        <div key={r.label} className="flex flex-col gap-1.5">
          <span className="flex items-baseline gap-2.5 text-body">
            <span className="flex-1">{r.label}</span>
            <b className="font-semibold tabular-nums">{formatNumber(r.value)}</b>
            {aside ? aside(r.value) : null}
          </span>
          <Meter share={r.value / max} tone={highlight && r.label !== highlight ? "soft" : tone} />
        </div>
      ))}
    </div>
  );
}

/** Tháp tuổi: nam bên trái, nữ bên phải, cùng thang; nhãn số giữ shrink-0 để không bị ép mất ở thẻ hẹp. */
export function Pyramid({ rows, label, showLabels = true }: {
  rows: { label: string; male: number; female: number }[];
  label: string;
  showLabels?: boolean;
}) {
  const max = Math.max(1, ...rows.flatMap((r) => [r.male, r.female]));
  return (
    <div role="img" aria-label={label} className="flex flex-col gap-[5px]">
      {rows.map((r) => (
        <div key={r.label} className="grid grid-cols-[minmax(0,1fr)_58px_minmax(0,1fr)] items-center gap-2">
          <span className="flex min-w-0 items-center justify-end gap-1.5">
            {showLabels ? (
              <span data-chart-label="pyramid" className="min-w-[34px] shrink-0 text-right text-footnote text-muted tabular-nums">
                {formatNumber(r.male)}
              </span>
            ) : null}
            <span className="flex min-w-0 flex-1 justify-end">
              <span className="h-4 rounded-l-[4px] rounded-r-[2px] bg-s-a" style={{ width: `${(r.male / max) * 100}%` }} />
            </span>
          </span>
          <span className="text-center text-footnote text-muted">{r.label}</span>
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="flex min-w-0 flex-1 justify-start">
              <span className="h-4 rounded-l-[2px] rounded-r-[4px] bg-s-c" style={{ width: `${(r.female / max) * 100}%` }} />
            </span>
            {showLabels ? (
              <span data-chart-label="pyramid" className="min-w-[34px] shrink-0 text-left text-footnote text-muted tabular-nums">
                {formatNumber(r.female)}
              </span>
            ) : null}
          </span>
        </div>
      ))}
    </div>
  );
}
