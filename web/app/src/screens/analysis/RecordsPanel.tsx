// Khung trượt danh sách hồ sơ (concept "Danh sách hồ sơ", duyệt 12/12/2026): mở khi bấm một mục của màn Chất lượng dữ liệu
// hoặc "Xem hồ sơ" của màn Vấn đề,
// chỉ ở tuyến được xem định danh. Tìm theo mã hoặc họ tên, lọc theo xã, trang 50 hồ sơ; bấm một dòng hiện chi tiết, nội dung
// cần rà soát và các mục chất lượng khác của hồ sơ đó. Dữ liệu định danh chỉ nằm trong trạng thái của khung, mất khi đóng.
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import type { Bridge } from "../../bridge";
import { useModalFocus } from "../../ui/focus";
import { ChoiceList, PillMenu } from "../../ui/PillMenu";
import type { AnalysisQuery } from "../../work/analysis";
import {
  canExportRecordItem,
  itemTitle,
  panelCaption,
  listParams,
  listSummary,
  pageRange,
  type RecordDetail,
  type RecordItem,
  type RecordList,
} from "../../work/records";
import { formatDate, formatNumber } from "../../work/work";
import { DownloadIcon, useExport } from "./ExportCard";

type Props = {
  bridge: Bridge;
  query: AnalysisQuery;
  /** Ngày chốt đang áp dụng (yyyy-mm-dd). */
  cutoff: string | null;
  item: string;
  onItem: (id: string) => void;
  onClose: () => void;
};

const cell = "border-b border-divider px-2 py-2.5";

