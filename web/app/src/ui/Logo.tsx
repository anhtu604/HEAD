// Logo HEAD: ruy băng đỏ (chủ dự án cung cấp 15/12/2026) trên ô bo góc nền trắng, cùng dáng với icon của ứng dụng
// (tools/icon/make_icons.py dựng icon và ảnh ui/assets/ribbon.png). Ô trắng giữ ruy băng đỏ tách khỏi nền xanh.
// Cỡ nhỏ (≤ 32 px) dùng bản đơn giản không có biểu đồ, vẽ bằng ba đa giác phẳng; tọa độ theo ảnh gốc 1338×2000 và phải
// trùng với SIMPLE_BACK, SIMPLE_SHADE, SIMPLE_FRONT trong tools/icon/make_icons.py.
import ribbon from "./assets/ribbon.png";

const SIMPLE_MAX = 32;
const BACK = "530,1870 620,1075 650,700 645,330 620,230 540,130 400,55 270,40 370,150 420,280 440,520 440,850 400,870 230,1585";
const SHADE = "400,870 620,1040 615,1110 390,935";
const FRONT = "270,40 150,90 105,180 95,300 100,450 130,560 400,870 1195,1480 1245,1115 160,285 190,230 260,170 370,150";

export function Logo({ size = 32 }: { size?: number }) {
  const art = size * 0.8;
  return (
    <span
      aria-hidden
      className="grid flex-none place-items-center bg-white shadow-[0_0_0_1px_rgb(0_0_0/0.06)]"
      style={{ width: size, height: size, borderRadius: size * 0.24 }}
    >
      {size <= SIMPLE_MAX ? (
        <svg viewBox="95 40 1150 1830" height={art} width={(art * 1150) / 1830}>
          <polygon points={BACK} fill="#b01820" />
          <polygon points={SHADE} fill="#820e16" />
          <polygon points={FRONT} fill="#de282e" />
        </svg>
      ) : (
        <img src={ribbon} alt="" draggable={false} style={{ height: art }} className="w-auto select-none" />
      )}
    </span>
  );
}
