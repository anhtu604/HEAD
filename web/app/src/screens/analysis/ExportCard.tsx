// Thẻ xuất tệp (concept màn Báo cáo đã duyệt): bấm thẻ thì C# dựng tệp theo bộ lọc, kỳ, ngày chốt đang dùng rồi mở hộp thoại
// chọn thư mục lưu. Dòng trạng thái dưới các thẻ báo đang lập, đã lưu ở đâu, hoặc lỗi.
import { useState, type ReactNode } from "react";
import type { Bridge } from "../../bridge";
import { savedMessage, type ExportResult } from "../../work/reports";

export type ExportState = { busy: string | null; message: string | null; error: string | null };

/** Một lần xuất mỗi lúc; <c>busy</c> là thẻ đang chạy (mặc định là tên lệnh; hai thẻ cùng lệnh thì đặt <c>key</c> riêng). */
export function useExport(bridge: Bridge) {
  const [state, setState] = useState<ExportState>({ busy: null, message: null, error: null });
  /** <c>params</c> là hàm khi phải chuẩn bị trước (vẽ ảnh bản đồ): thẻ báo đang lập ngay từ lúc bấm. */
  const run = (method: string, params: object | (() => Promise<object>), key: string = method) => {
    setState({ busy: key, message: null, error: null });
    Promise.resolve(typeof params === "function" ? params() : params)
      .then((p) => bridge.call<ExportResult>(method, p, { wait: "unbounded" }))
      .then((r) => setState({ busy: null, message: savedMessage(r), error: null }))
      .catch((e: unknown) => setState({ busy: null, message: null, error: e instanceof Error ? e.message : String(e) }));
  };
  return { state, run };
}

type CardProps = {
  label: string;
  fileName: string;
  busy: boolean;
  disabled: boolean;
  describedBy: string;
  onClick: () => void;
  /** Loại tệp: sổ Excel (mặc định), văn bản Word, trình chiếu PowerPoint hoặc trang web. */
  format?: "xlsx" | "docx" | "pptx" | "html";
};

// Màu nhãn loại tệp theo màu quen thuộc của Excel, Word, PowerPoint, HTML.
const FORMAT_COLOR = { xlsx: "bg-[#1f7a45]", docx: "bg-[#2b579a]", pptx: "bg-[#c43e1c]", html: "bg-[#b5461f]" } as const;

export function ExportCard({ label, fileName, busy, disabled, describedBy, onClick, format = "xlsx" }: CardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-describedby={describedBy}
      className="press flex cursor-pointer flex-col gap-2 rounded-[16px] bg-surface px-[18px] py-4 text-left shadow-[inset_0_0_0_1px_var(--color-divider)] hover:shadow-[inset_0_0_0_1px_var(--color-edge)] disabled:cursor-wait disabled:opacity-70"
    >
      <span className="flex items-center gap-2.5">
        <span
          className={`grid h-[22px] min-w-11 place-items-center rounded-[6px] px-1.5 text-[11.5px] font-bold text-white ${FORMAT_COLOR[format]}`}
        >
          {format.toUpperCase()}
        </span>
        <span className="flex-1" />
        <DownloadIcon />
      </span>
      <span className="text-headline font-semibold">{label}</span>
      <span className="text-footnote text-muted [overflow-wrap:anywhere]">{busy ? "Đang lập tệp…" : fileName}</span>
    </button>
  );
}

/** Dòng trạng thái chung của các thẻ; <c>idle</c> là lời hướng dẫn khi chưa xuất. */
export function ExportStatus({ id, state, idle }: { id: string; state: ExportState; idle: ReactNode }) {
  return (
    <span id={id} role="status" className="min-h-5 text-footnote">
      {state.error ? (
        <span className="text-alarm">Không lưu được tệp: {state.error}</span>
      ) : state.message ? (
        <span className="text-ok">{state.message}</span>
      ) : (
        <span className="text-muted">{idle}</span>
      )}
    </span>
  );
}

export function DownloadIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden className="text-brand">
      <path d="M8 2.5v8m0 0 3-3m-3 3-3-3M3 13.5h10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
