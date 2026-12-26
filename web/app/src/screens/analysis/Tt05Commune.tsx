// Màn Thông tư 05 của tuyến xã (G10b): Tổng quan, Theo đơn vị, Kiểm tra số liệu. Mọi số và câu so sánh lấy từ tt05.commune.
import { useEffect, useState, type ReactNode } from "react";
import type { Bridge } from "../../bridge";
import { Button, Card, Segmented } from "../../ui/controls";
import { count, type Added, type Cell, type CommuneOverview, type CommuneView, type UnitLine } from "../../work/tt05Commune";
import type { Chart } from "../../work/tt05View";
import { savedMessage, type ExportResult } from "../../work/reports";
import { formatNumber, type DataList } from "../../work/work";
import { PlotBars, PlotXY, useWidth } from "./Tt05Charts";
import { Tt05Check } from "./Tt05Check";

type Props = { bridge: Bridge; data: DataList; onDataChanged: () => void; onSources: () => void };
type Tab = "overview" | "units" | "check";
const note = "text-footnote text-muted";
const box = "flex min-w-0 flex-col gap-1.5 rounded-card bg-surface px-4 py-4 shadow-[inset_0_0_0_1px_var(--color-divider)]";

export function Tt05Commune({ bridge, data, onDataChanged, onSources }: Props) {
  const [tab, setTab] = useState<Tab>("overview");
  const [period, setPeriod] = useState<string>();
  const [view, setView] = useState<CommuneView>();
  const [failed, setFailed] = useState("");
  const [review, setReview] = useState(0);
  const stamp = data.datasets.filter(d => d.active && d.kind === "tt05").map(d => d.id).sort().join();
  useEffect(() => {
    let live = true;
    bridge.call<CommuneView>("tt05.commune", period ? { period } : {}, { wait: "unbounded" })
      .then(r => { if (live) { setView(r); setFailed(""); } })
      .catch(e => { if (live) setFailed(e instanceof Error && e.message ? e.message : "Không đọc được số liệu."); });
    return () => { live = false; };
  }, [bridge, stamp, period]);
  useEffect(() => {
    let live = true;
    // Chỉ để ghi số chỗ cần xem lại ở tên tab; đọc lại khi rời tab kiểm tra vì người dùng có thể vừa tắt quy tắc.
    if (tab !== "check") bridge.call<CommuneOverview>("tt05.overview", {}, { wait: "unbounded" }).then(r => { if (live) setReview(r.review); }).catch(() => {});
    return () => { live = false; };
  }, [bridge, stamp, tab]);

  const tabs: [Tab, string][] = [["overview", "Tổng quan"], ["units", "Theo đơn vị"], ["check", review ? `Kiểm tra số liệu · ${formatNumber(review)}` : "Kiểm tra số liệu"]];
  return <div className="flex flex-col gap-4 text-body">
    <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Thông tư 05">
      {tabs.map(([id, name]) => <Button key={id} role="tab" aria-selected={tab === id} kind={tab === id ? "compact" : "secondary"} onClick={() => setTab(id)}>{name}</Button>)}
    </div>
    {tab === "check" ? <Tt05Check tier="XA" bridge={bridge} data={data} onDataChanged={onDataChanged} onSources={onSources} /> : <>
      {failed && <p role="alert" className="text-alarm">{failed}</p>}
      {!view && !failed && <p role="status">Đang đọc số liệu…</p>}
      {view && <>
        <Pick view={view} onPick={setPeriod} />
        {!view.open && <SaveWord key={view.period} bridge={bridge} period={view.period} label={view.label} />}
        {view.open ? <Card title={`${view.label}: chưa chọn tệp để dùng`} aside={<Button kind="compact" onClick={onSources}>Chọn tệp</Button>}>
          <p>Các tệp đã nạp ghi khác số ở quý này. Chọn tệp để dùng ở Nguồn dữ liệu, HEAD không tự chọn thay.</p>
        </Card> : tab === "overview" ? <Overview view={view} onUnits={() => setTab("units")} /> : <Units view={view} />}
        {!view.open && <p className={note}>Nguồn: Thông tư 05, tệp {view.files.join(", ")}. HEAD dùng số ở dòng tên xã.</p>}
      </>}
    </>}
  </div>;
}

