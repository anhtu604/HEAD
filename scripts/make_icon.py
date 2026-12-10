#!/usr/bin/env python3
"""Generate Red Ribbon SVG, PNG, favicon, and multi-size ICO icon assets.

Single source of truth: the ribbon geometry is declared once as exact SVG
cubic-Bezier paths on a 512x512 coordinate canvas, exported directly to
SVG files and rasterized at 2048x2048 with Pillow for smooth anti-aliasing.
"""

from __future__ import annotations

import math
from pathlib import Path
from typing import Iterable, List, Sequence, Tuple

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ASSETS_DIR = ROOT / "assets"

CANVAS_SIZE = 512
SUPERSAMPLE_SIZE = 2048  # 4x supersampling for crisp anti-aliasing
BEZIER_STEPS = 96

COLOR_FRONT = "#D7141A"
COLOR_BACK = "#9E0E13"

ICO_SIZES: List[Tuple[int, int]] = [
    (16, 16),
    (24, 24),
    (32, 32),
    (48, 48),
    (64, 64),
    (128, 128),
    (256, 256),
]

Point = Tuple[float, float]
Cubic = Tuple[Point, Point, Point, Point]
PathCmd = Tuple[object, ...]


def _lerp(a: Point, b: Point, t: float) -> Point:
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)


def _split_cubic(seg: Cubic, t: float) -> Tuple[Cubic, Cubic]:
    """Exact de Casteljau subdivision of a cubic Bezier at parameter t."""
    p0, p1, p2, p3 = seg
    q0 = _lerp(p0, p1, t)
    q1 = _lerp(p1, p2, t)
    q2 = _lerp(p2, p3, t)
    r0 = _lerp(q0, q1, t)
    r1 = _lerp(q1, q2, t)
    s0 = _lerp(r0, r1, t)
    return (p0, q0, r0, s0), (s0, r1, q2, p3)


def _rev_cubic(seg: Cubic) -> Cubic:
    return (seg[3], seg[2], seg[1], seg[0])


def _r(val: float) -> float:
    """Round coordinate to 1 decimal place so SVG and raster share exact values."""
    return round(val, 1)


def _round_cmd(cmd: PathCmd) -> PathCmd:
    op = cmd[0]
    if op == "Z":
        return ("Z",)
    return (op, *(_r(float(v)) for v in cmd[1:]))


