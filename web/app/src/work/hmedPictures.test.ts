import { describe, expect, it } from "vitest";
import { mockHmed } from "../dev/mockHmed";
import type { MapShapes } from "./communeMap";
import { hmedExportFiles } from "./hmed";
import { hmedChartSvgs, hmedMapSvg, niceMax, trendSvg } from "./hmedPictures";

const result = mockHmed({}, 1);

describe("tên tệp xuất HMED như HEAD 1.0", () => {
  it("theo ngày chốt bỏ gạch nối; không có ngày chốt thì là HMED", () => {
    expect(hmedExportFiles("2026-11-28")).toEqual({ excel: "Tong_hop_HMED_20261128.xlsx", slides: "Trinh_chieu_HMED_20261128.pptx" });
    expect(hmedExportFiles("")).toEqual({ excel: "Tong_hop_HMED_HMED.xlsx", slides: "Trinh_chieu_HMED_HMED.pptx" });
  });
});

describe("ảnh biểu đồ HMED để xuất", () => {
  it("mốc trục tròn", () => {
    expect(niceMax(0)).toEqual({ top: 4, step: 1 });
    expect(niceMax(173)).toEqual({ top: 200, step: 50 });
    expect(niceMax(2960)).toEqual({ top: 3000, step: 1000 });
    expect(niceMax(3)).toEqual({ top: 3, step: 1 });
  });

  it("đủ khóa theo thứ tự trang; lao tiềm ẩn chỉ khi có số liệu", () => {
    const keys = Object.keys(hmedChartSvgs(result.report, "quarter"));
    expect(keys).toEqual(["trend", "status", "facility", "pyramid", "risk", "retention", "overdue", "vl", "tb", "province", "ltbi"]);
    const none = { ...result.report, ltbi: { ...result.report.ltbi, hasData: false } };
    expect(Object.keys(hmedChartSvgs(none, "quarter"))).not.toContain("ltbi");
  });

  it("SVG rời: màu sáng cụ thể, không dùng biến CSS, chữ được thoát ký tự", () => {
    const weird = { ...result.report, byFacility: [{ facility: "OPC <A> & \"B\"", total: 3, statuses: { "Đang điều trị": 3 } }] };
    for (const s of Object.values(hmedChartSvgs(weird, "year"))) {
      expect(s.svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
      expect(s.svg).not.toContain("var(--");
      expect(s.width).toBe(760);
      expect(s.height).toBeGreaterThan(40);
    }
    expect(hmedChartSvgs(weird, "year").facility!.svg).toContain("OPC &lt;A&gt; &amp; &quot;B&quot;");
  });

  it("xu hướng theo quý lấy 20 quý gần nhất, theo năm lấy mọi năm", () => {
    const byQuarter = Array.from({ length: 24 }, (_, i) => ({ key: `20${20 + Math.floor(i / 4)}-Q${(i % 4) + 1}`, label: "", newCount: i, allCount: i + 1 }));
    const r = { ...result.report, trend: { byQuarter, byYear: [{ label: "2025", newCount: 5, allCount: 9 }] } };
    const q = trendSvg(r, "quarter").svg;
    // Nhãn rải thưa khi nhiều cột nhưng luôn giữ nhãn cuối; đường có đúng 20 điểm (quý 1/2021 đến quý 4/2025).
    expect(q).toContain(">Q4/25<");
    expect(q).not.toContain("/20<");
    expect(q.match(/points="([^"]*)"/)![1]!.split(" ")).toHaveLength(20);
    expect(trendSvg(r, "year").svg).toContain(">2025<");
  });

  it("bản đồ tô theo thang 5 lớp, xã không có bệnh nhân màu trống", () => {
    const shapes: MapShapes = {
      key: "90",
      island: false,
      insets: [],
      labels: [],
      units: [
        { code: "A", name: "Xã A", province: "Tỉnh B", region: "", island: false, d: "M0 0L10 0L10 10Z", box: [0, 0, 10, 10] },
        { code: "B", name: "Xã B", province: "Tỉnh B", region: "", island: false, d: "M10 0L20 0L20 10Z", box: [10, 0, 20, 10] },
      ],
    };
    const map = { ...result.map!, counts: { A: 999999 }, step: 10, legend: ["1 – 10", "11 – 20", "21 – 30", "31 – 40", "> 40"] };
    const svg = hmedMapSvg(map, shapes).svg;
    expect(svg).toContain("#005eaa");
    expect(svg).toContain("#f3f6f9");
    expect(svg).not.toContain("var(--");
  });
});
