// Bản đồ Việt Nam làm hình minh họa (màn tài khoản, màn chọn tuyến): 34 tỉnh nét mảnh, hai quần đảo Hoàng Sa, Trường Sa có
// tên. Màu theo token nên tự theo nền; tỉnh trong `highlight` tô đậm hơn. Chỉ là hình minh họa (aria-hidden), số liệu theo xã
// vẫn ở bản đồ của màn Tình hình dịch.
import { VN_HOANG_SA, VN_PROVINCES, VN_TRUONG_SA, VN_VIEWBOX } from "./vietnamMapData";

type Tone = { fill: string; stroke: string; hi: string; island: string; label: string };

/** Trên thanh màu (rail): nét và chữ sáng; trên nền sáng: nét xanh. */
const TONES: Record<"rail" | "light", Tone> = {
  rail: {
    fill: "color-mix(in srgb, var(--color-brand-pale) 10%, transparent)",
    stroke: "color-mix(in srgb, var(--color-brand-pale) 55%, transparent)",
    hi: "color-mix(in srgb, var(--color-brand-pale) 42%, transparent)",
    island: "color-mix(in srgb, var(--color-brand-pale) 85%, transparent)",
    label: "color-mix(in srgb, var(--color-on-rail) 72%, transparent)",
  },
  light: {
    fill: "color-mix(in srgb, var(--color-brand) 6%, transparent)",
    stroke: "color-mix(in srgb, var(--color-brand) 35%, transparent)",
    hi: "color-mix(in srgb, var(--color-brand) 30%, transparent)",
    island: "color-mix(in srgb, var(--color-brand) 70%, transparent)",
    label: "var(--color-muted)",
  },
};

export function VietnamMap({
  tone = "rail",
  highlight = [],
  className,
  x,
  y,
  width,
  height,
  labelSize = 15,
}: {
  tone?: "rail" | "light";
  highlight?: readonly string[];
  className?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  /** Cỡ chữ nhãn quần đảo, theo đơn vị viewBox (rộng 600). Tăng khi bản đồ hiển thị nhỏ. */
  labelSize?: number;
}) {
  const t = TONES[tone];
  const on = new Set(highlight.map((c) => c.padStart(2, "0")));
  return (
    <svg viewBox={VN_VIEWBOX} aria-hidden className={className} x={x} y={y} width={width} height={height} preserveAspectRatio="xMidYMid meet">
      <g strokeWidth="0.9" strokeLinejoin="round">
        {VN_PROVINCES.map(([code, , d]) => (
          <path key={code} d={d} fill={on.has(code) ? t.hi : t.fill} stroke={t.stroke} className="transition-[fill] duration-300" />
        ))}
      </g>
      <g fill={t.island}>
        {[...VN_HOANG_SA, ...VN_TRUONG_SA].map(([cx, cy]) => (
          <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="1.7" />
        ))}
      </g>
      <g fill={t.label} fontSize={labelSize} fontWeight="600" style={{ fontFamily: "var(--font-sans)" }}>
        <text x="350" y="246">QĐ. Hoàng Sa</text>
        <text x="420" y="462">QĐ. Trường Sa</text>
      </g>
    </svg>
  );
}
