// Biểu tượng nét mảnh của HEAD; màu theo currentColor.
import type { ReactNode } from "react";

export function Mark({ size = 32, ring = 0.55 }: { size?: number; ring?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 44 44" aria-hidden>
      <rect x="1" y="1" width="42" height="42" rx="13" fill="none" stroke="currentColor" strokeWidth="2.2" opacity={ring} />
      <path d="M9 25h7l3-8 5 14 4-10 2 4h5" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Icon({ d, size = 18 }: { d: string; size?: number | undefined }) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden>
      <path d={d} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export const ICON_PATHS = {
  chart: "M3 15V9m5 6V4m5 11v-8",
  check: "M3 9.5 7 13l8-8",
  flag: "M4 16V3m0 0h9l-2 3.5 2 3.5H4",
  doc: "M5 2.5h6l3 3v10H5Z M11 2.5v3h3",
  law: "M4 4h10M4 9h10M4 14h6",
  link: "M7.5 10.5a3 3 0 0 0 4.2 0l2.5-2.5a3 3 0 0 0-4.2-4.2L9 4.8m1.5 2.7a3 3 0 0 0-4.2 0L3.8 10a3 3 0 0 0 4.2 4.2l1-1",
  pill: "M6 12 12 6a3 3 0 0 0-4.2-4.2L1.8 7.8A3 3 0 0 0 6 12Z M4.5 4.8l4.2 4.2",
  pencil: "M3.5 14.5l.6-3L11.5 4a1.4 1.4 0 0 1 2 0l.5.5a1.4 1.4 0 0 1 0 2L6.5 14Zm6.500-9 2.500 2.500",
  book: "M3 3.5h4.5A1.5 1.5 0 0 1 9 5v10a1.5 1.5 0 0 0-1.5-1.5H3Zm12 0h-4.5A1.5 1.5 0 0 0 9 5v10a1.5 1.5 0 0 1 1.5-1.5H15Z",
  db: "M3 4.5c0-1.4 2.7-2.5 6-2.5s6 1.1 6 2.5-2.7 2.5-6 2.5-6-1.1-6-2.5Zm0 0v9c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5v-9M3 9c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5",
  gear: "M9 6.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Zm0-4.5v2m0 10v2M2 9h2m10 0h2M4 4l1.4 1.4m7.2 7.2L14 14M4 14l1.4-1.4m7.2-7.2L14 4",
  lock: "M4.5 8h9a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Zm1.5 0V5.5a3 3 0 0 1 6 0V8",
  chat: "M4.5 3h9A1.5 1.5 0 0 1 15 4.5V11a1.5 1.5 0 0 1-1.5 1.5H8.2L5 15.2v-2.7h-.5A1.5 1.5 0 0 1 3 11V4.5A1.5 1.5 0 0 1 4.5 3Z M6 6.5h6M6 9h4",
  shield: "M9 1.8 3.5 4v4.4c0 3.5 2.4 6.4 5.5 7.8 3.1-1.4 5.5-4.3 5.5-7.8V4Z",
  key: "M7 12.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7Zm3.5-3.5H17m-2.5 0v2.5M12 9v1.8",
  trash: "M3 5h12m-2 0-.7 10a1.5 1.5 0 0 1-1.5 1.4H7.2a1.5 1.5 0 0 1-1.5-1.4L5 5m2.5-2.5h3",
  sun: "M9 6a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm0-4.5v1.5m0 12v1.5M1.5 9H3m12 0h1.5M3.7 3.7l1 1m8.6 8.6 1 1m0-10.6-1 1m-8.6 8.6-1 1",
  moon: "M14.5 10.8A6 6 0 0 1 7.2 3.5a6 6 0 1 0 7.3 7.3Z",
  monitor: "M2 3h14v9.5H2Zm4.5 12.5h5",
  tick: "m3.5 9.5 3.5 3.5 7.5-8",
  dot: "M9 8.9v.2",
  warn: "M9 2.5 1.8 15h14.4Z M9 7v3.8m0 2.2v.2",
  file: "M5 2.5h6.5l3.5 3.5v9.5H5Z M11.5 2.5V6H15 M7.5 9.5h5m-5 3h5",
  arrow: "M3.5 9h11m-4-4 4 4-4 4",
  sidebar: "M2.5 3.5h13v11h-13Zm4.5 0v11",
  help: "M9 2a7 7 0 1 0 0 14A7 7 0 0 0 9 2Z M7 7a2 2 0 1 1 2.9 1.8c-.6.3-.9.8-.9 1.4v.3 M9 12.7v.2",
} as const;

export type IconName = keyof typeof ICON_PATHS;

export function NavIcon({ name, size }: { name: IconName; size?: number | undefined }): ReactNode {
  return <Icon d={ICON_PATHS[name]} size={size} />;
}
