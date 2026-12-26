// Tuyến, địa bàn và nguồn dữ liệu phía giao diện (thiết kế 4.2 bước 3–4, concept Chọn tuyến và Nguồn dữ liệu).
// Kiểm tra chính thức nằm ở C# (WorkBridge); ở đây là kiểu dữ liệu, nhãn và cách định dạng để hiển thị.

import type { CommuneQuestion } from "./tt05Commune";

export type TierId = "XA" | "TINH" | "VIEN" | "TW";

export type TierArea = {
  provinceCode: string | null;
  provinceName: string | null;
  communeCode: string | null;
  communeName: string | null;
  institute: string | null;
};

/** Tuyến đã lưu (`tier.get`, `tier.set`). */
export type TierSelection = { id: TierId; area: TierArea; label: string; shortLabel: string; areaLabel: string };

export type CatalogProvince = { code: string; name: string; communes: number };
export type CatalogInstitute = { id: string; name: string; shortName: string; regionLabel: string; provinces: number };
export type Catalog = { provinces: CatalogProvince[]; institutes: CatalogInstitute[] };
export type Commune = { code: string; name: string };

export type DatasetKind = "hivinfo" | "hmed" | "a6" | "tt05" | "tt05year";

/** Thông tin tệp HMED (tệp đang dùng hay đã gỡ): cơ sở, tỉnh cũ, ngày khám mới nhất ("yyyy-mm-dd" hoặc rỗng). */
export type HmedFileInfo = { facilities: string[]; provinces: string[]; maxVisitDate: string };

/** Thông tin tệp Sổ A6: khoảng ngày tử vong ("yyyy-mm-dd" hoặc rỗng), tối đa ba xã/phường ghi nhiều nhất. */
export type A6FileInfo = { minDeathDate: string; maxDeathDate: string; communes: string[] };

export type Dataset = {
  id: number;
  kind: DatasetKind;
  fileName: string;
  fingerprint: string;
  columnRevision?: string;
  exportDate: string | null;
  importedAt: string;
  rowCount: number;
  active: boolean;
  tt05Period?: string;
  /** Tệp Thông tư 05 của xã: mã tỉnh và mã xã đã chọn lúc nạp. */
  tt05Area?: string;
  /** Các năm trong tệp báo cáo năm Thông tư 05. */
  tt05Years?: number[];
  hmed?: HmedFileInfo;
  a6?: A6FileInfo;
};

export type DataList = { datasets: Dataset[]; storageBytes: number };

export type ImportReply = { cancelled: true } | { cancelled?: false; dataset: Dataset; cases: number; secondary: number; warnings: string[] };

/** Tệp HMED, Sổ A6 không nạp: bỏ qua vì trùng, hoặc từ chối vì không đọc được. */
export type FileNote = { name: string; reason: string };

/** Kết quả nạp HMED, Sổ A6: các tệp đã lưu, tệp trùng bị bỏ qua, tệp lỗi bị từ chối. */
export type HmedImportReply = { cancelled: true } | {
  cancelled?: false; accepted: Dataset[]; skipped: FileNote[]; rejected: FileNote[];
  /** Tệp Thông tư 05 của xã chờ người dùng xác nhận, chưa lưu. */
  pending?: string; questions?: CommuneQuestion[];
};

/** Nạp HMED, Sổ A6: thay mọi tệp đang dùng, hoặc thêm vào. */
export type ImportMode = "replace" | "append";

/** Thẻ tuyến trên màn Chọn tuyến (concept đã duyệt). */
export const TIER_CARDS: { id: TierId; name: string; sub: string; level: number }[] = [
  { id: "XA", name: "Xã, phường", sub: "Cơ sở · so với tỉnh", level: 1 },
  { id: "TINH", name: "Tỉnh, thành phố", sub: "CDC tỉnh · so với khu vực Viện", level: 2 },
  { id: "VIEN", name: "Viện khu vực", sub: "4 Viện · so với cả nước", level: 3 },
  { id: "TW", name: "Trung ương", sub: "Toàn quốc · liên vùng", level: 4 },
];

/** Địa bàn người dùng đang chọn trên màn (chưa lưu). */
export type Draft = { id: TierId; provinceCode: string | null; communeCode: string | null; institute: string | null };

export const emptyDraft = (id: TierId = "TINH"): Draft => ({ id, provinceCode: null, communeCode: null, institute: null });

export function draftFrom(sel: TierSelection | null): Draft {
  if (!sel) return emptyDraft();
  return { id: sel.id, provinceCode: sel.area.provinceCode, communeCode: sel.area.communeCode, institute: sel.area.institute };
}

/** Đã chọn đủ địa bàn cho tuyến chưa. */
export function draftComplete(d: Draft): boolean {
  switch (d.id) {
    case "XA":
      return !!d.provinceCode && !!d.communeCode;
    case "TINH":
      return !!d.provinceCode;
    case "VIEN":
      return !!d.institute;
    case "TW":
      return true;
  }
}

