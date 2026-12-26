import { describe, expect, it } from "vitest";
import {
  dataChipText,
  datasetLine,
  draftComplete,
  draftFrom,
  emptyDraft,
  fold,
  forPlace,
  formatBytes,
  formatDate,
  formatStamp,
  hmedLatestVisit,
  hmedOrigin,
  importErrorText,
  placeTitle,
  sourcesFor,
  tierBadge,
  type Dataset,
  type TierSelection,
} from "./work";

const sel = (id: TierSelection["id"], areaLabel: string): TierSelection => ({
  id,
  area: { provinceCode: "90", provinceName: "Tỉnh An Hòa", communeCode: null, communeName: null, institute: null },
  label: "Tuyến",
  shortLabel: "Tuyến ngắn",
  areaLabel,
});

describe("địa bàn", () => {
  it("đủ địa bàn theo từng tuyến", () => {
    expect(draftComplete(emptyDraft("TW"))).toBe(true);
    expect(draftComplete(emptyDraft("TINH"))).toBe(false);
    expect(draftComplete({ ...emptyDraft("TINH"), provinceCode: "90" })).toBe(true);
    expect(draftComplete({ ...emptyDraft("XA"), provinceCode: "90" })).toBe(false);
    expect(draftComplete({ ...emptyDraft("XA"), provinceCode: "90", communeCode: "90001" })).toBe(true);
    expect(draftComplete({ ...emptyDraft("VIEN"), provinceCode: "90" })).toBe(false);
    expect(draftComplete({ ...emptyDraft("VIEN"), institute: "IPHCM" })).toBe(true);
  });

  it("lấy lại địa bàn đã lưu, chưa có thì mặc định tuyến tỉnh", () => {
    expect(draftFrom(null)).toEqual(emptyDraft("TINH"));
    expect(draftFrom(sel("TINH", "Tỉnh An Hòa")).provinceCode).toBe("90");
  });

  it("tiêu đề dải trái", () => {
    expect(placeTitle(emptyDraft("TW"), {})).toBe("Toàn quốc");
    expect(placeTitle(emptyDraft("TINH"), {})).toBe("Chọn tỉnh, thành phố");
    expect(placeTitle(emptyDraft("XA"), { province: "Tỉnh An Hòa" })).toBe("Tỉnh An Hòa");
    expect(placeTitle(emptyDraft("XA"), { province: "Tỉnh An Hòa", commune: "Phường An Lạc" })).toBe("Phường An Lạc, Tỉnh An Hòa");
  });

  it("nhãn tuyến ở thanh điều hướng", () => {
    expect(tierBadge(null).title).toBe("Chưa chọn");
    expect(tierBadge(sel("TINH", "Tỉnh An Hòa"))).toEqual({ title: "Tuyến ngắn", sub: "Tỉnh An Hòa" });
    expect(tierBadge(sel("TW", "Toàn quốc (34 tỉnh/TP · 4 Viện)")).sub).toBe("Toàn quốc");
  });

  it("tìm không dấu", () => {
    expect(fold("  Phường Đông Hưng ")).toBe("phuong dong hung");
    expect(fold("Tỉnh Quảng Yên").includes(fold("quang yen"))).toBe(true);
  });
});

describe("nguồn dữ liệu", () => {
  it("nguồn theo tuyến", () => {
    expect(sourcesFor("XA").map((s) => s.kind)).toEqual(["hivinfo", "hmed", "a6", "tt05"]);
    expect(sourcesFor("TINH").map((s) => s.kind)).toEqual(["hivinfo", "hmed", "tt05", "tt05year"]);
    expect(sourcesFor("TW").map((s) => s.kind)).toEqual(["hivinfo", "hmed", "tt05", "tt05year"]);
  });

  it("định dạng ngày, giờ, dung lượng", () => {
    expect(formatDate("2026-12-01")).toBe("01/12/2026");
    expect(formatDate(null)).toBe("—");
    const now = new Date(2026, 11, 12, 21, 0);
    expect(formatStamp(new Date(2026, 11, 12, 8, 14).toISOString(), now)).toBe("08:14 hôm nay");
    expect(formatStamp(new Date(2026, 11, 1, 8, 14).toISOString(), now)).toBe("01/12/2026 08:14");
    expect(formatBytes(300)).toBe("1 KB");
    expect(formatBytes(5.25 * 1024 * 1024)).toBe("5,3 MB");
    expect(formatBytes(41 * 1024 * 1024)).toBe("41 MB");
  });

  it("dòng mô tả tệp đang dùng", () => {
    const d: Dataset = {
      id: 1,
      kind: "hivinfo",
      fileName: "tep.xlsx",
      fingerprint: "3f9a·c41e",
      exportDate: "2026-12-01",
      importedAt: new Date(2026, 11, 12, 8, 14).toISOString(),
      rowCount: 18402,
      active: true,
    };
    expect(datasetLine(d, new Date(2026, 11, 12, 20, 0))).toBe("Xuất ngày 01/12/2026 · 18.402 dòng · đã lưu trên máy từ 08:14 hôm nay");
  });

  it("thông báo lỗi nạp tệp", () => {
    expect(importErrorText("file.invalid", "Không nhận diện được Tỉnh/TP hiện tại.")).toBe("Không nhận diện được Tỉnh/TP hiện tại.");
    expect(importErrorText("data.busy", "")).toMatch(/^Đang nạp/);
    expect(importErrorText("internal", "")).toBe("Không nạp được tệp.");
  });

  it("danh sách tệp HMED: tỉnh và cơ sở, ngày khám mới nhất", () => {
    expect(hmedOrigin({ facilities: ["OPC 1", "OPC 2", "OPC 3", "OPC 4"], provinces: ["Tỉnh An Hòa"], maxVisitDate: "" })).toBe("Tỉnh An Hòa · OPC 1; OPC 2 (+2)");
    expect(hmedOrigin({ facilities: ["OPC 1"], provinces: [], maxVisitDate: "" })).toBe("OPC 1");
    expect(hmedOrigin({ facilities: [], provinces: [], maxVisitDate: "" })).toBe("Không rõ");
    expect(hmedOrigin(undefined)).toBe("Không rõ");
    const file = (id: number, maxVisitDate: string): Dataset => ({
      id,
      kind: "hmed",
      fileName: `HMED_${id}.xlsx`,
      fingerprint: "0000·0000",
      exportDate: "2026-11-28",
      importedAt: "2026-12-01T01:20:00.000Z",
      rowCount: 10,
      active: true,
      hmed: { facilities: [], provinces: [], maxVisitDate },
    });
    expect(hmedLatestVisit([file(1, "2026-11-25"), file(2, "2026-11-27"), file(3, "")])).toBe("2026-11-27");
    expect(hmedLatestVisit([file(1, "")])).toBeNull();
  });
});