def build_ribbon_paths() -> List[Tuple[str, List[PathCmd]]]:
    """Declare the Red Ribbon geometry once on a 512x512 canvas.

    Returns ordered (fill_hex, path_commands) layers from back to front:
      1. Back strand (#9E0E13): bottom-left tail -> behind crossover -> right loop -> top arch
      2. Front strand (#D7141A): wraps smoothly over top arch -> left loop -> over crossover -> bottom-right tail
    """
    cx = 256.0
    k = 0.55228475  # cubic Bezier circular-arc constant

    top_outer_y = 36.0
    top_inner_y = 110.0
    outer_w = 140.0
    inner_w = 66.0
    shoulder_y = 172.0
    inner_y = 174.0
    hole_bot_y = 278.0
    tail_outer_x = 154.0
    tail_outer_y = 424.0
    tail_inner_x = 96.0
    tail_inner_y = 476.0

    # Top outer elliptical arches (symmetric across x = 256)
    rx_o, ry_o = outer_w, shoulder_y - top_outer_y
    r_outer_top: Cubic = (
        (cx, top_outer_y),
        (cx + rx_o * k, top_outer_y),
        (cx + rx_o, shoulder_y - ry_o * k),
        (cx + rx_o, shoulder_y),
    )
    l_outer_top: Cubic = (
        (cx, top_outer_y),
        (cx - rx_o * k, top_outer_y),
        (cx - rx_o, shoulder_y - ry_o * k),
        (cx - rx_o, shoulder_y),
    )

    # Top inner teardrop arches
    rx_i, ry_i = inner_w, inner_y - top_inner_y
    r_inner_top: Cubic = (
        (cx, top_inner_y),
        (cx + rx_i * k, top_inner_y),
        (cx + rx_i, inner_y - ry_i * k),
        (cx + rx_i, inner_y),
    )
    l_inner_top: Cubic = (
        (cx, top_inner_y),
        (cx - rx_i * k, top_inner_y),
        (cx - rx_i, inner_y - ry_i * k),
        (cx - rx_i, inner_y),
    )

    # Outer descending legs (C1 vertical tangent at shoulder_y -> bottom tail inner corner)
    r_outer_down: Cubic = (
        (cx + outer_w, shoulder_y),
        (cx + outer_w, shoulder_y + 88.0),
        (cx + 42.0, 338.0),
        (cx - tail_inner_x, tail_inner_y),
    )
    l_outer_down: Cubic = (
        (cx - outer_w, shoulder_y),
        (cx - outer_w, shoulder_y + 88.0),
        (cx - 42.0, 338.0),
        (cx + tail_inner_x, tail_inner_y),
    )

    # Inner teardrop lower edges continuing smoothly through crossover to tail outer corners
    tx, ty = -46.0, 52.0
    r_inner_to_cross: Cubic = (
        (cx + inner_w, inner_y),
        (cx + inner_w, inner_y + 44.0),
        (cx - tx * 0.72, hole_bot_y - ty * 0.72),
        (cx, hole_bot_y),
    )
    r_cross_to_tail: Cubic = (
        (cx, hole_bot_y),
        (cx + tx * 0.85, hole_bot_y + ty * 0.85),
        (cx - tail_outer_x + 42.0, tail_outer_y - 46.0),
        (cx - tail_outer_x, tail_outer_y),
    )
    l_inner_to_cross: Cubic = (
        (cx - inner_w, inner_y),
        (cx - inner_w, inner_y + 44.0),
        (cx + tx * 0.72, hole_bot_y - ty * 0.72),
        (cx, hole_bot_y),
    )
    l_cross_to_tail: Cubic = (
        (cx, hole_bot_y),
        (cx - tx * 0.85, hole_bot_y + ty * 0.85),
        (cx + tail_outer_x - 42.0, tail_outer_y - 46.0),
        (cx + tail_outer_x, tail_outer_y),
    )

    # Layer 1: Back strand (#9E0E13)
    s1 = _rev_cubic(r_cross_to_tail)
    s2 = _rev_cubic(r_inner_to_cross)
    s3 = _rev_cubic(r_inner_top)
    back_cmds: List[PathCmd] = [
        ("M", *s1[0]),
        ("C", *s1[1], *s1[2], *s1[3]),
        ("C", *s2[1], *s2[2], *s2[3]),
        ("C", *s3[1], *s3[2], *s3[3]),
        ("L", *r_outer_top[0]),
        ("C", *r_outer_top[1], *r_outer_top[2], *r_outer_top[3]),
        ("C", *r_outer_down[1], *r_outer_down[2], *r_outer_down[3]),
        ("Z",),
    ]

    # Layer 2: Front strand (#D7141A) wrapping cleanly over the top crown fold
    fold_t_outer = 0.42
    fold_t_inner = 0.76
    fold_bulge = -15.0

    outer_wrap, _ = _split_cubic(r_outer_top, fold_t_outer)
    inner_wrap, _ = _split_cubic(r_inner_top, fold_t_inner)
    p_out = outer_wrap[3]
    p_in = inner_wrap[3]

    fdx, fdy = p_in[0] - p_out[0], p_in[1] - p_out[1]
    flen = math.hypot(fdx, fdy) or 1.0
    fnx, fny = -fdy / flen, fdx / flen
    fold_c1 = (p_out[0] + fdx * 0.33 + fnx * fold_bulge, p_out[1] + fdy * 0.33 + fny * fold_bulge)
    fold_c2 = (p_out[0] + fdx * 0.67 + fnx * fold_bulge, p_out[1] + fdy * 0.67 + fny * fold_bulge)

    ow_rev = _rev_cubic(outer_wrap)
    lct_rev = _rev_cubic(l_cross_to_tail)
    lic_rev = _rev_cubic(l_inner_to_cross)
    lit_rev = _rev_cubic(l_inner_top)
    front_cmds: List[PathCmd] = [
        ("M", *p_out),
        ("C", *ow_rev[1], *ow_rev[2], *ow_rev[3]),
        ("C", *l_outer_top[1], *l_outer_top[2], *l_outer_top[3]),
        ("C", *l_outer_down[1], *l_outer_down[2], *l_outer_down[3]),
        ("L", *l_cross_to_tail[3]),
        ("C", *lct_rev[1], *lct_rev[2], *lct_rev[3]),
        ("C", *lic_rev[1], *lic_rev[2], *lic_rev[3]),
        ("C", *lit_rev[1], *lit_rev[2], *lit_rev[3]),
        ("C", *inner_wrap[1], *inner_wrap[2], *inner_wrap[3]),
        ("C", *fold_c2, *fold_c1, *p_out),
        ("Z",),
    ]

    return [
        (COLOR_BACK, [_round_cmd(c) for c in back_cmds]),
        (COLOR_FRONT, [_round_cmd(c) for c in front_cmds]),
    ]


