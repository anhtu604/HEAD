// Thẻ Cập nhật trong Cài đặt và các thông báo sau khi cập nhật (thiết kế 15.1, concept CapNhat đã duyệt 15/12/2026).
// Chỉ cập nhật khi người dùng bấm: kiểm tra nguồn phát hành, tải, hoặc chọn tệp .headupdate; khởi động lại để cài.
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { BridgeRequestError, type Bridge } from "../bridge";
import type { HostInfo } from "../host";
import { Button, Card, Dialog } from "../ui/controls";
import { NavIcon } from "../ui/icons";
import {
  archiveErrorText,
  archiveKeysText,
  downloadLine,
  formatCheckTime,
  formatReleaseDate,
  outdatedText,
  releaseLine,
  updateBlocker,
  updateErrorText,
  updateView,
  type UpdateArchive,
  type UpdateRelease,
  type UpdateStatus,
} from "../work/update";

const errorOf = (e: unknown) => ({
  code: e instanceof BridgeRequestError ? e.code : "",
  text: updateErrorText(e instanceof BridgeRequestError ? e.code : "", e instanceof Error ? e.message : ""),
});

/** Trạng thái update.status, đọc lại khi C# báo update.changed (tải xong trong lúc đã rời Cài đặt). */
function useUpdateStatus(bridge: Bridge) {
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const refresh = useCallback(
    () =>
      bridge
        .call<UpdateStatus>("update.status")
        .then(setStatus)
        .catch(() => {}),
    [bridge],
  );
  useEffect(() => {
    void refresh();
    return bridge.on("update.changed", () => void refresh());
  }, [bridge, refresh]);
  return { status, setStatus, refresh };
}

function Notes({ notes }: { notes: string[] }) {
  if (notes.length === 0) return null;
  return (
    <ul className="flex list-disc flex-col gap-1 pl-5 text-body">
      {notes.map((n, i) => (
        <li key={i}>{n}</li>
      ))}
    </ul>
  );
}

function Line({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-4">
      <span className="flex min-w-[220px] flex-1 flex-col gap-0.5">
        <span className="text-callout font-semibold">{title}</span>
        {sub ? <span className="text-footnote text-muted">{sub}</span> : null}
      </span>
      {children ? <span className="flex flex-wrap gap-2">{children}</span> : null}
    </div>
  );
}

function Wash({ tone, children }: { tone: "warn" | "alarm"; children: ReactNode }) {
  return (
    <div role={tone === "alarm" ? "alert" : "status"} className={`flex items-start gap-3 rounded-[12px] px-4 py-3 text-body ${tone === "warn" ? "bg-warn-wash" : "bg-alarm-wash"}`}>
      <span className={`mt-0.5 ${tone === "warn" ? "text-warn" : "text-alarm"}`}>
        <NavIcon name="warn" size={16} />
      </span>
      <span className="flex-1">{children}</span>
    </div>
  );
}

