// Màn Thông tư 05 (G11): Tổng quan, Theo chủ đề, So sánh địa bàn, Kiểm tra số liệu. Mọi số lấy từ tt05.view, tt05.compare;
// ở đây chỉ trình bày.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { Bridge } from "../../bridge";
import { Button, Card, Segmented } from "../../ui/controls";
import { NavIcon } from "../../ui/icons";
import { ImportFeedback } from "../../work/ImportFeedback";
import { savedMessage, type ExportResult } from "../../work/reports";
import {
  chartPicture, LEVELS, NO_VALUE, parts, PERIODS, show, shown,
  type CardData, type Chart, type Delta, type Explain, type Figure, type Flag, type Goal, type Level, type PictureText,
  type Query, type Ranking, type Table, type Topic, type View,
} from "../../work/tt05View";
import { useImport } from "../../work/useWork";
import type { DataList, TierId } from "../../work/work";
import { ChartExportToast } from "./ChartExcelButton";
import { DownloadIcon } from "./ExportCard";
import { PlotBars, PlotXY, useWidth, type Bar } from "./Tt05Charts";
import { Tt05Check } from "./Tt05Check";
import { EstimateButton, Tt05Estimates } from "./Tt05Estimates";

type Props = { /** Mở thẳng Kiểm tra số liệu ở một tệp, từ hộp thoại Xuất Word. */ check?: { file: number | undefined } | undefined; tier?: TierId; bridge: Bridge; data: DataList; canCopyImage?: boolean; onDataChanged: () => void; onSources: () => void };
const TABS = [["overview", "Tổng quan"], ["topics", "Theo chủ đề"], ["compare", "So sánh địa bàn"], ["check", "Kiểm tra số liệu"]] as const;
type Tab = (typeof TABS)[number][0];
const field = "min-h-10 min-w-0 rounded-ctl border border-edge bg-surface px-3 text-body text-ink";
const message = (e: unknown) => (e instanceof Error && e.message ? e.message : "Không đọc được số liệu.");

/** Việc dùng chung của mọi biểu đồ: mở phát hiện, chép ảnh, xuất Excel. */
type Tools = {
  busy: string | null; canCopy: boolean; explain: Record<string, Explain>; source: string;
  excel: (chart: string, extra?: object) => void; copy: (id: string, svg: SVGSVGElement, text: PictureText) => void; openFlag: (f: Flag) => void;
  estimate: () => void;
};

