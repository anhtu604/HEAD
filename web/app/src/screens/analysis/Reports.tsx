// Màn Báo cáo (concept đã duyệt): thẻ xuất tệp, mục lục các bảng của tab Báo cáo HEAD 1.0 và bảng đang chọn, theo Bộ lọc
// chung, kỳ và ngày chốt đang dùng. "Chép bảng" chép bảng dạng văn bản để dán vào Excel hoặc Word. Hai thẻ báo cáo theo
// NĐ30 (Word, Excel) của tuyến hiện tại; báo cáo tuyến mở hộp thoại thể thức trước khi xuất (như HEAD 1.0).
import { useEffect, useRef, useState } from "react";
import type { Bridge } from "../../bridge";
import { Button, Card, Dialog, Field } from "../../ui/controls";
import type { AnalysisQuery } from "../../work/analysis";
import {
  cellText,
  nd30Header,
  numericCell,
  splitTitle,
  tableText,
  type Nd30Header,
  type Nd30Info,
  type ReportsResult,
  type ReportTable,
} from "../../work/reports";
import { ExportCard, ExportStatus, useExport } from "./ExportCard";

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

export function Reports({ bridge, query }: Props) {
  const { result, error } = useReports(bridge, query);
  const [chosen, setChosen] = useState(0);
  const exporting = useExport(bridge);
  const [nd30Format, setNd30Format] = useState<"docx" | "xlsx" | null>(null);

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

  return (
    <>
      <section aria-label="Xuất tệp" className="flex flex-col gap-2.5">
        <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3.5">
          <ExportCard
            label="Báo cáo 19 bảng"
            fileName={result.fileName}
            busy={exporting.state.busy === "analysis.exportReport"}
            disabled={exporting.state.busy !== null}
            describedBy="export-status"
            onClick={() => exporting.run("analysis.exportReport", query)}
          />
          {(["docx", "xlsx"] as const).map((format) => (
            <ExportCard
              key={format}
              format={format}
              label={`${result.nd30.title} NĐ30`}
              fileName={result.nd30[format]}
              busy={exporting.state.busy === `nd30.${format}`}
              disabled={exporting.state.busy !== null}
              describedBy="export-status"
              onClick={() =>
                result.nd30.kind === "tier"
                  ? setNd30Format(format)
                  : exporting.run("analysis.exportNd30", { ...query, format }, `nd30.${format}`)
              }
            />
          ))}
        </div>
        <ExportStatus
          id="export-status"
          state={exporting.state}
          idle="Bấm vào thẻ để chọn thư mục lưu. Báo cáo theo NĐ30 chỉ có số tổng hợp, không có thông tin định danh."
        />
      </section>
      {nd30Format && result.nd30.kind === "tier" ? (
        <Nd30HeaderDialog
          info={result.nd30}
          format={nd30Format}
          onClose={() => setNd30Format(null)}
          onExport={(header) => {
            setNd30Format(null);
            exporting.run("analysis.exportNd30", { ...query, format: nd30Format, header }, `nd30.${nd30Format}`);
          }}
        />
      ) : null}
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

type HeaderDialogProps = {
  info: Extract<Nd30Info, { kind: "tier" }>;
  format: "docx" | "xlsx";
  onClose: () => void;
  onExport: (header: Nd30Header) => void;
};

/** Thể thức NĐ30 của báo cáo tuyến: sửa được trước khi xuất, giữ trong phiên theo tuyến; ô để trống dùng mặc định. */
function Nd30HeaderDialog({ info, format, onClose, onExport }: HeaderDialogProps) {
  const [header, setHeader] = useState<Nd30Header>(info.header);
  const set = (key: keyof Nd30Header) => (e: { target: { value: string } }) => setHeader((h) => ({ ...h, [key]: e.target.value }));
  return (
    <Dialog title={`Thể thức NĐ30 – ${format === "docx" ? "Word (.docx)" : "Excel (.xlsx)"}`} onClose={onClose} width={520}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          onExport(nd30Header(header));
        }}
      >
        <Field label="Cơ quan chủ quản" value={header.parentAgency} onChange={set("parentAgency")} maxLength={200} autoFocus />
        <Field label="Cơ quan ban hành" value={header.issuingAgency} onChange={set("issuingAgency")} maxLength={200} />
        <Field
          label="Chức danh người ký"
          value={header.signerTitle}
          onChange={set("signerTitle")}
          maxLength={200}
          hint="Ô để trống dùng thể thức mặc định của tuyến. Thể thức được giữ đến khi khóa phiên."
        />
        <div className="flex flex-wrap justify-end gap-2">
          <Button className="mr-auto" onClick={() => setHeader(info.defaults)}>
            Khôi phục mặc định
          </Button>
          <Button onClick={onClose}>Hủy</Button>
          <Button kind="primary" type="submit" className="min-h-9 px-5 text-body">
            Xuất báo cáo
          </Button>
        </div>
      </form>
    </Dialog>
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
