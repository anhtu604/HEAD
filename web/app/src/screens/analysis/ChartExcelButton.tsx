// Nút "⤓ Excel" gọn ở góc thẻ biểu đồ và hai bản đồ (analysis.exportCharts với tham số only), và nút "Chép ảnh" của bản đồ
// (app.copyImage, D12: webview không cho JavaScript ghi bộ nhớ tạm nên chép qua cầu nối).
import { useCallback, useRef, useState } from "react";
import type { Bridge } from "../../bridge";
import type { AnalysisQuery } from "../../work/analysis";
import { savedMessage, type ChartExportId, type ExportResult } from "../../work/reports";

export type ChartExportState = {
  busy: ChartExportId | null;
  message: string | null;
  error: string | null;
  /** Việc vừa làm: xuất Excel hay chép ảnh (để thông báo lỗi nói đúng việc). */
  action?: "excel" | "copy";
};

export type ChartExporter = {
  state: ChartExportState;
  exportChart: (id: ChartExportId, query: AnalysisQuery) => void;
  exportWithParams: (id: ChartExportId, prepare: () => Promise<object>) => void;
  /** Vẽ ảnh PNG (base64) rồi chép vào bộ nhớ tạm của hệ điều hành. */
  copyPicture: (id: ChartExportId, picture: () => Promise<string>) => void;
  dismiss: () => void;
};

export const COPIED_MESSAGE = "Đã chép ảnh bản đồ. Dán (Ctrl+V) vào Word, PowerPoint hay tin nhắn.";

/** Quản lý xuất Excel từng biểu đồ/bản đồ trên một màn: khóa các nút khi đang lưu, báo kết quả hoặc lỗi. */
export function useChartExport(bridge: Bridge): ChartExporter {
  const [state, setState] = useState<ChartExportState>({ busy: null, message: null, error: null });
  const busyRef = useRef<ChartExportId | null>(null);

  const exportWithParams = useCallback(
    (id: ChartExportId, prepare: () => Promise<object>) => {
      if (busyRef.current !== null) return;
      busyRef.current = id;
      setState({ busy: id, message: null, error: null, action: "excel" });
      Promise.resolve()
        .then(prepare)
        .then((params) => bridge.call<ExportResult>("analysis.exportCharts", params, { wait: "unbounded" }))
        .then((res) => {
          busyRef.current = null;
          setState({ busy: null, message: savedMessage(res), error: null });
        })
        .catch((err: unknown) => {
          busyRef.current = null;
          setState({ busy: null, message: null, error: err instanceof Error ? err.message : String(err) });
        });
    },
    [bridge],
  );

  const copyPicture = useCallback(
    (id: ChartExportId, picture: () => Promise<string>) => {
      if (busyRef.current !== null) return;
      busyRef.current = id;
      setState({ busy: id, message: null, error: null, action: "copy" });
      Promise.resolve()
        .then(picture)
        .then((png) => bridge.call("app.copyImage", { png }))
        .then(() => {
          busyRef.current = null;
          setState({ busy: null, message: COPIED_MESSAGE, error: null, action: "copy" });
        })
        .catch((err: unknown) => {
          busyRef.current = null;
          setState({ busy: null, message: null, error: err instanceof Error ? err.message : String(err), action: "copy" });
        });
    },
    [bridge],
  );

  const exportChart = useCallback(
    (id: ChartExportId, query: AnalysisQuery) => {
      exportWithParams(id, async () => ({ ...query, only: id }));
    },
    [exportWithParams],
  );

  const dismiss = useCallback(() => {
    setState((s) => (s.busy ? s : { busy: null, message: null, error: null }));
  }, []);

  return { state, exportChart, exportWithParams, copyPicture, dismiss };
}

/** Nút "⤓ Excel" gọn đặt ở góc trên phải thẻ biểu đồ hoặc bản đồ. */
export function ChartExcelButton({
  chartId,
  busy,
  disabled,
  onClick,
  kind = "chart",
}: {
  chartId: ChartExportId;
  busy: boolean;
  disabled: boolean;
  onClick: () => void;
  kind?: "chart" | "map";
}) {
  return (
    <button
      type="button"
      data-export-chart={chartId}
      disabled={disabled}
      aria-busy={busy || undefined}
      title={kind === "map" ? "Xuất riêng bản đồ này ra Excel" : "Xuất riêng biểu đồ này ra Excel"}
      onClick={onClick}
      className="press inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1 rounded-pill bg-surface px-2.5 text-footnote font-semibold whitespace-nowrap text-muted shadow-[inset_0_0_0_1px_var(--color-edge)] transition-colors hover:bg-surface-2 hover:text-brand disabled:cursor-default disabled:opacity-45"
    >
      {busy ? "Đang xuất…" : "⤓ Excel"}
    </button>
  );
}

/** Nút "⧉ Chép ảnh" cạnh nút Excel của bản đồ; chỉ hiện khi máy chép được ảnh (host.info clipboardImage). */
export function ChartCopyButton({ chartId, busy, disabled, onClick }: { chartId: ChartExportId; busy: boolean; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      data-copy-chart={chartId}
      disabled={disabled}
      aria-busy={busy || undefined}
      title="Chép ảnh bản đồ này để dán vào văn bản, trình chiếu, tin nhắn"
      onClick={onClick}
      className="press inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1 rounded-pill bg-surface px-2.5 text-footnote font-semibold whitespace-nowrap text-muted shadow-[inset_0_0_0_1px_var(--color-edge)] transition-colors hover:bg-surface-2 hover:text-brand disabled:cursor-default disabled:opacity-45"
    >
      {busy ? "Đang chép…" : "⧉ Chép ảnh"}
    </button>
  );
}

/** Thanh báo nổi góc dưới phải khi xuất xong hoặc gặp lỗi (luôn thấy dù đã cuộn xuống biểu đồ cuối trang). */
export function ChartExportToast({ state, onDismiss }: { state: ChartExportState; onDismiss: () => void }) {
  if (!state.message && !state.error) return null;
  const isError = Boolean(state.error);
  return (
    <div
      role={isError ? "alert" : "status"}
      className={`fade-in fixed right-6 bottom-6 z-40 flex max-w-[460px] items-center gap-3 rounded-[14px] px-4 py-3 text-footnote shadow-card ${
        isError
          ? "bg-alarm-wash text-alarm shadow-[inset_0_0_0_1px_var(--color-alarm)]"
          : "bg-surface text-ink shadow-[inset_0_0_0_1px_var(--color-edge)]"
      }`}
    >
      <span className={`min-w-0 flex-1 ${isError ? "font-medium" : "text-ok font-medium"}`}>
        {isError ? `${state.action === "copy" ? "Không chép được ảnh" : "Không xuất được Excel"}: ${state.error}` : state.message}
      </span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label={state.action === "copy" ? "Đóng thông báo chép ảnh" : "Đóng thông báo xuất Excel"}
        className="press shrink-0 cursor-pointer rounded-ctl px-1.5 py-0.5 text-footnote font-semibold text-muted hover:bg-surface-2 hover:text-ink"
      >
        Đóng
      </button>
    </div>
  );
}
