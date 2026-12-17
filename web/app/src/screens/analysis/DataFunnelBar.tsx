// Thanh phễu dữ liệu 6 bước trên màn Tình hình dịch (cạnh dòng "HIV INFO xuất … · N dòng"):
// số dòng đọc → bỏ ca phụ → gộp trùng → thiếu/sai ngày XNKĐ → ngoài kỳ, ngày chốt → số tính.
// Ở tuyến được xem định danh (canListRecords), mỗi bước bấm được để mở RecordsPanel.
import { Fragment } from "react";
import type { FunnelStep, FunnelStepId } from "../../work/analysis";
import { formatNumber } from "../../work/work";

type Props = {
  steps: FunnelStep[];
  canOpen: boolean;
  onOpen: (id: FunnelStepId) => void;
};

export function DataFunnelBar({ steps, canOpen, onOpen }: Props) {
  if (steps.length === 0) return null;
  return (
    <div
      role="region"
      aria-label="Phễu dữ liệu"
      className="flex flex-wrap items-center gap-x-1.5 gap-y-1.5 rounded-[12px] bg-surface px-3.5 py-2 text-footnote shadow-[inset_0_0_0_1px_var(--color-divider)]"
    >
      <span className="mr-1 font-semibold text-muted">Phễu dữ liệu</span>
      {steps.map((step, i) => {
        const result = step.kind === "result";
        const read = step.kind === "read";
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
        const tip = canOpen
          ? `${step.title}: ${formatNumber(step.count)} hồ sơ — bấm để xem danh sách`
          : `${step.title}: ${formatNumber(step.count)} hồ sơ`;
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
                className={`press inline-flex cursor-pointer items-center gap-1.5 rounded-pill px-2.5 py-1 transition-colors hover:bg-brand/15 hover:text-brand ${baseStyle}`}
              >
                <span>{step.label}</span>
                <b className={`tabular-nums ${countStyle}`}>{formatNumber(step.count)}</b>
              </button>
            ) : (
              <span title={tip} className={`inline-flex items-center gap-1.5 rounded-pill px-2.5 py-1 ${baseStyle}`}>
                <span>{step.label}</span>
                <b className={`tabular-nums ${countStyle}`}>{formatNumber(step.count)}</b>
              </span>
            )}
          </Fragment>
        );
      })}
    </div>
  );
}
