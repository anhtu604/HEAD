// Biểu đồ SVG của các mục bổ sung màn Tình hình dịch (concept TinhHinhDichDayDu.html, duyệt 15/12/2026): cột chồng tỷ trọng,
// cột nhóm, cột kèm đường, cột hai năm, thanh hai màu. Chỉ dùng token màu; chữ trên cột có viền màu nền để đọc được ở cả hai giao diện.
import { useState } from "react";
import { niceTicks } from "../work/analysis";
import { useFitWidth } from "./useFitWidth";
import { formatNumber } from "../work/work";
import { Button } from "./controls";
import { Legend, SERIES } from "./charts";
import { CHART_LABEL_HALO, denseKeyIndices, estimateTextWidth, LabelPlacer, shouldDenseSample, type PlacedLabel } from "./chartLabels";

/** Màu thứ i trong thang xanh n bậc (nhạt đến đậm), dùng cho nhóm có thứ tự: năm, nhóm tuổi. */
export function seqColor(i: number, n: number): string {
  const p = n <= 1 ? 100 : Math.round(18 + (82 * i) / (n - 1));
  return `color-mix(in srgb, var(--color-q5) ${p}%, var(--color-q1))`;
}

/** Màu các nhóm không có thứ tự (giới, đường lây, đối tượng). */
export function catColor(i: number): string {
  return SERIES[i % SERIES.length]!;
}

const pct = (v: number) => `${Math.round(v).toLocaleString("vi-VN")}%`;

/** Trục tung số ca: vạch lưới và nhãn, hàm đổi giá trị sang tọa độ. */
function useAxis(max: number, base: number, top: number) {
  const ticks = niceTicks(Math.max(1, max));
  const scale = (base - top) / ticks[ticks.length - 1]!;
  return { ticks, y: (v: number) => base - v * scale };
}

function Grid({ ticks, y, left, right }: { ticks: number[]; y: (v: number) => number; left: number; right: number }) {
  return (
    <>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={left} x2={right} y1={y(t)} y2={y(t)} stroke="var(--color-divider)" />
          <text x={left - 8} y={y(t) + 4} textAnchor="end" className="fill-muted" style={{ fontSize: 11 }}>
            {formatNumber(t)}
          </text>
        </g>
      ))}
    </>
  );
}

/** Nhãn trục hoành, cách quãng (tính từ cột cuối) khi cột hẹp. */
function XLabels({ labels, x, y, slot, short }: { labels: string[]; x: (i: number) => number; y: number; slot: number; short?: (s: string) => string }) {
  const every = Math.max(1, Math.ceil(44 / slot));
  return (
    <>
      {labels.map((l, i) =>
        (labels.length - 1 - i) % every === 0 ? (
          <text key={`${l}-${i}`} x={x(i)} y={y} textAnchor="middle" className="fill-muted" style={{ fontSize: 11 }}>
            {short ? short(l) : l}
          </text>
        ) : null,
      )}
    </>
  );
}

export type ShareGroup = { name: string; values: number[] };

