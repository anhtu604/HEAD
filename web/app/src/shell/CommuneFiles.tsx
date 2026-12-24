// Phần riêng của thẻ Thông tư 05 ở tuyến xã trên màn Nguồn dữ liệu: quý mới nhất, chỗ cần xem lại, các tệp cùng quý khác số.
import { useEffect, useState, type ReactNode } from "react";
import type { Bridge } from "../bridge";
import { Button } from "../ui/controls";
import { formatNumber, formatStamp } from "../work/work";
import { periodsText, type Choice, type CommuneOverview } from "../work/tt05Commune";

export function CommuneFiles({ bridge, stamp, children }: { bridge: Bridge; /** Đổi khi danh sách tệp đổi. */ stamp: string; children: (line: (id: number) => string) => ReactNode }) {
  const [view, setView] = useState<CommuneOverview>();
  const [failed, setFailed] = useState("");
  const [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    bridge.call<CommuneOverview>("tt05.overview", {}, { wait: "unbounded" })
      .then(r => { if (live) { setView(r); setFailed(""); } })
      .catch(e => { if (live) setFailed(e instanceof Error && e.message ? e.message : "Không đọc được tệp Thông tư 05."); });
    return () => { live = false; };
  }, [bridge, stamp, round]);
  const waiting = view?.choices.filter(c => c.chosen === null) ?? [];
  const line = (id: number) => {
    const f = view?.files.find(x => x.id === id);
    return f ? `${periodsText(f.periods)} · ${f.units ? `Xã và ${f.units} đơn vị` : "Chỉ có số của xã"} · ` : "";
  };
  return <>
    {failed && <p role="alert" className="text-alarm">{failed}</p>}
    {!view && !failed && <p role="status" className="text-muted">Đang đọc tệp…</p>}
    {view?.latest && <dl className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3.5">
      {([["Xã", view.commune], ["Quý mới nhất", view.latest.label], [`Các bảng của ${view.latest.label}`, view.latest.open ? "Chờ chọn tệp" : view.latest.summary],
        ["Cần xem lại", view.review ? `${formatNumber(view.review)} chỗ` : "Không có"]] as const).map(([k, v]) => <div key={k} className="flex flex-col gap-0.5">
        <dt className="text-footnote text-muted">{k}</dt><dd className="text-callout font-semibold">{v}</dd></div>)}
    </dl>}
    {children(line)}
    {waiting.map(c => <ChoicePanel key={c.period} choice={c} bridge={bridge} onChosen={() => setRound(n => n + 1)} />)}
    {view?.choices.filter(c => c.chosen !== null).map(c => <Chosen key={`${c.period}:${c.chosen}`} choice={c} bridge={bridge} onChosen={() => setRound(n => n + 1)} />)}
  </>;
}

type PanelProps = { choice: Choice; bridge: Bridge; onChosen: () => void };

function Chosen(props: PanelProps) {
  const file = props.choice.files.find(f => f.id === props.choice.chosen);
  return <details className="rounded-ctl bg-surface-2 px-4 py-3 text-body">
    <summary className="cursor-pointer"><b>{props.choice.label}</b> đang dùng <b className="break-all">{file?.fileName}</b>. {props.choice.files.length} tệp ghi khác số. <span className="font-semibold text-brand">Đổi tệp</span></summary>
    <div className="mt-3"><ChoicePanel {...props} /></div>
  </details>;
}

function ChoicePanel({ choice, bridge, onChosen }: PanelProps) {
  const [busy, setBusy] = useState<number>();
  const [error, setError] = useState("");
  const { files, differences: rows, label, chosen } = choice;
  const choose = async (id: number) => {
    setBusy(id);
    setError("");
    try {
      await bridge.call("tt05.chooseFile", { period: choice.period, id });
      onChosen();
    } catch (e) { setError(e instanceof Error && e.message ? e.message : "Chưa lưu được lựa chọn."); }
    finally { setBusy(undefined); }
  };
  const someUnits = files.some(f => f.units);
  return <div role="group" aria-label={`Chọn tệp cho ${label}`} className={`flex flex-col gap-3 text-body ${chosen === null ? "rounded-ctl bg-warn-wash px-4 py-3" : ""}`}>
    {chosen === null && <div>
      <b className="text-warn">{label}: {files.length} tệp ghi khác số. Chọn tệp để dùng.</b>
      <p>Chưa chọn thì HEAD chưa hiện số của {label}. Các quý khác vẫn xem được.{!files.some(f => f.newest) && " Các tệp này được nạp cùng một lượt."}</p>
    </div>}
    <div className="overflow-x-auto"><table className="w-full tabular-nums">
      <thead><tr className="align-top">
        <th className="py-1 pr-3 text-left text-footnote font-semibold text-muted">Số khác nhau</th>
        {files.map(f => <th key={f.id} className="min-w-36 px-2 py-1 text-right font-normal">
          <b className="break-all">{f.fileName}</b>
          <span className="block text-footnote text-muted">Nạp lúc {formatStamp(f.importedAt)}</span>
          {f.newest && <span className="block text-footnote font-semibold">Tệp nạp sau cùng</span>}
        </th>)}
      </tr></thead>
      <tbody>
        {rows.map((r, i) => <tr key={i} className="border-t border-divider align-top">
          <th className="py-1.5 pr-3 text-left font-normal"><b>{r.unit || "Xã"}</b> · {r.name}<span className="block text-footnote text-muted">{r.sheet}</span></th>
          {r.values.map((v, j) => <td key={j} className={`px-2 py-1.5 text-right ${/^\d/.test(v) ? "font-semibold" : "text-muted"}`}>{v}</td>)}
        </tr>)}
        {choice.more > 0 && <tr className="border-t border-divider"><td colSpan={files.length + 1} className="py-1.5 text-muted">Còn {formatNumber(choice.more)} ô khác nhau.</td></tr>}
        <tr className="border-t border-divider align-top"><td />{files.map(f => <td key={f.id} className="px-2 pt-2 text-right">
          <Button kind="secondary" className="bg-surface" busy={busy === f.id} disabled={busy !== undefined || chosen === f.id} aria-label={`Dùng tệp ${f.fileName} cho ${label}`} onClick={() => void choose(f.id)}>{chosen === f.id ? "Đang dùng" : "Dùng tệp này"}</Button>
          {someUnits && !f.units && <p className="mt-1.5 ml-auto max-w-56 text-footnote">Tệp này chỉ có số của xã. Nếu dùng, {label} <b>không xem được theo đơn vị</b>.</p>}
        </td>)}</tr>
      </tbody>
    </table></div>
    {error && <p role="alert" className="text-alarm">{error}</p>}
  </div>;
}