export function Tt05({ check, tier = "TINH", bridge, data, canCopyImage = false, onDataChanged, onSources }: Props) {
  const files = data.datasets.filter(d => d.active && d.kind === "tt05");
  const [tab, setTab] = useState<Tab>(check ? "check" : "overview");
  const [query, setQuery] = useState<Query>({});
  const [topic, setTopic] = useState("harm");
  const [metric, setMetric] = useState("CS-06");
  const [level, setLevel] = useState<Level>();
  const [focus, setFocus] = useState<{ flag: Flag; key: number }>();
  const [toast, setToast] = useState<{ message: string | null; error: string | null; action: "excel" | "copy" }>();
  const [busy, setBusy] = useState<string | null>(null);
  const [entering, setEntering] = useState(false);
  const [saves, setSaves] = useState(0);
  // Nạp, gỡ bất kỳ nguồn nào cũng có thể đổi số (HIV INFO cho 95 thứ hai, báo cáo năm cho độ bao phủ).
  const stamp = data.datasets.filter(d => d.active).map(d => `${d.id}:${d.columnRevision ?? ""}`).sort().concat(`e${saves}`).join();
  const { view, error, loading, retry } = useView(bridge, query, stamp, files.length > 0 && tab !== "check");

  const act = (id: string, action: "excel" | "copy", work: () => Promise<string>) => {
    setBusy(id);
    setToast(undefined);
    work().then(text => setToast({ message: text, error: null, action }), e => setToast({ message: null, error: message(e), action })).finally(() => setBusy(null));
  };
  const tools: Tools = {
    busy, canCopy: canCopyImage, explain: view?.explain ?? {}, source: view?.source ?? "",
    excel: (chart, extra) => act(chart, "excel", async () =>
      savedMessage(await bridge.call<ExportResult>("tt05.exportChart", { ...view?.query, ...extra, chart }, { wait: "unbounded" })) ?? ""),
    copy: (id, svg, text) => act(id, "copy", async () => {
      await bridge.call("app.copyImage", { png: await chartPicture(svg, text) });
      return "Đã chép ảnh biểu đồ. Dán (Ctrl+V) vào Word, PowerPoint hay tin nhắn.";
    }),
    openFlag: flag => { setFocus({ flag, key: (focus?.key ?? 0) + 1 }); setTab("check"); },
    estimate: () => setEntering(true),
  };
  const go = (next: Tab) => { setFocus(undefined); setTab(next); };

  return <div className="flex flex-col gap-4 text-body">
    <div className="flex flex-wrap gap-2" role="tablist" aria-label="Thông tư 05">
      {TABS.map(([id, name]) => <Button key={id} role="tab" aria-selected={tab === id} kind={tab === id ? "compact" : "secondary"} onClick={() => go(id)}>{name}</Button>)}
    </div>
    {tab === "check" ? <Tt05Check key={focus?.key ?? 0} focus={focus?.flag} file={check?.file} tier={tier} bridge={bridge} data={data} onDataChanged={onDataChanged} onSources={onSources} />
      : !files.length ? <NoFile bridge={bridge} onDataChanged={onDataChanged} />
      : <>
        {view && <Filters view={view} onChange={setQuery} />}
        {error && <Card><p role="alert" className="text-alarm">{error}</p><div><Button onClick={retry}>Thử lại</Button></div></Card>}
        {!view && !error && <p role="status">Đang tính số liệu…</p>}
        {view && !error && <div aria-busy={loading} className={`flex flex-col gap-4 transition-opacity ${loading ? "opacity-60" : ""}`}>
          {view.warnings.map(w => <div key={w.title} role="status" className="flex flex-col gap-0.5 rounded-ctl bg-warn-wash px-4 py-3 text-warn">
            <b>{w.title}</b><span>{w.detail}</span>
          </div>)}
          {view.notes.map(n => <p key={n} className="rounded-ctl bg-surface-2 px-4 py-3">{n}</p>)}
          {tab === "compare" ? <Compare bridge={bridge} view={view} stamp={stamp} metric={metric} level={level} onMetric={setMetric} onLevel={setLevel} tools={tools} />
            : view.empty ? null
            : tab === "topics" ? <Topics view={view} selected={topic} onSelect={setTopic} tools={tools} />
            : <Overview view={view} tools={tools} />}
          <p className="text-footnote text-muted">{view.source}</p>
        </div>}
      </>}
    {entering && view && <Tt05Estimates bridge={bridge} start={{ province: view.query.province, year: view.query.year }} onClose={() => setEntering(false)} onSaved={() => setSaves(n => n + 1)} />}
    {toast && <ChartExportToast state={{ busy: null, ...toast }} onDismiss={() => setToast(undefined)} />}
  </div>;
}

function useView(bridge: Bridge, query: Query, stamp: string, enabled: boolean) {
  const [state, setState] = useState<{ view?: View; error?: string; key?: string }>({});
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify([query, stamp, attempt]);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    bridge.call<View>("tt05.view", query, { wait: "unbounded" })
      .then(view => { if (live) setState({ view, key }); })
      .catch(e => { if (live) setState(old => ({ ...old, error: message(e), key })); });
    return () => { live = false; };
  }, [bridge, key, enabled]); // eslint-disable-line react-hooks/exhaustive-deps
  return { view: state.view, error: state.key === key ? state.error : undefined, loading: state.key !== key, retry: () => setAttempt(a => a + 1) };
}

