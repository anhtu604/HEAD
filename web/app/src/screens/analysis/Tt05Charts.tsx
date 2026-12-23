// Biểu đồ của màn Thông tư 05. Màu đặt bằng style var(--color-*) để ảnh chép ra đổi được sang màu sáng (work/tt05View.ts).
import { useLayoutEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { NO_VALUE, parts, show, ticks, wrap, type Chart, type Figure, type Line } from "../../work/tt05View";

const fill = (c: string) => ({ fill: `var(--color-${c})` });
const stroke = (c: string) => ({ stroke: `var(--color-${c})` });

type Anchor = "start" | "middle" | "end";
function T({ x, y, children, anchor = "middle", color = "ink", size = 12, bold = false }: { x: number; y: number; children: ReactNode; anchor?: Anchor; color?: string; size?: number; bold?: boolean }) {
  return <text x={x} y={y} textAnchor={anchor} fontSize={size} fontWeight={bold ? 700 : 500} style={fill(color)}>{children}</text>;
}

/** Bề rộng thật của khung, để chữ trong SVG luôn đúng cỡ. */
export function useWidth(initial = 520) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(initial);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const read = () => { if (el.clientWidth > 0) setWidth(Math.round(el.clientWidth)); };
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return [ref, width] as const;
}

const tip = (x: string, label: string, f: Figure) => [x, `${label}: ${show(f.value, f.unit)}`, parts(f), f.reason, f.over, f.typed].filter(Boolean).join(" · ");

