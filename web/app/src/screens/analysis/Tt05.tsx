import { useEffect, useState } from "react";
import type { Bridge } from "../../bridge";
import { Button, Card } from "../../ui/controls";
import { NavIcon } from "../../ui/icons";
import { ImportFeedback } from "../../work/ImportFeedback";
import { useImport } from "../../work/useWork";
import { fold, formatNumber, type DataList } from "../../work/work";
import { levels, type Guide, type Rule, type Check, type Level } from "../../work/tt05";
import { SourcePanel } from "./Tt05Sources";
import { ExportStatus, useExport } from "./ExportCard";

const field = "min-w-0 rounded-ctl border border-edge bg-surface px-3 py-2 text-body text-ink";
const tone = { L: "bg-alarm-wash text-alarm", R: "bg-warn-wash text-warn", T: "bg-surface-2 text-brand" };
const pageSize = 30;
type Props = { bridge: Bridge; data: DataList; onDataChanged: () => void; onSources: () => void };

export function Tt05({ bridge, data, onDataChanged, onSources }: Props) {
  const [rules, setRules] = useState<Guide>(new Map());
  const [ruleError, setRuleError] = useState("");
  useEffect(() => {
    let live = true;
    bridge.call<Rule[]>("tt05.rules").then(items => {
      if (live) setRules(new Map(items.map(item => [item.code, item])));
    }).catch(() => { if (live) setRuleError("Không tải được hướng dẫn quy tắc."); });
    return () => { live = false; };
  }, [bridge]);
  const [tab, setTab] = useState("check");
  const guide = tab === "guide";
  const [selected, setSelected] = useState<number>();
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
      <Button kind={tab === "check" ? "compact" : "secondary"} aria-pressed={tab === "check"} onClick={() => setTab("check")}>Kiểm tra số liệu</Button>
      <Button kind={tab === "sources" ? "compact" : "secondary"} aria-pressed={tab === "sources"} onClick={() => setTab("sources")}>Đối chiếu nguồn</Button>
      <Button kind={guide ? "compact" : "secondary"} aria-pressed={guide} onClick={() => setTab("guide")}>Tra cứu {rules.size || ""} quy tắc</Button>
      <span className="ml-auto text-footnote text-muted">Bộ quy tắc 0.2 · Bản thử</span>
    </div>
    {ruleError && <p className="text-alarm">{ruleError}</p>}
    {guide && <RuleGuide rules={rules} />}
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
            <label className="flex flex-col gap-1 text-footnote text-muted">Đối chiếu C-01
              <select className={field} disabled={files.length < 2 || imp.busy} value={compareId ?? ""} onChange={e => setOther(Number(e.target.value) || undefined)}>
                <option value="">{files.length < 2 ? "Thêm tệp để đối chiếu" : "Chỉ kiểm tra tệp đã chọn"}</option>
                {files.filter(f => f.id !== id).map(f => <option key={f.id} value={f.id}>{f.fileName} · #{f.id}</option>)}
              </select>
            </label>
          </div> : <div className="flex flex-col gap-2">
            <p>Trên HIV INFO, chọn <b>Xuất theo biểu</b> rồi mở một hoặc nhiều tệp <b>.xlsx</b> tại đây.</p>
            <p className="text-muted">HEAD tự kiểm tra 9 biểu sau khi nạp. Khi thử, dùng tệp giả và ghi góp ý trong Excel. Tệp “Xuất tổng hợp” chưa được hỗ trợ.</p>
          </div>}
          <ImportFeedback error={imp.error} outcome={imp.outcome} onDismiss={imp.dismiss} />
        </Card>
        {id && tab === "sources" && <SourcePanel key={JSON.stringify([id,data.datasets.filter(d => d.active).map(d => d.id)])} id={id} bridge={bridge} onSources={onSources} />}
        {id && tab === "check" && <Results rules={rules} key={JSON.stringify([id, compareId, files.map(f => f.id)])} bridge={bridge} request={{ id, compareId }} importing={imp.busy} />}
      </div>
    </div>
  </div>;
}

function Results({ bridge, request, importing, rules }: { rules: Guide; bridge: Bridge; request: { id: number; compareId: number | undefined }; importing: boolean }) {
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
    <ExportStatus id="tt05-export" state={excel.state} idle="Excel gồm toàn bộ kết quả, ô đỏ (L), vàng (R), xanh (T) và cột Góp ý ở cuối trang Kết quả kiểm tra. Chỉ chia sẻ tệp dùng số liệu giả." />
    {unread.map(s => <p key={s.name} className="text-alarm">{s.name} chưa được kiểm tra · {s.status === "missing" ? "Thiếu biểu" : "Sai tiêu đề " + s.missingColumns.join(", ")}</p>)}
    {compareId && <p className="text-footnote text-muted">C-01 chỉ so các dòng cùng biểu, kỳ và tên đơn vị giữa hai tệp. Địa chỉ ô thuộc tệp kiểm tra.</p>}
    {result.notices.map(n => <p key={n} className="font-semibold text-warn">{n}</p>)}
    {result.comparedRows !== null && <p>C-01 đã so {formatNumber(result.comparedRows)} dòng.</p>}
    <Coverage result={result} />
    <Findings result={result} rules={rules} />
  </Card>;
}

function Badge({ level }: { level: Level }) {
  return <span className={`inline-block rounded-pill px-2.5 py-1 text-footnote font-semibold ${tone[level]}`}>{levels[level]}</span>;
}

function Coverage({ result }: { result: Check }) {
  const stats = Object.entries(result.coverage);
  const reasons = new Set(stats.flatMap(([,s]) => Object.keys(s.reasons)));
  const missing = [...reasons].filter(r => r.startsWith("Thiếu kỳ báo cáo"));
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

function Findings({ result, rules }: { result: Check; rules: Guide }) {
  const [level, setLevel] = useState<Level | "">("");
  const [filters, setFilters] = useState({ code: "", sheet: "", period: "", unit: "" });
  const [page, setPage] = useState(0);
  const labels = { code: "Mã quy tắc", sheet: "Biểu", period: "Kỳ", unit: "Đơn vị" };
  const keys = Object.keys(labels) as (keyof typeof labels)[];
  const rows = result.findings.filter(f => (!level || f.level === level) && keys.every(k => !filters[k] || f[k] === filters[k]));
  return <>
    <div className="grid grid-cols-3 gap-3">
      {(Object.keys(levels) as Level[]).map(l => <button key={l} aria-pressed={level === l}
        onClick={() => { setLevel(level === l ? "" : l); setPage(0); }}
        className={`flex cursor-pointer flex-wrap items-center justify-between gap-1 rounded-ctl px-4 py-3 font-semibold ${tone[l]} ${level === l ? "ring-2 ring-current" : ""}`}>
        {levels[l]} <span className="text-title2 tabular-nums">{formatNumber(result.counts[l])}</span>
      </button>)}
    </div>
    {result.findings.length === 0 ? <p role="status">Không có phát hiện ở các phép đã chạy. Xem các phép bị bỏ qua trước khi kết luận.</p> : <>
      <div className="flex flex-wrap items-center gap-2">
        {keys.map(k => <select key={k} aria-label={labels[k]} className={field + " w-36 flex-1"} value={filters[k]}
          onChange={e => { setFilters({ ...filters, [k]: e.target.value }); setPage(0); }}>
          <option value="">{labels[k]}</option>
          {[...new Set(result.findings.map(f => f[k]))].sort().map(v => v && <option key={v} value={v}>{v === "*" ? "Mọi biểu" : v}</option>)}
        </select>)}
        <Button kind="link" onClick={() => { setLevel(""); setFilters({ code: "", sheet: "", period: "", unit: "" }); setPage(0); }}>Bỏ lọc</Button>
      </div>
      <div className="flex items-center gap-3 text-footnote text-muted" role="status">
        {rows.length ? `${page * pageSize + 1}–${Math.min((page + 1) * pageSize, rows.length)} / ${formatNumber(rows.length)} phát hiện · Mở từng dòng để xem cách đối chiếu` : "Không có phát hiện khớp bộ lọc."}
        {rows.length > pageSize && <>
          <Button kind="link" disabled={!page} onClick={() => setPage(page - 1)}>Trước</Button>
          <Button kind="link" disabled={(page + 1) * pageSize >= rows.length} onClick={() => setPage(page + 1)}>Sau</Button>
        </>}
      </div>
      <div key={JSON.stringify([level, filters, page])}>
        {rows.slice(page * pageSize, (page + 1) * pageSize).map((f, i) => {
          const rule = rules.get(f.code);
          return <details key={i} className="finding border-t border-divider py-3">
            <summary className="cursor-pointer">
              <b className="mr-2 text-brand">{f.code}</b> <Badge level={f.level} /> <span className="ml-2 font-semibold">{f.title}</span>
              <span className="mt-1 block pl-4 text-footnote text-muted">{[f.sheet === "*" ? "Mọi biểu" : f.sheet, f.period, f.unit,
                f.cells.length ? "Ô " + f.cells.slice(0, 5).join(", ") + (f.cells.length > 5 ? "…" : "") : ""].filter(Boolean).join(" · ")}</span>
            </summary>
            <div className="mt-2 flex flex-col gap-1 rounded-ctl bg-surface-2 p-4">
              {f.details.map((d,j) => <p key={j} className="font-semibold tabular-nums">{d}</p>)}
              {f.sources.length > 0 && <p>Nguồn đối chiếu · {f.sources.join(", ")}</p>}
              <p>{rule?.condition}</p>
              <p><b>Cần đối chiếu</b> · {rule?.advice}</p>
              {f.cells.length > 0 && <p>Ô trong tệp gốc · {f.cells.join(", ")}</p>}
            </div>
          </details>;
        })}
      </div>
    </>}
  </>;
}

function RuleGuide({ rules }: { rules: Guide }) {
  const [query, setQuery] = useState("");
  const [level, setLevel] = useState("");
  const matches = [...rules.values()].filter(r => (!level || level === r.level) && fold([r.code, r.condition, r.advice].join(" ")).includes(fold(query)));
  return <Card title="Tra cứu quy tắc" aside={<span className="text-muted">{matches.length} / {rules.size}</span>}>
    <div className="flex flex-wrap gap-3">
      <input type="search" aria-label="Tìm quy tắc" className={field + " flex-1"} placeholder="Tìm mã hoặc nội dung, ví dụ B4-08, tải lượng…" value={query} onChange={e => setQuery(e.target.value)} />
      <select className={field} aria-label="Mức" value={level} onChange={e => setLevel(e.target.value)}>
        <option value="">Tất cả mức</option>
        {Object.entries(levels).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
      </select>
    </div>
    <p className="text-footnote text-muted">Ô trống khác 0. Tra quý trước trong tệp đang kiểm trước, sau đó theo thứ tự nạp mới nhất. Cảnh báo rà soát và thông tin cần được xác minh trước khi sửa số liệu.</p>
    {!matches.length && <p>Không tìm thấy quy tắc.</p>}
    {matches.map(r => <article key={r.code} className="grid grid-cols-[130px_1fr] gap-3 border-t border-divider pt-3">
      <div><b className="mb-1 block text-brand">{r.code}</b><Badge level={r.level} /></div>
      <div><p className="font-semibold">{r.condition}</p><p className="mt-1 text-muted">{r.advice}</p></div>
    </article>)}
  </Card>;
}