function Pick({ view, onPick }: { view: CommuneView; onPick: (period: string) => void }) {
  const now = view.periods.find(p => p.id === view.period)!;
  const years = [...new Set(view.periods.map(p => p.year))].sort((a, b) => b - a);
  const inYear = (year: number) => view.periods.filter(p => p.year === year);
  return <div className="flex flex-wrap items-end gap-3">
    <label className="flex flex-col gap-1 text-footnote text-muted">Năm
      <select className="min-h-10 w-28 rounded-ctl border border-edge bg-surface px-3 text-body text-ink" value={now.year} onChange={e => onPick(inYear(Number(e.target.value)).at(-1)!.id)}>
        {years.map(y => <option key={y}>{y}</option>)}
      </select></label>
    <div className="flex flex-col gap-1 text-footnote text-muted">Quý
      <Segmented label="Quý" value={view.period} onChange={onPick} options={inYear(now.year).map(p => ({ value: p.id, label: `Quý ${p.quarter}` }))} /></div>
    <p className="ml-auto self-center text-muted">{view.commune} · {view.label}{view.summary && ` · ${view.summary}`}</p>
  </div>;
}

function SaveWord({ bridge, period, label }: { bridge: Bridge; period: string; label: string }) {
  const [busy, setBusy] = useState(false);
  const [told, setTold] = useState<{ text: string | null; error?: string }>({ text: null });
  const save = async () => {
    setBusy(true);
    setTold({ text: null });
    try {
      setTold({ text: savedMessage(await bridge.call<ExportResult>("tt05.exportCommune", { period }, { wait: "unbounded" })) });
    } catch (e) {
      setTold({ text: null, error: e instanceof Error && e.message ? e.message : "Không xuất được tệp Word." });
    } finally {
      setBusy(false);
    }
  };
  return <div className="flex flex-wrap items-center gap-3">
    <Button kind="secondary" disabled={busy} onClick={() => void save()}>{busy ? "Đang xuất…" : `Xuất Word ${label}`}</Button>
    {told.text && <p role="status">{told.text}</p>}
    {told.error && <p role="alert" className="text-alarm">{told.error}</p>}
  </div>;
}

function FlagButton({ text, onClick }: { text: string; onClick: () => void }) {
  return text ? <button type="button" className="cursor-pointer self-start rounded-pill bg-warn-wash px-2 py-0.5 font-semibold text-warn" title="Xem theo đơn vị" onClick={onClick}>{text}</button> : null;
}

