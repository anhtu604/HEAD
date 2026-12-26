// Thành phần dùng chung của HEAD 2.0 (thiết kế 12.2, concept P2). Chỉ tô màu bằng token trong index.css.
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { onRadioKey, radioTabStop, useModalFocus } from "./focus";

type ButtonKind = "primary" | "compact" | "secondary" | "danger" | "link";

const BUTTON: Record<ButtonKind, string> = {
  primary: "min-h-12 rounded-pill bg-brand px-6 text-callout font-semibold text-on-brand shadow-cta hover:shadow-cta-hover",
  compact: "min-h-9 rounded-pill bg-brand px-4 text-body font-semibold text-on-brand shadow-cta hover:shadow-cta-hover",
  secondary: "min-h-9 rounded-pill px-4 text-body font-semibold text-brand shadow-[inset_0_0_0_1px_var(--color-edge)] hover:bg-surface-2",
  danger: "min-h-12 rounded-pill bg-alarm px-6 text-callout font-semibold text-on-brand",
  link: "min-h-8 rounded-ctl px-1 text-body font-semibold text-brand hover:text-accent",
};

export function Button({ kind = "secondary", busy, className = "", children, disabled, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: ButtonKind; busy?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={`press inline-flex cursor-pointer items-center justify-center gap-2 disabled:cursor-default disabled:opacity-45 ${BUTTON[kind]} ${className}`}
    >
      {busy ? <Spinner /> : null}
      {children}
    </button>
  );
}

/** Hàng thẻ con của một màn. Phím Tab dừng ở thẻ đang mở, mũi tên chuyển thẻ, Enter hoặc phím cách mới mở. */
export function Tabs<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return (
    <div role="tablist" aria-label={label} onKeyDown={onRadioKey} className="flex flex-wrap gap-2">
      {options.map(([id, name]) => (
        <Button key={id} role="tab" aria-selected={id === value} tabIndex={id === value ? 0 : -1} kind={id === value ? "compact" : "secondary"} onClick={() => onChange(id)}>
          {name}
        </Button>
      ))}
    </div>
  );
}

function Spinner() {
  return (
    <svg className="size-4 animate-spin" viewBox="0 0 16 16" aria-hidden>
      <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeOpacity=".3" strokeWidth="2" />
      <path d="M14 8a6 6 0 0 0-6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/**
 * tone "auth": ô của các màn tài khoản (concept DangNhap, phong cách loop): nhãn đậm, ô nền màu trang cao 44 px, chữ 16 px,
 * viền xanh khi nhập. invalid: viền đỏ mà không hiện lỗi dưới ô (màn Mở khóa hiện lỗi dưới thẻ).
 */
type FieldProps = InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string | null; hint?: ReactNode; tone?: "auth"; invalid?: boolean };

/** Ô nhập có nhãn ở trên, lỗi hoặc gợi ý ở dưới. Ô mật khẩu có nút hiện/ẩn. */
export function Field({ label, error, hint, type = "text", className = "", tone, invalid, ...rest }: FieldProps) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const isPassword = type === "password";
  const bad = !!error || !!invalid;
  const auth = tone === "auth";
  return (
    <div className={`flex flex-col ${auth ? "gap-2" : "gap-1.5"} ${className}`}>
      <label htmlFor={id} className={auth ? "text-[13px] font-semibold text-ink" : "text-footnote text-muted"}>
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={isPassword && shown ? "text" : type}
          aria-invalid={bad ? true : undefined}
          aria-describedby={error || hint ? id + "-note" : undefined}
          className={
            auth
              ? `h-11 w-full rounded-[10px] border bg-canvas px-3.5 text-[16px] text-ink outline-none transition-[background-color,border-color,box-shadow] placeholder:text-muted/70 focus:bg-surface focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-brand)_18%,transparent)] disabled:opacity-55 ${
                  bad ? "border-alarm" : "border-edge focus:border-brand"
                } ${isPassword ? "pr-12" : ""}`
              : `min-h-12 w-full rounded-[12px] bg-surface px-4 text-headline text-ink outline-none transition-shadow placeholder:text-muted/70 focus:shadow-[inset_0_0_0_2px_var(--color-brand)] disabled:opacity-55 ${
                  bad ? "shadow-[inset_0_0_0_2px_var(--color-alarm)]" : "shadow-[inset_0_0_0_1px_var(--color-edge)]"
                } ${isPassword ? "pr-12" : ""}`
          }
          {...rest}
        />
        {isPassword ? (
          <button
            type="button"
            onClick={() => setShown((v) => !v)}
            aria-label={shown ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
            aria-pressed={shown}
            className={
              auth
                ? "absolute inset-y-0 right-0 grid w-11 cursor-pointer place-items-center rounded-[10px] text-muted transition-colors hover:text-brand"
                : "press absolute top-1/2 right-2 grid size-9 -translate-y-1/2 cursor-pointer place-items-center rounded-pill text-muted hover:bg-surface-2"
            }
          >
            <EyeIcon off={shown} />
          </button>
        ) : null}
      </div>
      {error ? (
        <span id={id + "-note"} role="alert" className="text-footnote text-alarm">
          {error}
        </span>
      ) : hint ? (
        <span id={id + "-note"} className="text-footnote text-muted">
          {hint}
        </span>
      ) : null}
    </div>
  );
}

function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
      <path d="M1.5 9S4.2 3.5 9 3.5 16.5 9 16.5 9 13.8 14.5 9 14.5 1.5 9 1.5 9Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <circle cx="9" cy="9" r="2.4" fill="none" stroke="currentColor" strokeWidth="1.5" />
      {off ? <path d="m3 15 12-12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /> : null}
    </svg>
  );
}

