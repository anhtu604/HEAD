// Danh sách hồ sơ bịa cho máy chủ giả khi phát triển (không có trong bản dựng): họ tên, mã hồ sơ, xã đều bịa, như concept.
import { fold } from "../work/work";
import { mockIssueLabels } from "./mockIssues";
import type { RecordDetail, RecordItem, RecordList, RecordRow } from "../work/records";

const COMMUNES = ["Phường An Lạc", "Xã Bình Minh", "Phường Hòa Bình", "Xã Tân Phú", "Xã Phú Thạnh"];
const FAMILY = ["Nguyễn", "Trần", "Lê", "Phạm", "Võ", "Đỗ", "Bùi", "Hồ", "Ngô", "Mai"];
const MIDDLE = ["Văn", "Thị", "Hoàng", "Minh", "Đức"];
const GIVEN = ["Phúc", "Hạnh", "Long", "Thu", "Quân", "Mai", "Toàn", "Yến", "Anh", "Lợi"];

const SECTIONS: [RegExp, string][] = [
  [/^funnel\./, "Phễu dữ liệu"],
  [/^missing|^cccdInvalid/, "A. Thiếu thông tin (còn sống)"],
  [/^logic/, "C. Lỗi logic"],
  [/^xnnm/, "B. Xét nghiệm nhiễm mới"],
  [/^transfer/, "D. Thời gian chuyển GSCB (12 tháng)"],
];
const LABELS: Record<string, string> = {
  "funnel.read": "Số dòng trong phạm vi",
  "funnel.secondary": "Ca phụ đã loại",
  "funnel.dedup": "Bản ghi trùng đã gộp",
  "funnel.missingDx": "Thiếu/sai ngày XNKĐ",
  "funnel.outOfCutoff": "Ngoài kỳ, sau ngày chốt",
  "funnel.counted": "Số hồ sơ tính (lũy tích)",
  dup: "Tổng số bản ghi trùng đã loại",
  suspect: "Nghi trùng Họ tên + Năm sinh + Giới (chỉ báo, không gộp)",
  cccdConflict: "Trùng CCCD nhưng khác Họ tên/Giới tính/Năm sinh",
  cccdInvalid: "2. Sai định dạng CCCD",
  aliveAnyIssue: "Hồ sơ còn sống có ít nhất 1 cờ (lỗi logic hoặc trùng)",
  "missing.0": "1. Thiếu cả CMND/CCCD",
  "missing.4": "6. Thiếu thông tin dân tộc",
  "logic.1": "2. Đối tượng nguy cơ không phù hợp với đường lây truyền",
};

function item(id: string): RecordItem {
  if (id.startsWith("issue.")) return { id, section: "Vấn đề", label: mockIssueLabels[id] ?? id, deduped: !/LOI_LOGIC|XA_HTCT/.test(id), base: /LOI_LOGIC|XA_HTCT/.test(id) ? "alive" : "analysis" };
  if (id.startsWith("funnel.")) {
    const deduped = id === "funnel.missingDx" || id === "funnel.outOfCutoff" || id === "funnel.counted";
    return { id, section: "Phễu dữ liệu", label: LABELS[id] ?? id, deduped, base: deduped ? "analysis" : "raw" };
  }
  const section = SECTIONS.find(([re]) => re.test(id))?.[1] ?? "Gộp trùng và cờ";
  const raw = /^(dup|suspect|cccdConflict|logic\.(5|12|13|14))$/.test(id);
  return { id, section, label: LABELS[id] ?? id, deduped: id === "suspect", base: raw ? "raw" : "alive" };
}

