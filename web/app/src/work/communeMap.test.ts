import { describe, expect, it } from "vitest";
import {
  EMPTY,
  HATCH,
  NO_DATA,
  countClass,
  epiLayer,
  formatPhcrParam,
  mapStrokes,
  metricFill,
  percentLevel,
  phcrFill,
  phcrLegend,
  phcrTooltipLines,
  phcrTopUnits,
  provinceNotes,
  qualityLevel,
  toggleCommune,
  topUnits,
  unitFills,
  unitProvinces,
  type EpiMap,
  type EpiMapPhcr,
  type MapMetric,
  type MapShapes,
} from "./communeMap";
import { mapSvg } from "./mapPicture";

// Thang đếm ca cho giá trị lớn nhất 101 (ti của HEAD 1.0, Engine MapScale): bước 25, 5 lớp.
const scale = { step: 25, labels: ["1–25 ca", "26–50 ca", "51–75 ca", "76–100 ca", "101–125 ca"], palette: [0, 1, 2, 3, 4] };

describe("bản đồ theo xã", () => {
  it("chia lớp đếm ca như ti", () => {
    expect(countClass(1, scale)).toBe(0);
    expect(countClass(25, scale)).toBe(0);
    expect(countClass(26, scale)).toBe(1);
    expect(countClass(101, scale)).toBe(4);
    expect(countClass(999, scale)).toBe(4);
  });

  it("chia mức tỷ lệ và tỷ lệ chất lượng", () => {
    expect([0, 19.9, 20, 99.9, 100, 140].map(percentLevel)).toEqual([0, 0, 1, 4, 4, 4]);
    expect([0, 0.1, 5, 9.99, 10, 20, 80].map(qualityLevel)).toEqual([0, 1, 2, 2, 3, 4, 4]);
  });

  it("tô xã ngoài bộ lọc, không có số, 0 ca", () => {
    const m: MapMetric = { id: "alive", label: "Còn sống", kind: "count", values: [0, null, 30], scale };
    expect(metricFill(m, 0, true)).toBe(EMPTY);
    expect(metricFill(m, 1, true)).toBe(NO_DATA);
    expect(metricFill(m, 2, true)).toBe("var(--color-q2)");
    expect(metricFill(m, 2, false)).toBe(HATCH);
  });

  it("mười xã cao nhất giữ thứ tự xã khi bằng nhau", () => {
    expect(topUnits([3, null, 5, 0, 3, 1], 3)).toEqual([2, 0, 4]);
  });

  it("bấm lại xã đang lọc thì bỏ lọc", () => {
    expect(toggleCommune(undefined, ["T|A"])).toEqual(["T|A"]);
    expect(toggleCommune(["T|A"], ["T|A"])).toEqual([]);
    expect(toggleCommune(["T|B"], ["T|A"])).toEqual(["T|A"]);
    expect(toggleCommune(["T|B"], [])).toEqual(["T|B"]);
  });

  it("C08: tô màu PHCR, chú giải, xếp thứ tự xã cảnh báo và dòng chú thích", () => {
    const unit = (level: "red" | "yellow" | "ok" | "noBase", excess = 0, x = 1, monthT = 0) => ({
      level,
      a: 1,
      b: 1,
      c: 1,
      x,
      mean: 1,
      sd: 0,
      threshold: 1,
      meanPlusK: 3,
      excess,
      monthT,
      minMonthly: 3,
      primaryMet: level === "red",
      supplementMet: level === "yellow",
      criteriaStatus: level === "red" ? "Đỏ" : level === "yellow" ? "Vàng" : "Không",
    });
    const phcr: EpiMapPhcr = {
      evalMonth: "11/2026",
      evalYm: "2026-11",
      windowAStart: "12/2022",
      sdLabel: "SD mẫu (n−1)",
      excessOverMean: 2,
      hasSufficientBaseline: false,
      baselineMessage: "Không đủ 48 tháng nền",
      red: 1,
      yellow: 1,
      units: [unit("yellow", 1, 2, 4), unit("ok"), unit("red", 6, 8, 2), unit("noBase")],
    };
    expect(phcrFill(phcr, 0, true)).toBe("var(--color-map-alert-yellow)");
    expect(phcrFill(phcr, 1, true)).toBe("var(--color-map-alert-ok)");
    expect(phcrFill(phcr, 2, true)).toBe("var(--color-map-alert-red)");
    expect(phcrFill(phcr, 3, true)).toBe("var(--color-map-alert-nobase)");
    expect(phcrFill(phcr, 2, false)).toBe(HATCH);

    expect(phcrLegend(phcr, [true, true, true, false]).map((l) => l.label)).toEqual([
      "Đỏ: X > μ+2σ & X > μ+2",
      "Vàng: tháng T ≥ ngưỡng tỉnh",
      "Không vượt ngưỡng",
      "Không đủ 48 tháng nền",
      "Ngoài bộ lọc địa bàn",
    ]);
    expect(phcrTopUnits(phcr, [true, true, true, true])).toEqual([2, 0]);
    expect(phcrTopUnits(phcr, [true, true, false, true])).toEqual([0]);

    const [l1, l2] = phcrTooltipLines(phcr.units[2]!, "11/2026");
    expect(l1).toContain("X=8 ca");
    expect(l1).toContain("A/B/C=1/1/1");
    expect(l2).toContain("tháng 11/2026=2 ca (≥3)");
  });

  it("C14b: tỉnh đủ nền có xã noBase trong bộ lọc thì hiện chú giải Không đủ 48 tháng nền (ngoài bộ lọc thì không hiện)", () => {
    const unit = (level: "red" | "yellow" | "ok" | "noBase") => ({
      level,
      a: 1,
      b: 1,
      c: 1,
      x: 1,
      mean: 1,
      sd: 0,
      threshold: 1,
      meanPlusK: 3,
      excess: 0,
      monthT: 1,
      minMonthly: 3,
      primaryMet: level === "red",
      supplementMet: level === "yellow",
      criteriaStatus: level === "noBase" ? "Không đủ nền" : "Không",
    });
    const phcr: EpiMapPhcr = {
      evalMonth: "11/2026",
      evalYm: "2026-11",
      windowAStart: "12/2022",
      sdLabel: "SD mẫu (n−1)",
      excessOverMean: 2,
      hasSufficientBaseline: true,
      baselineMessage: "",
      red: 1,
      yellow: 0,
      units: [unit("red"), unit("ok"), unit("noBase")],
    };

    const withNoBaseInFilter = phcrLegend(phcr, [true, true, true]);
    expect(withNoBaseInFilter.map((l) => l.label)).toEqual([
      "Đỏ: X > μ+2σ & X > μ+2",
      "Vàng: tháng T ≥ ngưỡng tỉnh",
      "Không vượt ngưỡng",
      "Không đủ 48 tháng nền",
    ]);
    expect(withNoBaseInFilter[3]!.fill).toBe("var(--color-map-alert-nobase)");

    // Xã noBase nằm ngoài bộ lọc địa bàn -> không hiện "Không đủ 48 tháng nền", chỉ hiện "Ngoài bộ lọc địa bàn".
    const noBaseOutsideFilter = phcrLegend(phcr, [true, true, false]);
    expect(noBaseOutsideFilter.map((l) => l.label)).toEqual([
      "Đỏ: X > μ+2σ & X > μ+2",
      "Vàng: tháng T ≥ ngưỡng tỉnh",
      "Không vượt ngưỡng",
      "Ngoài bộ lọc địa bàn",
    ]);
  });

  it("C14b: có xã trong bộ lọc rơi vào NO_DATA thì hiện chú giải Không có dữ liệu", () => {
    const unit = (level: "red" | "yellow" | "ok" | "noBase") => ({
      level,
      a: 1,
      b: 1,
      c: 1,
      x: 1,
      mean: 1,
      sd: 0,
      threshold: 1,
      meanPlusK: 3,
      excess: 0,
      monthT: 1,
      minMonthly: 3,
      primaryMet: level === "red",
      supplementMet: level === "yellow",
      criteriaStatus: "Không",
    });
    const phcr: EpiMapPhcr = {
      evalMonth: "11/2026",
      evalYm: "2026-11",
      windowAStart: "12/2022",
      sdLabel: "SD mẫu (n−1)",
      excessOverMean: 2,
      hasSufficientBaseline: true,
      baselineMessage: "",
      red: 0,
      yellow: 0,
      // Chỉ có 2 xã trong units; xã thứ 3 (index 2) không có bản ghi PHCR -> phcrFill trả NO_DATA.
      units: [unit("ok"), unit("yellow")],
    };

    expect(phcrFill(phcr, 2, true)).toBe(NO_DATA);
    const legend = phcrLegend(phcr, [true, true, true]);
    expect(legend.map((l) => l.label)).toEqual([
      "Đỏ: X > μ+2σ & X > μ+2",
      "Vàng: tháng T ≥ ngưỡng tỉnh",
      "Không vượt ngưỡng",
      "Không có dữ liệu",
    ]);
    expect(legend[3]!.fill).toBe(NO_DATA);

    // Nếu xã thiếu dữ liệu nằm ngoài bộ lọc -> không hiện "Không có dữ liệu".
    expect(phcrLegend(phcr, [true, true, false]).map((l) => l.label)).not.toContain("Không có dữ liệu");
  });

  it("C14b: tỉnh đủ nền và mọi xã trong bộ lọc đều đủ dữ liệu thì không hiện 2 mục xám", () => {
    const unit = (level: "red" | "yellow" | "ok") => ({
      level,
      a: 2,
      b: 2,
      c: 2,
      x: 2,
      mean: 2,
      sd: 0,
      threshold: 2,
      meanPlusK: 4,
      excess: 0,
      monthT: 1,
      minMonthly: 3,
      primaryMet: level === "red",
      supplementMet: level === "yellow",
      criteriaStatus: "Không",
    });
    const phcr: EpiMapPhcr = {
      evalMonth: "11/2026",
      evalYm: "2026-11",
      windowAStart: "12/2022",
      sdLabel: "SD mẫu (n−1)",
      excessOverMean: 2,
      hasSufficientBaseline: true,
      baselineMessage: "",
      red: 1,
      yellow: 1,
      units: [unit("red"), unit("yellow"), unit("ok")],
    };

    const labels = phcrLegend(phcr, [true, true, true]).map((l) => l.label);
    expect(labels).toEqual([
      "Đỏ: X > μ+2σ & X > μ+2",
      "Vàng: tháng T ≥ ngưỡng tỉnh",
      "Không vượt ngưỡng",
    ]);
    expect(labels).not.toContain("Không đủ 48 tháng nền");
    expect(labels).not.toContain("Không có dữ liệu");
  });

  it("D09 (A7): giữ nguyên độ chính xác hệ số k trên màu bản đồ, chú giải và SVG xuất (không làm tròn 2,99 thành 3)", () => {
    expect(formatPhcrParam(2.99)).toBe("2,99");
    expect(formatPhcrParam(3)).toBe("3");
    expect(formatPhcrParam(2.125)).toBe("2,125");
    expect(formatPhcrParam(1e-7)).toBe("0,0000001");
    expect(formatPhcrParam(Number.NaN)).toBe("–");

    // A = B = C = 1 (μ = 1, σ = 0), X = 4, k = 2,99 => μ + k = 3,99 < 4 => Đỏ.
    const phcr299: EpiMapPhcr = {
      evalMonth: "11/2026",
      evalYm: "2026-11",
      windowAStart: "12/2022",
      sdLabel: "SD mẫu (n−1)",
      excessOverMean: 2.99,
      hasSufficientBaseline: true,
      baselineMessage: "",
      red: 1,
      yellow: 0,
      units: [
        {
          level: "red",
          a: 1,
          b: 1,
          c: 1,
          x: 4,
          mean: 1,
          sd: 0,
          threshold: 1,
          meanPlusK: 3.99,
          excess: 3,
          monthT: 0,
          minMonthly: null,
          primaryMet: true,
          supplementMet: false,
          criteriaStatus: "Chính",
        },
      ],
    };
    expect(phcrFill(phcr299, 0, true)).toBe("var(--color-map-alert-red)");
    expect(phcrLegend(phcr299, [true])[0]!.label).toBe("Đỏ: X > μ+2σ & X > μ+2,99");
    expect(phcrLegend({ ...phcr299, excessOverMean: 3 }, [true])[0]!.label).toBe("Đỏ: X > μ+2σ & X > μ+3");
    expect(phcrLegend({ ...phcr299, excessOverMean: 2.125 }, [true])[0]!.label).toBe("Đỏ: X > μ+2σ & X > μ+2,125");

    const shapes: MapShapes = {
      key: "k",
      island: false,
      insets: [],
      labels: [],
      units: [{ code: "1", name: "Xã An Lạc", province: "Tỉnh A", region: "", island: false, d: "M0 0L10 0L10 10Z", box: [0, 0, 10, 10] }],
    };
    const svg299 = mapSvg(shapes, [phcrFill(phcr299, 0, true)], phcrLegend(phcr299, [true]), true).svg;
    expect(svg299).toContain("Đỏ: X &gt; μ+2σ &amp; X &gt; μ+2,99");
    expect(svg299).not.toContain("μ+3");

    const svg2125 = mapSvg(shapes, [phcrFill(phcr299, 0, true)], phcrLegend({ ...phcr299, excessOverMean: 2.125 }, [true]), true).svg;
    expect(svg2125).toContain("Đỏ: X &gt; μ+2σ &amp; X &gt; μ+2,125");
  });
});

