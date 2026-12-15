// Chỉ báo khi mở dữ liệu (duyệt 15/12/2026, docs/concept/DangTai.html, phương án A): khung xương của màn sắp mở có ánh sáng
// lướt nhẹ, trên đó là thẻ tiến độ (tên tệp, các bước có dấu tích và thời gian, thanh tiến độ, số giây đã chạy và của lần
// trước). Khi lỗi: thẻ báo dừng ở bước nào, nút Thử lại và Mở Nguồn dữ liệu. Giảm chuyển động: không có hiệu ứng chạy.
import type { ReactNode } from "react";
import { formatStageTime } from "../work/loadProgress";
import type { LoadProgress } from "../work/useLoadProgress";
import { Button } from "./controls";

export type SkeletonKind = "dashboard" | "table";

/** Khung xương và thẻ tiến độ; chưa quá 0,3 giây thì để trống (mở nhanh không nháy). */
export function LoadingView({ title, sub, progress, skeleton }: { title: string; sub: string; progress: LoadProgress; skeleton: SkeletonKind }) {
  if (!progress.visible || !progress.state) return <div className="min-h-[420px] flex-1" aria-busy />;
  return (
    <Stage skeleton={skeleton} live>
      <div role="status" aria-live="polite" className="load-rise w-full rounded-card bg-surface px-[22px] pt-5 pb-[18px] shadow-drawer">
        <div className="flex items-center gap-3">
          <PulseMark />
          <div className="min-w-0">
            <div className="text-headline font-semibold">{title}</div>
            <div className="truncate text-footnote text-muted">{sub}</div>
          </div>
        </div>
        <ol className="my-4 flex flex-col gap-[9px]">
          {progress.stages.map((s, i) => {
            const state = progress.state!;
            const done = i < state.current;
            const now = i === state.current;
            const time = state.done[i];
            return (
              <li key={s.id} className={`flex items-center gap-2.5 text-body ${done || now ? "text-ink" : "text-muted"} ${now ? "font-semibold" : ""}`}>
                <span aria-hidden className="grid size-[18px] flex-none place-items-center">
                  {done ? <Tick /> : now ? <span className="load-spin size-4 rounded-pill border-[2.2px] border-brand-pale border-t-brand" /> : <span className="size-[7px] rounded-pill bg-edge" />}
                </span>
                <span className="min-w-0 flex-1">
                  {s.label}
                  <span className="sr-only">{done ? ": xong" : now ? ": đang chạy" : ": chờ"}</span>
                </span>
                {done && time !== null && time !== undefined ? <span className="text-caption text-muted tabular-nums">{formatStageTime(time)}</span> : null}
              </li>
            );
          })}
        </ol>
        <div
          role="progressbar"
          aria-label="Tiến độ mở dữ liệu"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress.fraction * 100)}
          className="h-1.5 overflow-hidden rounded-pill bg-brand-pale dark:bg-surface-3"
        >
          <span className="load-bar relative block h-full rounded-pill bg-brand transition-[width] duration-300 ease-out" style={{ width: `${(progress.fraction * 100).toFixed(1)}%` }} />
        </div>
        <div className="mt-2 flex justify-between gap-3 text-caption text-muted tabular-nums">
          <span>{progress.elapsedSeconds >= 1 ? `Đã chạy ${progress.elapsedSeconds} giây` : "Vừa bắt đầu"}</span>
          {progress.lastSeconds !== null ? <span>Lần trước khoảng {progress.lastSeconds} giây</span> : null}
        </div>
      </div>
    </Stage>
  );
}

/** Thẻ lỗi trên khung xương đứng yên: dừng ở bước nào, Thử lại, Mở Nguồn dữ liệu. */
export function LoadFailed({ title, message, stoppedAt, skeleton, onRetry, onSources }: {
  title: string;
  message: string;
  stoppedAt: string | null;
  skeleton: SkeletonKind;
  onRetry: () => void;
  onSources?: (() => void) | undefined;
}) {
  return (
    <Stage skeleton={skeleton} live={false}>
      <div role="alert" className="load-rise w-full rounded-card bg-surface px-[22px] py-5 shadow-drawer">
        <div className="text-headline font-semibold text-alarm">{title}</div>
        <p className="mt-1.5 mb-4 text-body text-muted">
          {stoppedAt ? `Dừng ở bước "${stoppedAt}". ` : ""}
          {message}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button kind="compact" onClick={onRetry}>
            Thử lại
          </Button>
          {onSources ? <Button onClick={onSources}>Mở Nguồn dữ liệu</Button> : null}
        </div>
      </div>
    </Stage>
  );
}

