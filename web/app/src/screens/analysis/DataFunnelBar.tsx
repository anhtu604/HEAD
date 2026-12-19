// Thanh phễu dữ liệu 6 bước trên màn Tình hình dịch (cạnh dòng "HIV INFO xuất … · N dòng"):
// dòng trong phạm vi → bỏ ca phụ → gộp trùng → thiếu/sai ngày XNKĐ → ngoài kỳ, ngày chốt → số tính.
// Ở tuyến được xem định danh (canListRecords), mỗi bước bấm được để mở RecordsPanel.
import { Fragment } from "react";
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
  if (steps.length === 0) return null;
  return (
    <div
      role="region"
      aria-label="Phễu dữ liệu"
      className="flex flex-wrap items-center gap-x-1.5 gap-y-1.5 rounded-[12px] bg-surface px-3.5 py-2 text-footnote shadow-[inset_0_0_0_1px_var(--color-divider)]"
    >
      <span className="mr-1 font-semibold text-muted">Phễu dữ liệu</span>
      {children}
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
  );
}
