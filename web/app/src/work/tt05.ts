export const levels = { L: "Lỗi logic", R: "Cần rà soát", T: "Thông tin" };
export type Level = keyof typeof levels;
export type Finding = {
  facility?: boolean; code: string; level: Level; title: string; sheet: string;
  period: string | null; unit: string | null; cells: string[]; details: string[]; sources: string[];
};
export type Check = {
  findings: Finding[];
  missing?: string[]; notices: string[];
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
  visible: boolean; group: Group; name: string; checks: string; example: string; mayBeValid: string;
  action: string; threshold: number | null; minDen: number;
};
export type Guide = Map<string, Rule>;
export type Change = { reset: true } | { code: string; visible: boolean };
export type Actions = { rules: Guide; update: (change: Change) => void; open: (code: string) => void; saving: boolean };
