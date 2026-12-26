// Bảng nhập số ước tính quần thể (QĐ-T63). C# kiểm quyền, kiểm số và lưu; ở đây chỉ báo lỗi sớm cạnh ô và giữ số chưa lưu.
import { useEffect, useRef, useState } from "react";
import type { Bridge } from "../../bridge";
import { Button, Dialog } from "../../ui/controls";
import { NavIcon } from "../../ui/icons";

type Row = { group: string; name: string; file: string; hasFile: boolean; value: string; source: string; status: string };
export type EstimateSheet = { province: string; provinces: string[]; year: number; years: number[]; scope?: string | null; note?: string | null; rows: Row[] };
type Entry = { value: string; source: string };
type Place = { province: string; year: number };

export const NOT_A_NUMBER = "Nhập số nguyên lớn hơn 0. Chưa có số thì để trống.";
export const SOURCE_ONLY = "Nhập số ước tính hoặc xóa nguồn";

/** Lỗi của một hàng; cùng quy tắc với Tt05Estimates.TryRead ở C#. */
export function entryError({ value, source }: Entry): string | undefined {
  const text = value.replace(/[\u00a0\u202f]/g, " ").trim();
  if (!text) return source.trim() ? SOURCE_ONLY : undefined;
  const digits = text.replace(/[. ]/g, "");
  return /^(\d+|\d{1,3}([. ])\d{3}(\2\d{3})*)$/.test(text) && digits.length <= 12 && Number(digits) > 0 ? undefined : NOT_A_NUMBER;
}

/** Nút mở bảng nhập, dùng ở mọi chỗ báo thiếu số ước tính. */
export const EstimateButton = ({ onClick, small }: { onClick: () => void; small?: boolean }) => small
  ? <button type="button" onClick={onClick} className="press inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-ctl px-1 text-footnote font-semibold whitespace-nowrap text-brand hover:text-accent"><NavIcon name="pencil" size={15} />Nhập số ước tính</button>
  : <Button kind="compact" className="whitespace-nowrap" onClick={onClick}>Nhập số ước tính</Button>;

const box = "h-9 w-full min-w-0 rounded-ctl bg-surface px-2.5 text-body text-ink outline-none placeholder:text-muted/70 focus:shadow-[inset_0_0_0_2px_var(--color-brand)]";
const columns = "grid grid-cols-[minmax(0,1.25fr)_8rem_8.25rem_minmax(0,1.2fr)_2.75rem] gap-x-3.5";
const message = (e: unknown) => (e instanceof Error && e.message ? e.message : "Không đọc được số ước tính.");

