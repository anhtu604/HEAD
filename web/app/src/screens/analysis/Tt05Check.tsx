import { useEffect, useState, type ReactNode } from "react";
import type { Bridge } from "../../bridge";
import { SourceGate } from "../../shell/SourceGate";
import { Button, Card } from "../../ui/controls";
import { ChoiceList, PillMenu } from "../../ui/PillMenu";
import { CommuneQuestions } from "../../work/CommuneQuestions";
import { ImportFeedback } from "../../work/ImportFeedback";
import { available, missingLabel } from "../../work/sourceAccess";
import type { Actions, Change, Check, Guide, Rule } from "../../work/tt05";
import type { AnnualFile, Flag } from "../../work/tt05View";
import { useImport } from "../../work/useWork";
import { formatNumber, type DataList, type TierId } from "../../work/work";
import { useExport } from "./ExportCard";
import { Findings } from "./Tt05Findings";
import { RuleGuide } from "./Tt05Rules";
import { SourcePanel } from "./Tt05Sources";

const pageSize = 100;
type View = "check" | "compare" | "sources" | "annual" | "skipped" | "guide";
/** <c>focus</c>: mở từ dấu "Cần sửa" cạnh một số. */
type Props = { tier: TierId; bridge: Bridge; data: DataList; onDataChanged: () => void; onSources: () => void; focus?: Flag | undefined; file?: number | undefined };