export function UpdateCard({ bridge, host }: { bridge: Bridge; host: HostInfo | null }) {
  const { status, setStatus, refresh } = useUpdateStatus(bridge);
  const [checking, setChecking] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [progress, setProgress] = useState<{ received: number; total: number } | null>(null);
  const [error, setError] = useState<{ code: string; text: string } | null>(null);
  const [fileStaged, setFileStaged] = useState<UpdateRelease | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [askDiscard, setAskDiscard] = useState(false);

  useEffect(() => bridge.on("update.progress", (p) => setProgress(p as { received: number; total: number })), [bridge]);

  if (!status) {
    return (
      <Card title="Cập nhật" className="gap-0 pb-5">
        <Line title={`HEAD ${host?.appVersion ?? ""}`} />
      </Card>
    );
  }

  const blocker = updateBlocker(status);
  const view = updateView(status, downloading);
  const busy = checking || downloading || opening || restarting;

  async function check() {
    setChecking(true);
    setError(null);
    try {
      setStatus(await bridge.call<UpdateStatus>("update.check", null, { wait: "unbounded" }));
    } catch (e) {
      setError(errorOf(e));
    } finally {
      setChecking(false);
    }
  }

  async function download() {
    setDownloading(true);
    setError(null);
    setProgress({ received: 0, total: status?.latest?.size ?? 0 });
    try {
      setStatus(await bridge.call<UpdateStatus>("update.download", null, { wait: "unbounded" }));
    } catch (e) {
      const err = errorOf(e);
      if (err.code !== "update.cancelled") setError(err);
      void refresh();
    } finally {
      setDownloading(false);
      setProgress(null);
    }
  }

  async function openFile() {
    setOpening(true);
    setError(null);
    try {
      const r = await bridge.call<UpdateStatus & { cancelled?: boolean }>("update.openFile", null, { wait: "unbounded" });
      if (r.cancelled) return;
      setStatus(r);
      if (r.staged) setFileStaged(r.staged);
    } catch (e) {
      setFileError(errorOf(e).text);
      void refresh();
    } finally {
      setOpening(false);
    }
  }

  async function discard() {
    try {
      setStatus(await bridge.call<UpdateStatus>("update.discard"));
    } catch (e) {
      setError(errorOf(e));
    }
  }

  async function apply(discardPrevious = false) {
    setRestarting(true);
    setError(null);
    setAskDiscard(false);
    try {
      await bridge.call("update.apply", discardPrevious ? { discardPrevious } : undefined);
    } catch (e) {
      setRestarting(false);
      setFileStaged(null);
      const err = errorOf(e);
      if (err.code === "update.previousKept") {
        setAskDiscard(true);
        return;
      }
      setError(err);
      void refresh();
    }
  }

  const fromFile = (
    <Button disabled={!!blocker || busy} busy={opening} onClick={() => void openFile()}>
      Cập nhật từ tệp…
    </Button>
  );
  const offline = error?.code === "update.network";
  const shown = progress ?? status.download;

  return (
    <Card title="Cập nhật" className="pb-5">
      {view === "ready" && status.staged ? (
        <>
          <Line
            title={`Bản ${status.staged.version} đã tải về`}
            sub={
              <>
                <span className="font-semibold text-ok">Chữ ký hợp lệ</span>
                {status.staged.origin === "file" ? " · lấy từ tệp" : " · đã kiểm tra tệp"}. Khởi động lại thì phiên làm việc đóng, cần đăng nhập
                lại; dữ liệu đã nạp được giữ.
              </>
            }
          >
            <Button disabled={restarting} onClick={() => void discard()}>
              Bỏ bản này
            </Button>
            <Button kind="compact" disabled={!!blocker} busy={restarting} onClick={() => void apply()}>
              Khởi động lại để cập nhật
            </Button>
          </Line>
          <Notes notes={status.staged.notes} />
        </>
      ) : view === "downloading" ? (
        <>
          <Line
            title={`Đang tải bản ${status.latest?.version ?? ""}`}
            sub={`${shown ? downloadLine(shown.received, shown.total) : ""} · vẫn dùng ứng dụng bình thường trong lúc tải`}
          >
            <Button onClick={() => void bridge.call("update.cancel").catch(() => {})}>Hủy</Button>
          </Line>
          <div className="h-1.5 overflow-hidden rounded-pill bg-surface-2" role="progressbar" aria-valuemin={0} aria-valuemax={shown?.total ?? 0} aria-valuenow={shown?.received ?? 0}>
            <div className="h-full rounded-pill bg-brand transition-[width] duration-300" style={{ width: `${shown && shown.total > 0 ? Math.min(100, (shown.received / shown.total) * 100) : 0}%` }} />
          </div>
        </>
      ) : view === "available" && status.latest ? (
        <>
          <Line title={`Có bản ${status.latest.version}`} sub={releaseLine(status.latest, status.current)}>
            {fromFile}
            <Button kind="compact" disabled={!!blocker || busy} onClick={() => void download()}>
              Tải bản {status.latest.version}
            </Button>
          </Line>
          <Notes notes={status.latest.notes} />
          {outdatedText(status) ? <Wash tone="warn">{outdatedText(status)}</Wash> : null}
        </>
      ) : (
        <Line
          title={`HEAD ${status.current}`}
          sub={
            offline
              ? status.lastCheck
                ? `Kiểm tra lần cuối ${formatCheckTime(status.lastCheck)}`
                : "Chưa kiểm tra bản mới"
              : status.lastCheck
                ? `Đang dùng bản mới nhất · kiểm tra lúc ${formatCheckTime(status.lastCheck)}`
                : "Chưa kiểm tra bản mới"
          }
        >
          {fromFile}
          <Button kind="compact" disabled={!!blocker || busy || !status.hasSources} busy={checking} onClick={() => void check()}>
            {offline ? "Thử lại" : "Kiểm tra cập nhật"}
          </Button>
        </Line>
      )}

      {error ? <Wash tone={offline ? "warn" : "alarm"}>{error.text}</Wash> : null}
      {blocker ? <p className="text-footnote text-muted">{blocker}</p> : null}
      <p className="text-footnote text-muted">
        {[status.platform, host?.runtime, host?.webview].filter(Boolean).join(" · ")}
      </p>

      {fileStaged ? (
        <FileConfirm
          release={fileStaged}
          current={status.current}
          busy={restarting}
          onCancel={() => {
            setFileStaged(null);
            void discard();
          }}
          onInstall={() => void apply()}
        />
      ) : null}
      {askDiscard ? (
        <Dialog title="Bỏ tệp chạy của bản cũ?" onClose={() => setAskDiscard(false)}>
          <p className="text-body">
            HEAD chưa lưu được tệp chạy của bản dùng trước bản này. Cập nhật tiếp thì tệp đó bị thay, muốn quay về bản đó phải tải lại. Dữ liệu trên
            máy không đổi.
          </p>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setAskDiscard(false)}>Để sau</Button>
            <Button kind="compact" onClick={() => void apply(true)}>
              Vẫn cập nhật
            </Button>
          </div>
        </Dialog>
      ) : null}
      {fileError ? (
        <Dialog title="Không cài được tệp cập nhật" onClose={() => setFileError(null)}>
          <p className="text-body">{fileError}</p>
          <div className="flex justify-end">
            <Button kind="compact" onClick={() => setFileError(null)}>
              Đóng
            </Button>
          </div>
        </Dialog>
      ) : null}
    </Card>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-4 border-b border-divider py-2 last:border-b-0">
      <span className="w-24 flex-none text-footnote text-muted">{label}</span>
      <span className="min-w-0 flex-1 text-body break-words">{children}</span>
    </div>
  );
}