/** Cột theo nhóm, đường tỷ lệ ở trục phải, hoặc một đường số lượng. Ô thiếu số ghi "Chưa có số", không vẽ thành 0. */
export function PlotXY({ chart, width: w, svgRef, height: h = 236 }: { chart: Chart; width: number; svgRef: Ref<SVGSVGElement>; height?: number }) {
  const counts = chart.lines.filter(l => !l.rate);
  const rate = chart.lines.find(l => l.rate);
  const lined = chart.kind === "line";
  const T0 = 26, B = h - 26, L = 48, R = rate ? 48 : 12;
  const marks = ticks(Math.max(0, ...counts.flatMap(l => l.points.map(p => p.value ?? 0))) * (rate ? 1.3 : 1));
  const top = marks.at(-1)!;
  const y = (v: number) => B - ((B - T0) * v) / top;
  // Tỷ lệ trên 100% kéo dài trục đến 150%; cao hơn nữa thì điểm dừng ở mép, nhãn vẫn ghi đúng số.
  const most = Math.max(1, ...(rate?.points ?? []).map(p => p.value ?? 0));
  const limit = most > 1 ? Math.min(1.5, Math.ceil(most * 4) / 4) : 1;
  const y2 = (v: number) => B - ((B - T0) * Math.min(v, limit)) / limit;
  const slot = (w - L - R) / chart.x.length;
  const at = (i: number) => L + slot * i + slot / 2;
  const group = Math.min(slot * (counts.length > 2 ? 0.9 : 0.78), counts.length * 46);
  const bw = group / Math.max(1, counts.length);
  const path = (l: Line, py: (v: number) => number) => {
    let d = "", pen = false;
    l.points.forEach((p, i) => {
      if (p.value === undefined) { pen = false; return; }
      d += `${pen ? "L" : "M"}${at(i)} ${py(p.value)}`;
      pen = true;
    });
    return d;
  };
  const dots = (l: Line, py: (v: number) => number) => l.points.map((p, i) => p.value === undefined ? null : <g key={i}>
    <circle cx={at(i)} cy={py(p.value)} r={4.5} strokeWidth={2} style={{ ...fill("s-" + l.color), ...stroke("surface") }}><title>{tip(chart.x[i]!, l.label, p)}</title></circle>
    <T x={at(i)} y={py(p.value) - 10} size={slot < 60 ? 10.5 : 12} bold>{show(p.value, p.unit)}</T>
  </g>);
  return <svg ref={svgRef} viewBox={`0 0 ${w} ${h}`} width="100%" role="img" aria-label={`${chart.title}. ${chart.sub}`}>
    {marks.map(t => <g key={t}>
      <line x1={L} x2={w - R} y1={y(t)} y2={y(t)} style={stroke("divider")} />
      <T x={L - 8} y={y(t) + 4} anchor="end" color="muted" size={11}>{show(t, "Count")}</T>
    </g>)}
    {rate && Array.from({ length: limit * 4 + 1 }, (_, i) => i / 4).map(t => <T key={t} x={w - R + 8} y={y2(t) + 4} anchor="start" color="muted" size={11}>{t * 100}%</T>)}
    {chart.x.map((x, i) => {
      const empty = chart.lines.every(l => l.points[i]?.value === undefined);
      const labels = barLabels(counts.map(l => l.points[i]?.value), bw, v => B - y(v), B);
      return <g key={i}>
        <T x={at(i)} y={h - 8} color="muted" size={slot < 54 ? 10 : 11}>{x}</T>
        {empty && NO_VALUE.split(/ (?=có)/).map((s, k) => <T key={k} x={at(i)} y={B - 20 + 13 * k} color="muted" size={11}>{s}</T>)}
        {!lined && counts.map((l, j) => {
          const p = l.points[i]!;
          const X = at(i) - group / 2 + bw * j + 1;
          if (p.value === undefined) return empty ? null : <T key={j} x={X + bw / 2 - 1} y={B - 5} color="muted" size={12}>–<title>{tip(x, l.label, p)}</title></T>;
          const H = p.value > 0 ? Math.max(1.5, B - y(p.value)) : 0;
          const r = Math.min(4, H, (bw - 2) / 2);
          const text = show(p.value, "Count");
          return <g key={j}>
            {H > 0 && <path d={`M${X} ${B}V${B - H + r}q0 ${-r} ${r} ${-r}h${bw - 2 - 2 * r}q${r} 0 ${r} ${r}V${B}Z`} style={fill("s-" + l.color)}><title>{tip(x, l.label, p)}</title></path>}
            {!rate && labels[j] !== undefined && <T x={X + bw / 2 - 1} y={labels[j]!} size={text.length * 7 > bw + 2 ? 10 : 12} bold>{text}</T>}
          </g>;
        })}
      </g>;
    })}
    {lined && counts.map(l => <g key={l.label}>
      <path d={path(l, y)} fill="none" strokeWidth={2.2} style={{ ...stroke("s-" + l.color), fill: "none" }} />
      {dots(l, y)}
    </g>)}
    {rate && <>
      {chart.target !== undefined && <line x1={L} x2={w - R} y1={y2(chart.target)} y2={y2(chart.target)} strokeWidth={1.5} strokeDasharray="5 4" style={stroke("muted")} />}
      <path d={path(rate, y2)} strokeWidth={2.2} style={{ ...stroke("s-" + rate.color), fill: "none" }} />
      {dots(rate, y2)}
    </>}
  </svg>;
}

/**
 * Chỗ đặt số trên từng cột của một nhóm. Số rộng hơn cột thì đứng trên cả cột bên cạnh nó chạm tới, và nhích lên khi đụng số khác; không
 * bỏ số nào, vì cột không có số thì không đọc được.
 */
export function barLabels(values: (number | undefined)[], bw: number, height: (v: number) => number, base: number) {
  const span = (j: number) => { const t = show(values[j], "Count"), W = t.length * (t.length * 7 > bw + 2 ? 5.6 : 6.8); return [bw * (j + 0.5) - W / 2, bw * (j + 0.5) + W / 2] as const; };
  const out: (number | undefined)[] = values.map(() => undefined);
  const order = values.flatMap((v, j) => v === undefined ? [] : [j]).sort((a, b) => values[a]! - values[b]!);
  for (const j of order) {
    const [a, b] = span(j);
    let at = base - Math.max(...values.map((v, k) => v !== undefined && (k === j || (bw * k + 4 < b && bw * (k + 1) - 4 > a)) ? height(v) : 0)) - 6;
    const near = order.filter(k => out[k] !== undefined && span(k)[0] < b + 2 && span(k)[1] > a - 2);
    while (near.some(k => Math.abs(out[k]! - at) < 11)) at -= 1;
    out[j] = at;
  }
  return out;
}