function Overview({ view, onUnits }: { view: CommuneView; onUnits: () => void }) {
  const few = view.missingCards.length > 1;
  const media = view.cards.filter(c => c.id === "media");
  const card = (c: CommuneView["cards"][number]) => <section key={c.id} className={box}>
    <h3 className="font-semibold text-muted">{c.title}</h3>
    <p className="tabular-nums">{c.value === undefined ? <b className="text-title2">Chưa có số</b> : <><b className="text-[28px] leading-9">{formatNumber(c.value)}</b> <span className="text-muted">{c.unit}</span></>}</p>
    {c.more && <p>{c.more}</p>}
    <p className={note}>{c.how}</p>
    <div className="mt-auto flex flex-col gap-1.5 border-t border-divider pt-2 text-footnote"><span className="font-semibold">{c.text}</span><FlagButton text={c.flag} onClick={onUnits} /></div>
  </section>;
  return <>
    <div className="grid grid-cols-[repeat(auto-fit,minmax(230px,1fr))] gap-3">
      {view.cards.filter(c => c.id !== "media").map(card)}
      {view.harm && <HarmCard view={view} harm={view.harm} onUnits={onUnits} />}
      {media.map(card)}
    </div>
    {view.missingCards.length > 0 && <section className={box}>
      <p>Chưa có số về {view.missingCards.map((m, i) => <span key={m}>{i > 0 && (i === view.missingCards.length - 1 ? " và " : ", ")}<b>{m[0]!.toLowerCase() + m.slice(1)}</b></span>)}.</p>
      {few && <p className="text-muted">Nếu xã có làm các hoạt động này, nhập số trên HIV INFO, xuất lại tệp rồi nạp vào HEAD. Nếu không có hoạt động thì không phải làm gì.</p>}
    </section>}
    {(view.trend.length > 0 || view.groups) && <div className="grid gap-4 lg:grid-cols-2">
      {view.trend.length > 0 && <Trend view={view} />}
      {view.groups && <Groups view={view} groups={view.groups} />}
    </div>}
    {view.harm && !view.harm.zero && <HarmTable view={view} harm={view.harm} />}
    {view.other.length > 0 && <section className={box}><p>Có số khác 0 ở <b>{view.other.join("; ")}</b>. HEAD chưa có thẻ riêng cho các bảng này, nhưng vẫn kiểm ở Kiểm tra số liệu.</p></section>}
    <TableStates view={view} />
  </>;
}

type HarmData = NonNullable<CommuneView["harm"]>;

function HarmCard({ view, harm, onUnits }: { view: CommuneView; harm: HarmData; onUnits: () => void }) {
  const quarter = view.periods.find(p => p.id === view.period)!.quarter;
  const reasons = [...new Set(harm.items.map(i => i.added.reason))];
  const together = reasons.length === 1 && reasons[0];
  return <section className={box}>
    <h3 className="font-semibold text-muted">Can thiệp giảm hại</h3>
    {harm.zero ? <>
      <p className="text-title2 font-bold">Xã ghi 0 người</p>
      <p className={note}>Từ đầu năm đến hết Quý {quarter}, cả ba loại bơm kim tiêm, bao cao su và chất bôi trơn đều ghi 0.</p>
      <div className="mt-auto text-footnote"><FlagButton text={harm.flag} onClick={onUnits} /></div>
    </> : <>
      <dl className="flex flex-col gap-0.5 tabular-nums">{harm.items.map(i => <div key={i.name} className="flex items-baseline justify-between gap-2"><dt>{i.name}</dt>
        <dd>{i.value === undefined ? <span className="text-muted">Chưa có số</span> : <><b className="text-title2">{formatNumber(i.value)}</b> <span className="text-muted">người</span></>}</dd></div>)}</dl>
      <p className={note}>Tính từ đầu năm đến hết Quý {quarter}. Một người có thể nhận nhiều loại nên không cộng ba số.</p>
      <div className="mt-auto flex flex-col gap-1 border-t border-divider pt-2 text-footnote">
        <b>Người mới trong Quý {quarter}</b>
        {together ? <p>{together}</p> : <ul>{harm.items.map(i => <li key={i.name}>{i.name}: <AddedText added={i.added} unit /></li>)}</ul>}
        <p className="text-muted">Người lần đầu nhận trong năm. Người đã nhận ở quý trước không tính lại.</p>
        <FlagButton text={harm.flag} onClick={onUnits} />
      </div>
    </>}
  </section>;
}

function AddedText({ added, unit }: { added: Added; unit?: boolean }) {
  return added.value !== undefined ? <><b>{formatNumber(added.value)}</b>{unit && " người"}</> : <span className={added.wrong ? "font-semibold text-warn" : ""}>{added.reason}</span>;
}

