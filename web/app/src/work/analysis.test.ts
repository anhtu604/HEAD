import { describe, expect, it } from "vitest";
import {
  ADVANCED_FILTERS,
  ETHNICITY_GROUP,
  FILTERS,
  activeAdvancedFilterCount,
  activeFilterCount,
  cleanPopulationInput,
  filterValue,
  missingColumnsNote,
  niceTicks,
  NO_DATA_LABEL,
  percent,
  periodPill,
  setFilter,
  signedPercent,
} from "./analysis";

describe("bộ lọc", () => {
  const options = [
    { value: "Nam", label: "Nam" },
    { value: "Tỉnh A|Xã B", label: "Xã B" },
  ];

  it("giá trị trên viên lọc", () => {
    expect(filterValue(undefined, options)).toBe("Tất cả");
    expect(filterValue([], options)).toBe("Tất cả");
    expect(filterValue(["Tỉnh A|Xã B"], options)).toBe("Xã B");
    expect(filterValue(["Nam", "Tỉnh A|Xã B"], options)).toBe("2 mục");
  });

  it("đổi tỉnh hoặc khu vực thì bỏ xã đã chọn; bỏ hết thì xóa khóa", () => {
    const f = setFilter({ communeKey: ["Tỉnh A|Xã B"], sex: ["Nam"] }, "province", ["Tỉnh A"]);
    expect(f).toEqual({ province: ["Tỉnh A"], sex: ["Nam"] });
    expect(setFilter(f, "sex", [])).toEqual({ province: ["Tỉnh A"] });
    expect(activeFilterCount({ sex: [], age: ["50+"] })).toBe(1);
  });

  it("C06: nhãn HTCT, 7 bộ lọc nâng cao (2 cơ sở có ô tìm) và nhóm Dân tộc thiểu số", () => {
    const res = FILTERS.find((f) => f.key === "residence");
    expect(res?.label).toBe("HTCT");
    expect(res?.title).toBe("Hiện trạng cư trú theo tỉnh hiện tại");

    expect(ADVANCED_FILTERS.map((f) => f.key)).toEqual([
      "route",
      "ethnicity",
      "lifeStatus",
      "artStatus",
      "aids",
      "diagnosisFacility",
      "treatmentFacility",
      "screeningFacility",
      "screeningProvince",
    ]);
    expect(ADVANCED_FILTERS.find((f) => f.key === "diagnosisFacility")?.searchAlways).toBe(true);
    expect(ADVANCED_FILTERS.find((f) => f.key === "treatmentFacility")?.searchAlways).toBe(true);
    expect(ADVANCED_FILTERS.find((f) => f.key === "screeningFacility")?.searchAlways).toBe(true);
    expect(ADVANCED_FILTERS.find((f) => f.key === "screeningProvince")?.searchAlways).toBe(true);
    expect(activeAdvancedFilterCount({ sex: ["Nam"], route: ["Tình dục"], ethnicity: ["Kinh"] })).toBe(2);

    const ethOpts = [
      { value: "Kinh", label: "Kinh" },
      { value: "Dân tộc thiểu số", label: "Dân tộc thiểu số" },
      { value: "Hoa", label: "Hoa" },
      { value: "Khmer", label: "Khmer" },
      { value: "Không rõ", label: "Không rõ" },
    ];
    expect(filterValue(["Dân tộc thiểu số", "Hoa", "Khmer"], ethOpts, ETHNICITY_GROUP)).toBe("Dân tộc thiểu số");
    expect(filterValue(["Kinh", "Dân tộc thiểu số", "Hoa", "Khmer"], ethOpts, ETHNICITY_GROUP)).toBe("2 mục");
  });
});

describe("định dạng số", () => {
  it("phần trăm kiểu Việt Nam", () => {
    expect(percent(5275, 6035)).toBe("87,4%");
    expect(percent(1, 3, 0)).toBe("33%");
    expect(percent(3, 6035, 2)).toBe("0,05%");
    expect(percent(1, 0)).toBe("—");
    expect(signedPercent(6.21)).toBe("+6,2%");
    expect(signedPercent(-3)).toBe("−3,0%");
    expect(signedPercent(0)).toBe("0%");
  });

  it("kỳ báo cáo trên viên", () => {
    expect(periodPill({ y1: 2021, y2: 2025, m1: 1, m2: 12, full: false })).toBe("2021–2025 · tháng 1–12");
    expect(periodPill({ y1: 2025, y2: 2025, m1: 6, m2: 6, full: true })).toBe("2025 · tháng 6");
  });

  it("vạch trục tròn số và phủ giá trị lớn nhất", () => {
    expect(niceTicks(412)).toEqual([0, 200, 400, 600]);
    expect(niceTicks(450)).toEqual([0, 200, 400, 600]);
    expect(niceTicks(7)).toEqual([0, 2.5, 5, 7.5]);
    expect(niceTicks(0)).toEqual([0, 1]);
    for (const max of [1, 9, 99, 1234, 98410]) expect(niceTicks(max).at(-1)!).toBeGreaterThanOrEqual(max);
  });

  it("ghi chú thiếu cột KPI hiện tên cột tiếng Việt khi thiếu", () => {
    expect(NO_DATA_LABEL).toBe("Không có dữ liệu");
    expect(missingColumnsNote({ available: true, missing: [] })).toBe("");
    expect(missingColumnsNote({ available: false, missing: ["Ngày tử vong"] })).toBe("Thiếu cột: Ngày tử vong");
    expect(missingColumnsNote({ available: false, missing: ["Ngày XNKĐ", "Ngày điều trị ARV"] })).toBe("Thiếu cột: Ngày XNKĐ, Ngày điều trị ARV");
  });

  it("chuẩn hóa dân số nhập tay (chấm/khoảng trắng, từ chối 0 và chữ)", () => {
    expect(cleanPopulationInput("2.500.000")).toBe(2500000);
    expect(cleanPopulationInput("2 500 000")).toBe(2500000);
    expect(cleanPopulationInput("2500000")).toBe(2500000);
    expect(cleanPopulationInput("")).toBeNull();
    expect(cleanPopulationInput("0")).toBeNull();
    expect(cleanPopulationInput("-100")).toBeNull();
    expect(cleanPopulationInput("abc")).toBeNull();
  });
});
