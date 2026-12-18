// Tầng của bản đồ ở tuyến Trung ương và tuyến Viện (D10, 2.0.3): Toàn quốc (hoặc vùng của Viện) › Tỉnh › Xã. Mỗi tầng là một
// lần bấm trên bản đồ: bấm tỉnh đặt Tỉnh/TP của Bộ lọc chung, bấm xã đặt bộ lọc xã. Ngăn xếp nhớ bộ lọc trước mỗi lần bấm để
// "Lên một tầng" trả lại đúng bộ lọc cũ (ví dụ ba tỉnh đã chọn trước khi bấm vào một tỉnh). Ngăn xếp giữ ở khung chính nên còn
// nguyên khi đổi màn (Tình hình dịch, Chất lượng dữ liệu dùng chung Bộ lọc chung). Bộ lọc đổi ở nơi khác (thanh Bộ lọc) thì
// các tầng không còn khớp bị bỏ; khi đó tầng vẫn suy ra từ bộ lọc hiện tại.
import { setFilter, type FilterSelection } from "./analysis";
import type { TierId } from "./work";

export type DrillKind = "province" | "commune";

/** Một lần bấm xuống tầng dưới: tên tầng, giá trị bộ lọc trước và sau lần bấm. */
export type DrillStep = { kind: DrillKind; label: string; before: string[] | undefined; after: string[] };

/** Một mục của thanh đường dẫn; mục đầu là gốc (không có kind). */
export type DrillCrumb = { label: string; kind: DrillKind | null };

const sameSet = (a: readonly string[] | undefined, b: readonly string[] | undefined) =>
  (a?.length ?? 0) === (b?.length ?? 0) && (a ?? []).every((x) => (b ?? []).includes(x));

/** Có thanh đường dẫn theo tầng ở tuyến này không (tuyến xã, tỉnh đã cố định tỉnh). */
export const drillTier = (tier: TierId | null | undefined) => tier === "TW" || tier === "VIEN";

/** Tên gốc của thanh đường dẫn: "Toàn quốc" ở tuyến Trung ương, vùng của Viện ở tuyến Viện. */
export const drillRoot = (tier: TierId, areaLabel: string) => (tier === "TW" ? "Toàn quốc" : areaLabel || "Toàn vùng");

/**
 * Các tầng còn khớp với bộ lọc hiện tại. Tầng tỉnh khớp khi Tỉnh/TP của bộ lọc đúng bằng giá trị sau lần bấm; tầng xã khớp
 * khi bộ lọc xã đúng bằng giá trị sau lần bấm (và tầng tỉnh trước nó còn khớp). Không còn tầng tỉnh nào mà bộ lọc chỉ còn
 * một tỉnh trên bản đồ thì suy ra tầng tỉnh đó; có bộ lọc xã mà không có tầng xã thì suy ra tầng "Xã đã lọc".
 */
export function drillSteps(steps: readonly DrillStep[], filter: FilterSelection, mapProvinces: readonly string[]): DrillStep[] {
  const out: DrillStep[] = [];
  for (const s of steps) {
    if (s.kind === "province" && out.length === 0 && sameSet(filter.province, s.after)) out.push(s);
    else if (s.kind === "commune" && out.every((x) => x.kind === "province") && sameSet(filter.communeKey, s.after)) out.push(s);
    else break;
  }
  if (!out.some((s) => s.kind === "province") && (filter.province?.length ?? 0) > 0 && mapProvinces.length === 1) {
    out.unshift({ kind: "province", label: mapProvinces[0]!, before: undefined, after: filter.province! });
  }
  if (!out.some((s) => s.kind === "commune") && (filter.communeKey?.length ?? 0) > 0) {
    out.push({ kind: "commune", label: "Xã đã lọc", before: undefined, after: filter.communeKey! });
  }
  return out;
}

/** Thanh đường dẫn: gốc rồi các tầng còn khớp. */
export function drillCrumbs(root: string, steps: readonly DrillStep[]): DrillCrumb[] {
  return [{ label: root, kind: null }, ...steps.map((s) => ({ label: s.label, kind: s.kind }))];
}

/** "Toàn quốc › Tỉnh X › Xã Y": ghi lên ảnh và trang Excel của bản đồ. */
export const drillPath = (crumbs: readonly DrillCrumb[]) => crumbs.map((c) => c.label).join(" › ");

/** Bộ lọc khi lên tới mục <paramref name="level"/> của thanh đường dẫn (0 là gốc): trả lại bộ lọc trước các lần bấm sau mục đó. */
export function drillUpTo(filter: FilterSelection, steps: readonly DrillStep[], level: number): { filter: FilterSelection; steps: DrillStep[] } {
  let f = filter;
  for (let i = steps.length - 1; i >= level; i--) {
    const s = steps[i]!;
    f = setFilter(f, s.kind === "province" ? "province" : "communeKey", s.before ?? []);
  }
  return { filter: f, steps: steps.slice(0, level) };
}