function HarmTable({ view, harm }: { view: CommuneView; harm: HarmData }) {
  const quarter = view.periods.find(p => p.id === view.period)!.quarter;
  const rows = [...harm.groups.map(g => ({ ...g, total: false })), { name: "Tất cả các nhóm", items: harm.items, total: true }];
  // Cùng một lý do cho cả bảng thì ghi một lần ở dưới, không lặp ở từng ô.
  const reasons = [...new Set(rows.flatMap(r => r.items).map(i => i.added.reason).filter(Boolean))];
  const shared = rows.flatMap(r => r.items).every(i => i.added.reason && !i.added.wrong) && reasons.length === 1 ? reasons[0] : "";
  return <Card title="Can thiệp giảm hại theo nhóm">
    <p className={`${note} -mt-2`}>Số người, tính từ đầu năm đến hết {view.label}. {shared ? `Người mới trong Quý ${quarter}: ${shared[0]!.toLowerCase() + shared.slice(1)}.` : `Dòng nhỏ là người mới trong Quý ${quarter}, tức người lần đầu nhận trong năm.`}</p>
    <div className="overflow-x-auto"><table className="w-full tabular-nums">
      <thead><tr className="border-b border-rule text-footnote text-muted"><th className="px-2 py-2 text-left font-semibold">Nhóm</th>{harm.items.map(i => <th key={i.name} className="px-2 py-2 text-right font-semibold">{i.name}</th>)}</tr></thead>
      <tbody>{rows.map(r => <tr key={r.name} className="border-b border-divider align-top"><th className={`px-2 py-2 text-left ${r.total ? "font-bold" : "font-normal"}`}>{r.name}</th>
        {r.items.map(i => <td key={i.name} className="px-2 py-2 text-right"><span className={r.total ? "font-bold" : ""}>{i.value === undefined ? <span className="font-normal text-muted">Chưa có số</span> : formatNumber(i.value)}</span>
          {!shared && i.value !== undefined && (i.value !== 0 || i.added.wrong) && <span className="block text-footnote text-muted">{i.added.value !== undefined && "mới "}<AddedText added={i.added} /></span>}</td>)}</tr>)}</tbody>
    </table></div>
    <NoneList zero={harm.zeroGroups} blank={harm.blankGroups} unit="người" />
  </Card>;
}

function NoneList({ zero, blank, unit }: { zero: string[]; blank: string[]; unit: string }) {
  return <>
    {zero.length > 0 && <p className={note}>{zero.length} nhóm ghi 0 {unit}: {zero.join("; ")}.</p>}
    {blank.length > 0 && <p className={note}>{blank.length} nhóm chưa có số: {blank.join("; ")}.</p>}
  </>;
}

function Trend({ view }: { view: CommuneView }) {
  const [ref, width] = useWidth();
  const chart: Chart = {
    id: "tests", title: "Lượt xét nghiệm HIV", sub: "", kind: "columns", unit: "Count", x: view.trend.map(p => p.label), metrics: [],
    lines: [{ label: "Tất cả", color: "a", rate: false, points: view.trend.map(p => count(p.tests, p.reason)) },
      { label: "Trong đó phụ nữ mang thai", color: "b", rate: false, points: view.trend.map(p => count(p.pregnant, p.reason)) }],
  };
  const open = view.trend.filter(p => p.tests === undefined && p.reason === "Chưa chọn tệp");
  return <Card title={chart.title}>
    <div className="flex flex-wrap gap-4 text-footnote">{chart.lines.map(l => <span key={l.label} className="inline-flex items-center gap-1.5"><i className="inline-block h-3 w-3.5 rounded-[3px]" style={{ background: `var(--color-s-${l.color})` }} />{l.label}</span>)}</div>
    <div ref={ref}><PlotXY svgRef={null} width={width} chart={chart} /></div>
    {open.length > 0 && <p className={note}>{open.map(p => p.label).join(", ")} chưa có số vì chưa chọn tệp để dùng.</p>}
    {view.trendNote && <p className={note}>{view.trendNote}</p>}
  </Card>;
}