export function RecordsPanel({ bridge, query, cutoff, item, onItem, onClose }: Props) {
  const titleId = useId();
  const panel = useRef<HTMLElement>(null);
  useModalFocus(panel);
  const searchBox = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [commune, setCommune] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [list, setList] = useState<RecordList | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [detail, setDetail] = useState<RecordDetail | null>(null);
  const seq = useRef(0);
  // Xuất Excel mục đang xem (zzQExport([mục]) của HEAD 1.0); mục của màn Vấn đề và phễu dữ liệu không có tệp xuất.
  const exporting = useExport(bridge);
  const exportable = canExportRecordItem(item);

  // Mục khác (bấm từ phần "các mục khác"): bắt đầu lại từ đầu.
  useEffect(() => {
    setTyped("");
    setSearch("");
    setCommune(null);
    setPage(0);
    setSelected(null);
    setList(null);
  }, [item]);

  useEffect(() => {
    searchBox.current?.focus();
  }, []);

  // Gõ tìm: chờ một nhịp ngắn rồi mới hỏi C#.
  useEffect(() => {
    const t = window.setTimeout(() => {
      setSearch(typed);
      setPage(0);
    }, 250);
    return () => window.clearTimeout(t);
  }, [typed]);

  // Danh sách đổi (tìm, xã, trang): bỏ hồ sơ đang chọn, vì có thể không còn trong trang đang xem.
  useEffect(() => setSelected(null), [search, commune, page]);

  useEffect(() => {
    const mine = ++seq.current;
    setBusy(true);
    bridge
      .call<RecordList>("analysis.records", listParams(query, item, search, commune, page), { wait: "unbounded" })
      .then((r) => {
        if (mine !== seq.current) return;
        setList(r);
        setError(null);
      })
      .catch((e: unknown) => {
        if (mine === seq.current) setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (mine === seq.current) setBusy(false);
      });
  }, [bridge, query, item, search, commune, page]);

  useEffect(() => {
    setDetail(null);
    if (selected === null) return;
    let live = true;
    bridge
      .call<RecordDetail>("analysis.record", { ...query, item, src: selected }, { wait: "unbounded" })
      .then((d) => live && setDetail(d))
      .catch(() => live && setSelected(null));
    return () => {
      live = false;
    };
  }, [bridge, query, item, selected]);

  // Esc đóng khung, trừ khi đang mở bảng chọn xã (bảng đó tự đóng trước).
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || panel.current?.querySelector('[aria-expanded="true"]')) return;
    e.stopPropagation();
    onClose();
  };

  const rows = list?.rows ?? [];
  const communeName = commune ? (list?.communes.find((c) => c.value === commune)?.label ?? commune) : "Tất cả";

  return (
    <div className="fixed inset-0 z-40" onKeyDown={onKey}>
      <div aria-hidden className="fade-in absolute inset-0 bg-scrim/30" onMouseDown={onClose} />
      <aside
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="sheet-in outline-none absolute top-0 right-0 bottom-0 flex w-[min(760px,64%)] flex-col gap-[18px] bg-surface px-[30px] pt-[26px] pb-5 shadow-[-24px_0_60px_-20px_rgba(0,30,60,0.4)]"
      >
        <div className="flex items-start gap-3.5">
          <span className="flex flex-1 flex-col gap-1">
            <span className="text-footnote font-semibold text-muted">
              {list ? panelCaption(list.item.section) : "…"}
            </span>
            <h2 id={titleId} className="text-title3 font-semibold">
              {list ? itemTitle(list.item.label) : "Danh sách hồ sơ"}
            </h2>
            <span className="text-footnote font-semibold text-muted">{list ? listSummary(list, cutoff ? formatDate(cutoff) : null) : " "}</span>
            {exporting.state.message || exporting.state.error ? (
              <span id={`${titleId}-export`} role="status" className={`text-footnote ${exporting.state.error ? "text-alarm" : "text-ok"}`}>
                {exporting.state.error ? `Không lưu được tệp: ${exporting.state.error}` : exporting.state.message}
              </span>
            ) : null}
          </span>
          {exportable ? (
            <button
              type="button"
              onClick={() => exporting.run("analysis.exportQuality", { ...query, item })}
              disabled={exporting.state.busy !== null}
              aria-describedby={exporting.state.message || exporting.state.error ? `${titleId}-export` : undefined}
              className="press flex h-9 flex-none cursor-pointer items-center gap-2 rounded-pill px-3.5 text-footnote font-semibold shadow-[inset_0_0_0_1px_var(--color-edge)] hover:bg-surface-2 disabled:cursor-wait disabled:opacity-70"
            >
              <DownloadIcon />
              {exporting.state.busy ? "Đang lập tệp…" : "Xuất Excel"}
            </button>
          ) : null}
          <button
            type="button"
            aria-label="Đóng danh sách"
            onClick={onClose}
            className="press grid size-9 flex-none cursor-pointer place-items-center rounded-pill shadow-[inset_0_0_0_1px_var(--color-edge)] hover:bg-surface-2"
          >
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
              <path d="m3 3 8 8m0-8-8 8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="flex min-h-10 flex-[1_1_240px] items-center gap-2.5 rounded-[12px] px-3.5 text-muted shadow-[inset_0_0_0_1px_var(--color-edge)] focus-within:shadow-[inset_0_0_0_2px_var(--color-brand)]">
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
              <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
              <path d="m10.5 10.5 3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            <input
              ref={searchBox}
              type="search"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={searchHint(list)}
              aria-label={searchHint(list)}
              maxLength={100}
              className="min-h-10 flex-1 bg-transparent text-body text-ink outline-none placeholder:text-muted/80"
            />
          </label>
          {list && list.communes.length > 1 ? (
            <PillMenu caption="Xã/phường" value={communeName} set={commune !== null} align="right" width={320}>
              {(close) => (
                <ChoiceList
                  label="Xã/phường"
                  value={commune ?? ""}
                  options={[
                    { id: "", label: "Tất cả", hint: formatNumber(list.total) },
                    ...list.communes.map((c) => ({ id: c.value, label: c.label, hint: formatNumber(c.count) })),
                  ]}
                  onPick={(id) => {
                    setCommune(id || null);
                    setPage(0);
                    close();
                  }}
                />
              )}
            </PillMenu>
          ) : null}
        </div>

        <div className={`-mx-2 min-h-0 flex-1 overflow-y-auto px-2 transition-opacity ${busy && list ? "opacity-60" : ""}`}>
          {error ? <p className="text-body text-alarm">{error}</p> : null}
          {!list && !error ? <p className="text-body text-muted">Đang tải danh sách…</p> : null}
          {list && rows.length === 0 ? (
            <p className="text-body text-muted">{list.total === 0 ? "Không có hồ sơ." : "Không có hồ sơ khớp."}</p>
          ) : null}
          {rows.length > 0 ? (
            <table className="w-full table-fixed border-separate border-spacing-0 text-body tabular-nums">
              <thead className="sticky top-0 z-10 bg-surface">
                <tr className="text-footnote text-muted">
                  <th scope="col" className={`${cell} w-[19%] text-left font-medium`}>Mã hồ sơ</th>
                  <th scope="col" className={`${cell} w-[25%] text-left font-medium`}>Họ tên</th>
                  <th scope="col" className={`${cell} w-[10%] text-right font-medium`}>Năm sinh</th>
                  <th scope="col" className={`${cell} w-[8%] text-left font-medium`}>Giới</th>
                  <th scope="col" className={`${cell} w-[22%] text-left font-medium`}>Xã/phường hiện tại</th>
                  <th scope="col" className={`${cell} w-[16%] text-right font-medium`}>Ngày XNKĐ</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const on = r.src === selected;
                  const pick = () => setSelected(on ? null : r.src);
                  const bg = on ? "bg-surface-2" : "";
                  return (
                    <RowGroup key={r.src} row={r} on={on} bg={bg} pick={pick} />
                  );
                })}
              </tbody>
            </table>
          ) : null}
        </div>

        {selected !== null ? <DetailBox detail={detail} onItem={onItem} onClose={() => setSelected(null)} /> : null}

        <div className="flex items-center gap-3">
          <span className="flex-1 text-footnote font-semibold text-muted">
            Danh sách có thông tin định danh, chỉ xem trên máy được phép. Tuyến Viện không có danh sách này.
          </span>
          {list ? <span className="flex-none text-footnote font-semibold text-muted tabular-nums">{pageRange(list)}</span> : null}
          <PageButton label="Trang trước" disabled={!list || list.page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>
            ‹
          </PageButton>
          <PageButton label="Trang sau" disabled={!list || list.page >= list.pages - 1} onClick={() => setPage((p) => p + 1)}>
            ›
          </PageButton>
        </div>
      </aside>
    </div>
  );
}

