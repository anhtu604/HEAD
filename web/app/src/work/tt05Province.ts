// Dữ liệu của hộp thoại Xuất Word và màn Chỉ tiêu và số ước tính (tuyến Tỉnh). Mọi số do C# tính và định dạng.
export type ProvinceQuery = { year?: number; months?: number; cut?: string };
export type ProvinceSource = { id: "quarterly" | "annual" | "hiv" | "goals"; name: string; level: "ok" | "part" | "none"; state: string; note: string; action?: string | null };
export type ProvinceCheck = {
  province: string; place: string; years: number[]; year: number; months: number; cut: string; cutMin: string; cutMax: string; hasHiv: boolean;
  quarterEnd: string; ready: boolean; fileName: string; sources: ProvinceSource[]; flags: number; flagFile?: number | null; manual: string;
};
export const REPORT_PERIODS = [[3, "Quý I"], [6, "6 tháng đầu năm"], [9, "9 tháng đầu năm"], [12, "Cả năm"]] as const;

export type GoalKind = "target" | "plhiv" | "group";
export type StoredGoal = { year: number | null; key?: string; value: string; source?: string; date?: string };
/** Số người nhiễm của một năm. Cùng năm có các số khác nhau thì `value` trống, `conflict` liệt kê từng số kèm tên đã lưu. */
export type StoredPlhiv = StoredGoal & { conflict?: { text: string; numbers: (StoredGoal & { area: string })[] } };
export type Goals = {
  province: string; scope?: string | null; years: number[]; year: number; names: string[];
  targets: StoredGoal[]; plhiv: StoredPlhiv[]; plhivParts: string[]; groups: StoredGoal[]; groupNames: { id: string; name: string }[];
};
export type GoalChange = { kind: GoalKind; year: number | null; key: string; value: string; source: string };
export type ImportItem = GoalChange & { sheet: string; cell: string; name: string; old?: string | null; oldSource: string; conflict: boolean };
export type GoalsImport =
  | { cancelled: true }
  | { cancelled?: undefined; fileName: string; years: number[]; same: number; items: ImportItem[]; errors: { sheet: string; cell: string; message: string }[] };

export const itemId = (i: ImportItem) => `${i.sheet}!${i.cell}`;

/** Các số sẽ gửi đi lưu: số mới và số chỉ đổi nguồn luôn lấy theo tệp, số trùng lấy theo lựa chọn của từng dòng. */
export const chosenItems = (items: ImportItem[], picks: Record<string, "saved" | "file">): GoalChange[] =>
  items.filter(i => !i.conflict || picks[itemId(i)] === "file").map(({ kind, year, key, value, source }) => ({ kind, year, key, value, source }));

/** "2025 và 2026", "2024, 2025 và 2026". */
export const joined = (years: number[]) => years.length < 2 ? years.join("") : `${years.slice(0, -1).join(", ")} và ${years.at(-1)}`;
