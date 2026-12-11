"""Crimson Survey — mockup trang mở đầu HEAD (1500x950 @2x = 3000x1900).
Bản đồ dựng từ src/data/geo.json (định dạng nhị phân của app: header JSON + varint zigzag delta).
Chạy: python design/welcome/render.py  → design/welcome/welcome_mockup.png
"""
import json, math, os, sys
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
FONTS = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "src", "welcome", "fonts")
OUT = os.path.join(ROOT, "design", "welcome", "welcome_mockup.png")

W, H, SS = 3000, 1900, 2           # khung 2x, vẽ siêu mẫu thêm 2x
NAVY = (9, 27, 46)
IVORY = (232, 226, 212)
CRIMSON = (215, 20, 26)

def font(name, px):
    return ImageFont.truetype(os.path.join(FONTS, name), int(px * SS))

# ---------- giải mã hình học ----------
def load_geo():
    b = open(os.path.join(ROOT, "src", "data", "geo.json"), "rb").read()
    e = b.index(10); h = json.loads(b[:e].decode()); q = h["q"]; pos = [e + 1]
    def rd():
        c = m = 0; m = 1
        while True:
            d = b[pos[0]]; pos[0] += 1; c += (d & 127) * m; m *= 128
            if not d & 128: break
        return -(c + 1) // 2 if c % 2 else c // 2
    provinces = []
    for code, name, comms in h["p"]:
        rings = []
        for cc, cn, cs, polys in comms:
            for poly in polys:
                for D in poly:
                    F = Z = 0; ring = []
                    for _ in range(D):
                        F += rd(); Z += rd(); ring.append((F / q, Z / q))
                    rings.append((cn, ring))
        provinces.append((name, rings))
    return provinces, sum(len(c) for _, _, c in h["p"]), len(h["p"])

provinces, n_comm, n_prov = load_geo()

# ---------- phép chiếu ----------
LON0, LON1, LAT0, LAT1 = 101.9, 117.7, 6.7, 23.6
K = math.cos(math.radians(15.5))
BOX = (1540, 150, 2860, 1610)       # vùng bản đồ (toạ độ khung 3000x1900)
sx = (BOX[2] - BOX[0]) / ((LON1 - LON0) * K)
sy = (BOX[3] - BOX[1]) / (LAT1 - LAT0)
S = min(sx, sy)
mw, mh = (LON1 - LON0) * K * S, (LAT1 - LAT0) * S
OX = BOX[0] + ((BOX[2] - BOX[0]) - mw) / 2
OY = BOX[1] + ((BOX[3] - BOX[1]) - mh) / 2
def P(lon, lat):
    return ((OX + (lon - LON0) * K * S) * SS, (OY + (LAT1 - lat) * S) * SS)

# ---------- nền ----------
img = Image.new("RGB", (W * SS, H * SS), NAVY)
d = ImageDraw.Draw(img, "RGBA")

# lưới chấm đo đạc, bước 50 px, rất mờ
for gx in range(100, W - 60, 50):
    for gy in range(100, H - 150, 50):
        r = 1.1 * SS
        d.ellipse((gx * SS - r, gy * SS - r, gx * SS + r, gy * SS + r), fill=IVORY + (16,))

# ---------- bản đồ: tích lũy 3.321 xã ----------
layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
ld = ImageDraw.Draw(layer, "RGBA")
for pname, rings in provinces:
    for cn, ring in rings:
        pts = [P(x, y) for x, y in ring]
        if len(pts) >= 3:
            ld.polygon(pts, fill=IVORY + (26,), outline=IVORY + (122,), width=max(1, int(0.75 * SS)))
img.paste(layer, (0, 0), layer)
d = ImageDraw.Draw(img, "RGBA")

# vạch chia vĩ độ bên trái khung bản đồ
mono = font("IBMPlexMono-Regular.ttf", 17)
tx = (OX - 34) * SS
for lat in range(7, 24):
    y = P(LON0, lat)[1]
    long_tick = lat % 2 == 0
    d.line((tx, y, tx + (18 if long_tick else 9) * SS, y), fill=IVORY + (120 if long_tick else 60,), width=SS)
    if long_tick:
        t = f"{lat:02d}°N"
        w = d.textlength(t, font=mono)
        d.text((tx - 12 * SS - w, y - 11 * SS), t, font=mono, fill=IVORY + (130,))
# vạch chia kinh độ dưới khung
ty = (OY + mh + 26) * SS
for lon in range(102, 118):
    x = P(lon, LAT0)[0]
    long_tick = lon % 3 == 0
    d.line((x, ty, x, ty + (16 if long_tick else 8) * SS), fill=IVORY + (120 if long_tick else 60,), width=SS)
    if long_tick:
        t = f"{lon}°E"; w = d.textlength(t, font=mono)
        d.text((x - w / 2, ty + 22 * SS), t, font=mono, fill=IVORY + (130,))

# nhãn quần đảo + điểm đỏ thắm làm dấu mốc
lab = font("IBMPlexMono-Regular.ttf", 19)
def island_label(name, lon, lat, dx, dy):
    x, y = P(lon, lat)
    r = 4 * SS
    d.ellipse((x - r, y - r, x + r, y + r), fill=CRIMSON + (255,))
    d.line((x + 6 * SS, y, x + dx * SS - 8 * SS, y + dy * SS), fill=IVORY + (90,), width=SS)
    d.text((x + dx * SS, y + dy * SS - 12 * SS), name, font=lab, fill=IVORY + (190,))
