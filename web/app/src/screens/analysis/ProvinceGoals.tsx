// Màn Chỉ tiêu và số ước tính của tuyến Tỉnh (G13), mở từ màn Báo cáo. Viện, Trung ương dùng cùng màn nhưng chỉ có số người nhiễm
// ước tính, mỗi tỉnh một dòng (4a). Mọi thẻ dùng chung một lệnh lưu; tệp Excel phải qua thẻ
// "Kiểm tra trước khi lưu". C# kiểm quyền, kiểm từng số rồi ghi một lần.
import { Fragment, useCallback, useEffect, useState } from "react";
import type { Bridge } from "../../bridge";
import { Button, Card, Dialog } from "../../ui/controls";
import { NavIcon } from "../../ui/icons";
import { savedMessage, type ExportResult } from "../../work/reports";
import { chosenItems, itemId, joined, type GoalChange, type GoalKind, type Goals, type GoalsImport, type StoredGoal, type StoredPlhiv } from "../../work/tt05Province";
import { entryError, SOURCE_ONLY } from "./Tt05Estimates";

const TABS = [["target", "Chỉ tiêu năm"], ["plhiv", "Số người nhiễm ước tính"], ["group", "Ước tính 4 nhóm nguy cơ"]] as const;
const box = "h-9 w-full min-w-0 rounded-ctl bg-surface px-2.5 text-body text-ink outline-none placeholder:text-muted/70 focus:shadow-[inset_0_0_0_2px_var(--color-brand)]";
const edge = "shadow-[inset_0_0_0_1px_var(--color-edge)]";
const head = "bg-surface-2 text-footnote text-muted [&_th]:px-3 [&_th]:py-2 [&_th]:font-semibold";
const cell = "border-t border-divider [&_td]:px-3 [&_td]:py-2.5";
const fail = (e: unknown) => (e instanceof Error && e.message ? e.message : "Không đọc được số đã lưu.");
type Review = Exclude<GoalsImport, { cancelled: true }>;
/** Một dòng sửa tay. */
type Line = { key: string; year: number | null; label: string; value: string; source: string };

const at = (list: StoredGoal[], year: number | null, key?: string) => list.find(g => g.year === year && (key === undefined || g.key === key));

