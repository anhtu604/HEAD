import { useEffect, useState } from "react";
import type { Bridge } from "../bridge";
import { Button, Card, Dialog } from "../ui/controls";
import { formatDate, formatNumber } from "./work";

export type Assignment = { column: string; field: string };
type MappingField = { key: string; label: string; group: string; required: boolean; column: string; columns?: string[] };
type MappingColumn = { name: string; filled: number; dateShare?: number; areaShare?: number };

export type MappingView = {
  needsMapping?: true;
  pending?: string;
  fileName: string;
  rows: number;
  columns: MappingColumn[];
  fields: MappingField[];
  missing: string[];
  manual?: Assignment[];
};

type MappingProps = {
  view: MappingView;
  onCancel: () => void;
  onSubmit: (manual: Assignment[], save: boolean, allowMissingDx: boolean) => Promise<void>;
};

const areaFields = new Set(["province", "provinceCode", "commune", "communeCode", "provinceDx", "provincePermanent", "communePermanent", "screeningProvince", "provinceNlm"]);
const dateFields = new Set(["dx", "arv", "death", "arvEnd", "updatedAt", "vlDate", "aidsDate", "transferSurveillanceDate", "dataEntryDate", "recentTestDate"]);
const groups = [["required", "Bắt buộc"], ["recommended", "Nên có"], ["other", "Khác"]] as const;

export function ColumnMapping({ view, onCancel, onSubmit }: MappingProps) {
  const [manual, setManual] = useState(view.manual ?? []);
  const [save, setSave] = useState(true);
  const [showOther, setShowOther] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const auto = (field: MappingField) => field.columns ?? (field.column ? [field.column] : []);
  const selected = (field: MappingField) => {
    const overrides = manual.filter(m => m.field === field.key).map(m => m.column);
    return overrides.length ? overrides : auto(field);
  };
  const owners = (column: string, except: string) =>
    view.fields.filter(f => f.key !== except && (selected(f).includes(column) || auto(f).includes(column)));
  const has = (key: string) => view.fields.some(f => f.key === key && selected(f).length > 0);
  const missing = [!has("province") && "province", !has("commune") && !has("communeCode") && "commune", !has("dx") && "dx"].filter(Boolean);
  const dxOptional = missing.length === 1 && missing[0] === "dx";
  const submit = async (allow: boolean) => {
    setBusy(true);
    setError(undefined);
    try {
      await onSubmit(manual, save, allow);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không áp dụng được cách ghép.");
    } finally {
      setBusy(false);
    }
  };
  const hints = (field: MappingField, column: MappingColumn | undefined) => {
    if (!column) return "—";
    const date = dateFields.has(field.key);
    const share = date ? column.dateShare : areaFields.has(field.key) ? column.areaShare : undefined;
    return (
      <>
        {formatNumber(column.filled)}/{formatNumber(view.rows)} ô có giá trị
        {share !== undefined && <div className={share < 0.5 ? "rounded bg-warn-wash px-2 py-1 text-ink" : ""}>
          {Math.round(share * 100)}% ô {date ? "đọc được ngày" : "khớp danh mục"}
          {share < 0.5 && <div>Cột này có vẻ không phải {field.label}.</div>}
        </div>}
      </>
    );
  };
  const used = new Set(view.fields.flatMap(selected));
  return (
    <Dialog title="Ghép cột" width={1020} onClose={busy ? undefined : onCancel}>
      <div className="flex max-h-[72vh] flex-col gap-4 overflow-y-auto px-1">
        <p className="text-callout font-semibold">{view.fileName}</p>
        {missing.length > 0 && <p className="text-alarm">Tệp thiếu {missing.length} cột bắt buộc. {missing.map(key => view.fields.find(f => f.key === key)?.label).join(", ")}.</p>}
        <table className="w-full table-fixed text-left text-body">
          <thead><tr className="border-b border-divider text-muted">
            <th scope="col" className="w-[28%] py-2">Trường HEAD</th>
            <th scope="col" className="w-[42%] py-2">Cột trong tệp</th>
            <th scope="col" className="w-[30%] py-2 pl-3">Gợi ý kiểm tra</th>
          </tr></thead>
          {groups.filter(([group]) => group !== "other" || showOther).map(([group, name]) => (
            <tbody key={group}>
              <tr><th colSpan={3} scope="colgroup" className="bg-surface-2 px-2 py-2 font-semibold">{name}</th></tr>
              {view.fields.filter(field => field.group === group).map(field => {
                const names = selected(field);
                const multiple = field.key === "arvEnd";
                const choices = multiple && names.length < 5 ? [...names, ""] : names.length ? names : [""];
                const locked = !!view.pending && auto(field).length > 0;
                return <tr key={field.key} className="border-b border-divider align-top">
                  <th scope="row" className={`py-2 pr-2 font-semibold ${missing.includes(field.key) ? "text-alarm" : ""}`}>{field.label}</th>
                  <td className="py-2">
                    {choices.map((current, index) => (
                      <select key={index} aria-label={multiple ? `${field.label} ${index + 1}` : field.label}
                        value={current} disabled={busy || locked}
                        className="mb-1 w-full rounded-lg border border-divider bg-surface-2 px-2 py-1.5"
                        onChange={event => {
                          const value = event.target.value;
                          const next = choices.map((item, i) => i === index ? value : item).filter(Boolean);
                          setManual(previous => [...previous.filter(m => m.field !== field.key),
                            ...next.filter(() => next.join("\n") !== auto(field).join("\n")).map(column => ({ column, field: field.key }))]);
                        }}>
                        <option value="">— Không có —</option>
                        {view.columns.map(column => {
                          const other = owners(column.name, field.key);
                          return <option key={column.name} value={column.name}
                            disabled={column.name !== current && (other.length > 0 || names.includes(column.name))}>
                            {column.name}{other.length ? ` (đang dùng cho ${other.map(f => f.label).join(", ")})` : ""}
                          </option>;
                        })}
                      </select>
                    ))}
                  </td>
                  <td className="py-2 pl-3 text-footnote text-muted">
                    {names.length ? names.map(name => <div key={name}>{hints(field, view.columns.find(c => c.name === name))}</div>) : "—"}
                  </td>
                </tr>;
              })}
            </tbody>
          ))}
        </table>
        <Button kind="link" onClick={() => setShowOther(!showOther)}>{showOther ? "Ẩn các trường khác" : "Hiện các trường khác"}</Button>
        <p className="text-footnote text-muted">Cột trong tệp chưa dùng: {view.columns.filter(c => !used.has(c.name)).map(c => c.name).join(", ") || "—"}</p>
        <label className="flex items-center gap-2 text-body">
          <input type="checkbox" checked={save} onChange={e => setSave(e.target.checked)} disabled={busy} />
          Lưu cách ghép cho các tệp cùng bộ tiêu đề
        </label>
        {error && <p role="alert" className="text-alarm">{error}</p>}
        <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 bg-raised py-2">
          <Button onClick={onCancel} disabled={busy}>Hủy</Button>
          {view.pending && dxOptional && <Button onClick={() => void submit(true)} disabled={busy}>Nạp tiếp, không có cột này</Button>}
          <Button kind="compact" busy={busy} disabled={busy || (missing.length > 0 && !(!view.pending && dxOptional && view.missing.includes("dx")))}
            onClick={() => void submit(false)}>{view.pending ? "Nạp với cách ghép này" : "Áp dụng"}</Button>
        </div>
      </div>
    </Dialog>
  );
}

