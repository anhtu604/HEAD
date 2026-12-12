// Máy chủ giả cho `npm run dev`: mô phỏng các phương thức host.*, session.*, prefs.* của C# trong bộ nhớ, đủ để xem và thử
// giao diện trong trình duyệt. Không có mã hóa hay lưu trữ thật. Chỉ được nạp khi import.meta.env.DEV.
// Thêm ?state=locked hoặc ?state=unlocked vào địa chỉ để bắt đầu ở trạng thái đó (mật khẩu thử: matkhau-thu-1).
import type { Transport } from "../bridge";

type Account = { name: string; password: string; recovery: string | null };

const RESET_PHRASE = "XÓA TOÀN BỘ DỮ LIỆU";
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

class SessionError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export function mockTransport(): Transport {
  let handler: (message: string) => void = () => {};
  const start = new URLSearchParams(location.search).get("state");
  let account: Account | null =
    start === "locked" || start === "unlocked" ? { name: "Nguyễn Thị Mai", password: "matkhau-thu-1", recovery: "7KQ2M9XA4TRDW8HB0PZNC3VE" } : null;
  let unlocked = start === "unlocked";
  let mustChange = false;
  let failed = 0;
  let waitUntil = 0;
  let idle = 15;
  let lastLock: { reason: string; at: string } | null = start === "locked" ? { reason: "SystemSleep", at: new Date().toISOString() } : null;
  const prefs = new Map<string, unknown>();

  const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => ALPHABET[b % 32]).join("");
  const fmt = (c: string) => c.match(/.{4}/g)!.join("-");
  const norm = (s: string) =>
    [...s.toUpperCase()].map((c) => (c === "O" ? "0" : c === "I" || c === "L" ? "1" : c)).filter((c) => ALPHABET.includes(c)).join("");
  const emit = (event: string, payload: unknown) => setTimeout(() => handler(JSON.stringify({ event, payload })), 0);
  const lock = (reason: string) => {
    if (!unlocked) return;
    unlocked = false;
    mustChange = false;
    lastLock = { reason, at: new Date().toISOString() };
    emit("session.locked", { reason });
  };
  const checkPassword = (pw: string, name: string) => {
    if ([...pw].length < 10) throw new SessionError("password.tooshort", "");
    if (["1234567890", "matkhau123", "password123"].includes(pw)) throw new SessionError("password.toocommon", "");
    if (name.trim().length >= 3 && pw.toLowerCase().includes(name.trim().toLowerCase())) throw new SessionError("password.containsusername", "");
  };
  const unlockWith = (secret: string, recovery: boolean) => {
    if (!account) return { outcome: "NoAccount", retryAfterSeconds: 0, failedCount: 0 };
    const now = Date.now();
    if (now < waitUntil) return { outcome: "LockedOut", retryAfterSeconds: Math.ceil((waitUntil - now) / 1000), failedCount: failed };
    if (recovery && !account.recovery) return { outcome: "NoRecovery", retryAfterSeconds: 0, failedCount: failed };
    const ok = recovery ? norm(secret) === account.recovery : secret === account.password;
    if (!ok) {
      failed++;
      if (failed % 5 === 0) {
        waitUntil = now + 30_000 * 2 ** (failed / 5 - 1);
        return { outcome: "LockedOut", retryAfterSeconds: Math.ceil((waitUntil - now) / 1000), failedCount: failed };
      }
      return { outcome: "WrongSecret", retryAfterSeconds: 0, failedCount: failed };
    }
    failed = 0;
    unlocked = true;
    mustChange = recovery;
    return { outcome: "Success", retryAfterSeconds: 0, failedCount: 0 };
  };
  const requireOpen = () => {
    if (!unlocked) throw new SessionError("locked", "Phiên đang khóa.");
  };

  const methods: Record<string, (p: Record<string, unknown>) => unknown> = {
    "host.info": () => ({ appVersion: "2.0.0-dev", runtime: "trình duyệt (máy chủ giả)", os: navigator.platform, webview: "dev", tempPath: "", escapeProbe: null, selfCheck: false }),
    "host.log": () => null,
    "session.status": () => ({
      state: unlocked ? "Unlocked" : account ? "Locked" : "NoAccount",
      userName: account?.name ?? null,
      hasRecovery: !!account?.recovery,
      passwordChangeRequired: mustChange,
      idleMinutes: idle,
      resetPhrase: RESET_PHRASE,
      lastLockReason: lastLock?.reason ?? null,
      lastLockedAt: lastLock?.at ?? null,
    }),
    "session.create": (p) => {
      const name = String(p.userName ?? "");
      if (!name.trim()) throw new SessionError("name.empty", "");
      checkPassword(String(p.password), name);
      const recovery = p.withRecovery ? newCode() : null;
      account = { name: name.trim(), password: String(p.password), recovery };
      unlocked = true;
      return { recoveryCode: recovery ? fmt(recovery) : null };
    },
    "session.unlock": (p) => unlockWith(String(p.password), false),
    "session.unlockRecovery": (p) => unlockWith(String(p.code), true),
    "session.setNewPassword": (p) => {
      requireOpen();
      checkPassword(String(p.password), account!.name);
      account!.password = String(p.password);
      mustChange = false;
      return null;
    },
    "session.changePassword": (p) => {
      requireOpen();
      if (p.current !== account!.password) throw new SessionError("password.wrong", "Mật khẩu hiện tại không đúng.");
      checkPassword(String(p.password), account!.name);
      account!.password = String(p.password);
      return null;
    },
    "session.regenerateRecovery": () => {
      requireOpen();
      account!.recovery = newCode();
      return { recoveryCode: fmt(account!.recovery) };
    },
    "session.removeRecovery": () => {
      requireOpen();
      account!.recovery = null;
      return null;
    },
    "session.setIdleMinutes": (p) => {
      requireOpen();
      idle = Number(p.minutes);
      return null;
    },
    "session.touch": () => null,
    "session.lock": () => {
      lock("Manual");
      return null;
    },
    "session.reset": (p) => {
      if (String(p.confirmation).trim().toUpperCase() !== RESET_PHRASE) throw new SessionError("reset.phrase", "Cụm xác nhận không đúng.");
      lock("Reset");
      account = null;
      lastLock = null;
      failed = 0;
      return null;
    },
    "prefs.get": (p) => {
      requireOpen();
      return prefs.get(String(p.key)) ?? null;
    },
    "prefs.set": (p) => {
      requireOpen();
      prefs.set(String(p.key), p.value);
      return null;
    },
  };

  // Phím tắt khi phát triển: Ctrl+Shift+L giả lập máy ngủ (khóa phiên như C# làm).
  window.addEventListener("keydown", (e) => {
    if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "l") lock("SystemSleep");
  });

  return {
    send(raw) {
      const { id, method, params } = JSON.parse(raw) as { id: number; method: string; params: Record<string, unknown> | null };
      setTimeout(() => {
        const fn = methods[method];
        try {
          if (!fn) throw new SessionError("unknown_method", `Phương thức không tồn tại: ${method}`);
          handler(JSON.stringify({ id, result: fn(params ?? {}) ?? null }));
        } catch (e) {
          const err = e instanceof SessionError ? { code: e.code, message: e.message } : { code: "internal", message: "Lỗi nội bộ." };
          handler(JSON.stringify({ id, error: err }));
        }
      }, 120);
    },
    onMessage(h) {
      handler = h;
    },
  };
}
