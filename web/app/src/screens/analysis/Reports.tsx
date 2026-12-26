// Màn Báo cáo (concept đã duyệt): thẻ xuất tệp, mục lục các bảng của tab Báo cáo HEAD 1.0 và bảng đang chọn, theo Bộ lọc
// chung, kỳ và ngày chốt đang dùng. "Chép bảng" chép bảng dạng văn bản để dán vào Excel hoặc Word. Hai thẻ báo cáo theo
// NĐ30 (Word, Excel) của tuyến hiện tại; báo cáo tuyến mở hộp thoại thể thức trước khi xuất (như HEAD 1.0). Excel biểu đồ và
// trình chiếu gửi kèm ảnh bản đồ do giao diện vẽ theo chỉ số đang chọn trên màn Tình hình dịch, Chất lượng dữ liệu. Trang
// nhúng web (hộp thoại "Xuất HTML" của HEAD 1.0) mở hộp thoại tiêu đề và bốn phần: lưu tệp .html hoặc chép mã nhúng.
import { useEffect, useMemo, useRef, useState } from "react";
import type { Bridge } from "../../bridge";
import { loadMapShapes } from "../../ui/CommuneMap";
import { Button, Card, Dialog, Field, Segmented, Switch } from "../../ui/controls";
import type { AnalysisQuery, AnalysisResult } from "../../work/analysis";
import { epiMapPicture, qualityMapPicture, type MapChoice, type MapPicture } from "../../work/mapPicture";
import {
  cellText,
  DEFAULT_EMBED,
  DEFAULT_TT07_OPTIONS,
  isCustomTt07Options,
  nd30Header,
  numericCell,
  splitTitle,
  tableText,
  TT07_FORMULA_FIELDS,
  TT07_INSUFFICIENT_DATA,
  tt07TableText,
  type EmbedCode,
  type EmbedOptions,
  type Nd30Header,
  type Nd30Info,
  type ReportsResult,
  type ReportTable,
  type Tt07Options,
  type Tt07Period,
  type Tt07PeriodKind,
  type Tt07Result,
} from "../../work/reports";
import { ExportCard, ExportStatus, useExport } from "./ExportCard";

type Props = { bridge: Bridge; result: AnalysisResult; query: AnalysisQuery; mapChoice: MapChoice };