function searchHint(list: RecordList | null): string {
  if (!list || (list.hasCode && list.hasName)) return "Tìm theo mã hồ sơ hoặc họ tên";
  return list.hasCode ? "Tìm theo mã hồ sơ" : list.hasName ? "Tìm theo họ tên" : "Tệp không có cột mã hồ sơ, họ tên";
}

/** Một hồ sơ: dòng chính và (khi có) dòng nội dung cần rà soát ngay dưới. Bấm để xem chi tiết. */
function RowGroup({ row: r, on, bg, pick }: { row: RecordList["rows"][number]; on: boolean; bg: string; pick: () => void }) {
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      pick();
    }
  };
  // Có dòng ghi chú: dòng chính bỏ đường kẻ dưới (ghi chú nằm chung một khối), vẫn giữ phần đệm.
  const line = r.note ? "px-2 pt-2.5 pb-1" : cell;
  return (
    <>
      <tr
        tabIndex={0}
        aria-selected={on}
        onClick={pick}
        onKeyDown={onKey}
        className={`cursor-pointer outline-none hover:bg-surface-2 focus-visible:bg-surface-2 ${bg}`}
      >
        <th scope="row" className={`${line} truncate text-left font-semibold text-brand`}>{r.code ?? <Blank />}</th>
        <td className={`${line} truncate font-semibold`}>{r.name ?? <Blank />}</td>
        <td className={`${line} text-right`}>{r.birth ?? <Blank />}</td>
        <td className={`${line} truncate`}>{r.sex ?? <Blank />}</td>
        <td className={`${line} truncate`}>{r.commune}</td>
        <td className={`${line} text-right ${r.dxValid ? "" : "text-warn"}`}>{r.dx ?? <Blank />}</td>
      </tr>
      {r.note ? (
        <tr onClick={pick} className={`cursor-pointer ${bg}`}>
          <td colSpan={6} className={`${cell} pt-0 text-footnote text-muted`}>
            {r.note}
          </td>
        </tr>
      ) : null}
    </>
  );
}

