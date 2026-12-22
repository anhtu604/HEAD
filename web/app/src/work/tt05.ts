export const levels = { L: "Lỗi logic", R: "Cần rà soát", T: "Thông tin" };
export type Level = keyof typeof levels;
export type Finding = {
  code: string; level: Level; title: string; sheet: string;
  period: string | null; unit: string | null; cells: string[]; details: string[]; sources: string[];
};
export type Check = {
  findings: Finding[];
  notices: string[];
  comparedRows: number | null;
  coverage: Record<string, { ran: number; skipped: number; reasons: Record<string, number> }>;
  counts: Record<Level, number>;
  sheets: { name: string; status: "ok" | "missing" | "mismatch"; missingColumns: string[] }[];
};

export type Rule = { code: string; level: Level; condition: string; advice: string };
export type Guide = Map<string, Rule>;
