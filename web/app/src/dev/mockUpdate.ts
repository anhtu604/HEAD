// update.* giả cho chế độ dev (concept CapNhat). ?update= chọn tình huống:
//   available  có bản mới trên nguồn         outdated  có bản mới, bản đang dùng cũ hơn bản tối thiểu
//   offline    kiểm tra lỗi mạng             ready     đã tải bản mới
//   done       vừa cập nhật xong (thông báo)  rolledback  đã quay về bản cũ (hộp thoại)
//   keepfail   vừa cập nhật xong nhưng chưa giữ được bản cũ     preparing  đang giữ lại bản cũ (3 giây)
//   previous   đã tải bản mới, tệp chạy của bản trước chưa lưu được
//   migration  mở khóa lần đầu báo db.migration, còn bản cũ để quay về
//   badfile    chọn tệp .headupdate sai chữ ký   dev   bản dựng phát triển, không cập nhật được
// Mặc định: nguồn không có bản mới; chọn tệp trả về bản 2.1.0 hợp lệ.
import type { UpdateArchive, UpdateRelease, UpdateStatus } from "../work/update";

type Fail = (code: string, message: string) => Error;

const DATA = "C:\\Users\\may-thu\\AppData\\Local\\HEAD";

const NEXT: UpdateRelease = {
  version: "2.1.0",
  published: "2026-12-20T03:00:00Z",
  notes: ["Thông tư 05 tuyến xã", "Xuất báo cáo Word, Excel và PowerPoint"],
  size: 36_385_587,
  keyRole: "primary",
  keyLabel: "khóa phát hành chính",
};

export function createMockUpdate(mode: string | null, current: string, emit: (event: string, payload: unknown) => void, fail: Fail) {
  const latestOnSource: UpdateRelease | null = mode === "available" || mode === "ready" || mode === "outdated" ? NEXT : null;
  const state = {
    lastCheck: mode === "available" || mode === "ready" || mode === "outdated" ? new Date(Date.now() - 3_600_000).toISOString() : null as string | null,
    latest: mode === "available" || mode === "outdated" ? NEXT : (null as UpdateRelease | null),
    staged: mode === "ready" || mode === "previous" ? { ...NEXT, origin: "network" as const, fileName: null } : (null as UpdateRelease | null),
    download: null as { received: number; total: number } | null,
    last:
      mode === "done" || mode === "keepfail" || mode === "preparing"
        ? { status: "confirmed" as const, from: "2.0.3", to: current, notes: NEXT.notes }
        : mode === "rolledback"
          ? { status: "rolledBack" as const, from: current, to: "2.1.0", notes: NEXT.notes }
          : mode === "migration"
            ? { status: "applied" as const, from: "2.0.3", to: current, notes: NEXT.notes }
            : null,
    archive:
      mode === "done" || mode === "preparing"
        ? { path: `${DATA}\\backup\\ban-cu\\2.0.3-20261228T094500Z`, error: null, dataDirectory: DATA, keysFailed: 0 }
        : mode === "keepfail"
          ? { path: null, error: "disk", dataDirectory: DATA, keysFailed: 0 }
          : (null as UpdateArchive | null),
    migrationPending: mode === "migration",
    cancel: null as (() => void) | null,
  };

  const status = (): UpdateStatus => ({
    current,
    installable: mode !== "dev",
    problem: mode === "dev" ? "Bản dựng phát triển: chỉ bản phát hành một tệp mới tự cập nhật được." : null,
    hasKeys: true,
    hasSources: true,
    platform: "Windows",
    lastCheck: state.lastCheck,
    latest: state.latest,
    staged: state.staged,
    download: state.download,
    minimumRequired: mode === "outdated" && state.latest ? "2.1.0" : null,
    last: state.last,
    archive: state.archive,
    canRollback: state.last?.status === "applied" && state.migrationPending,
  });

  /** Như khởi động lại ứng dụng: phiên khóa, giữ các tham số khác của trang. */
  const restart = (next: string) => {
    const q = new URLSearchParams(window.location.search);
    q.set("update", next);
    q.set("state", "locked");
    window.location.assign(`${window.location.pathname}?${q.toString()}`);
  };

  const later = <T>(ms: number, run: () => T) =>
    new Promise<T>((resolve, reject) =>
      setTimeout(() => {
        try {
          resolve(run());
        } catch (e) {
          reject(e);
        }
      }, ms),
    );

  const sync: Record<string, (p: Record<string, unknown>) => unknown> = {
    "update.status": () => status(),
    "update.cancel": () => {
      state.cancel?.();
      return status();
    },
    "update.discard": () => {
      state.staged = null;
      return status();
    },
    "update.ack": () => {
      state.last = null;
      state.archive = null;
      return status();
    },
  };

  const async: Record<string, (p?: Record<string, unknown>) => Promise<unknown>> = {
    "update.check": () =>
      later(1200, () => {
        if (mode === "offline") throw fail("update.network", "");
        state.lastCheck = new Date().toISOString();
        state.latest = latestOnSource ?? (mode === null ? null : state.latest);
        return status();
      }),
    "update.download": () =>
      new Promise((resolve, reject) => {
        const total = NEXT.size;
        let received = 0;
        const timer = setInterval(() => {
          received = Math.min(total, received + 1_900_000);
          state.download = { received, total };
          emit("update.progress", { received, total });
          if (received >= total) {
            clearInterval(timer);
            state.download = null;
            state.staged = { ...NEXT, origin: "network", fileName: null };
            state.cancel = null;
            resolve(status());
            emit("update.changed", null);
          }
        }, 200);
        state.cancel = () => {
          clearInterval(timer);
          state.download = null;
          state.cancel = null;
          reject(fail("update.cancelled", "Đã hủy tải."));
        };
      }),
    "update.openFile": () =>
      later(700, () => {
        if (mode === "badfile") throw fail("update.signature", "Chữ ký không hợp lệ. Tệp không do HEAD phát hành hoặc đã bị sửa.");
        state.staged = { ...NEXT, origin: "file", fileName: "HEAD_2.1.0_windows_x64.headupdate" };
        return { ...status(), fileName: "HEAD_2.1.0_windows_x64.headupdate" };
      }),
    // Ứng dụng thật đóng cửa sổ và chạy bản mới; ở đây chỉ nạp lại trang với ?update=done.
    "update.apply": (p) =>
      later(900, () => {
        if (mode === "previous" && !p?.discardPrevious) throw fail("update.previousKept", "");
        if (!state.staged) throw fail("update.nothing", "Chưa có bản mới đã tải.");
        setTimeout(() => restart("done"), 300);
        return { restarting: true };
      }),
    "update.rollback": () =>
      later(900, () => {
        if (!status().canRollback) throw fail("update.noRollback", "Không còn bản cũ để quay về.");
        setTimeout(() => restart("rolledback"), 300);
        return { restarting: true };
      }),
  };

  /** Lần mở khóa đầu ở tình huống migration: CSDL không nâng được. */
  const takeMigrationFailure = () => mode === "migration" && state.last?.status === "applied";

  const opened = Date.now();
  const preparing = () => mode === "preparing" && Date.now() - opened < 3000;
  const archiveError = () => (state.archive?.error ? { error: state.archive.error, dataDirectory: DATA } : null);

  return { sync, async, takeMigrationFailure, preparing, archiveError };
}
