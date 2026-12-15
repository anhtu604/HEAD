// Biểu đồ SVG của các mục bổ sung màn Tình hình dịch (concept TinhHinhDichDayDu.html, duyệt 15/12/2026): cột chồng tỷ trọng,
// cột nhóm, cột kèm đường, cột hai năm, thanh hai màu. Chỉ dùng token màu; chữ trên cột có viền màu nền để đọc được ở cả hai giao diện.
import { useState } from "react";
import { niceTicks } from "../work/analysis";
import { formatNumber } from "../work/work";
import { Button } from "./controls";
import { Legend, SERIES } from "./charts";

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
const halo = { stroke: "var(--color-surface)", strokeWidth: 3, paintOrder: "stroke" as const, strokeLinejoin: "round" as const };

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
export function ShareColumns({ labels, groups, colors, label, width = 460 }: { labels: string[]; groups: ShareGroup[]; colors: string[]; label: string; width?: number }) {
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
                        {hh >= 15 && bw >= 22 ? (
                          <text x={x(i)} y={y + hh / 2 + 3.5} textAnchor="middle" className="pointer-events-none fill-ink font-semibold" style={{ fontSize: 10 }} {...halo}>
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

/** Cột nhóm: mỗi nhóm một địa bàn, mỗi cột một năm. */
export function GroupedColumns({ labels, series, label }: { labels: string[]; series: { name: string; data: number[] }[]; label: string }) {
  const W = 980;
  const H = 230;
  const left = 44;
  const right = 6;
  const base = 192;
  const top = 12;
  const max = Math.max(1, ...series.flatMap((s) => s.data));
  const { ticks, y } = useAxis(max, base, top);
  const slot = (W - left - right) / Math.max(1, labels.length);
  const gap = 3;
  const bw = Math.max(3, Math.min(24, (slot * 0.78 - gap * (series.length - 1)) / Math.max(1, series.length)));
  const groupW = bw * series.length + gap * (series.length - 1);
  const x = (i: number) => left + slot * i + slot / 2;
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap gap-x-4 gap-y-1.5">
        {series.map((s, i) => (
          <Legend key={s.name} color={seqColor(i, series.length)} label={s.name} />
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={label}>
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
    <div className="flex flex-col gap-2" role="list" aria-label={label}>
      <div className="flex items-baseline gap-3 text-footnote text-muted">
        <span className="flex-1">Địa bàn</span>
        <span className="w-[150px]">{series.length > 0 ? `${series[0]!.name}–${last}` : ""}</span>
        <span className="w-16 text-right">{last}</span>
      </div>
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
          <b className="w-16 text-right text-callout font-semibold">{formatNumber(r.values.at(-1) ?? 0)}</b>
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

export type ComboLine = { name: string; data: (number | null)[]; color: string };

/** Cột tổng (màu nhạt) và các đường theo năm, chung một trục số ca. */
export function ComboChart({ labels, bars, lines, label, width = 980 }: { labels: string[]; bars: { name: string; data: number[] }; lines: ComboLine[]; label: string; width?: number }) {
  const W = width;
  const H = 230;
  const left = 44;
  const right = 6;
  const base = 196;
  const top = 12;
  const max = Math.max(1, ...bars.data, ...lines.flatMap((l) => l.data.map((v) => v ?? 0)));
  const { ticks, y } = useAxis(max, base, top);
  const slot = (W - left - right) / Math.max(1, labels.length);
  const bw = Math.min(68, slot * 0.6);
  const x = (i: number) => left + slot * i + slot / 2;
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap gap-x-4 gap-y-1.5">
        <Legend color="var(--color-q2)" label={bars.name} />
        {lines.map((l) => (
          <Legend key={l.name} color={l.color} label={l.name} line />
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={label}>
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
        <XLabels labels={labels} x={x} y={H - 8} slot={slot} />
      </svg>
    </div>
  );
}

/** Hai năm cuối kỳ: mỗi chỉ số một nhóm hai cột; năm sau có thay đổi phần trăm so với năm trước khi so được. */
export function PairColumns({ groups, series, label }: { groups: string[]; series: { name: string; data: number[]; labels?: string[] }[]; label: string }) {
  const W = 440;
  const H = 230;
  const left = 40;
  const right = 6;
  const base = 182;
  const top = 22;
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
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={label}>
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
                    <text x={bx + bw / 2} y={y(v) - 6} textAnchor="middle" className="fill-ink font-semibold" style={{ fontSize: 11.5 }}>
                      {formatNumber(v)}
                    </text>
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
            <b className="font-semibold">{formatNumber(r.a)}</b>
            <span className="text-footnote text-muted">· {formatNumber(r.b)}</span>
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
