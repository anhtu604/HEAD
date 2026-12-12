// Khung chính sau khi mở khóa (concept 4–14): thanh điều hướng trái chia nhóm, vùng nội dung bên phải.
// Các màn phân tích được dựng ở bước sau; đến lúc đó mục tương ứng hiện trạng thái trống.
import { useState } from "react";
import type { Bridge } from "../bridge";
import type { HostInfo } from "../host";
import { initials, type SessionStatus, type Theme } from "../session/session";
import { Avatar } from "../ui/controls";
import { Mark, NavIcon, type IconName } from "../ui/icons";
import { Settings } from "./Settings";

export type ScreenId = "epi" | "quality" | "issues" | "reports" | "tt05" | "link" | "hmed" | "a6" | "sources" | "settings";
type Tier = "XA" | "TINH" | "VIEN" | "TW";
type NavItem = { id: ScreenId; name: string; icon: IconName; tiers?: Tier[] };

const NAV: { label: string; items: NavItem[] }[] = [
  {
    label: "Theo dõi",
    items: [
      { id: "epi", name: "Tình hình dịch", icon: "chart" },
      { id: "quality", name: "Chất lượng dữ liệu", icon: "check" },
      { id: "issues", name: "Vấn đề", icon: "flag" },
    ],
  },
  {
    label: "Báo cáo",
    items: [
      { id: "reports", name: "Báo cáo", icon: "doc" },
      { id: "tt05", name: "Thông tư 05", icon: "law", tiers: ["TINH", "VIEN", "TW"] },
    ],
  },
  {
    label: "Đối chiếu",
    items: [
      { id: "link", name: "Ghép nối HMED", icon: "link", tiers: ["XA", "TINH"] },
      { id: "hmed", name: "Phân tích HMED", icon: "pill" },
      { id: "a6", name: "Tử vong A6", icon: "book", tiers: ["XA"] },
    ],
  },
  {
    label: "Máy này",
    items: [
      { id: "sources", name: "Nguồn dữ liệu", icon: "db" },
      { id: "settings", name: "Cài đặt", icon: "gear" },
    ],
  },
];

/** Mục điều hướng theo tuyến (TierPolicy); chưa chọn tuyến thì ẩn các mục chỉ dành cho một số tuyến. */
export function navFor(tier: Tier | null) {
  return NAV.map((g) => ({ ...g, items: g.items.filter((i) => !i.tiers || (tier !== null && i.tiers.includes(tier))) })).filter((g) => g.items.length > 0);
}

type Props = { bridge: Bridge; status: SessionStatus; host: HostInfo | null; theme: Theme; onTheme: (t: Theme) => void; onStatusChanged: () => void };

export function AppShell({ bridge, status, host, theme, onTheme, onStatusChanged }: Props) {
  const [screen, setScreen] = useState<ScreenId>("epi");
  const nav = navFor(null);
  const current = NAV.flatMap((g) => g.items).find((i) => i.id === screen)!;

  return (
    <div className="flex min-h-screen bg-canvas">
      <aside className="sticky top-0 flex h-screen w-[248px] flex-none flex-col gap-0.5 overflow-y-auto bg-rail px-3.5 py-[22px] text-on-rail">
        <div className="flex items-center gap-2.5 px-2.5 pt-1 pb-[18px]">
          <Mark size={32} />
          <span className="text-title3 font-semibold">HEAD</span>
        </div>
        <div className="mx-0.5 mb-2.5 flex flex-col gap-0.5 rounded-[12px] bg-on-rail-wash px-3 py-2.5">
          <span className="text-caption text-on-rail-dim">Tuyến công tác</span>
          <span className="text-callout font-semibold">Chưa chọn</span>
        </div>
        <nav aria-label="Màn hình" className="flex flex-col gap-0.5">
          {nav.map((g) => (
            <div key={g.label} className="flex flex-col gap-0.5">
              <div className="px-3 pt-3.5 pb-1 text-caption text-on-rail-dim">{g.label}</div>
              {g.items.map((it) => {
                const on = it.id === screen;
                return (
                  <button
                    key={it.id}
                    type="button"
                    aria-current={on ? "page" : undefined}
                    onClick={() => setScreen(it.id)}
                    className={`press flex min-h-10 cursor-pointer items-center gap-3 rounded-[10px] px-3 text-callout hover:bg-on-rail-wash ${on ? "bg-on-rail-wash font-semibold text-on-rail" : "text-on-rail-dim"}`}
                  >
                    <NavIcon name={it.icon} />
                    <span className="flex-1 text-left">{it.name}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="min-h-6 flex-1" />
        <div className="flex items-center gap-2.5 border-t border-on-rail-wash px-2.5 pt-3">
          <Avatar text={initials(status.userName)} inverse />
          <span className="flex-1 truncate text-body font-medium">{status.userName}</span>
          <button
            type="button"
            onClick={() => void bridge.call("session.lock").catch(() => {})}
            aria-label="Khóa ngay"
            className="press grid size-9 cursor-pointer place-items-center rounded-pill text-on-rail-dim hover:bg-on-rail-wash hover:text-on-rail"
          >
            <NavIcon name="lock" size={16} />
          </button>
        </div>
      </aside>
      <main key={screen} className="fade-in flex min-w-0 flex-1 flex-col gap-[22px] px-9 pt-[26px] pb-12">
        <h1 className="text-title1 font-semibold">{current.name}</h1>
        {screen === "settings" ? (
          <Settings bridge={bridge} status={status} host={host} theme={theme} onTheme={onTheme} onStatusChanged={onStatusChanged} />
        ) : (
          <Empty />
        )}
      </main>
    </div>
  );
}

function Empty() {
  return (
    <div className="flex flex-col items-start gap-2 rounded-card bg-surface px-6 py-8 shadow-[inset_0_0_0_1px_var(--color-divider)]">
      <span className="text-headline font-semibold">Chưa có dữ liệu</span>
      <span className="text-body text-muted">Màn này hiện số liệu sau khi chọn tuyến và nạp tệp HIV INFO.</span>
    </div>
  );
}
