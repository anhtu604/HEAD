// Biểu đồ SVG tự vẽ theo concept Tình hình dịch, Chất lượng dữ liệu (thiết kế 12.3). Chỉ dùng token màu, không thư viện.
import type { ReactNode } from "react";
import { niceTicks } from "../work/analysis";
import { formatNumber } from "../work/work";
import { CHART_LABEL_HALO, denseKeyIndices, LabelPlacer, shouldDenseSample, type PlacedLabel } from "./chartLabels";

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

/** Thanh mảnh tỷ lệ (`.pb` của concept). tone "death": màu tử vong của biểu đồ (--color-s-b). */
export function Meter({ share, className = "", tone = "brand" }: { share: number; className?: string; tone?: "brand" | "warn" | "death" | undefined }) {
  const w = `${Math.max(0, Math.min(1, share)) * 100}%`;
  return (
    <span aria-hidden className={`block h-1 overflow-hidden rounded-[2px] bg-divider ${className}`}>
      <span className={`block h-full rounded-[2px] ${tone === "warn" ? "bg-warn" : tone === "death" ? "bg-s-b" : "bg-brand"}`} style={{ width: w }} />
    </span>
  );
}

/** Chú giải một chuỗi: ô màu hoặc vạch, nhãn. */
export function Legend({ color, label, line }: { color: string; label: string; line?: boolean }) {
  return (
    <span className="flex items-center gap-1.5 text-footnote text-muted">
      <span aria-hidden className={line ? "h-[3px] w-3.5 rounded-[2px]" : "size-2.5 rounded-[3px]"} style={{ background: color }} />
      {label}
    </span>
  );
}

type YearRow = { label: string; bar: number; line: number };

/**
 * Cột ca mới theo năm và đường tử vong, chung một trục (<paramref name="tip"/>: chú thích khi trỏ vào cột). rate: đường đứt tỷ lệ
 * tử vong/ca mới (%) theo trục phải; short: nhãn rút gọn dưới cột; showLabels: hiện số trên cột và điểm đường (chống chồng chữ,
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
  const line = rows.map((r, i) => `${x(i).toFixed(1)},${y(r.line).toFixed(1)}`).join(" ");
  const rateTicks = rate ? niceTicks(Math.max(1, ...rate.map((v) => v ?? 0))) : [];
  const ry = (v: number) => base - ((base - top) * v) / (rateTicks[rateTicks.length - 1] ?? 1);
  const ratePts = rate ? rate.map((v, i) => (v === null ? null : `${x(i).toFixed(1)},${ry(v).toFixed(1)}`)).filter((p): p is string => p !== null) : [];

  const barLabels: (PlacedLabel & { key: string })[] = [];
  const rateLabels: (PlacedLabel & { key: string })[] = [];
  const lineLabels: (PlacedLabel & { key: string })[] = [];
  if (showLabels && rows.length > 0) {
    const dense = shouldDenseSample(rows.length, slot, 34, 12);
    const barKeys = dense ? denseKeyIndices(rows.map((r) => r.bar)) : null;
    const lineKeys = dense ? denseKeyIndices(rows.map((r) => r.line)) : null;
    const rateKeys = rate && dense ? denseKeyIndices(rate) : null;
    const placer = new LabelPlacer(left + 2, W - right - 2, 4, base - 2);

    rows.forEach((r, i) => {
      if (r.bar <= 0 || (barKeys && !barKeys.has(i))) return;
      const topY = y(r.bar);
      const candidates = base - topY >= 24 ? [topY - 6, topY + 14] : [topY - 6];
      const placed = placer.tryPlace(x(i), candidates, formatNumber(r.bar), 10.5);
      if (placed) barLabels.push({ ...placed, key: `bar-${i}` });
    });

    if (rate) {
      rate.forEach((v, i) => {
        if (v === null || (rateKeys && !rateKeys.has(i))) return;
        const py = ry(v);
        const text = `${v.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
        const placed = placer.tryPlace(x(i), [py - 8, py + 14, py - 16], text, 10);
        if (placed) rateLabels.push({ ...placed, key: `rate-${i}` });
      });
    }

    rows.forEach((r, i) => {
      if (r.line <= 0 || (lineKeys && !lineKeys.has(i))) return;
      const py = y(r.line);
      const placed = placer.tryPlace(x(i), [py - 8, py + 14, py - 16], formatNumber(r.line), 10);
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
          <rect x={x(i) - barW / 2} y={y(r.bar)} width={barW} height={Math.max(0, base - y(r.bar))} rx={5} fill="var(--color-s-a)">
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
            <polyline points={ratePts.join(" ")} fill="none" stroke="var(--color-s-d)" strokeWidth={2} strokeDasharray="5 4" strokeLinejoin="round" />
          ) : null}
          {rate.map((v, i) =>
            v === null ? null : (
              <circle key={i} cx={x(i)} cy={ry(v)} r={2.5} fill="var(--color-s-d)">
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
          className="pointer-events-none fill-ink"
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
export function Columns({ rows, label, showLabels = true }: { rows: { label: string; value: number }[]; label: string; showLabels?: boolean }) {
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
          <span className="w-full max-w-10 rounded-t-[6px] rounded-b-[2px] bg-s-a" style={{ height: `${(r.value / max) * 100}px` }} />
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
export function BarList({ rows, aside, tone }: { rows: { label: string; value: number }[]; aside?: (v: number) => ReactNode; tone?: "brand" | "death" }) {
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
          <Meter share={r.value / max} tone={tone} />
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
