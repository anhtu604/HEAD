import { describe, expect, it } from "vitest";
import { countClass, epiLayer, mapStrokes, metricFill, percentLevel, provinceNotes, qualityLevel, toggleCommune, topUnits, unitFills, unitProvinces, HATCH, NO_DATA, EMPTY, type EpiMap, type MapMetric, type MapShapes } from "./communeMap";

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
