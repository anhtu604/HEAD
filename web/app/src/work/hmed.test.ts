import { describe, expect, it } from "vitest";
import { arvRangePill, hmedFilterCount, hmedMapClass, hmedSourceLine, pct, rate, setHmedFilter, type HmedResult } from "./hmed";

describe("định dạng tỷ lệ như HEAD 1.0", () => {
  it("một chữ số thập phân, dấu phẩy; mẫu số 0 hoặc không có là gạch", () => {
    expect(pct(1, 3)).toBe("33,3%");
    expect(pct(5, 0)).toBe("–");
    expect(rate(0.8461)).toBe("84,6%");
    expect(rate(null)).toBe("–");
    expect(rate(1)).toBe("100,0%");
  });
});

describe("bộ lọc HMED", () => {
  it("đếm cả khoảng ngày bắt đầu ARV là một bộ lọc", () => {
    expect(hmedFilterCount({})).toBe(0);
    expect(hmedFilterCount({ sexes: ["Nữ"], arvFrom: "2020-01-01", arvTo: "2023-12-31" })).toBe(2);
    expect(hmedFilterCount({ risks: [] })).toBe(0);
  });

  it("bỏ chọn hết là bỏ bộ lọc; đổi tỉnh thì bỏ các xã của tỉnh khác", () => {
    const f = { provinces: ["Tỉnh A", "Tỉnh B"], communes: ["Tỉnh A|Xã 1", "Tỉnh B|Xã 2"] };
    expect(setHmedFilter(f, "provinces", ["Tỉnh B"])).toEqual({ provinces: ["Tỉnh B"], communes: ["Tỉnh B|Xã 2"] });
    expect(setHmedFilter(f, "provinces", ["Tỉnh C"])).toEqual({ provinces: ["Tỉnh C"] });
    expect(setHmedFilter(f, "provinces", [])).toEqual({ communes: ["Tỉnh A|Xã 1", "Tỉnh B|Xã 2"] });
    expect(setHmedFilter({ sexes: ["Nam"] }, "sexes", [])).toEqual({});
  });

  it("LECH24 gửi tín hiệu riêng khi bỏ chọn toàn bộ", () => {
    const query = setHmedFilter({}, "sexes", [], true);
    expect(query).toEqual({ sexes: false });
    expect(hmedFilterCount(query, true)).toBe(1);
    expect(setHmedFilter(query, "sexes", ["Nam"])).toEqual({ sexes: ["Nam"] });
    expect(setHmedFilter(query, "sexes", [])).toEqual({});
  });

  it("viên khoảng ngày bắt đầu ARV", () => {
    expect(arvRangePill({})).toBe("Tất cả");
    expect(arvRangePill({ arvFrom: "2020-01-01", arvTo: "2023-12-31" })).toBe("01/01/2020 – 31/12/2023");
    expect(arvRangePill({ arvFrom: "2025-06-01" })).toBe("Từ 01/06/2025");
    expect(arvRangePill({ arvTo: "2015-12-31" })).toBe("Đến 31/12/2015");
  });
});

describe("thang bản đồ HMED (buildCountLegendScale)", () => {
  it("lớp 1 đến 4 theo bội của bước, lớp 5 khi trên 4 bước", () => {
    expect(hmedMapClass(1, 20)).toBe(0);
    expect(hmedMapClass(20, 20)).toBe(0);
    expect(hmedMapClass(21, 20)).toBe(1);
    expect(hmedMapClass(80, 20)).toBe(3);
    expect(hmedMapClass(81, 20)).toBe(4);
    expect(hmedMapClass(5000, 20)).toBe(4);
  });
});

describe("dòng nguồn", () => {
  it("số tệp, bệnh nhân sau gộp, ngày khám mới nhất", () => {
    const r = { source: { files: 3, patients: 852, summary: "", maxVisitDate: "2026-11-29" } } as HmedResult;
    expect(hmedSourceLine(r)).toBe("3 tệp · 852 bệnh nhân sau gộp · khám đến 29/11/2026");
    expect(hmedSourceLine({ source: { files: 1, patients: 0, summary: "", maxVisitDate: "" } } as HmedResult)).toBe("1 tệp · 0 bệnh nhân sau gộp");
  });
});