export function ProvinceGoals({ bridge, onBack, onSaved }: { bridge: Bridge; onBack: () => void; onSaved: () => void }) {
  const [goals, setGoals] = useState<Goals>();
  const [error, setError] = useState<string>();
  const [picked, setTab] = useState<GoalKind>("target");
  const [year, setYear] = useState<number>();
  const [editing, setEditing] = useState(false);
  const [review, setReview] = useState<Review>();
  const [busy, setBusy] = useState<"file" | "template">();
  const [round, setRound] = useState(0);
  const [note, setNote] = useState<{ text: string; bad?: boolean }>();

  const load = useCallback(() => {
    setError(undefined);
    bridge.call<Goals>("tt05.goals", {}).then(setGoals, e => setError(fail(e)));
  }, [bridge]);
  useEffect(load, [load]);

  const store = async (items: GoalChange[]) => {
    const next = await bridge.call<Goals>("tt05.saveGoals", { items }, { wait: "unbounded" });
    setGoals(next);
    onSaved();
  };
  const work = (kind: "file" | "template", run: () => Promise<void>) => {
    setBusy(kind);
    setNote(undefined);
    run().catch((e: unknown) => setNote({ text: e instanceof Error ? e.message : String(e), bad: true })).finally(() => setBusy(undefined));
  };
  const template = () => work("template", async () => {
    const text = savedMessage(await bridge.call<ExportResult>("tt05.goalsTemplate", goals?.region ? { year: year ?? goals.year } : {}, { wait: "unbounded" }));
    if (text) setNote({ text });
  });
  const pick = () => work("file", async () => {
    const reply = await bridge.call<GoalsImport>("tt05.goalsImport", {}, { wait: "unbounded" });
    if (reply.cancelled) return;
    setReview(reply);
    setRound(n => n + 1);
  });

  if (!goals) return <Card>
    {error ? <><p role="alert" className="text-alarm">{error}</p><div className="flex gap-2.5"><Button onClick={onBack}>Về Báo cáo</Button><Button onClick={load}>Thử lại</Button></div></> : <p role="status">Đang đọc số đã lưu…</p>}
  </Card>;

  const region = goals.region === true;
  const tab = region ? "plhiv" : picked;
  const shownYear = year ?? goals.year;
  const lines: Line[] = region
    ? (goals.provinces ?? []).map(({ name }) => { const s = at(goals.plhiv, shownYear, name); return { key: name, year: shownYear, label: name, value: s?.value ?? "", source: s?.source ?? "" }; })
    : tab === "target"
    ? goals.names.map((label, i) => ({ key: `${i + 1}`, year: shownYear, label, value: at(goals.targets, shownYear, `${i + 1}`)?.value ?? "", source: "" }))
    : tab === "group"
      ? goals.groupNames.map(g => { const s = at(goals.groups, shownYear, g.id); return { key: g.id, year: shownYear, label: g.name, value: s?.value ?? "", source: s?.source ?? "" }; })
      : [...goals.years.map(y => y as number | null), ...(at(goals.plhiv, null) ? [null] : [])]
        .map(y => { const s = at(goals.plhiv, y); return { key: "", year: y, label: y === null ? "Chưa ghi năm" : `Năm ${y}`, value: s?.value ?? "", source: s?.source ?? "" }; });
  const date = (l: Line) => (tab === "group" ? at(goals.groups, l.year, l.key) : at(goals.plhiv, l.year, region ? l.key : undefined))?.date ?? "";
  const clash = (l: Line) => (tab === "plhiv" ? goals.plhiv.find(g => g.year === l.year && (!region || g.key === l.key))?.conflict : undefined);
  const groupOf = (l: Line) => goals.provinces?.find(p => p.name === l.key)?.group ?? "";
  const usedOf = (l: Line) => goals.used?.find(u => u.year === l.year && u.key === l.key)?.text;
  const filled = lines.filter(l => l.value).length;
  const title = region ? "Số người nhiễm HIV ước tính theo tỉnh" : tab === "target" ? "11 chỉ tiêu được giao" : tab === "group" ? "Số người ước tính của 4 nhóm nguy cơ" : "Số người nhiễm HIV ước tính của tỉnh";

  return <div className="flex flex-col gap-4 text-body">
    <div className="flex flex-wrap items-start gap-3">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <button type="button" onClick={onBack} className="press flex min-h-8 w-fit cursor-pointer items-center gap-1.5 font-semibold text-brand hover:text-accent"><span aria-hidden>←</span>Về Báo cáo</button>
        <h2 className="text-title2 font-semibold">{region ? "Số ước tính theo tỉnh" : "Chỉ tiêu và số ước tính"}</h2>
        <p className="text-footnote text-muted">{region ? `Dùng cho ${lines.length} tỉnh, thành phố ${goals.province === "toàn quốc" ? "trên" : "của"} ${goals.province} theo địa giới hiện nay.` : `Dùng cho toàn tỉnh ${goals.province} theo địa giới hiện nay.`} {goals.scope ? `${goals.scope}.` : ""}</p>
      </div>
      <Button className="min-h-10" busy={busy === "template"} disabled={!!busy || !!review} onClick={template}>Tải tệp mẫu</Button>
      <Button kind="compact" className="min-h-10" busy={busy === "file"} disabled={!!busy || !!review && review.errors.length === 0} onClick={pick}>Nạp Excel</Button>
    </div>
    {note && <p role={note.bad ? "alert" : "status"} className={note.bad ? "text-alarm" : "text-ok"}>{note.text}</p>}
    {review && <ReviewCard key={round} review={review} onClose={() => setReview(undefined)} onSave={async items => {
      await store(items);
      setReview(undefined);
      setNote({ text: `Đã lưu ${items.length} số từ ${review.fileName}.` });
    }} />}
    {!region && <div className="flex flex-wrap gap-2" role="tablist" aria-label="Loại số">
      {TABS.map(([id, name]) => <Button key={id} role="tab" aria-selected={tab === id} kind={tab === id ? "compact" : "secondary"} onClick={() => { setTab(id); setNote(undefined); }}>{name}</Button>)}
    </div>}
    <Card>
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="text-headline font-semibold">{title}</h3>
        {(region || tab !== "plhiv") && <select aria-label="Năm" className={`h-9 w-32 flex-none rounded-ctl bg-surface px-2.5 text-body text-ink outline-none ${edge}`} value={shownYear} onChange={e => setYear(Number(e.target.value))}>
          {goals.years.map(y => <option key={y} value={y}>Năm {y}</option>)}
        </select>}
        {region && <span className="text-footnote text-muted">Đã có {filled}/{lines.length} tỉnh</span>}
        <span className="flex-1" />
        <Button disabled={!!review} onClick={() => { setNote(undefined); setEditing(true); }}><NavIcon name="pencil" size={15} />Sửa tay</Button>
      </div>
      {tab === "target" ? <table className="w-full border-collapse text-left">
        <thead className={head}><tr><th className="w-20">STT</th><th>Chỉ tiêu</th><th className="w-32 !text-right">Năm {shownYear - 1}</th><th className="w-32 !text-right">Năm {shownYear}</th></tr></thead>
        <tbody>{lines.map((l, i) => <tr key={l.key} className={cell}>
          <td className="text-muted">{`${i + 1}`.padStart(2, "0")}</td><td>{l.label}</td>
          <td className="text-right tabular-nums">{at(goals.targets, shownYear - 1, l.key)?.value ?? "—"}</td><td className="text-right font-semibold tabular-nums">{l.value || "—"}</td>
        </tr>)}</tbody>
      </table> : <table className="w-full border-collapse text-left">
        <thead className={head}><tr><th>{region ? "Tỉnh, thành phố" : tab === "group" ? "Nhóm" : "Năm"}</th><th className="w-36 !text-right">Số ước tính</th><th className="w-[38%]">Nguồn</th><th className="w-32">Ngày nhập</th></tr></thead>
        <tbody>{lines.map((l, i) => <Fragment key={l.key + l.year}>
          {region && groupOf(l) && groupOf(l) !== (i > 0 ? groupOf(lines[i - 1]!) : "") && <tr className={`${cell} bg-surface-2 font-semibold`}><th colSpan={4} scope="colgroup" className="px-3 py-2 text-left">{groupOf(l)}</th></tr>}
          {clash(l) ? <Conflict label={l.label} conflict={clash(l)!} disabled={!!review}
          onKeep={async n => { await store([{ kind: "plhiv", year: n.year, key: region ? l.key : "", value: n.value, source: n.source ?? "" }]); setNote({ text: `Đã giữ số ${n.value}${region ? ` của ${l.key}` : ""}.` }); }} /> : <tr className={cell}>
          <td>{l.label}</td><td className="text-right font-semibold tabular-nums">{l.value || "—"}</td><td className="[overflow-wrap:anywhere]">{l.source || (l.value ? "Chưa ghi" : <span className="text-muted">{usedOf(l) ?? ""}</span>)}</td><td className="text-muted">{date(l)}</td>
        </tr>}</Fragment>)}</tbody>
      </table>}
      {tab === "plhiv" && goals.plhivParts.map(text => <p key={text} className="text-footnote">{text}</p>)}
      <p className="text-footnote text-muted">{tab === "target" ? "Tiến độ trong báo cáo chỉ tính khi chỉ tiêu cùng năm với số thực hiện."
        : tab === "group" ? "Dùng chung với bảng nhập ở màn Thông tư 05. Độ bao phủ giảm hại chỉ tính khi số ước tính cùng năm."
          : region ? "Mẫu số của mục tiêu 95 thứ nhất. Tỉnh chưa có số thì 95 thứ nhất của cả địa bàn để trống. Năm chưa có số thì báo cáo lấy năm gần nhất trước đó và ghi rõ năm."
            : "Dùng chung với chuỗi 95-95-95 ở màn Tình hình dịch. Báo cáo lấy số của năm báo cáo, chưa có thì lấy năm gần nhất trước đó và ghi rõ năm."}</p>
    </Card>
    {editing && <EditDialog title={tab === "target" ? `Chỉ tiêu năm ${shownYear}` : tab === "group" ? `Ước tính 4 nhóm nguy cơ, năm ${shownYear}` : `Số người nhiễm ước tính${region ? `, năm ${shownYear}` : ""}`}
      column={region ? "Tỉnh, thành phố" : tab === "target" ? "Chỉ tiêu" : tab === "group" ? "Nhóm" : "Năm"}
      kind={tab} lines={lines} onClose={() => setEditing(false)} onSave={async items => { await store(items); setEditing(false); setNote({ text: "Đã lưu." }); }} />}
  </div>;
}