export type Bar = { name: string; sub?: string | undefined; figure: Figure; dim?: boolean | undefined };

/** Thanh ngang. Tỷ lệ trên 100% dừng ở mép, ghi đúng số kèm lý do. <c>heading</c> đứng trước hàng có tên trùng khóa. */
export function PlotBars({ bars, width: w, svgRef, target, label, headings = {} }: {
  bars: Bar[]; width: number; svgRef: Ref<SVGSVGElement>; target?: number | undefined; label: string; headings?: Record<number, string>;
}) {
  const longest = Math.max(...bars.map(b => Math.max(b.name.length * 7, (b.sub?.length ?? 0) * 6)), 60);
  const left = Math.min(230, Math.round(w * 0.36), longest);
  const right = 16 + Math.max(...bars.map(b => Math.max(show(b.figure.value, b.figure.unit).length * 8, parts(b.figure).length * 6.2, b.dim ? 62 : 0)), 30);
  const X = left + 12, track = Math.max(40, w - X - right);
  const percent = bars.some(b => b.figure.unit === "Percent");
  const max = percent ? 1 : Math.max(1, ...bars.map(b => b.figure.value ?? 0));
  const perLine = Math.floor(left / 6.8);
  let y = 0;
  const rows = bars.map((b, i) => {
    const names = wrap(b.name, perLine);
    const subs = b.sub ? wrap(b.sub, Math.floor(left / 6)) : [];
    const f = b.figure;
    // Lý do thiếu số, số nhập tay và lý do trên 100% viết thành dòng riêng, không cắt.
    const per = Math.floor((w - X - right) / 5.6);
    const lines = (s: string | false | undefined, color: string) => (s ? wrap(s, per).map(text => ({ text, color })) : []);
    const why = [...lines(f.value === undefined && f.reason !== NO_VALUE && f.reason, "muted"), ...lines(f.typed, "muted"), ...lines(f.over, f.wrong ? "alarm" : "muted")];
    const head = headings[i];
    if (head) y += 30;
    const top = y;
    const block = Math.max(20, names.length * 15 + subs.length * 14, 15 + (parts(f) ? 14 : 0) + (b.dim ? 14 : 0));
    y += block + why.length * 14 + 14;
    const v = f.value;
    return <g key={i}>
      {head && <T x={0} y={top - 12} anchor="start" color="muted" bold>{head}</T>}
      {names.map((n, k) => <T key={k} x={0} y={top + 13 + 15 * k} anchor="start" size={12.5}>{n}</T>)}
      {subs.map((n, k) => <T key={k} x={0} y={top + 13 + 15 * names.length + 14 * k - 1} anchor="start" size={11} color="muted">{n}</T>)}
      <rect x={X} y={top + 2} width={track} height={14} rx={4} style={fill("surface-2")} />
      {v !== undefined && v > 0 && <rect x={X} y={top + 2} width={Math.max(2, track * Math.min(1, v / max))} height={14} rx={4} opacity={b.dim ? 0.45 : 1} style={fill("s-a")}><title>{tip(b.name, label, f)}</title></rect>}
      {target !== undefined && <line x1={X + track * target} x2={X + track * target} y1={top - 2} y2={top + 20} strokeWidth={2} strokeDasharray="4 3" style={stroke("s-b")} />}
      <T x={w} y={top + 14} anchor="end" bold={v !== undefined} color={v === undefined ? "muted" : f.wrong ? "alarm" : "ink"} size={13}>{show(v, f.unit)}</T>
      {parts(f) && <T x={w} y={top + 29} anchor="end" color="muted" size={11}>{parts(f)}</T>}
      {b.dim && <T x={w} y={top + (parts(f) ? 43 : 29)} anchor="end" color="muted" size={11}>mẫu số nhỏ</T>}
      {why.map((s, k) => <T key={k} x={X} y={top + block + 11 + 14 * k} anchor="start" color={s.color} size={11}>{s.text}</T>)}
    </g>;
  });
  return <svg ref={svgRef} viewBox={`0 -4 ${w} ${Math.max(20, y)}`} width="100%" role="img" aria-label={label}>{rows}</svg>;
}
