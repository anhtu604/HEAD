// Danh sách hồ sơ của màn Chất lượng dữ liệu và màn Vấn đề (analysis.records, analysis.record trong AnalysisBridge.Records.cs). Có thông
// tin định danh: tuyến xã, tuyến tỉnh và tuyến Trung ương xem được (tiers.json allowIdentifiedExports, LECH-22); tuyến Viện bị chặn ở C#.
import type { TierId } from "./work";
import { formatNumber } from "./work";

export type RecordItem = { id: string; section: string; label: string; deduped: boolean; base: "raw" | "alive" | "analysis" };

export type RecordRow = {
  src: number;
  code: string | null;
  name: string | null;
  birth: string | null;
  sex: string | null;
  commune: string;
  dx: string | null;
  dxValid: boolean;
  /** Nội dung cần rà soát (mục cờ lỗi) hoặc lý do trùng lặp (mục trùng). */
  note: string | null;
};

export type RecordList = {
  item: RecordItem;
  total: number;
  matched: number;
  page: number;
  pageSize: number;
  pages: number;
  hasCode: boolean;
  hasName: boolean;
  communes: { value: string; label: string; count: number }[];
  rows: RecordRow[];
};

export type RecordDetail = Omit<RecordRow, "note"> & {
  province: string;
  fields: { label: string; value: string | null }[];
  logic: { label: string; detail: string }[];
  duplicates: string[];
  items: RecordItem[];
};

/** Một dòng nhật ký xuất dữ liệu định danh (session.identifiedExports): đúng 5 trường, không có nội dung hay đường dẫn. */
export type IdentifiedExportLog = {
  id: number;
  at: string;
  tier: string;
  tierLabel: string;
  account: string;
  type: string;
  rows: number;
};

const IDENTIFIED_EXPORT_LABELS: Record<string, string> = {
  qualityList: "Danh sách chất lượng dữ liệu",
  dedupList: "Danh sách gộp trùng",
  dedupDecisions: "Quyết định gỡ trùng (JSON)",
  "link-reconciliation": "Danh sách đối soát HIV INFO – HMED",
  "link-warnings": "Ca chưa khớp và cảnh báo ghép nối",
  "link-combined": "Bộ dữ liệu chung sau ghép",
  "link-deaths": "Đối soát tử vong Sổ A6",
};

/** Nhãn tiếng Việt của 7 loại tệp xuất có định danh. */
export const identifiedExportLabel = (type: string) => IDENTIFIED_EXPORT_LABELS[type] ?? type;

/** Mục được mở từ màn Chất lượng. */
export type OpenList = { id: string };

/** Tuyến được xem danh sách có định danh (như tiers.json, LECH-22: xã, tỉnh, Trung ương; Viện bị chặn). */
export const canListRecords = (tier: TierId | null | undefined) => tier === "XA" || tier === "TINH" || tier === "TW";

/** Nhãn mục bỏ số thứ tự của HEAD 1.0 ("4. Thiếu …" → "Thiếu …"). */
export const itemTitle = (label: string) => label.replace(/^\d+\.\s+/, "");

const SECTIONS: Record<string, string> = {
  "Gộp trùng và cờ": "Gộp trùng và cờ",
  "A. Thiếu thông tin (còn sống)": "Thiếu thông tin",
  "B. Xét nghiệm nhiễm mới": "Xét nghiệm nhiễm mới",
  "C. Lỗi logic": "Cờ lỗi logic",
  "D. Thời gian chuyển GSCB (12 tháng)": "Thời gian chuyển GSCB",
};

/** Nhóm của mục, viết ngắn cho dòng trên tiêu đề. */
export const sectionTitle = (section: string) => SECTIONS[section] ?? section;

/** Mục danh sách có hỗ trợ xuất Excel chất lượng dữ liệu hay không (ẩn với cảnh báo issue.* và phễu funnel.*). */
export const canExportRecordItem = (item: string) => !item.startsWith("issue.") && !item.startsWith("funnel.");

/** Dòng trên tiêu đề khung danh sách: màn và nhóm của mục ("Vấn đề" cho cảnh báo, "Tình hình dịch · Phễu dữ liệu" cho phễu). */
export const panelCaption = (section: string) =>
  section === "Vấn đề"
    ? "Vấn đề"
    : section === "Phễu dữ liệu"
      ? "Tình hình dịch · Phễu dữ liệu"
      : `Chất lượng dữ liệu · ${sectionTitle(section)}`;

/** Dòng dưới tiêu đề: số hồ sơ, tập dữ liệu, ngày chốt. */
export function listSummary(list: RecordList, cutoff: string | null): string {
  const n = `${formatNumber(list.total)} hồ sơ${list.item.base === "alive" ? " còn sống" : ""}`;
  const data = list.item.deduped ? "dữ liệu đã gộp trùng" : "dữ liệu thô";
  return [n, data, cutoff ? `ngày chốt ${cutoff}` : null].filter(Boolean).join(" · ");
}

/** "1–50 / 96"; không có dòng: "0 / 0". */
export function pageRange(list: RecordList): string {
  if (list.matched === 0) return "0 / 0";
  const from = list.page * list.pageSize + 1;
  const to = Math.min(list.matched, from + list.pageSize - 1);
  return `${formatNumber(from)}–${formatNumber(to)} / ${formatNumber(list.matched)}`;
}

/** Tham số gửi C#: truy vấn của màn phân tích kèm mục, tìm, xã, trang. */
export function listParams(
  query: { filter: unknown; period: unknown; cutoff: unknown },
  item: string,
  search: string,
  commune: string | null,
  page: number,
) {
  return { ...query, item, search: search.trim(), commune, page };
}
