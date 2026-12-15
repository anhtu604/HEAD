// Hình nền nửa sản phẩm của các màn tài khoản (concept docs/concept/DangNhap.html, phong cách loop, duyệt 15/12/2026).
// Vẽ từ chính biểu tượng HEAD (Mark): khung bo góc đồng tâm, nhạt và mảnh dần ra ngoài; một đường nhịp đập chạy ra ngoài
// khung; ánh sáng từ góc trên trái, góc dưới phải sáng nhẹ, viền tối ở các góc; vài chấm nhỏ ở đỉnh nhịp đập.
// Chỉ dùng màu của bảng màu (brand-soft, brand-pale) nên tự theo giao diện sáng, tối. "slice": cắt chứ không bóp méo.
import { useId } from "react";

/** Đường nhịp đập của biểu tượng, kéo dài hai đầu ra ngoài khung (tọa độ 44 × 44 của Mark). */
const PULSE = "M-160 25H16l3-8 5 14 4-10 2 4H220";
const FRAME = { x: 1, y: 1, size: 42, rx: 13 };
const SUBJECT = { x: 214, y: 500, turn: -12, scale: 7.2 };

/** Khung đồng tâm: cỡ, nét trước khi phóng, độ đậm. Nét giảm nhanh hơn độ đậm để khung xa vừa nhạt vừa mảnh. */
const RINGS: readonly [number, number, number][] = [
  [7.2, 2.4, 0.5],
  [10.4, 2, 0.26],
  [14.2, 1.7, 0.15],
  [18.8, 1.4, 0.08],
];

/** Chấm nhỏ ở đỉnh nhịp đập và quanh khung (tọa độ của Mark). */
const MOTES: readonly [number, number, number, number][] = [
  [19, 17, 3.4, 0.55],
  [24, 31, 2.6, 0.4],
  [28, 21, 2.2, 0.32],
  [-4, 25, 1.8, 0.22],
  [44, 6, 1.6, 0.2],
  [6, 44, 1.8, 0.18],
];

const at = (x: number, y: number) => {
  const a = (SUBJECT.turn * Math.PI) / 180;
  const dx = (x - 22) * SUBJECT.scale;
  const dy = (y - 22) * SUBJECT.scale;
  return { cx: SUBJECT.x + dx * Math.cos(a) - dy * Math.sin(a), cy: SUBJECT.y + dx * Math.sin(a) + dy * Math.cos(a) };
};

const place = (scale: number) => `translate(${SUBJECT.x} ${SUBJECT.y}) rotate(${SUBJECT.turn}) scale(${scale}) translate(-22 -22)`;

export function AuthArtwork() {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  return (
    <svg viewBox="0 0 520 780" preserveAspectRatio="xMidYMid slice" aria-hidden className="absolute inset-0 -z-10 size-full" fill="none">
      <defs>
        <radialGradient id={`${id}h`} cx="0.16" cy="0.1" r="0.95">
          <stop offset="0" stopColor="var(--color-brand-soft)" stopOpacity="0.4" />
          <stop offset="0.55" stopColor="var(--color-brand-soft)" stopOpacity="0.08" />
          <stop offset="1" stopColor="var(--color-brand-soft)" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${id}l`} cx="0.95" cy="0.92" r="0.8">
          <stop offset="0" stopColor="var(--color-brand-pale)" stopOpacity="0.18" />
          <stop offset="1" stopColor="var(--color-brand-pale)" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${id}e`} cx="0.4" cy="0.42" r="0.78">
          <stop offset="0.45" stopColor="#000000" stopOpacity="0" />
          <stop offset="1" stopColor="#000000" stopOpacity="0.22" />
        </radialGradient>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--color-brand-pale)" stopOpacity="0.95" />
          <stop offset="0.5" stopColor="var(--color-brand-soft)" stopOpacity="0.55" />
          <stop offset="1" stopColor="var(--color-brand-soft)" stopOpacity="0.08" />
        </linearGradient>
        <linearGradient id={`${id}p`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="var(--color-brand-pale)" stopOpacity="0" />
          <stop offset="0.35" stopColor="var(--color-brand-pale)" stopOpacity="0.9" />
          <stop offset="0.6" stopColor="var(--color-brand-pale)" stopOpacity="0.75" />
          <stop offset="1" stopColor="var(--color-brand-pale)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="520" height="780" fill={`url(#${id}h)`} />
      <rect width="520" height="780" fill={`url(#${id}l)`} />
      {RINGS.map(([scale, width, ink]) => (
        <g key={scale} transform={place(scale)} opacity={ink}>
          <rect x={FRAME.x} y={FRAME.y} width={FRAME.size} height={FRAME.size} rx={FRAME.rx} stroke={`url(#${id}s)`} strokeWidth={width / scale} />
        </g>
      ))}
      <g transform={place(SUBJECT.scale)} opacity={0.7}>
        <path d={PULSE} stroke={`url(#${id}p)`} strokeWidth={2.6 / SUBJECT.scale} strokeLinecap="round" strokeLinejoin="round" />
      </g>
      {MOTES.map(([x, y, r, ink]) => {
        const p = at(x, y);
        return <circle key={`${x}-${y}`} cx={p.cx} cy={p.cy} r={r} fill="var(--color-brand-pale)" fillOpacity={ink} />;
      })}
      <rect width="520" height="780" fill={`url(#${id}e)`} />
    </svg>
  );
}

/** Cùng khung đó, rất nhạt, ở góc dưới phải của trang (chỉ khi hai nửa), để góc trống có ánh sáng thay vì để không. */
export function AuthEcho() {
  return (
    <svg viewBox="0 0 560 420" preserveAspectRatio="xMaxYMax slice" aria-hidden className="pointer-events-none absolute right-0 bottom-0 hidden h-[56%] w-[42%] md:block" fill="none">
      {(
        [
          [14, 2.2, 0.1],
          [20, 1.8, 0.055],
          [27, 1.5, 0.03],
        ] as const
      ).map(([scale, width, ink]) => (
        <g key={scale} transform={`translate(600 470) rotate(-12) scale(${scale}) translate(-22 -22)`} opacity={ink}>
          <rect x={FRAME.x} y={FRAME.y} width={FRAME.size} height={FRAME.size} rx={FRAME.rx} stroke="var(--color-brand)" strokeWidth={width / scale} />
        </g>
      ))}
    </svg>
  );
}
