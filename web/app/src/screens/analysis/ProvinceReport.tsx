// Báo cáo ba tuyến (G15, 4a, 4b): thẻ ở đầu màn Báo cáo và hộp thoại Xuất báo cáo, chọn được dạng tệp. C# kiểm quyền, xác định nguồn thiếu và dựng tệp;
// hộp thoại không gửi bộ lọc của màn hình. Dùng được khi máy chỉ có TT05 hoặc chỉ có HIV INFO.
import { useEffect, useState } from "react";
import type { Bridge } from "../../bridge";
import { Button, Card, Dialog } from "../../ui/controls";
import { ColumnMapping } from "../../work/ColumnMapping";
import { ImportFeedback } from "../../work/ImportFeedback";
import { savedMessage, type ExportResult } from "../../work/reports";
import { REPORT_PERIODS, type ProvinceCheck, type ProvinceQuery, type ProvinceSource } from "../../work/tt05Province";
import { useImport } from "../../work/useWork";
import type { DataList } from "../../work/work";

const field = "min-h-11 w-full min-w-0 rounded-ctl border border-edge bg-surface px-3 text-body font-semibold text-ink";
const link = "press min-h-7 w-fit cursor-pointer text-left font-semibold text-brand hover:text-accent disabled:cursor-default disabled:opacity-50";
const LEVEL = { ok: "bg-ok-wash text-ok", part: "bg-warn-wash text-warn", none: "bg-warn-wash text-warn" } as const;
/** Dạng tệp gửi cho C#, tên gọi, đuôi tệp và chỗ liệt kê phát hiện trong tệp. */
const FORMATS = { word: ["Word", ".docx", "nêu ở mục V của báo cáo"], excel: ["Excel", ".xlsx", "nêu ở trang Cần rà soát của tệp"], pptx: ["PowerPoint", ".pptx", "nêu ở trang cuối của tệp"] } as const;
type Format = keyof typeof FORMATS;
const message = (e: unknown) => (e instanceof Error && e.message ? e.message : "Không kiểm tra được nguồn số liệu.");

export function ProvinceReportCard({ tier, onWord, onGoals }: { tier: "TINH" | "VIEN" | "TW"; onWord: () => void; onGoals: () => void }) {
  const own = tier === "TINH";
  return <Card title={`Báo cáo công tác phòng, chống HIV/AIDS ${own ? "của tỉnh" : tier === "TW" ? "toàn quốc" : "khu vực"}`} aside={<div className="flex flex-wrap gap-2.5">
    <Button onClick={onGoals}>{own ? "Chỉ tiêu và số ước tính" : "Số ước tính theo tỉnh"}</Button>
    <Button kind="compact" onClick={onWord}>Xuất báo cáo</Button>
  </div>}>
    <p className="text-footnote text-muted">{own ? "Nguồn: TT05 quý, TT05 năm, HIV INFO, chỉ tiêu và số ước tính." : "Gộp số của các tỉnh từ TT05 quý, HIV INFO và số người nhiễm ước tính của từng tỉnh."} Thiếu nguồn nào thì mục đó để trống và ghi rõ cần tệp gì.</p>
  </Card>;
}

type Props = {
  bridge: Bridge; data: DataList; onDataChanged: () => void; onClose: () => void;
  onSources: () => void; onGoals: () => void; onFlags: (file: number | undefined) => void;
};

