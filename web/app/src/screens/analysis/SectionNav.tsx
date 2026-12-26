// Mục lục ghim của màn Tình hình dịch (UX04) và Chất lượng dữ liệu (UX05), mockup duyệt 26/12/2026: trang dài khoảng 9.000 px ở cửa sổ
// nhỏ nhất, nên hàng này bám mép trên vùng cuộn, tô mục đang xem và nhảy thẳng tới từng phần.
import { useEffect, useRef, useState, type ReactNode } from "react";

export interface NavSection {
  /** id của phần tử đứng đầu phần; mục đầu tiên luôn là đầu trang. */
  id: string;
  label: string;
}

/** Phần được coi là đang xem khi đầu phần đã lên tới khoảng này dưới mép dưới của mục lục (px). */
const REACH = 40;

/**
 * Mục đang xem: phần cuối cùng có đầu phần không thấp hơn `line`. Ở cuối trang là phần cuối, vì phần ngắn không bao giờ
 * lên được tới mép trên. `tops` theo đúng thứ tự mục; null là phần không có trên trang.
 */
export function activeSection(tops: readonly (number | null)[], line: number, atEnd: boolean): number {
  let active = 0;
  tops.forEach((top, i) => {
    if (top !== null && (atEnd || top <= line)) active = i;
  });
  return active;
}

export function SectionNav({ sections, children }: { sections: readonly NavSection[]; children?: ReactNode }) {
  const nav = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0);
  const [stuck, setStuck] = useState(false);
  // Vừa bấm một mục: giữ mục đó tới khi người dùng tự cuộn. Hai phần cuối cùng nằm trong một màn hình lớn thì
  // vị trí cuộn không phân biệt được chúng.
  const chosen = useRef(false);

  useEffect(() => {
    const bar = nav.current;
    const main = bar?.closest("main");
    if (!bar || !main) return;
    const sync = () => {
      const box = bar.getBoundingClientRect();
      setStuck(main.scrollTop > 0 && box.top <= main.getBoundingClientRect().top + 1);
      if (chosen.current) return;
      const tops = sections.map((s) => document.getElementById(s.id)?.getBoundingClientRect().top ?? null);
      const atEnd = main.scrollTop > 0 && main.scrollTop + main.clientHeight >= main.scrollHeight - 2;
      setActive(activeSection(tops, box.bottom + REACH, atEnd));
    };
    const release = () => {
      chosen.current = false;
    };
    sync();
    main.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    const byHand = ["wheel", "touchmove", "pointerdown", "keydown"] as const;
    byHand.forEach((type) => main.addEventListener(type, release, { passive: true }));
    return () => {
      main.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
      byHand.forEach((type) => main.removeEventListener(type, release));
    };
  }, [sections]);

  const go = (index: number) => {
    const main = nav.current?.closest("main");
    const target = document.getElementById(sections[index]!.id);
    if (!main || !target) return;
    chosen.current = true;
    setActive(index);
    const behavior = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    if (index === 0) main.scrollTo?.({ top: 0, behavior });
    else target.scrollIntoView?.({ block: "start", behavior });
    // Con trỏ bàn phím đi theo, để Tab kế tiếp vào đúng phần vừa tới.
    const heading = target.querySelector<HTMLElement>("h2") ?? target;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  };

  return (
    // -top bằng lề trên của vùng cuộn: sticky tính từ mép trong của lề, để 0 thì hở một dải phía trên hàng.
    <nav
      ref={nav}
      aria-label="Mục lục trang"
      className={`sticky -top-[18px] z-20 -mx-9 -my-2 flex flex-wrap items-center gap-x-1 gap-y-1 bg-canvas px-9 py-2 ${stuck ? "shadow-[0_1px_0_var(--color-divider)]" : ""}`}
    >
      {sections.map((s, i) => (
        <button
          key={s.id}
          type="button"
          aria-current={i === active ? "true" : undefined}
          onClick={() => go(i)}
          className={`rounded-pill px-3 py-1.5 text-footnote font-semibold whitespace-nowrap ${i === active ? "bg-brand text-on-brand" : "text-muted hover:bg-brand/10 hover:text-brand"}`}
        >
          {s.label}
        </button>
      ))}
      {children ? <span className="ml-auto">{children}</span> : null}
    </nav>
  );
}
