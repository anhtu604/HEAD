import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { Bridge } from "../../bridge";
import { Button } from "../../ui/controls";
import { useModalFocus } from "../../ui/focus";
import { groups, ordered, ownCells, place, quarter, type Actions, type Check, type Detail, type Finding, type Group, type Pair, type PairCell, type Rule } from "../../work/tt05";
import { detailRow } from "../../work/tt05Commune";
import type { Flag } from "../../work/tt05View";
import { fold, formatNumber } from "../../work/work";

const look: Record<Group, { on: string; text: string; edge: string; say: string }> = {
  fix: { on: "bg-alarm-wash text-alarm", text: "text-alarm", edge: "border-alarm", say: "Số sai. Bấm vào từng dòng để xem ô nào sai và cách sửa." },
  review: { on: "bg-warn-wash text-warn", text: "text-warn", edge: "border-warn", say: "Số bất thường, có thể vẫn đúng. Kiểm lại trước khi gửi báo cáo." },
  info: { on: "bg-chosen text-brand", text: "text-brand", edge: "border-brand", say: "Thường không cần sửa." },
};
const PER_UNIT = 10, UNITS = 40, CELLS = 12;
const WHOLE = "Toàn tệp";

type Row = { finding: Finding; index: number; rule: Rule; name: string };
type Request = { id: number; compareId: number | undefined };

/** Danh sách chỗ cần xem, gom theo đơn vị. <c>focus</c>: mở thẳng chỗ của dấu "Cần sửa" cạnh một số. */
export function Findings({ result, rules, focus, bridge, request }: Pick<Actions, "rules"> & { result: Check; focus: Flag | undefined; bridge: Bridge; request: Request }) {
  const rows = useMemo(() => result.findings.flatMap((finding, index): Row[] => {
    const rule = rules.get(finding.code);
    return rule?.visible ? [{ finding, index, rule, name: finding.short ?? rule.short }] : [];
  }), [result, rules]);
  const [start] = useState(() => focus && rows.find(({ finding: f }) => f.code === focus.code && f.sheet === focus.sheet && f.period === focus.period && f.unit === focus.unit));
  const [picked, setPicked] = useState<Group | undefined>(start?.rule.group);
  const [query, setQuery] = useState(start?.finding.unit ?? "");
  const [open, setOpen] = useState<number | undefined>(start?.index);
  const [full, setFull] = useState<ReadonlySet<string>>(new Set());
  const [limit, setLimit] = useState(UNITS);
  const count = (g: Group) => rows.filter(r => r.rule.group === g).length;
  const group = picked ?? ordered.find(count) ?? "fix";
  const units = useMemo(() => {
    const found = new Map<string, Row[]>(), q = fold(query.trim());
    for (const r of rows) {
      const unit = r.finding.unit || WHOLE;
      if (r.rule.group !== group || !fold(`${unit} ${place(r.finding)} ${r.name}`).includes(q)) continue;
      if (!found.has(unit)) found.set(unit, []);
      found.get(unit)!.push(r);
    }
    return [...found];
  }, [rows, group, query]);
  const flat = units.flatMap(([, list]) => list);
  const at = flat.findIndex(r => r.index === open);

  if (!rows.length) return <p>{result.findings.length ? "Mọi chỗ cần xem đều thuộc quy tắc đang tắt." : "Các phép đã kiểm không thấy chỗ nào cần xem."}</p>;
  return <>
    <div className="flex flex-wrap items-center justify-between gap-2.5">
      <div role="group" aria-label="Nhóm" className="flex flex-wrap gap-2">
        {ordered.map(g => <button key={g} type="button" aria-pressed={g === group} onClick={() => { setPicked(g); setLimit(UNITS); }}
          className={`press min-h-10 cursor-pointer rounded-pill px-4 text-callout font-semibold ${g === group ? `${look[g].on} shadow-[inset_0_0_0_2px_currentColor]` : "bg-surface-2 text-muted"}`}>
          {groups[g]} <span className="tabular-nums">{formatNumber(count(g))}</span>
        </button>)}
      </div>
      <input type="search" aria-label="Tìm đơn vị, bảng hoặc quý" placeholder="Tìm đơn vị, bảng hoặc quý" value={query} onChange={e => { setQuery(e.target.value); setLimit(UNITS); }}
        className="min-h-10 w-[270px] max-w-full rounded-pill border border-edge bg-surface px-4 text-body text-ink placeholder:text-muted" />
    </div>
    <p className="font-semibold text-muted">{look[group].say}</p>
    <p role="status" className="sr-only">{groups[group]}: {flat.length} chỗ</p>
    {!flat.length && <p>Không có dòng phù hợp.</p>}
    {units.slice(0, limit).map(([unit, list]) => <section key={unit} className="flex flex-col gap-1.5">
      <h3 className="text-callout font-semibold [overflow-wrap:anywhere]">{unit} <span className="ml-1 text-footnote text-muted">{formatNumber(list.length)} chỗ</span></h3>
      {(full.has(unit) ? list : list.slice(0, PER_UNIT)).map(r => <Line key={r.index} row={r} onOpen={() => setOpen(r.index)} />)}
      {list.length > PER_UNIT && !full.has(unit) && <div><Button kind="link" aria-label={`Xem thêm ${list.length - PER_UNIT} chỗ của ${unit}`} onClick={() => setFull(new Set([...full, unit]))}>Xem thêm {formatNumber(list.length - PER_UNIT)} chỗ</Button></div>}
    </section>)}
    {units.length > limit && <div><Button onClick={() => setLimit(limit + UNITS)}>Xem thêm đơn vị ({formatNumber(units.length - limit)})</Button></div>}
    {at >= 0 && <Panel row={flat[at]!} at={at} total={flat.length} bridge={bridge} request={request} onMove={step => setOpen(flat[at + step]!.index)} onClose={() => setOpen(undefined)} />}
  </>;
}

