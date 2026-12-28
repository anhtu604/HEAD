export const levels = { L: "Lỗi logic", R: "Nên xem lại", T: "Thông tin" };
export type Level = keyof typeof levels;
export type Finding = {
  facility?: boolean; code: string; level: Level; title: string; sheet: string;
  period: string | null; unit: string | null; cells: string[]; details: string[]; sources: string[];
  /** Tên ngắn, tên chủ đề của bảng, hai số cuối dòng. */
  short?: string; topic?: string; vs?: { left: string; op?: string; right?: string; count: number } | null;
};
/** Một ô góp vào phép so. <c>file</c> chỉ có khi ô thuộc tệp khác tệp đang kiểm. */
export type PairCell = { sheet: string; cell: string; period: string; name: string; unit: string; minus: boolean; value: string; file: string | null };
export type Pair = {
  op: string; left: string; right: string; leftName: string; rightName: string; percent: boolean; say: string; must: string; source: string | null;
  leftCells: PairCell[]; rightCells: PairCell[];
};
export type Detail = { total: number; pairs: Pair[] };
export type Check = {
  findings: Finding[];
  missing?: string[]; notices: string[];
  /** Ghi chú phải thấy ngay trên đầu màn. */
  alerts?: string[];
  comparedRows: number | null;
  coverage: Record<string, { ran: number; skipped: number; reasons: Record<string, number> }>;
  counts: Record<Level, number>;
  sheets: { name: string; status: "ok" | "missing" | "mismatch"; missingColumns: string[] }[];
};

export const groups = { fix: "Cần sửa", review: "Nên xem lại", info: "Chỉ để biết" };
export type Group = keyof typeof groups;
export const ordered = Object.keys(groups) as Group[];
export type Rule = {
  code: string; level: Level; condition: string; advice: string; section: string;
  visible: boolean; group: Group; name: string; short: string; must: string; step: string; unless: string; checks: string; example: string; mayBeValid: string;
  action: string; threshold: number | null; minDen: number;
};
export type Guide = Map<string, Rule>;
export type Change = { reset: true } | { code: string; visible: boolean };
export type Actions = { rules: Guide; update: (change: Change) => void; open: (code: string) => void; saving: boolean };

/** "Quý 3 - Năm 2026" → "Quý 3/2026". */
export const quarter = (period: string) => period.replace(/^Quý ([1-4]) - Năm (\d{4})$/, "Quý $1/$2");

/** Nơi của một phát hiện: "Quý 3/2026 · Bảng 8, PrEP". */
export const place = (f: Finding) =>
  [f.period && quarter(f.period), f.sheet === "*" ? "Nhiều bảng" : [f.sheet, f.topic].filter(Boolean).join(", ")].filter(Boolean).join(" · ");

/** Ô cần tìm trong tệp đang kiểm, xếp theo bảng. Ô của tệp khác không tính vì người dùng không mở tệp đó ở bước này. */
export function ownCells(f: Finding, pairs: Pair[]): [sheet: string, cells: string[]][] {
  const found = new Map<string, Set<string>>();
  const add = (sheet: string, cell: string) => { if (!found.has(sheet)) found.set(sheet, new Set()); found.get(sheet)!.add(cell); };
  for (const p of pairs) for (const c of [...p.leftCells, ...p.rightCells]) if (!c.file) add(c.sheet, c.cell);
  if (!found.size && f.sheet !== "*") for (const c of f.cells) add(f.sheet, c);
  return [...found].map(([sheet, cells]) => [sheet, [...cells]]);
}
