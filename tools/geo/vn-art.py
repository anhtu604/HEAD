"""Sinh web/app/src/ui/vietnamMapData.ts: bản đồ Việt Nam nét đơn giản (34 tỉnh, quần đảo Hoàng Sa, Trường Sa) cho hình nền màn
đăng nhập và màn chọn tuyến.

Nguồn: địa giới xã của HEAD (src/Head.Engine/Data/geo.json, định dạng như Head.Engine.Geo.CommuneShapes). Các xã gộp theo tỉnh,
làm đơn giản (sai số 0,02 độ), chiếu phẳng (kinh độ nhân cos 16°, 40 đơn vị một độ). Hai đặc khu Hoàng Sa, Trường Sa vẽ bằng
chấm tại tâm từng đảo, gộp các đảo gần nhau. Đây là hình minh họa, không dùng để tính toán.

Chạy: python tools/geo/vn-art.py (cần shapely).
"""
import json
import math
from pathlib import Path

from shapely.geometry import Polygon
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "src" / "Head.Engine" / "Data" / "geo.json"
OUT = ROOT / "web" / "app" / "src" / "ui" / "vietnamMapData.ts"
TOL = 0.02
K = math.cos(math.radians(16))


def load(path):
    raw = path.read_bytes()
    nl = raw.index(b"\n")
    head = json.loads(raw[:nl].decode("utf-8"))
    q, data, pos = head["q"], raw[nl + 1 :], 0

    def nxt():
        nonlocal pos
        r = sh = 0
        while True:
            b = data[pos]
            pos += 1
            r |= (b & 0x7F) << sh
            sh += 7
            if b < 0x80:
                break
        return (r >> 1) ^ (-(r & 1))

    provinces = []
    for code, name, communes in head["p"]:
        cs = []
        for c in communes:
            polys = []
            for poly in c[3]:
                rings = []
                for n in poly:
                    x = y = 0
                    pts = []
                    for _ in range(n):
                        x += nxt()
                        y += nxt()
                        pts.append((x / q, y / q))
                    rings.append(pts)
                polys.append(rings)
            cs.append((c[1], polys))
        provinces.append((str(code).zfill(2), name, cs))
    assert pos == len(data)
    return provinces


def proj(lon, lat):
    return (round((lon - 102.0) * K * 40, 1), round((23.5 - lat) * 40, 1))


def main():
    provinces, islands = [], {"hs": {}, "ts": {}}
    for code, name, communes in load(SRC):
        shapes = []
        for cname, polys in communes:
            for rings in polys:
                if len(rings[0]) < 3:
                    continue
                if "Hoàng Sa" in cname or "Trường Sa" in cname:
                    xs = [a for a, _ in rings[0]]
                    ys = [b for _, b in rings[0]]
                    x, y = proj(sum(xs) / len(xs), sum(ys) / len(ys))
                    islands["hs" if "Hoàng Sa" in cname else "ts"][(round(x / 6), round(y / 6))] = (x, y)
                    continue
                shapes.append(Polygon(rings[0], [h for h in rings[1:] if len(h) >= 3]).buffer(0))
        u = unary_union(shapes).buffer(0.002).buffer(-0.002).simplify(TOL, preserve_topology=True)
        parts = [u] if u.geom_type == "Polygon" else list(u.geoms)
        d = ""
        for g in parts:
            if g.area < TOL * TOL * 4:
                continue
            pts = [proj(x, y) for x, y in g.exterior.coords][:-1]
            d += "M" + "L".join(f"{x:g} {y:g}" for x, y in pts) + "Z"
        provinces.append((code, name, d))

    lines = [
        "// Sinh bởi tools/geo/vn-art.py từ src/Head.Engine/Data/geo.json; không sửa tay.",
        "// Bản đồ Việt Nam nét đơn giản cho hình nền (34 tỉnh, quần đảo Hoàng Sa, Trường Sa); không dùng để tính toán.",
        "",
        "/** Khung chứa cả đất liền và hai quần đảo (đơn vị: 40 một độ vĩ). */",
        'export const VN_VIEWBOX = "-4 -4 600 676";',
        "",
        "/** Tỉnh: mã hai chữ số, tên, đường viền đã làm đơn giản. */",
        "export const VN_PROVINCES: readonly (readonly [code: string, name: string, d: string])[] = [",
    ]
    for code, name, d in provinces:
        lines.append(f"  [{json.dumps(code)}, {json.dumps(name, ensure_ascii=False)}, {json.dumps(d)}],")
    lines.append("];")
    for key, label in (("hs", "HOANG_SA"), ("ts", "TRUONG_SA")):
        pts = sorted(islands[key].values())
        lines += ["", f"/** Đảo của quần đảo {'Hoàng Sa' if key == 'hs' else 'Trường Sa'} (tâm, đã gộp đảo gần nhau). */",
                  f"export const VN_{label}: readonly (readonly [number, number])[] = [" + ", ".join(f"[{x:g}, {y:g}]" for x, y in pts) + "];"]
    OUT.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("written:", OUT, OUT.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