/** Tab Kiểm tra số liệu: màn chính chỉ có tệp, ba nhóm và danh sách; phần còn lại mở từ mục Thêm. */
export function Tt05Check({ tier, bridge, data, onDataChanged, onSources, focus, file }: Props) {
  const commune = tier === "XA";
  const [view, setView] = useState<View>("check");
  const [target, setTarget] = useState("");
  const { rules, error: ruleError, saving, update } = useRules(bridge);
  const actions: Actions = { rules, saving, update, open: code => { setTarget(code); setView("guide"); } };

  const active = data.datasets.filter(d => d.active);
  const files = active.filter(d => d.kind === "tt05").sort((a, b) => b.id - a.id);
  const [selected, setSelected] = useState<number | undefined>(focus?.file ?? file);
  const [other, setOther] = useState<number>();
  const current = files.find(f => f.id === selected) ?? files[0];
  const id = current?.id;
  const compared = files.find(f => f.id === other && f.id !== id);
  const request = { id: id!, compareId: compared?.id };
  const imp = useImport(bridge, "tt05", () => { setSelected(undefined); setOther(undefined); setView("check"); onDataChanged(); });
  const load = () => void imp.run("append");

  const key = JSON.stringify([id, compared?.id, files.map(f => f.id)]);
  const { result, failed, retry } = useCheck(bridge, id, compared?.id, key);
  const hasAnnual = active.some(d => d.kind === "tt05year");
  const annual = useAnnual(bridge, hasAnnual ? active.map(d => d.id).join() : "");
  const annualBad = (annual.files ?? []).reduce((n, f) => n + f.differences.length + f.sheets.filter(s => s.status !== "ok").length, 0);
  const excel = useExport(bridge);
  const [exported, setExported] = useState("");

  const have = available(data, tier);
  const needCompare = missingLabel("compare", tier, have);
  // Tuyến xã không đối chiếu HMED, HIV INFO.
  const more: { id: View; label: string; hint?: string }[] = [
    ...(!commune || files.length > 1 ? [{ id: "compare" as const, label: "So với tệp khác" }] : []),
    ...(commune ? [] : [{ id: "sources" as const, label: "Đối chiếu nguồn", hint: needCompare }]),
    ...(hasAnnual ? [{ id: "annual" as const, label: "Báo cáo năm" }] : []),
    { id: "skipped", label: "Phép kiểm chưa chạy được" },
    { id: "guide", label: "Giải thích và tắt quy tắc" },
  ];
  const show = (next: View) => { setTarget(""); setView(next); };
  const off = [...rules.values()].filter(r => !r.visible && r.section !== "Đối chiếu nguồn");
  const hidden = result?.findings.filter(f => rules.get(f.code)?.visible === false).length ?? 0;
  const unread = result?.sheets.filter(s => s.status !== "ok") ?? [];

  return <div className="flex flex-col gap-4 text-body">
    {ruleError && <p role="alert" className="text-alarm">{ruleError}</p>}
    {view !== "check" && <div><Button kind="link" autoFocus onClick={() => setView("check")}>‹ Quay lại kết quả kiểm tra</Button></div>}
    {view === "guide" && <RuleGuide {...actions} target={target} commune={commune} />}
    {view === "annual" && <AnnualFiles {...annual} />}
    {view === "skipped" && result && <Skipped result={result} rules={rules} />}
    {view === "compare" && <Card title="So với tệp khác">
      <p>Chọn một tệp cùng quý. HEAD chỉ so các dòng cùng đơn vị, cùng bảng và cùng quý.</p>
      {files.length > 1 ? <ChoiceList label="Tệp để so" value={String(compared?.id ?? "")} onPick={v => { setOther(Number(v) || undefined); setView("check"); }}
        options={[{ id: "", label: "Không so" }, ...files.filter(f => f.id !== id).map(f => ({ id: String(f.id), label: f.fileName }))]} />
        : <div className="flex flex-wrap items-center gap-3"><span>Mới có một tệp.</span><Button busy={imp.busy} onClick={load}>Nạp thêm tệp</Button></div>}
    </Card>}
    {view === "sources" && id !== undefined && (needCompare ? <SourceGate bridge={bridge} have={have} screen="compare" tier={tier} onDataChanged={onDataChanged} />
      : <SourcePanel actions={actions} key={JSON.stringify([id, active.map(d => d.id)])} id={id} bridge={bridge} onSources={onSources} />)}

    <div hidden={view !== "check"}>
      {current ? <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2">
            <b className="[overflow-wrap:anywhere]">{current.fileName}</b>
            <PillMenu plain caption="Đổi tệp" value="" width={360} disabled={imp.busy}>{close => <>
              <ChoiceList label="Tệp kiểm tra" value={String(id)} options={files.map(f => ({ id: String(f.id), label: f.fileName }))}
                onPick={v => { setSelected(Number(v)); setOther(undefined); close(); }} />
              <Items items={[["Nạp tệp khác", load], ["Quản lý tệp", onSources]]} close={close} />
            </>}</PillMenu>
          </div>
          <div className="flex items-center gap-1">
            <Button disabled={imp.busy || !result} busy={!!excel.state.busy} onClick={() => { setExported(key); excel.run("tt05.exportCheck", request); }}>Xuất Excel</Button>
            <PillMenu plain caption="Thêm" value="" align="right" width={300}>{close => <Items items={more.map(m => [m.label, () => show(m.id), m.hint])} close={close} />}</PillMenu>
          </div>
        </div>
        {imp.busy && <p role="status">Đang nạp tệp…</p>}
        <ImportFeedback error={imp.error} outcome={imp.outcome} onDismiss={imp.dismiss} />
        {imp.questions && <CommuneQuestions questions={imp.questions} onAnswer={imp.answer} />}
        {exported === key && excel.state.error && <p role="alert" className="text-alarm">Không lưu được tệp: {excel.state.error}</p>}
        {exported === key && excel.state.message && <p role="status" className="text-ok">{excel.state.message}</p>}
        {unread.map(s => <p key={s.name} className="font-semibold text-alarm">{s.name} chưa được kiểm tra · {s.status === "missing" ? "Thiếu bảng này trong tệp" : "Sai tiêu đề " + s.missingColumns.join(", ")}</p>)}
        {result?.alerts?.map(a => <p key={a} className="font-semibold text-warn">{a}</p>)}
        {annualBad > 0 && <p className="text-warn">Báo cáo năm có {formatNumber(annualBad)} chỗ cần xem. <Button kind="link" onClick={() => show("annual")}>Xem báo cáo năm</Button></p>}
        {off.length > 0 && <p>Đang tắt {off.length} quy tắc, {formatNumber(hidden)} dòng. <Button kind="link" disabled={saving} onClick={() => update({ reset: true })}>Hiện lại</Button></p>}
        {compared && result && <p>Đang so với <b className="[overflow-wrap:anywhere]">{compared.fileName}</b>, {result.comparedRows ? `${formatNumber(result.comparedRows)} dòng chung` : "không có dòng nào chung"}. <Button kind="link" onClick={() => setOther(undefined)}>Bỏ so</Button></p>}
        {failed ? <div role="alert">{failed} <Button onClick={retry}>Thử lại</Button></div>
          : !result ? <p role="status">Đang kiểm tra số liệu…</p>
          : rules.size > 0 && <Findings key={key} result={result} rules={rules} bridge={bridge} request={request} focus={focus?.file === id ? focus : undefined} />}
      </Card> : <Card title="Nạp báo cáo Thông tư 05" aside={<Button kind="compact" busy={imp.busy} onClick={load}>{imp.busy ? "Đang nạp…" : "Chọn tệp Excel"}</Button>}>
        <p>Trên HIV INFO, chọn <b>Xuất theo biểu</b> rồi mở một hoặc nhiều tệp <b>.xlsx</b> tại đây. Tệp “Xuất tổng hợp” chưa được hỗ trợ.</p>
        <ImportFeedback error={imp.error} outcome={imp.outcome} onDismiss={imp.dismiss} />
        {imp.questions && <CommuneQuestions questions={imp.questions} onAnswer={imp.answer} />}
        <div className="flex flex-wrap gap-3">
          <Button kind="link" onClick={() => show("guide")}>Giải thích và tắt quy tắc</Button>
          {hasAnnual && <Button kind="link" onClick={() => show("annual")}>Báo cáo năm</Button>}
        </div>
      </Card>}
    </div>
  </div>;
}

