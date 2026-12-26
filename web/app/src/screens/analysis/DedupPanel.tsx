// Khung "Rà soát gộp trùng" (khung "Danh sách gộp trùng" của tab Chất lượng HEAD 1.0; concept docs/concept/ChatLuongDot2.html,
// duyệt 15/12/2026): các nhóm đã gộp có hồ sơ trong phạm vi lọc, 20 nhóm một trang, chọn "Gỡ khỏi nhóm" hoặc "Gỡ cả nhóm"
// rồi "Áp dụng gỡ trùng" (C# lưu quyết định trong máy, phân tích chạy lại). Tuyến Viện luôn che định danh và
// không có xuất, nạp tệp. Lựa chọn chưa áp dụng chỉ nằm trong khung, mất khi đóng.
import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { Bridge } from "../../bridge";
import { useModalFocus } from "../../ui/focus";
import { Button, Dialog, Segmented } from "../../ui/controls";
import { Tooltip } from "../../ui/Tooltip";
import type { AnalysisQuery } from "../../work/analysis";
import {
  applyParams,
  dedupParams,
  DEDUP_STEPS,
  groupAllSelected,
  groupRange,
  importNote,
  pendingCount,
  pendingNote,
  pendingSrcs,
  stepLabel,
  toggleGroup,
  togglePending,
  type DedupGroup,
  type DedupGroups,
  type DedupPending,
  type DedupStepFilter,
} from "../../work/dedup";
import { formatNumber } from "../../work/work";
import { useExport } from "./ExportCard";

type Props = {
  bridge: Bridge;
  query: AnalysisQuery;
  /** Chạy lại phân tích sau khi áp dụng, hoàn tác hoặc nạp quyết định. */
  onChanged: () => void;
  onClose: () => void;
};

// "Hiện định danh" giữ trong phiên làm việc như HEAD 1.0 (dedupRevealAllowed); C# chỉ nghe khi tuyến được phép.
let revealInSession = false;

const cell = "border-b border-divider px-2 py-2 align-top";

type Confirm = "reveal" | "undo" | "exportXlsx" | "exportJson";