function Line({ row: { finding: f, rule, name }, onOpen }: { row: Row; onOpen: () => void }) {
  const vs = f.vs;
  return <button type="button" onClick={onOpen}
    className="flex w-full cursor-pointer flex-wrap items-center gap-x-3.5 gap-y-1 rounded-[12px] border border-divider px-4 py-3 text-left hover:border-brand hover:bg-surface-2 min-[820px]:flex-nowrap">
    <span className="min-w-0 flex-[1_1_240px]">
      <b className="block text-callout font-semibold">{name}</b>
      <span className="text-footnote font-semibold text-muted">{place(f)}</span>
    </span>
    {vs && <span className={`max-w-full text-headline font-bold tabular-nums ${look[rule.group].text}`}>{vs.count > 1 ? `${formatNumber(vs.count)} ô` : [vs.left, vs.op, vs.right].filter(Boolean).join(" ")}</span>}
    <span aria-hidden className="hidden font-semibold whitespace-nowrap text-brand min-[820px]:inline">Xem ›</span>
  </button>;
}

function Panel({ row, at, total, bridge, request, onMove, onClose }: { row: Row; at: number; total: number; bridge: Bridge; request: Request; onMove: (step: number) => void; onClose: () => void }) {
  const title = useId();
  const panel = useRef<HTMLElement>(null);
  useModalFocus(panel);
  const { finding: f, name } = row;
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
  return <div className="fixed inset-0 z-40" onKeyDown={onKey}>
    <div aria-hidden className="fade-in absolute inset-0 bg-scrim/30" onMouseDown={onClose} />
    <aside ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={title}
      className="sheet-in absolute inset-y-0 right-0 flex w-[min(560px,96vw)] flex-col bg-surface shadow-[-24px_0_60px_-20px_rgba(0,30,60,0.4)] outline-none">
      <div key={row.index} className="flex min-h-0 flex-1 flex-col gap-[18px] overflow-y-auto px-5 py-5 min-[820px]:px-7">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id={title} className="text-title2 leading-tight font-semibold">{name}</h2>
            <p className="mt-1 font-semibold [overflow-wrap:anywhere] text-muted">{f.unit || WHOLE}<br />{place(f)}</p>
          </div>
          <Button kind="link" onClick={onClose}>Đóng</Button>
        </div>
        <Facts row={row} bridge={bridge} request={request} />
      </div>
      <div className="flex items-center justify-between border-t border-divider px-5 py-3 min-[820px]:px-7">
        <Button disabled={at === 0} onClick={() => onMove(-1)}>Trước</Button>
        <span role="status" className="font-semibold text-muted">{formatNumber(at + 1)} trong {formatNumber(total)}</span>
        <Button kind="compact" disabled={at === total - 1} onClick={() => onMove(1)}>Tiếp theo</Button>
      </div>
    </aside>
  </div>;
}

