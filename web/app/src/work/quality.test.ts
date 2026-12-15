import { describe, expect, it } from "vitest";
import { qualityTint, sitePivot, xnnmSteps } from "./quality";

const xnnm = {
  years: "2024–2025",
  steps: [
    { label: "Ca mới có ngày XNKĐ", value: 30 },
    { label: "Đồng ý làm XN nhiễm mới", value: 20 },
  ],
  byYear: [
    { year: 2024, values: [10, 8] },
    { year: 2025, values: [20, 12] },
  ],
};

describe("xnnmSteps", () => {
  it("gives the whole period or one detection year", () => {
    expect(xnnmSteps(xnnm, null).map((s) => s.value)).toEqual([30, 20]);
    expect(xnnmSteps(xnnm, 2025)).toEqual([
      { label: "Ca mới có ngày XNKĐ", value: 20 },
      { label: "Đồng ý làm XN nhiễm mới", value: 12 },
    ]);
    expect(xnnmSteps(xnnm, 2019).map((s) => s.value)).toEqual([30, 20]);
  });
});

describe("sitePivot", () => {
  it("turns site-year counts into rows ordered by total then name", () => {
    const { years, rows } = sitePivot([
      { site: "Bệnh viện B", year: 2025, count: 2 },
      { site: "Bệnh viện A", year: 2023, count: 1 },
      { site: "Bệnh viện Ă", year: 2025, count: 1 },
      { site: "Bệnh viện B", year: 2023, count: 3 },
    ]);
    expect(years).toEqual([2023, 2025]);
    expect(rows).toEqual([
      { site: "Bệnh viện B", counts: [3, 2], total: 5 },
      { site: "Bệnh viện A", counts: [1, 0], total: 1 },
      { site: "Bệnh viện Ă", counts: [0, 1], total: 1 },
    ]);
  });
});

describe("qualityTint", () => {
  it("follows the quality map levels", () => {
    expect(qualityTint(0, 100)).toBeUndefined();
    expect(qualityTint(1, 0)).toBeUndefined();
    expect(qualityTint(4, 100)).toContain("--color-r2");
    expect(qualityTint(5, 100)).toContain("--color-r3");
    expect(qualityTint(25, 100)).toContain("--color-r5");
  });
});
