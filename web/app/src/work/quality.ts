// Phần tính của các mục thêm vào màn Chất lượng dữ liệu (docs/concept/ChatLuongDot1.html): chuỗi XNNM theo năm, bảng nơi lấy
// máu theo năm, màu ô tỷ lệ của bảng 10 xã.
import type { Count, QualityResult } from "./analysis";
import { qualityLevel } from "./communeMap";

/** Các bước XNNM của cả kỳ (year null) hoặc của một năm phát hiện; năm không có trong kỳ thì dùng cả kỳ. */
export function xnnmSteps(xnnm: NonNullable<QualityResult["xnnm"]>, year: number | null): Count[] {
  const row = year === null ? undefined : xnnm.byYear.find((y) => y.year === year);
  if (!row) return xnnm.steps;
  return xnnm.steps.map((s, i) => ({ label: s.label, value: row.values[i] ?? 0 }));
}

export type SiteRow = { site: string; total: number; counts: number[] };

/** Bảng nơi lấy máu × năm: năm tăng dần; nơi xếp theo tổng giảm dần rồi theo tên (tiếng Việt). */
export function sitePivot(sites: { site: string; year: number; count: number }[]): { years: number[]; rows: SiteRow[] } {
  const years = [...new Set(sites.map((s) => s.year))].sort((a, b) => a - b);
  const bySite = new Map<string, number[]>();
  for (const s of sites) {
    const counts = bySite.get(s.site) ?? years.map(() => 0);
    counts[years.indexOf(s.year)]! += s.count;
    bySite.set(s.site, counts);
  }
  const rows = [...bySite].map(([site, counts]) => ({ site, counts, total: counts.reduce((a, b) => a + b, 0) }));
  rows.sort((a, b) => b.total - a.total || a.site.localeCompare(b.site, "vi"));
  return { years, rows };
}

/** Nền ô tỷ lệ theo các mức của bản đồ chất lượng (0, &lt;5%, 5–10%, 10–20%, ≥20%); mức 0 không tô. */
export function qualityTint(part: number, whole: number): string | undefined {
  if (!whole) return undefined;
  const level = qualityLevel((100 * part) / whole);
  return level === 0 ? undefined : `color-mix(in srgb, var(--color-r${level + 1}) 60%, var(--color-surface))`;
}
