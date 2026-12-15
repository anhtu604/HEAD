"""Dựng icon của HEAD từ logo ruy băng đỏ (tools/icon/ribbon.webp, chủ dự án cung cấp 15/12/2026).

Icon là ô bo góc nền trắng, ruy băng đặt giữa. Ruy băng cao hơn rộng (tỉ lệ khoảng 2:3) nên chiều cao quyết định cỡ.
Chi tiết biểu đồ trên ruy băng chỉ đọc được từ khoảng 64 px, nên cỡ 16–48 px dùng bản đơn giản (duyệt 15/12/2026): dáng
ruy băng vẽ lại bằng hai đa giác phẳng theo đúng ảnh gốc (SIMPLE_BACK, SIMPLE_FRONT, tọa độ theo ảnh gốc 1338×2000),
không có biểu đồ. Cùng các đa giác này có trong giao diện (web/app/src/ui/Logo.tsx), sửa một nơi thì sửa cả hai.
Cỡ nhỏ lề hẹp hơn để ruy băng to nhất có thể. Mỗi cỡ thu nhỏ thẳng từ ảnh gốc hoặc từ bản vẽ cỡ lớn (LANCZOS).

Tệp ra:
  src/Head.App/Assets/head.ico        Windows: HEAD.exe (ApplicationIcon) và cửa sổ; 16, 20, 24, 32, 40, 48, 64, 128, 256 px
  src/Head.App/Assets/head.png        Ubuntu: cửa sổ (GTK); 256 px
  src/Head.App/Assets/head-1024.png   Ảnh cỡ lớn (trình cài, tài liệu)
  src/Head.App/Assets/head.icns       macOS: lề theo lưới icon của macOS
  web/app/src/ui/assets/ribbon.png    Ruy băng nền trong suốt cho giao diện (cao 192 px)

Chạy: python tools/icon/make_icons.py (cần Pillow có hỗ trợ WebP).
"""
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "src" / "Head.App" / "Assets"
WEB = ROOT / "web" / "app" / "src" / "ui" / "assets"
SOURCE = Path(__file__).with_name("ribbon.webp")

TILE = (255, 255, 255, 255)
SIMPLE_MAX = 48

# Bản đơn giản: dải sau (chân trái và nửa phải vòng), dải bóng dưới dải trước, dải trước (nửa trái vòng và chân phải).
SIMPLE_BACK = [(530, 1870), (620, 1075), (650, 700), (645, 330), (620, 230), (540, 130), (400, 55), (270, 40), (370, 150),
               (420, 280), (440, 520), (440, 850), (400, 870), (230, 1585)]
SIMPLE_SHADE = [(400, 870), (620, 1040), (615, 1110), (390, 935)]
SIMPLE_FRONT = [(270, 40), (150, 90), (105, 180), (95, 300), (100, 450), (130, 560), (400, 870), (1195, 1480), (1245, 1115),
                (160, 285), (190, 230), (260, 170), (370, 150)]
BACK_RED = (176, 24, 32, 255)
SHADE_RED = (130, 14, 22, 255)
FRONT_RED = (222, 40, 46, 255)
WINDOWS_SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256]


def ribbon():
    img = Image.open(SOURCE).convert("RGBA")
    return img.crop(img.getchannel("A").point(lambda a: 255 if a > 8 else 0).getbbox())


def simple_ribbon(height=1024):
    """Bản đơn giản, đã cắt sát, cao `height` px."""
    k = 4 * height / 1830  # vẽ gấp 4 lần rồi thu nhỏ; 1830 là chiều cao ruy băng trong ảnh gốc
    img = Image.new("RGBA", (round(1338 * k), round(2000 * k)), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    for poly, color in ((SIMPLE_BACK, BACK_RED), (SIMPLE_SHADE, SHADE_RED), (SIMPLE_FRONT, FRONT_RED)):
        d.polygon([(x * k, y * k) for x, y in poly], fill=color)
    img = img.crop(img.getbbox())
    return img.resize((round(height * img.width / img.height), height), Image.LANCZOS)


def style(size, mac=False):
    """(lề ô so với cạnh, chiều cao ruy băng so với ô)."""
    if mac:
        return 0.10, 0.80
    if size <= 24:
        return 0.0, 0.92
    if size <= 48:
        return 0.03, 0.86
    return 0.05, 0.80


def render(src, size, mac=False, ss=4, simple=None):
    margin_frac, fill = style(size, mac)
    S = size * ss
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    margin = margin_frac * S
    side = S - 2 * margin
    ImageDraw.Draw(img).rounded_rectangle((margin, margin, S - margin, S - margin), radius=0.225 * side, fill=TILE)
    if simple is not None and size <= SIMPLE_MAX:
        src = simple
    h = round(side * fill)
    w = round(h * src.width / src.height)
    art = src.resize((w, h), Image.LANCZOS)
    img.alpha_composite(art, (round((S - w) / 2), round((S - h) / 2)))
    return img.resize((size, size), Image.LANCZOS)


def main():
    src = ribbon()
    simple = simple_ribbon()
    OUT.mkdir(parents=True, exist_ok=True)
    frames = {s: render(src, s, simple=simple) for s in WINDOWS_SIZES}
    largest = frames[256]
    largest.save(
        OUT / "head.ico",
        format="ICO",
        sizes=[(s, s) for s in WINDOWS_SIZES],
        append_images=[frames[s] for s in WINDOWS_SIZES if s != 256],
    )
    largest.save(OUT / "head.png", optimize=True)
    render(src, 1024).save(OUT / "head-1024.png", optimize=True)
    mac = render(src, 1024, mac=True)
    mac.save(OUT / "head.icns", format="ICNS", append_images=[render(src, s, mac=True, simple=simple) for s in (16, 32, 64, 128, 256, 512)])
    WEB.mkdir(parents=True, exist_ok=True)
    h = 192
    src.resize((round(h * src.width / src.height), h), Image.LANCZOS).save(WEB / "ribbon.png", optimize=True)
    print("written:", ", ".join(p.name for p in sorted(OUT.iterdir())), "+ ribbon.png")


if __name__ == "__main__":
    main()