describe("thẻ dữ liệu trên thanh tiêu đề", () => {
  const ds = (id: number, kind: Dataset["kind"], exportDate: string | null, active = true, extra: Partial<Dataset> = {}): Dataset => ({
    id,
    kind,
    fileName: "t.xlsx",
    fingerprint: "",
    exportDate,
    importedAt: "2026-12-01T00:00:00Z",
    rowCount: 1,
    active,
    ...extra,
  });

  it("TT05 lấy quý mới nhất đang dùng kể cả khi nạp trước 7 giờ Việt Nam", () => {
    const datasets = [
      ds(1, "tt05", null, true, { tt05Period: "Quý 1/2026", importedAt: "2025-12-31T19:00:00Z" }),
      ds(2, "tt05", null, true, { tt05Period: "Quý 4/2025" }),
      ds(3, "tt05", null, false, { tt05Period: "Quý 2/2026" }),
    ];
    expect(dataChipText({ datasets, storageBytes: 0 }, "TW")).toBe("TT05 Quý 1/2026");
    expect(dataChipText({ datasets: [ds(1, "tt05", null)], storageBytes: 0 }, "TINH")).toBe("TT05 chưa rõ kỳ");
  });

  it("tệp Thông tư 05 của xã chỉ hiện ở đúng xã đã nạp", () => {
    const xa = "tt05xa" as "tt05";
    const all = { storageBytes: 0, datasets: [ds(1, "tt05", null), ds(2, xa, null, true, { tt05Area: "90/1", tt05Period: "Quý 3/2026" }), ds(3, xa, null, true, { tt05Area: "90/2" }),
      ds(4, xa, null, false, { tt05Area: "90/1" }), ds(5, "tt05year", null), ds(6, "hmed", null)] };
    const seen = (id: "XA" | "TINH", communeCode: string | null) => forPlace(all, id, { provinceCode: "90", communeCode }).datasets.map((d) => [d.id, d.kind]);
    expect(seen("XA", "1")).toEqual([[2, "tt05"], [4, "tt05"], [6, "hmed"]]);
    expect(seen("XA", "2")).toEqual([[3, "tt05"], [6, "hmed"]]);
    expect(seen("TINH", null)).toEqual([[1, "tt05"], [5, "tt05year"], [6, "hmed"]]);
    expect(dataChipText(forPlace(all, "XA", { provinceCode: "90", communeCode: "1" }), "XA")).toBe("HMED chưa rõ ngày · TT05 Quý 3/2026");
  });

  it("một nguồn ghi đủ ngày", () => {
    expect(dataChipText({ datasets: [ds(1, "hivinfo", "2026-11-30")], storageBytes: 0 }, "TINH")).toBe("HIV INFO 30/11/2026");
  });

  it("nhiều nguồn ghi ngày/tháng; HMED không có ngày xuất thì lấy ngày khám mới nhất; bỏ tệp không dùng", () => {
    const hmed = { facilities: [], provinces: [], maxVisitDate: "2026-11-27" };
    const data = {
      datasets: [ds(1, "hivinfo", "2026-11-30"), ds(2, "hmed", null, true, { hmed }), ds(3, "hmed", "2026-12-05", false), ds(4, "a6", "2026-11-20")],
      storageBytes: 0,
    };
    expect(dataChipText(data, "TINH")).toBe("HIV INFO 30/11 · HMED 27/11");
    expect(dataChipText(data, "XA")).toBe("HIV INFO 30/11 · HMED 27/11 · Sổ A6 20/11");
  });

  it("không rõ ngày", () => {
    expect(dataChipText({ datasets: [ds(1, "hivinfo", null)], storageBytes: 0 }, "TW")).toBe("HIV INFO chưa rõ ngày");
  });
});
