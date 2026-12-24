import { SourceGate } from "../../shell/SourceGate";
import { available, missingLabel } from "../../work/sourceAccess";
import type { TierId } from "../../work/work";
import { useEffect, useState } from "react";
import type { Bridge } from "../../bridge";
import { Button, Card } from "../../ui/controls";
import { NavIcon } from "../../ui/icons";
import { CommuneQuestions } from "../../work/CommuneQuestions";
import { detailRow } from "../../work/tt05Commune";
import { ImportFeedback } from "../../work/ImportFeedback";
import { useImport } from "../../work/useWork";
import { fold, formatNumber, type DataList } from "../../work/work";
import { groups, ordered, type Actions, type Guide, type Rule, type Check, type Group, type Finding, type Change } from "../../work/tt05";
import type { AnnualFile, Flag } from "../../work/tt05View";
import { SourcePanel } from "./Tt05Sources";
import { ExportStatus, useExport } from "./ExportCard";

const field = "min-w-0 rounded-ctl border border-edge bg-surface px-3 py-2 text-body text-ink";
const tone = { fix: "bg-alarm-wash text-alarm", review: "bg-warn-wash text-warn", info: "bg-surface-2 text-brand" };
const pageSize = 100;
/** <c>focus</c>: mở từ dấu "Cần sửa" cạnh một số. */
type Props = { tier: TierId; bridge: Bridge; data: DataList; onDataChanged: () => void; onSources: () => void; focus?: Flag | undefined; file?: number | undefined };