const Blank = () => <span className="text-muted">—</span>;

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

/** Chi tiết hồ sơ đang chọn: thông tin chính, nội dung cần rà soát, lý do trùng, các mục chất lượng khác (bấm để mở). */
function DetailBox({ detail: d, onItem, onClose }: { detail: RecordDetail | null; onItem: (id: string) => void; onClose: () => void }) {
  return (
    <section
      aria-label="Chi tiết hồ sơ"
      className="fade-in flex max-h-[42%] flex-none flex-col gap-2.5 overflow-y-auto rounded-[14px] bg-surface-2 px-4 py-3.5"
    >
      {!d ? (
        <span className="text-footnote text-muted">Đang tải chi tiết…</span>
      ) : (
        <>
          <span className="flex items-baseline gap-2.5">
            <b className="flex-1 text-callout font-semibold">
              {[d.name, d.code].filter(Boolean).join(" · ") || `Dòng ${d.src}`}
            </b>
            <span className="text-footnote text-muted">Dòng {formatNumber(d.src)} trong tệp</span>
            <button type="button" onClick={onClose} className="press cursor-pointer text-footnote font-semibold text-brand hover:text-accent">
              Ẩn
            </button>
          </span>
          <span className="grid grid-cols-3 gap-x-[18px] gap-y-2 text-[13.5px]">
            {d.fields.map((f) => (
              <span key={f.label} className="flex min-w-0 flex-col">
                <span className="text-footnote font-semibold text-muted">{f.label}</span>
                <span className={`break-words ${f.value ? "" : "text-muted"}`}>{f.value ?? "Trống"}</span>
              </span>
            ))}
          </span>
          {d.logic.length > 0 || d.duplicates.length > 0 ? (
            <span className="flex flex-col gap-1 text-[13.5px]">
              <span className="text-footnote font-semibold text-muted">Nội dung cần rà soát</span>
              {d.logic.map((l) => (
                <span key={l.label}>
                  <b className="font-semibold">{l.label}:</b> {l.detail}
                </span>
              ))}
              {d.duplicates.map((x) => (
                <span key={x}>{x}</span>
              ))}
            </span>
          ) : null}
          <OtherItems items={d.items} onItem={onItem} />
        </>
      )}
    </section>
  );
}

function OtherItems({ items, onItem }: { items: RecordItem[]; onItem: (id: string) => void }) {
  if (items.length === 0) return <span className="text-footnote font-semibold text-muted">Các mục chất lượng khác của hồ sơ này: không có.</span>;
  return (
    <span className="flex flex-wrap items-baseline gap-x-1 gap-y-1 text-footnote">
      <span className="font-semibold text-muted">Các mục chất lượng khác của hồ sơ này:</span>
      {items.map((i, k) => (
        <span key={i.id}>
          <button type="button" onClick={() => onItem(i.id)} className="press cursor-pointer font-semibold text-brand hover:text-accent">
            {itemTitle(i.label)}
          </button>
          {k < items.length - 1 ? "," : ""}
        </span>
      ))}
    </span>
  );
}