function Groups({ view, groups }: { view: CommuneView; groups: NonNullable<CommuneView["groups"]> }) {
  const [ref, width] = useWidth();
  return <Card title="Xét nghiệm HIV theo nhóm">
    {groups.bars.length > 0 ? <>
      <p className={`${note} -mt-2`}>Số lượt trong {view.label}, theo thứ tự trong Thông tư 05</p>
      <div ref={ref}><PlotBars svgRef={null} width={width} label="Lượt xét nghiệm" bars={groups.bars.map(b => ({ name: b.name, figure: count(b.value) }))} /></div>
      <NoneList zero={groups.zero} blank={groups.blank} unit="lượt" />
    </> : <p>{groups.zero.length === 0 ? "Chưa có số theo nhóm." : `Xã ghi 0 lượt ở ${groups.blank.length ? `${groups.zero.length} nhóm, ${groups.blank.length} nhóm chưa có số` : "mọi nhóm"}.`}</p>}
  </Card>;
}

/** Bảng ghi toàn 0 và bảng để trống là hai việc khác nhau, nên thu gọn thành hai dòng riêng. */
function TableStates({ view }: { view: CommuneView }) {
  const list = (state: string) => view.tables.filter(t => t.state === state);
  const zero = list("zero"), blank = list("blank");
  return <>
    {zero.length > 0 && <Folded title={`${zero.length} bảng ghi 0 trong ${view.label}`} tables={zero}>
      <p>Xã đã nhập và mọi ô có số đều là 0, nghĩa là không có hoạt động. Không phải làm gì thêm nếu đúng như vậy.</p>
    </Folded>}
    {blank.length > 0 && <Folded title={`${blank.length} bảng chưa có số trong ${view.label}`} tables={blank}>
      <p>Tệp để trống các bảng này. Trống khác với số 0. Nếu xã có làm thì nhập số trên HIV INFO rồi xuất lại tệp.</p>
    </Folded>}
    <p className={note}>Tệp của xã không có bảng Chẩn đoán sớm ở trẻ dưới 18 tháng.</p>
  </>;
}

function Folded({ title, tables, children }: { title: string; tables: CommuneView["tables"]; children: ReactNode }) {
  return <details className="rounded-card bg-surface px-6 py-4 shadow-[inset_0_0_0_1px_var(--color-divider)]">
    <summary className="cursor-pointer font-semibold text-brand">{title}</summary>
    <div className="mt-3 flex flex-col gap-2">{children}
      <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2">{tables.map(t => <li key={t.sheet}><b>{t.sheet}</b> · {t.name}</li>)}</ul></div>
  </details>;
}

const CELL = { blank: "Chưa có số", norow: "Không có dòng", text: "Ô ghi chữ" };
const Show = ({ cell }: { cell: Cell }) => cell.state === "value" ? <>{formatNumber(cell.value!)}</> : <span className="font-normal text-muted">{CELL[cell.state]}</span>;

