// Thanh tiêu đề riêng của HEAD (concept docs/concept/ThanhTieuDe.html, phương án A, duyệt 15/12/2026).
// Trên Windows, C# gộp thanh tiêu đề của hệ thống vào trang (WindowFrame): thanh này vẽ nút cửa sổ, kéo cửa sổ, nháy đúp để
// phóng to và đổi cỡ ở mép trên. Trên macOS và Ubuntu hệ điều hành giữ thanh tiêu đề; thanh này chỉ còn các điều khiển của HEAD.
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import type { Bridge } from "../bridge";
import type { HostInfo } from "../host";
import { ProgressRing } from "../ui/LoadingView";

export const TITLE_BAR_HEIGHT = 44;

type FrameState = { frame: "custom" | "native"; maximized: boolean; active: boolean };
type Edge = "top" | "topLeft" | "topRight";

/** Trạng thái và lệnh cửa sổ. Lệnh chỉ gửi khi giao diện tự vẽ thanh tiêu đề. */
export function useWindowFrame(bridge: Bridge, host: HostInfo | null) {
  const custom = host?.frame === "custom";
  const [state, setState] = useState<FrameState>({ frame: custom ? "custom" : "native", maximized: false, active: true });

  useEffect(() => {
    if (!custom) return;
    bridge
      .call<FrameState>("window.state")
      .then(setState)
      .catch(() => {});
    return bridge.on("window.state", (payload) => setState(payload as FrameState));
  }, [bridge, custom]);

  const send = useCallback(
    (method: string, params?: Record<string, unknown>) => {
      if (!custom) return;
      bridge.call<FrameState>(method, params).catch(() => {});
    },
    [bridge, custom],
  );

  return { custom, maximized: state.maximized, active: state.active, send };
}

export type WindowFrame = ReturnType<typeof useWindowFrame>;

/** Kéo cửa sổ khi bấm giữ vào chỗ trống của thanh; bấm hai lần liền nhau thì phóng to hoặc trả về cỡ cũ. */
function useDrag(frame: WindowFrame) {
  const last = useRef({ at: 0, x: 0, y: 0 });
  return (e: ReactPointerEvent) => {
    if (!frame.custom || e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button, a, input, select, [role='menu'], [data-nodrag]")) return;
    const now = performance.now();
    const twice = now - last.current.at < 450 && Math.abs(e.clientX - last.current.x) < 6 && Math.abs(e.clientY - last.current.y) < 6;
    last.current = twice ? { at: 0, x: 0, y: 0 } : { at: now, x: e.clientX, y: e.clientY };
    e.preventDefault();
    frame.send(twice ? "window.toggleMaximize" : "window.drag");
  };
}

/** Dải đổi cỡ ở mép trên (mép trái, phải, dưới do Windows giữ). Ẩn khi phóng to. */
function TopEdges({ frame }: { frame: WindowFrame }) {
  if (!frame.custom || frame.maximized) return null;
  const grab = (edge: Edge) => (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    frame.send("window.resize", { edge });
  };
  return (
    <>
      <span aria-hidden data-nodrag className="absolute top-0 right-2.5 left-2.5 z-10 h-[5px] cursor-ns-resize" onPointerDown={grab("top")} />
      <span aria-hidden data-nodrag className="absolute top-0 left-0 z-10 size-2.5 cursor-nwse-resize" onPointerDown={grab("topLeft")} />
      <span aria-hidden data-nodrag className="absolute top-0 right-0 z-10 size-2.5 cursor-nesw-resize" onPointerDown={grab("topRight")} />
    </>
  );
}

function Glyph({ d }: { d: string }) {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden shapeRendering="crispEdges">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="1" />
    </svg>
  );
}

/** Nút thu nhỏ, phóng to, đóng theo kiểu Windows 11 (46 × 44 px, nút đóng nền đỏ khi rê chuột). */
export function WindowControls({ frame, tone }: { frame: WindowFrame; tone?: "auth" | undefined }) {
  if (!frame.custom) return null;
  // Màn tài khoản: cửa sổ hẹp (dưới 768 px) thì nút nằm trên dải xanh.
  const hover = tone === "auth" ? "hover:bg-on-rail-wash md:hover:bg-surface-2" : "hover:bg-surface-2";
  const base = `grid h-full w-[46px] cursor-pointer place-items-center transition-colors duration-150 ${frame.active ? "" : "opacity-50"}`;
  return (
    <div className={`flex h-full flex-none ${tone === "auth" ? "text-on-rail md:text-ink" : ""}`} data-nodrag>
      <button type="button" aria-label="Thu nhỏ" onClick={() => frame.send("window.minimize")} className={`${base} ${hover}`}>
        <Glyph d="M0 5.5h10" />
      </button>
      <button
        type="button"
        aria-label={frame.maximized ? "Trả về cỡ cũ" : "Phóng to"}
        onClick={() => frame.send("window.toggleMaximize")}
        className={`${base} ${hover}`}
      >
        <Glyph d={frame.maximized ? "M2.5 2.5V.5h7v7h-2M.5 2.5h7v7h-7Z" : "M.5.5h9v9h-9Z"} />
      </button>
      <button type="button" aria-label="Đóng" onClick={() => frame.send("window.close")} className={`${base} hover:bg-[#c42b1c] hover:text-white`}>
        <Glyph d="M.5.5l9 9m0-9-9 9" />
      </button>
    </div>
  );
}

