// Khung Hướng dẫn sử dụng bên phải (D14): mở từ hộp Góp ý hoặc phím F1, nhảy tới mục của màn đang xem. Mục không áp dụng
// cho tuyến đang chọn bị ẩn (helpFor). Chỉ là chữ tĩnh trong gói giao diện, không gọi cầu nối, không cần mạng.
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { TierId } from "../work/work";
import { useModalFocus } from "../ui/focus";
import { helpFor, sectionForScreen, sectionText, type HelpBlock, type HelpSection } from "./helpContent";

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase();

const TIER_NAMES: Record<TierId, string> = { XA: "Tuyến Xã/Phường", TINH: "Tuyến Tỉnh/TP", VIEN: "Tuyến Viện khu vực", TW: "Tuyến Trung ương" };

export function HelpPanel({ tier, screen, onClose }: { tier: TierId | null; screen: string | null; onClose: () => void }) {
  const titleId = useId();
  const sections = useMemo(() => helpFor(tier), [tier]);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(() => sectionForScreen(sections, screen));
  const body = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  useModalFocus(panel);

  const shown = useMemo(() => {
    const q = fold(query.trim());
    return q ? sections.filter((s) => fold(sectionText(s)).includes(q)) : sections;
  }, [sections, query]);

  // Mở lần đầu: cuộn tới mục của màn đang xem.
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    body.current?.querySelector(`[data-help-id="${active}"]`)?.scrollIntoView?.({ block: "start" });
  }, [active]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const go = (id: string) => {
    setActive(id);
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    body.current?.querySelector(`[data-help-id="${id}"]`)?.scrollIntoView?.({ block: "start", behavior: still ? "auto" : "smooth" });
  };

  return (
    <div className="fixed inset-0 z-40">
      <div aria-hidden className="fade-in absolute inset-0 bg-scrim/30" onMouseDown={onClose} />
      <aside
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="sheet-in outline-none absolute top-0 right-0 bottom-0 flex w-[min(880px,94%)] flex-col gap-4 bg-surface px-[30px] pt-[26px] pb-5 shadow-[-24px_0_60px_-20px_rgba(0,30,60,0.4)]"
      >
        <div className="flex items-start gap-3.5">
          <span className="flex flex-1 flex-col gap-1">
            <h2 id={titleId} className="text-title3 font-semibold">
              Hướng dẫn sử dụng
            </h2>
            <span className="text-footnote text-muted">
              {tier ? `Các mục cho ${TIER_NAMES[tier]}; mục của tuyến khác được ẩn.` : "Chọn tuyến để ẩn các mục không áp dụng."} Nhấn F1 để mở lại.
            </span>
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hướng dẫn"
            className="press cursor-pointer rounded-ctl px-2 py-1 text-body font-semibold text-muted hover:bg-surface-2 hover:text-ink"
          >
            Đóng
          </button>
        </div>
        <input
          type="search"
          data-autofocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Tìm trong hướng dẫn"
          aria-label="Tìm trong hướng dẫn"
          className="min-h-9 rounded-ctl bg-surface-2 px-3 text-body text-ink outline-none focus:shadow-[inset_0_0_0_1.5px_var(--color-brand)]"
        />
        <div className="flex min-h-0 flex-1 gap-6">
          <nav aria-label="Mục lục hướng dẫn" className="flex w-[200px] flex-none flex-col gap-0.5 overflow-y-auto">
            {shown.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-current={s.id === active ? "true" : undefined}
                onClick={() => go(s.id)}
                className={`press cursor-pointer rounded-ctl px-2.5 py-1.5 text-left text-footnote ${
                  s.id === active ? "bg-chosen font-semibold text-brand" : "text-muted hover:bg-surface-2 hover:text-ink"
                }`}
              >
                {s.title}
              </button>
            ))}
          </nav>
          <div ref={body} className="flex min-w-0 flex-1 flex-col gap-6 overflow-y-auto pr-1 select-text">
            {shown.length === 0 ? <p className="text-body text-muted">Không có mục nào khớp “{query}”.</p> : null}
            {shown.map((s) => (
              <Section key={s.id} section={s} />
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
}

function Section({ section }: { section: HelpSection }) {
  return (
    <section data-help-id={section.id} aria-label={section.title} className="flex scroll-mt-2 flex-col gap-2.5">
      <h3 className="text-headline font-semibold">{section.title}</h3>
      {section.blocks.map((b, i) => (
        <Block key={i} block={b} />
      ))}
    </section>
  );
}

function Block({ block }: { block: HelpBlock }) {
  return (
    <>
      {block.h ? <h4 className="pt-1 text-body font-semibold">{block.h}</h4> : null}
      {block.p ? <p className="text-body leading-relaxed text-ink">{block.p}</p> : null}
      {block.list ? (
        <ul className="flex list-disc flex-col gap-1.5 pl-5 text-body leading-relaxed text-ink">
          {block.list.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ul>
      ) : null}
      {block.table ? (
        <table className="w-full border-collapse text-footnote">
          <thead>
            <tr>
              {block.table[0]!.map((c, i) => (
                <th key={i} className="border-b border-edge px-2 py-1.5 text-left font-semibold text-muted">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.table.slice(1).map((r, i) => (
              <tr key={i}>
                {r.map((c, j) => (
                  <td key={j} className="border-b border-edge px-2 py-1.5 align-top text-ink">
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </>
  );
}
