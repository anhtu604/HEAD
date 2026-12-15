// Khung chung của các màn tài khoản (concept docs/concept/DangNhap.html, phong cách loop, duyệt 15/12/2026).
// Cửa sổ rộng (từ 768 px): nửa trái là sản phẩm (biểu tượng, tên, dòng "Giám sát dịch HIV" dưới vạch mảnh, hình nền vẽ từ
// biểu tượng), nửa phải chỉ có một thẻ lấn 88 px sang nửa trái. Cửa sổ hẹp: dải xanh ở trên, thẻ lấn lên dải 28 px.
// Trang cao theo cửa sổ thật (dvh); thẻ cao hơn cửa sổ thì trang cuộn, đầu thẻ không bị cắt (căn giữa bằng lề tự động).
// Cửa sổ rộng mà thấp: nửa trái đứng yên, cao bằng cửa sổ, chỉ cột thẻ cuộn; cửa sổ thấp (short) thì thu gọn khoảng cách của
// nửa trái để ghi chú nằm gọn trong cửa sổ.
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { initials } from "../../session/session";
import { Mark, NavIcon } from "../../ui/icons";
import { AuthArtwork, AuthEcho } from "./AuthArtwork";

const STRAPLINE = "Giám sát dịch HIV";

const PAGE = {
  background:
    "linear-gradient(135deg, var(--color-canvas) 0%, var(--color-canvas) 50%, color-mix(in srgb, var(--color-brand-pale) 45%, var(--color-canvas)) 100%)",
};

/**
 * notes: các điều cần biết (màn Khởi tạo). Cửa sổ rộng: dưới dòng lớn ở nửa trái; cửa sổ hẹp: dưới thẻ, để không đẩy thẻ
 * xuống dưới dải xanh. wide: thẻ rộng 440 px (màn có nhiều ô).
 */
export function AuthLayout({ children, notes, wide }: { children: ReactNode; notes?: string[]; wide?: boolean }) {
  return (
    <div className="relative flex min-h-dvh flex-col overflow-clip md:flex-row" style={PAGE}>
      <AuthEcho />
      <section className="relative isolate flex flex-none flex-col justify-between overflow-hidden bg-rail px-7 pt-16 pb-16 text-on-rail md:sticky md:top-0 md:h-dvh md:w-[52%] md:max-w-[620px] md:pr-28 md:pl-12 md:pt-[60px] md:pb-14 md:short:pt-12 md:short:pb-10">
        <AuthArtwork />
        <div className="flex items-center gap-[13px]">
          <span className="grid size-[42px] flex-none place-items-center rounded-[11px] bg-on-rail-wash">
            <Mark size={30} />
          </span>
          <span className="min-w-0">
            <span className="block text-[21px] leading-none font-semibold tracking-[-0.01em]">HEAD</span>
            <span className="mt-1.5 block text-caption leading-none text-on-rail-dim md:hidden">{STRAPLINE}</span>
          </span>
        </div>
        <div className="mt-12 hidden md:block md:short:mt-6">
          <span aria-hidden className="block h-px w-12 bg-on-rail/35" />
          <p className="mt-5 max-w-[15ch] text-[31px] leading-[1.22] font-semibold tracking-[-0.02em] short:mt-4 short:text-[27px]">{STRAPLINE}</p>
          {notes ? <Notes notes={notes} className="mt-[22px] text-callout text-on-rail-dim short:mt-4" dot="bg-on-rail/70" /> : null}
        </div>
      </section>

      <div className="relative z-10 flex min-w-0 flex-1 flex-col md:-ml-[88px]">
        {/* Chỗ của thanh kéo cửa sổ (44 px) ở nửa phải. */}
        <div aria-hidden className="hidden h-11 flex-none md:block" />
        <main className="flex flex-1 flex-col items-center px-4 pb-6 md:items-start md:px-0 md:pb-10">
          <div
            className={`fade-in relative -mt-7 mb-auto flex w-full flex-col gap-5 rounded-[20px] border border-edge bg-surface px-7 pt-11 pb-[30px] shadow-[0_10px_40px_color-mix(in_srgb,var(--color-shade)_16%,transparent)] md:my-auto md:px-10 md:pt-10 md:pb-9 md:shadow-[0_24px_60px_-12px_color-mix(in_srgb,var(--color-shade)_28%,transparent)] dark:md:shadow-[0_24px_60px_-12px_rgba(0,0,0,0.6)] ${
              wide ? "max-w-[440px]" : "max-w-[400px]"
            }`}
          >
            {children}
          </div>
          {notes ? <Notes notes={notes} className="mt-6 w-full max-w-[400px] px-2 text-footnote text-muted md:hidden" dot="bg-muted/60" /> : null}
        </main>
        <footer className="flex justify-center px-4 pb-[26px] md:justify-end md:px-8 md:pb-5">
          <span className="inline-flex items-center gap-[7px] rounded-pill border border-edge bg-surface/70 px-[11px] py-1 text-caption text-muted">
            <NavIcon name="shield" size={13} />
            Dữ liệu trên máy được mã hóa
          </span>
        </footer>
      </div>
    </div>
  );
}

