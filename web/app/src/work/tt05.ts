// Dùng chung bản diễn giải do chuyên gia rà soát. Mọi phép tính vẫn ở Tt05Checker.
import guide from "../../../../docs/ke-hoach/2.1.0/QUY_TAC_TT05_02.md?raw";

export const levels = { L: "Lỗi logic", R: "Cần rà soát", T: "Thông tin" };
export type Level = keyof typeof levels;
export type Finding = {
  code: string; level: Level; title: string; sheet: string;
  period: string | null; unit: string | null; cells: string[];
};
export type Check = {
  findings: Finding[];
  counts: Record<Level, number>;
  sheets: { name: string; status: "ok" | "missing" | "mismatch"; missingColumns: string[] }[];
};

export const rules = new Map(guide.split(/\r?\n/).flatMap(line => {
  const [, code, level, condition, advice] = line.split("|").map(x => x.trim());
  if (!code || !condition || !advice || (level !== "L" && level !== "R" && level !== "T")) return [];
  return [[code, { code, level, condition, advice }] as const];
}));