/** Cột chồng 100% theo năm: mỗi cột một năm, mỗi đoạn một nhóm (giá trị là phần trăm); số phần trăm trong đoạn đủ cao. */
export function ShareColumns({ labels, groups, colors, label, width = 460, showLabels = true }: {
  labels: string[];
  groups: ShareGroup[];
  colors: string[];
  label: string;
  width?: number;
  showLabels?: boolean;
}) {
  const W = width;
  const H = 214;
  const left = 38;
  const right = 6;
  const base = 182;
  const top = 8;
  const slot = (W - left - right) / Math.max(1, labels.length);
  const bw = Math.min(46, slot * 0.64);
  const x = (i: number) => left + slot * i + slot / 2;
  const h = (v: number) => ((base - top) * v) / 100;
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap gap-x-4 gap-y-1.5">
        {groups.map((g, i) => (
          <Legend key={g.name} color={colors[i]!} label={g.name} />
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={label}>
        {[0, 25, 50, 75, 100].map((t) => (
          <g key={t}>
            <line x1={left} x2={W - right} y1={base - h(t)} y2={base - h(t)} stroke="var(--color-divider)" />
            <text x={left - 6} y={base - h(t) + 4} textAnchor="end" className="fill-muted" style={{ fontSize: 10.5 }}>
              {t}%
            </text>
          </g>
        ))}
        {labels.map((l, i) => {
          const total = groups.reduce((s, g) => s + (g.values[i] ?? 0), 0);
          let y = base;
          return (
            <g key={`${l}-${i}`}>
              {total > 0
                ? groups.map((g, j) => {
                    const v = ((g.values[i] ?? 0) * 100) / total;
                    const hh = h(v);
                    y -= hh;
                    return hh > 0 ? (
                      <g key={g.name}>
                        <rect x={x(i) - bw / 2} y={y} width={bw} height={Math.max(0, hh - 1.5)} rx={3} style={{ fill: colors[j] }}>
                          <title>{`${l} · ${g.name}: ${pct(v)}`}</title>
                        </rect>
                        {showLabels && hh >= 15 && bw >= 22 ? (
                          <text
                            x={x(i)}
                            y={y + hh / 2 + 3.5}
                            textAnchor="middle"
                            data-chart-label="share"
                            className="pointer-events-none fill-ink font-semibold"
                            style={{ fontSize: 10 }}
                            {...CHART_LABEL_HALO}
                          >
                            {pct(v)}
                          </text>
                        ) : null}
                      </g>
                    ) : null;
                  })
                : null}
            </g>
          );
        })}
        <XLabels labels={labels} x={x} y={H - 8} slot={slot} />
      </svg>
    </div>
  );
}

/** Cột nhóm: mỗi nhóm một địa bàn, mỗi cột một năm; hiện số trên đỉnh (cột hẹp tự xoay -90°, quá hẹp chỉ hiện cột cao nhất mỗi nhóm). */
export function GroupedColumns({ labels, series, label, showLabels = true }: {
  labels: string[];
  series: { name: string; data: number[] }[];
  label: string;
  showLabels?: boolean;
}) {
  const { ref, width: W } = useFitWidth(980);
  const H = 252;
  const left = 44;
  const right = 6;
  const base = 214;
  const top = 42;
  const max = Math.max(1, ...series.flatMap((s) => s.data));
  const { ticks, y } = useAxis(max, base, top);
  const slot = (W - left - right) / Math.max(1, labels.length);
  const gap = 3;
  const bw = Math.max(3, Math.min(24, (slot * 0.78 - gap * (series.length - 1)) / Math.max(1, series.length)));
  const groupW = bw * series.length + gap * (series.length - 1);
  const x = (i: number) => left + slot * i + slot / 2;

  const placedLabels: (PlacedLabel & { key: string; rotated: boolean; fontSize: number })[] = [];
  if (showLabels && labels.length > 0 && series.length > 0) {
    const placer = new LabelPlacer(left + 2, W - right - 2, 3, base - 2);
    const estMaxW = estimateTextWidth(formatNumber(max), 10);
    const horizontalFits = bw >= 20 && estMaxW <= bw + gap + 2;
    const verticalFits = !horizontalFits && bw >= 11;

    labels.forEach((_, i) => {
      if (horizontalFits) {
        series.forEach((s, j) => {
          const v = s.data[i] ?? 0;
          if (v <= 0) return;
          const cx = x(i) - groupW / 2 + j * (bw + gap) + bw / 2;
          const placed = placer.tryPlace(cx, [y(v) - 5], formatNumber(v), 10, 1, 1);
          if (placed) placedLabels.push({ ...placed, key: `g-${i}-${j}`, rotated: false, fontSize: 10 });
        });
      } else if (verticalFits) {
        series.forEach((s, j) => {
          const v = s.data[i] ?? 0;
          if (v <= 0) return;
          const cx = x(i) - groupW / 2 + j * (bw + gap) + bw / 2;
          const placed = placer.tryPlaceVertical(cx, y(v) - 4, formatNumber(v), 9.5, 1, 1);
          if (placed) placedLabels.push({ ...placed, key: `g-${i}-${j}`, rotated: true, fontSize: 9.5 });
        });
      } else {
        // Cột quá hẹp: chỉ hiện cột cao nhất trong mỗi nhóm địa bàn để không chồng chữ.
        let peakJ = -1;
        let peakV = 0;
        series.forEach((s, j) => {
          const v = s.data[i] ?? 0;
          if (v > peakV) {
            peakV = v;
            peakJ = j;
          }
        });
        if (peakJ >= 0 && peakV > 0) {
          const cx = x(i) - groupW / 2 + peakJ * (bw + gap) + bw / 2;
          const placed = placer.tryPlace(cx, [y(peakV) - 5], formatNumber(peakV), 9.5, 1.5, 1.5);
          if (placed) placedLabels.push({ ...placed, key: `g-${i}-${peakJ}`, rotated: false, fontSize: 9.5 });
        }
      }
    });
  }

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap gap-x-4 gap-y-1.5">
        {series.map((s, i) => (
          <Legend key={s.name} color={seqColor(i, series.length)} label={s.name} />
        ))}
      </div>
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={label}>
        <Grid ticks={ticks} y={y} left={left} right={W - right} />
        {labels.map((l, i) => (
          <g key={`${l}-${i}`}>
            {series.map((s, j) => {
              const v = s.data[i] ?? 0;
              const bx = x(i) - groupW / 2 + j * (bw + gap);
              return (
                <rect key={s.name} x={bx} y={y(v)} width={bw} height={Math.max(0, base - y(v))} rx={Math.min(4, bw / 3)} style={{ fill: seqColor(j, series.length) }}>
                  <title>{`${l} · ${s.name}: ${formatNumber(v)} ca`}</title>
                </rect>
              );
            })}
            <text x={x(i)} y={H - 10} textAnchor="middle" className="fill-ink" style={{ fontSize: 12 }}>
              {l.length > 26 ? l.slice(0, 25) + "…" : l}
            </text>
          </g>
        ))}
        {placedLabels.map((pl) =>
          pl.rotated ? (
            <text
              key={pl.key}
              x={pl.x}
              y={pl.y}
              transform={`rotate(-90 ${pl.x.toFixed(1)} ${pl.y.toFixed(1)})`}
              textAnchor="start"
              dominantBaseline="central"
              data-chart-label="grouped"
              data-rotated="true"
              className="pointer-events-none fill-ink font-semibold"
              style={{ fontSize: pl.fontSize }}
              {...CHART_LABEL_HALO}
            >
              {pl.text}
            </text>
          ) : (
            <text
              key={pl.key}
              x={pl.x}
              y={pl.y}
              textAnchor="middle"
              data-chart-label="grouped"
              className="pointer-events-none fill-ink font-semibold"
              style={{ fontSize: pl.fontSize }}
              {...CHART_LABEL_HALO}
            >
              {pl.text}
            </text>
          ),
        )}
      </svg>
    </div>
  );
}

/** Danh sách địa bàn với cột nhỏ theo năm và số năm cuối (dùng khi có nhiều địa bàn, ví dụ các tỉnh). */
export function TrendRows({ labels, series, label, initial = 10 }: { labels: string[]; series: { name: string; data: number[] }[]; label: string; initial?: number }) {
  const [all, setAll] = useState(false);
  const rows = labels.map((name, i) => ({ name, values: series.map((s) => s.data[i] ?? 0) }));
  const shown = all ? rows : rows.slice(0, initial);
  const max = Math.max(1, ...rows.flatMap((r) => r.values));
  const last = series.at(-1)?.name ?? "";
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline gap-3 text-footnote text-muted">
        <span className="flex-1">Địa bàn</span>
        <span className="w-[150px]">{series.length > 0 ? `${series[0]!.name}–${last}` : ""}</span>
        <span className="w-16 text-right">{last}</span>
      </div>
      <div role="list" aria-label={label} className="flex flex-col gap-2">
        {shown.map((r) => (
          <div key={r.name} role="listitem" className="flex items-center gap-3 border-b border-divider py-1.5 last:border-b-0">
            <span className="flex-1 text-callout">{r.name}</span>
            <svg viewBox="0 0 150 28" width={150} height={28} aria-hidden>
              {r.values.map((v, j) => {
                const w = 150 / Math.max(1, r.values.length);
                const hh = (26 * v) / max;
                return (
                  <rect key={j} x={j * w + 1} y={28 - hh} width={Math.max(2, w - 3)} height={hh} rx={2} style={{ fill: seqColor(j, r.values.length) }}>
                    <title>{`${r.name} · ${series[j]?.name ?? ""}: ${formatNumber(v)} ca`}</title>
                  </rect>
                );
              })}
            </svg>
            <b className="w-16 text-right text-callout font-semibold tabular-nums">{formatNumber(r.values.at(-1) ?? 0)}</b>
          </div>
        ))}
      </div>
      {rows.length > initial ? (
        <Button kind="link" className="self-start" onClick={() => setAll((v) => !v)}>
          {all ? "Thu gọn" : `Xem tất cả ${formatNumber(rows.length)} địa bàn`}
        </Button>
      ) : null}
    </div>
  );
}