/** Tab Kiểm tra số liệu: kết quả kiểm tra, đối chiếu nguồn, giải thích quy tắc. */
export function Tt05Check({ tier, bridge, data, onDataChanged, onSources, focus, file }: Props) {
  const [rules, setRules] = useState<Guide>(new Map());
  const [ruleError, setRuleError] = useState("");
  useEffect(() => {
    let live = true;
    bridge.call<Rule[]>("tt05.rules").then(items => {
      if (live) setRules(new Map(items.map(item => [item.code, item])));
    }).catch(() => { if (live) setRuleError("Không tải được hướng dẫn quy tắc."); });
    return () => { live = false; };
  }, [bridge]);
  const commune = tier === "XA";
  const [tab, setTab] = useState("check");
  const guide = tab === "guide";
  const have = available(data, tier);
  const needCompare = missingLabel("compare", tier, have);
  const [target, setTarget] = useState("");
  const [saving, setSaving] = useState(false);
  const update = async (change: Change) => {
    setSaving(true);
    setRuleError("");
    try {
      const items = await bridge.call<Rule[]>("tt05.setVisibility", change);
      setRules(new Map(items.map(item => [item.code, item])));
    } catch { setRuleError("Chưa lưu được lựa chọn. Vui lòng thử lại."); }
    finally { setSaving(false); }
  };
  const open = (code: string) => { setTarget(code); setTab("guide"); };
  const actions = { rules, open, update, saving };
  const [selected, setSelected] = useState<number | undefined>(focus?.file ?? file);
  const [other, setOther] = useState<number>();
  const files = data.datasets.filter(d => d.active && d.kind === "tt05").sort((a, b) => b.id - a.id);
  const id = files.find(f => f.id === selected)?.id ?? files[0]?.id;
  const compareId = files.find(f => f.id === other && f.id !== id)?.id;
  const imp = useImport(bridge, "tt05", () => {
    setSelected(undefined);
    setOther(undefined);
    onDataChanged();
  });

  return <div className="flex flex-col gap-4 text-body">
    <div className="flex flex-wrap items-center gap-2">
      <Button kind={tab === "check" ? "compact" : "secondary"} aria-pressed={tab === "check"} onClick={() => setTab("check")}>Kết quả kiểm tra</Button>
      {!commune && <Button kind={tab === "sources" ? "compact" : "secondary"} aria-pressed={tab === "sources"} onClick={() => setTab("sources")}>Đối chiếu nguồn{needCompare && " · " + needCompare}</Button>}
      <Button kind={guide ? "compact" : "secondary"} aria-pressed={guide} onClick={() => open("")}><NavIcon name="book" size={16} />Giải thích quy tắc</Button>
      <span className="ml-auto text-footnote text-muted">Bộ quy tắc 0.2 · {commune ? "Bản cho tuyến xã" : "Bản thử"}</span>
    </div>
    {ruleError && <p className="text-alarm">{ruleError}</p>}
    {guide && <RuleGuide {...actions} target={target} commune={commune} />}
    <div hidden={guide}>
      <div className="flex flex-col gap-4">
        <Card title={id ? "Tệp báo cáo" : "Nạp báo cáo Thông tư 05"} aside={<>
          {id && <Button kind="link" disabled={imp.busy} onClick={onSources}>Quản lý tệp</Button>}
          <Button kind="compact" busy={imp.busy} onClick={() => void imp.run("append")}>
            <NavIcon name="file" size={16} />{imp.busy ? "Đang nạp…" : id ? "Thêm tệp" : "Chọn tệp Excel"}
          </Button>
        </>}>
          {id ? <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-3">
            <label className="flex flex-col gap-1 text-footnote text-muted">Tệp kiểm tra ({files.length})
              <select className={field} value={id} disabled={imp.busy} onChange={e => { setSelected(Number(e.target.value)); setOther(undefined); }}>
                {files.map(f => <option key={f.id} value={f.id}>{f.fileName} · #{f.id}</option>)}
              </select>
            </label>
            {(!commune || files.length > 1) && <label className="flex flex-col gap-1 text-footnote text-muted">Đối chiếu C-01
              <select className={field} disabled={files.length < 2 || imp.busy} value={compareId ?? ""} onChange={e => setOther(Number(e.target.value) || undefined)}>
                <option value="">{files.length < 2 ? "Thêm tệp để đối chiếu" : "Chỉ kiểm tra tệp đã chọn"}</option>
                {files.filter(f => f.id !== id).map(f => <option key={f.id} value={f.id}>{f.fileName} · #{f.id}</option>)}
              </select>
            </label>}
          </div> : <div className="flex flex-col gap-2">
            <p>Trên HIV INFO, chọn <b>Xuất theo biểu</b> rồi mở một hoặc nhiều tệp <b>.xlsx</b> tại đây.</p>
            <p className="text-muted">HEAD tự kiểm tra {commune ? 8 : 9} biểu sau khi nạp. Khi thử, dùng tệp giả và ghi góp ý trong Excel. Tệp “Xuất tổng hợp” chưa được hỗ trợ.</p>
          </div>}
          <ImportFeedback error={imp.error} outcome={imp.outcome} onDismiss={imp.dismiss} />
          {imp.questions && <CommuneQuestions questions={imp.questions} onAnswer={imp.answer} />}
        </Card>
        {id && tab === "sources" && needCompare && <SourceGate bridge={bridge} have={have} screen="compare" tier={tier} onDataChanged={onDataChanged} />}
        {id && tab === "sources" && !needCompare && <SourcePanel actions={actions} key={JSON.stringify([id,data.datasets.filter(d => d.active).map(d => d.id)])} id={id} bridge={bridge} onSources={onSources} />}
        {tab === "check" && data.datasets.some(d => d.active && d.kind === "tt05year") && <AnnualFiles bridge={bridge} key={data.datasets.filter(d => d.active).map(d => d.id).join()} />}
        {id && tab === "check" && <Results commune={commune} focus={focus?.file === id ? focus : undefined} actions={actions} key={JSON.stringify([id, compareId, files.map(f => f.id)])} bridge={bridge} request={{ id, compareId }} importing={imp.busy} />}
      </div>
    </div>
  </div>;
}

function Results({ bridge, request, importing, actions, focus, commune }: { commune: boolean; focus: Flag | undefined; actions: Actions; bridge: Bridge; request: { id: number; compareId: number | undefined }; importing: boolean }) {
  const { id, compareId } = request;
  const [result, setResult] = useState<Check>();
  const [failed, setFailed] = useState("");
  const [attempt, setAttempt] = useState(0);
  const excel = useExport(bridge);
  useEffect(() => {
    let current = true;
    bridge.call<Check>("tt05.findings", { id, compareId }, { wait: "unbounded" })
      .then(r => { if (current) setResult(r); })
      .catch(e => { if (current) setFailed(e instanceof Error && e.message ? e.message : "Không đọc được kết quả kiểm tra."); });
    return () => { current = false; };
  }, [bridge, id, compareId, attempt]);

  if (failed) return <div role="alert">{failed} <Button onClick={() => { setFailed(""); setAttempt(attempt + 1); }}>Thử lại</Button></div>;
  if (!result) return <p role="status">Đang kiểm tra số liệu…</p>;
  const unread = result.sheets.filter(s => s.status !== "ok");
  return <Card title="Kết quả kiểm tra" aside={<>
    <span className="text-footnote text-muted">Đã đọc {result.sheets.length - unread.length}/{result.sheets.length} biểu</span>
    <Button disabled={importing} busy={!!excel.state.busy} onClick={() => excel.run("tt05.exportCheck", request)}>Xuất Excel góp ý</Button>
  </>}>
    <ExportStatus id="tt05-export" state={excel.state} idle="Excel gồm mọi dòng của quy tắc đang bật, kể cả khi lọc trên màn hình. Ghi góp ý ở cột Kết luận và Giải thích của đơn vị." />
    {unread.map(s => <p key={s.name} className="text-alarm">{s.name} chưa được kiểm tra · {s.status === "missing" ? "Thiếu biểu" : "Sai tiêu đề " + s.missingColumns.join(", ")}</p>)}
    {compareId && <p className="text-footnote text-muted">C-01 chỉ so các dòng cùng biểu, kỳ và tên đơn vị giữa hai tệp. Địa chỉ ô thuộc tệp kiểm tra.</p>}
    {result.notices.length > 0 && <p className="text-footnote text-warn">{result.notices.join(" · ")}</p>}
    {result.comparedRows !== null && <p>C-01 đã so {formatNumber(result.comparedRows)} dòng.</p>}
    {actions.rules.size > 0 && <Findings result={result} commune={commune} focus={focus} {...actions} />}
  </Card>;
}

/** Tệp báo cáo năm: biểu không đọc được, cột "Tổng" trong tệp khác tổng HEAD tự cộng (Bảng 1 và 6). */
function AnnualFiles({ bridge }: { bridge: Bridge }) {
  const [files, setFiles] = useState<AnnualFile[]>();
  const [failed, setFailed] = useState("");
  useEffect(() => {
    let live = true;
    bridge.call<AnnualFile[]>("tt05.annual", {}, { wait: "unbounded" }).then(r => { if (live) setFiles(r); })
      .catch(e => { if (live) setFailed(e instanceof Error ? e.message : "Không đọc được báo cáo năm."); });
    return () => { live = false; };
  }, [bridge]);
  return <Card title="Báo cáo năm">
    {failed && <p role="alert" className="text-alarm">{failed}</p>}
    {!files && !failed && <p role="status">Đang đọc báo cáo năm…</p>}
    {files?.map(f => {
      const bad = f.sheets.filter(s => s.status !== "ok");
      return <div key={f.id} className="flex flex-col gap-2 border-t border-divider pt-3">
        <p><b className="break-all">{f.fileName}</b> <span className="text-muted">· Năm {f.years.join(", ")} · Đọc được {f.sheets.length - bad.length}/{f.sheets.length} biểu</span></p>
        {bad.map(s => <p key={s.number} className="text-alarm">Bảng {s.number} chưa đọc được · {s.status === "missing" ? "Thiếu biểu" : "Sai tiêu đề"}{s.problems.length > 0 && " · " + s.problems.join(", ")}</p>)}
        {!bad.length && !f.differences.length && <p className="text-ok">Cột Tổng ở Bảng 1 và Bảng 6 khớp với tổng HEAD tự cộng.</p>}
        {f.differences.length > 0 && <>
          <p className="text-warn">{formatNumber(f.differences.length)} ô Tổng khác với cộng các cột thành phần. HEAD dùng tổng tự cộng.</p>
          <div className="max-h-72 overflow-auto"><table className="w-full text-left text-footnote">
            <thead className="sticky top-0 bg-surface"><tr>{["Đơn vị", "Năm", "Ô", "Cột", "Trong tệp", "HEAD cộng"].map(h => <th className="p-2" key={h}>{h}</th>)}</tr></thead>
            <tbody>{f.differences.slice(0, pageSize).map((d, i) => <tr key={i} className="border-t border-divider tabular-nums">
              <td className="p-2">{d.province}</td><td className="p-2">{d.year}</td><td className="p-2 whitespace-nowrap">Bảng {d.table}, {d.cell}</td><td className="p-2">{d.label}</td><td className="p-2">{formatNumber(d.written)}</td><td className="p-2">{formatNumber(d.computed)}</td>
            </tr>)}</tbody>
          </table></div>
          {f.differences.length > pageSize && <p className="text-muted">Hiện {pageSize} ô đầu.</p>}
        </>}
      </div>;
    })}
  </Card>;
}

function Badge({ group }: { group: Group }) {
  return <span className={`mr-2 inline-block rounded-pill px-2.5 py-1 text-footnote font-semibold ${tone[group]}`}>{groups[group]}</span>;
}

function Advice({ rule }: { rule: Rule }) {
  return <>
    {rule.mayBeValid !== "Không có." && <p><b>Trường hợp vẫn đúng</b>　{rule.mayBeValid}</p>}
    <p><b>Cần làm</b>　{rule.action}</p>
  </>;
}

function Coverage({ result }: { result: Check }) {
  const stats = Object.entries(result.coverage);
  const missing = result.missing ?? [];
  return <div className="rounded-ctl bg-surface-2 px-4 py-3">
    {missing.map(m => <p className="text-warn" key={m}>{m}</p>)}
    <details>
      <summary className="cursor-pointer font-semibold text-brand">
        Đã chạy {formatNumber(stats.reduce((n,[,s]) => n+s.ran, 0))} phép kiểm · Bỏ qua {formatNumber(stats.reduce((n,[,s]) => n+s.skipped, 0))} · Xem lý do theo mã
      </summary>
      <div className="mt-2 max-h-72 overflow-auto"><table className="w-full text-left text-footnote">
        <thead className="sticky top-0 bg-surface"><tr>{["Mã", "Đã chạy", "Bỏ qua", "Lý do và số lần"].map(h => <th className="p-2" key={h}>{h}</th>)}</tr></thead>
        <tbody>{stats.map(([code,s]) => <tr key={code} className="border-t border-divider">
          <td className="p-2 font-semibold">{code}</td><td className="p-2">{s.ran}</td><td className="p-2">{s.skipped}</td>
          <td className="p-2">{Object.entries(s.reasons).map(([r,n]) => r + " (" + n + ")").join(" · ") || "—"}</td>
        </tr>)}</tbody>
      </table></div>
    </details>
  </div>;
}

function unitCount(rows: Finding[], commune: boolean) {
  if (commune) return rows.length + " chỗ";
  const counts = [false, true].map(facility =>
    new Set(rows.filter(f => !!f.facility === facility && f.unit).map(f => f.unit)).size);
  return [rows.length + " dòng", counts[0] && counts[0] + " tỉnh", counts[1] && counts[1] + (rows[0]?.code === "S-05" ? " cặp cơ sở" : " cơ sở")].filter(Boolean).join(" · ");
}

function Findings({ result, rules, update, open, saving, focus, commune }: Actions & { commune: boolean; result: Check; focus: Flag | undefined }) {
  const [byUnit, setByUnit] = useState(false);
  const [limit, setLimit] = useState(pageSize);
  const [group, setGroup] = useState<Group | "">("");
  const empty = { sheet: "", period: "", unit: "" };
  const [filters, setFilters] = useState(focus ? { sheet: focus.sheet, period: focus.period, unit: focus.unit } : empty);
  const labels = { sheet: "Mọi biểu", period: "Mọi quý", unit: "Mọi đơn vị" };
  const keys = Object.keys(labels) as (keyof typeof labels)[];
  const off = [...rules.values()].filter(r => !r.visible && r.section !== "Đối chiếu nguồn");
  const visible = result.findings.filter(f => rules.get(f.code)?.visible);
  const category = (f: Finding) => rules.get(f.code)!.group;
  const filtered = visible.filter(f => (!group || category(f) === group) && keys.every(k => !filters[k] || f[k] === filters[k]));
  const buckets = new Map<string, Finding[]>();
  for (const g of ordered) for (const f of filtered) {
    if (category(f) !== g) continue;
    const key = byUnit ? f.unit || "Toàn biểu" : f.code;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key)!.push(f);
  }
  return <>
    <div className="grid grid-cols-3 gap-2">
      {ordered.map(g => <button key={g} aria-pressed={group === g} onClick={() => setGroup(group === g ? "" : g)}
        className={`flex cursor-pointer flex-wrap items-center justify-between gap-1 rounded-ctl px-3 py-2 font-semibold ${tone[g]} ${group === g ? "ring-2 ring-current" : ""}`}>
        {groups[g]} <span className="text-title2 tabular-nums">{formatNumber(visible.filter(f => category(f) === g).length)}</span>
      </button>)}
    </div>
    <Coverage result={result} />
    {off.length > 0 && <p>Đang tắt {off.length} quy tắc, {result.findings.length - visible.length} dòng. <Button kind="link" disabled={saving} onClick={() => update({ reset: true })}>Hiện lại</Button></p>}
    <div className="@container">
      <div className="grid grid-cols-2 gap-2 @2xl:grid-cols-4">
        <select className={field} aria-label="Gom theo" value={byUnit ? "unit" : "code"} onChange={e => setByUnit(e.target.value === "unit")}>
          <option value="code">Gom theo quy tắc</option><option value="unit">Gom theo đơn vị</option>
        </select>
        {keys.map(k => <select key={k} aria-label={labels[k]} className={field} value={filters[k]}
          onChange={e => setFilters({ ...filters, [k]: e.target.value })}>
          <option value="">{labels[k]}</option>
          {[...new Set(visible.map(f => f[k]))].sort().map(v => v && <option key={v} value={v}>{v === "*" ? "Liên biểu" : v}</option>)}
        </select>)}
      </div>
    </div>
    <div role="status" className="flex items-center justify-between text-footnote text-muted">
      Đang hiện {filtered.length} / {visible.length} dòng
      <Button kind="link" onClick={() => { setGroup(""); setFilters(empty); }}>Bỏ lọc</Button>
    </div>
    {!filtered.length && <p>{result.findings.length ? "Không có dòng phù hợp." : "Không có phát hiện nào."}</p>}
    {[...buckets].slice(0, limit).map(([key, rows]) => <FindingGroup key={key} rows={rows} rules={rules} commune={commune} byUnit={byUnit} open={open} expand={!byUnit && key === focus?.code} />)}
    {buckets.size > limit && <Button kind="link" onClick={() => setLimit(limit + pageSize)}>Xem thêm {byUnit ? "đơn vị" : "quy tắc"} ({buckets.size - limit})</Button>}
  </>;
}

function FindingGroup({ rows, rules, byUnit, open, expand, commune }: Pick<Actions, "rules" | "open"> & { commune: boolean; rows: Finding[]; byUnit: boolean; expand: boolean }) {
  const [limit, setLimit] = useState(pageSize);
  const [expanded, setExpanded] = useState(expand);
  const first = rows[0]!;
  const rule = rules.get(first.code)!;
  return <details open={expanded} className="finding border-t border-divider pt-3" onToggle={e => setExpanded(e.currentTarget.open)}>
    <summary className="cursor-pointer">
      <span className="float-right ml-2 text-footnote text-muted">{byUnit ? rows.length + " dòng" : unitCount(rows, commune)}</span>
      {byUnit ? <b>{first.unit || "Toàn biểu"}</b> : <><Badge group={rule.group} /><b>{rule.name}</b></>}
    </summary>
    {expanded && rows.slice(0, limit).map((f, i) => {
      const r = rules.get(f.code)!;
      return <div key={i} className="mt-2 flex flex-col gap-2 rounded-ctl bg-surface-2 p-4">
        {byUnit && <p><Badge group={r.group} /><b>{r.name}</b></p>}
        <b>{[f.unit || "Toàn biểu", f.period, commune && f.sheet !== "*" && f.sheet].filter(Boolean).join(" · ")}</b>
        {f.code === "XA-01" || f.code === "XA-02" ? <CommuneDetails finding={f} /> : f.details.map((d,j) => <p key={j} className="tabular-nums">{d.replace(/^[A-Z]+\d+ · /, "")}</p>)}
        <Advice rule={r} />
        {f.sources.length > 0 && <p>Đối chiếu với {f.sources.join(", ")}</p>}
        <div className="flex flex-wrap items-center justify-between gap-2 text-footnote text-muted">
          <span>{[f.sheet === "*" ? "Liên biểu" : f.sheet, f.code, f.cells.length && "Ô " + f.cells.join(", "), "Mức " + f.level].filter(Boolean).join(" · ")}</span>
          <Button kind="link" onClick={() => open(f.code)}><NavIcon name="book" size={16} />Giải thích quy tắc</Button>
        </div>
      </div>;
    })}
    {rows.length > limit && <Button kind="link" onClick={() => setLimit(limit + pageSize)}>Xem thêm {Math.min(pageSize, rows.length - limit)} dòng</Button>}
  </details>;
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

const sections = ["Cấu trúc và tệp", ...Array.from({length:9}, (_,i) => "Bảng " + (i+1)), "So với quý trước", "Đối chiếu nguồn"];
const glossary = [
  ["ARV", "Thuốc điều trị HIV"], ["PrEP", "Dự phòng trước phơi nhiễm HIV"],
  ["PCR", "Xét nghiệm phát hiện vật liệu di truyền của vi rút"],
  ["MSM", "Nam quan hệ tình dục với nam"], ["HMED", "Hệ thống quản lý điều trị HIV"],
  ["HIV INFO", "Hệ thống quản lý thông tin người nhiễm HIV"],
];

function RuleGuide({ rules, target, update, saving, commune }: Pick<Actions, "rules" | "update" | "saving"> & { commune: boolean; target: string }) {
  const [query, setQuery] = useState("");
  const [section, setSection] = useState("");
  const [off, setOff] = useState(false);
  const all = [...rules.values()];
  const matches = all.filter(r => (!section || section === r.section) && (!off || !r.visible) &&
    fold([r.code, r.name, r.checks, r.example, r.mayBeValid, r.action, r.condition, r.advice].join(" ")).includes(fold(query.trim())));
  useEffect(() => {
    if (!target) return;
    const el = document.getElementById("rule-" + target) as HTMLDetailsElement | null;
    if (el) {
      el.open = true;
      el.scrollIntoView?.({ block: "center" });
      el.querySelector("summary")?.focus({ preventScroll: true });
    }
  }, [target]);
  return <>
    <Card title="HEAD kiểm gì trong báo cáo Thông tư 05">
      <p>HEAD kiểm phép cộng, so giữa các quý và {commune ? "so số của xã với tổng các đơn vị trong xã" : "đối chiếu với HMED, HIV INFO"}. Ô trống là thiếu dữ liệu, số 0 là đã ghi nhận không có.</p>
      <div className="flex flex-wrap gap-3 text-footnote">
        <span><Badge group="fix" />Sai phép cộng hoặc vô lý</span>
        <span><Badge group="review" />Bất thường, có thể vẫn đúng</span>
        <span><Badge group="info" />Thường hợp lệ</span>
      </div>
      <p>Đọc tên cảnh báo, đơn vị, quý và số lệch. Xem trường hợp vẫn đúng và việc cần làm trước khi kết luận. Sửa ở hệ thống báo cáo, xuất lại tệp rồi nạp vào HEAD.</p>
      <div className="flex flex-wrap justify-between gap-3">
        {!commune && <details className="basis-auto open:basis-full">
          <summary className="cursor-pointer font-semibold text-brand">Khi tỉnh sáp nhập hoặc cơ sở đổi tên</summary>
          <p className="mt-2">HEAD tìm quý trước trong tệp đang kiểm rồi đến các tệp đã nạp. Khi so tỉnh mới với địa giới cũ, HEAD chỉ cộng khi đủ các tỉnh thành phần cùng quý, cùng biểu và mỗi tỉnh có một dòng. Nếu thiếu thành phần, trùng dòng hoặc chưa xác định được địa giới để quy đổi, hãy kiểm tra tên tỉnh và nạp đủ tệp trước khi so lại.</p>
          <p className="mt-2">Cơ sở phải khớp cả tỉnh và tên. HEAD không tự quy đổi cơ sở giữa hai địa giới. Với tên cũ và mới trong cùng tỉnh, hãy xác minh trước khi ghép. Sau khi ghép, nếu cùng kỳ và trùng toàn bộ số liệu thì giữ một dòng. Nếu số khác nhau, HEAD giữ cả hai và bỏ qua phép so cần dòng duy nhất.</p>
        </details>}
        <details className="open:basis-full">
          <summary className="cursor-pointer font-semibold text-brand">Từ viết tắt</summary>
          <table className="mt-2 text-left"><tbody>{glossary.map(([abbr,text]) => <tr key={abbr}><th className="pr-4">{abbr}</th><td>{text}</td></tr>)}</tbody></table>
        </details>
      </div>
    </Card>
    <Card title="Giải thích quy tắc" aside={<>
      <span className="text-footnote text-muted">Đang bật {all.filter(r => r.visible).length} / {rules.size}</span>
      <Button kind="secondary" disabled={saving} onClick={() => update({ reset: true })}>Về mặc định</Button>
    </>}>
      <div className="flex flex-wrap items-center gap-3">
        <input className={field + " flex-1 basis-56"} type="search" aria-label="Tìm quy tắc" placeholder="Tìm tên, nội dung hoặc mã quy tắc" value={query} onChange={e => setQuery(e.target.value)} />
        <select className={field} aria-label="Bảng báo cáo" value={section} onChange={e => setSection(e.target.value)}>
          <option value="">Tất cả bảng</option>{sections.filter(s => all.some(r => r.section === s)).map(s => <option key={s}>{s}</option>)}
        </select>
        <label className="flex items-center gap-2"><input className="size-4 cursor-pointer accent-[var(--color-brand)]" type="checkbox" checked={off} onChange={e => setOff(e.target.checked)} />Đang tắt</label>
      </div>
      <p className="text-footnote text-muted">Mặc định hiện tất cả. Khi tắt một mã, HEAD vẫn tính và ghi số dòng đã tắt trên màn hình và trong Excel.</p>
      {!matches.length && <p>Không có quy tắc phù hợp.</p>}
      {sections.map(s => {
        const items = matches.filter(r => r.section === s);
        return items.length > 0 && <section key={s}>
          <h3 className="mb-1 font-bold text-brand">{s} · {items.length}</h3>
          {items.map(r => <article key={r.code} className="flex items-start gap-2 border-t border-divider py-3">
            <details id={"rule-" + r.code} className="min-w-0 flex-1">
              <summary className="cursor-pointer font-semibold"><Badge group={r.group} />{r.name}</summary>
              <div className="mt-3 flex flex-col gap-2 rounded-ctl bg-surface-2 p-4">
                <p><b>HEAD kiểm gì?</b>　{r.checks}</p>
                {r.threshold != null && <p className="text-footnote text-muted">Ngưỡng {Number((100*r.threshold).toFixed(4)).toLocaleString("vi-VN")}% · Mẫu số tối thiểu {r.minDen}</p>}
                <p><b>Ví dụ</b>　{r.example}</p>
                <Advice rule={r} />
                <p className="text-footnote text-muted">{r.code} · Mức {r.level}</p>
              </div>
            </details>
            <label className={"flex cursor-pointer items-center gap-2 py-1 text-footnote font-semibold " + (r.visible ? "" : "text-warn")}>
              <input type="checkbox" aria-label={"Hiện " + r.code} disabled={saving} checked={r.visible}
                className="size-4 cursor-pointer accent-[var(--color-brand)]" onChange={e => update({ code:r.code, visible:e.target.checked })} />
              {r.visible ? "Hiện" : "Đang tắt"}
            </label>
          </article>)}
        </section>;
      })}
    </Card>
  </>;
}
