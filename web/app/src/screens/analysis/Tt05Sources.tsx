import { useEffect, useState } from "react";
import type { Bridge } from "../../bridge";
import { Button, Card, Dialog } from "../../ui/controls";
import { groups, type Actions } from "../../work/tt05";
import { fold, formatDate, formatNumber } from "../../work/work";
import { ExportStatus, useExport } from "./ExportCard";

type Unit = { province: string; facility: string | null };
type Row = Unit & {
  code: string; title: string; source: string; period: string; status: string; reason: string; note: string;
  tt: number | null; count: number | null; difference: number | null; rate: number | null;
  matched: number; covered: number; total: number; unknown: number; limit: number | null; min: number;
};
type Report = {
  rows: Row[]; canCases: boolean; canExportCases: boolean; national: boolean; hasHmed: boolean; hasHiv: boolean; lastDiagnosis: string | null; exportDate: string | null;
  coverage: Record<string, {ran: number; skipped: number; reasons: Record<string, number>}>;
};
type Pair = Unit & { source: string; name: string | null; options: string[]; confirmed: boolean };
type Props = { actions?: Actions; id: number; bridge: Bridge; onSources: () => void };
const field = "min-w-0 rounded-ctl border border-edge bg-surface px-3 py-2 text-body text-ink";
const statusLabel = (status: string) => status === "Cần rà soát" ? groups.review : status;
const statuses = ["Khớp", "Lệch trong ngưỡng", "Cần rà soát", "Tham khảo", "Không so được"];
const number = (v: number | null) => v === null ? "—" : formatNumber(v);
const percent = (v: number | null) => v === null ? "—" : (100*v).toLocaleString("vi-VN",{ maximumFractionDigits: 2 })+"%";
const message = (e: unknown) => e instanceof Error ? e.message : "Không đọc được dữ liệu đối chiếu.";
const wait = { wait: "unbounded" } as const;

