// Rà soát và gỡ gộp trùng (analysis.dedupGroups, analysis.dedupApply, analysis.dedupUndo, tệp quyết định; AnalysisBridge.Dedup.cs,
// concept docs/concept/ChatLuongDot2.html duyệt 15/12/2026). Lựa chọn gỡ chưa áp dụng chỉ nằm ở giao diện, như dedupPending
// của HEAD 1.0; áp dụng thì C# lưu quyết định trong máy và lần chạy sau nạp lại dữ liệu.
import type { AnalysisQuery } from "./analysis";
import { formatNumber } from "./work";

export type DedupStep = "CCCD" | "CMND" | "XNKĐ";
export type DedupStepFilter = "ALL" | DedupStep;

export const DEDUP_STEPS: DedupStep[] = ["CCCD", "CMND", "XNKĐ"];

export type DedupMember = {
  src: number;
  /** Mã bệnh nhân (che ở tuyến không được xem định danh). */
  code: string;
  master: boolean;
  dx: string;
  updated: string;
  commune: string;
  /** Trường bổ sung cho ca chính, "—" khi không có. */
  filled: string;
};

export type DedupGroup = {
  /** bước|dòng ca chính. */
  id: string;
  index: number;
  step: DedupStep;
  key: string;
  master: number;
  removed: number[];
  members: DedupMember[];
};

export type DedupGroups = {
  identified: boolean;
  reveal: boolean;
  hasCode: boolean;
  steps: Record<DedupStepFilter, number>;
  /** Bản ghi trùng đã gộp trong phạm vi đang xem. */
  records: number;
  filtered: number;
  page: number;
  pages: number;
  groups: DedupGroup[];
  exclusions: number;
  unmerged: number;
};

/** Lựa chọn gỡ chưa áp dụng: mã nhóm → dòng chọn gỡ. */
export type DedupPending = ReadonlyMap<string, ReadonlySet<number>>;

/** STEP_LABELS của HEAD 1.0. */
export const stepLabel = (step: DedupStep): string => (step === "XNKĐ" ? "Ngày XNKĐ" : step);

/** Khóa gộp theo bước (bảng "Gộp trùng theo bước" của tuyến Viện, Trung ương). */
export const stepCriteria = (step: DedupStep): string => `Họ tên + Giới tính + Năm sinh + ${step === "XNKĐ" ? "Ngày XNKĐ" : step}`;

export function dedupParams(query: AnalysisQuery, step: DedupStepFilter, search: string, page: number, reveal: boolean) {
  return { ...query, step, search: search.trim(), page, reveal };
}

/** Chọn hoặc bỏ chọn gỡ một dòng. */
export function togglePending(pending: DedupPending, groupId: string, src: number): DedupPending {
  const next = new Map(pending);
  const set = new Set(next.get(groupId) ?? []);
  if (set.has(src)) set.delete(src);
  else set.add(src);
  if (set.size) next.set(groupId, set);
  else next.delete(groupId);
  return next;
}

/** "Gỡ cả nhóm" / "Bỏ chọn gỡ cả nhóm". */
export function toggleGroup(pending: DedupPending, group: DedupGroup): DedupPending {
  const next = new Map(pending);
  if (groupAllSelected(pending, group)) next.delete(group.id);
  else next.set(group.id, new Set(group.removed));
  return next;
}

export function groupAllSelected(pending: DedupPending, group: DedupGroup): boolean {
  const sel = pending.get(group.id);
  return group.removed.length > 0 && !!sel && group.removed.every((s) => sel.has(s));
}

/** Số bản ghi đang chọn gỡ và số nhóm. */
export function pendingCount(pending: DedupPending): { records: number; groups: number } {
  let records = 0;
  for (const set of pending.values()) records += set.size;
  return { records, groups: pending.size };
}

/** Tham số analysis.dedupApply. */
export function applyParams(pending: DedupPending) {
  return { groups: [...pending].map(([id, set]) => ({ id, srcs: [...set].sort((a, b) => a - b) })) };
}

/** Các dòng đang chọn gỡ, gửi kèm khi xuất danh sách gộp trùng ("Chọn gỡ (chưa áp dụng)"). */
export const pendingSrcs = (pending: DedupPending): number[] => [...pending.values()].flatMap((s) => [...s]).sort((a, b) => a - b);

/** Ghi chú dưới khung (updateDedupPendingUi của HEAD 1.0). */
export function pendingNote(pending: DedupPending, unmerged: number, exclusions: number): string {
  const { records, groups } = pendingCount(pending);
  if (records > 0) return `Đã chọn gỡ ${formatNumber(records)} bản ghi (${formatNumber(groups)} nhóm). Áp dụng thì phân tích chạy lại.`;
  if (unmerged > 0) return `${unmergedLabel(unmerged)}. Chưa có lựa chọn gỡ mới chờ áp dụng.`;
  if (exclusions > 0) return `Đang áp dụng ${formatNumber(exclusions)} cặp loại trừ gộp trùng.`;
  return "Chọn “Gỡ khỏi nhóm” hoặc “Gỡ cả nhóm” nếu phát hiện gộp sai, rồi bấm “Áp dụng gỡ trùng”.";
}

/** dedupUnmergeLabel của HEAD 1.0. */
export const unmergedLabel = (n: number): string => `Đã gỡ ${formatNumber(n)} bản ghi khỏi gộp trùng theo quyết định người dùng`;

/** Kết quả nạp tệp quyết định (dedupImportNote của HEAD 1.0). */
export const importNote = (r: { matched: number; unmatched: number; total: number }): string =>
  `Đã nạp quyết định gỡ trùng: khớp ${formatNumber(r.matched)} quyết định, không khớp ${formatNumber(r.unmatched)} quyết định (tổng ${formatNumber(r.total)}).`;

/** "Nhóm 1–20 / 1.050". */
export function groupRange(g: DedupGroups): string {
  if (g.filtered === 0) return `0 / ${formatNumber(g.steps.ALL)} nhóm`;
  const from = (g.page - 1) * 20 + 1;
  const to = Math.min(g.filtered, g.page * 20);
  return `Nhóm ${formatNumber(from)}–${formatNumber(to)} / ${formatNumber(g.filtered)}`;
}