/** Cùng một năm có các số khác nhau: hiện từng số kèm tên đã lưu, người dùng giữ lại một số. */
function Conflict({ label, conflict, disabled, onKeep }: { label: string; conflict: NonNullable<StoredPlhiv["conflict"]>; disabled: boolean; onKeep: (n: StoredGoal) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  const keep = (n: StoredGoal) => { setBusy(true); setFailure(undefined); onKeep(n).catch((e: unknown) => { setFailure(fail(e)); setBusy(false); }); };
  return <>
    <tr className={cell}><td>{label}</td><td colSpan={3} className="text-alarm"><span role="alert">{conflict.text} Báo cáo để trống 95 thứ nhất đến khi chọn.</span><span className="block text-footnote text-muted">Số không giữ sẽ bị thay.</span>{failure && <span role="alert" className="block">{failure}</span>}</td></tr>
    {conflict.numbers.map(n => <tr key={n.area} className="[&_td]:px-3 [&_td]:pb-2.5">
      <td className="!pl-6 text-footnote text-muted">{n.area}</td><td className="text-right font-semibold tabular-nums">{n.value}</td>
      <td className="[overflow-wrap:anywhere]">{n.source || "Chưa ghi"}{n.date && `, nhập ${n.date}`}</td>
      <td><Button aria-label={`Giữ số ${n.value}, ${n.area}`} disabled={disabled || busy} onClick={() => keep(n)}>Giữ số này</Button></td>
    </tr>)}
  </>;
}

function EditDialog({ title, column, kind, lines, onClose, onSave }: { title: string; column: string; kind: GoalKind; lines: Line[]; onClose: () => void; onSave: (items: GoalChange[]) => Promise<void> }) {
  const [draft, setDraft] = useState(lines);
  const [touched, setTouched] = useState<Record<number, boolean>>({});
  const [failure, setFailure] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const sourced = kind !== "target";
  const changed = draft.filter((l, i) => l.value.trim() !== lines[i]!.value || l.source.trim() !== lines[i]!.source);
  const wrong = draft.filter((l, i) => touched[i] && entryError(l)).length;
  const edit = (i: number, change: Partial<Line>) => setDraft(all => all.map((l, n) => (n === i ? { ...l, ...change } : l)));
  const leave = () => { if (busy) return; if (changed.length) setLeaving(true); else onClose(); };
  const save = async () => {
    setLeaving(false);
    if (!changed.length) { onClose(); return; }
    if (draft.some(l => entryError(l))) { setTouched(Object.fromEntries(draft.map((_, i) => [i, true]))); return; }
    setBusy(true);
    setFailure(undefined);
    try {
      await onSave(changed.map(({ key, year, value, source }) => ({ kind, year, key, value, source })));
    } catch (e) {
      setFailure(fail(e));
      setBusy(false);
    }
  };
  const columns = `grid items-center gap-x-3.5 ${sourced ? "grid-cols-[minmax(0,1fr)_8.5rem_minmax(0,1.2fr)]" : "grid-cols-[minmax(0,1fr)_9rem]"}`;
  return <>
    <Dialog title={title} width={sourced ? 760 : 620} onClose={leaving ? undefined : leave}>
      <form className="flex flex-col gap-3 text-body" onSubmit={e => { e.preventDefault(); void save(); }}>
        <p className="text-footnote text-muted">Chưa có số thì để trống. Xóa số trong ô rồi lưu là xóa số đã lưu.</p>
        <div>
          <div className={`${columns} pb-1.5 text-footnote text-muted`}><span>{column}</span><span className="text-right">Số</span>{sourced && <span>Nguồn</span>}</div>
          {draft.map((l, i) => {
            const error = touched[i] ? entryError(l) : undefined, blur = () => setTouched(t => ({ ...t, [i]: true }));
            return <div key={l.key + l.year} className={`${columns} border-t border-divider py-1.5`}>
              <span>{l.label}</span>
              <input aria-label={`Số, ${l.label}`} aria-invalid={error ? true : undefined} inputMode="numeric" autoComplete="off" placeholder="Chưa nhập" value={l.value} onBlur={blur}
                onChange={e => edit(i, { value: e.target.value })} className={`${box} text-right tabular-nums ${error ? "shadow-[inset_0_0_0_2px_var(--color-alarm)]" : edge}`} />
              {sourced && <input aria-label={`Nguồn, ${l.label}`} autoComplete="off" maxLength={200} placeholder="Không bắt buộc" title={l.source || undefined} value={l.source} onBlur={blur}
                onChange={e => edit(i, { source: e.target.value })} className={`${box} ${edge}`} />}
              {error && <p role="alert" className="col-span-full pt-1 text-right text-footnote text-alarm">{error === SOURCE_ONLY ? `${error}.` : error}</p>}
            </div>;
          })}
        </div>
        {failure && <p role="alert" className="text-alarm">{failure}</p>}
        <div className="flex items-center justify-end gap-2.5">
          {wrong > 0 && <span className="flex-1 text-footnote text-alarm">Sửa {wrong} ô báo lỗi rồi mới lưu được.</span>}
          <Button onClick={leave} disabled={busy}>Hủy</Button>
          <Button type="submit" kind="compact" busy={busy} disabled={wrong > 0}>Lưu</Button>
        </div>
      </form>
    </Dialog>
    {leaving && <Dialog title="Còn số chưa lưu" onClose={() => setLeaving(false)}>
      <p>Lưu các số vừa sửa trước khi đóng bảng?</p>
      <div className="flex flex-wrap justify-end gap-2.5">
        <Button onClick={() => setLeaving(false)}>Ở lại</Button>
        <Button onClick={onClose}>Bỏ thay đổi</Button>
        <Button kind="compact" autoFocus onClick={() => void save()}>Lưu</Button>
      </div>
    </Dialog>}
  </>;
}

function ReviewCard({ review, onClose, onSave }: { review: Review; onClose: () => void; onSave: (items: GoalChange[]) => Promise<void> }) {
  const [picks, setPicks] = useState<Record<string, "saved" | "file">>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  const { items, errors } = review;
  const conflicts = items.filter(i => i.conflict), fresh = items.filter(i => !i.conflict && !i.old), sources = items.filter(i => !i.conflict && i.old);
  const left = conflicts.filter(i => !picks[itemId(i)]).length;
  const chosen = chosenItems(items, picks);
  const all = (value: "saved" | "file") => setPicks(Object.fromEntries(conflicts.map(i => [itemId(i), value])));
  const save = async () => {
    setBusy(true);
    setFailure(undefined);
    try {
      await onSave(chosen);
    } catch (e) {
      setFailure(fail(e));
      setBusy(false);
    }
  };
  const summary = [fresh.length && `${fresh.length} số mới`, sources.length && `${sources.length} số chỉ đổi nguồn`, review.same && `${review.same} số giống số đã lưu`].filter(Boolean).join(", ");
  return <Card>
    <div className="flex flex-wrap items-center gap-3">
      <h3 className="text-headline font-semibold">{errors.length ? "Tệp có ô cần sửa" : "Kiểm tra trước khi lưu"}</h3>
      <span className="rounded-ctl bg-surface-2 px-2.5 py-1 text-footnote font-semibold [overflow-wrap:anywhere]">{review.fileName}</span>
      <span className="flex-1" />
      {review.years.length > 0 && <span className="text-footnote text-muted">Năm {joined(review.years)}</span>}
    </div>
    {errors.length > 0 ? <>
      <p role="alert" className="rounded-ctl bg-alarm-wash px-4 py-3 text-alarm">Có {errors.length} ô sai. HEAD chưa lưu số nào trong tệp. Sửa các ô dưới đây rồi nạp lại.</p>
      <table className="w-full border-collapse text-left">
        <thead className={head}><tr><th className="w-[30%]">Trang tính</th><th className="w-20">Ô</th><th>Cần sửa</th></tr></thead>
        <tbody>{errors.map((e, i) => <tr key={i} className={cell}><td>{e.sheet}</td><td className="font-semibold">{e.cell}</td><td>{e.message}</td></tr>)}</tbody>
      </table>
    </> : <>
      {conflicts.length > 0 && <>
        <p className="rounded-ctl bg-go-wash px-4 py-3">Có {conflicts.length} số khác với số đã lưu. Chọn số muốn dùng cho từng dòng.</p>
        <table className="w-full border-collapse text-left">
          <thead className={head}><tr><th className="w-[25%]">Trang tính và ô</th><th className="w-16">Năm</th><th>Nội dung</th>
            <th className="w-36">Số đã lưu{conflicts.length > 2 && <AllButton onClick={() => all("saved")} />}</th><th className="w-36">Số trong tệp{conflicts.length > 2 && <AllButton onClick={() => all("file")} />}</th><th className="w-[18%]">Nguồn mới</th></tr></thead>
          <tbody>{conflicts.map(i => <tr key={itemId(i)} className={cell} role="radiogroup" aria-label={`${i.name}, năm ${i.year}`}>
            <td>{i.sheet} · {i.cell}</td><td>{i.year}</td><td>{i.name}</td>
            {(["saved", "file"] as const).map(p => <td key={p}><label className="flex min-h-7 w-fit cursor-pointer items-center gap-2 tabular-nums">
              <input type="radio" name={itemId(i)} className="size-4 accent-brand" checked={picks[itemId(i)] === p} disabled={busy} onChange={() => setPicks(all => ({ ...all, [itemId(i)]: p }))} />{p === "saved" ? i.old : i.value}
            </label></td>)}
            <td className="[overflow-wrap:anywhere]">{i.source || (i.kind === "target" ? "" : "Chưa ghi")}</td>
          </tr>)}</tbody>
        </table>
      </>}
      {summary ? <p>{conflicts.length > 0 ? "Ngoài ra có " : "Tệp có "}{summary}.</p> : conflicts.length === 0 && <p>Tệp chưa có số nào.</p>}
      {fresh.length + sources.length > 0 && <details><summary className="press min-h-7 w-fit cursor-pointer font-semibold text-brand">Xem {fresh.length + sources.length} số này</summary>
        <table className="mt-2 w-full border-collapse text-left">
          <thead className={head}><tr><th className="w-[28%]">Trang tính và ô</th><th className="w-16">Năm</th><th>Nội dung</th><th className="w-32 !text-right">Số trong tệp</th><th className="w-[24%]">Nguồn</th></tr></thead>
          <tbody>{[...fresh, ...sources].map(i => <tr key={itemId(i)} className={cell}><td>{i.sheet} · {i.cell}</td><td>{i.year}</td><td>{i.name}</td><td className="text-right tabular-nums">{i.value}</td><td className="[overflow-wrap:anywhere]">{i.source}</td></tr>)}</tbody>
        </table></details>}
    </>}
    {failure && <p role="alert" className="text-alarm">{failure}</p>}
    <div className="flex flex-wrap items-center gap-2.5 border-t border-divider pt-3.5">
      <span className="min-w-0 flex-1 text-footnote text-muted">{errors.length ? "Số đã lưu trước đó giữ nguyên." : left > 0 ? `Chưa thay đổi dữ liệu. Còn ${left} dòng chưa chọn.` : "Chưa thay đổi dữ liệu. Ô trống trong tệp không xóa số đã lưu."}</span>
      <Button onClick={onClose} disabled={busy}>{errors.length || !items.length ? "Đóng" : "Hủy"}</Button>
      {!errors.length && items.length > 0 && <Button kind="compact" busy={busy} disabled={left > 0} onClick={() => (chosen.length ? void save() : onClose())}>Xác nhận và lưu</Button>}
    </div>
  </Card>;
}

const AllButton = ({ onClick }: { onClick: () => void }) => <button type="button" onClick={onClick} className="press block cursor-pointer text-caption font-semibold text-brand hover:text-accent">Chọn tất cả</button>;
