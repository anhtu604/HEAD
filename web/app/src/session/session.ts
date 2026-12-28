// Kiểu dữ liệu và quy tắc của phiên làm việc phía giao diện (thiết kế mục 11). Kiểm tra chính thức nằm ở C#
// (PasswordPolicy, RecoveryCode, LockoutPolicy); ở đây chỉ để gợi ý ngay khi gõ và hiện thông báo dễ hiểu.

export type SessionState = "NoAccount" | "Locked" | "Unlocked";
export type LockReason = "Manual" | "Idle" | "SystemSleep" | "ScreenLocked" | "WindowClosing" | "Reset";
export type UnlockOutcome = "Success" | "WrongSecret" | "LockedOut" | "NoAccount" | "NoRecovery" | "AlreadyUnlocked";

export type SessionStatus = {
  state: SessionState;
  userName: string | null;
  hasRecovery: boolean;
  passwordChangeRequired: boolean;
  idleMinutes: number;
  resetPhrase: string;
  lastLockReason: LockReason | null;
  lastLockedAt: string | null;
  /** Đang giữ lại bản cũ sau khi cập nhật (QĐ-T93): chưa nhận lệnh nào khác. */
  preparing?: boolean;
  /** Chưa giữ được bản cũ: hiện ở màn mở khóa, trước khi bản mới ghi vào dữ liệu. */
  archiveError?: { error: string; dataDirectory: string } | null;
};

export type UnlockReply = { outcome: UnlockOutcome; retryAfterSeconds: number; failedCount: number };

export type Theme = "light" | "dark" | "auto";

export const PASSWORD_MIN_LENGTH = 10;
/** Số lần sai liên tiếp trước mỗi lần phải chờ (LockoutPolicy.FailuresPerStep). */
export const FAILURES_PER_STEP = 5;
export const RECOVERY_LENGTH = 24;
export const IDLE_CHOICES = [5, 10, 15, 30, 60] as const;

/** Các điều kiện mật khẩu hiện dưới ô nhập; mật khẩu phổ biến chỉ C# biết nên chỉ báo sau khi gửi. */
export function passwordChecks(password: string, userName: string) {
  const length = [...password.normalize("NFC")].length;
  const name = userName.trim().normalize("NFC").toLocaleLowerCase("vi");
  return {
    longEnough: length >= PASSWORD_MIN_LENGTH,
    noName: name.length < 3 || !password.normalize("NFC").toLocaleLowerCase("vi").includes(name),
  };
}

/** Thông báo cho mã lỗi của SessionException (C#). */
export function sessionErrorText(code: string, fallback: string): string {
  switch (code) {
    case "password.tooshort":
      return `Mật khẩu phải có ít nhất ${PASSWORD_MIN_LENGTH} ký tự.`;
    case "password.toocommon":
      return "Mật khẩu này quá phổ biến. Chọn mật khẩu khác.";
    case "password.containsusername":
      return "Mật khẩu không được chứa tên hiển thị.";
    case "name.empty":
      return "Chưa nhập tên hiển thị.";
    case "reset.phrase":
      return "Cụm xác nhận không đúng.";
    case "timeout":
      return "Ứng dụng không phản hồi. Thử lại.";
    default:
      return fallback || "Có lỗi xảy ra. Thử lại.";
  }
}

const REASON_TEXT: Partial<Record<LockReason, string>> = {
  Manual: "khi bấm Khóa",
  Idle: "vì không thao tác",
  SystemSleep: "vì máy ngủ",
  ScreenLocked: "vì màn hình máy bị khóa",
};

/** "Phiên đã khóa lúc 10:42 vì máy ngủ"; lần chạy mới (chưa khóa lần nào) thì null. */
export function lockedLine(status: Pick<SessionStatus, "lastLockReason" | "lastLockedAt">): string | null {
  if (!status.lastLockReason || !status.lastLockedAt) return null;
  const reason = REASON_TEXT[status.lastLockReason];
  if (!reason) return null;
  const at = new Date(status.lastLockedAt);
  const time = at.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  return `Phiên đã khóa lúc ${time} ${reason}`;
}

/** Số lần còn thử được trước lần phải chờ kế tiếp. */
export function attemptsLeft(failedCount: number): number {
  return FAILURES_PER_STEP - (failedCount % FAILURES_PER_STEP);
}

/** 0:28, 1:05 */
export function countdown(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Chữ viết tắt cho hình đại diện: chữ đầu của họ và của tên ("Nguyễn Thị Mai" → "NM"). */
export function initials(name: string | null): string {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const first = words[0]!.charAt(0);
  const last = words.length > 1 ? words[words.length - 1]!.charAt(0) : "";
  return (first + last).toLocaleUpperCase("vi");
}

/** Chuẩn hóa mã khôi phục như C# (RecoveryCode.Normalize): bỏ dấu gạch, khoảng trắng; O → 0, I và L → 1. */
export function normalizeRecovery(input: string): string {
  const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  let out = "";
  for (const ch of input.toUpperCase()) {
    const mapped = ch === "O" ? "0" : ch === "I" || ch === "L" ? "1" : ch;
    if (alphabet.includes(mapped)) out += mapped;
  }
  return out;
}

/** Tách mã khôi phục đã định dạng thành 6 nhóm 4 ký tự. */
export function recoveryGroups(code: string): string[] {
  const n = normalizeRecovery(code);
  return Array.from({ length: Math.ceil(n.length / 4) }, (_, i) => n.slice(i * 4, i * 4 + 4));
}

/** Định dạng mã khôi phục khi đang gõ: XXXX-XXXX-… */
export function formatRecoveryInput(input: string): string {
  return recoveryGroups(input).join("-");
}

/** Hai nhóm người dùng phải gõ lại để xác nhận đã chép mã (đánh số từ 1). */
export const CONFIRM_GROUPS = [2, 5] as const;

export function confirmsRecovery(code: string, typed: Record<number, string>): boolean {
  const groups = recoveryGroups(code);
  return CONFIRM_GROUPS.every((g) => normalizeRecovery(typed[g] ?? "") === groups[g - 1]);
}
