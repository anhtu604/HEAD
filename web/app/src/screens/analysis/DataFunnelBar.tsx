// Thanh phễu dữ liệu 6 bước trên màn Tình hình dịch (cạnh dòng "HIV INFO xuất … · N dòng"):
// dòng trong phạm vi → bỏ ca phụ → gộp trùng → thiếu/sai ngày XNKĐ → ngoài kỳ, ngày chốt → số tính.
// Mặc định gọn một dòng (UX04): dòng trong phạm vi, số ca được tính, số đã bỏ; nút "Xem 6 bước" mở từng bước.
// Công tắc gộp trùng của tuyến Trung ương (children) luôn hiện, kể cả khi thu gọn.
// Ở tuyến được xem định danh (canListRecords), mỗi bước bấm được để mở RecordsPanel.
import { Fragment, useId, useState } from "react";
import type { FunnelStep, FunnelStepId } from "../../work/analysis";
import { formatNumber } from "../../work/work";

type Props = {
  children?: React.ReactNode;
  steps: FunnelStep[];
  fileRowCount?: number | undefined;
  canOpen: boolean;
  onOpen: (id: FunnelStepId) => void;
};

export function DataFunnelBar({ children, steps, fileRowCount, canOpen, onOpen }: Props) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  if (steps.length === 0) return null;
  const read = steps.find((s) => s.kind === "read");
  const counted = steps.find((s) => s.kind === "result");
  const dropped = steps.reduce((sum, s) => (s.kind === "drop" ? sum + s.count : sum), 0);
  return (
    <div
      role="region"
      aria-label="Phễu dữ liệu"
      className="flex flex-col gap-2 rounded-[12px] bg-surface px-3.5 py-1.5 text-footnote shadow-[inset_0_0_0_1px_var(--color-divider)]"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-semibold text-muted">Phễu dữ liệu</span>
        <span className="tabular-nums">
          {read ? (
            <>
              <b className="font-semibold">{formatNumber(read.count)}</b> dòng trong phạm vi{" "}
            </>
          ) : null}
          {counted ? (
            <>
              <span className="text-muted">→</span> <b className="font-semibold text-brand">{formatNumber(counted.count)}</b> ca được tính{" "}
            </>
          ) : null}
          <span className="text-muted">· bỏ {formatNumber(dropped)}</span>
        </span>
        <span className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-1">
          {children}
          <button
            type="button"
            aria-expanded={open}
            aria-controls={open ? panel : undefined}
            onClick={() => setOpen((v) => !v)}
            className="press inline-flex cursor-pointer items-center gap-1.5 rounded-pill py-1 font-semibold text-brand hover:underline"
          >
            {open ? "Thu gọn" : `Xem ${steps.length} bước`}
            <svg aria-hidden viewBox="0 0 10 6" className={`w-2.5 fill-none stroke-current ${open ? "rotate-180" : ""}`} strokeWidth={1.6}>
              <path d="M1 1l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </span>
      </div>
      {open ? (
        <div id={panel} className="flex flex-wrap items-center gap-1.5 border-t border-divider pt-2 pb-1">
          {steps.map((step, i) => {
            const result = step.kind === "result";
            const read = step.kind === "read";
            const fileNote = read && fileRowCount !== undefined ? `trên ${formatNumber(fileRowCount)} dòng của tệp` : null;
            const baseStyle = result
              ? "bg-brand/10 text-brand"
              : read
                ? "bg-surface-2 text-ink"
                : "bg-surface-2/70 text-muted";
            const countStyle = result
              ? "font-semibold text-brand"
              : step.count > 0 || read
                ? "font-semibold text-ink"
                : "font-medium text-muted";
            const tip = `${step.title}: ${formatNumber(step.count)} hồ sơ${fileNote ? ` (${fileNote})` : ""}${canOpen ? " — bấm để xem danh sách" : ""}`;
            const content = (
              <span className="inline-flex flex-col items-start text-left">
                <span className="inline-flex items-center gap-1.5">
                  <span>{step.label}</span>
                  <b className={`tabular-nums ${countStyle}`}>{formatNumber(step.count)}</b>
                </span>
                {fileNote ? <span className="text-caption leading-tight font-normal text-muted">{fileNote}</span> : null}
              </span>
            );
            const shape = fileNote ? "rounded-[14px] px-3 py-1" : "rounded-pill px-2.5 py-1";
            return (
              <Fragment key={step.id}>
                {i > 0 ? (
                  <span aria-hidden className="select-none text-muted/60">
                    →
                  </span>
                ) : null}
                {canOpen ? (
                  <button
                    type="button"
                    title={tip}
                    onClick={() => onOpen(step.id)}
                    className={`press inline-flex cursor-pointer items-center transition-colors hover:bg-brand/15 hover:text-brand ${shape} ${baseStyle}`}
                  >
                    {content}
                  </button>
                ) : (
                  <span title={tip} className={`inline-flex items-center ${shape} ${baseStyle}`}>
                    {content}
                  </span>
                )}
              </Fragment>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