function Notes({ notes, className, dot }: { notes: string[]; className: string; dot: string }) {
  return (
    <ul className={`flex max-w-[36ch] flex-col gap-2.5 leading-[1.45] ${className}`}>
      {notes.map((n) => (
        <li key={n} className="flex gap-2.5">
          <span aria-hidden className={`mt-2 size-[5px] flex-none rounded-pill ${dot}`} />
          {n}
        </li>
      ))}
    </ul>
  );
}

/** Đầu thẻ: vạch mảnh (trừ khi thẻ có dòng bước ở trên), tiêu đề 27 px, dòng phụ. */
export function AuthHeading({ title, sub, rule = true }: { title: string; sub?: ReactNode; rule?: boolean }) {
  return (
    <div>
      {rule ? <span aria-hidden className="mb-5 block h-px w-12 bg-brand/60" /> : null}
      <h1 className="text-[27px] leading-tight font-semibold tracking-[-0.015em] text-ink">{title}</h1>
      {sub ? <p className="mt-2 text-body leading-relaxed text-muted">{sub}</p> : null}
    </div>
  );
}

/** Tài khoản trên máy này (HEAD chỉ có một tài khoản mỗi máy). */
export function AuthAccount({ name }: { name: string | null }) {
  return (
    <div className="flex items-center gap-3 rounded-[12px] bg-canvas px-3 py-2.5">
      <span aria-hidden className="grid size-[38px] flex-none place-items-center rounded-pill bg-brand text-callout font-semibold text-on-brand">
        {initials(name)}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-callout font-semibold">{name}</span>
        <span className="text-caption text-muted">Tài khoản trên máy này</span>
      </span>
    </div>
  );
}

/**
 * Nút chính của thẻ: rộng hết thẻ, cao 44 px. Khi chờ: đổi nhãn và có vạch chạy ở mép dưới (giảm chuyển động thì vạch đứng
 * yên, phủ hết chiều ngang).
 */
export function AuthButton({
  busy,
  busyLabel,
  danger,
  children,
  disabled,
  className = "",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean; busyLabel?: string; danger?: boolean }) {
  return (
    <button
      type="submit"
      {...rest}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={`relative h-11 w-full cursor-pointer overflow-hidden rounded-[10px] text-[14.5px] font-semibold tracking-[0.01em] transition-[box-shadow,transform,opacity] active:translate-y-px disabled:cursor-default ${
        busy ? "" : "disabled:opacity-50 disabled:shadow-none"
      } ${
        danger
          ? "bg-alarm text-on-brand"
          : "bg-brand text-on-brand shadow-[0_2px_8px_rgba(0,94,170,0.25)] hover:shadow-[0_5px_18px_rgba(0,94,170,0.34)] dark:shadow-none"
      } ${className}`}
    >
      {busy ? (
        <span aria-hidden className="absolute inset-x-0 bottom-0 h-[2px] overflow-hidden bg-on-brand/25">
          <span className="travel block h-full w-1/3 rounded-pill bg-on-brand/85 motion-reduce:w-full" />
        </span>
      ) : null}
      {busy && busyLabel ? busyLabel : children}
    </button>
  );
}

/** Liên kết dưới nút (Quên mật khẩu?, Quay lại, Hủy): giữa thẻ, vùng bấm cao 44 px. */
export function AuthLink({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="press mx-auto -my-2 flex min-h-11 cursor-pointer items-center px-2 text-body font-semibold text-brand hover:text-accent">
      {children}
    </button>
  );
}

/**
 * Lỗi của thẻ. Cửa sổ rộng: treo dưới thẻ, ra khỏi dòng chảy, để nút không bị đẩy đi lúc con trỏ đang ở trên nút. Cửa sổ hẹp:
 * nằm trong thẻ (thẻ neo ở đầu cột, không có gì phía trên bị dời).
 */
export function AuthAlert({ children }: { children: ReactNode }) {
  return (
    <p
      role="alert"
      className="fade-in rounded-[10px] border border-alarm/35 bg-alarm-wash px-3.5 py-3 text-footnote leading-relaxed text-alarm md:absolute md:inset-x-10 md:top-full md:mt-3"
    >
      {children}
    </p>
  );
}

/** Dòng chờ khi nhập sai nhiều lần (đếm lùi). */
export function AuthWait({ children }: { children: ReactNode }) {
  return (
    <span role="status" className="flex items-center gap-2.5 rounded-[10px] bg-warn-wash px-3.5 py-3 text-footnote">
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden className="flex-none text-warn">
        <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M8 4.5V8l2.5 1.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
      {children}
    </span>
  );
}
