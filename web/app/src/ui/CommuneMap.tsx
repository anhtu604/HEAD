// Bản đồ theo xã: vẽ hình xã đã chiếu sẵn (Engine, khung 1040 × 720 của HEAD 1.0, phần bản đồ 730 × 610 tại 28, 70),
// tô màu theo chỉ số, chú thích khi trỏ, bấm xã để lọc. Hình xã lấy một lần cho mỗi tập tỉnh và giữ lại trong trang.
// Cách vẽ (ranh tỉnh, lưới xã, đảo, khung riêng, tên quần đảo): mapStrokes của work/communeMap.ts, concept BanDoToanQuoc.
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import type { Bridge } from "../bridge";
import { HATCH, mapStrokes, NO_DATA, type LegendItem, type MapShapes } from "../work/communeMap";

const shapeCache = new Map<string, MapShapes>();

/** Hình xã của tập tỉnh, lấy từ bộ nhớ của trang hoặc qua cầu nối (analysis.mapShapes); dùng cả khi vẽ ảnh bản đồ để xuất. */
export async function loadMapShapes(bridge: Bridge, key: string): Promise<MapShapes> {
  const hit = shapeCache.get(key);
  if (hit) return hit;
  const s = await bridge.call<MapShapes>("analysis.mapShapes", { key });
  // Giữ vài tập tỉnh gần nhất: địa giới, không phải dữ liệu hồ sơ.
  if (shapeCache.size >= 6) shapeCache.delete(shapeCache.keys().next().value!);
  shapeCache.set(key, s);
  return s;
}

/** Hình xã của tập tỉnh (analysis.mapShapes); null khi đang lấy hoặc lỗi. */
export function useMapShapes(bridge: Bridge, key: string | null): { shapes: MapShapes | null; error: string | null } {
  const [state, setState] = useState<{ key: string | null; shapes: MapShapes | null; error: string | null }>(() => ({
    key,
    shapes: key ? (shapeCache.get(key) ?? null) : null,
    error: null,
  }));
  useEffect(() => {
    if (!key) return;
    const hit = shapeCache.get(key);
    if (hit) {
      setState({ key, shapes: hit, error: null });
      return;
    }
    let live = true;
    setState({ key, shapes: null, error: null });
    loadMapShapes(bridge, key)
      .then((s) => {
        if (live) setState({ key, shapes: s, error: null });
      })
      .catch((e: unknown) => {
        if (live) setState({ key, shapes: null, error: e instanceof Error ? e.message : String(e) });
      });
    return () => {
      live = false;
    };
  }, [bridge, key]);
  return state.key === key ? { shapes: state.shapes, error: state.error } : { shapes: null, error: null };
}

type MapViewProps = {
  shapes: MapShapes;
  /** Màu của từng xã, theo thứ tự xã của hình. */
  fills: string[];
  label: string;
  /** Nội dung chú thích khi trỏ vào xã. */
  tip: (i: number) => ReactNode;
  /** Bấm được vào xã (có hồ sơ để lọc). */
  pickable?: ((i: number) => boolean) | undefined;
  onPick?: ((i: number) => void) | undefined;
  /** Xã đang được lọc (viền đậm). */
  picked?: ((i: number) => boolean) | undefined;
  /**
   * Lớp tỉnh: tỉnh của từng xã (unitProvinces). Không vẽ lưới xã; rê chuột lên một xã thì viền cả tỉnh của xã đó (concept
   * BanDoTinh).
   */
  groups?: number[] | null;
};

