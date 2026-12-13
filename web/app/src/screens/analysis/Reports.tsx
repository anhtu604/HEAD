// Màn Báo cáo (concept đã duyệt): thẻ xuất tệp, mục lục các bảng của tab Báo cáo HEAD 1.0 và bảng đang chọn, theo Bộ lọc
// chung, kỳ và ngày chốt đang dùng. "Chép bảng" chép bảng dạng văn bản để dán vào Excel hoặc Word.
import { useEffect, useRef, useState } from "react";
import type { Bridge } from "../../bridge";
import { Button, Card } from "../../ui/controls";
import type { AnalysisQuery } from "../../work/analysis";
import {
  cellText,
  numericCell,
  savedMessage,
  splitTitle,
  tableText,
  type ExportResult,
  type ReportsResult,
  type ReportTable,
} from "../../work/reports";

type Props = { bridge: Bridge; query: AnalysisQuery };

function useReports(bridge: Bridge, query: AnalysisQuery) {
  const [result, setResult] = useState<ReportsResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  useEffect(() => {
    const mine = ++seq.current;
    const timer = window.setTimeout(() => {
      bridge
        .call<ReportsResult>("analysis.reports", query, { wait: "unbounded" })
        .then((r) => {
          if (mine !== seq.current) return;
          setResult(r);
          setError(null);
        })
        .catch((e: unknown) => {
          if (mine === seq.current) setError(e instanceof Error ? e.message : String(e));
        });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [bridge, query]);
  return { result, error };
}

type ExportState = { busy: boolean; message: string | null; error: string | null };

export function Reports({ bridge, query }: Props) {
  const { result, error } = useReports(bridge, query);
  const [chosen, setChosen] = useState(0);
  const [exporting, setExporting] = useState<ExportState>({ busy: false, message: null, error: null });

  if (error) {
    return (
      <div role="alert" className="rounded-card bg-alarm-wash px-6 py-5 text-body text-alarm">
        Không lập được bảng báo cáo: {error}
      </div>
    );
  }
  if (!result) {
    return (
      <div role="status" className="rounded-card bg-surface px-6 py-8 text-body text-muted shadow-[inset_0_0_0_1px_var(--color-divider)]">
        Đang lập bảng báo cáo…
      </div>
    );
  }

  const index = Math.min(chosen, result.tables.length - 1);
  const table = result.tables[index];

  const exportReport = () => {
    setExporting({ busy: true, message: null, error: null });
    bridge
      .call<ExportResult>("analysis.exportReport", query, { wait: "unbounded" })
      .then((r) => setExporting({ busy: false, message: savedMessage(r), error: null }))
      .catch((e: unknown) => setExporting({ busy: false, message: null, error: e instanceof Error ? e.message : String(e) }));
  };

  return (
    <>
      <section aria-label="Xuất tệp" className="flex flex-col gap-2.5">
        <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3.5">
          <button
            type="button"
            onClick={exportReport}
            disabled={exporting.busy}
            aria-describedby="export-status"
            className="press flex cursor-pointer flex-col gap-2 rounded-[16px] bg-surface px-[18px] py-4 text-left shadow-[inset_0_0_0_1px_var(--color-divider)] hover:shadow-[inset_0_0_0_1px_var(--color-edge)] disabled:cursor-wait disabled:opacity-70"
          >
            <span className="flex items-center gap-2.5">
              <span className="grid h-[22px] min-w-11 place-items-center rounded-[6px] bg-[#1f7a45] px-1.5 text-[11.5px] font-bold text-white">XLSX</span>
              <span className="flex-1" />
              <DownloadIcon />
            </span>
            <span className="text-headline font-semibold">Báo cáo 19 bảng</span>
            <span className="text-footnote text-muted">{exporting.busy ? "Đang lập tệp…" : result.fileName}</span>
          </button>
        </div>
        <span id="export-status" role="status" className="min-h-5 text-footnote">
          {exporting.error ? <span className="text-alarm">Không lưu được tệp: {exporting.error}</span> : exporting.message ? <span className="text-ok">{exporting.message}</span> : <span className="text-muted">Bấm vào thẻ để chọn thư mục lưu. Trang đầu của tệp ghi tuyến, nguồn dữ liệu, ngày chốt và bộ lọc đang áp dụng.</span>}
        </span>
      </section>
      <div className="grid grid-cols-1 items-start gap-[18px] min-[1180px]:grid-cols-12">
        <Card className="min-[1180px]:col-span-4">
          <nav aria-label="Các bảng báo cáo" className="-mx-2 -my-1 flex flex-col gap-0.5">
            <span className="px-2.5 pb-1.5 text-footnote font-semibold text-muted">{result.tables.length} bảng</span>
            {result.tables.map((t, i) => {
              const s = splitTitle(t.title);
              const on = i === index;
              return (
                <button
                  key={t.title}
                  type="button"
                  aria-current={on ? "true" : undefined}
                  onClick={() => setChosen(i)}
                  className={`press flex cursor-pointer items-baseline gap-3 rounded-[10px] px-2.5 py-2 text-left text-callout hover:bg-surface-2 ${on ? "bg-surface-2 font-semibold text-brand" : ""}`}
                >
                  <span className="w-[26px] flex-none text-right text-footnote text-muted tabular-nums">{s.no}</span>
                  <span>{s.name}</span>
                </button>
              );
            })}
          </nav>
        </Card>
        {table ? <TableCard bridge={bridge} table={table} /> : null}
      </div>
    </>
  );
}

function TableCard({ bridge, table }: { bridge: Bridge; table: ReportTable }) {
  const s = splitTitle(table.title);
  // Webview không cho JavaScript ghi bộ nhớ tạm: chép qua cầu nối (app.copyText).
  const [copied, setCopied] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => setCopied(null), [table]);
  const copy = () =>
    void bridge
      .call("app.copyText", { text: tableText(table) })
      .then(() => setCopied({ ok: true, text: "Đã chép bảng, dán được vào Excel hoặc Word." }))
      .catch((e: unknown) => setCopied({ ok: false, text: e instanceof Error ? e.message : "Không chép được bảng." }));

  return (
    <Card className="min-[1180px]:sticky min-[1180px]:top-6 min-[1180px]:col-span-8">
      <div className="flex flex-col gap-1">
        <h2 className="text-headline font-semibold">
          {s.no ? `${s.no}. ` : ""}
          {s.name}
        </h2>
        {s.note ? <span className="text-footnote font-medium text-muted">{s.note}</span> : null}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-0 text-body tabular-nums">
          <thead>
            <tr className="text-footnote text-muted">
              {table.headers.map((h, i) => (
                <th key={i} scope="col" className={`border-b border-divider px-2.5 py-2.5 font-medium ${i === 0 ? "text-left" : "text-right"}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.length === 0 ? (
              <tr>
                <td colSpan={Math.max(1, table.headers.length)} className="px-2.5 py-4 text-muted">
                  Không có số liệu.
                </td>
              </tr>
            ) : (
              table.rows.map((r, ri) => (
                <tr key={ri}>
                  {r.map((c, ci) =>
                    ci === 0 ? (
                      <th key={ci} scope="row" className="border-b border-divider px-2.5 py-2.5 text-left font-medium">
                        {cellText(c)}
                      </th>
                    ) : (
                      <td key={ci} className={`border-b border-divider px-2.5 py-2.5 ${numericCell(c) ? "text-right" : "text-left"}`}>
                        {cellText(c)}
                      </td>
                    ),
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-3.5 pt-1">
        <Button onClick={copy}>Chép bảng</Button>
        <span role="status" className={`text-footnote ${copied && !copied.ok ? "text-alarm" : "text-muted"}`}>
          {copied?.text ?? ""}
        </span>
      </div>
    </Card>
  );
}

function DownloadIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden className="text-brand">
      <path d="M8 2.5v8m0 0 3-3m-3 3-3-3M3 13.5h10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
