// Kiểu dữ liệu của Thông tư 05 tuyến xã (tt05.commune, tt05.overview). C# tính sẵn mọi số và câu so sánh; ở đây chỉ trình bày.
import type { Figure } from "./tt05View";

export type TableState = "number" | "zero" | "blank";
export type Added = { value?: number; reason: string; wrong: boolean };
export type HarmItem = { name: string; value?: number; added: Added };
export type CellState = "value" | "blank" | "norow" | "text";
export type Cell = { value?: number; state: CellState };
export type UnitLine = { name: string; sub: boolean; own: Cell; units: Cell[]; sum?: number; kind: "same" | "diff" | "none"; text: string };
export type CommuneView = {
  commune: string;
  periods: { id: string; label: string; year: number; quarter: number; open: boolean }[];
  period: string; label: string; open: boolean; files: string[];
  tables: { sheet: string; name: string; state: TableState }[];
  summary: string;
  cards: { id: string; title: string; value?: number; unit: string; more: string; how: string; text: string; flag: string }[];
  missingCards: string[];
  harm?: { zero: boolean; items: HarmItem[]; groups: { name: string; items: HarmItem[] }[]; zeroGroups: string[]; blankGroups: string[]; flag: string };
  trend: { label: string; tests?: number; pregnant?: number; reason: string }[];
  trendNote: string;
  groups?: { bars: { name: string; value: number }[]; zero: string[]; blank: string[] };
  other: string[];
  units: string[];
  parts: { title: string; note: string; lines: UnitLine[]; quiet: string }[];
  second: { sheet: string; name: string; cells: number; lines: { name: string; second?: number; own?: number }[] }[];
};

export type ChoiceFile = { id: number; fileName: string; importedAt: string; newest: boolean; units: boolean };
export type Choice = {
  period: string; label: string; files: ChoiceFile[];
  differences: { sheet: string; unit: string; name: string; values: string[] }[];
  more: number; chosen: number | null;
};
export type CommuneOverview = {
  commune: string; province: string;
  files: { id: number; fileName: string; importedAt: string; periods: string[]; units: number }[];
  latest: { label: string; open: boolean; summary: string } | null;
  review: number;
  choices: Choice[];
};

/** Tệp phải hỏi trước khi nạp: tên xã trong tệp khác xã đang chọn, hoặc nhiều nơi cùng tên. */
export type CommuneQuestion = {
  index: number; name: string; commune: string; selected: string; province: string; kind: "different" | "ambiguous"; provinces: string[]; reason: string;
};

/** "Quý 1 - Năm 2026", "Quý 2 - Năm 2026" → "Quý 1, 2/2026". */
export function periodsText(labels: string[]): string {
  const years = new Map<string, string[]>();
  for (const label of labels) {
    const m = /^Quý ([1-4]) - Năm (\d{4})$/.exec(label);
    if (m) years.set(m[2]!, [...(years.get(m[2]!) ?? []), m[1]!]);
  }
  return [...years].sort(([a], [b]) => a.localeCompare(b)).map(([year, quarters]) => `Quý ${quarters.sort().join(", ")}/${year}`).join(" · ") || "Chưa rõ quý";
}

/** Số đếm cho các biểu đồ dùng chung. Không có số thì để trống, không thành 0. */
export const count = (value: number | undefined, reason?: string): Figure =>
  ({ unit: "Count", ...(value === undefined ? {} : { value }), ...(reason ? { reason } : {}), small: false, wrong: false, used: 1, total: 1, notes: [] });

export type DetailRow = { cell: string; name: string; split: boolean; own?: string; units?: string; each?: string; gap?: string; text: string };

/** Tách dòng chi tiết XA-01, XA-02 thành cột để dễ đọc. Dòng không đúng mẫu thì giữ nguyên câu. */
export function detailRow(detail: string): DetailRow {
  const head = /^([A-Z]+\d+) · (.*?): (.*)$/.exec(detail);
  if (!head) return { cell: "", name: "", split: false, text: detail };
  const path = head[2]!.split(" · ").filter(p => !/^(Người từ 15 tuổi.*|Số lượng|Số khách hàng|Số người được nhận dịch vụ)$/.test(p));
  const row: DetailRow = {
    cell: head[1]!, split: /^(Nam|Nữ)$/.test(path.at(-1) ?? ""),
    name: path.filter((p, i) => i < path.length - 1 || p !== "Tổng số").join(" · "), text: head[3]!,
  };
  const sum = /^Xã (chưa có số|\S+?), (?:các đơn vị cộng (\S+)|đơn vị chưa có số) \((.*)\)(?:, chênh (\S+))?\. HEAD/.exec(row.text);
  if (sum) return { ...row, own: sum[1]!, units: sum[2] ?? "Chưa có số", each: sum[3]!, ...(sum[4] ? { gap: sum[4] } : {}) };
  const second = /ghi (.+?)\. HEAD chưa dùng số này$/.exec(row.text);
  return second ? { ...row, own: second[1]! } : row;
}
