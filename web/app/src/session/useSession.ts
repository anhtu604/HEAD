// Trạng thái phiên ở giao diện: đọc từ C#, nghe sự kiện khóa, báo thao tác của người dùng để tính lại thời gian tự khóa.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Bridge } from "../bridge";
import type { SessionStatus, Theme } from "./session";

/** Báo C# người dùng vừa thao tác, không quá một lần mỗi 20 giây (thời gian tự khóa tối thiểu 5 phút). */
const TOUCH_INTERVAL_MS = 20_000;

export function useSession(bridge: Bridge) {
  const [status, setStatus] = useState<SessionStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Tăng mỗi lần khóa: các màn đang mở được dựng lại từ đầu, không giữ dữ liệu đã hiển thị (thiết kế 11.3).
  const [epoch, setEpoch] = useState(0);

  const refresh = useCallback(async () => {
    try {
      setStatus(await bridge.call<SessionStatus>("session.status"));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [bridge]);

  useEffect(() => {
    void refresh();
    return bridge.on("session.locked", () => {
      setEpoch((n) => n + 1);
      void refresh();
    });
  }, [bridge, refresh]);

  // Đang giữ lại bản cũ: hỏi lại đến khi xong.
  const preparing = !!status?.preparing;
  useEffect(() => {
    if (!preparing) return;
    const t = setInterval(() => void refresh(), 300);
    return () => clearInterval(t);
  }, [preparing, refresh]);

  const unlocked = status?.state === "Unlocked";
  const lastTouch = useRef(0);
  useEffect(() => {
    if (!unlocked) return;
    const onActivity = () => {
      const now = Date.now();
      if (now - lastTouch.current < TOUCH_INTERVAL_MS) return;
      lastTouch.current = now;
      bridge.call("session.touch").catch(() => {});
    };
    const events = ["pointerdown", "keydown", "wheel"] as const;
    events.forEach((name) => window.addEventListener(name, onActivity, { passive: true, capture: true }));
    return () => events.forEach((name) => window.removeEventListener(name, onActivity, { capture: true }));
  }, [bridge, unlocked]);

  return { status, error, epoch, refresh };
}

/** Giao diện sáng/tối: trước khi mở khóa theo hệ điều hành; sau đó theo lựa chọn lưu trong CSDL (prefs ui.theme). */
export function useTheme(bridge: Bridge, unlocked: boolean) {
  const [theme, setThemeState] = useState<Theme>("auto");

  useEffect(() => {
    if (!unlocked) {
      setThemeState("auto");
      return;
    }
    bridge
      .call<Theme | null>("prefs.get", { key: "ui.theme" })
      .then((v) => setThemeState(v ?? "auto"))
      .catch(() => {});
  }, [bridge, unlocked]);

  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      document.documentElement.dataset.theme = theme === "auto" ? (media.matches ? "dark" : "light") : theme;
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);

  const setTheme = useCallback(
    (value: Theme) => {
      setThemeState(value);
      bridge.call("prefs.set", { key: "ui.theme", value }).catch(() => {});
    },
    [bridge],
  );

  return { theme, setTheme };
}