/** Tệp .headupdate hợp lệ: xác nhận trước khi cài (concept, "Cập nhật từ tệp"). */
function FileConfirm({ release, current, busy, onCancel, onInstall }: { release: UpdateRelease; current: string; busy: boolean; onCancel: () => void; onInstall: () => void }) {
  return (
    <Dialog title={`Cài bản ${release.version} từ tệp?`} onClose={busy ? undefined : onCancel} width={480}>
      <div className="flex flex-col">
        {release.fileName ? <Fact label="Tệp">{release.fileName}</Fact> : null}
        <Fact label="Phiên bản">
          {release.version} · phát hành {formatReleaseDate(release.published)}
        </Fact>
        <Fact label="Đang dùng">{current}</Fact>
        <Fact label="Chữ ký">
          <span className="font-semibold text-ok">Hợp lệ</span>, {release.keyLabel}
        </Fact>
      </div>
      <Notes notes={release.notes} />
      <p className="text-footnote text-muted">Ứng dụng sẽ khởi động lại; phiên làm việc đóng, dữ liệu đã nạp được giữ.</p>
      <div className="flex justify-end gap-2">
        <Button disabled={busy} onClick={onCancel}>
          Hủy
        </Button>
        <Button kind="compact" busy={busy} onClick={onInstall}>
          Cài và khởi động lại
        </Button>
      </div>
    </Dialog>
  );
}

/**
 * Sau khi khởi động lại (concept): cập nhật đạt thì thông báo nhỏ ở góc dưới, tự ẩn sau vài giây; bản mới không mở được dữ liệu
 * và đã quay về bản cũ thì hộp thoại. Hiện một lần rồi update.ack.
 */