function rows(id: string): RecordRow[] {
  let seed = [...id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) >>> 0;
  const next = (n: number) => ((seed = (seed * 1103515245 + 12345) >>> 0), seed % n);
  const count =
    id === "funnel.missingDx"
      ? 9
      : id === "funnel.outOfCutoff"
        ? 18
        : id === "funnel.secondary"
          ? 37
          : id === "funnel.dedup"
            ? 312
            : 23 + next(110);
  return Array.from({ length: count }, (_, i) => {
    const year = id === "funnel.outOfCutoff" ? 2026 : 2012 + next(14);
    const female = next(2) === 1;
    const dx =
      id === "funnel.missingDx"
        ? i % 2 === 0
          ? null
          : "13/14/2024"
        : id === "funnel.outOfCutoff"
          ? `${String(1 + (i % 15)).padStart(2, "0")}/12/2026`
          : `${String(1 + next(28)).padStart(2, "0")}/${String(1 + next(12)).padStart(2, "0")}/${year}`;
    const note = id.startsWith("logic.")
      ? "Đối tượng: Nghiện chích ma túy – Đường lây: Tình dục khác giới"
      : id === "dup" || id === "funnel.dedup"
        ? `Gộp trùng bước CCCD với dòng ${10 + i}`
        : id === "funnel.secondary"
          ? `Ca phụ của mã AH-${year}-${String(100 + i).padStart(5, "0")}`
          : id === "funnel.outOfCutoff"
            ? "Ngày XNKĐ sau ngày chốt 30/11/2026"
            : null;
    return {
      src: 2 + i * 7 + next(6),
      code: `AH-${year}-${String(next(1500)).padStart(5, "0")}`,
      name: `${FAMILY[next(10)]} ${female ? "Thị" : MIDDLE[next(5)]} ${GIVEN[next(10)]}`,
      birth: String(1960 + next(45)),
      sex: female ? "Nữ" : "Nam",
      commune: COMMUNES[next(5)]!,
      dx,
      dxValid: id !== "funnel.missingDx",
      note,
    };
  });
}

export function mockRecords(p: { item: string; search?: string; commune?: string | null; page?: number }, province: string): RecordList {
  const all = rows(p.item);
  const key = fold(p.search ?? "").replace(/[^a-z0-9]/g, "");
  const shown = all
    .filter((r) => !p.commune || `${province}|${r.commune}` === p.commune)
    .filter((r) => !key || fold(`${r.code}`).replace(/[^a-z0-9]/g, "").includes(key) || fold(`${r.name}`).replace(/[^a-z0-9]/g, "").includes(key));
  const pageSize = 50;
  const pages = Math.max(1, Math.ceil(shown.length / pageSize));
  const page = Math.min(p.page ?? 0, pages - 1);
  const byCommune = new Map<string, number>();
  for (const r of all) byCommune.set(r.commune, (byCommune.get(r.commune) ?? 0) + 1);
  return {
    item: item(p.item),
    total: all.length,
    matched: shown.length,
    page,
    pageSize,
    pages,
    hasCode: true,
    hasName: true,
    communes: [...byCommune].sort((a, b) => b[1] - a[1]).map(([c, n]) => ({ value: `${province}|${c}`, label: c, count: n })),
    rows: shown.slice(page * pageSize, page * pageSize + pageSize),
  };
}

export function mockRecord(p: { item: string; src: number }, province: string): RecordDetail {
  const r = rows(p.item).find((x) => x.src === p.src) ?? rows(p.item)[0]!;
  const { note: _, ...rest } = r;
  return {
    ...rest,
    province,
    fields: [
      { label: "Số CCCD", value: null },
      { label: "Số CMND", value: null },
      { label: "Hiện trạng cư trú", value: "Đang cư trú" },
      { label: "Đối tượng", value: "Nghiện chích ma túy" },
      { label: "Đường lây", value: "Tình dục khác giới" },
      { label: "Trạng thái người nhiễm", value: "Còn sống" },
    ],
    logic: [{ label: "Đối tượng nguy cơ không phù hợp với đường lây truyền", detail: "Đối tượng: Nghiện chích ma túy – Đường lây: Tình dục khác giới" }],
    duplicates: [],
    items: ["missing.0", "missing.4", "logic.1"].filter((id) => id !== p.item).map(item),
  };
}
