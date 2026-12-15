// Hình nền nửa sản phẩm của các màn tài khoản (concept docs/concept/DangNhap.html): ánh sáng từ góc trên trái, góc dưới phải
// sáng nhẹ, viền tối ở các góc. Bản đồ Việt Nam (15/12/2026) nằm trong dòng chảy của AuthLayout chứ không ở đây, để luôn tránh
// thẻ lấn sang nửa trái và không bị cắt ở cửa sổ hẹp. Chỉ dùng màu của bảng màu nên tự theo giao diện sáng, tối.
import { useId } from "react";
/** Khung bo góc của góc dưới phải (AuthEcho), tọa độ 44 × 44. */
const FRAME = { x: 1, y: 1, size: 42, rx: 13 };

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
      </defs>
      <rect width="520" height="780" fill={`url(#${id}h)`} />
      <rect width="520" height="780" fill={`url(#${id}l)`} />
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