export function SourcePanel({ id, bridge, onSources, actions }: Props) {
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [status, setStatus] = useState("");
  const [province, setProvince] = useState("");
  const [detail, setDetail] = useState<Row>();
  const [mapping, setMapping] = useState(false);
  const [limit, setLimit] = useState(40);
  const excel = useExport(bridge);
  useEffect(() => {
    let live = true;
    setReport(undefined);
    setError("");
    bridge.call<Report>("tt05.sources",{id},wait).then(r => { if(live) setReport(r); })
      .catch(e => { if(live) setError(message(e)); });
    return () => { live = false; };
  },[bridge,id,refresh]);
  if(error) return <p role="alert">{error} <Button onClick={() => setRefresh(x=>x+1)}>Thử lại</Button></p>;
  if(!report) return <p role="status">Đang đối chiếu nguồn…</p>;
  const missing = [!report.hasHmed && !report.national && "HMED", !report.hasHiv && "HIV INFO"].filter(Boolean);
  const disabled = [...(actions?.rules.values() ?? [])].filter(r => r.section === "Đối chiếu nguồn" && !r.visible);
  const visible = report.rows.filter(r => !disabled.some(x => x.code === r.code));
  const unknown = new Map(report.rows.filter(r => r.source === "HIV INFO" && r.unknown > 0).map(r => [r.period, r.unknown]));
  const rows = visible.filter(r=>(!status || r.status===status) && (!province || r.province===province) && (!r.facility || province));
  const provinces = [...new Set(visible.map(r=>r.province))];
  return <Card title="Đối chiếu nguồn" aside={<>
    {!report.national && <Button kind="secondary" onClick={()=>setMapping(true)}>Ghép cơ sở</Button>}
    <Button busy={!!excel.state.busy} onClick={()=>excel.run("tt05.exportCheck",{id})}>Xuất Excel tổng hợp</Button>
  </>}>
    <ExportStatus id="source-summary" state={excel.state} idle="Kỳ tính từ ngày 15 tháng cuối quý trước đến hết ngày 14 tháng cuối quý báo cáo. Bấm số ở cột Đếm lại để xem mã từ HMED hoặc HIV INFO. Tệp tổng hợp không chứa mã ca." />
    {missing.length>0 && <p className="text-warn">Chưa nạp {missing.join(" và ")}. <Button kind="link" onClick={onSources}>Nguồn dữ liệu</Button></p>}
    {report.national && <p>Tuyến Trung ương chỉ đối chiếu theo tỉnh chẩn đoán.</p>}
    {report.hasHiv && <p className="text-footnote text-muted">HIV INFO · Ngày sửa tệp {formatDate(report.exportDate)} · Ngày chẩn đoán mới nhất {formatDate(report.lastDiagnosis)}</p>}
    {unknown.size > 0 && <p className="text-warn">{[...unknown.values()].reduce((n, v) => n + v, 0)} ca không rõ tỉnh chẩn đoán trong cả tệp HIV INFO (các quý đối chiếu).</p>}
    {actions && disabled.length > 0 && <p>Đang tắt {disabled.length} quy tắc, {report.rows.length - visible.length} dòng. <Button kind="link" disabled={actions.saving} onClick={() => actions.update({reset:true})}>Hiện lại</Button></p>}
    <div className="flex flex-wrap items-center gap-3">
      <select className={field} aria-label="Trạng thái đối chiếu" value={status} onChange={e=>setStatus(e.target.value)}>
        <option value="">Mọi trạng thái</option>{statuses.map(s=><option key={s} value={s}>{statusLabel(s)}</option>)}
      </select>
      <select className={field} aria-label="Tỉnh đối chiếu" value={province} onChange={e=>setProvince(e.target.value)}>
        <option value="">Tổng hợp theo tỉnh</option>{provinces.map(s=><option key={s}>{s}</option>)}
      </select>
      <span className="text-muted">{rows.length} kết quả</span>
    </div>
    <details className="text-footnote"><summary className="cursor-pointer font-semibold text-brand">Phép đã chạy và lý do bỏ qua theo mã</summary>
      {Object.entries(report.coverage).filter(([code]) => !disabled.some(r => r.code === code)).map(([code,c])=><p key={code}>{code} · Đã chạy {c.ran} · Bỏ qua {c.skipped} {Object.entries(c.reasons).map(([k,n])=>` · ${k} (${n})`)}</p>)}
    </details>
    <div className="overflow-x-auto">
      <table className="w-full text-left text-footnote">
        <thead className="bg-surface-2 text-muted"><tr>{["Chỉ tiêu và nguồn","Đơn vị và kỳ","TT05","Đếm lại","Lệch","Tỷ lệ","Trạng thái"].map((h,i)=>
          <th key={h} className={"p-2 "+(i>=2 && i<6?"text-right":"")}>{h}</th>)}</tr></thead>
        <tbody>{rows.slice(0,limit).map((r,i)=><tr key={i} className="border-b border-divider align-top">
          <td className="p-2"><b>{actions?.rules.get(r.code)?.name ?? r.title}</b><details><summary className="cursor-pointer text-brand">{r.source} · Giải thích</summary>
            <p className="max-w-xs">{r.note} {r.limit!==null && "Rà soát khi lệch trên "+percent(r.limit)+" và số lớn hơn từ "+r.min+"."}</p>
            <span className="text-muted">{r.code}</span>
            {actions && <Button kind="link" onClick={() => actions.open(r.code)}>Giải thích quy tắc</Button>}</details></td>
          <td className="p-2">{r.facility || r.province}<div className="text-muted">{r.period}</div></td>
          <td className="p-2 text-right tabular-nums">{number(r.tt)}</td>
          <td className="p-2 text-right tabular-nums">{r.count && report.canCases ? <button className="font-semibold text-brand underline" onClick={()=>setDetail(r)}
            aria-label={"Ca đã đếm "+r.code+" "+(r.facility||r.province)}>{number(r.count)}</button> : number(r.count)}</td>
          <td className="p-2 text-right tabular-nums">{number(r.difference)}</td><td className="p-2 text-right">{percent(r.rate)}</td>
          <td className="p-2"><span className={"rounded-ctl px-2 py-1 font-semibold "+(r.status==="Cần rà soát"?"bg-warn-wash text-warn":r.status==="Khớp"?"bg-ok-wash text-ok":"bg-surface-2 text-brand")}>{statusLabel(r.status)}</span>
            {r.reason && <div className="mt-1 max-w-xs">{r.reason}</div>}
            {!r.facility && r.total>0 && <div className="mt-1 text-muted">Đã ghép {r.matched}/{r.total} cơ sở · Đủ kỳ {r.covered}</div>}
            {r.source==="HMED" && r.unknown>0 && <div className="text-warn">{r.unknown} ca chưa xác định ARV tại ngày chốt</div>}</td>
        </tr>)}</tbody>
      </table>
    </div>
    {!rows.length && <p>Không có kết quả trong phạm vi đã chọn.</p>}
    {rows.length>limit && <Button onClick={()=>setLimit(n=>n+40)}>Xem thêm</Button>}
    {detail && <SourceCases canExport={report.canExportCases} bridge={bridge} id={id} row={detail} close={()=>setDetail(undefined)} />}
    {mapping && <Facilities bridge={bridge} id={id} close={()=>setMapping(false)} saved={()=>{setMapping(false);setRefresh(x=>x+1);}} />}
  </Card>;
}

