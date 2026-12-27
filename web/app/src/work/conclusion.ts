// Câu kết luận dưới tên thẻ (UX06, mockup duyệt 27/12/2026). Câu do quy tắc sinh ra từ đúng số đang hiện; không đủ cơ sở thì
// không có câu nào, thẻ giữ nguyên như cũ.
import type { Cascade, Count, Movement, MovementRow } from "./analysis";

/** Dưới mức này thì không nêu nhóm nổi bật và không so theo nhóm (cùng ngưỡng với cảnh báo kết nối ARV của IssueFinder). */
export const MIN_CASES = 20;
/** Từ mức này thì phần "Không rõ" đủ lớn để làm đổi nhóm cao nhất, nên không kết luận. */
export const MAX_UNKNOWN = 0.2;

/** Chênh ít hơn mức này thì chỉ báo tổng, không nêu nhóm: vài ca có thể chỉ là dao động. */
export const MIN_MOVE = 5;

const isUnknown = (label: string) => /^(không rõ|không xác định|chưa xác định)/i.test(label);
/** Nhóm gộp không nói lên điều gì nên không bao giờ được nêu tên. */
const isVague = (label: string) => isUnknown(label) || /^(khác|còn lại)$/i.test(label);

export type Leading = { label: string; share: number };

/** Nhóm có số lớn nhất, hoặc null khi ít ca, nhiều "Không rõ", đồng hạng hay nhóm lớn nhất là "Khác". */
export function leading(rows: Count[]): Leading | null {
  const total = rows.reduce((n, r) => n + r.value, 0);
  if (total < MIN_CASES) return null;
  const unknown = rows.filter((r) => isUnknown(r.label)).reduce((n, r) => n + r.value, 0);
  if (unknown / total >= MAX_UNKNOWN) return null;
  const [first, second] = [...rows].sort((a, b) => b.value - a.value);
  if (!first || isVague(first.label) || first.value === second?.value) return null;
  return { label: first.label, share: first.value / total };
}

/** Phần sau tên nhóm: "chiếm 64,1% ca mới" khi quá nửa, không thì "cao nhất, 46,1% ca mới". */
export const leadingText = (l: Leading, share: string) => (l.share > 0.5 ? `chiếm ${share} ca mới` : `cao nhất, ${share} ca mới`);

export const diffOf = (r: { before: number; after: number }) => r.after - r.before;

/** Đủ ca ở cả hai năm để so theo nhóm. */
export const enoughToCompare = (m: Movement) => m.before >= MIN_CASES && m.after >= MIN_CASES;

/**
 * Nhóm tăng (tổng tăng) hoặc giảm (tổng giảm) nhiều nhất; tổng không đổi hoặc chênh quá ít thì null. Null cả khi đồng hạng, hoặc nhóm "Khác",
 * "Không rõ" đổi nhiều hơn nhóm có tên: lúc đó chưa biết phần thay đổi nằm ở đâu.
 */
export function mainMover(rows: MovementRow[], total: number): MovementRow | null {
  const sign = Math.sign(total);
  const same = rows.filter((r) => Math.sign(diffOf(r)) === sign && sign !== 0).sort((a, b) => Math.abs(diffOf(b)) - Math.abs(diffOf(a)));
  const first = same[0];
  if (!first || Math.abs(diffOf(first)) < MIN_MOVE || first.unknown || isVague(first.label)) return null;
  return same[1] && diffOf(same[1]) === diffOf(first) ? null : first;
}

/** Dòng gộp cũng để màu xám như "Không rõ" (unknown) vì không phải một nhóm. Tối đa 8 dòng: nhiều hơn thì giữ 3 dòng tăng, 3 dòng giảm nhiều nhất, gộp phần giữa; "Không rõ" luôn đứng cuối. */
export function foldRows(rows: MovementRow[], noun = "nhóm"): MovementRow[] {
  const known = rows.filter((r) => !r.unknown);
  const unknown = rows.filter((r) => r.unknown);
  if (known.length <= 7) return rows;
  const sorted = [...known].sort((a, b) => diffOf(b) - diffOf(a));
  const middle = sorted.slice(3, -3);
  const rest = middle.reduce((s, r) => ({ ...s, before: s.before + r.before, after: s.after + r.after }),
    { label: `${middle.length} ${noun} còn lại`, before: 0, after: 0, unknown: true });
  return [...sorted.slice(0, 3), ...sorted.slice(-3), rest, ...unknown];
}

export const CASCADE_STEPS = ["biết tình trạng", "điều trị ARV", "ức chế tải lượng virus"] as const;

/** Số cần thêm của từng bước; null khi không tính được, kể cả khi tệp không có số điều trị hay tải lượng nào. */
export function cascadeNeeds(c: Cascade): (number | null)[] {
  return [c.lacking[0] ?? null, c.treated > 0 ? c.lacking[1] ?? null : null, c.treated > 0 && (c.tested ?? 0) > 0 ? c.lacking[2] ?? null : null];
}

/** Bước thiếu nhiều người nhất trong các bước tính được. Có bước chưa tính được thì câu phải nói rõ. */
export function cascadeText(c: Cascade): { before: string; step: string; after: string } | null {
  if (c.alive < MIN_CASES) return null;
  const known = cascadeNeeds(c).map((n, i) => ({ n, i })).filter((x): x is { n: number; i: number } => x.n !== null);
  const all = known.length === 3;
  if (known.length < 2) return null;
  const most = known.reduce((a, b) => (b.n > a.n ? b : a));
  if (most.n === 0) return { before: all ? "Đã đạt cả ba mục tiêu 95%" : `Đã đạt 95% ở ${known.length} bước tính được`, step: "", after: "" };
  return {
    before: all ? "Thiếu nhiều nhất ở bước " : `Trong ${known.length} bước tính được, thiếu nhiều nhất ở bước `,
    step: CASCADE_STEPS[most.i]!,
    after: `: cần thêm ${most.n.toLocaleString("vi-VN")} người`,
  };
}