function Units({ view }: { view: CommuneView }) {
  const [only, setOnly] = useState(false);
  if (view.units.length === 0) return <>
    <Card title="Không xem được theo đơn vị"><p>Tệp đang dùng cho {view.label} chỉ có số của xã, không có dòng của trạm y tế, bệnh viện. Muốn xem theo đơn vị, xuất tệp có thêm các đơn vị rồi nạp vào HEAD.</p></Card>
    <Second view={view} /></>;
  const parts = view.parts.map(p => ({ ...p, lines: only ? p.lines.filter(l => l.kind === "diff") : p.lines })).filter(p => !only || p.lines.length > 0);
  const cols = view.units.length + 4;
  const missing = view.parts.some(p => p.lines.some(l => l.units.some(u => u.state === "norow")));
  return <>
    <p className="rounded-ctl bg-surface-2 px-4 py-3">HEAD dùng số ở cột <b>Xã</b>. Số của từng đơn vị để đối chiếu, không cộng thêm vào số của xã. Đơn vị xếp theo thứ tự trong tệp.</p>
    <Card title="Số của xã và từng đơn vị" aside={<label className="flex cursor-pointer items-center gap-2"><input type="checkbox" className="size-4 cursor-pointer accent-[var(--color-brand)]" checked={only} onChange={e => setOnly(e.target.checked)} />Chỉ hiện chỗ khác nhau</label>}>
      {parts.length === 0 ? <p>Không có chỗ khác nhau trong {view.label}.</p> : <div className="overflow-x-auto"><table className="w-full tabular-nums">
        <thead><tr className="border-b border-rule align-bottom text-footnote text-muted"><td />
          <th className="bg-surface-2 px-2 py-2 text-right font-semibold text-ink">Xã</th>
          {view.units.map(u => <th key={u} className="px-2 py-2 text-right font-semibold">{u}</th>)}
          <th className="px-2 py-2 text-right font-semibold">Cộng các đơn vị</th><th className="py-2 pl-5 text-left font-semibold">So xã với các đơn vị</th></tr></thead>
        {parts.map(p => <tbody key={p.title}>
          <tr><th colSpan={cols} className="px-2 pt-4 pb-1 text-left text-brand">{p.title} <span className="text-footnote font-normal text-muted">· {p.note}</span></th></tr>
          {p.quiet ? <tr className="border-b border-divider"><td colSpan={cols} className="px-2 py-2">{p.quiet}</td></tr> : p.lines.map(l => <Row key={l.name} line={l} />)}
        </tbody>)}
      </table></div>}
      {missing && <p className={note}>Không có dòng: tệp không có dòng của đơn vị đó ở bảng này.</p>}
      <p className={note}>Nhóm mà xã và mọi đơn vị cùng ghi 0 hoặc để trống thì không hiện.</p>
    </Card>
    <Second view={view} />
  </>;
}

function Row({ line }: { line: UnitLine }) {
  return <tr className="border-b border-divider">
    <th className={`py-2 text-left ${line.sub ? "pl-6 font-normal" : "pl-2 font-semibold"}`}>{line.name}</th>
    <td className="bg-surface-2 px-2 text-right font-bold"><Show cell={line.own} /></td>
    {line.units.map((u, i) => <td key={i} className="px-2 text-right"><Show cell={u} /></td>)}
    <td className="px-2 text-right">{line.sum === undefined ? <span className="text-muted">Chưa có số</span> : formatNumber(line.sum)}</td>
    <td className={`py-2 pl-5 ${line.kind === "same" ? "text-ok" : line.kind === "diff" ? "font-semibold text-warn" : "text-muted"}`}>{line.text}</td>
  </tr>;
}

function Second({ view }: { view: CommuneView }) {
  if (view.second.length === 0) return null;
  return <Card title="Dòng thứ hai trùng tên xã">
    <p>Trong tệp, {view.label} có thêm một dòng cũng ghi <b>{view.commune}</b>. HEAD chưa rõ dòng này là số của nơi nào nên <b>chưa dùng số này</b>, không cộng vào xã và không cộng vào các đơn vị.</p>
    {view.second.map((s, i) => <div key={i} className="overflow-x-auto">{s.lines.length === 0 ? <p>{s.sheet}, {s.name}: {formatNumber(s.cells)} ô có số.</p> : <table className="w-full max-w-[720px] tabular-nums">
      <thead><tr className="border-b border-rule text-footnote text-muted"><th className="px-2 py-2 text-left font-semibold">{s.sheet}, {s.name}</th><th className="px-2 text-right font-semibold">Dòng thứ hai</th><th className="px-2 text-right font-semibold">Dòng đầu, HEAD đang dùng</th></tr></thead>
      <tbody>{s.lines.map(l => <tr key={l.name} className="border-b border-divider"><th className="px-2 py-2 text-left font-normal">{l.name}</th><td className="px-2 text-right font-semibold text-warn">{formatNumber(l.second!)}</td><td className="px-2 text-right">{l.own === undefined ? <span className="text-muted">Chưa có số</span> : formatNumber(l.own)}</td></tr>)}</tbody>
    </table>}</div>)}
    <p className={note}>Hỏi đơn vị quản lý HIV INFO trước khi sửa số của xã.</p>
  </Card>;
}