function NoFile({ bridge, onDataChanged }: { bridge: Bridge; onDataChanged: () => void }) {
  const imp = useImport(bridge, "tt05", onDataChanged);
  return <Card>
    <div className="flex flex-col items-center gap-3 py-8 text-center">
      <span className="text-muted"><NavIcon name="doc" size={34} /></span>
      <h2 className="text-title2 font-semibold">Chưa có tệp Thông tư 05</h2>
      <p>Nạp tệp Excel Thông tư 05 để xem số liệu, biểu đồ và so sánh địa bàn.</p>
      <Button kind="compact" busy={imp.busy} onClick={() => void imp.run("append")}>Chọn tệp Excel</Button>
      <p className="text-footnote text-muted">Báo cáo từ HIV INFO và HMED vẫn dùng bình thường.</p>
      <ImportFeedback error={imp.error} outcome={imp.outcome} onDismiss={imp.dismiss} />
    </div>
  </Card>;
}

function Filters({ view, onChange }: { view: View; onChange: (q: Query) => void }) {
  // Giữ lựa chọn vừa bấm để điều khiển phản hồi ngay, không chờ kết quả.
  const [picked, setPicked] = useState(view.query);
  const seen = useRef(view.query);
  useEffect(() => { if (seen.current !== view.query) { seen.current = view.query; setPicked(view.query); } }, [view.query]);
  const { options } = view;
  const set = (change: Query) => { const next = { ...picked, ...change }; setPicked(next); onChange(next); };
  const area = picked.institute ? "i:" + picked.institute : picked.province ? "p:" + picked.province : "";
  return <div className="flex flex-wrap items-end gap-3">
    <Labelled text="Năm"><select className={field + " w-28"} value={picked.year} onChange={e => set({ year: Number(e.target.value) })}>
      {options.years.map(y => <option key={y}>{y}</option>)}
    </select></Labelled>
    <div className="flex flex-col gap-1 text-footnote text-muted">Kỳ
      <Segmented label="Kỳ" value={picked.period} options={PERIODS.map(([value, label]) => ({ value: value as string, label }))} onChange={period => set({ period })} />
    </div>
    {options.provinces.length > 1 && <Labelled text="Địa bàn" grow><select className={field} value={area}
      onChange={e => { const [kind, name = ""] = [e.target.value.slice(0, 1), e.target.value.slice(2)]; set({ province: kind === "p" ? name : "", institute: kind === "i" ? name : "", facility: "" }); }}>
      <option value="">{options.whole}</option>
      {options.institutes.length > 0 && <optgroup label="Viện">{options.institutes.map(i => <option key={i.id} value={"i:" + i.id}>{i.name}</option>)}</optgroup>}
      <optgroup label="Tỉnh, thành phố">{options.provinces.map(p => <option key={p} value={"p:" + p}>{p}</option>)}</optgroup>
    </select></Labelled>}
    {options.facilities.length > 0 && <Labelled text={options.provinces.length > 1 ? "Cơ sở" : "Địa bàn"} grow><select className={field} value={picked.facility} onChange={e => set({ facility: e.target.value })}>
      <option value="">{options.provinces.length > 1 ? "Toàn tỉnh" : options.provinces[0] + ", toàn tỉnh"}</option>
      {options.facilities.map(f => <option key={f}>{f}</option>)}
    </select></Labelled>}
  </div>;
}

const Labelled = ({ text, grow, children }: { text: string; grow?: boolean; children: ReactNode }) =>
  <label className={`flex min-w-0 flex-col gap-1 text-footnote text-muted ${grow ? "flex-1 basis-52" : ""}`}>{text}{children}</label>;

// ---- Khối dùng chung ------------------------------------------------------------------------------------------------