export type ComboLine = { name: string; data: (number | null)[]; color: string };

/** Cột tổng (màu nhạt) và các đường theo năm, chung một trục số ca; chống chồng chữ bằng hộp bao 2D. */
export function ComboChart({ labels, bars, lines, label, width = 980, showLabels = true }: {
  labels: string[];
  bars: { name: string; data: number[] };
  lines: ComboLine[];
  label: string;
  width?: number;
  showLabels?: boolean;
}) {
  const { ref, width: W } = useFitWidth(width);
  const H = 248;
  const left = 44;
  const right = 20;
  const base = 212;
  const top = 26;
  const max = Math.max(1, ...bars.data, ...lines.flatMap((l) => l.data.map((v) => v ?? 0)));
  const { ticks, y } = useAxis(max, base, top);
  const slot = (W - left - right) / Math.max(1, labels.length);
  const bw = Math.min(68, slot * 0.6);
  const x = (i: number) => left + slot * i + slot / 2;

  const barLabels: (PlacedLabel & { key: string })[] = [];
  const lineLabels: (PlacedLabel & { key: string })[] = [];
  if (showLabels && labels.length > 0) {
    const placer = new LabelPlacer(left + 2, W - 4, 4, base - 2);
    const barDense = shouldDenseSample(labels.length, slot, 34, 12);
    const barKeys = barDense ? denseKeyIndices(bars.data) : null;
    bars.data.forEach((v, i) => {
      if (v <= 0 || (barKeys && !barKeys.has(i))) return;
      const topY = y(v);
      const placed = placer.tryPlace(x(i), [topY - 6, topY + 14], formatNumber(v), 10.5);
      if (placed) barLabels.push({ ...placed, key: `cb-${i}` });
    });

    // Giữ vùng nhỏ quanh từng chấm tròn của các đường để nhãn không đè che chấm của đường khác.
    lines.forEach((l) => {
      l.data.forEach((v, i) => {
        if (v === null || v === undefined) return;
        const cx = x(i);
        const py = y(v);
        placer.reserve({ x1: cx - 3.5, y1: py - 3.5, x2: cx + 3.5, y2: py + 3.5 });
      });
    });

    const lineDense = shouldDenseSample(labels.length, slot, 52, 8);
    // Lượt 1: ưu tiên đặt điểm khóa (cuối, đầu, cao nhất) của mỗi đường để không bao giờ bị mất số quan trọng.
    const placedPointKeys = new Set<string>();
    lines.forEach((l, li) => {
      const keys = denseKeyIndices(l.data);
      const ordered = [...keys].sort((a, b) => {
        const last = labels.length - 1;
        const score = (idx: number) => (idx === last ? 0 : idx === 0 ? 1 : 2);
        return score(a) - score(b);
      });
      for (const i of ordered) {
        const v = l.data[i];
        if (v === null || v === undefined || v <= 0) continue;
        const py = y(v);
        const placed = placer.tryPlace(x(i), [py - 9.5, py + 15.5, py - 17, py + 22], formatNumber(v), 10, 2, 1);
        if (placed) {
          lineLabels.push({ ...placed, key: `cl-${li}-${i}` });
          placedPointKeys.add(`${li}-${i}`);
        }
      }
    });

    // Lượt 2 (khi thưa): đặt thêm các điểm giữa nếu còn khoảng trống không chạm hộp chữ hoặc chấm nào.
    if (!lineDense) {
      lines.forEach((l, li) => {
        l.data.forEach((v, i) => {
          if (v === null || v === undefined || v <= 0 || placedPointKeys.has(`${li}-${i}`)) return;
          const py = y(v);
          const placed = placer.tryPlace(x(i), [py - 9.5, py + 15.5], formatNumber(v), 10, 2, 1);
          if (placed) lineLabels.push({ ...placed, key: `cl-${li}-${i}` });
        });
      });
    }
  }

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap gap-x-4 gap-y-1.5">
        <Legend color="var(--color-q2)" label={bars.name} />
        {lines.map((l) => (
          <Legend key={l.name} color={l.color} label={l.name} line />
        ))}
      </div>
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={label}>
        <Grid ticks={ticks} y={y} left={left} right={W - right} />
        {bars.data.map((v, i) => (
          <rect key={i} x={x(i) - bw / 2} y={y(v)} width={bw} height={Math.max(0, base - y(v))} rx={6} style={{ fill: "var(--color-q2)" }}>
            <title>{`${labels[i]} · ${bars.name}: ${formatNumber(v)} ca`}</title>
          </rect>
        ))}
        {lines.map((l) => {
          const pts = l.data.map((v, i) => (v === null ? null : `${x(i).toFixed(1)},${y(v).toFixed(1)}`)).filter((p): p is string => p !== null);
          return (
            <g key={l.name}>
              {pts.length > 1 ? <polyline points={pts.join(" ")} fill="none" stroke={l.color} strokeWidth={2.5} strokeLinejoin="round" /> : null}
              {l.data.map((v, i) =>
                v === null ? null : (
                  <circle key={i} cx={x(i)} cy={y(v)} r={3.5} fill="var(--color-surface)" stroke={l.color} strokeWidth={2}>
                    <title>{`${labels[i]} · ${l.name}: ${formatNumber(v)} ca`}</title>
                  </circle>
                ),
              )}
            </g>
          );
        })}
        {barLabels.map((l) => (
          <text
            key={l.key}
            x={l.x}
            y={l.y}
            textAnchor="middle"
            data-chart-label="combo-bar"
            className="pointer-events-none fill-ink font-semibold"
            style={{ fontSize: 10.5 }}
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
            data-chart-label="combo-line"
            className="pointer-events-none fill-ink"
            style={{ fontSize: 10 }}
            {...CHART_LABEL_HALO}
          >
            {l.text}
          </text>
        ))}
        <XLabels labels={labels} x={x} y={H - 8} slot={slot} />
      </svg>
    </div>
  );
}