describe("lớp tỉnh của bản đồ nhiều tỉnh", () => {
  const unit = (code: string, province: string) => ({ code, name: "Xã " + code, province, region: "", island: false, d: "M0 0L1 0L1 1Z", box: [0, 0, 1, 1] });
  const shapes: MapShapes = { key: "k", island: false, insets: [], labels: [], units: [unit("1", "Tỉnh A"), unit("2", "Tỉnh A"), unit("3", "Tỉnh B"), unit("4", "Tỉnh C")] };
  const count = (values: (number | null)[]): MapMetric => ({ id: "alive", label: "Còn sống", kind: "count", values, scale });
  const map: EpiMap = {
    key: "k",
    provinces: ["Tỉnh A", "Tỉnh B", "Tỉnh C"],
    unmatched: 9,
    latest: "2026-11-30",
    inFilter: [true, true, true, true],
    communeKeys: [["A|1"], ["A|2"], ["B|3"], ["C|4"]],
    metrics: [count([5, 6, 7, 0])],
    byProvince: {
      provinces: ["Tỉnh B", "Tỉnh A"],
      unknown: 2,
      inFilter: [true, false],
      filterValues: [["Tỉnh B"], ["Tỉnh A"]],
      metrics: [count([30, 101])],
    },
  };

  it("xã mang tỉnh của lớp tỉnh, tô màu theo tỉnh", () => {
    const groups = unitProvinces(shapes, ["Tỉnh B", "Tỉnh A"]);
    expect(groups).toEqual([1, 1, 0, -1]);
    expect(unitFills(shapes, groups, (p) => `p${p}`)).toEqual(["p1", "p1", "p0", NO_DATA]);
    expect(unitFills(shapes, null, (i) => `x${i}`)).toEqual(["x0", "x1", "x2", "x3"]);
  });

  it("chọn lớp: lớp tỉnh chỉ khi có số theo tỉnh", () => {
    const prov = epiLayer(map, "alive", "province");
    expect(prov.prov).not.toBeNull();
    expect(prov.metric?.values).toEqual([30, 101]);
    expect(prov.inFilter).toEqual([true, false]);
    expect(metricFill(prov.metric!, 1, prov.inFilter[1]!)).toBe(HATCH);
    const commune = epiLayer(map, "alive", "commune");
    expect(commune.prov).toBeNull();
    expect(commune.metric?.values).toEqual([5, 6, 7, 0]);
    const { byProvince: _, ...one } = map;
    const single = epiLayer(one, "alive", "province");
    expect(single.prov).toBeNull();
  });

  it("ghi chú: hồ sơ chưa ghép xã đã tính vào tỉnh, hồ sơ chưa rõ tỉnh", () => {
    expect(provinceNotes(9, { unknown: 2 })).toEqual(["Tính theo Tỉnh/TP của hồ sơ, gồm cả 7 hồ sơ chưa ghép được vào ranh giới xã.", "2 hồ sơ chưa xác định được Tỉnh/TP."]);
    expect(provinceNotes(0, { unknown: 0 })).toEqual(["Tính theo Tỉnh/TP của hồ sơ."]);
  });

  it("lớp tỉnh không vẽ lưới xã", () => {
    expect(mapStrokes(shapes, () => "red").some((s) => s.kind === "grid")).toBe(true);
    expect(mapStrokes(shapes, () => "red", 1, false).some((s) => s.kind === "grid")).toBe(false);
  });
});
