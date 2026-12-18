import { describe, expect, it } from "vitest";
import { drillCrumbs, drillPath, drillRoot, drillSteps, drillTier, drillUpTo, type DrillStep } from "./mapDrill";

const province: DrillStep = { kind: "province", label: "Tỉnh An Hòa", before: ["Tỉnh An Hòa", "Tỉnh Bình Lâm", "Tỉnh Cẩm Giang"], after: ["Tỉnh An Hòa"] };
const commune: DrillStep = { kind: "commune", label: "Phường An Lạc", before: undefined, after: ["an lac|an hoa"] };

describe("D10: tầng bản đồ Trung ương → tỉnh → xã", () => {
  it("chỉ có ở tuyến Trung ương, Viện; gốc là Toàn quốc hoặc vùng của Viện", () => {
    expect(["XA", "TINH", "VIEN", "TW"].filter((t) => drillTier(t as "XA"))).toEqual(["VIEN", "TW"]);
    expect(drillRoot("TW", "Toàn quốc (34 tỉnh/TP · 4 Viện)")).toBe("Toàn quốc");
    expect(drillRoot("VIEN", "Miền Nam (8 tỉnh/TP)")).toBe("Miền Nam (8 tỉnh/TP)");
  });

  it("giữ các tầng còn khớp với bộ lọc; bộ lọc đổi ở nơi khác thì bỏ tầng", () => {
    const filter = { province: ["Tỉnh An Hòa"], communeKey: ["an lac|an hoa"] };
    expect(drillSteps([province, commune], filter, ["Tỉnh An Hòa"])).toEqual([province, commune]);
    expect(drillPath(drillCrumbs("Toàn quốc", [province, commune]))).toBe("Toàn quốc › Tỉnh An Hòa › Phường An Lạc");
    // Bỏ lọc xã ở thanh Bộ lọc: còn tầng tỉnh.
    expect(drillSteps([province, commune], { province: ["Tỉnh An Hòa"] }, ["Tỉnh An Hòa"])).toEqual([province]);
    // Đổi tỉnh ở thanh Bộ lọc: tầng tỉnh suy ra từ bộ lọc, lên tầng thì bỏ lọc tỉnh.
    const other = drillSteps([province], { province: ["Tỉnh Bình Lâm"] }, ["Tỉnh Bình Lâm"]);
    expect(other).toEqual([{ kind: "province", label: "Tỉnh Bình Lâm", before: undefined, after: ["Tỉnh Bình Lâm"] }]);
    expect(drillSteps([], {}, ["Tỉnh An Hòa", "Tỉnh Bình Lâm"])).toEqual([]);
    // Lọc xã mà không bấm trên bản đồ.
    expect(drillSteps([], { communeKey: ["x"] }, ["Tỉnh An Hòa", "Tỉnh Bình Lâm"]).map((s) => s.label)).toEqual(["Xã đã lọc"]);
  });

  it("lên một tầng trả lại đúng bộ lọc trước lần bấm", () => {
    const filter = { province: ["Tỉnh An Hòa"], communeKey: ["an lac|an hoa"], sex: ["Nam"] };
    const up = drillUpTo(filter, [province, commune], 1);
    expect(up.steps).toEqual([province]);
    expect(up.filter).toEqual({ province: ["Tỉnh An Hòa"], sex: ["Nam"] });
    const root = drillUpTo(up.filter, up.steps, 0);
    expect(root.steps).toEqual([]);
    expect(root.filter).toEqual({ province: ["Tỉnh An Hòa", "Tỉnh Bình Lâm", "Tỉnh Cẩm Giang"], sex: ["Nam"] });
    // Lên thẳng gốc từ tầng xã.
    expect(drillUpTo(filter, [{ ...province, before: undefined }, commune], 0).filter).toEqual({ sex: ["Nam"] });
  });
});
