// Màn Báo cáo (concept đã duyệt): thẻ xuất tệp, mục lục các bảng của tab Báo cáo HEAD 1.0 và bảng đang chọn, theo Bộ lọc
// chung, kỳ và ngày chốt đang dùng. "Chép bảng" chép bảng dạng văn bản để dán vào Excel hoặc Word. Hai thẻ báo cáo theo
// NĐ30 (Word, Excel) của tuyến hiện tại; báo cáo tuyến mở hộp thoại thể thức trước khi xuất (như HEAD 1.0). Excel biểu đồ và
// trình chiếu gửi kèm ảnh bản đồ do giao diện vẽ theo chỉ số đang chọn trên màn Tình hình dịch, Chất lượng dữ liệu. Trang
// nhúng web (hộp thoại "Xuất HTML" của HEAD 1.0) mở hộp thoại tiêu đề và bốn phần: lưu tệp .html hoặc chép mã nhúng.
import { useEffect, useRef, useState } from "react";
import type { Bridge } from "../../bridge";
import { loadMapShapes } from "../../ui/CommuneMap";
import { Button, Card, Dialog, Field, Switch } from "../../ui/controls";
import type { AnalysisQuery, AnalysisResult } from "../../work/analysis";
import { epiMapPicture, qualityMapPicture, type MapChoice, type MapPicture } from "../../work/mapPicture";
import {
  cellText,
  DEFAULT_EMBED,
  nd30Header,
  numericCell,
  splitTitle,
  tableText,
  type EmbedCode,
  type EmbedOptions,
  type Nd30Header,
  type Nd30Info,
  type ReportsResult,
  type ReportTable,
} from "../../work/reports";
import { ExportCard, ExportStatus, useExport } from "./ExportCard";

type Props = { bridge: Bridge; result: AnalysisResult; query: AnalysisQuery; mapChoice: MapChoice };

/** Ảnh hai bản đồ theo chỉ số đang chọn; bản đồ không vẽ được thì tệp xuất không có trang, slide bản đồ đó. */
async function mapPictures(bridge: Bridge, analysis: AnalysisResult, choice: MapChoice, withQuality: boolean) {
  const safe = (p: Promise<MapPicture | null>) => p.catch(() => null);
  const { epi, quality } = analysis.map;
  return {
    epi: await safe(epi ? loadMapShapes(bridge, epi.key).then((s) => epiMapPicture(epi, s, choice.epi, choice.layer)) : Promise.resolve(null)),
    quality: withQuality
      ? await safe(quality ? loadMapShapes(bridge, quality.key).then((s) => qualityMapPicture(quality, s, choice.quality, choice.layer)) : Promise.resolve(null))
      : null,
  };
}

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