export function MapView({ shapes, fills, label, tip, pickable, onPick, picked, groups = null }: MapViewProps) {
  const pattern = `map-hatch-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const wrap = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<{ i: number; x: number; y: number } | null>(null);

  const fillOf = useCallback((i: number) => (fills[i] === HATCH ? `url(#${pattern})` : (fills[i] ?? NO_DATA)), [fills, pattern]);
  const units = useMemo(
    () =>
      mapStrokes(shapes, fillOf, 1, !groups).map((p, n) => {
        const fill = p.kind === "fill";
        return (
          <path
            key={n}
            data-i={fill ? p.i : undefined}
            d={p.d}
            fill={p.fill}
            fillRule="evenodd"
            stroke={p.stroke}
            strokeWidth={p.width}
            strokeOpacity={p.opacity === 1 ? undefined : p.opacity}
            vectorEffect="non-scaling-stroke"
            pointerEvents={fill ? undefined : "none"}
            className={fill && (pickable?.(p.i) ?? false) ? "cursor-pointer" : undefined}
          />
        );
      }),
    [shapes, fillOf, pickable, groups],
  );
  const chosen = useMemo(() => shapes.units.map((_, i) => i).filter((i) => picked?.(i)), [shapes, picked]);
  // Lớp tỉnh: các xã cùng tỉnh với xã đang trỏ. Viền màu nhấn của các xã vẽ trước, rồi tô lại các xã cùng màu để phủ nửa
  // trong của viền: chỉ còn viền quanh cả tỉnh.
  const group = hover && groups ? groups[hover.i]! : -1;
  const highlight = useMemo(() => {
    if (!groups || group < 0) return null;
    const members = groups.flatMap((g, i) => (g === group ? [i] : []));
    return (
      <g pointerEvents="none" strokeLinejoin="round">
        {members.map((i) => (
          <path key={"h" + i} d={shapes.units[i]!.d} fill="none" stroke="var(--color-brand)" strokeWidth="3" vectorEffect="non-scaling-stroke" />
        ))}
        {members.map((i) => (
          <path key={"f" + i} d={shapes.units[i]!.d} fill={fillOf(i)} fillRule="evenodd" stroke={fillOf(i)} strokeWidth="0.6" vectorEffect="non-scaling-stroke" />
        ))}
      </g>
    );
  }, [groups, group, shapes, fillOf]);

  function at(e: React.MouseEvent): number | null {
    const v = (e.target as Element).getAttribute?.("data-i");
    return v == null ? null : Number(v);
  }

  return (
    <div ref={wrap} className="relative" onMouseLeave={() => setHover(null)}>
      <svg
        viewBox="28 70 730 610"
        className="block h-auto w-full"
        role="img"
        aria-label={label}
        onMouseMove={(e) => {
          const i = at(e);
          const box = wrap.current?.getBoundingClientRect();
          setHover(i == null || !box ? null : { i, x: e.clientX - box.left, y: e.clientY - box.top });
        }}
        onClick={(e) => {
          const i = at(e);
          if (i != null && pickable?.(i)) onPick?.(i);
        }}
      >
        <defs>
          <pattern id={pattern} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" fill="var(--color-map-hatch)" />
            <line x1="0" y1="0" x2="0" y2="6" stroke="var(--color-map-hatch-line)" strokeWidth="2" />
          </pattern>
        </defs>
        {shapes.insets.map((b) => (
          <g key={b.code} aria-hidden>
            <rect x={b.x} y={b.y} width={b.w} height={b.h} rx="8" fill="var(--color-canvas)" stroke="var(--color-edge)" />
            <text x={b.x + 10} y={b.y + 18} fontSize="12" fontStyle="italic" fontWeight="700" fill="var(--color-map-label)">
              {b.title}*
            </text>
          </g>
        ))}
        <g strokeLinejoin="round">{units}</g>
        {highlight}
        <g aria-hidden pointerEvents="none" fontStyle="italic" fontWeight="700" fill="var(--color-map-label)" textAnchor="middle">
          {shapes.labels.map((l) =>
            l.kind === "sea" ? (
              <text key={l.text} x={l.x} y={l.y} fontSize="14" letterSpacing="3" opacity="0.5">
                {l.text}
              </text>
            ) : (
              <text key={l.text} x={l.x} y={l.y} fontSize="13">
                {l.text}
                {l.sub ? (
                  <tspan x={l.x} dy="13" fontSize="10.5" opacity="0.8">
                    {l.sub}
                  </tspan>
                ) : null}
              </text>
            ),
          )}
        </g>
        {chosen.map((i) => (
          <path key={"p" + i} d={shapes.units[i]!.d} fill="none" stroke="var(--color-ink)" strokeWidth="1.6" vectorEffect="non-scaling-stroke" pointerEvents="none" />
        ))}
        {hover && !groups ? (
          <path d={shapes.units[hover.i]!.d} fill="none" stroke="var(--color-brand)" strokeWidth="2" vectorEffect="non-scaling-stroke" pointerEvents="none" />
        ) : null}
      </svg>
      {hover ? (
        <div
          role="presentation"
          className="pointer-events-none absolute z-10 max-w-[260px] rounded-[10px] bg-surface px-3 py-2 text-footnote shadow-[0_4px_16px_rgba(0,42,76,0.18),inset_0_0_0_1px_var(--color-edge)]"
          style={{
            left: Math.min(hover.x + 14, (wrap.current?.clientWidth ?? 400) - 200),
            top: hover.y + 16,
          }}
        >
          {tip(hover.i)}
        </div>
      ) : null}
    </div>
  );
}

/** Chú giải rời: ô màu và nhãn, xuống dòng khi hẹp. */
export function MapLegend({ items }: { items: LegendItem[] }) {
  return (
    <div className="flex flex-wrap gap-x-3.5 gap-y-1.5 text-footnote text-muted">
      {items.map((it) => (
        <span key={it.label} className="flex items-center gap-1.5">
          {it.pattern ? (
            <svg aria-hidden width="14" height="10" className="rounded-[3px]">
              <pattern id="legend-hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="4" height="4" fill="var(--color-map-hatch)" />
                <line x1="0" y1="0" x2="0" y2="4" stroke="var(--color-map-hatch-line)" strokeWidth="1.5" />
              </pattern>
              <rect width="14" height="10" rx="3" fill="url(#legend-hatch)" stroke="var(--color-edge)" />
            </svg>
          ) : (
            <span aria-hidden className="h-2.5 w-3.5 rounded-[3px] shadow-[inset_0_0_0_1px_var(--color-divider)]" style={{ background: it.fill }} />
          )}
          {it.label}
        </span>
      ))}
    </div>
  );
}
