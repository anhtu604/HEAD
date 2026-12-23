import type { ScreenId } from "../shell/AppShell";
import { sourcesFor, type DataList, type DatasetKind, type TierId } from "./work";

type Target = ScreenId | "compare";
export const names = { hivinfo: "HIV INFO", hmed: "HMED", tt05: "TT05", a6: "Sổ A6" };
export const descriptions = {
  epi: "Xem số ca mới, tử vong và diễn biến dịch theo thời gian, địa bàn.",
  quality: "Kiểm tra dữ liệu thiếu, ngày bất thường và hồ sơ có thể trùng.",
  issues: "Tìm các vấn đề cần xử lý trong hồ sơ HIV INFO.",
  link: "Đối chiếu hồ sơ để tìm người chưa ghép được và các chênh lệch điều trị.",
  a6: "Đối chiếu tử vong giữa Sổ A6 và danh sách HIV INFO của xã.",
  hmed: "Xem điều trị ARV, tái khám và tải lượng vi rút theo cơ sở.",
  tt05: "Kiểm tra báo cáo theo quý và xem hướng dẫn xử lý từng cảnh báo.",
  compare: "So số liệu Thông tư 05 với số đếm từ nguồn đã nạp.",
};

// Mỗi dòng là một điều kiện. Các nguồn trong cùng dòng thay thế được nhau.
export function requirements(screen: Target, tier: TierId): DatasetKind[][] {
  switch (screen) {
    case "epi": case "quality": case "issues": return [["hivinfo"]];
    case "hmed": return [["hmed"]];
    case "tt05": return [["tt05"]];
    case "compare": return [["tt05"], tier === "TW" ? ["hivinfo"] : ["hmed", "hivinfo"]];
    case "link": return [["hivinfo"], tier === "XA" ? ["hmed", "a6"] : ["hmed"]];
    case "a6": return [["hivinfo"], ["a6"]];
    default: return [];
  }
}

export function available(data: DataList, tier: TierId) {
  return new Set(sourcesFor(tier).map(s => s.kind).filter(k => data.datasets.some(d => d.active && d.kind === k)));
}

export function missingLabel(screen: Target, tier: TierId, have: Set<DatasetKind>) {
  const absent = requirements(screen, tier).filter(group => !group.some(k => have.has(k)));
  if (!absent.length) return "";
  return "Cần " + absent.map(group => {
    const label = group.map(k => names[k]).join(" hoặc ");
    return group.length > 1 && absent.length > 1 ? "(" + label + ")" : label;
  }).join(" + ");
}

export function openingScreen(data: DataList, tier: TierId): ScreenId {
  const have = available(data, tier);
  if (have.has("hivinfo")) return "epi";
  // ID tăng theo lần nạp trong hồ sơ, kể cả hai tệp có cùng giờ lưu.
  const last = data.datasets.filter(d => d.active && have.has(d.kind)).sort((a,b) => b.id - a.id)[0];
  return last?.kind === "tt05" || last?.kind === "hmed" ? last.kind : "sources";
}
