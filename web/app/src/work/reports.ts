// Màn Báo cáo (analysis.reports, analysis.exportReport trong AnalysisBridge.Reports.cs): các bảng của tab Báo cáo HEAD 1.0
// (bảng 1–12 tình hình dịch, 13–19 chất lượng dữ liệu) theo Bộ lọc chung, kỳ và ngày chốt, và sổ Excel "Báo cáo 19 bảng".
// Bảng 12b chỉ có ở tuyến trung ương; bảng 16, 18, 19 chỉ có khi tệp có các cột tương ứng.

/** Ô của bảng: số (hiển thị theo vi-VN) hoặc chữ đã định dạng sẵn ("49,5%", "—"); null là ô trống. */
export type ReportCell = number | string | null;

export type ReportTable = { title: string; headers: string[]; rows: ReportCell[][] };

export type ReportsResult = {
  /** Tên tệp mặc định của sổ Excel: Bao_cao_HIV_yyyymmdd.xlsx. */
  fileName: string;
  /** Số bảng tình hình dịch (đứng trước các bảng chất lượng dữ liệu). */
  epiCount: number;
  /** Dòng "Bộ lọc đang áp dụng" ghi vào trang "Bo loc". */
  filters: { label: string; value: string }[];
  tables: ReportTable[];
};

export type ExportResult = { cancelled: true } | { saved: true; fileName: string; folder: string };

/** Số thứ tự, tên bảng và phần ghi chú sau dấu "•" của tiêu đề: "4. Ca mới theo nhóm tuổi • So sánh cùng kỳ…". */
export function splitTitle(title: string): { no: string; name: string; note: string } {
  const m = /^(\d+[a-z]?)\.\s*(.*)$/.exec(title);
  const rest = m ? m[2]! : title;
  const dot = rest.indexOf(" • ");
  return {
    no: m ? m[1]! : "",
    name: dot >= 0 ? rest.slice(0, dot) : rest,
    note: dot >= 0 ? rest.slice(dot + 3) : "",
  };
}

/** Chữ hiển thị của một ô: số theo vi-VN (tối đa 3 chữ số thập phân), chữ giữ nguyên, ô trống để trống. */
export function cellText(c: ReportCell): string {
  if (c === null) return "";
  return typeof c === "number" ? c.toLocaleString("vi-VN") : c;
}

/** Ô số (căn phải) hay chữ dạng số ("49,5%", "+12", "—"). */
export function numericCell(c: ReportCell): boolean {
  return typeof c === "number" || (typeof c === "string" && /^[+\-−]?[\d.,]+%?$|^—$|^–$/.test(c.trim()));
}

/**
 * Bảng dạng văn bản để dán vào Excel hoặc Word: tiêu đề, dòng trống, tiêu đề cột rồi các dòng, cách nhau bằng tab. Số không
 * nhóm hàng nghìn, phần thập phân dùng dấu phẩy như cách ghi số của Việt Nam.
 */
export function tableText(t: ReportTable): string {
  const cell = (c: ReportCell) =>
    c === null ? "" : typeof c === "number" ? String(c).replace(".", ",") : c.replace(/[\t\r\n]+/g, " ");
  return [t.title, "", t.headers.map(cell).join("\t"), ...t.rows.map((r) => r.map(cell).join("\t"))].join("\r\n");
}

/** Câu báo sau khi lưu: "Đã lưu Bao_cao_HIV_20261213.xlsx vào D:\Bao cao". */
export function savedMessage(r: ExportResult): string | null {
  return "saved" in r ? `Đã lưu ${r.fileName} vào ${r.folder}` : null;
}

/** Tên tệp mặc định theo ngày hôm nay như C# đặt: "Danh_sach_chat_luong_du_lieu_" → "Danh_sach_chat_luong_du_lieu_20261213.xlsx". */
export function datedFileName(prefix: string, now: Date = new Date()): string {
  const p2 = (n: number) => String(n).padStart(2, "0");
  return `${prefix}${now.getFullYear()}${p2(now.getMonth() + 1)}${p2(now.getDate())}.xlsx`;
}