island_label("QĐ. HOÀNG SA", 111.9, 16.4, 70, -60)
island_label("QĐ. TRƯỜNG SA", 114.2, 9.6, 60, 70)

# chú thích dưới bản đồ
cap = font("IBMPlexMono-Regular.ttf", 18)
caption = f"VIỆT NAM  ·  {n_prov} TỈNH/THÀNH PHỐ  ·  {n_comm:,} XÃ/PHƯỜNG/ĐẶC KHU".replace(",", ".")
cw = d.textlength(caption, font=cap)
d.text(((OX + mw) * SS - cw, (OY + mh + 92) * SS), caption, font=cap, fill=IVORY + (120,))

# ---------- cột chữ bên trái ----------
L = 160
def spaced(x, y, text, f, fill, tracking):
    for ch in text:
        d.text((x, y), ch, font=f, fill=fill)
        x += d.textlength(ch, font=f) + tracking * SS
    return x

kicker = font("IBMPlexMono-Regular.ttf", 22)
spaced(L * SS, 196 * SS, "HIV EPIDEMIC ANALYTICS DASHBOARD", kicker, IVORY + (165,), 5)

# biểu tượng ruy băng (dấu niêm) + tên lớn
ribbon_path = os.path.join(ROOT, "assets", "icon.png")
big = font("Jura-Light.ttf", 250)
hx = L * SS - 8 * SS
end = spaced(hx, 238 * SS, "HEAD", big, IVORY + (255,), 26)
if os.path.exists(ribbon_path):
    rb = Image.open(ribbon_path).convert("RGBA").resize((118 * SS, 118 * SS), Image.LANCZOS)
    img.paste(rb, (int(end + 24 * SS), int(332 * SS)), rb)
    d = ImageDraw.Draw(img, "RGBA")

d.line((L * SS, 560 * SS, (L + 140) * SS, 560 * SS), fill=CRIMSON + (255,), width=3 * SS)
serif = font("CrimsonPro-Italic.ttf", 58)
d.text((L * SS, 590 * SS), "Dashboard giám sát dịch HIV", font=serif, fill=IVORY + (235,))
small = font("IBMPlexMono-Regular.ttf", 20)
d.text((L * SS, 676 * SS), "Phân tích dữ liệu HIV INFO ngay trên máy này", font=small, fill=IVORY + (140,))

# ba bước hướng dẫn
steps = [
    ("01", "Chọn file HIV INFO", ".xlsx  ·  .xls  ·  .csv  —  xuất từ HIV INFO 4.0"),
    ("02", "Phân tích dữ liệu", "Làm sạch  ·  gộp trùng  ·  tính chỉ số"),
    ("03", "Đọc kết quả & xuất báo cáo", "Tình hình dịch  ·  Chất lượng  ·  Vấn đề  ·  Báo cáo"),
]
num = font("IBMPlexMono-Regular.ttf", 24)
ttl = font("WorkSans-Regular.ttf", 40)
sub = font("IBMPlexMono-Regular.ttf", 19)
y0, step_h, colw = 850, 172, 1140
for i, (n, t, s) in enumerate(steps):
    y = y0 + i * step_h
    d.line((L * SS, y * SS, (L + colw) * SS, y * SS), fill=IVORY + (55,), width=SS)
    d.text((L * SS, (y + 30) * SS), n, font=num, fill=CRIMSON + (255,))
    d.text(((L + 90) * SS, (y + 20) * SS), t, font=ttl, fill=IVORY + (240,))
    d.text(((L + 90) * SS, (y + 82) * SS), s, font=sub, fill=IVORY + (135,))
yb = y0 + 3 * step_h
d.line((L * SS, yb * SS, (L + colw) * SS, yb * SS), fill=IVORY + (55,), width=SS)

# dấu ngoại tuyến
oy = yb + 54
r = 6 * SS
d.ellipse(((L) * SS, (oy + 9) * SS - r, (L) * SS + 2 * r, (oy + 9) * SS + r), outline=CRIMSON + (255,), width=2 * SS)
spaced((L + 26) * SS, (oy - 2) * SS, "NGOẠI TUYẾN 100%  ·  DỮ LIỆU KHÔNG RỜI KHỎI MÁY", small, IVORY + (165,), 2)

# ---------- chân trang bản quyền ----------
fy = 1782
d.line((L * SS, fy * SS, (W - 140) * SS, fy * SS), fill=IVORY + (60,), width=SS)
foot = font("IBMPlexMono-Regular.ttf", 19)
foot_sub = font("IBMPlexMono-Regular.ttf", 16)
left_text = "© 2026 · Bản quyền thuộc Cục Phòng bệnh, với sự tham gia đóng góp của Viện Pasteur Thành phố Hồ Chí Minh, Viện Vệ sinh dịch tễ Trung ương, US.CDC"
d.text((L * SS, (fy + 26) * SS), left_text, font=foot, fill=IVORY + (170,))
dev_text = "Người phát triển: Vương Đình Anh Tú"
dw = d.textlength(dev_text, font=foot)
d.text(((W - 140) * SS - dw, (fy + 26) * SS), dev_text, font=foot, fill=IVORY + (170,))
right = "HEAD v9.17.1  ·  BẢN TỈNH"
rw = d.textlength(right, font=foot_sub)
d.text(((W - 140) * SS - rw, (fy + 58) * SS), right, font=foot_sub, fill=IVORY + (112,))

img = img.resize((W, H), Image.LANCZOS)
img.save(OUT, optimize=True)
print("saved", OUT, img.size, n_prov, n_comm)
