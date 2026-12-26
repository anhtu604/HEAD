// Điều khiển bằng bàn phím dùng chung: giữ tiêu điểm trong hộp thoại, khung trượt và đi giữa các lựa chọn bằng phím mũi tên.
import { useLayoutEffect, useState, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from "react";

/** id của vùng nội dung chính: đích của "Đến nội dung chính" và nơi nhận tiêu điểm khi nút mở hộp thoại không còn. */
export const MAIN_ID = "noi-dung";

const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]';

/** Các hộp thoại đang mở, cái sau nằm trên cái trước; chỉ cái trên cùng giữ tiêu điểm. */
const open: HTMLElement[] = [];

export const isModalOpen = () => open.length > 0;

/** Phần tử tới được bằng phím Tab, theo thứ tự trong trang. */
function tabStops(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (e) => e.tabIndex >= 0 && !e.matches(":disabled") && !e.closest("[hidden], [inert]"),
  );
}

/**
 * Hộp thoại (aria-modal): khi mở thì đưa tiêu điểm vào (ô có autoFocus hoặc data-autofocus, không có thì chính khung, để
 * Enter không bấm nhầm nút đầu tiên); Tab đi vòng bên trong; khi đóng thì trả tiêu điểm về nút đã mở. Khung cần tabIndex -1.
 */
export function useModalFocus(panel: RefObject<HTMLElement | null>) {
  // Đọc lúc dựng lần đầu: tới khi effect chạy thì autoFocus đã chuyển tiêu điểm vào trong.
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  useLayoutEffect(() => {
    const root = panel.current;
    if (!root) return;
    open.push(root);
    if (!root.contains(document.activeElement)) (root.querySelector<HTMLElement>("[data-autofocus]") ?? root).focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || open.at(-1) !== root) return;
      const stops = tabStops(root);
      const first = stops[0];
      const last = stops.at(-1);
      const at = document.activeElement;
      // Tiêu điểm rơi ra ngoài (nút vừa bấm bị tắt) cũng được đưa trở lại.
      const outside = !root.contains(at) || at === root;
      if (!first || !last) {
        e.preventDefault();
        root.focus();
      } else if (e.shiftKey ? outside || at === first : outside || at === last) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    window.addEventListener("keydown", onKey);

    return () => {
      window.removeEventListener("keydown", onKey);
      open.splice(open.indexOf(root), 1);
      // Chờ React gỡ xong khung rồi mới trả tiêu điểm.
      queueMicrotask(() => {
        const at = document.activeElement;
        if (root.isConnected || (at && at !== document.body)) return;
        if (opener?.isConnected) opener.focus();
        if (document.activeElement === document.body) (open.at(-1) ?? document.getElementById(MAIN_ID))?.focus();
      });
    };
  }, [panel, opener]);
}

/**
 * onKeyDown của role="radiogroup" và role="tablist": mũi tên, Home, End chuyển tiêu điểm giữa các lựa chọn, Enter hoặc phím cách mới chọn.
 * Không chọn ngay khi chuyển vì nhiều lựa chọn chạy lại phân tích trên toàn bộ dữ liệu.
 */
export function onRadioKey(e: ReactKeyboardEvent<HTMLElement>) {
  const radios = [...e.currentTarget.querySelectorAll<HTMLElement>(':is([role="radio"], [role="tab"]):not(:disabled)')];
  const at = radios.indexOf(document.activeElement as HTMLElement);
  if (at < 0) return;
  const n = radios.length;
  const to =
    e.key === "ArrowRight" || e.key === "ArrowDown" ? (at + 1) % n
    : e.key === "ArrowLeft" || e.key === "ArrowUp" ? (at - 1 + n) % n
    : e.key === "Home" ? 0
    : e.key === "End" ? n - 1
    : -1;
  if (to < 0) return;
  e.preventDefault();
  radios[to]!.focus();
}

/** Vị trí của lựa chọn nhận phím Tab trong nhóm: mục đang chọn, không có thì mục bấm được đầu tiên. */
export function radioTabStop<T>(options: readonly T[], isOn: (o: T) => boolean, isDisabled: (o: T) => boolean | undefined = () => false): number {
  const on = options.findIndex((o) => isOn(o) && !isDisabled(o));
  return on >= 0 ? on : options.findIndex((o) => !isDisabled(o));
}