type Saved = { id: string; columns: number; savedAt: string; manual: Assignment[]; labels: Record<string, string> };

export function SavedColumnMappings({ bridge }: { bridge: Bridge }) {
  const [items, setItems] = useState<Saved[]>();
  const [error, setError] = useState<string>();
  const [removing, setRemoving] = useState<string>();
  useEffect(() => {
    let cancelled = false;
    void bridge.call<Saved[]>("columns.saved.list").then(result => {
      if (!cancelled) setItems(result);
    }, () => { if (!cancelled) setError("Không đọc được cách ghép đã lưu."); });
    return () => { cancelled = true; };
  }, [bridge]);

  const remove = async (id: string) => {
    setRemoving(id);
    setError(undefined);
    try {
      await bridge.call("columns.saved.remove", { id });
      setItems(previous => previous?.filter(item => item.id !== id));
    } catch {
      setError("Không xóa được cách ghép đã lưu.");
    } finally {
      setRemoving(undefined);
    }
  };
  return <Card title="Cách ghép cột đã lưu">
    {error && <p role="alert">{error}</p>}
    {items?.length === 0 && <p className="text-muted">Chưa có cách ghép đã lưu.</p>}
    {items?.map(item => <div key={item.id} className="flex items-center justify-between gap-3 border-b border-divider py-2">
      <div>
        <div>{item.columns} cột · {formatDate(item.savedAt)}</div>
        {item.manual.map(pair => <div key={pair.column} className="text-footnote text-muted">{pair.column} → {item.labels[pair.field]}</div>)}
      </div>
      <Button kind="link" disabled={removing !== undefined} onClick={() => void remove(item.id)}>Xóa</Button>
    </div>)}
  </Card>;
}
