import { describe, expect, it } from "vitest";
import { cellText, datedFileName, nd30Header, numericCell, savedMessage, splitTitle, tableText } from "./reports";

describe("reports", () => {
  it("splits table titles into number, name and note", () => {
    expect(splitTitle("4. Ca mới theo nhóm tuổi • So sánh cùng kỳ tháng 1–11 các năm (đến ngày 30/11)")).toEqual({
      no: "4",
      name: "Ca mới theo nhóm tuổi",
      note: "So sánh cùng kỳ tháng 1–11 các năm (đến ngày 30/11)",
    });
    expect(splitTitle("12b. So sánh 4 Viện")).toEqual({ no: "12b", name: "So sánh 4 Viện", note: "" });
    expect(splitTitle("Không số")).toEqual({ no: "", name: "Không số", note: "" });
  });

  it("formats cells the Vietnamese way and spots numeric text", () => {
    expect(cellText(12345)).toBe("12.345");
    expect(cellText(3.5)).toBe("3,5");
    expect(cellText(null)).toBe("");
    expect(cellText("49,5%")).toBe("49,5%");
    expect(numericCell(4)).toBe(true);
    expect(numericCell("49,5%")).toBe(true);
    expect(numericCell("—")).toBe(true);
    expect(numericCell("+12")).toBe(true);
    expect(numericCell("Nam")).toBe(false);
    expect(numericCell(null)).toBe(false);
  });

  it("copies a table as tab-separated text with decimal commas", () => {
    const text = tableText({ title: "1. Tổng quan", headers: ["Chỉ số", "Giá trị"], rows: [["HIV lũy tích", 12345], ["Tỷ số", 3.02], ["Ghi\tchú", null]] });
    expect(text).toBe("1. Tổng quan\r\n\r\nChỉ số\tGiá trị\r\nHIV lũy tích\t12345\r\nTỷ số\t3,02\r\nGhi chú\t");
  });

  it("says where the file was saved, and nothing when cancelled", () => {
    expect(savedMessage({ saved: true, fileName: "Bao_cao_HIV_20261213.xlsx", folder: "D:\\Bao cao" })).toBe("Đã lưu Bao_cao_HIV_20261213.xlsx vào D:\\Bao cao");
    expect(savedMessage({ cancelled: true })).toBeNull();
  });
});

describe("datedFileName", () => {
  it("adds today's date as yyyymmdd", () => {
    expect(datedFileName("HEAD_DS_gop_trung_", new Date(2026, 0, 5, 23, 59))).toBe("HEAD_DS_gop_trung_20260105.xlsx");
    expect(datedFileName("Danh_sach_chat_luong_du_lieu_", new Date(2026, 11, 13))).toBe("Danh_sach_chat_luong_du_lieu_20261213.xlsx");
  });
});

describe("nd30Header", () => {
  it("trims each field and keeps empty ones empty", () => {
    expect(nd30Header({ parentAgency: "  SỞ Y TẾ  ", issuingAgency: "", signerTitle: " GIÁM ĐỐC" })).toEqual({
      parentAgency: "SỞ Y TẾ",
      issuingAgency: "",
      signerTitle: "GIÁM ĐỐC",
    });
  });
});