def _fmt_num(val: float) -> str:
    s = f"{val:.1f}"
    return s[:-2] if s.endswith(".0") else s


def cmds_to_svg_d(cmds: Sequence[PathCmd]) -> str:
    parts: List[str] = []
    for cmd in cmds:
        op = cmd[0]
        if op == "Z":
            parts.append("Z")
        elif op in ("M", "L"):
            parts.append(f"{op}{_fmt_num(float(cmd[1]))} {_fmt_num(float(cmd[2]))}")
        elif op == "C":
            nums = " ".join(_fmt_num(float(v)) for v in cmd[1:])
            parts.append(f"C{nums}")
    return "".join(parts)


def write_master_svg(layers: Sequence[Tuple[str, List[PathCmd]]], out_path: Path) -> None:
    path_lines = [
        f'  <path fill="{fill}" d="{cmds_to_svg_d(cmds)}"/>'
        for fill, cmds in layers
    ]
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">\n'
        + "\n".join(path_lines)
        + "\n</svg>\n"
    )
    out_path.write_text(svg, encoding="utf-8")


def write_inline_svg(layers: Sequence[Tuple[str, List[PathCmd]]], out_path: Path) -> None:
    """Minimal inline SVG (38x38, no XML declaration, padded for 9px-radius white box)."""
    paths = "".join(
        f'<path fill="{fill}" d="{cmds_to_svg_d(cmds)}"/>'
        for fill, cmds in layers
    )
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" width="38" height="38" '
        'viewBox="-32 -32 576 576" aria-hidden="true">'
        f"{paths}</svg>\n"
    )
    out_path.write_text(svg, encoding="utf-8")


def _hex_to_rgba(hex_color: str) -> Tuple[int, int, int, int]:
    h = hex_color.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), 255)


def _sample_cubic(p0: Point, p1: Point, p2: Point, p3: Point, steps: int) -> Iterable[Point]:
    for i in range(1, steps + 1):
        t = i / steps
        u = 1.0 - t
        x = (u**3) * p0[0] + 3 * (u**2) * t * p1[0] + 3 * u * (t**2) * p2[0] + (t**3) * p3[0]
        y = (u**3) * p0[1] + 3 * (u**2) * t * p1[1] + 3 * u * (t**2) * p2[1] + (t**3) * p3[1]
        yield (x, y)