/** Hai số, các ô thành phần và ba bước. Đọc từ C# khi mở vì danh sách không kèm các ô. */
function Facts({ row: { finding: f, index, rule }, bridge, request: { id, compareId } }: { row: Row; bridge: Bridge; request: Request }) {
  const none = !f.vs?.op;
  const [detail, setDetail] = useState<Detail | undefined>(none ? { total: 0, pairs: [] } : undefined);
  const [failed, setFailed] = useState("");
  const [from, setFrom] = useState(0);
  useEffect(() => {
    if (none) return;
    let live = true;
    bridge.call<Detail>("tt05.finding", { id, compareId, index, code: f.code, from }, { wait: "unbounded" })
      .then(r => { if (live) { setFailed(""); setDetail(d => ({ total: r.total, pairs: from ? [...d!.pairs, ...r.pairs] : r.pairs })); } })
      .catch(e => { if (live) setFailed(e instanceof Error && e.message ? e.message : "Không đọc được các ô."); });
    return () => { live = false; };
  }, [bridge, id, compareId, index, f.code, from, none]);
  const commune = f.code === "XA-01" || f.code === "XA-02";
  const pairs = detail?.pairs ?? [], left = (detail?.total ?? 0) - pairs.length;
  return <>
    {failed && <p role="alert" className="text-alarm">{failed}</p>}
    {!detail && !failed && <p role="status">Đang đọc các ô…</p>}
    {commune ? <CommuneDetails finding={f} /> : pairs.length > 0 ? <div className="flex flex-col gap-4">
      {pairs.map((p, i) => <PairView key={i} pair={p} group={rule.group} finding={f} must={p.must !== pairs[i - 1]?.must} />)}
      {left > 0 && <div><Button kind="link" onClick={() => setFrom(pairs.length)}>Xem thêm {formatNumber(Math.min(10, left))} ô trong {formatNumber(left)} ô còn lại</Button></div>}
    </div> : none && <div className="flex flex-col gap-1.5">
      <p className="font-semibold">{rule.must}</p>
      {f.details.map((d, i) => {
        const at = /^([A-Z]+\d+) · (.*)$/.exec(d);
        return <p key={i}>{at ? <><Chip>Ô {at[1]}</Chip> {at[2]}</> : d}</p>;
      })}
    </div>}
    {rule.unless && <p className="rounded-[12px] bg-warn-wash px-3.5 py-2.5"><b>Không cần sửa nếu</b> {rule.unless}</p>}
    {(detail || failed) && <Steps finding={f} rule={rule} pairs={pairs} />}
  </>;
}

const lower = (period: string) => quarter(period).replace(/^Q/, "q");
const Chip = ({ children }: { children: React.ReactNode }) => <span className="inline-block rounded-tile bg-chosen px-2 py-px text-footnote font-semibold text-ink">{children}</span>;

/** "Ô H281", thêm bảng, quý, tệp khi khác nơi của phát hiện. <c>name</c>: tên đã ghi quý thì không ghi lại. */
const where = (c: PairCell, f: Finding, name = "") =>
  ["Ô " + c.cell, c.sheet !== f.sheet && c.sheet, c.period !== f.period && !name.endsWith(lower(c.period)) && lower(c.period), c.file && "tệp " + c.file].filter(Boolean).join(", ");

function PairView({ pair: p, group, finding, must }: { pair: Pair; group: Group; finding: Finding; must: boolean }) {
  // Tỷ lệ so với mức theo dõi: hai ô của tỷ lệ nằm ở bảng bên dưới, mức theo dõi không có ô.
  const box = (value: string, name: string, cells: PairCell[], main: boolean) =>
    <div className={`flex min-w-0 flex-col items-center gap-1.5 rounded-[14px] border-2 p-3 text-center ${main ? look[group].edge : "border-edge"}`}>
      <strong className={`max-w-full text-[32px] leading-tight font-bold [overflow-wrap:anywhere] tabular-nums ${main ? look[group].text : ""}`}>{value}</strong>
      <span className="text-footnote font-semibold">{name}</span>
      {cells.length === 1 && !p.percent && <Chip>{where(cells[0]!, finding, name)}</Chip>}
    </div>;
  const sides = p.percent ? [[...p.leftCells, ...p.rightCells]] : [p.leftCells, p.rightCells].filter(c => c.length > 1);
  return <div>
    <div className="grid grid-cols-[1fr_34px_1fr] items-stretch">
      {box(p.left, p.leftName, p.leftCells, true)}
      <span className={`self-center text-center text-[24px] font-bold ${look[group].text}`}>{p.op}</span>
      {box(p.right, p.rightName, p.rightCells, false)}
    </div>
    <p className="mt-2.5 font-semibold">{p.say}{must && " " + p.must}</p>
    {p.source && <p className="text-footnote text-muted">{p.source}</p>}
    {sides.map((cells, i) => <Parts key={i} cells={cells} finding={finding} />)}
  </div>;
}