/** Ảnh hai bản đồ theo chỉ số đang chọn; bản đồ không vẽ được thì tệp xuất không có trang, slide bản đồ đó. */
async function mapPictures(bridge: Bridge, analysis: AnalysisResult, choice: MapChoice, withQuality: boolean) {
  const safe = (p: Promise<MapPicture | null>) => p.catch(() => null);
  const { epi, quality } = analysis.map;
  return {
    epi: await safe(epi ? loadMapShapes(bridge, epi.key).then((s) => epiMapPicture(epi, s, choice.epi, choice.layer, choice.path, choice.styles)) : Promise.resolve(null)),
    quality: withQuality
      ? await safe(quality ? loadMapShapes(bridge, quality.key).then((s) => qualityMapPicture(quality, s, choice.quality, choice.layer, choice.path, choice.styles)) : Promise.resolve(null))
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
        <p className="text-footnote text-muted">Nguồn của các báo cáo bên dưới · HIV INFO</p>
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
      <Tt07Card bridge={bridge} query={query} exporting={exporting} />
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

/**
 * Thẻ "Phụ lục 4 – TT07" (Thông tư 07/2023/TT-BYT): chọn báo cáo quý hoặc năm (năm bỏ Mục I), xem trước bảng 5 cột
 * (ô thiếu cột ghi "Không đủ dữ liệu", không ghi 0), khung "Công thức" chỉnh 6 tùy chọn Đ1–Đ6 (lưu theo tuyến qua
 * analysis.tt07Set), và nút xuất Word (.docx), Excel (.xlsx).
 */
function Tt07Card({ bridge, query, exporting }: { bridge: Bridge; query: AnalysisQuery; exporting: ReturnType<typeof useExport> }) {
  const [period, setPeriod] = useState<Tt07Period | null>(null);
  const [preview, setPreview] = useState<{ request: object; result: Tt07Result | null; error: string | null } | null>(null);
  const [savingFormula, setSavingFormula] = useState(false);
  const [formulaNote, setFormulaNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState<{ ok: boolean; text: string } | null>(null);
  const [headerOpen, setHeaderOpen] = useState(false);
  const [customHeader, setCustomHeader] = useState<Nd30Header | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const request = useMemo(
    () => ({ bridge, params: period ? { ...query, tt07Period: period } : query, reloadTick }),
    [bridge, query, period, reloadTick],
  );

  useEffect(() => {
    let active = true;
    request.bridge
      .call<Tt07Result>("analysis.tt07", request.params, { wait: "unbounded" })
      .then((r) => {
        if (active) setPreview({ request, result: r, error: null });
      })
      .catch((e: unknown) => {
        if (active) {
          const error = e instanceof Error ? e.message : String(e);
          setPreview((previous) => ({ request, result: previous?.result ?? null, error }));
        }
      });
    return () => { active = false; };
  }, [request]);

  const current = preview?.request === request ? preview : null;
  const result = current?.error === null ? current.result : null;
  const error = current?.error;
  const lastResult = preview?.result;
  const canUsePreview = result !== null && !savingFormula;
  const activePeriod: Tt07Period = period ?? (lastResult
    ? lastResult.period.kind === "year"
      ? { kind: "year", year: lastResult.period.year }
      : { kind: "quarter", year: lastResult.period.year, quarter: (lastResult.period.quarter ?? 1) as 1 | 2 | 3 | 4 }
    : { kind: "quarter", year: new Date().getFullYear(), quarter: 1 });

  const setKind = (kind: Tt07PeriodKind) => {
    setCopied(null);
    if (kind === "year") {
      setPeriod({ kind: "year", year: activePeriod.year });
    } else {
      const q = activePeriod.kind === "quarter" ? activePeriod.quarter : ((lastResult?.period.quarter ?? 3) as 1 | 2 | 3 | 4);
      setPeriod({ kind: "quarter", year: activePeriod.year, quarter: q });
    }
  };

  const setYear = (year: number) => {
    setCopied(null);
    setPeriod(activePeriod.kind === "year" ? { kind: "year", year } : { kind: "quarter", year, quarter: activePeriod.quarter });
  };

  const setQuarter = (quarter: 1 | 2 | 3 | 4) => {
    setCopied(null);
    setPeriod({ kind: "quarter", year: activePeriod.year, quarter });
  };

  const updateOption = (patch: Partial<Tt07Options>) => {
    setSavingFormula(true);
    setFormulaNote(null);
    bridge
      .call<Tt07Options>("analysis.tt07Set", patch)
      .then(() => {
        setSavingFormula(false);
        setFormulaNote({ ok: true, text: "Đã lưu tùy chọn công thức theo tuyến." });
        setReloadTick((t) => t + 1);
      })
      .catch((e: unknown) => {
        setSavingFormula(false);
        setFormulaNote({ ok: false, text: e instanceof Error ? e.message : "Không lưu được công thức." });
      });
  };

  const exportFile = (format: "docx" | "xlsx") => {
    if (!canUsePreview) return;
    const payload = {
      ...query,
      tt07Period: activePeriod,
      format,
      ...(customHeader ? { header: customHeader } : {}),
    };
    exporting.run("analysis.exportTt07", payload, `tt07.${format}`);
  };

  const copyTable = () => {
    if (!result || !canUsePreview) return;
    void bridge
      .call("app.copyText", { text: tt07TableText(result) })
      .then(() => setCopied({ ok: true, text: "Đã chép bảng Phụ lục 4, dán được vào Word hoặc Excel." }))
      .catch((e: unknown) => setCopied({ ok: false, text: e instanceof Error ? e.message : "Không chép được bảng." }));
  };

  const selectCls =
    "min-h-9 rounded-[10px] border border-edge bg-surface px-3 text-body text-ink outline-none transition-colors focus:border-brand disabled:opacity-55";

  return (
    <section aria-label="Phụ lục 4 – TT07">
      <Card className="gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-headline font-semibold">Phụ lục 4 – TT07</h2>
            <span className="rounded-pill bg-surface-2 px-2.5 py-0.5 text-caption font-medium text-muted">
              Thông tư 07/2023/TT-BYT
            </span>
          </div>
          {result ? (
            <p className="text-footnote text-muted">
              Kính gửi: <strong className="font-medium text-ink">{result.recipient}</strong> · Thời gian chốt số liệu:{" "}
              <strong className="font-medium text-ink tabular-nums">{result.cutoffDisplay}</strong>
            </p>
          ) : (
            <p className="text-footnote text-muted">Báo cáo tổng hợp giám sát ca bệnh HIV/AIDS theo quý hoặc năm.</p>
          )}
          {result && result.filters.length > 0 ? (
            <p className="text-footnote text-muted">
              {result.filters.map(({ label, value }) => <span key={label} className="mr-3">{label} · <strong className="font-medium text-ink">{value}</strong></span>)}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={!canUsePreview || exporting.state.busy !== null} onClick={() => setHeaderOpen(true)}>
            Sửa thể thức
          </Button>
          <Button disabled={!canUsePreview} onClick={copyTable}>
            Chép bảng
          </Button>
          <Button
            kind="compact"
            busy={exporting.state.busy === "tt07.docx"}
            disabled={!canUsePreview || exporting.state.busy !== null}
            onClick={() => exportFile("docx")}
          >
            Xuất Word (.docx)
          </Button>
          <Button
            kind="secondary"
            busy={exporting.state.busy === "tt07.xlsx"}
            disabled={!canUsePreview || exporting.state.busy !== null}
            onClick={() => exportFile("xlsx")}
          >
            Xuất Excel (.xlsx)
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 border-b border-divider pb-3">
        <Segmented<Tt07PeriodKind>
          label="Loại kỳ báo cáo Phụ lục 4"
          value={activePeriod.kind}
          onChange={setKind}
          options={[
            { value: "quarter", label: "Theo quý" },
            { value: "year", label: "Theo năm" },
          ]}
        />
        {activePeriod.kind === "quarter" ? (
          <label className="flex items-center gap-2 text-footnote text-muted">
            <span>Quý</span>
            <select
              aria-label="Quý báo cáo Phụ lục 4"
              className={selectCls}
              value={activePeriod.quarter}
              onChange={(e) => setQuarter(Number(e.target.value) as 1 | 2 | 3 | 4)}
            >
              <option value={1}>Quý 1</option>
              <option value={2}>Quý 2</option>
              <option value={3}>Quý 3</option>
              <option value={4}>Quý 4</option>
            </select>
          </label>
        ) : null}
        <label className="flex items-center gap-2 text-footnote text-muted">
          <span>Năm</span>
          <select
            aria-label="Năm báo cáo Phụ lục 4"
            className={selectCls}
            value={activePeriod.year}
            onChange={(e) => setYear(Number(e.target.value))}
          >
            {(lastResult?.availableYears ?? [activePeriod.year]).map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
        {result ? (
          <span className="ml-auto text-footnote text-muted">
            Kỳ: <strong className="font-medium text-ink">{result.period.label}</strong>
            {result.period.kind === "year" ? " (báo cáo năm bỏ Mục I)" : ""}
          </span>
        ) : null}
      </div>

      <div className="grid grid-cols-1 items-start gap-5 min-[1180px]:grid-cols-12">
      {error ? (
        <div role="alert" className="rounded-[12px] bg-alarm-wash px-4 py-3 text-body text-alarm min-[1180px]:col-span-7">
          Không tính được Phụ lục 4: {error}
        </div>
      ) : !result ? (
        <div role="status" className="py-6 text-body text-muted min-[1180px]:col-span-7">
          Đang tính bảng Phụ lục 4…
        </div>
      ) : (
          <div className="flex flex-col gap-3 min-[1180px]:col-span-7">
            <div className="overflow-x-auto rounded-[12px] border border-divider">
              <table className="w-full border-separate border-spacing-0 text-body tabular-nums">
                <thead>
                  <tr className="bg-surface-2 text-footnote text-muted">
                    <th scope="col" className="w-12 border-b border-divider px-2.5 py-2.5 text-center font-medium">
                      TT
                    </th>
                    <th scope="col" className="border-b border-divider px-2.5 py-2.5 text-left font-medium">
                      Chỉ tiêu
                    </th>
                    <th scope="col" className="w-24 border-b border-divider px-2.5 py-2.5 text-right font-medium">
                      Nam
                    </th>
                    <th scope="col" className="w-24 border-b border-divider px-2.5 py-2.5 text-right font-medium">
                      Nữ
                    </th>
                    <th scope="col" className="w-28 border-b border-divider px-2.5 py-2.5 text-right font-medium">
                      Tổng
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {result.sections.map((sec) => (
                    <Tt07SectionRows key={sec.id} section={sec} />
                  ))}
                </tbody>
              </table>
            </div>

            {copied ? (
              <span role="status" className={`text-footnote ${copied.ok ? "text-ok" : "text-alarm"}`}>
                {copied.text}
              </span>
            ) : null}

            <div className="flex flex-col gap-1 rounded-[12px] bg-surface-2 px-3.5 py-3 text-footnote text-muted">
              <span className="font-semibold text-ink">Chú thích cuối bảng</span>
              {result.notes.length > 0 ? (
                result.notes.map((n, idx) => <span key={idx}>• {n}</span>)
              ) : (
                <span>• Giới tính không rõ: 0 ca (không phát sinh trong bảng).</span>
              )}
              <span className="pt-0.5 text-caption">
                Tệp xuất: <code className="font-mono">{result.docx}</code> · <code className="font-mono">{result.xlsx}</code>
              </span>
            </div>
          </div>

      )}
      {lastResult ? (
          <section aria-label="Công thức" className="flex flex-col gap-3 rounded-[14px] bg-surface-2 p-4 min-[1180px]:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-callout font-semibold">Công thức</h3>
              <Button
                kind="link"
                disabled={!canUsePreview || !isCustomTt07Options(lastResult.options)}
                onClick={() => updateOption(DEFAULT_TT07_OPTIONS)}
              >
                Khôi phục mặc định
              </Button>
            </div>
            <p className="text-footnote text-muted">
              Sáu tùy chọn Đ1–Đ6 lưu riêng theo tuyến và được in kèm vào chú thích cuối bảng khi xuất Word, Excel.
            </p>
            <div className="flex flex-col gap-2.5">
              {TT07_FORMULA_FIELDS.map((field) => (
                <label key={field.key} className="flex flex-col gap-1">
                  <span className="text-footnote font-medium text-ink">
                    {field.code}. {field.label}
                  </span>
                  <select
                    aria-label={`${field.code}. ${field.label}`}
                    className={`${selectCls} w-full`}
                    disabled={!canUsePreview}
                    value={lastResult.options[field.key]}
                    onChange={(e) => updateOption({ [field.key]: e.target.value } as Partial<Tt07Options>)}
                  >
                    {field.choices.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            {formulaNote ? (
              <span role="status" className={`text-footnote ${formulaNote.ok ? "text-ok" : "text-alarm"}`}>
                {formulaNote.text}
              </span>
            ) : null}
          </section>
      ) : null}
      </div>

      {headerOpen && result ? (
        <Tt07HeaderDialog
          current={customHeader ?? result.header}
          defaults={result.headerDefaults}
          onClose={() => setHeaderOpen(false)}
          onSave={(h) => {
            setCustomHeader(h);
            setHeaderOpen(false);
          }}
        />
      ) : null}
      </Card>
    </section>
  );
}

function Tt07SectionRows({ section }: { section: Tt07Result["sections"][number] }) {
  const fmt = (n: number | null, bold = false) =>
    n === null ? (
      <span className="text-footnote italic text-muted">{TT07_INSUFFICIENT_DATA}</span>
    ) : (
      <span className={bold ? "font-semibold" : ""}>{n.toLocaleString("vi-VN")}</span>
    );
  return (
    <>
      <tr className="bg-surface-2/60">
        <th colSpan={5} scope="colgroup" className="border-b border-divider px-2.5 py-2 text-left text-callout font-semibold text-ink">
          {section.roman}. {section.title}
        </th>
      </tr>
      {section.rows.map((row) => (
        <tr key={row.id} data-tt07-row={row.id}>
          <td className="border-b border-divider px-2.5 py-2 text-center text-footnote text-muted">{row.order}</td>
          <th
            scope="row"
            className={`border-b border-divider px-2.5 py-2 text-left ${row.isSubRow ? "pl-7 font-normal italic text-muted" : "font-medium text-ink"}`}
          >
            {row.label}
          </th>
          {row.allMissing ? (
            <td colSpan={3} className="border-b border-divider px-2.5 py-2 text-center text-footnote italic text-muted">
              {TT07_INSUFFICIENT_DATA}
            </td>
          ) : (
            <>
              <td className="border-b border-divider px-2.5 py-2 text-right">{fmt(row.male)}</td>
              <td className="border-b border-divider px-2.5 py-2 text-right">{fmt(row.female)}</td>
              <td className="border-b border-divider px-2.5 py-2 text-right">{fmt(row.total, !row.isSubRow)}</td>
            </>
          )}
        </tr>
      ))}
    </>
  );
}

function Tt07HeaderDialog({
  current,
  defaults,
  onClose,
  onSave,
}: {
  current: Nd30Header;
  defaults: Nd30Header;
  onClose: () => void;
  onSave: (header: Nd30Header) => void;
}) {
  const [header, setHeader] = useState<Nd30Header>(current);
  const set = (key: keyof Nd30Header) => (e: { target: { value: string } }) => setHeader((h) => ({ ...h, [key]: e.target.value }));
  return (
    <Dialog title="Thể thức Phụ lục 4 – TT07" onClose={onClose} width={520}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSave(nd30Header(header));
        }}
      >
        <Field label="Đơn vị chủ quản" value={header.parentAgency} onChange={set("parentAgency")} maxLength={200} autoFocus />
        <Field label="Tên đơn vị ban hành" value={header.issuingAgency} onChange={set("issuingAgency")} maxLength={200} />
        <Field
          label="Chức danh người ký"
          value={header.signerTitle}
          onChange={set("signerTitle")}
          maxLength={200}
          hint="Ô để trống dùng thể thức mặc định của tuyến. Áp dụng khi xuất Word (.docx) và Excel (.xlsx)."
        />
        <div className="flex flex-wrap justify-end gap-2">
          <Button className="mr-auto" onClick={() => setHeader(defaults)}>
            Khôi phục mặc định
          </Button>
          <Button onClick={onClose}>Hủy</Button>
          <Button kind="primary" type="submit" className="min-h-9 px-5 text-body">
            Áp dụng
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