def _discretize_path(cmds: Sequence[PathCmd], scale: float, steps: int = BEZIER_STEPS) -> List[Point]:
    pts: List[Point] = []
    cur: Point = (0.0, 0.0)
    for cmd in cmds:
        op = cmd[0]
        if op == "M":
            cur = (float(cmd[1]), float(cmd[2]))
            pts.append((cur[0] * scale, cur[1] * scale))
        elif op == "L":
            cur = (float(cmd[1]), float(cmd[2]))
            pts.append((cur[0] * scale, cur[1] * scale))
        elif op == "C":
            p1 = (float(cmd[1]), float(cmd[2]))
            p2 = (float(cmd[3]), float(cmd[4]))
            p3 = (float(cmd[5]), float(cmd[6]))
            for x, y in _sample_cubic(cur, p1, p2, p3, steps):
                pts.append((x * scale, y * scale))
            cur = p3
    return pts


def render_supersampled(layers: Sequence[Tuple[str, List[PathCmd]]], size: int = SUPERSAMPLE_SIZE) -> Image.Image:
    scale = size / CANVAS_SIZE
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    for fill, cmds in layers:
        poly = _discretize_path(cmds, scale=scale)
        draw.polygon(poly, fill=_hex_to_rgba(fill))
    return img


def main() -> None:
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    layers = build_ribbon_paths()

    svg_path = ASSETS_DIR / "red-ribbon.svg"
    inline_svg_path = ASSETS_DIR / "logo-inline.svg"
    png512_path = ASSETS_DIR / "icon.png"
    png64_path = ASSETS_DIR / "icon-64.png"
    ico_path = ASSETS_DIR / "icon.ico"

    write_master_svg(layers, svg_path)
    write_inline_svg(layers, inline_svg_path)

    master = render_supersampled(layers, SUPERSAMPLE_SIZE)

    icon_512 = master.resize((512, 512), Image.Resampling.LANCZOS)
    icon_512.save(png512_path, format="PNG", optimize=True)

    icon_64 = master.resize((64, 64), Image.Resampling.LANCZOS)
    icon_64.save(png64_path, format="PNG", optimize=True)

    # Render each ICO frame from the 2048px master for maximum sharpness at every size
    ico_frames = [
        master.resize(sz, Image.Resampling.LANCZOS)
        for sz in ICO_SIZES
    ]
    ico_frames[-1].save(
        ico_path,
        format="ICO",
        sizes=ICO_SIZES,
        append_images=ico_frames[:-1],
    )

    # Self-check outputs
    with Image.open(ico_path) as check_ico:
        found_sizes = sorted(check_ico.info.get("sizes", set()))

    with Image.open(png512_path) as check_png:
        png_mode = check_png.mode
        png_size = check_png.size
        bbox = check_png.getbbox()

    inline_bytes = inline_svg_path.stat().st_size

    print("Generated Red Ribbon assets:")
    for p in (svg_path, inline_svg_path, png512_path, png64_path, ico_path):
        print(f"  - {p.relative_to(ROOT).as_posix()}: {p.stat().st_size:,} bytes")
    print(f"ICO sizes ({len(found_sizes)}): {found_sizes}")
    print(f"icon.png: size={png_size}, mode={png_mode}, bbox={bbox}")
    print(f"logo-inline.svg: {inline_bytes} bytes (< 2048: {inline_bytes < 2048})")

    assert found_sizes == ICO_SIZES, f"Expected ICO sizes {ICO_SIZES}, got {found_sizes}"
    assert png_size == (512, 512) and png_mode == "RGBA", f"Unexpected PNG: {png_size} {png_mode}"
    assert bbox is not None and bbox[0] > 0 and bbox[1] > 0 and bbox[2] < 512 and bbox[3] < 512, (
        f"icon.png is clipped or empty: bbox={bbox}"
    )
    assert inline_bytes < 2048, f"logo-inline.svg exceeds 2 KB: {inline_bytes} bytes"


if __name__ == "__main__":
    main()