/** Tiêu đề lớn ở dải bên trái màn Chọn tuyến. */
export function placeTitle(d: Draft, names: { province?: string | undefined; commune?: string | undefined; institute?: string | undefined }): string {
  switch (d.id) {
    case "XA":
      return names.commune && names.province ? `${names.commune}, ${names.province}` : names.province ?? "Chọn xã, phường";
    case "TINH":
      return names.province ?? "Chọn tỉnh, thành phố";
    case "VIEN":
      return names.institute ?? "Chọn Viện khu vực";
    case "TW":
      return "Toàn quốc";
  }
}

/** Nhãn ngắn cho dải "Tuyến công tác" ở thanh điều hướng. */
export function tierBadge(sel: TierSelection | null): { title: string; sub: string } {
  if (!sel) return { title: "Chưa chọn", sub: "" };
  return { title: sel.shortLabel, sub: sel.id === "TW" ? "Toàn quốc" : sel.areaLabel };
}

/** Nguồn dữ liệu theo tuyến (thiết kế 7.1): HIV INFO mọi tuyến; HMED mọi tuyến; A6 chỉ tuyến xã; TT05 mọi tuyến, báo cáo năm từ tuyến tỉnh. */
export const SOURCES: { kind: DatasetKind; name: string; use: string; tiers: TierId[] }[] = [
  { kind: "hivinfo", name: "HIV INFO", use: "Giám sát ca bệnh · tình hình dịch và chất lượng dữ liệu", tiers: ["XA", "TINH", "VIEN", "TW"] },
  { kind: "hmed", name: "HMED", use: "Điều trị ARV · dùng cho Ghép nối và Phân tích HMED", tiers: ["XA", "TINH", "VIEN", "TW"] },
  { kind: "a6", name: "Sổ tử vong A6", use: "Tử vong tại trạm y tế · chỉ tuyến xã", tiers: ["XA"] },
  { kind: "tt05", name: "Thông tư 05", use: "Số liệu báo cáo theo Thông tư 05", tiers: ["XA", "TINH", "VIEN", "TW"] },
  { kind: "tt05year", name: "Báo cáo năm Thông tư 05", use: "Số ước tính để tính độ bao phủ giảm hại", tiers: ["TINH", "VIEN", "TW"] },
];

/** Nguồn bản này đã nạp được; các nguồn khác hiện thẻ chỉ đọc. */
export const IMPORTABLE: DatasetKind[] = ["hivinfo", "hmed", "a6", "tt05", "tt05year"];

export function sourcesFor(tier: TierId | null) {
  return SOURCES.filter((s) => tier === null || s.tiers.includes(tier));
}

/**
 * Danh sách nguồn theo địa bàn. C# lưu tệp Thông tư 05 của xã bằng loại riêng "tt05xa". Ở đúng xã đó thì coi là "tt05"; tệp của xã khác,
 * của tuyến khác không hiện là đang dùng.
 */
export function forPlace(data: DataList, id: TierId, area: { provinceCode: string | null; communeCode: string | null }): DataList {
  const own = `${area.provinceCode}/${area.communeCode}`;
  return { ...data, datasets: data.datasets.flatMap((d): Dataset[] => {
    const commune = (d.kind as string) === "tt05xa";
    const mine = commune ? id === "XA" && d.tt05Area === own : id !== "XA" || (d.kind !== "tt05" && d.kind !== "tt05year");
    return mine ? [commune ? { ...d, kind: "tt05" } : d] : d.active || commune ? [] : [d];
  }) };
}

export const sourceName = (kind: DatasetKind) => SOURCES.find((s) => s.kind === kind)?.name ?? kind;

/** Bỏ dấu, chữ thường, để tìm "an hoa" ra "An Hòa". */
export function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "2026-12-01" → "01/12/2026". */
export function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

/**
 * Thẻ "dữ liệu đang dùng" trên thanh tiêu đề: ngày của từng nguồn đang dùng. Một nguồn thì ghi đủ ngày; nhiều nguồn thì
 * ghi ngày/tháng cho gọn. HIV INFO và Sổ A6 theo ngày xuất tệp; HMED theo ngày xuất, không có thì ngày khám mới nhất.
 * Sổ A6 chỉ ở tuyến xã. TT05 lấy quý mới nhất ở các tệp đang dùng.
 */