function FlagButton({ flag, tools }: { flag: Flag; tools: Tools }) {
  return <button type="button" onClick={() => tools.openFlag(flag)} title={`${flag.sheet === "*" ? "Liên biểu" : flag.sheet} · ${flag.period} · ${flag.unit}${flag.count > 1 ? ` và ${flag.count - 1} phát hiện khác` : ""}`}
    className="press inline-flex cursor-pointer items-center gap-1 rounded-pill bg-alarm-wash px-2 py-0.5 text-footnote font-semibold whitespace-nowrap text-alarm">
    <NavIcon name="flag" size={12} />Cần sửa
  </button>;
}

const linkButton = "press inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-ctl px-1 text-footnote font-semibold whitespace-nowrap text-brand hover:text-accent disabled:cursor-default disabled:opacity-45";

/** Khung của một biểu đồ: tên, Cách tính, Chép ảnh, Excel, chú giải, hình, ghi chú. */
function ChartCard({ id, title, sub, legend = [], explain, notes = [], tools, excel, estimates, className = "", children }: {
  id: string; title: string; sub: string; legend?: { label: string; color: string; line?: boolean }[]; explain: Explain[]; notes?: (string | undefined)[];
  tools: Tools; excel?: object; estimates?: string | undefined; className?: string; children: (width: number, svg: React.RefObject<SVGSVGElement | null>) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [box, width] = useWidth();
  const svg = useRef<SVGSVGElement>(null);
  const foot = [...new Set(notes.filter((n): n is string => !!n))];
  return <Card className={className}>
    <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
      <div className="min-w-0"><h2 className="text-headline font-semibold">{title}</h2>{sub && <p className="text-footnote text-muted">{sub}</p>}</div>
      <div className="flex flex-wrap gap-x-2">
        {estimates === "" && <EstimateButton small onClick={tools.estimate} />}
        <button type="button" className={linkButton} aria-expanded={open} onClick={() => setOpen(!open)}><NavIcon name="book" size={15} />Cách tính</button>
        {tools.canCopy && <button type="button" className={linkButton} disabled={!!tools.busy} onClick={() => svg.current && tools.copy(id, svg.current, { title, sub, legend, foot: [...foot, tools.source] })}><NavIcon name="doc" size={15} />Chép ảnh</button>}
        <button type="button" className={linkButton} disabled={!!tools.busy} aria-busy={tools.busy === id || undefined} onClick={() => tools.excel(id, excel)}><DownloadIcon />Excel</button>
      </div>
    </div>
    {open && <HowTo items={explain} />}
    {legend.length > 1 && <div className="flex flex-wrap gap-x-4 gap-y-1 text-footnote">
      {legend.map(l => <span key={l.label} className="inline-flex items-center gap-1.5"><i className={`inline-block w-3.5 rounded-[3px] ${l.line ? "h-[3px]" : "h-3"}`} style={{ background: `var(--color-s-${l.color})` }} />{l.label}{l.line && " (trục phải)"}</span>)}
    </div>}
    <div ref={box} className="min-w-0">{children(width, svg)}</div>
    {foot.map(n => <p key={n} className="text-footnote text-muted">{n}</p>)}
    {estimates && <div className="flex flex-wrap items-center justify-between gap-3"><p>{estimates}</p><EstimateButton onClick={tools.estimate} /></div>}
  </Card>;
}

function HowTo({ items }: { items: Explain[] }) {
  return <div className="flex flex-col gap-4 rounded-ctl bg-surface-2 p-4">
    {items.map(e => <dl key={e.name} className="grid grid-cols-[90px_1fr] gap-x-3 gap-y-1 text-footnote">
      <dt className="col-span-2 text-body font-semibold">{e.name}</dt>
      {([["Cho biết", e.about], ["Cách tính", e.formula], ["Lấy từ", e.source], ["Ví dụ", e.example], ["Lưu ý", e.note]] as const).map(([k, v]) => v && <div key={k} className="contents">
        <dt className="font-semibold text-muted">{k}</dt><dd>{v}</dd>
      </div>)}
    </dl>)}
  </div>;
}

/** Quý có loại này mà thiếu loại kia: hình ghi dấu "–", nói rõ bên dưới. */
const partly = (c: Chart) => c.x.some((_, i) => c.lines.some(l => l.points[i]?.value === undefined) && c.lines.some(l => l.points[i]?.value !== undefined));
const chartNotes = (c: Chart) => [c.note, partly(c) ? "Dấu – là chưa có số." : undefined, ...c.lines.flatMap(l => l.points).map(p => p.over && "Trên 100%: " + p.over)];

function ChartView({ chart, tools, className = "" }: { chart: Chart; tools: Tools; className?: string }) {
  const explain = chart.metrics.map(m => tools.explain[m]).filter((e): e is Explain => !!e);
  const legend = chart.kind === "bars" ? [] : chart.lines.map(l => ({ label: l.label, color: l.color, line: l.rate }));
  return <ChartCard id={chart.id} title={chart.title} sub={chart.target !== undefined ? `${chart.sub}. Vạch đứt: mục tiêu ${show(chart.target, "Percent").replace(",0", "")}` : chart.sub}
    legend={legend} explain={explain} notes={chart.kind === "bars" ? [chart.note] : chartNotes(chart)} tools={tools} estimates={chart.estimates} className={className}>
    {(width, svg) => chart.kind === "bars"
      ? <PlotBars svgRef={svg} width={width} label={chart.title} target={chart.target} bars={chart.x.map((name, i) => { const figure = chart.lines[0]!.points[i]!; return { name, figure, dim: figure.small }; })} />
      : <PlotXY svgRef={svg} width={width} chart={chart} />}
  </ChartCard>;
}

/** Giá trị trong bảng: số, tử/mẫu, và chữ nhỏ khi mẫu số nhỏ, trên 100% hoặc thiếu số. */
function Cell({ figure: f, flag, tools }: { figure: Figure; flag?: Flag | null | undefined; tools: Tools }) {
  if (f.value === undefined) return <span className="text-muted" title={f.reason}>{NO_VALUE}{flag && <> <FlagButton flag={flag} tools={tools} /></>}</span>;
  return <span className={`inline-flex flex-col items-end ${f.small ? "text-muted" : f.wrong ? "text-alarm" : ""}`} title={f.over ?? f.typed ?? f.period}>
    <span>{shown(f)}</span>
    {parts(f) && <small className="text-muted">{parts(f)}</small>}
    {f.small && <small>mẫu số nhỏ</small>}
    {f.over && <small>trên 100%</small>}
    {f.typed && <small className="text-muted" title={f.typed}>số nhập tay</small>}
    {flag && <FlagButton flag={flag} tools={tools} />}
  </span>;
}

function DataTable({ table, tools, lacking }: { table: Table; tools: Tools; lacking?: boolean }) {
  const over = [...new Set(table.rows.flatMap(r => r.cells).flatMap(c => c.over ? ["Trên 100%: " + c.over] : []))];
  const lack = [...new Set(table.rows.flatMap(r => r.cells.at(-1)?.value === undefined && r.cells.at(-1)?.reason ? [`${r.label}: ${r.cells.at(-1)!.reason}`] : []))];
  return <Card title={table.title} aside={lacking && <EstimateButton small onClick={tools.estimate} />}>
    <div className="overflow-x-auto"><table className="w-full border-collapse tabular-nums">
      <thead><tr className="border-b border-rule text-footnote text-muted">{table.head.map((h, i) => <th key={h + i} className={`px-2 py-2 font-semibold ${i ? "text-right whitespace-nowrap" : "text-left"}`}>{h}</th>)}</tr></thead>
      <tbody>{table.rows.map(r => <tr key={r.label} className={`border-b border-divider align-top ${r.total ? "font-bold" : ""}`}>
        <th scope="row" className={`px-2 py-2 text-left ${r.total ? "" : "font-normal"} ${r.sub ? "pl-7 text-muted" : ""}`}>{r.label}</th>
        {r.cells.map((c, i) => <td key={i} className="px-2 py-2 text-right"><Cell figure={c} flag={r.flags[i]} tools={tools} /></td>)}
      </tr>)}</tbody>
    </table></div>
    {[table.note, ...over, ...lack.slice(0, 4)].map(n => n && <p key={n} className="text-footnote text-muted">{n}</p>)}
  </Card>;
}

// ---- Tổng quan ------------------------------------------------------------------------------------------------------

function Overview({ view, tools }: { view: View; tools: Tools }) {
  const [arv, ...rest] = view.trends;
  return <>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{view.cards.map(c => <Kpi key={c.id} card={c} tools={tools} />)}</div>
    <div className="grid gap-4 lg:grid-cols-2">
      {arv && <ChartView chart={arv} tools={tools} />}
      <Cascade goals={view.cascade} period={view.periodLabel} tools={tools} />
      {rest.map(c => <ChartView key={c.id} chart={c} tools={tools} />)}
    </div>
  </>;
}

function Kpi({ card, tools }: { card: CardData; tools: Tools }) {
  const f = card.figure;
  const line = (label: string, d: Delta) => <div className="flex flex-wrap justify-between gap-x-2" title={d.reason}><dt className="whitespace-nowrap text-muted">{label}</dt><dd className={`text-right ${d.change === undefined ? "text-muted" : "font-semibold"}`}>{d.text}</dd></div>;
  return <section aria-label={card.label} className="flex min-w-0 flex-col gap-1.5 rounded-card bg-surface px-3 py-4 xl:px-4 shadow-[inset_0_0_0_1px_var(--color-divider)]">
    <h3 className="font-semibold text-muted">{card.label}</h3>
    <p className={`text-[28px] leading-9 font-bold tabular-nums ${f.value === undefined ? "text-title2 text-muted" : f.wrong ? "text-alarm" : ""}`}>{shown(f)}</p>
    <div className="flex flex-wrap items-center justify-between gap-1 text-footnote text-muted">
      <span>{f.value === undefined ? f.reason !== NO_VALUE && f.reason : [parts(f), card.basis || f.period].filter(Boolean).join(" · ")}{f.small && " · mẫu số nhỏ"}</span>
      {card.flag && <FlagButton flag={card.flag} tools={tools} />}
    </div>
    {f.over && <p className={`text-footnote ${f.wrong ? "text-alarm" : "text-muted"}`}>{f.over}</p>}
    <dl className="mt-auto flex flex-col gap-1 border-t border-divider pt-2 text-footnote">
      {card.previous && line("So quý trước", card.previous)}{line("So cùng kỳ", card.lastYear)}
    </dl>
  </section>;
}

function Cascade({ goals, period, tools }: { goals: Goal[]; period: string; tools: Tools }) {
  const explain = ["CS-12b", "CS-06"].map(m => tools.explain[m]).filter((e): e is Explain => !!e);
  const bars: Bar[] = goals.map(g => ({ name: g.name, sub: g.label, figure: g.figure, dim: g.figure.small }));
  return <ChartCard id="cascade" title="Khối 95-95-95" sub={`${period}. Vạch đứt: 95%`} explain={explain} tools={tools}
    notes={[...goals.flatMap(g => g.notes), "95 thứ hai: " + (tools.explain["CS-12b"]?.note ?? "")]}>
    {(width, svg) => <PlotBars svgRef={svg} width={width} bars={bars} target={0.95} label="Khối 95-95-95" />}
  </ChartCard>;
}

// ---- Theo chủ đề ----------------------------------------------------------------------------------------------------

function Topics({ view, selected, onSelect, tools }: { view: View; selected: string; onSelect: (id: string) => void; tools: Tools }) {
  const topic: Topic = view.topics.find(t => t.id === selected) ?? view.topics[0]!;
  return <>
    <div className="flex flex-wrap gap-2" role="group" aria-label="Chủ đề">
      {view.topics.map(t => <button key={t.id} type="button" aria-pressed={t === topic} onClick={() => onSelect(t.id)}
        className={`press min-h-8 cursor-pointer rounded-pill px-3.5 text-footnote font-semibold text-brand ${t === topic ? "bg-chosen shadow-[inset_0_0_0_1.5px_var(--color-brand)]" : "bg-surface shadow-[inset_0_0_0_1px_var(--color-edge)] hover:bg-surface-2"}`}>{t.name}</button>)}
    </div>
    <div className="grid gap-4 lg:grid-cols-2">
      {topic.charts.map((c, i) => <ChartView key={c.id} chart={c} tools={tools} className={topic.charts.length % 2 === 1 && i === topic.charts.length - 1 || topic.id === "harm" ? "lg:col-span-2" : ""} />)}
    </div>
    {topic.notices.map(n => <p key={n} className="rounded-ctl bg-surface px-4 py-3">{n}</p>)}
    {topic.tables.map(t => <DataTable key={t.id} table={t} tools={tools} lacking={t.id === "harm.coverageTable" && topic.charts.some(c => c.estimates)} />)}
    <section className="flex flex-col gap-1 rounded-card bg-surface-2 px-5 py-4"><h2 className="font-semibold">Nhận xét</h2><p>{topic.comment}</p></section>
  </>;
}

// ---- So sánh địa bàn ------------------------------------------------------------------------------------------------

type CompareProps = { bridge: Bridge; view: View; stamp: string; metric: string; level: Level | undefined; onMetric: (m: string) => void; onLevel: (l: Level) => void; tools: Tools };

function Compare({ bridge, view, stamp, metric, level, onMetric, onLevel, tools }: CompareProps) {
  const { options, query } = view;
  // Viện mở một tỉnh có tệp liệt kê thì so theo cơ sở được; chưa chọn tỉnh thì so theo tỉnh.
  const levels = options.levels.filter(l => l !== "facility" || options.facilities.length > 0 || options.levels.length === 1);
  const at = level && levels.includes(level) ? level : levels[0]!;
  const [state, setState] = useState<{ ranking?: Ranking; error?: string }>({});
  const load = useCallback(() => {
    let live = true;
    bridge.call<Ranking>("tt05.compare", { ...query, metric, level: at }, { wait: "unbounded" })
      .then(ranking => { if (live) setState({ ranking }); }).catch(e => { if (live) setState({ error: message(e) }); });
    return () => { live = false; };
  }, [bridge, query, metric, at]);
  useEffect(load, [load, stamp]);
  const r = state.ranking;
  const chosen = options.metrics.find(m => m.id === metric);
  const topics = view.topics.map(t => ({ name: t.name, list: options.metrics.filter(m => m.topic === t.id) })).filter(t => t.list.length);
  return <>
    <div className="flex flex-wrap items-end gap-3">
      <Labelled text="Chỉ số" grow><select className={field} value={metric} onChange={e => onMetric(e.target.value)}>
        {topics.map(t => <optgroup key={t.name} label={t.name}>{t.list.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}</optgroup>)}
      </select></Labelled>
      {levels.length > 1 && <div className="flex flex-col gap-1 text-footnote text-muted">So theo
        <Segmented label="So theo" value={at} options={levels.map(value => ({ value, label: LEVELS[value] }))} onChange={onLevel} />
      </div>}
    </div>
    {chosen?.yearOnly && view.query.period !== "12" && <p className="rounded-ctl bg-surface px-4 py-3">Chỉ số này chỉ tính cho cả năm. Chọn kỳ Cả năm.</p>}
    {state.error && <Card><p role="alert" className="text-alarm">{state.error}</p></Card>}
    {!r && !state.error && <p role="status">Đang so sánh…</p>}
    {r && (r.rows.length + r.small.length + r.missing.length === 0
      ? <Card><p>Chưa có số theo cơ sở. Nạp tệp Thông tư 05 loại liệt kê theo cơ sở để so sánh.</p></Card>
      : <RankingView ranking={r} level={at} tools={tools} />)}
  </>;
}

function RankingView({ ranking: r, level, tools }: { ranking: Ranking; level: Level; tools: Tools }) {
  const rate = r.unit !== "Count";
  const all = [...r.rows, ...r.small, ...r.missing];
  const headings: Record<number, string> = {};
  if (r.small.length) headings[r.rows.length] = "Mẫu số dưới 20, không xếp hạng";
  if (r.missing.length) headings[r.rows.length + r.small.length] = NO_VALUE;
  const dim = new Set(r.small);
  // Mỗi lý do chỉ ghi một lần dưới biểu đồ khi nhiều đơn vị cùng lý do; bảng vẫn ghi đủ.
  const bars: Bar[] = all.map(x => ({ name: x.name, figure: r.missing.includes(x) && r.missing.length > 3 ? { ...x.figure, reason: undefined } as unknown as Figure : r.rows.filter(y => y.figure.over).length > 3 ? { ...x.figure, over: undefined } as unknown as Figure : x.figure, dim: dim.has(x) }));
  const over = [...new Set(all.flatMap(x => x.figure.over ? ["Trên 100%, thanh dừng ở mép. " + x.figure.over] : []))];
  const sub = r.periodLabel + (r.target !== undefined ? `. Vạch đứt: mục tiêu ${show(r.target, "Percent").replace(",0", "")}` : "");
  return <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
    <ChartCard id="compare" title={r.label} sub={sub} explain={[r.explain]} notes={[...over, ...r.notes]} tools={{ ...tools, source: r.source }}
      estimates={r.lacksEstimates ? "Có tỉnh thiếu số ước tính." : level !== "facility" && r.metric.startsWith("CS-03:") && r.periodLabel.startsWith("Cả năm") ? "" : undefined} excel={{ metric: r.metric, level }}>
      {(width, svg) => <PlotBars svgRef={svg} width={width} bars={bars} headings={headings} target={r.target} label={r.label} />}
    </ChartCard>
    <Card title="Bảng số">
      {r.unit === "Percent" && <p className="text-footnote text-muted">Chênh lệch tính bằng điểm phần trăm</p>}
      <div className="overflow-x-auto"><table className="w-full tabular-nums">
        <thead><tr className="border-b border-rule text-footnote text-muted">{["Đơn vị", rate ? "Tỷ lệ" : "Số", r.against].map((h, i) => <th key={h} className={`px-2 py-2 font-semibold ${i ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
        <tbody>{[...all, r.total].map(x => <tr key={x === r.total ? "total" : x.name} className={`border-b border-divider align-top ${x === r.total ? "font-bold" : ""}`}>
          <th scope="row" className={`px-2 py-2 text-left ${x === r.total ? "" : "font-normal"}`}>{x.name}
            {x === r.total && all.length > 1 && <small className="block font-normal text-muted">{x.figure.used}/{x.figure.total} đơn vị có số</small>}
            {x.figure.value === undefined && x.figure.reason && x.figure.reason !== NO_VALUE && <small className="block font-normal text-muted">{x.figure.reason}</small>}
          </th>
          <td className="px-2 py-2 text-right"><Cell figure={x.figure} flag={x.flag} tools={tools} /></td>
          <td className={`px-2 py-2 text-right ${x.delta.change === undefined ? "text-muted" : ""}`} title={x.delta.reason}>{x.delta.text}</td>
        </tr>)}</tbody>
      </table></div>
    </Card>
  </div>;
}