/** Hai năm cuối kỳ: mỗi chỉ số một nhóm hai cột; năm sau có thay đổi phần trăm so với năm trước khi so được. */
export function PairColumns({ groups, series, label, showLabels = true }: {
  groups: string[];
  series: { name: string; data: number[]; labels?: string[] }[];
  label: string;
  showLabels?: boolean;
}) {
  const W = 440;
  const H = 234;
  const left = 40;
  const right = 6;
  const base = 186;
  const top = 26;
  const max = Math.max(1, ...series.flatMap((s) => s.data));
  const { ticks, y } = useAxis(max, base, top);
  const slot = (W - left - right) / Math.max(1, groups.length);
  const bw = Math.min(50, (slot * 0.7) / Math.max(1, series.length));
  const colors = series.map((_, i) => (i === series.length - 1 ? "var(--color-s-a)" : "var(--color-s-c)"));
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap gap-x-4 gap-y-1.5">
        {series.map((s, i) => (
          <Legend key={s.name} color={colors[i]!} label={s.name} />
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto h-auto w-full max-w-[620px]" role="img" aria-label={label}>
        <Grid ticks={ticks} y={y} left={left} right={W - right} />
        {groups.map((g, i) => {
          const cx = left + slot * i + slot / 2;
          const change = series.at(-1)?.labels?.[i]?.match(/\(([^)]+)\)/)?.[1];
          return (
            <g key={g}>
              {series.map((s, j) => {
                const v = s.data[i] ?? 0;
                const bx = cx - (bw * series.length + 6 * (series.length - 1)) / 2 + j * (bw + 6);
                return (
                  <g key={s.name}>
                    <rect x={bx} y={y(v)} width={bw} height={Math.max(0, base - y(v))} rx={5} style={{ fill: colors[j] }}>
                      <title>{`${g} · ${s.name}: ${formatNumber(v)} ca`}</title>
                    </rect>
                    {showLabels ? (
                      <text
                        x={bx + bw / 2}
                        y={y(v) - 6}
                        textAnchor="middle"
                        data-chart-label="pair"
                        className="pointer-events-none fill-ink font-semibold"
                        style={{ fontSize: 11.5 }}
                        {...CHART_LABEL_HALO}
                      >
                        {formatNumber(v)}
                      </text>
                    ) : null}
                  </g>
                );
              })}
              <text x={cx} y={H - 26} textAnchor="middle" className="fill-ink" style={{ fontSize: 12 }}>
                {g}
              </text>
              {change ? (
                <text x={cx} y={H - 9} textAnchor="middle" className="fill-muted font-semibold" style={{ fontSize: 11.5 }}>
                  {change.replace("-", "−")}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export type SplitRow = { label: string; a: number; b: number };

/** Thanh ngang hai đoạn (còn sống, tử vong) theo địa bàn, số ở cuối thanh; nhiều dòng thì có nút xem tất cả. */
export function SplitBars({ rows, names, initial = 10 }: { rows: SplitRow[]; names: [string, string]; initial?: number }) {
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, initial);
  const max = Math.max(1, ...rows.map((r) => r.a + r.b));
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-x-4 gap-y-1.5">
        <Legend color="var(--color-s-a)" label={names[0]} />
        <Legend color="var(--color-s-b)" label={names[1]} />
      </div>
      {shown.map((r) => (
        <div key={r.label} className="flex flex-col gap-1.5">
          <span className="flex items-baseline gap-2.5 text-body">
            <span className="flex-1">{r.label}</span>
            <b className="font-semibold tabular-nums">{formatNumber(r.a)}</b>
            <span className="text-footnote text-muted tabular-nums">· {formatNumber(r.b)}</span>
          </span>
          <span aria-hidden className="flex h-2 gap-0.5 overflow-hidden rounded-[4px] bg-divider">
            <span className="block h-full bg-s-a" style={{ width: `${(r.a / max) * 100}%` }} />
            <span className="block h-full bg-s-b" style={{ width: `${(r.b / max) * 100}%` }} />
          </span>
        </div>
      ))}
      {rows.length > initial ? (
        <Button kind="link" className="self-start" onClick={() => setAll((v) => !v)}>
          {all ? "Thu gọn" : `Xem tất cả ${formatNumber(rows.length)} địa bàn`}
        </Button>
      ) : null}
    </div>
  );
}
