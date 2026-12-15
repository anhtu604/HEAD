// Menu tài khoản trên thanh tiêu đề: tên, chế độ màu, Đổi mật khẩu, Mã khôi phục, Cài đặt, Khóa ngay.
// HEAD không có đăng xuất theo nghĩa thông thường: tài khoản chỉ có trên máy này, nên "đăng xuất" là khóa phiên.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { initials, type SessionStatus, type Theme } from "../session/session";
import { Avatar, Segmented } from "../ui/controls";
import { NavIcon, type IconName } from "../ui/icons";
import { Tooltip } from "../ui/Tooltip";

export type AccountAction = "password" | "recovery" | "settings" | "lock";

function Item({ icon, children, keys, onClick }: { icon: IconName; children: ReactNode; keys?: string; onClick: () => void }) {
  return (
    <button type="button" role="menuitem" onClick={onClick} className="flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-[9px] px-3 text-left text-body hover:bg-surface-2">
      <span className="text-muted">
        <NavIcon name={icon} size={16} />
      </span>
      <span className="flex-1">{children}</span>
      {keys ? <kbd className="font-sans text-caption text-muted">{keys}</kbd> : null}
    </button>
  );
}

export function AccountMenu({ status, theme, onTheme, onAction }: { status: SessionStatus; theme: Theme; onTheme: (t: Theme) => void; onAction: (a: AccountAction) => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const act = (a: AccountAction) => {
    setOpen(false);
    onAction(a);
  };

  return (
    <div ref={root} className="relative flex-none" data-nodrag>
      <Tooltip label="Tài khoản">
        <button
          ref={trigger}
          type="button"
          aria-label={`Tài khoản: ${status.userName ?? ""}`}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className={`press mx-1 grid cursor-pointer place-items-center rounded-pill ${open ? "shadow-[0_0_0_3px_var(--color-brand-pale)]" : ""}`}
        >
          <Avatar text={initials(status.userName)} size={30} />
        </button>
      </Tooltip>
      {open ? (
        <div role="menu" aria-label="Tài khoản" className="fade-in absolute top-[calc(100%+6px)] right-0 z-40 flex w-[300px] flex-col rounded-[14px] bg-raised p-2 shadow-menu ring-1 ring-edge">
          <div className="mb-1.5 flex flex-col gap-0.5 border-b border-divider px-3 pt-2 pb-3">
            <span className="truncate text-callout font-semibold">{status.userName}</span>
            <span className="text-caption text-muted">Tài khoản trên máy này · tự khóa sau {status.idleMinutes} phút không thao tác</span>
          </div>
          <span className="px-3 pt-1 text-caption text-muted">Giao diện</span>
          <div className="px-2 pt-1.5 pb-2">
            <Segmented<Theme>
              label="Chế độ màu"
              value={theme}
              onChange={onTheme}
              options={[
                { value: "light", label: "Sáng", icon: <NavIcon name="sun" size={14} /> },
                { value: "dark", label: "Tối", icon: <NavIcon name="moon" size={14} /> },
                { value: "auto", label: "Tự động", icon: <NavIcon name="monitor" size={14} /> },
              ]}
            />
          </div>
          <hr className="my-1.5 border-divider" />
          <Item icon="key" onClick={() => act("password")}>
            Đổi mật khẩu
          </Item>
          <Item icon="shield" onClick={() => act("recovery")}>
            Mã khôi phục
          </Item>
          <Item icon="gear" onClick={() => act("settings")}>
            Cài đặt
          </Item>
          <hr className="my-1.5 border-divider" />
          <Item icon="lock" keys="Ctrl+L" onClick={() => act("lock")}>
            Khóa ngay
          </Item>
        </div>
      ) : null}
    </div>
  );
}