/** Công tắc bật/tắt; nhãn và mô tả nằm cùng một vùng bấm. */
export function Switch({ checked, onChange, label, description, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="press flex w-full cursor-pointer items-center gap-4 rounded-[14px] bg-surface-2 px-4 py-3 text-left disabled:cursor-default disabled:opacity-60"
    >
      <span className="flex flex-1 flex-col gap-0.5">
        <span className="text-callout font-semibold">{label}</span>
        {description ? <span className="text-footnote text-muted">{description}</span> : null}
      </span>
      <span className={`relative h-7 w-[46px] flex-none rounded-pill transition-colors ${checked ? "bg-brand" : "bg-surface-3"}`}>
        <span className={`absolute top-[3px] size-[22px] rounded-pill bg-white shadow-[0_1px_3px_rgba(0,0,0,.25)] transition-[left] ${checked ? "left-[21px]" : "left-[3px]"}`} />
      </span>
    </button>
  );
}

export type SegmentOption<T extends string | number> = { value: T; label: string; icon?: ReactNode };

/** Điều khiển phân đoạn dùng chung (Segmented của PulseCheck). */
export function Segmented<T extends string | number>({ value, options, onChange, label, disabled }: { value: T; options: SegmentOption<T>[]; onChange: (v: T) => void; label: string; disabled?: boolean }) {
  const stop = radioTabStop(options, (o) => o.value === value);
  return (
    <div role="radiogroup" aria-label={label} onKeyDown={onRadioKey} className="inline-flex rounded-pill bg-surface-2 p-[3px]">
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={i === stop ? 0 : -1}
            disabled={disabled}
            onClick={() => onChange(o.value)}
            className={`press inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-pill px-3.5 text-footnote whitespace-nowrap disabled:cursor-default ${
              on ? "bg-raised text-ink shadow-menu" : "text-muted hover:text-ink"
            }`}
          >
            {o.icon}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Thẻ nội dung (mặt nền trắng, bo 18px, viền rất mảnh). */
export function Card({ id, title, aside, tools, children, className = "" }: { id?: string; title?: string; aside?: ReactNode; /** Hàng công cụ riêng dưới tiêu đề, khi aside không đủ chỗ. */ tools?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section id={id} className={`flex min-w-0 flex-col gap-3.5 rounded-card bg-surface px-6 py-5 shadow-[inset_0_0_0_1px_var(--color-divider)] ${className}`}>
      {title ? (
        <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
          <h2 className="max-w-full flex-[1_0_auto] text-headline font-semibold">{title}</h2>
          {aside}
          {tools ? <div className="w-full">{tools}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/**
 * Dải chỉ số: các ô nằm ngang, ngăn bằng vạch mảnh, tự xuống hàng khi hẹp. Vạch là viền trái của từng ô; dải lùi trái 1 px
 * và cắt mép để ô đứng đầu mỗi hàng không có vạch. Dải là container: ô co theo bề rộng dải (@max-[…]), không theo cửa sổ.
 */
export function StatStrip({ children, className = "py-5" }: { children: ReactNode; className?: string }) {
  return (
    <section className={`@container rounded-card bg-surface px-2 shadow-[inset_0_0_0_1px_var(--color-divider)] ${className}`}>
      <div className="overflow-hidden">
        <div className="-ml-px flex flex-wrap items-stretch gap-y-4 *:border-l *:border-divider">{children}</div>
      </div>
    </section>
  );
}

/** Hộp thoại giữa màn hình với lớp nền mờ; Esc hoặc bấm nền để đóng khi cho phép. */
export function Dialog({ title, children, onClose, width = 440 }: { title: string; children: ReactNode; onClose?: (() => void) | undefined; width?: number }) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  useModalFocus(panel);
  useEffect(() => {
    if (!onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div
      className="fade-in fixed inset-0 z-50 grid place-items-center bg-scrim/40 p-6"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={id} className="flex max-h-full w-full flex-col gap-4 overflow-auto rounded-sheet bg-surface p-7 shadow-card outline-none" style={{ maxWidth: width }}>
        <h2 id={id} className="text-title3 font-semibold">
          {title}
        </h2>
        {children}
      </div>
    </div>
  );
}

/** Hình đại diện tròn với chữ viết tắt. */
export function Avatar({ text, size = 32, inverse }: { text: string; size?: number; inverse?: boolean }) {
  return (
    <span
      aria-hidden
      className={`grid flex-none place-items-center rounded-pill font-semibold ${inverse ? "bg-on-rail text-rail" : "bg-brand text-on-brand"}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}
    >
      {text}
    </span>
  );
}