export function ProvinceWordDialog({ bridge, data, onDataChanged, onClose, onSources, onGoals, onFlags }: Props) {
  const [query, setQuery] = useState<ProvinceQuery>({});
  const [state, setState] = useState<{ key: string; check?: ProvinceCheck; error?: string }>({ key: "" });
  const [format, setFormat] = useState<Format>("word");
  const [formatName, ending, flagsAt] = FORMATS[format];
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<{ text: string | null; error?: string }>({ text: null });
  const [badCut, setBadCut] = useState(false);
  const imports = { quarterly: useImport(bridge, "tt05", onDataChanged), annual: useImport(bridge, "tt05year", onDataChanged), hiv: useImport(bridge, "hivinfo", onDataChanged) };
  const all = Object.values(imports);
  const imp = all.find(i => i.busy) ?? all.find(i => i.mapping || i.error || i.outcome) ?? imports.quarterly;
  const stamp = data.datasets.filter(d => d.active).map(d => `${d.id}:${d.columnRevision ?? ""}`).sort().join();
  const key = JSON.stringify([query, stamp]);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    bridge.call<ProvinceCheck>("tt05.provinceCheck", query, { wait: "unbounded" })
      .then(check => { if (live) setState({ key, check }); }, e => { if (live) setState(old => ({ ...old, key, error: message(e) })); });
    return () => { live = false; };
  }, [bridge, key, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  const { check } = state;
  const loading = state.key !== key;
  const error = loading ? undefined : state.error;
  const busy = saving || imp.busy;
  const set = (next: ProvinceQuery) => { setSaved({ text: null }); setBadCut(false); setQuery(next); };
  const close = busy ? undefined : onClose;
  const hasHiv = data.datasets.some(d => d.active && d.kind === "hivinfo");

  const act = (s: ProvinceSource) => {
    if (s.id === "goals") onGoals();
    // Nạp danh sách ca sẽ thay tệp đang dùng: đã có tệp thì sang Nguồn dữ liệu để người dùng tự quyết định.
    else if (s.id === "hiv" && hasHiv) onSources();
    else { all.forEach(i => i.dismiss()); setSaved({ text: null }); void imports[s.id].run(s.id === "hiv" ? "replace" : "append"); }
  };
  const save = async () => {
    if (!check) return;
    setSaving(true);
    setSaved({ text: null });
    try {
      const { year, months, cut } = check;
      setSaved({ text: savedMessage(await bridge.call<ExportResult>("tt05.exportProvince", { year, months, cut, format }, { wait: "unbounded" })) });
    } catch (e) {
      setSaved({ text: null, error: e instanceof Error ? e.message : String(e) });
    } finally {
      setSaving(false);
    }
  };

  return <>
    <Dialog title="Xuất báo cáo" width={920} onClose={imp.mapping ? undefined : close}>
      <div className="flex flex-col gap-4 text-body">
        <p className="-mt-3">Báo cáo công tác phòng, chống HIV/AIDS{check ? ` ${check.region ? "" : "· "}${check.place} ${check.province}`.replace(/ +/g, " ") : ""}</p>
        {!check && !error && <p role="status">Đang kiểm tra nguồn số liệu…</p>}
        {check && <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="flex flex-col gap-1 text-footnote text-muted">Năm
              <select className={field} disabled={busy} value={query.year ?? check.year} onChange={e => set({ year: Number(e.target.value), months: query.months ?? check.months })}>
                {check.years.map(y => <option key={y}>{y}</option>)}
              </select></label>
            <label className="flex flex-col gap-1 text-footnote text-muted">Kỳ báo cáo
              <select className={field} disabled={busy} value={query.months ?? check.months} onChange={e => set({ year: query.year ?? check.year, months: Number(e.target.value) })}>
                {REPORT_PERIODS.map(([months, name]) => <option key={months} value={months}>{name}</option>)}
              </select></label>
            <label className="flex flex-col gap-1 text-footnote text-muted lg:order-last">Dạng tệp
              <select className={field} disabled={busy} value={format} onChange={e => { setSaved({ text: null }); setFormat(e.target.value as Format); }}>
                {Object.entries(FORMATS).map(([id, [name]]) => <option key={id} value={id}>{name}</option>)}
              </select></label>
            <CutField key={`${check.year}-${check.months}-${check.cut}`} check={check} disabled={busy} onBad={setBadCut} onPick={cut => set({ year: check.year, months: check.months, cut })} />
          </div>
          <p className="rounded-ctl bg-go-wash px-4 py-3">{check.region ? `Xuất đủ các tỉnh của ${check.province}` : "Xuất toàn tỉnh"}, bỏ qua bộ lọc trên màn hình. {check.quarterEnd}</p>
          <div className={`flex flex-col gap-3 transition-opacity ${loading ? "opacity-60" : ""}`} aria-busy={loading}>
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-headline font-semibold">Nguồn số liệu</h3>
              <button type="button" className={link} disabled={busy} onClick={onSources}>Quản lý tệp →</button>
            </div>
            <table className="w-full border-collapse text-left">
              <thead className="bg-surface-2 text-footnote text-muted"><tr>
                <th className="w-[21%] px-3 py-2 font-semibold">Nguồn</th><th className="w-[24%] px-3 py-2 font-semibold">Tình trạng</th><th className="px-3 py-2 font-semibold">Phần để trống và cách bổ sung</th>
              </tr></thead>
              <tbody>{check.sources.map(s => <tr key={s.id} className="border-t border-divider align-top">
                <td className="px-3 py-2.5">{s.name}</td>
                <td className="px-3 py-2.5"><span className={`inline-block rounded-ctl px-2.5 py-1 text-footnote font-semibold ${LEVEL[s.level]}`}>{s.state}</span></td>
                <td className="px-3 py-2.5"><span className="block">{s.note}</span>
                  {s.action && <button type="button" className={link} disabled={busy} onClick={() => act(s)}>{s.action}</button>}</td>
              </tr>)}</tbody>
            </table>
            {(check.flags > 0 || check.sources.some(s => s.level !== "ok")) && check.ready && <div className="flex items-start justify-between gap-4 rounded-ctl bg-warn-wash px-4 py-3 text-warn">
              <span className="flex flex-col gap-0.5">
                {check.flags > 0 && <b>{check.flags} phát hiện “Cần sửa” trong số liệu {check.region ? `các tỉnh, ${flagsAt}` : "dùng cho báo cáo"}</b>}
                <span>Vẫn có thể xuất {formatName}. {format === "word" ? "Các mục thiếu số liệu sẽ có ghi chú dưới bảng." : format === "excel" ? "Ô thiếu số để trống và có ghi chú." : "Chỗ thiếu số ghi rõ chưa có số và lý do."}</span>
              </span>
              {check.flags > 0 && <button type="button" className={`${link} whitespace-nowrap`} disabled={busy} onClick={() => onFlags(check.flagFile ?? undefined)}>Xem chi tiết →</button>}
            </div>}
            {!check.ready && <p role="status" className="rounded-ctl bg-warn-wash px-4 py-3 text-warn">Chưa có nguồn nào để lập báo cáo. Nạp tệp TT05{check.region ? "" : ", báo cáo năm"} hoặc HIV INFO.</p>}
            <p className="text-footnote text-muted">{check.manual}</p>
          </div>
        </>}
        {error && <p role="alert" className="text-alarm">{error} <button type="button" className={link} onClick={() => { setState(old => ({ key: "", ...(old.check ? { check: old.check } : {}) })); setQuery({}); setAttempt(a => a + 1); }}>Thử lại</button></p>}
        <ImportFeedback error={imp.error} outcome={imp.outcome} onDismiss={imp.dismiss} showMapping />
        <div className="flex flex-wrap items-center gap-2.5 border-t border-divider pt-4">
          <span role="status" className="min-w-0 flex-1 text-footnote text-muted [overflow-wrap:anywhere]">
            {saved.error ? <span className="text-alarm">Không lưu được tệp: {saved.error}</span> : saved.text ? <span className="text-ok">{saved.text}</span> : imp.busy ? "Đang đọc tệp…" : check?.fileName.replace(/\.docx$/, ending)}
          </span>
          <Button className="min-h-10" onClick={onClose} disabled={busy}>{saved.text ? "Đóng" : "Hủy"}</Button>
          <Button kind="compact" className="min-h-10 px-5" busy={saving} disabled={!check?.ready || loading || !!error || badCut || imp.busy} onClick={() => void save()}>{saving ? "Đang lập tệp" : `Xuất ${formatName}`}</Button>
        </div>
      </div>
    </Dialog>
    {imp.mapping && <ColumnMapping key={imp.mapping.pending} view={imp.mapping} onCancel={imp.cancelMapping} onSubmit={imp.applyMapping} />}
  </>;
}

/** Ngày chốt HIV INFO. Gõ dở hoặc ngoài khoảng cho phép thì chưa gửi. */
function CutField({ check, disabled, onBad, onPick }: { check: ProvinceCheck; disabled: boolean; onBad: (bad: boolean) => void; onPick: (cut: string) => void }) {
  const [value, setValue] = useState(check.cut);
  const fits = value >= check.cutMin && value <= check.cutMax;
  const vi = (iso: string) => iso.split("-").reverse().join("/");
  const send = () => { if (fits && value !== check.cut) onPick(value); };
  return <label className="flex flex-col gap-1 text-footnote text-muted">Chốt HIV INFO
    <input type="date" className={`${field} disabled:opacity-55`} disabled={disabled || !check.hasHiv} min={check.cutMin} max={check.cutMax} value={value} aria-invalid={!fits || undefined}
      onChange={e => { const v = e.target.value; setValue(v); onBad(v < check.cutMin || v > check.cutMax); }} onBlur={send} onKeyDown={e => { if (e.key === "Enter") send(); }} />
    {!fits && <span role="alert" className="text-alarm">Chọn ngày từ {vi(check.cutMin)} đến {vi(check.cutMax)}.</span>}
  </label>;
}
