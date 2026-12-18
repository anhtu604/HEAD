import { describe, expect, it } from "vitest";
import { canExportRecordItem, canListRecords, identifiedExportLabel, itemTitle, listParams, listSummary, pageRange, panelCaption, sectionTitle, type RecordList } from "./records";

const list = (over: Partial<RecordList> = {}): RecordList => ({
  item: { id: "missing.0", section: "A. Thiếu thông tin (còn sống)", label: "1. Thiếu cả CMND/CCCD", deduped: false, base: "alive" },
  total: 96,
  matched: 96,
  page: 0,
  pageSize: 50,
  pages: 2,
  hasCode: true,
  hasName: true,
  communes: [],
  rows: [],
  ...over,
});

describe("danh sách hồ sơ", () => {
  it("tuyến xã, tỉnh và Trung ương xem được danh sách có định danh; tuyến Viện bị chặn (LECH-22)", () => {
    expect(canListRecords("XA")).toBe(true);
    expect(canListRecords("TINH")).toBe(true);
    expect(canListRecords("TW")).toBe(true);
    expect(canListRecords("VIEN")).toBe(false);
    expect(canListRecords(null)).toBe(false);
  });

  it("ánh xạ nhãn tiếng Việt cho đủ 7 loại tệp xuất có định danh", () => {
    expect(identifiedExportLabel("qualityList")).toBe("Danh sách chất lượng dữ liệu");
    expect(identifiedExportLabel("dedupList")).toBe("Danh sách gộp trùng");
    expect(identifiedExportLabel("dedupDecisions")).toBe("Quyết định gỡ trùng (JSON)");
    expect(identifiedExportLabel("link-reconciliation")).toBe("Danh sách đối soát HIV INFO – HMED");
    expect(identifiedExportLabel("link-warnings")).toBe("Ca chưa khớp và cảnh báo ghép nối");
    expect(identifiedExportLabel("link-combined")).toBe("Bộ dữ liệu chung sau ghép");
    expect(identifiedExportLabel("link-deaths")).toBe("Đối soát tử vong Sổ A6");
    expect(identifiedExportLabel("khac")).toBe("khac");
  });

  it("bỏ số thứ tự của nhãn, rút gọn tên nhóm", () => {
    expect(itemTitle("6. Thiếu thông tin dân tộc")).toBe("Thiếu thông tin dân tộc");
    expect(itemTitle("≤7 ngày")).toBe("≤7 ngày");
    expect(sectionTitle("C. Lỗi logic")).toBe("Cờ lỗi logic");
    expect(panelCaption("C. Lỗi logic")).toBe("Chất lượng dữ liệu · Cờ lỗi logic");
    expect(panelCaption("Vấn đề")).toBe("Vấn đề");
    expect(panelCaption("Phễu dữ liệu")).toBe("Tình hình dịch · Phễu dữ liệu");
    expect(sectionTitle("Khác")).toBe("Khác");
  });

  it("ẩn xuất Excel cho mục cảnh báo (issue.*) và phễu dữ liệu (funnel.*)", () => {
    expect(canExportRecordItem("dup")).toBe(true);
    expect(canExportRecordItem("missing.0")).toBe(true);
    expect(canExportRecordItem("issue.PHCR_XA.a")).toBe(false);
    expect(canExportRecordItem("funnel.read")).toBe(false);
    expect(canExportRecordItem("funnel.secondary")).toBe(false);
    expect(canExportRecordItem("funnel.dedup")).toBe(false);
    expect(canExportRecordItem("funnel.missingDx")).toBe(false);
    expect(canExportRecordItem("funnel.outOfCutoff")).toBe(false);
    expect(canExportRecordItem("funnel.counted")).toBe(false);
  });

  it("dòng tóm tắt theo tập nền và ngày chốt", () => {
    expect(listSummary(list(), "30/11/2026")).toBe("96 hồ sơ còn sống · dữ liệu thô · ngày chốt 30/11/2026");
    const dedup = list({ total: 1234, item: { ...list().item, base: "analysis", deduped: true } });
    expect(listSummary(dedup, null)).toBe("1.234 hồ sơ · dữ liệu đã gộp trùng");
  });

  it("khoảng dòng của trang", () => {
    expect(pageRange(list())).toBe("1–50 / 96");
    expect(pageRange(list({ page: 1 }))).toBe("51–96 / 96");
    expect(pageRange(list({ matched: 0 }))).toBe("0 / 0");
  });

  it("tham số gửi C# giữ truy vấn của màn phân tích", () => {
    const q = { filter: { sex: ["Nam"] }, period: null, cutoff: "2026-11-30" };
    expect(listParams(q, "logic.1", "  bn01 ", null, 2)).toEqual({ ...q, item: "logic.1", search: "bn01", commune: null, page: 2 });
  });
});