function Items({ items, close }: { items: [label: string, act: () => void, hint?: string | undefined][]; close: () => void }) {
  return <div className="flex flex-col border-t border-divider p-1.5 first:border-t-0">
    {items.map(([label, act, hint]) => <button key={label} type="button" onClick={() => { close(); act(); }}
      className="flex min-h-10 cursor-pointer items-center justify-between gap-3 rounded-[10px] px-3 text-left hover:bg-surface-2">
      {label}{hint && <span className="text-footnote text-muted">{hint}</span>}
    </button>)}
  </div>;
}

function useRules(bridge: Bridge) {
  const [rules, setRules] = useState<Guide>(new Map());
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const keep = (items: Rule[]) => setRules(new Map(items.map(item => [item.code, item])));
  useEffect(() => {
    let live = true;
    bridge.call<Rule[]>("tt05.rules").then(items => { if (live) keep(items); }).catch(() => { if (live) setError("Không tải được hướng dẫn quy tắc."); });
    return () => { live = false; };
  }, [bridge]);
  const update = async (change: Change) => {
    setSaving(true);
    setError("");
    try { keep(await bridge.call<Rule[]>("tt05.setVisibility", change)); }
    catch { setError("Chưa lưu được lựa chọn. Vui lòng thử lại."); }
    finally { setSaving(false); }
  };
  return { rules, error, saving, update };
}

/** Kết quả kiểm của tệp đang chọn. <c>key</c> đổi (tệp, tệp để so, danh sách tệp) thì bỏ kết quả cũ. */
function useCheck(bridge: Bridge, id: number | undefined, compareId: number | undefined, key: string) {
  const [state, setState] = useState<{ key: string; result?: Check; failed?: string }>({ key: "" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (id === undefined) return;
    let live = true;
    bridge.call<Check>("tt05.findings", { id, compareId }, { wait: "unbounded" })
      .then(result => { if (live) setState({ key, result }); })
      .catch(e => { if (live) setState({ key, failed: e instanceof Error && e.message ? e.message : "Không đọc được kết quả kiểm tra." }); });
    return () => { live = false; };
  }, [bridge, id, compareId, key, attempt]);
  const mine = state.key === key ? state : undefined;
  return { result: mine?.result, failed: mine?.failed, retry: () => { setState({ key: "" }); setAttempt(attempt + 1); } };
}

/** Phép kiểm chưa chạy được vì thiếu quý, ô trống...; kèm các ghi chú khi đọc tệp. */
function Skipped({ result, rules }: { result: Check; rules: Guide }) {
  const rows = Object.entries(result.coverage).filter(([, s]) => s.skipped > 0);
  const missing = result.missing ?? [];
  return <Card title="Phép kiểm chưa chạy được">
    <p>Các phép dưới đây thiếu số để so nên HEAD chưa kết luận đúng hay sai.</p>
    {missing.map(m => <p className="font-semibold text-warn" key={m}>{m}</p>)}
    {rows.length > 0 ? <div className="max-h-[60vh] overflow-auto"><table className="w-full text-left">
      <thead className="sticky top-0 bg-surface text-footnote text-muted"><tr>{["Phép kiểm", "Chưa chạy", "Đã chạy", "Lý do"].map(h => <th className="p-2" key={h}>{h}</th>)}</tr></thead>
      <tbody>{rows.map(([code, s]) => <tr key={code} className="border-t border-divider align-top tabular-nums">
        <td className="p-2 font-semibold">{rules.get(code)?.short ?? code}</td><td className="p-2">{formatNumber(s.skipped)}</td><td className="p-2">{formatNumber(s.ran)}</td>
        <td className="p-2">{Object.entries(s.reasons).map(([r, n]) => `${r} (${formatNumber(n)})`).join(" · ")}</td>
      </tr>)}</tbody>
    </table></div> : <p>Mọi phép kiểm đều đã chạy.</p>}
    {result.notices.length > 0 && <Notes notices={result.notices} />}
  </Card>;
}

const Notes = ({ notices }: { notices: string[] }): ReactNode => <div>
  <h3 className="font-semibold">Ghi chú khi đọc tệp</h3>
  {notices.map(n => <p key={n}>{n}</p>)}
</div>;

/** Tệp báo cáo năm. <c>stamp</c> rỗng khi chưa nạp tệp năm nào. */
function useAnnual(bridge: Bridge, stamp: string) {
  const [state, setState] = useState<{ files?: AnnualFile[]; failed?: string }>({});
  useEffect(() => {
    if (!stamp) return;
    let live = true;
    bridge.call<AnnualFile[]>("tt05.annual", {}, { wait: "unbounded" }).then(files => { if (live) setState({ files }); })
      .catch(e => { if (live) setState({ failed: e instanceof Error ? e.message : "Không đọc được báo cáo năm." }); });
    return () => { live = false; };
  }, [bridge, stamp]);
  return stamp ? state : {};
}

/** Tệp báo cáo năm: biểu không đọc được, cột "Tổng" trong tệp khác tổng HEAD tự cộng (Bảng 1 và 6). */
function AnnualFiles({ files, failed }: { files?: AnnualFile[]; failed?: string }) {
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
