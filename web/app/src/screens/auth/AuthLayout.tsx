// Khung chung của các màn tài khoản (concept 1 và 2): dải thương hiệu bên trái, thẻ ở giữa vùng còn lại.
import type { ReactNode } from "react";
import { Mark, NavIcon } from "../../ui/icons";

export function AuthLayout({ children, aside, width = 420 }: { children: ReactNode; aside?: ReactNode; width?: number }) {
  return (
    <div className="flex min-h-screen flex-wrap bg-canvas">
      <aside className="flex max-w-[440px] flex-[1_1_320px] flex-col justify-between gap-7 bg-rail px-11 py-12 text-on-rail">
        <div className="flex items-center gap-3.5">
          <Mark size={44} />
          <span className="flex flex-col">
            <span className="text-title1 font-semibold">HEAD</span>
            <span className="text-footnote text-on-rail-dim">Giám sát dịch HIV</span>
          </span>
        </div>
        {aside ?? (
          <span className="flex items-center gap-2 text-footnote text-on-rail-dim">
            <NavIcon name="shield" size={16} />
            Dữ liệu trên máy được mã hóa
          </span>
        )}
      </aside>
      <main className="flex min-w-0 flex-[999_1_480px] items-center justify-center px-6 py-12">
        <div className="fade-in flex w-full flex-col gap-5 rounded-sheet bg-surface px-[34px] pt-9 pb-[30px] shadow-card" style={{ maxWidth: width }}>
          {children}
        </div>
      </main>
    </div>
  );
}
