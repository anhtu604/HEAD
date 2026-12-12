// Ô chọn một giá trị từ danh sách, có ô tìm (bỏ dấu) khi danh sách dài: tỉnh, xã, Viện trên màn Chọn tuyến.
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { fold } from "../work/work";

export type PickerOption = { value: string; label: string; hint?: string | undefined };

type Props = {
  label: string;
  value: string | null;
  options: PickerOption[];
  onChange: (value: string) => void;
  placeholder: string;
  disabled?: boolean | undefined;
  loading?: boolean | undefined;
};

/** Danh sách dài hơn mức này thì có ô tìm. */
const SEARCH_FROM = 8;

export function Picker({ label, value, options, onChange, placeholder, disabled, loading }: Props) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const searchable = options.length > SEARCH_FROM;
  const current = options.find((o) => o.value === value);

  const shown = useMemo(() => {
    const q = fold(query);
    return q ? options.filter((o) => fold(o.label).includes(q)) : options;
  }, [options, query]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const at = Math.max(0, shown.findIndex((o) => o.value === value));
    setActive(at);
    (searchable ? search.current : list.current)?.focus();
    // Chỉ chạy khi vừa mở: đưa dòng đang chọn vào tầm nhìn.
  }, [open]);

  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const close = () => {
    setOpen(false);
    setQuery("");
    trigger.current?.focus();
  };

  const pick = (o: PickerOption | undefined) => {
    if (!o) return;
    onChange(o.value);
    close();
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(shown.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      pick(shown[active]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  };

  return (
    <div ref={root} className="relative flex min-w-0 flex-col gap-1.5">
      <span id={id + "-label"} className="text-footnote text-muted">
        {label}
      </span>
      <button
        ref={trigger}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${current ? current.label : placeholder}`}
        onClick={() => setOpen((v) => !v)}
        className={`press flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 rounded-[12px] bg-surface px-4 text-left text-callout disabled:cursor-default disabled:opacity-50 ${
          open ? "shadow-[inset_0_0_0_2px_var(--color-brand)]" : "shadow-[inset_0_0_0_1px_var(--color-edge)] hover:shadow-[inset_0_0_0_1px_var(--color-brand)]"
        }`}
      >
        <span className={`truncate ${current ? "font-semibold text-ink" : "text-muted"}`}>
          {loading ? "Đang tải…" : current ? current.label : placeholder}
        </span>
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden className={`flex-none text-muted transition-transform ${open ? "rotate-180" : ""}`}>
          <path d="m3.5 5.5 3.5 3.5 3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open ? (
        <div className="fade-in absolute top-full right-0 left-0 z-40 mt-1.5 flex flex-col overflow-hidden rounded-[14px] bg-raised shadow-menu ring-1 ring-edge">
          {searchable ? (
            <div className="border-b border-divider p-2">
              <input
                ref={search}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActive(0);
                }}
                onKeyDown={onKey}
                placeholder="Gõ để tìm"
                aria-label={`Tìm trong ${label.toLocaleLowerCase("vi")}`}
                aria-controls={id + "-list"}
                aria-activedescendant={shown[active] ? `${id}-o${active}` : undefined}
                className="min-h-10 w-full rounded-[10px] bg-surface-2 px-3 text-body text-ink outline-none placeholder:text-muted/80 focus:shadow-[inset_0_0_0_2px_var(--color-brand)]"
              />
            </div>
          ) : null}
          <ul
            ref={list}
            id={id + "-list"}
            role="listbox"
            tabIndex={searchable ? -1 : 0}
            aria-labelledby={id + "-label"}
            aria-activedescendant={!searchable && shown[active] ? `${id}-o${active}` : undefined}
            onKeyDown={searchable ? undefined : onKey}
            className="max-h-[300px] overflow-y-auto p-1.5 outline-none"
          >
            {shown.length === 0 ? <li className="px-3 py-2.5 text-body text-muted">Không có mục nào khớp</li> : null}
            {shown.map((o, i) => {
              const selected = o.value === value;
              return (
                <li
                  key={o.value}
                  id={`${id}-o${i}`}
                  data-index={i}
                  role="option"
                  aria-selected={selected}
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(o)}
                  className={`flex cursor-pointer items-center gap-3 rounded-[10px] px-3 py-2 text-body ${i === active ? "bg-surface-2" : ""} ${selected ? "font-semibold text-brand" : "text-ink"}`}
                >
                  <span className="flex-1 truncate">{o.label}</span>
                  {o.hint ? <span className="flex-none text-footnote text-muted">{o.hint}</span> : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