export function Tt05Estimates({ bridge, start, onClose, onSaved }: { bridge: Bridge; start: Place; onClose: () => void; onSaved: () => void }) {
  const [place, setPlace] = useState(start);
  const [sheet, setSheet] = useState<EstimateSheet>();
  const [entries, setEntries] = useState<Record<string, Entry>>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [failure, setFailure] = useState<string>();
  const [busy, setBusy] = useState(false);
  /** Việc đang chờ người dùng quyết định vì còn số chưa lưu: "close" là đóng bảng. */
  const [waiting, setWaiting] = useState<Place | "close">();
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);

  useEffect(() => {
    let current = true;
    setSheet(undefined);
    setFailure(undefined);
    setTouched({});
    bridge.call<EstimateSheet>("tt05.estimates", place, { wait: "unbounded" }).then(s => {
      if (!current) return;
      setEntries(Object.fromEntries(s.rows.map(r => [r.group, { value: r.value, source: r.source }])));
      setSheet(s);
    }).catch(e => { if (current) setFailure(message(e)); });
    return () => { current = false; };
  }, [bridge, place]);

  const rows = sheet?.rows ?? [];
  const at = (r: Row): Entry => entries[r.group] ?? { value: r.value, source: r.source };
  const changed = (r: Row) => at(r).value.trim() !== r.value || at(r).source.trim() !== r.source;
  const dirty = rows.some(changed);
  const shown = (r: Row) => (touched[r.group] ? entryError(at(r)) : undefined);
  const wrong = rows.filter(shown).length;
  const edit = (r: Row, change: Partial<Entry>) => setEntries(all => ({ ...all, [r.group]: { ...at(r), ...change } }));

  const move = (next: Place | "close") => { if (next === "close") onClose(); else setPlace(next); };
  const ask = (next: Place | "close") => { if (busy) return; if (dirty) setWaiting(next); else move(next); };
  /** Lưu cả bảng rồi đi tiếp. Còn ô sai thì ở lại, hiện lỗi cạnh ô. */
  const save = async (next: Place | "close") => {
    setWaiting(undefined);
    if (!dirty) { move(next); return; }
    if (rows.some(r => entryError(at(r)))) { setTouched(Object.fromEntries(rows.map(r => [r.group, true]))); return; }
    setBusy(true);
    setFailure(undefined);
    try {
      await bridge.call("tt05.setEstimates", { ...place, rows: rows.map(r => ({ group: r.group, ...at(r) })) }, { wait: "unbounded" });
      if (!live.current) return;
      onSaved();
      move(next);
    } catch (e) {
      if (live.current) setFailure(message(e));
    } finally {
      if (live.current) setBusy(false);
    }
  };

  return <>
    <Dialog title="Nhập số ước tính" width={820} onClose={waiting ? undefined : () => ask("close")}>
      <form className="flex flex-col gap-3 text-body" onSubmit={e => { e.preventDefault(); void save("close"); }}>
        <p className="text-footnote text-muted">Số ước tính là mẫu số của độ bao phủ giảm hại. HEAD ưu tiên số nhập tay, không có mới dùng số trong tệp.</p>
        {sheet && <>
          <div className="flex flex-wrap items-end gap-3">
            {sheet.provinces.length > 1
              ? <label className="flex w-60 flex-col gap-1 text-footnote text-muted">Tỉnh
                <select className={`${box} shadow-[inset_0_0_0_1px_var(--color-edge)]`} value={sheet.province} onChange={e => ask({ ...place, province: e.target.value })}>
                  {!sheet.province && <option value="">Chọn tỉnh</option>}
                  {sheet.provinces.map(p => <option key={p}>{p}</option>)}
                </select></label>
              : <div className="flex w-60 flex-col gap-1 text-footnote text-muted">Tỉnh<span className="flex h-9 items-center text-body font-semibold text-ink">{sheet.province}</span></div>}
            <label className="flex w-28 flex-col gap-1 text-footnote text-muted">Năm
              <select className={`${box} shadow-[inset_0_0_0_1px_var(--color-edge)]`} value={sheet.year} onChange={e => ask({ ...place, year: Number(e.target.value) })}>
                {sheet.years.map(y => <option key={y}>{y}</option>)}
              </select></label>
          </div>
          {sheet.scope && <p className="text-footnote">{sheet.scope}</p>}
          {rows.length === 0 ? <p>Chọn tỉnh để nhập số ước tính.</p> : <div>
            <div className={`${columns} pb-1.5 text-footnote text-muted`}><span>Nhóm</span><span className="text-right">Số trong tệp</span><span className="text-right">Số nhập tay</span><span>Nguồn</span><span /></div>
            {rows.map(r => {
              const entry = at(r), error = shown(r), blur = () => setTouched(t => ({ ...t, [r.group]: true }));
              const hint = changed(r) ? "Chưa lưu." : r.status;
              return <div key={r.group} role="group" aria-label={r.name} className={`${columns} items-center border-t border-divider py-2`}>
                <span className="font-medium text-balance">{r.name}</span>
                <span className={r.hasFile ? "text-right tabular-nums" : `text-muted ${r.file.length > 14 ? "text-caption leading-tight" : "text-right text-footnote"}`}>{r.file}</span>
                <input aria-label={`Số nhập tay, ${r.name}`} aria-invalid={error ? true : undefined} inputMode="numeric" autoComplete="off" placeholder="Chưa nhập" value={entry.value} onBlur={blur} onChange={e => edit(r, { value: e.target.value })}
                  className={`${box} text-right tabular-nums ${error ? "shadow-[inset_0_0_0_2px_var(--color-alarm)]" : "shadow-[inset_0_0_0_1px_var(--color-edge)]"}`} />
                <input aria-label={`Nguồn, ${r.name}`} autoComplete="off" maxLength={200} placeholder="Không bắt buộc" title={entry.source || undefined} value={entry.source} onBlur={blur} onChange={e => edit(r, { source: e.target.value })}
                  className={`${box} shadow-[inset_0_0_0_1px_var(--color-edge)]`} />
                <button type="button" aria-label={`Xóa số nhập tay, ${r.name}`} disabled={!entry.value && !entry.source} onClick={() => edit(r, { value: "", source: "" })}
                  className="press min-h-8 cursor-pointer rounded-ctl text-footnote font-semibold text-brand hover:text-accent disabled:cursor-default disabled:opacity-40">Xóa</button>
                {error ? <p role="alert" className="col-span-3 col-start-3 pt-1 text-footnote text-alarm">{error}</p>
                  : hint && <p className="col-span-3 col-start-3 pt-1 text-caption text-muted">{hint}</p>}
              </div>;
            })}
          </div>}
          {wrong > 0 ? <p className="text-footnote text-alarm">Sửa {wrong} ô báo lỗi rồi mới lưu được. Các số khác vẫn giữ trong bảng.</p>
            : sheet.note && <p className="text-footnote text-muted">{sheet.note}</p>}
        </>}
        {!sheet && !failure && <p role="status">Đang đọc số ước tính…</p>}
        {failure && <p role="alert" className="text-alarm">{failure}</p>}
        <div className="flex justify-end gap-2.5">
          <Button onClick={() => ask("close")} disabled={busy}>Hủy</Button>
          <Button type="submit" kind="compact" busy={busy} disabled={!sheet || rows.length === 0 || wrong > 0}>Lưu</Button>
        </div>
      </form>
    </Dialog>
    {waiting && <Dialog title="Còn số chưa lưu" onClose={() => setWaiting(undefined)}>
      <p>Lưu các số vừa sửa của {sheet?.province}, năm {sheet?.year} trước khi {waiting === "close" ? "đóng bảng" : waiting.year !== place.year ? "đổi năm" : "đổi tỉnh"}?</p>
      <div className="flex flex-wrap justify-end gap-2.5">
        <Button onClick={() => setWaiting(undefined)}>Ở lại</Button>
        <Button onClick={() => { setWaiting(undefined); move(waiting); }}>Bỏ thay đổi</Button>
        <Button kind="compact" autoFocus onClick={() => void save(waiting)}>Lưu</Button>
      </div>
    </Dialog>}
  </>;
}