export function dataChipText(data: DataList, tier: TierId): string {
  const latest = (values: (string | null | undefined)[]) => values.filter((v): v is string => !!v).sort().at(-1) ?? null;
  const active = (kind: DatasetKind) => data.datasets.filter((d) => d.kind === kind && d.active);
  const parts: [string, string | null][] = [];
  if (active("hivinfo").length) parts.push(["HIV INFO", latest(active("hivinfo").map((d) => d.exportDate))]);
  const hmed = active("hmed");
  if (hmed.length > 0) parts.push(["HMED", latest(hmed.map((d) => d.exportDate ?? d.hmed?.maxVisitDate))]);
  const a6 = active("a6");
  if (tier === "XA" && a6.length > 0) parts.push(["Sổ A6", latest(a6.map((d) => d.exportDate ?? d.a6?.maxDeathDate))]);
  const reports = active("tt05");
  const periods = reports.flatMap(d => {
    const m = /^Quý ([1-4])\/(\d{4})$/.exec(d.tt05Period ?? "");
    return m ? [{ value: m[0], order: Number(m[2]) * 4 + Number(m[1]) }] : [];
  });
  const short = parts.length + Number(reports.length > 0) > 1;
  const labels = parts.map(([name, date]) => `${name} ${date ? (short ? formatDate(date).slice(0, 5) : formatDate(date)) : "chưa rõ ngày"}`);
  if (reports.length) labels.push("TT05 " + (periods.sort((a,b) => b.order-a.order)[0]?.value ?? "chưa rõ kỳ"));
  return labels.join(" · ") || "Nguồn dữ liệu";
}

/** Thời điểm (UTC ISO) theo giờ máy: "08:14 hôm nay" hoặc "01/12/2026 08:14". */
export function formatStamp(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  return sameDay ? `${time} hôm nay` : `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${time}`;
}

export const formatNumber = (n: number) => n.toLocaleString("vi-VN");

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  const mb = bytes / (1024 * 1024);
  return `${mb < 10 ? mb.toLocaleString("vi-VN", { maximumFractionDigits: 1 }) : formatNumber(Math.round(mb))} MB`;
}

/** Dòng mô tả bộ dữ liệu đang dùng trên màn Chọn tuyến. */
export function datasetLine(d: Dataset, now: Date = new Date()): string {
  const saved = formatStamp(d.importedAt, now);
  return `Xuất ngày ${formatDate(d.exportDate)} · ${formatNumber(d.rowCount)} dòng · đã lưu trên máy từ ${saved}`;
}

/** Cột "Tỉnh / Cơ sở" của danh sách tệp HMED, như HEAD 1.0: tỉnh, rồi tối đa hai cơ sở kèm số cơ sở còn lại. */
export function hmedOrigin(info: HmedFileInfo | undefined): string {
  if (!info) return "Không rõ";
  const provinces = info.provinces.join(", ");
  const f = info.facilities;
  const facilities = f.length <= 2 ? f.join("; ") : `${f.slice(0, 2).join("; ")} (+${f.length - 2})`;
  return [provinces, facilities].filter(Boolean).join(" · ") || "Không rõ";
}

/** Ngày khám mới nhất giữa các tệp HMED (chuỗi ISO so được theo thứ tự chữ). */
export function hmedLatestVisit(files: Dataset[]): string | null {
  let latest = "";
  for (const f of files) if (f.hmed && f.hmed.maxVisitDate > latest) latest = f.hmed.maxVisitDate;
  return latest || null;
}

/** Xã/phường ghi nhiều nhất trong một tệp Sổ A6. */
export function a6Origin(info: A6FileInfo | undefined): string {
  return info?.communes.length ? info.communes.join(", ") : "Không rõ xã, phường";
}

/** "tử vong 04/01/2026 – 21/11/2026". */
export function a6Range(info: A6FileInfo | undefined): string {
  if (!info?.maxDeathDate) return "không có ngày tử vong";
  return info.minDeathDate && info.minDeathDate !== info.maxDeathDate
    ? `tử vong ${formatDate(info.minDeathDate)} – ${formatDate(info.maxDeathDate)}`
    : `tử vong ${formatDate(info.maxDeathDate)}`;
}

/** Ngày tử vong mới nhất giữa các tệp Sổ A6. */
export function a6LatestDeath(files: Dataset[]): string | null {
  let latest = "";
  for (const f of files) if (f.a6 && f.a6.maxDeathDate > latest) latest = f.a6.maxDeathDate;
  return latest || null;
}

/** Thông báo cho lỗi nạp tệp (mã của BridgeException ở WorkBridge). */
export function importErrorText(code: string, message: string): string {
  switch (code) {
    case "file.invalid":
    case "file.unreadable":
    case "file.tooLarge":
    case "file.missing":
    case "data.unsupported":
      return message;
    case "data.busy":
      return "Đang nạp một tệp khác. Chờ tệp đó xong rồi thử lại.";
    case "locked":
      return "Phiên đã khóa trong lúc nạp. Mở khóa rồi nạp lại.";
    default:
      return message || "Không nạp được tệp.";
  }
}