export function DedupPanel({ bridge, query, onChanged, onClose }: Props) {
  const titleId = useId();
  const panel = useRef<HTMLElement>(null);
  useModalFocus(panel);
  const [step, setStep] = useState<DedupStepFilter>("ALL");
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [reveal, setReveal] = useState(revealInSession);
  const [data, setData] = useState<DedupGroups | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<DedupPending>(new Map());
  const [working, setWorking] = useState<"apply" | "undo" | "import" | null>(null);
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [menu, setMenu] = useState(false);
  const exporting = useExport(bridge);
  const seq = useRef(0);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setSearch(typed);
      setPage(1);
    }, 250);
    return () => window.clearTimeout(t);
  }, [typed]);

  const load = useCallback(() => {
    const mine = ++seq.current;
    setBusy(true);
    return bridge
      .call<DedupGroups>("analysis.dedupGroups", dedupParams(query, step, search, page, reveal), { wait: "unbounded" })
      .then((r) => {
        if (mine !== seq.current) return;
        setData(r);
        setError(null);
      })
      .catch((e: unknown) => {
        if (mine === seq.current) setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (mine === seq.current) setBusy(false);
      });
  }, [bridge, query, step, search, page, reveal]);

  useEffect(() => {
    void load();
  }, [load]);

  // Sau khi đổi quyết định: nạp lại danh sách trước (C# nạp lại dữ liệu một lần), rồi mới chạy lại phân tích của màn hình.
  async function change(kind: "apply" | "undo" | "import") {
    setWorking(kind);
    setNote(null);
    try {
      if (kind === "apply") {
        await bridge.call("analysis.dedupApply", applyParams(pending), { wait: "unbounded" });
      } else if (kind === "undo") {
        await bridge.call("analysis.dedupUndo", {}, { wait: "unbounded" });
      } else {
        const r = await bridge.call<{ cancelled?: boolean; matched: number; unmatched: number; total: number }>(
          "analysis.dedupImport",
          {},
          { wait: "unbounded" },
        );
        if (r.cancelled) return;
        setNote({ text: importNote(r), bad: false });
      }
      setPending(new Map());
      setPage(1);
      await load();
      onChanged();
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setNote({ text: kind === "import" ? `Không thể nạp quyết định gỡ trùng: ${message}` : message, bad: true });
    } finally {
      setWorking(null);
    }
  }

  function confirmed(c: Confirm) {
    setConfirm(null);
    if (c === "reveal") {
      revealInSession = true;
      setReveal(true);
    } else if (c === "undo") {
      void change("undo");
    } else if (c === "exportXlsx") {
      exporting.run("analysis.exportDedup", { ...query, pending: pendingSrcs(pending) });
    } else {
      exporting.run("analysis.exportDedupDecisions", {});
    }
  }

  // Esc đóng khung, trừ khi đang mở hộp xác nhận hoặc menu (chúng tự đóng trước). Nghe ở cửa sổ: sau khi bấm "Áp dụng"
  // nút bị tắt nên tiêu điểm rời khỏi khung.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape" || confirm || menu) return;
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirm, menu, onClose]);

  const identified = data?.identified ?? false;
  const count = pendingCount(pending);
  const exclusions = data?.exclusions ?? 0;
  const status = exporting.state.error ? `Không lưu được tệp: ${exporting.state.error}` : exporting.state.message;

  return (
    <div className="fixed inset-0 z-40">
      <div aria-hidden className="fade-in absolute inset-0 bg-scrim/30" onMouseDown={onClose} />
      <aside
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="sheet-in outline-none absolute top-0 right-0 bottom-0 flex w-[min(900px,94%)] flex-col gap-4 bg-surface px-[30px] pt-[26px] pb-5 shadow-[-24px_0_60px_-20px_rgba(0,30,60,0.4)]"
      >
        <div className="flex items-start gap-3.5">
          <span className="flex flex-1 flex-col gap-1">
            <h2 id={titleId} className="text-title3 font-semibold">
              Rà soát gộp trùng
            </h2>
            <span className="text-footnote font-semibold text-muted">
              {data
                ? `${formatNumber(data.steps.ALL)} nhóm · ${formatNumber(data.records)} bản ghi trùng đã gộp${identified ? "" : " · đang che định danh"}`
                : " "}
            </span>
            {status ? (
              <span role="status" className={`text-footnote ${exporting.state.error ? "text-alarm" : "text-ok"}`}>
                {status}
              </span>
            ) : null}
          </span>
          <button
            type="button"
            aria-label="Đóng"
            onClick={onClose}
            className="press grid size-9 flex-none cursor-pointer place-items-center rounded-pill shadow-[inset_0_0_0_1px_var(--color-edge)] hover:bg-surface-2"
          >
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
              <path d="m3 3 8 8m0-8-8 8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Segmented<DedupStepFilter>
            label="Bước gộp"
            value={step}
            onChange={(s) => {
              setStep(s);
              setPage(1);
            }}
            options={[
              { value: "ALL", label: `Tất cả ${formatNumber(data?.steps.ALL ?? 0)}` },
              ...DEDUP_STEPS.map((s) => ({ value: s, label: `${stepLabel(s)} ${formatNumber(data?.steps[s] ?? 0)}` })),
            ]}
          />
          <label className="flex min-h-10 flex-[1_1_220px] items-center gap-2.5 rounded-[12px] px-3.5 text-muted shadow-[inset_0_0_0_1px_var(--color-edge)] focus-within:shadow-[inset_0_0_0_2px_var(--color-brand)]">
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
              <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
              <path d="m10.5 10.5 3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            <input
              type="search"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={identified ? "Tìm theo số dòng hoặc mã bệnh nhân…" : "Tìm theo số dòng…"}
              aria-label={identified ? "Tìm theo số dòng hoặc mã bệnh nhân" : "Tìm theo số dòng"}
              maxLength={100}
              className="min-h-10 flex-1 bg-transparent text-body text-ink outline-none placeholder:text-muted/80"
            />
          </label>
          {identified ? (
            <>
              <button
                type="button"
                aria-pressed={reveal}
                onClick={() => {
                  if (reveal) {
                    revealInSession = false;
                    setReveal(false);
                  } else setConfirm("reveal");
                }}
                className={`press min-h-10 flex-none cursor-pointer rounded-pill px-3.5 text-footnote font-semibold shadow-[inset_0_0_0_1px_var(--color-edge)] hover:bg-surface-2 ${reveal ? "bg-surface-2 text-brand" : ""}`}
              >
                {reveal ? "Ẩn định danh" : "Hiện định danh"}
              </button>
              <MoreMenu
                open={menu}
                setOpen={setMenu}
                disabled={exporting.state.busy !== null || working !== null}
                items={[
                  { label: "Xuất danh sách gộp trùng (Excel)", onClick: () => setConfirm("exportXlsx") },
                  { label: "Xuất quyết định gỡ trùng (.json)", onClick: () => setConfirm("exportJson"), disabled: exclusions === 0 },
                  { label: "Nạp quyết định gỡ trùng (.json)", onClick: () => void change("import") },
                ]}
              />
            </>
          ) : null}
        </div>

        <div className={`-mx-2 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-2 transition-opacity ${busy && data ? "opacity-60" : ""}`}>
          {error ? <p className="text-body text-alarm">{error}</p> : null}
          {!data && !error ? <p className="text-body text-muted">Đang tải danh sách…</p> : null}
          {data && data.groups.length === 0 ? (
            <p className="text-body text-muted">
              {data.steps.ALL === 0 ? "Không có nhóm gộp trùng trong phạm vi đang xem." : "Không có nhóm gộp trùng phù hợp điều kiện đang chọn."}
            </p>
          ) : null}
          {data?.groups.map((g) => (
            <GroupCard
              key={g.id}
              group={g}
              pending={pending}
              onToggle={(src) => setPending((p) => togglePending(p, g.id, src))}
              onToggleGroup={() => setPending((p) => toggleGroup(p, g))}
            />
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="flex-1 text-footnote font-semibold text-muted tabular-nums">{data ? groupRange(data) : ""}</span>
          <PageButton label="Trang trước" disabled={!data || data.page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
            ‹
          </PageButton>
          <PageButton label="Trang sau" disabled={!data || data.page >= data.pages} onClick={() => setPage((p) => p + 1)}>
            ›
          </PageButton>
        </div>

        <div
          className={`flex flex-wrap items-center gap-3 rounded-[14px] px-4 py-3 ${count.records > 0 ? "bg-warn-wash" : "bg-surface-2"}`}
        >
          <span role="status" className={`min-w-[240px] flex-1 text-footnote ${note?.bad ? "text-alarm" : ""}`}>
            {working === "apply" || working === "undo"
              ? "Đang lưu và chạy lại phân tích…"
              : working === "import"
                ? "Đang nạp quyết định gỡ trùng…"
                : note
                  ? note.text
                  : pendingNote(pending, data?.unmerged ?? 0, exclusions)}
          </span>
          {count.records > 0 ? (
            <Button kind="link" disabled={working !== null} onClick={() => setPending(new Map())}>
              Bỏ chọn
            </Button>
          ) : null}
          <Button disabled={working !== null || exclusions === 0} busy={working === "undo"} onClick={() => setConfirm("undo")}>
            Hoàn tác tất cả
          </Button>
          <Button kind="primary" disabled={working !== null || count.records === 0} busy={working === "apply"} onClick={() => void change("apply")}>
            Áp dụng gỡ trùng
          </Button>
        </div>
      </aside>

      {confirm ? <ConfirmDialog kind={confirm} exclusions={exclusions} onCancel={() => setConfirm(null)} onConfirm={() => confirmed(confirm)} /> : null}
    </div>
  );
}

/** Lời xác nhận của confirmDedupAction (HEAD 1.0); hoàn tác thêm vì quyết định nay lưu trong máy. */
const CONFIRM: Record<Confirm, { title: string; body: string; ok: string }> = {
  reveal: {
    title: "Xác nhận hiện định danh",
    body: "Thông tin định danh (Họ tên, CCCD/CMND) sẽ chỉ hiển thị trên màn hình trong phiên hiện tại – chỉ sử dụng trên máy được phép.",
    ok: "Tiếp tục hiện định danh",
  },
  undo: {
    title: "Hoàn tác tất cả quyết định gỡ trùng",
    body: "Xóa mọi quyết định gỡ trùng đã lưu trên máy này, kể cả quyết định của các tệp HIV INFO trước. Phân tích chạy lại theo gộp trùng ban đầu.",
    ok: "Hoàn tác tất cả",
  },
  exportXlsx: {
    title: "Xác nhận xuất danh sách gộp trùng",
    body: "File chứa thông tin định danh – chỉ lưu trên máy được phép.",
    ok: "Tiếp tục xuất",
  },
  exportJson: {
    title: "Xác nhận xuất quyết định gỡ trùng",
    body: "File JSON chứa Mã bệnh nhân của từng cặp gỡ trùng – chỉ lưu trên máy được phép.",
    ok: "Tiếp tục xuất",
  },
};

export function ConfirmDialog({ kind, exclusions, onCancel, onConfirm }: { kind: Confirm; exclusions: number; onCancel: () => void; onConfirm: () => void }) {
  const c = CONFIRM[kind];
  return (
    <Dialog title={c.title} onClose={onCancel} width={480}>
      <p className="text-body">{kind === "undo" ? `Đang áp dụng ${formatNumber(exclusions)} cặp loại trừ. ${c.body}` : c.body}</p>
      <div className="flex justify-end gap-2.5">
        <Button autoFocus onClick={onCancel}>
          Hủy
        </Button>
        <Button kind="primary" onClick={onConfirm}>
          {c.ok}
        </Button>
      </div>
    </Dialog>
  );
}

function GroupCard({ group: g, pending, onToggle, onToggleGroup }: { group: DedupGroup; pending: DedupPending; onToggle: (src: number) => void; onToggleGroup: () => void }) {
  const sel = pending.get(g.id);
  const removed = new Set(g.removed);
  const all = groupAllSelected(pending, g);
  return (
    <section aria-label={`Nhóm ${g.index}`} className="flex flex-col gap-2 rounded-[16px] px-4 pt-3 pb-1 shadow-[inset_0_0_0_1px_var(--color-divider)]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="text-callout font-semibold">Nhóm {formatNumber(g.index)}</span>
        <span className="rounded-[7px] bg-surface-2 px-2 py-0.5 text-footnote font-semibold text-brand">{stepLabel(g.step)}</span>
        <span className="min-w-0 flex-1 truncate text-footnote text-muted">
          Khóa gộp: <b className="font-semibold text-ink">{g.key}</b>
        </span>
        {g.removed.length > 0 ? (
          <button
            type="button"
            onClick={onToggleGroup}
            className="press min-h-8 flex-none cursor-pointer rounded-pill px-3 text-footnote font-semibold text-brand shadow-[inset_0_0_0_1px_var(--color-edge)] hover:bg-surface-2"
          >
            {all ? "Bỏ chọn gỡ cả nhóm" : "Gỡ cả nhóm"}
          </button>
        ) : null}
      </div>
      <table className="w-full table-fixed border-separate border-spacing-0 text-body tabular-nums">
        <colgroup>
          <col className="w-[8%]" />
          <col className="w-[11%]" />
          <col className="w-[9%]" />
          <col className="w-[11%]" />
          <col className="w-[12%]" />
          <col className="w-[16%]" />
          <col className="w-[15%]" />
          <col className="w-[18%]" />
        </colgroup>
        <thead>
          <tr className="text-footnote text-muted">
            <th scope="col" className={`${cell} text-right font-medium`}>Dòng</th>
            <th scope="col" className={`${cell} text-left font-medium`}>Mã BN</th>
            <th scope="col" className={`${cell} text-left font-medium`}>Vai trò</th>
            <th scope="col" className={`${cell} text-left font-medium`}>Ngày XNKĐ</th>
            <th scope="col" className={`${cell} text-left font-medium`}>Ngày cập nhật</th>
            <th scope="col" className={`${cell} text-left font-medium`}>Xã hiện tại</th>
            <th scope="col" className={`${cell} text-left font-medium`}>Trường bổ sung cho ca chính</th>
            <th scope="col" className={`${cell} text-left font-medium`}>Gỡ</th>
          </tr>
        </thead>
        <tbody>
          {g.members.map((m) => {
            const on = sel?.has(m.src) ?? false;
            return (
              <tr key={m.src} className={on ? "bg-warn-wash" : ""}>
                <td className={`${cell} text-right`}>{formatNumber(m.src)}</td>
                <td className={`${cell} truncate`}>{m.code || "—"}</td>
                <td className={`${cell} ${m.master ? "font-semibold" : "text-muted"}`}>{m.master ? "Ca chính" : "Đã gộp"}</td>
                <td className={`${cell} whitespace-nowrap`}>{m.dx}</td>
                <td className={`${cell} whitespace-nowrap`}>{m.updated}</td>
                <td className={`${cell} truncate`}>
                  <Truncated text={m.commune} />
                </td>
                <td className={`${cell} truncate text-footnote`}>
                  <Truncated text={m.filled} />
                </td>
                <td className={cell}>
                  {!m.master && removed.has(m.src) ? (
                    <label className="flex cursor-pointer items-center gap-1.5 text-footnote whitespace-nowrap">
                      <input type="checkbox" checked={on} onChange={() => onToggle(m.src)} className="size-4 cursor-pointer accent-[var(--color-brand)]" />
                      Gỡ khỏi nhóm
                    </label>
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

/** Ô bị cắt bớt: hiện đủ chữ khi rê chuột. */
function Truncated({ text }: { text: string }) {
  if (text.length <= 18) return <>{text}</>;
  return (
    <Tooltip label={text}>
      <span className="block truncate">{text}</span>
    </Tooltip>
  );
}

function MoreMenu({ open, setOpen, disabled, items }: {
  open: boolean;
  setOpen: (v: boolean) => void;
  disabled: boolean;
  items: { label: string; onClick: () => void; disabled?: boolean }[];
}) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, setOpen]);
  return (
    <div ref={root} className="relative flex-none">
      <Tooltip label="Xuất, nạp tệp">
        <button
          type="button"
          aria-label="Xuất, nạp tệp"
          aria-haspopup="menu"
          aria-expanded={open}
          disabled={disabled}
          onClick={() => setOpen(!open)}
          className="press grid size-10 cursor-pointer place-items-center rounded-pill text-body font-bold shadow-[inset_0_0_0_1px_var(--color-edge)] hover:bg-surface-2 disabled:cursor-wait disabled:opacity-60"
        >
          ⋯
        </button>
      </Tooltip>
      {open ? (
        <div role="menu" className="fade-in absolute top-[calc(100%+6px)] right-0 z-50 flex w-[300px] flex-col rounded-[14px] bg-raised p-2 shadow-menu ring-1 ring-edge">
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              disabled={it.disabled}
              onClick={() => {
                setOpen(false);
                it.onClick();
              }}
              className="flex h-9 w-full cursor-pointer items-center rounded-[9px] px-3 text-left text-body hover:bg-surface-2 disabled:cursor-default disabled:opacity-45"
            >
              {it.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function PageButton({ label, disabled, onClick, children }: { label: string; disabled: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="press grid min-h-8 min-w-8 flex-none cursor-pointer place-items-center rounded-pill px-3 text-body font-semibold text-brand shadow-[inset_0_0_0_1px_var(--color-edge)] hover:bg-surface-2 disabled:cursor-default disabled:opacity-40"
    >
      {children}
    </button>
  );
}
