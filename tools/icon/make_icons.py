"""Dựng icon của HEAD (phương án A, duyệt 15/12/2026): ô bo góc nền xanh CDC (#005eaa), đường nhịp đập màu trắng.

Đường nhịp đập lấy từ biểu tượng Mark của giao diện (web/app/src/ui/icons.tsx, khung 44). Cỡ nhỏ (16–32 px) vẽ riêng:
lề hẹp hơn, đường nhịp đập to và dày hơn để vẫn đọc được trên thanh tác vụ. Mỗi cỡ vẽ ở độ phân giải gấp 8 lần rồi thu nhỏ.

Tệp ra (src/Head.App/Assets):
  head.ico        Windows: tệp chạy HEAD.exe (ApplicationIcon) và cửa sổ; 16, 20, 24, 32, 40, 48, 64, 128, 256 px
  head.png        Ubuntu: cửa sổ (GTK); 256 px
  head-1024.png   Ảnh gốc cỡ lớn (trình cài, tài liệu)
  head.icns       macOS: dùng khi đóng gói ứng dụng (giai đoạn P5); lề theo lưới icon của macOS

Chạy: python tools/icon/make_icons.py (cần Pillow). Không có dữ liệu nào ngoài hình vẽ.
"""
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "src" / "Head.App" / "Assets"

BLUE = (0, 94, 170, 255)
WHITE = (255, 255, 255, 255)

# Đường nhịp đập của Mark (khung 44); tâm của đường ở (22, 24).
PULSE = [(9, 25), (16, 25), (19, 17), (24, 31), (28, 21), (30, 25), (35, 25)]
PULSE_CENTER = (22, 24)

WINDOWS_SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256]


def style(size, mac=False):
    """(lề so với cạnh, độ phóng đường nhịp đập so với Mark, độ dày nét theo khung 44)."""
    if mac:
        return 0.10, 1.0, 3.2
    if size <= 20:
        return 0.0, 1.30, 4.8
    if size <= 24:
        return 0.02, 1.25, 4.4
    if size <= 32:
        return 0.03, 1.18, 4.0
    if size <= 48:
        return 0.05, 1.10, 3.6
    return 0.06, 1.05, 3.4


def render(size, mac=False, ss=8):
    margin_frac, spread, width = style(size, mac)
    S = size * ss
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    margin = margin_frac * S
    side = S - 2 * margin
    d.rounded_rectangle((margin, margin, S - margin, S - margin), radius=0.225 * side, fill=BLUE)

    # Khung 44 của Mark ứng với ô nền; đường nhịp đập phóng quanh tâm của nó, đặt vào giữa ô.
    k = side / 44 * spread
    cx = cy = S / 2
    w = width * side / 44
    if size <= 48 and not mac:
        # Canh nét ngang vào lưới điểm ảnh của cỡ thật: độ dày tròn số điểm ảnh, đường giữa nét nằm trên mép điểm ảnh (nét
        # chẵn) hoặc giữa điểm ảnh (nét lẻ), để nét không nhòe sang hai hàng.
        px = max(1, round(w / ss))
        w = px * ss
        base = cy + (PULSE[0][1] - PULSE_CENTER[1]) * k
        target = (round(base / ss - px / 2) + px / 2) * ss
        cy += target - base
    pts = [(cx + (x - PULSE_CENTER[0]) * k, cy + (y - PULSE_CENTER[1]) * k) for x, y in PULSE]
    d.line(pts, fill=WHITE, width=round(w), joint="curve")
    r = w / 2
    for x, y in (pts[0], pts[-1]):
        d.ellipse((x - r, y - r, x + r, y + r), fill=WHITE)
    return img.resize((size, size), Image.LANCZOS)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    frames = {s: render(s) for s in WINDOWS_SIZES}
    largest = frames[256]
    largest.save(
        OUT / "head.ico",
        format="ICO",
        sizes=[(s, s) for s in WINDOWS_SIZES],
        append_images=[frames[s] for s in WINDOWS_SIZES if s != 256],
    )
    largest.save(OUT / "head.png")
    render(1024).save(OUT / "head-1024.png")
    mac = render(1024, mac=True)
    mac.save(OUT / "head.icns", format="ICNS", append_images=[render(s, mac=True) for s in (16, 32, 64, 128, 256, 512)])
    print("written:", ", ".join(p.name for p in sorted(OUT.iterdir())))


if __name__ == "__main__":
    main()
