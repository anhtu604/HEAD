import { describe, expect, it } from "vitest";
import {
  checkText,
  draftErrors,
  draftOf,
  issueCount,
  issueGroups,
  issueHeading,
  paramsOf,
  parseMonth,
  phcrBars,
  phcrRows,
  placeName,
  plain,
  visibleIssues,
  type Issue,
  type IssuesResult,
} from "./issues";

const issue = (over: Partial<Issue> = {}): Issue => ({
  id: "issue.TRUNG",
  code: "TRUNG",
  label: "Bản ghi trùng",
  area: null,
  group: "Chất lượng",
  weight: 15,
  level: "yellow",
  problem: "3 bản ghi đã được gộp.",
  count: 3,
  where: null,
  check: "Kiểm tra hồ sơ nghi trùng.",
  question: "?",
  source: "CCCD",
  list: "dup",
  ...over,
});

const phcr = { province: "Tỉnh An Hòa", commune: "An Lạc", a: 4, b: 6, c: 9, x: 14, monthT: 2, mean: 6.33, sd: 2.52, threshold: 11.37, meanPlusK: 8.33, excess: 7.67, minMonthly: 3, criteria: "Chính", primary: true, supplement: false };

const result = (over: Partial<IssuesResult["phcr"]> = {}): IssuesResult => ({
  cutoff: "2026-11-30",
  lifeCutoff: "2026-11-30",
  period: { y1: 2022, y2: 2026, m1: 1, m2: 11, full: false, label: "2022–2026", comparisonLabel: "Cùng kỳ" },
  tierLabel: "Tuyến tỉnh",
  red: 1,
  yellow: 1,
  issues: [],
  quiet: [],
  thresholds: [],
  phcr: {
    params: { minExcess: 2, sdMode: "sample", evalMonth: "", minMonthlyByProvince: {} },
    month: "2026-11",
    monthLabel: "11/2026",
    windows: { a: ["12/2022", "11/2023"], b: ["12/2023", "11/2024"], c: ["12/2024", "11/2025"], x: ["12/2025", "11/2026"] },
    sdLabel: "SD mẫu (n−1)",
    hasBaseline: true,
    baselineNote: null,
    communes: 12,
    red: 1,
    yellow: 0,
    suggestionLabel: "Gợi ý",
    disclaimer: "Đây là tín hiệu cảnh báo.",
    provinces: [{ province: "Tỉnh An Hòa", key: "an hoa", suggested: null, minMonthly: null, communes: 12, red: 1, yellow: 0 }],
    byProvince: false,
    ...over,
  },
});

