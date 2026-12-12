import { describe, expect, it } from "vitest";
import { navFor } from "../shell/AppShell";
import {
  attemptsLeft,
  confirmsRecovery,
  countdown,
  formatRecoveryInput,
  initials,
  lockedLine,
  normalizeRecovery,
  passwordChecks,
  recoveryGroups,
  sessionErrorText,
} from "./session";

describe("passwordChecks", () => {
  it("đếm ký tự theo điểm mã sau NFC, như PasswordPolicy của C#", () => {
    expect(passwordChecks("123456789", "").longEnough).toBe(false);
    expect(passwordChecks("mậtkhẩu-xy", "").longEnough).toBe(true);
    // "ậ" viết tách dấu (NFD) vẫn là một ký tự sau NFC.
    expect(passwordChecks("mậtkhau-xy", "").longEnough).toBe(true);
    expect(passwordChecks("mậtkhau-x", "").longEnough).toBe(false);
  });

  it("không cho chứa tên hiển thị từ 3 ký tự, không phân biệt hoa thường", () => {
    expect(passwordChecks("abcMai12345", "mai").noName).toBe(false);
    expect(passwordChecks("abcmai12345", "Ma").noName).toBe(true);
    expect(passwordChecks("matkhau-moi-1", "Nguyễn Thị Mai").noName).toBe(true);
  });
});

describe("mã khôi phục", () => {
  const code = "7KQ2-M9XA-4TRD-W8HB-0PZN-C3VE";

  it("chuẩn hóa như RecoveryCode.Normalize: O → 0, I và L → 1, bỏ ký tự lạ", () => {
    expect(normalizeRecovery("7kq2 m9xa-4trd")).toBe("7KQ2M9XA4TRD");
    expect(normalizeRecovery("oil")).toBe("011");
    expect(normalizeRecovery("u!")).toBe("");
  });

  it("tách 6 nhóm và định dạng khi gõ", () => {
    expect(recoveryGroups(code)).toEqual(["7KQ2", "M9XA", "4TRD", "W8HB", "0PZN", "C3VE"]);
    expect(formatRecoveryInput("7kq2m9x")).toBe("7KQ2-M9X");
  });

  it("xác nhận bằng nhóm 2 và nhóm 5", () => {
    expect(confirmsRecovery(code, { 2: "m9xa", 5: "OPZN" })).toBe(true);
    expect(confirmsRecovery(code, { 2: "M9XA" })).toBe(false);
    expect(confirmsRecovery(code, { 2: "M9XA", 5: "0PZM" })).toBe(false);
  });
});

describe("mở khóa", () => {
  it("số lần còn thử trước lần chờ kế tiếp (5 lần mỗi bậc)", () => {
    expect(attemptsLeft(1)).toBe(4);
    expect(attemptsLeft(3)).toBe(2);
    expect(attemptsLeft(4)).toBe(1);
    expect(attemptsLeft(6)).toBe(4);
  });

  it("đếm lùi phút:giây, làm tròn lên", () => {
    expect(countdown(28)).toBe("0:28");
    expect(countdown(64.2)).toBe("1:05");
    expect(countdown(-3)).toBe("0:00");
  });

  it("dòng lý do khóa; lần chạy mới hoặc đóng cửa sổ thì không ghi", () => {
    const at = new Date(2026, 11, 12, 10, 42).toISOString();
    expect(lockedLine({ lastLockReason: "SystemSleep", lastLockedAt: at })).toBe("Phiên đã khóa lúc 10:42 vì máy ngủ");
    expect(lockedLine({ lastLockReason: "Idle", lastLockedAt: at })).toContain("vì không thao tác");
    expect(lockedLine({ lastLockReason: "WindowClosing", lastLockedAt: at })).toBeNull();
    expect(lockedLine({ lastLockReason: null, lastLockedAt: null })).toBeNull();
  });

  it("chữ viết tắt của họ và tên", () => {
    expect(initials("Nguyễn Thị Mai")).toBe("NM");
    expect(initials("an")).toBe("A");
    expect(initials(null)).toBe("?");
  });

  it("thông báo theo mã lỗi; mã lạ dùng thông báo của C#", () => {
    expect(sessionErrorText("password.toocommon", "")).toContain("phổ biến");
    expect(sessionErrorText("password.wrong", "Mật khẩu hiện tại không đúng.")).toBe("Mật khẩu hiện tại không đúng.");
  });
});

describe("điều hướng theo tuyến", () => {
  const ids = (tier: Parameters<typeof navFor>[0]) => navFor(tier).flatMap((g) => g.items.map((i) => i.id));

  it("chưa chọn tuyến thì ẩn TT05, Ghép nối, Tử vong A6", () => {
    expect(ids(null)).not.toContain("tt05");
    expect(ids(null)).not.toContain("a6");
    expect(ids(null)).toContain("settings");
  });

  it("tuyến xã có Ghép nối và A6, không có TT05; tuyến Viện không có Ghép nối", () => {
    expect(ids("XA")).toEqual(expect.arrayContaining(["link", "a6"]));
    expect(ids("XA")).not.toContain("tt05");
    expect(ids("VIEN")).toContain("tt05");
    expect(ids("VIEN")).not.toContain("link");
  });
});