function Stage({ skeleton, live, children }: { skeleton: SkeletonKind; live: boolean; children: ReactNode }) {
  return (
    <div className="relative min-h-[420px] flex-1">
      <div aria-hidden className={`flex flex-col gap-4 ${live ? "" : "load-still"}`}>
        {skeleton === "dashboard" ? <DashboardBones /> : <TableBones />}
      </div>
      <div className="absolute inset-x-0 top-[max(24px,9%)] mx-auto w-[min(420px,calc(100%-8px))]">{children}</div>
    </div>
  );
}

function Bone({ className = "", width }: { className?: string; width?: number }) {
  return <div className={`load-bone rounded-menu ${className}`} style={width ? { width } : undefined} />;
}

function Tile() {
  return (
    <div className="rounded-card bg-surface p-3.5 shadow-[inset_0_0_0_1px_var(--color-divider)]">
      <Bone className="mb-3 h-2.5 w-3/5" />
      <Bone className="h-6 w-2/5" />
    </div>
  );
}

function DashboardBones() {
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {[110, 90, 130, 96].map((w) => (
          <Bone key={w} className="h-7 rounded-pill" width={w} />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
        {[0, 1, 2, 3, 4].map((i) => (
          <Tile key={i} />
        ))}
      </div>
      <div className="grid gap-3 lg:grid-cols-[1.5fr_1fr]">
        <div className="rounded-card bg-surface p-4 shadow-[inset_0_0_0_1px_var(--color-divider)]">
          <Bone className="h-3 w-2/5" />
          <Bone className="mt-3 h-[300px] rounded-float" />
        </div>
        <div className="rounded-card bg-surface p-4 shadow-[inset_0_0_0_1px_var(--color-divider)]">
          <Bone className="h-3 w-1/2" />
          {["w-full", "w-5/6", "w-full", "w-2/3", "w-11/12", "w-4/5", "w-full"].map((w, i) => (
            <Bone key={i} className={`mt-4 h-2.5 ${w}`} />
          ))}
        </div>
      </div>
    </>
  );
}

function TableBones() {
  return (
    <>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Tile key={i} />
        ))}
      </div>
      <div className="rounded-card bg-surface p-4 shadow-[inset_0_0_0_1px_var(--color-divider)]">
        <Bone className="h-3 w-1/3" />
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <div key={i} className="mt-4 grid grid-cols-[2fr_1fr_1fr_1fr] gap-4">
            <Bone className="h-2.5" />
            <Bone className="h-2.5" />
            <Bone className="h-2.5" />
            <Bone className="h-2.5" />
          </div>
        ))}
      </div>
    </>
  );
}

/** Biểu tượng HEAD có nét nhịp tim chạy. */
function PulseMark() {
  return (
    <svg width={40} height={40} viewBox="0 0 44 44" aria-hidden className="flex-none text-brand">
      <rect x="1" y="1" width="42" height="42" rx="13" fill="none" stroke="currentColor" strokeWidth="2.2" opacity=".35" />
      <path className="load-trace" d="M9 25h7l3-8 5 14 4-10 2 4h5" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Tick() {
  return (
    <span className="grid size-[18px] place-items-center rounded-pill bg-ok-wash text-ok">
      <svg width={11} height={11} viewBox="0 0 18 18">
        <path d="M3 9.5 7 13l8-8" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

/** Vòng tiến độ nhỏ cho chip trên thanh tiêu đề. */
export function ProgressRing({ fraction }: { fraction: number }) {
  const c = 2 * Math.PI * 6;
  return (
    <svg width={15} height={15} viewBox="0 0 16 16" aria-hidden className="flex-none">
      <circle cx="8" cy="8" r="6" fill="none" stroke="var(--color-brand-pale)" strokeWidth="2.4" />
      <circle
        cx="8"
        cy="8"
        r="6"
        fill="none"
        stroke="var(--color-brand)"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeDasharray={c.toFixed(2)}
        strokeDashoffset={(c * (1 - Math.min(1, Math.max(0, fraction)))).toFixed(2)}
        transform="rotate(-90 8 8)"
        style={{ transition: "stroke-dashoffset 300ms ease-out" }}
      />
    </svg>
  );
}