function SourceCases({bridge,id,row,close,canExport}: Pick<Props,"bridge"|"id"> & {row:Row;close:()=>void;canExport:boolean}) {
  const [codes,setCodes] = useState<string[]>();
  const [error,setError] = useState("");
  const [confirm,setConfirm] = useState(false);
  const excel=useExport(bridge);
  const {province,facility,period,code}=row;
  useEffect(()=>{
    let live=true;
    bridge.call<string[]>("tt05.sourceCases",{id,province,facility,period,code},wait)
      .then(v=>{if(live) setCodes(v);}).catch(e=>{if(live) setError(message(e));});
    return ()=>{live=false;};
  },[bridge,id,province,facility,period,code]);
  return <Dialog title={"Mã ca từ "+row.source+" · "+code} onClose={close}>
    <p>{facility || province} · {period}</p>
    <p className="text-footnote text-muted">Đây là danh sách nguồn dùng để đếm lại. TT05 chỉ có số tổng hợp nên không xác định được từng ca chênh lệch.</p>
    {error ? <p role="alert">{error}</p> : !codes ? <p>Đang đọc…</p> : <>
      <div className="max-h-56 overflow-y-auto rounded-ctl bg-surface-2 p-3">{codes.map((c,i)=><p key={i}>{c || "Thiếu mã"}</p>)}</div>
      <ExportStatus state={excel.state} id="case-status" idle="Mã ca là thông tin định danh. Chỉ lưu ở nơi được phép." />
      {canExport && (confirm ? <><p className="font-semibold">Xác nhận xuất tệp riêng chứa mã định danh?</p>
        <Button onClick={()=>setConfirm(false)}>Hủy</Button>
        <Button onClick={()=>{setConfirm(false);excel.run("tt05.exportSourceCases",{id,province,facility,period,code,confirmed:true});}}>Xác nhận xuất</Button></> :
        <Button busy={!!excel.state.busy} onClick={()=>setConfirm(true)}>Xuất riêng mã ca</Button>)}
    </>}
    <Button kind="secondary" onClick={close}>Đóng</Button>
  </Dialog>;
}

function Facilities({bridge,id,close,saved}:Pick<Props,"bridge"|"id">&{close:()=>void;saved:()=>void}) {
  const [search,setSearch]=useState("");
  const [unmatched,setUnmatched]=useState(false);
  const [pairs,setPairs]=useState<Pair[]>();
  const [changes,setChanges]=useState<Record<number,string>>({});
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    let live=true;
    bridge.call<Pair[]>("tt05.sourceFacilities",{id},wait).then(v=>{if(live) setPairs(v);}).catch(e=>{if(live) setError(message(e));});
    return ()=>{live=false;};
  },[bridge,id]);
  const save=async()=>{
    setBusy(true);
    try {
      const links=Object.entries(changes).map(([index,name])=>{
        const {province,facility,source}=pairs![Number(index)]!;
        return {province,facility,source,name};
      });
      await bridge.call("tt05.setSourceFacilities",{id,links},wait);
      saved();
    } catch(e) {setError(message(e));setBusy(false);}
  };
  const filtered = pairs?.map((pair, i) => ({pair, i})).filter(({pair:p}) =>
    (!unmatched || !p.name) && fold([p.facility, p.province, p.source, p.name].join(" ")).includes(fold(search.trim())));
  return <Dialog title="Ghép cơ sở" onClose={close} width={780}>
    <p>Chỉ tự ghép tên trùng duy nhất. Kiểm tra các gợi ý trước khi lưu. Chọn “Tự động” để bỏ xác nhận cũ.</p>
    {error && <p role="alert">{error}</p>}
    {pairs?.length===0 && <p>Cần nạp hoặc chọn tệp TT05 liệt kê theo cơ sở.</p>}
    {!!pairs?.length && <div className="flex flex-wrap items-center gap-3">
      <input className={field + " flex-1 basis-48"} type="search" aria-label="Tìm cơ sở" placeholder="Tên cơ sở, tỉnh hoặc nguồn" value={search} onChange={e => setSearch(e.target.value)} />
      <label className="flex items-center gap-2"><input type="checkbox" className="size-4 cursor-pointer accent-[var(--color-brand)]" checked={unmatched} onChange={e => setUnmatched(e.target.checked)} />Chưa ghép</label>
      <b>Đã ghép {pairs.filter(p => p.name).length}/{pairs.length}</b>
    </div>}
    {!!pairs?.length && !filtered?.length && <p>Không có cơ sở phù hợp.</p>}
    {filtered?.map(({pair:p,i})=><label className="grid grid-cols-2 gap-3" key={i}>
      <span>{p.facility} · {p.province}<br/>{p.source} · {p.confirmed?"Đã xác nhận":p.name?"Tự ghép":"Chưa ghép"}</span>
      <select className={field} disabled={!p.options.length} value={changes[i]??p.name??""}
        onChange={e=>setChanges({...changes,[i]:e.target.value})}>
        <option value="">{p.options.length?"Tự động":"Chưa có cơ sở nguồn"}</option>
        {p.options.map(o=><option key={o}>{o}</option>)}
      </select>
    </label>)}
    <div className="flex justify-end gap-2"><Button kind="secondary" onClick={close}>Đóng</Button>
      <Button busy={busy} disabled={!Object.keys(changes).length} onClick={save}>Lưu bảng ghép</Button></div>
  </Dialog>;
}
