// Thẻ "Ngưỡng kiểm tra Thông tư 05" trong Cài đặt (đợt 4, QĐ-T81). Chỉ phần trăm được sửa; số tối thiểu cố định. C# kiểm lại rồi mới lưu.
import { useEffect, useState } from "react";
import type { Bridge } from "../bridge";
import { Button, Card, Dialog } from "../ui/controls";
import { formatThreshold as shown, parseThreshold as parse, thresholdError, type Threshold, type Thresholds } from "../work/thresholds";

const WHEN = { below: "Báo khi thấp hơn", above: "Báo khi cao hơn", change: "Báo khi thay đổi trên" } as const;
const UNIT: Record<string, string> = { "B4-08": "kết quả", "B4-09": "người đầu kỳ", "B3-06": "người", "B2-08": "lượt", "B8-04": "người" };
const least = (r: Threshold) => (r.compare === "change" ? `quý trước có từ ${r.minimum}` : `có từ ${r.minimum} ${UNIT[r.code] ?? ""}`.trim());
const fail = (e: unknown) => (e instanceof Error && e.message ? e.message : "Chưa đọc được ngưỡng.");

export function ThresholdsCard({ bridge }: { bridge: Bridge }) {
  const [saved, setSaved] = useState<Thresholds>();
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    let live = true;
    bridge.call<Thresholds>("tt05.thresholds").then(r => { if (live) setSaved(r); }, (e: unknown) => { if (live) setError(fail(e)); });
    return () => { live = false; };
  }, [bridge]);

  const send = async (payload: object, message: string) => {
    setBusy(true);
    setError("");
    setNote("");
    try {
      setSaved(await bridge.call<Thresholds>("tt05.setThresholds", payload));
      setDraft({});
      setNote(message);
    } catch (e) {
      setError(fail(e));
    } finally {
      setBusy(false);
      setRestoring(false);
    }
  };

  const rows = saved?.rows ?? [];
  const text = (r: Threshold) => draft[r.code] ?? shown(r.percent);
  const wrong = rows.filter(r => thresholdError(text(r), r));
  const edited = rows.filter(r => parse(text(r)) !== r.percent);
  const changed = rows.filter(r => r.changed);
  const edit = (code: string, value: string) => { setNote(""); setDraft(d => ({ ...d, [code]: value })); };

  return <>
    {note && <div role="status" className="fade-in flex items-center gap-3 rounded-[12px] bg-ok-wash px-4 py-3 text-body">
      <span className="flex-1">{note}</span><Button kind="link" onClick={() => setNote("")}>Đóng</Button>
    </div>}
    <Card title="Ngưỡng kiểm tra Thông tư 05">
      <p className="text-footnote text-muted">Ngưỡng dùng cho các phát hiện “Nên xem lại”. Đổi ngưỡng không đổi số liệu và không ảnh hưởng nhóm “Cần sửa”. Lưu riêng trên máy này.</p>
      {saved?.problems.map(p => <p key={p} role="alert" className="rounded-ctl bg-warn-wash px-4 py-3 text-body text-warn">{p}</p>)}
      {!saved && !error && <p className="text-body text-muted">Đang đọc ngưỡng…</p>}
      <form onSubmit={e => { e.preventDefault(); if (edited.length && !wrong.length) void send({ values: Object.fromEntries(edited.map(r => [r.code, parse(text(r))])) }, "Đã lưu ngưỡng. Màn Kiểm tra số liệu, tệp kết quả kiểm tra và Word tuyến Viện, Trung ương dùng ngưỡng mới."); }}>
        {rows.map(r => {
          const bad = thresholdError(text(r), r), value = parse(text(r)), differs = value !== r.defaultPercent, id = `nguong-${r.code}`;
          return <div key={r.code} className="grid grid-cols-[minmax(0,1fr)_11rem_7rem] items-center gap-x-5 border-t border-divider py-3.5 text-body">
            <div className="flex flex-col gap-1">
              <span className="text-callout font-semibold">{r.name}</span>
              <span className="text-footnote text-muted">{r.code} · Mặc định {shown(r.defaultPercent)}%</span>
              <span className="text-footnote text-muted">Chỉ xét khi {least(r)}. Đơn vị ít hơn không được cảnh báo, cần tự xem.</span>
              {differs && !bad && <span className="text-footnote font-semibold text-warn">{value === r.percent ? "Đã chỉnh, khác mặc định" : "Khác mặc định, chưa lưu"}</span>}
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={id} className="text-footnote text-muted">{WHEN[r.compare]}</label>
              <span className="flex items-center gap-2"><input id={id} aria-label={`${r.name}, ${WHEN[r.compare].toLowerCase()}, phần trăm`} aria-invalid={bad ? true : undefined} aria-describedby={bad ? id + "-loi" : undefined}
                inputMode="decimal" autoComplete="off" maxLength={8} disabled={busy} value={text(r)} onChange={e => edit(r.code, e.target.value)}
                className={`h-9 w-24 rounded-ctl bg-surface px-2.5 text-right text-body text-ink tabular-nums outline-none focus:shadow-[inset_0_0_0_2px_var(--color-brand)] ${bad ? "shadow-[inset_0_0_0_2px_var(--color-alarm)]" : "shadow-[inset_0_0_0_1px_var(--color-edge)]"}`} />%</span>
            </div>
            <span className="text-right">{(differs || bad) && <Button kind="link" disabled={busy} aria-label={`Về mặc định, ${r.name}`} onClick={() => edit(r.code, shown(r.defaultPercent))}>Về mặc định</Button>}</span>
            {bad && <p id={id + "-loi"} role="alert" className="col-span-full pt-1.5 text-right text-footnote text-alarm">{bad}</p>}
          </div>;
        })}
        {error && <p role="alert" className="pb-3 text-body text-alarm">{error}</p>}
        {saved && <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-divider pt-4">
          <span className={`flex-1 text-footnote ${wrong.length ? "text-alarm" : "text-muted"}`}>{wrong.length ? `Sửa ${wrong.length} ô báo lỗi rồi mới lưu được.`
            : changed.length ? `${changed.length}/${rows.length} ngưỡng khác mặc định. Tệp kết quả kiểm tra và Word tuyến Viện, Trung ương xuất từ máy này ghi rõ điều đó.` : "Tất cả ngưỡng đang ở mức mặc định."}</span>
          <Button disabled={busy || (!changed.length && !saved.problems.length)} onClick={() => setRestoring(true)}>Khôi phục mặc định</Button>
          <Button type="submit" kind="compact" busy={busy} disabled={!edited.length || wrong.length > 0}>Lưu</Button>
        </div>}
      </form>
    </Card>
    {restoring && <Dialog title="Khôi phục ngưỡng mặc định?" onClose={busy ? undefined : () => setRestoring(false)}>
      <p className="text-body">{changed.length ? `${changed.length} ngưỡng đã chỉnh sẽ trở về mức mặc định.` : "HEAD bỏ ngưỡng đã lưu bị hỏng và dùng mức mặc định."} Số liệu không đổi.</p>
      {changed.length > 0 && <ul className="rounded-ctl bg-surface-2 px-4 py-2 text-body">{changed.map(r => <li key={r.code} className="flex justify-between gap-4 py-1.5"><span>{r.name}</span>
        <span className="font-semibold whitespace-nowrap tabular-nums">{shown(r.percent)}% → {shown(r.defaultPercent)}%</span></li>)}</ul>}
      <div className="flex justify-end gap-2.5">
        <Button disabled={busy} onClick={() => setRestoring(false)}>Hủy</Button>
        <Button kind="compact" autoFocus busy={busy} onClick={() => void send({ reset: true }, "Đã khôi phục ngưỡng mặc định.")}>Khôi phục mặc định</Button>
      </div>
    </Dialog>}
  </>;
}