/**
 * Thanh trong suốt phủ lên đầu các màn tài khoản, Chọn tuyến và màn lỗi: chỉ có chỗ kéo cửa sổ và nút cửa sổ, màu nền là
 * màu của màn bên dưới. Không hiện gì khi hệ điều hành giữ thanh tiêu đề.
 */
export function FrameOverlay({ frame, tone }: { frame: WindowFrame; tone?: "auth" | undefined }) {
  const drag = useDrag(frame);
  if (!frame.custom) return null;
  return (
    <div className="fixed top-0 right-0 left-0 z-30 flex justify-end select-none" style={{ height: TITLE_BAR_HEIGHT }} onPointerDown={drag}>
      <TopEdges frame={frame} />
      <WindowControls frame={frame} tone={tone} />
    </div>
  );
}

/**
 * Thanh tiêu đề của khung chính: đoạn trái cùng màu và cùng bề rộng với thanh điều hướng, đoạn phải cùng màu nền trang.
 */
export function TitleBar({ frame, railWidth, rail, children }: { frame: WindowFrame; railWidth: number; rail: ReactNode; children: ReactNode }) {
  const drag = useDrag(frame);
  return (
    <header className="relative flex flex-none items-stretch select-none" style={{ height: TITLE_BAR_HEIGHT }} onPointerDown={drag}>
      <TopEdges frame={frame} />
      <div
        className="flex flex-none items-center gap-1.5 overflow-hidden bg-rail px-2.5 text-on-rail transition-[width] duration-200 ease-out"
        style={{ width: railWidth, justifyContent: railWidth < 100 ? "center" : undefined }}
      >
        {rail}
      </div>
      <div className={`flex min-w-0 flex-1 items-center gap-1.5 bg-canvas pl-3.5 ${frame.custom ? "" : "pr-3"}`}>
        <div className={`flex min-w-0 flex-1 items-center gap-1.5 transition-opacity duration-150 ${frame.active ? "" : "opacity-60"}`}>{children}</div>
        <WindowControls frame={frame} />
      </div>
    </header>
  );
}

/** Nút biểu tượng trên thanh (34 × 32 px). */
export function BarButton({ label, onClick, onRail, pressed, children }: { label: string; onClick: () => void; onRail?: boolean; pressed?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      onClick={onClick}
      className={`press grid h-8 w-[34px] flex-none cursor-pointer place-items-center rounded-[9px] ${onRail ? "hover:bg-on-rail-wash" : "text-muted hover:bg-surface-2 hover:text-ink"}`}
    >
      {children}
    </button>
  );
}

/** Thẻ nhỏ trên thanh (tuyến, dữ liệu đang dùng, việc đang chạy). Có onClick thì bấm được. */
/** progress (0–1): vòng tiến độ thay cho chấm, khi đang mở dữ liệu (concept DangTai). */
export function BarChip({ children, onClick, label, busy, progress }: { children: ReactNode; onClick?: () => void; label?: string; busy?: boolean; progress?: number }) {
  const body = (
    <>
      {progress !== undefined ? (
        <ProgressRing fraction={progress} />
      ) : (
        <span aria-hidden className={`size-[7px] flex-none rounded-pill ${busy ? "pulse-dot bg-brand" : "bg-ok"}`} />
      )}
      <span className="truncate">{children}</span>
    </>
  );
  const cls = "inline-flex h-7 min-w-0 flex-[0_1_auto] items-center gap-[7px] rounded-pill bg-surface-2 px-[11px] text-footnote whitespace-nowrap";
  return onClick ? (
    <button type="button" aria-label={label} onClick={onClick} className={`press ${cls} max-w-[300px] cursor-pointer hover:shadow-[inset_0_0_0_1px_var(--color-brand-soft)]`}>
      {body}
    </button>
  ) : (
    <span role={busy ? "status" : undefined} className={`${cls} max-w-[320px]`}>
      {body}
    </span>
  );
}
