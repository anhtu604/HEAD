import { describe, expect, it } from "vitest";
import { countClass, metricFill, percentLevel, qualityLevel, toggleCommune, topUnits, HATCH, NO_DATA, EMPTY, type MapMetric } from "./communeMap";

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
