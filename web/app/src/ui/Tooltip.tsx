// Chú thích khi rê chuột hoặc chuyển tiêu điểm (thay thuộc tính title). Vẽ ở lớp cố định nên không bị cắt bởi vùng cuộn
// (thanh điều hướng thu gọn). Hiện sau một nhịp ngắn, ẩn ngay khi rời.
import { useEffect, useRef, useState, type ReactNode } from "react";

type Side = "bottom" | "right";

export function Tooltip({ label, side = "bottom", shrink = false, children }: { label: string; side?: Side; /** Cho phần bên trong co lại khi thiếu chỗ. */ shrink?: boolean; children: ReactNode }) {
  const wrap = useRef<HTMLSpanElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const show = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const r = wrap.current?.getBoundingClientRect();
      if (!r) return;
      setAt(side === "right" ? { x: r.right + 10, y: r.top + r.height / 2 } : { x: r.left + r.width / 2, y: r.bottom + 8 });
    }, 380);
  };
  const hide = () => {
    window.clearTimeout(timer.current);
    setAt(null);
  };

  return (
    <span
      ref={wrap}
      className={`inline-flex ${shrink ? "min-w-0" : "flex-none"}`}
      onPointerEnter={show}
      onPointerLeave={hide}
      onPointerDown={hide}
      onFocus={(e) => {
        if ((e.target as HTMLElement).matches(":focus-visible")) show();
      }}
      onBlur={hide}
    >
      {children}
      {at ? (
        <span
          role="tooltip"
          className="fade-in pointer-events-none fixed z-[60] rounded-[8px] bg-hud px-2.5 py-1 text-footnote whitespace-nowrap text-on-hud shadow-menu"
          style={
            side === "right"
              ? { left: at.x, top: at.y, transform: "translateY(-50%)" }
              : { left: Math.min(Math.max(at.x, 80), window.innerWidth - 80), top: at.y, transform: "translateX(-50%)" }
          }
        >
          {label}
        </span>
      ) : null}
    </span>
  );
}