export function UpdateNotices({ bridge }: { bridge: Bridge }) {
  const [last, setLast] = useState<UpdateStatus["last"]>(null);
  const [archive, setArchive] = useState<UpdateArchive | null>(null);
  const [notes, setNotes] = useState(false);

  useEffect(() => {
    let live = true;
    bridge
      .call<UpdateStatus>("update.status")
      .then((s) => {
        if (!live) return;
        if (s.last?.status === "confirmed" || s.last?.status === "rolledBack") setLast(s.last);
        setArchive(s.archive ?? null);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [bridge]);

  const done = useCallback(() => {
    setLast(null);
    setArchive(null);
    setNotes(false);
    void bridge.call("update.ack").catch(() => {});
  }, [bridge]);

  const problem = archive ? [archive.error ? archiveErrorText({ ...archive, error: archive.error }) : "", archiveKeysText(archive.keysFailed)].filter(Boolean).join(" ") : "";
  const kept = archive?.path ? `${last?.from ? `Bản ${last.from}` : "Bản cũ"} được giữ trong ${archive.path}.` : "";

  // Có đường dẫn thì để lâu hơn cho kịp đọc; có lỗi thì chờ người dùng đóng.
  useEffect(() => {
    if (last?.status !== "confirmed" || notes || problem) return;
    const t = setTimeout(done, kept ? 15_000 : 8000);
    return () => clearTimeout(t);
  }, [last, notes, problem, kept, done]);

  if (!last && !problem) return null;
  if (last?.status === "rolledBack") {
    return (
      <Dialog title="Chưa cập nhật được" onClose={done}>
        <p className="text-body">
          Bản {last.to} không chuyển được dữ liệu trên máy này. HEAD đã khôi phục dữ liệu và quay về bản {last.from}; không mất dữ liệu nào. Báo cho
          đơn vị phát hành.
        </p>
        <div className="flex justify-end">
          <Button kind="compact" onClick={done}>
            Đóng
          </Button>
        </div>
      </Dialog>
    );
  }

  return (
    <>
      <div role={problem ? "alert" : "status"} className="fade-in fixed right-6 bottom-6 z-40 flex max-w-[min(560px,calc(100vw-48px))] items-center gap-3 rounded-[14px] bg-surface px-4 py-3 text-body shadow-card">
        <span className={problem ? "text-warn" : "text-ok"}>
          <NavIcon name={problem ? "warn" : "tick"} />
        </span>
        <span className="flex min-w-0 flex-col gap-0.5 [overflow-wrap:anywhere]">
          {last ? <span className="font-semibold">Đã cập nhật lên HEAD {last.to}</span> : null}
          {last && kept ? <span className="select-text text-footnote text-muted">{kept}</span> : null}
          {problem ? <span className="select-text text-footnote">{problem}</span> : null}
        </span>
        <span className="flex flex-none items-center gap-3 whitespace-nowrap">
          {last && last.notes.length > 0 ? (
            <Button kind="link" onClick={() => setNotes(true)}>
              Xem thay đổi
            </Button>
          ) : null}
          <Button kind="link" onClick={done}>
            Đóng
          </Button>
        </span>
      </div>
      {notes && last ? (
        <Dialog title={`Thay đổi trong HEAD ${last.to}`} onClose={done}>
          <Notes notes={last.notes} />
          <div className="flex justify-end">
            <Button kind="compact" onClick={done}>
              Đóng
            </Button>
          </div>
        </Dialog>
      ) : null}
    </>
  );
}

/**
 * Mở khóa báo db.migration: bản vừa cập nhật không nâng được CSDL (C# đã khôi phục bản sao lưu). Còn bản cũ thì đề nghị quay về;
 * trả về null khi không quay về được (khi đó màn Mở khóa hiện câu lỗi của C#).
 */
export function MigrationFailed({ bridge, onClose }: { bridge: Bridge; onClose: () => void }) {
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    bridge
      .call<UpdateStatus>("update.status")
      .then(setStatus)
      .catch(() => onClose());
  }, [bridge, onClose]);
  if (!status?.canRollback || !status.last) return null;
  const from = status.last.from;

  async function rollback() {
    setBusy(true);
    try {
      await bridge.call("update.rollback");
    } catch (e) {
      setBusy(false);
      setError(errorOf(e).text);
    }
  }

  return (
    <Dialog title="Chưa cập nhật được" onClose={busy ? undefined : onClose}>
      <p className="text-body">
        Bản {status.current} không chuyển được dữ liệu trên máy này. Dữ liệu đã được khôi phục như trước khi mở; không mất dữ liệu nào. Quay về bản{" "}
        {from} để dùng tiếp, rồi báo cho đơn vị phát hành.
      </p>
      {error ? <p className="text-body text-alarm">{error}</p> : null}
      <div className="flex justify-end gap-2">
        <Button disabled={busy} onClick={onClose}>
          Đóng
        </Button>
        <Button kind="compact" busy={busy} onClick={() => void rollback()}>
          Quay về bản {from}
        </Button>
      </div>
    </Dialog>
  );
}