function Parts({ cells, finding }: { cells: PairCell[]; finding: Finding }) {
  const [all, setAll] = useState(false);
  // Cộng nhiều đơn vị thì các ô cùng một tên: ghi tên đơn vị để phân biệt.
  const byUnit = new Set(cells.map(c => c.name)).size === 1 && new Set(cells.map(c => c.unit)).size > 1;
  return <>
    <table className="mt-2 w-full border-collapse"><tbody>
      {(all ? cells : cells.slice(0, CELLS)).map((c, i) => <tr key={i} className="border-t border-divider">
        <td className="py-1.5 pr-2">{c.minus && <b>Trừ </b>}{byUnit ? c.unit : c.name}</td>
        <td className="py-1.5 pr-2"><Chip>{where(c, finding)}</Chip></td>
        <td className="py-1.5 text-right font-semibold tabular-nums">{c.value}</td>
      </tr>)}
    </tbody></table>
    {cells.length > CELLS && !all && <Button kind="link" onClick={() => setAll(true)}>Xem đủ {formatNumber(cells.length)} ô</Button>}
  </>;
}

function Steps({ finding: f, rule, pairs }: { finding: Finding; rule: Rule; pairs: Pair[] }) {
  const sheets = ownCells(f, pairs);
  const total = sheets.reduce((n, [, cells]) => n + cells.length, 0);
  let room = 4;
  const shown = sheets.map(([sheet, cells]) => { const some = cells.slice(0, room); room -= some.length; return [sheet, some] as const; }).filter(([, cells]) => cells.length);
  const fix = rule.group === "fix";
  return <div>
    <h3 className="mb-1.5 text-callout font-semibold">{fix ? "Cách sửa" : "Cần làm"}</h3>
    <ol className="flex list-decimal flex-col gap-1.5 pl-[22px]">
      <li>Mở tệp Excel, {shown.length ? shown.map(([sheet, cells], i) => <span key={sheet}>{i > 0 && "; "}sang <b>{sheet}</b>, tìm ô {cells.map((c, j) => <span key={c}>{j > 0 && ", "}<b>{c}</b></span>)}</span>)
        : f.sheet === "*" ? "xem các bảng của đơn vị này" : <>xem <b>{f.sheet}</b></>}{total > 4 && " và các ô còn lại trong bảng trên"}.</li>
      <li>{rule.step}</li>
      <li>{fix ? "Sửa" : "Nếu sai, sửa"} trên hệ thống báo cáo, xuất lại tệp rồi nạp vào HEAD.</li>
    </ol>
  </div>;
}

/** Chi tiết XA-01, XA-02: cột tổng xếp thành bảng, ô ghi riêng nam, nữ thu gọn. */
function CommuneDetails({ finding }: { finding: Finding }) {
  const rows = finding.details.map(detailRow);
  const main = rows.filter(r => !r.split), split = rows.filter(r => r.split);
  const compare = finding.code === "XA-01";
  const head = compare ? ["Số nào", "Ô", "Xã", "Các đơn vị", "Chênh"] : ["Số nào", "Ô", "Dòng thứ hai ghi"];
  const table = (list: typeof rows) => <div className="overflow-x-auto"><table className="w-full tabular-nums">
    <thead><tr className="text-footnote text-muted">{head.map((h, i) => <th key={h} className={`py-1 pr-3 font-semibold ${i === 2 || i === 4 ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
    <tbody>{list.map((r, i) => <tr key={i} className="border-t border-divider align-top">
      {r.own === undefined ? <td colSpan={head.length} className="py-1.5">{[r.cell, r.name, r.text].filter(Boolean).join(" · ")}</td> : <>
        <td className="py-1.5 pr-3">{r.name}</td><td className="py-1.5 pr-3 text-muted">{r.cell}</td>
        <td className={`py-1.5 pr-3 text-right font-semibold ${compare ? "" : "text-warn"}`}>{r.own}</td>
        {compare && <><td className="min-w-60 py-1.5 pr-3"><b>{r.units}</b> <span className="text-muted">({r.each})</span></td>
          <td className="py-1.5 pr-3 text-right font-semibold whitespace-nowrap text-warn">{r.gap ?? <span className="font-normal text-muted">Không tính</span>}</td></>}
      </>}
    </tr>)}</tbody>
  </table></div>;
  return <>
    {table(main.length > 0 ? main : split)}
    {main.length > 0 && split.length > 0 && <details><summary className="cursor-pointer text-footnote font-semibold text-brand">Xem thêm {split.length} ô ghi riêng nam, nữ</summary>{table(split)}</details>}
    <p>{compare ? "HEAD dùng số của dòng xã." : "HEAD chưa dùng số này, không cộng vào xã và không cộng vào các đơn vị."}</p>
  </>;
}
