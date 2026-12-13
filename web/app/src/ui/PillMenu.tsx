// Viên lọc (`.pill` của concept) mở một bảng nổi bên dưới: bộ lọc nhiều mục, kỳ báo cáo, ngày chốt.
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { fold } from "../work/work";

type PillProps = {
  caption: string;
  value: string;
  set?: boolean | undefined;
  disabled?: boolean | undefined;
  width?: number | undefined;
  align?: "left" | "right" | undefined;
  children: (close: () => void) => ReactNode;
};

export function PillMenu({ caption, value, set, disabled, width = 300, align = "left", children }: PillProps) {
  const [open, setOpen] = useState(false);
  // Bảng nổi lật sang phía kia khi phía đã chọn không đủ chỗ trong cửa sổ (viên ở mép phải khi cửa sổ hẹp).
  const [side, setSide] = useState(align);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
        trigger.current?.focus();
      }
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  return (
    <div ref={root} className="relative">
      <button
        ref={trigger}
        type="button"
        disabled={disabled}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={`${caption}: ${value}`}
        onClick={() => {
          if (!open && root.current) {
            const r = root.current.getBoundingClientRect();
            const fitsLeft = r.left + width <= window.innerWidth - 12;
            const fitsRight = r.right - width >= 12;
            setSide(align === "left" ? (fitsLeft || !fitsRight ? "left" : "right") : fitsRight || !fitsLeft ? "right" : "left");
          }
          setOpen((v) => !v);
        }}
        className={`press inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-pill bg-surface px-3.5 text-body disabled:cursor-default disabled:opacity-50 ${
          set ? "text-brand shadow-[inset_0_0_0_1.5px_var(--color-brand)]" : "shadow-[inset_0_0_0_1px_var(--color-edge)] hover:shadow-[inset_0_0_0_1px_var(--color-brand)]"
        }`}
      >
        <span className={`text-footnote ${set ? "text-brand/80" : "text-muted"}`}>{caption}</span>
        <b className="max-w-[220px] truncate font-semibold">{value}</b>
      </button>
      {open ? (
        <div
          id={id}
          className={`fade-in absolute top-full z-40 mt-1.5 flex flex-col overflow-hidden rounded-[14px] bg-raised shadow-menu ring-1 ring-edge ${side === "right" ? "right-0" : "left-0"}`}
          style={{ width }}
        >
          {children(close)}
        </div>
      ) : null}
    </div>
  );
}

export type CheckOption = { value: string; label: string; hint?: string | null | undefined };

/** Danh sách đánh dấu nhiều mục, có ô tìm (bỏ dấu) khi dài. Không chọn mục nào nghĩa là tất cả. */
export function CheckList({ label, options, selected, onChange }: {
  label: string;
  options: CheckOption[];
  selected: string[];
  onChange: (values: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const searchable = options.length > 8;
  const shown = useMemo(() => {
    const q = fold(query);
    return q ? options.filter((o) => fold(o.label).includes(q)) : options;
  }, [options, query]);
  const chosen = new Set(selected);

  useEffect(() => {
    search.current?.focus();
  }, []);

  const toggle = (v: string) => onChange(chosen.has(v) ? selected.filter((s) => s !== v) : [...selected, v]);

  return (
    <>
      {searchable ? (
        <div className="border-b border-divider p-2">
          <input
            ref={search}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Gõ để tìm"
            aria-label={`Tìm trong ${label.toLocaleLowerCase("vi")}`}
            className="min-h-10 w-full rounded-[10px] bg-surface-2 px-3 text-body text-ink outline-none placeholder:text-muted/80 focus:shadow-[inset_0_0_0_2px_var(--color-brand)]"
          />
        </div>
      ) : null}
      <div role="group" aria-label={label} className="max-h-[300px] overflow-y-auto p-1.5">
        {shown.length === 0 ? <div className="px-3 py-2.5 text-body text-muted">Không có mục nào khớp</div> : null}
        {shown.map((o) => {
          const on = chosen.has(o.value);
          return (
            <label key={o.value} className="flex cursor-pointer items-center gap-3 rounded-[10px] px-3 py-2 text-body hover:bg-surface-2">
              <input type="checkbox" aria-label={o.label} checked={on} onChange={() => toggle(o.value)} className="size-4 flex-none cursor-pointer accent-[var(--color-brand)]" />
              <span className={`flex-1 truncate ${on ? "font-semibold text-brand" : "text-ink"}`}>{o.label}</span>
              {o.hint ? <span className="flex-none text-footnote text-muted">{o.hint}</span> : null}
            </label>
          );
        })}
      </div>
      <div className="flex items-center justify-between border-t border-divider px-4 py-2.5">
        <span className="text-footnote text-muted">{selected.length === 0 ? "Đang lấy tất cả" : `Đã chọn ${selected.length}`}</span>
        <button
          type="button"
          disabled={selected.length === 0}
          onClick={() => onChange([])}
          className="press cursor-pointer text-footnote font-semibold text-brand disabled:cursor-default disabled:opacity-40"
        >
          Bỏ chọn
        </button>
      </div>
    </>
  );
}

/** Danh sách chọn một mục trong bảng nổi của viên lọc (chỉ số bản đồ, xã của danh sách hồ sơ). */
export function ChoiceList({ label, options, value, onPick }: { label: string; options: { id: string; label: string; disabled?: boolean; hint?: string }[]; value: string; onPick: (id: string) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex max-h-[340px] flex-col overflow-y-auto p-1.5">
      {options.map((o) => {
        const on = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={o.disabled}
            onClick={() => onPick(o.id)}
            className={`flex min-h-10 cursor-pointer items-center gap-3 rounded-[10px] px-3 text-left text-body hover:bg-surface-2 disabled:cursor-default disabled:opacity-50 ${on ? "font-semibold text-brand" : "text-ink"}`}
          >
            <span aria-hidden className={`size-2 flex-none rounded-full ${on ? "bg-brand" : "bg-transparent"}`} />
            <span className="flex-1 truncate">{o.label}</span>
            {o.hint ? <span className="flex-none text-footnote font-normal text-muted">{o.hint}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