export function Reports({ bridge, result: analysis, query, mapChoice }: Props) {
  const { result, error } = useReports(bridge, query);
  const [chosen, setChosen] = useState(0);
  const exporting = useExport(bridge);
  const [nd30Format, setNd30Format] = useState<"docx" | "xlsx" | null>(null);
  const [embedOpen, setEmbedOpen] = useState(false);
  // Tùy chọn trang nhúng giữ khi đóng, mở lại hộp thoại.
  const [embed, setEmbed] = useState<EmbedOptions>(DEFAULT_EMBED);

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
          <ExportCard
            label="Biểu đồ Excel"
            fileName={result.chartsFile}
            busy={exporting.state.busy === "analysis.exportCharts"}
            disabled={exporting.state.busy !== null}
            describedBy="export-status"
            onClick={() =>
              exporting.run("analysis.exportCharts", async () => ({ ...query, maps: await mapPictures(bridge, analysis, mapChoice, true) }))
            }
          />
          <ExportCard
            format="pptx"
            label="Trình chiếu"
            fileName={result.slidesFile}
            busy={exporting.state.busy === "analysis.exportSlides"}
            disabled={exporting.state.busy !== null}
            describedBy="export-status"
            onClick={() =>
              exporting.run("analysis.exportSlides", async () => ({ ...query, maps: await mapPictures(bridge, analysis, mapChoice, false) }))
            }
          />
          <ExportCard
            format="html"
            label="Trang nhúng web"
            fileName={result.embedFile}
            busy={exporting.state.busy === "analysis.exportEmbed"}
            disabled={exporting.state.busy !== null}
            describedBy="export-status"
            onClick={() => setEmbedOpen(true)}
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
          idle="Bấm vào thẻ để chọn thư mục lưu. Các tệp này chỉ có số tổng hợp, không có thông tin định danh."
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
      {embedOpen ? (
        <EmbedDialog
          bridge={bridge}
          query={query}
          options={embed}
          onOptions={setEmbed}
          onClose={() => setEmbedOpen(false)}
          onSave={() => {
            setEmbedOpen(false);
            exporting.run("analysis.exportEmbed", { ...query, embed });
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

type EmbedDialogProps = {
  bridge: Bridge;
  query: AnalysisQuery;
  options: EmbedOptions;
  onOptions: (o: EmbedOptions) => void;
  onClose: () => void;
  onSave: () => void;
};

const EMBED_PARTS: { key: Exclude<keyof EmbedOptions, "title">; label: string }[] = [
  { key: "kpi", label: "KPI tổng hợp" },
  { key: "map", label: "Bản đồ theo xã/phường" },
  { key: "charts", label: "Biểu đồ tình hình dịch" },
  { key: "quality", label: "Chất lượng dữ liệu" },
];

/**
 * Trang nhúng web: tiêu đề và bốn phần như HEAD 1.0. "Lưu tệp .html" lưu trang đứng riêng (mở trực tiếp hoặc nhúng bằng
 * iframe); "Chép mã nhúng" chép mã để dán vào khối HTML của trang web. C# chặn khi số liệu lỡ mang họ tên hay số giấy tờ.
 */
function EmbedDialog({ bridge, query, options, onOptions, onClose, onSave }: EmbedDialogProps) {
  const [copy, setCopy] = useState<{ busy: boolean; done: EmbedCode | null; error: string | null }>({ busy: false, done: null, error: null });
  const change = (o: EmbedOptions) => {
    onOptions(o);
    setCopy({ busy: false, done: null, error: null });
  };
  const copyCode = () => {
    setCopy({ busy: true, done: null, error: null });
    bridge
      .call<EmbedCode>("analysis.embedCode", { ...query, embed: options }, { wait: "unbounded" })
      .then((r) => bridge.call("app.copyText", { text: r.code }).then(() => r))
      .then((r) => setCopy({ busy: false, done: r, error: null }))
      .catch((e: unknown) => setCopy({ busy: false, done: null, error: e instanceof Error ? e.message : String(e) }));
  };
  const nothing = !options.kpi && !options.map && !options.charts && !options.quality;
  return (
    <Dialog title="Trang nhúng web" onClose={onClose} width={520}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSave();
        }}
      >
        <Field
          label="Tiêu đề hiển thị"
          value={options.title}
          onChange={(e) => change({ ...options, title: e.target.value })}
          maxLength={200}
          autoFocus
        />
        <div className="flex flex-col gap-2">
          {EMBED_PARTS.map((part) => (
            <Switch key={part.key} label={part.label} checked={options[part.key]} onChange={(v) => change({ ...options, [part.key]: v })} />
          ))}
        </div>
        <p className="text-footnote text-muted">
          Trang chỉ có số tổng hợp theo xã/phường, cư trú, giới, nhóm tuổi, đối tượng; người xem lọc và xem biểu đồ ngay trên trang.
          Tệp .html mở trực tiếp hoặc nhúng bằng iframe. Mã nhúng dán vào khối HTML của trang web; trang phải cho phép JavaScript.
        </p>
        <span role="status" className="min-h-5 text-footnote">
          {copy.error ? (
            <span className="text-alarm">{copy.error}</span>
          ) : copy.done ? (
            <span className="text-ok">
              Đã chép mã nhúng: {copy.done.communes.toLocaleString("vi-VN")} xã/phường, {copy.done.units.toLocaleString("vi-VN")} ô số liệu,{" "}
              {copy.done.kb.toLocaleString("vi-VN")} KB.
            </span>
          ) : null}
        </span>
        <div className="flex flex-wrap justify-end gap-2">
          <Button className="mr-auto" onClick={onClose}>
            Đóng
          </Button>
          <Button busy={copy.busy} disabled={nothing} onClick={copyCode}>
            Chép mã nhúng
          </Button>
          <Button kind="primary" type="submit" disabled={nothing || copy.busy} className="min-h-9 px-5 text-body">
            Lưu tệp .html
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