describe("màn Vấn đề", () => {
  it("lọc theo mức và nhóm, giữ thứ tự", () => {
    const list = [issue({ id: "a", level: "red", group: "Ở đâu" }), issue({ id: "b" }), issue({ id: "c", level: "red" })];
    expect(visibleIssues(list, "red", "").map((i) => i.id)).toEqual(["a", "c"]);
    expect(visibleIssues(list, "all", "Chất lượng").map((i) => i.id)).toEqual(["b", "c"]);
    expect(issueGroups(list)).toEqual(["Ở đâu", "Chất lượng"]);
  });

  it("tiêu đề, số đếm theo loại", () => {
    expect(placeName("An Lạc")).toBe("Xã An Lạc");
    expect(placeName("Phường An Lạc")).toBe("Phường An Lạc");
    expect(issueHeading(issue({ code: "PHCR_XA", group: "Ở đâu", phcr })).title).toBe("Cảnh báo dịch Xã An Lạc");
    expect(issueCount(issue({ count: 1234 }))).toBe("1.234 bản ghi");
    expect(issueCount(issue({ code: "CHUA_ARV", count: 5 }))).toBe("5 ca");
  });

  it("phần kiểm tra bỏ đoạn khoanh vùng đã hiện riêng", () => {
    const where = "Trong 3 hồ sơ liên quan: …";
    expect(checkText(issue({ where, check: `${where} Kiểm tra trước khi kết luận: không có mẫu số.` }))).toBe("Không có mẫu số.");
    expect(checkText(issue({ where, check: where }))).toBeNull();
    expect(checkText(issue())).toBe("Kiểm tra hồ sơ nghi trùng.");
  });

  it("biểu đồ PHCR có bốn cột và thang đủ chứa ngưỡng", () => {
    const b = phcrBars(phcr, result().phcr.windows);
    expect(b.bars.map((x) => x.key)).toEqual(["A", "B", "C", "X"]);
    expect(b.bars[3]!.range).toBe("12/2025–11/2026");
    expect(b.max).toBe(14);
    expect(phcrBars({ ...phcr, a: 0, b: 0, c: 0, x: 0, threshold: 0, meanPlusK: 2 }, result().phcr.windows).max).toBe(2);
  });

  it("thẻ tham số nêu tháng T, k, ngưỡng tháng", () => {
    const rows = phcrRows(result());
    expect(rows[0]!.v).toBe("11/2026 (theo ngày chốt)");
    expect(rows.find((r) => r.k === "Đỏ")!.v).toBe("X > TB + 2 SD và X > TB + 2");
    expect(rows.find((r) => r.k === "Vàng")!.v).toBe("Không dùng ngưỡng tháng");
    const set = result({ params: { minExcess: 2.5, sdMode: "population", evalMonth: "2026-06", minMonthlyByProvince: {} }, monthLabel: "06/2026", provinces: [{ ...result().phcr.provinces[0]!, minMonthly: 3 }] });
    const r2 = phcrRows(set);
    expect(r2[0]!.v).toBe("06/2026 (chọn tay)");
    expect(r2.find((r) => r.k === "Đỏ")!.v).toBe("X > TB + 2 SD và X > TB + 2,5");
    expect(r2.find((r) => r.k === "Vàng")!.v).toBe("Ca tháng T ≥ 3");
  });

  it("đọc tháng như HEAD 1.0", () => {
    expect(parseMonth("6/2026")).toBe("2026-06");
    expect(parseMonth(" 2026-11 ")).toBe("2026-11");
    expect(parseMonth("13/2026")).toBeNull();
    expect(parseMonth("2026/06")).toBeNull();
  });

  it("bản nháp tham số: kiểm tra và chuyển thành tham số gửi đi", () => {
    const d = draftOf(result());
    expect(d).toEqual({ k: "2", sdMode: "sample", byCutoff: true, month: "", provinces: {} });
    expect(draftErrors({ ...d, k: "-1" }).k).toBeDefined();
    expect(draftErrors({ ...d, byCutoff: false, month: "2026" }).month).toBeDefined();
    expect(draftErrors({ ...d, provinces: { "an hoa": "x" } })["an hoa"]).toBeDefined();
    expect(draftErrors(d)).toEqual({});
    const p = paramsOf({ k: "2,5", sdMode: "population", byCutoff: false, month: "6/2026", provinces: { "an hoa": "2,6", "ha noi": "0", "hue": "" } }, { hue: 4, "ca mau": 1 });
    expect(p).toEqual({ minExcess: 2.5, sdMode: "population", evalMonth: "2026-06", minMonthlyByProvince: { "an hoa": 3, "ha noi": null, "ca mau": 1 } });
  });

  it("D09 (A7): thẻ tham số và hộp thoại giữ nguyên độ chính xác k (2,99, 3, 2,125)", () => {
    expect(plain(2.99)).toBe("2,99");
    expect(plain(3)).toBe("3");
    expect(plain(2.125)).toBe("2,125");

    const withK = (minExcess: number) =>
      result({ params: { minExcess, sdMode: "sample", evalMonth: "", minMonthlyByProvince: {} } });

    expect(phcrRows(withK(2.99)).find((r) => r.k === "Đỏ")!.v).toBe("X > TB + 2 SD và X > TB + 2,99");
    expect(phcrRows(withK(3)).find((r) => r.k === "Đỏ")!.v).toBe("X > TB + 2 SD và X > TB + 3");
    expect(phcrRows(withK(2.125)).find((r) => r.k === "Đỏ")!.v).toBe("X > TB + 2 SD và X > TB + 2,125");

    expect(draftOf(withK(2.99)).k).toBe("2,99");
    expect(draftOf(withK(3)).k).toBe("3");
    expect(draftOf(withK(2.125)).k).toBe("2,125");
  });
});
