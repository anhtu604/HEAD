// Viên lọc (`.pill` của concept) mở một bảng nổi bên dưới: bộ lọc nhiều mục, kỳ báo cáo, ngày chốt.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { onRadioKey, radioTabStop } from "./focus";
import { fold } from "../work/work";

type PillProps = {
  caption: string;
  value: string;
  title?: string | undefined;
  set?: boolean | undefined;
  disabled?: boolean | undefined;
  width?: number | undefined;
  align?: "left" | "right" | undefined;
  /** Viên co lại (giá trị cắt bằng …) khi hàng thiếu chỗ, thay vì đẩy viên khác xuống hàng. Rê chuột thấy đủ chữ. */
  shrink?: boolean | undefined;
  /** Chỉ hiện nhãn; giá trị vẫn có trong tên đọc của nút. */
  hideValue?: boolean | undefined;
  /** Nút chữ thay cho viên, chỉ có nhãn. */
  plain?: boolean | undefined;
  children: (close: () => void) => ReactNode;
};

export function PillMenu({ caption, value, title, set, disabled, width = 300, align = "left", shrink, hideValue, plain, children }: PillProps) {
  const [open, setOpen] = useState(false);
  // Bảng nổi lật sang phía kia khi phía đã chọn không đủ chỗ trong cửa sổ (viên ở mép phải khi cửa sổ hẹp hoặc viên trước đổi bề rộng).
  const [side, setSide] = useState(align);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();

  const updateSide = () => {
    if (!root.current) return;
    const r = root.current.getBoundingClientRect();
    const fitsLeft = r.left + width <= window.innerWidth - 12;
    const fitsRight = r.right - width >= 12;
    const next = align === "left" ? (fitsLeft || !fitsRight ? "left" : "right") : fitsRight || !fitsLeft ? "right" : "left";
    setSide((prev) => (prev === next ? prev : next));
  };

  useLayoutEffect(() => {
    if (!open) return;
    updateSide();
  });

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
    window.addEventListener("resize", updateSide);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", updateSide);
    };
  }, [open, align, width]);

  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  return (
    <div ref={root} className={`relative ${shrink ? "min-w-0 max-w-max flex-[1_1_200px]" : ""}`}>
      <button
        ref={trigger}
        type="button"
        disabled={disabled}
        title={title ?? (shrink ? value : undefined)}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={plain ? caption : `${caption}: ${value}`}
        onClick={() => {
          if (!open) updateSide();
          setOpen((v) => !v);
        }}
        className={plain ? "press inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-ctl px-1.5 text-body font-semibold text-brand hover:text-accent disabled:cursor-default disabled:opacity-50" : `press inline-flex min-h-9 max-w-full cursor-pointer items-center gap-2 rounded-pill bg-surface px-3.5 text-body disabled:cursor-default disabled:opacity-50 ${
          set ? "text-brand shadow-[inset_0_0_0_1.5px_var(--color-brand)]" : "shadow-[inset_0_0_0_1px_var(--color-edge)] hover:shadow-[inset_0_0_0_1px_var(--color-brand)]"
        }`}
      >
        {plain ? <>{caption}<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden><path d="m2 3.5 3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg></>
          : <span className={`text-footnote whitespace-nowrap ${set ? "text-brand/80" : "text-muted"}`}>{caption}</span>}
        {hideValue || plain ? null : <b className="max-w-[220px] truncate font-semibold">{value}</b>}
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
export type CheckGroupOption = { value: string; isMember: (value: string) => boolean };

/**
 * Danh sách đánh dấu nhiều mục có ô "Chọn tất cả" (kèm trạng thái nửa chọn) ở đầu danh sách và ô tìm (bỏ dấu) khi dài
 * hoặc khi searchAlways bật. Tham số thứ hai của onChange phân biệt bỏ chọn hết với chọn tất cả.
 */
export function CheckList({ label, options, selected, onChange, noneSelected, searchAlways, groupOption, note }: {
  label: string;
  options: CheckOption[];
  selected: string[];
  onChange: (values: string[], noneSelected?: boolean) => void;
  noneSelected?: boolean | undefined;
  searchAlways?: boolean | undefined;
  groupOption?: CheckGroupOption | undefined;
  note?: string | undefined;
}) {
  const [query, setQuery] = useState("");
  // Phân biệt UI "vừa bỏ chọn hết" (0 ô đánh dấu) với "đang lấy tất cả" (toàn bộ ô đánh dấu) khi selected = [].
  const [noneMode, setNoneMode] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const allRef = useRef<HTMLInputElement>(null);
  const searchable = Boolean(searchAlways) || options.length > 8;
  const shown = useMemo(() => {
    const q = fold(query);
    return q ? options.filter((o) => fold(`${o.label} ${o.hint ?? ""}`).includes(q)) : options;
  }, [options, query]);

  const effectiveNone = selected.length === 0 && (noneSelected ?? noneMode);
  const groupMembers = useMemo(
    () => (groupOption ? options.map((o) => o.value).filter((v) => groupOption.isMember(v)) : []),
    [options, groupOption],
  );
  const hasGroup = Boolean(groupOption && options.some((o) => o.value === groupOption.value));

  const checkedSet = useMemo(() => {
    if (selected.length === 0) {
      return effectiveNone ? new Set<string>() : new Set(options.map((o) => o.value));
    }
    const s = new Set(selected);
    if (hasGroup && groupOption && s.has(groupOption.value)) {
      for (const m of groupMembers) s.add(m);
    }
    return s;
  }, [selected, effectiveNone, options, hasGroup, groupOption, groupMembers]);

  const shownChecked = shown.filter((o) => checkedSet.has(o.value)).length;
  const allShownChecked = shown.length > 0 && shownChecked === shown.length;
  const indeterminate = shownChecked > 0 && shownChecked < shown.length;

  useEffect(() => {
    if (selected.length > 0) setNoneMode(false);
  }, [selected.length]);

  useEffect(() => {
    search.current?.focus();
  }, []);

  useEffect(() => {
    if (allRef.current) allRef.current.indeterminate = indeterminate;
  }, [indeterminate]);

  const syncGroup = (next: Set<string>, toggledValue?: string, checked?: boolean) => {
    if (!hasGroup || !groupOption) return;
    const gv = groupOption.value;
    if (toggledValue === gv) {
      for (const m of groupMembers) {
        if (checked) next.add(m);
        else next.delete(m);
      }
    } else if (groupMembers.length > 0) {
      if (groupMembers.every((m) => next.has(m))) next.add(gv);
      else next.delete(gv);
    }
  };

  const commit = (next: Set<string>) => {
    const ordered = options.map((o) => o.value).filter((v) => next.has(v));
    if (ordered.length === 0) {
      setNoneMode(true);
      onChange([], true);
      return;
    }
    setNoneMode(false);
    onChange(ordered.length === options.length ? [] : ordered);
  };

  const toggle = (v: string) => {
    const next = new Set(checkedSet);
    const willCheck = !next.has(v);
    if (willCheck) next.add(v);
    else next.delete(v);
    syncGroup(next, v, willCheck);
    commit(next);
  };

  const toggleAll = () => {
    const next = new Set(checkedSet);
    if (allShownChecked) {
      for (const o of shown) next.delete(o.value);
    } else {
      for (const o of shown) next.add(o.value);
    }
    syncGroup(next);
    commit(next);
  };

  const displayCount = useMemo(() => {
    if (selected.length === 0) return 0;
    if (hasGroup && groupOption && checkedSet.has(groupOption.value)) {
      return options.filter((o) => checkedSet.has(o.value) && !groupOption.isMember(o.value)).length;
    }
    return options.filter((o) => checkedSet.has(o.value)).length;
  }, [selected.length, hasGroup, groupOption, checkedSet, options]);

  const searching = query.trim().length > 0;

  return (
    <>
      {note ? <div className="border-b border-divider px-3.5 py-2 text-footnote text-muted">{note}</div> : null}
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
      {options.length > 0 ? (
        <div className="border-b border-divider px-1.5 py-1">
          <label className="flex cursor-pointer items-center gap-3 rounded-[10px] px-3 py-1.5 text-body font-semibold text-ink hover:bg-surface-2">
            <input
              ref={allRef}
              type="checkbox"
              checked={allShownChecked}
              onChange={toggleAll}
              className="size-4 flex-none cursor-pointer accent-[var(--color-brand)]"
            />
            <span className="flex-1 truncate">{searching ? "Chọn tất cả kết quả tìm" : "Chọn tất cả"}</span>
          </label>
        </div>
      ) : null}
      <div role="group" aria-label={label} className="max-h-[300px] overflow-y-auto p-1.5">
        {shown.length === 0 ? <div className="px-3 py-2.5 text-body text-muted">Không có mục nào khớp</div> : null}
        {shown.map((o) => {
          const on = checkedSet.has(o.value);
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
        <span className="text-footnote text-muted">
          {selected.length === 0 ? (effectiveNone ? "0 mục được chọn" : "Đang lấy tất cả") : `Đã chọn ${displayCount}`}
        </span>
        <button
          type="button"
          disabled={selected.length === 0 && !effectiveNone}
          onClick={() => {
            setNoneMode(false);
            onChange([]);
          }}
          className="press cursor-pointer text-footnote font-semibold text-brand disabled:cursor-default disabled:opacity-40"
        >
          Đặt lại
        </button>
      </div>
    </>
  );
}

/** Danh sách chọn một mục trong bảng nổi của viên lọc (chỉ số bản đồ, xã của danh sách hồ sơ). */
export function ChoiceList({ label, options, value, onPick }: { label: string; options: { id: string; label: string; disabled?: boolean; hint?: string }[]; value: string; onPick: (id: string) => void }) {
  const stop = radioTabStop(options, (o) => o.id === value, (o) => o.disabled);
  return (
    <div role="radiogroup" aria-label={label} onKeyDown={onRadioKey} className="flex max-h-[340px] flex-col overflow-y-auto p-1.5">
      {options.map((o, i) => {
        const on = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={i === stop ? 0 : -1}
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
