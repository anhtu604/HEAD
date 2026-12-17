import { describe, expect, it } from "vitest";
import { EMPTY, HATCH, NO_DATA, type MapShapes } from "./communeMap";
import { LIGHT_COLORS, legendRows, lightFill, mapSvg } from "./mapPicture";

describe("ảnh bản đồ để xuất", () => {
  it("màu sáng giữ đúng như index.css (:root)", async () => {
    // Vitest thay tệp CSS bằng chuỗi rỗng khi nhập; đọc thẳng tệp (dự án không có kiểu của Node nên nhập theo tên động).
    const fs = (await import("node:" + "fs")) as { readFileSync: (path: string, encoding: "utf8") => string };
    const css = fs.readFileSync("src/index.css", "utf8");
    const root = css.slice(0, css.indexOf(':root[data-theme="dark"]'));
    for (const [name, value] of Object.entries(LIGHT_COLORS)) {
      expect(root, name).toContain(`${name}: ${value};`);
    }
  });

  it("đổi biến CSS sang mã màu, mẫu gạch chéo sang mẫu trong ảnh", () => {
    expect(lightFill("var(--color-q3)")).toBe("#7fbbe6");
    expect(lightFill("var(--color-map-alert-red)")).toBe("#c62828");
    expect(lightFill("var(--color-map-alert-yellow)")).toBe("#e6a100");
    expect(lightFill("var(--color-map-alert-ok)")).toBe("#e8f3ec");
    expect(lightFill("var(--color-map-alert-nobase)")).toBe("#dfe5ec");
    expect(lightFill(EMPTY)).toBe("#f3f6f9");
    expect(lightFill(NO_DATA)).toBe("#e3e8ee");
    expect(lightFill(HATCH)).toBe("url(#h)");
    expect(lightFill("#123456")).toBe("#123456");
  });

  it("xếp chú giải thành dòng theo bề rộng", () => {
    const items = Array.from({ length: 9 }, (_, i) => ({ fill: "var(--color-q1)", label: `Mức ${i + 1} rất dài để xuống dòng` }));
    const rows = legendRows(items);
    expect(rows.length).toBeGreaterThan(1);
    expect(rows.flat()).toHaveLength(9);
    expect(legendRows([])).toEqual([]);
  });

  it("SVG rời có đủ xã, ranh, chú giải, khung riêng, tên quần đảo và không còn biến CSS", () => {
    const shapes: MapShapes = {
      key: "k",
      island: true,
      insets: [{ code: "26732", title: "Côn Đảo", x: 590, y: 535, w: 160, h: 140 }],
      labels: [{ kind: "islands", text: "Quần đảo Hoàng Sa", sub: "(Đà Nẵng)", x: 400, y: 300 }],
      units: [
        { code: "1", name: "Xã <A>", province: "Tỉnh B", region: "", island: false, d: "M0 0L10 0L10 10Z", box: [0, 0, 10, 10] },
        { code: "2", name: "Xã C", province: "Tỉnh B", region: "", island: false, d: "M20 0L30 0L30 10Z", box: [20, 0, 30, 10] },
      ],
    };
    const { svg, width, height } = mapSvg(shapes, ["var(--color-q5)", HATCH], [
      { fill: "var(--color-q1)", label: "1–25 ca & hơn" },
      { fill: HATCH, label: "Ngoài bộ lọc địa bàn", pattern: true },
    ]);
    expect(width).toBe(730);
    expect(height).toBeGreaterThan(610);
    expect(svg).toContain('fill="#005eaa"');
    expect(svg).toContain('fill="url(#h)"');
    expect(svg).toContain('fill="url(#hl)"');
    expect(svg).toContain("Côn Đảo*");
    expect(svg).toContain("1–25 ca &amp; hơn");
    expect(svg).not.toContain("var(");
    expect(svg).toContain("Quần đảo Hoàng Sa");
    expect(svg).toContain("(Đà Nẵng)");
    // Mỗi xã: nét ranh, tô màu, lưới.
    expect(svg.match(/<path /g)).toHaveLength(6);
    expect(svg).toContain('stroke="#8da3b8"');
  });
});
