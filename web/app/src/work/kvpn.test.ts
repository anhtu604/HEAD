import { describe, expect, it } from "vitest";
import { cleanCount, EMPTY_KVPN, kvpnErrors, kvpnLevels, kvpnParams } from "./kvpn";

describe("số khu vực, cả nước", () => {
  it("nhận số có dấu chấm, khoảng trắng; bỏ số 0 đứng đầu; từ chối số âm, chữ, số quá lớn", () => {
    expect(cleanCount("98.410")).toBe("98410");
    expect(cleanCount(" 98 410 ")).toBe("98410");
    expect(cleanCount("007")).toBe("7");
    expect(cleanCount("")).toBe("");
    expect(cleanCount("-5")).toBeNull();
    expect(cleanCount("12a")).toBeNull();
    expect(cleanCount("123456789")).toBeNull();
  });

  it("mỗi mức cần đủ cả số còn sống và tử vong", () => {
    const d = { ...EMPTY_KVPN, regAlive: "98410", natDead: "x" };
    expect(kvpnErrors(d, "TINH")).toEqual({ regDead: "Nhập cả số tử vong", natDead: "Số nguyên không âm" });
    // Tuyến Viện chỉ có cả nước: ô khu vực không được xét.
    expect(kvpnErrors({ ...EMPTY_KVPN, regAlive: "x" }, "VIEN")).toEqual({});
    expect(kvpnErrors(EMPTY_KVPN, "TINH")).toEqual({});
  });

  it("gửi số đã chuẩn hóa, bỏ mức không dùng ở tuyến", () => {
    const d = { natAlive: "249.715", natDead: "113408", natDate: "2026-09-30", regAlive: "98.410", regDead: "41022", regDate: "" };
    expect(kvpnParams(d, "TINH")).toEqual({ natAlive: "249715", natDead: "113408", natDate: "2026-09-30", regAlive: "98410", regDead: "41022", regDate: "" });
    expect(kvpnParams(d, "TW")).toEqual({ natAlive: "249715", natDead: "113408", natDate: "2026-09-30", regAlive: "", regDead: "", regDate: "" });
    expect(kvpnLevels("XA")).toEqual([]);
  });
});
