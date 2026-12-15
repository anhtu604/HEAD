// Theo dõi một lần mở dữ liệu cho chỉ báo đang tải: bắt đầu khi `active` bật, đi theo sự kiện load.progress của việc `job`,
// kết thúc khi `active` tắt. Xong mà không lỗi thì nhớ số giây (prefs ui.loadSeconds.<job>) để lần sau ước lượng; lỗi thì giữ
// tên bước đang chạy để báo "Dừng ở bước …". Chưa tới 0,3 giây thì chưa hiện (mở nhanh không nháy).
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Bridge } from "../bridge";
import { advance, loadFraction, rememberSeconds, startLoad, type LoadJob, type LoadStage, type LoadState } from "./loadProgress";

const SHOW_AFTER_MS = 300;

export type LoadProgress = {
  stages: LoadStage[];
  state: LoadState | null;
  /** Đã quá 0,3 giây: hiện khung xương và thẻ tiến độ. */
  visible: boolean;
  fraction: number;
  elapsedSeconds: number;
  /** Số giây của lần mở trước, chưa có thì null. */
  lastSeconds: number | null;
  /** Bước đang chạy khi lần mở vừa rồi lỗi. */
  stoppedAt: string | null;
};

/**
 * <paramref name="active"/>: đang chờ lần mở đầu (chưa có kết quả). Khi tắt: <paramref name="failed"/> là lỗi,
 * <paramref name="finished"/> là đã có kết quả (rời màn giữa chừng thì không nhớ số giây).
 */
export function useLoadProgress(bridge: Bridge, job: LoadJob, stages: LoadStage[], active: boolean, finished: boolean, failed: boolean): LoadProgress {
  const [state, setState] = useState<LoadState | null>(null);
  const [now, setNow] = useState(() => performance.now());
  const [lastSeconds, setLastSeconds] = useState<number | null>(null);
  const [stoppedAt, setStoppedAt] = useState<string | null>(null);
  // Giá trị mới nhất cho trình nghe sự kiện và hiệu ứng bật/tắt (cập nhật sau mỗi lần vẽ, trước các useEffect).
  const latest = useRef({ stages, active, finished, failed, state });
  useLayoutEffect(() => {
    latest.current = { stages, active, finished, failed, state };
  });

  useEffect(() => {
    bridge
      .call<string | null>("prefs.get", { key: `ui.loadSeconds.${job}` })
      .then((v) => {
        const n = Number(v);
        if (v !== null && Number.isInteger(n) && n > 0) setLastSeconds(n);
      })
      .catch(() => {});
  }, [bridge, job]);

  useEffect(
    () =>
      bridge.on("load.progress", (payload) => {
        const p = payload as { job?: unknown; stage?: unknown } | null;
        if (!latest.current.active || p?.job !== job || typeof p.stage !== "string") return;
        const stage = p.stage;
        const at = performance.now();
        setState((s) => (s ? advance(s, latest.current.stages, stage, at) : s));
      }),
    [bridge, job],
  );

  // Bật: bắt đầu đếm. Tắt: xong thì nhớ số giây, lỗi thì nhớ bước đang chạy.
  useEffect(() => {
    if (active) {
      const at = performance.now();
      setState(startLoad(at));
      setNow(at);
      setStoppedAt(null);
      return;
    }
    const s = latest.current.state;
    if (!s) return;
    const at = performance.now();
    if (latest.current.failed) {
      setStoppedAt(latest.current.stages[s.current]?.label ?? null);
    } else if (latest.current.finished && at - s.startedAt >= 1000) {
      const seconds = rememberSeconds(at - s.startedAt);
      setLastSeconds(seconds);
      bridge.call("prefs.set", { key: `ui.loadSeconds.${job}`, value: String(seconds) }).catch(() => {});
    }
    setState(null);
  }, [active, bridge, job]);

  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(performance.now()), 200);
    return () => window.clearInterval(timer);
  }, [active]);

  const visible = state !== null && now - state.startedAt >= SHOW_AFTER_MS;
  return {
    stages,
    state,
    visible,
    fraction: state ? loadFraction(state, stages, now, lastSeconds) : 0,
    elapsedSeconds: state ? Math.floor((now - state.startedAt) / 1000) : 0,
    lastSeconds,
    stoppedAt,
  };
}
