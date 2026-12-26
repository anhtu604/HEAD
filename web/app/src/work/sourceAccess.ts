import type { ScreenId } from "../shell/AppShell";
import { sourcesFor, type DataList, type DatasetKind, type TierId } from "./work";

type Target = ScreenId | "compare" | "tt05year";
export const names = { hivinfo: "HIV INFO", hmed: "HMED", tt05: "TT05", tt05year: "Báo cáo năm TT05", a6: "Sổ A6" };
export const descriptions = {
  epi: "Xem số ca mới, tử vong và diễn biến dịch theo thời gian, địa bàn.",
  quality: "Kiểm tra dữ liệu thiếu, ngày bất thường và hồ sơ có thể trùng.",
  issues: "Tìm các vấn đề cần xử lý trong hồ sơ HIV INFO.",
  link: "Đối chiếu hồ sơ để tìm người chưa ghép được và các chênh lệch điều trị.",
  a6: "Đối chiếu tử vong giữa Sổ A6 và danh sách HIV INFO của xã.",
  hmed: "Xem điều trị ARV, tái khám và tải lượng vi rút theo cơ sở.",
  tt05: "Xem số liệu, biểu đồ, so sánh địa bàn và kiểm tra báo cáo theo quý.",
  tt05year: "Lấy số ước tính theo nhóm nguy cơ cao để tính độ bao phủ giảm hại.",
  compare: "So số liệu Thông tư 05 với số đếm từ nguồn đã nạp.",
};

/** Màn Thông tư 05 của xã không có so sánh địa bàn. */
export const describe = (screen: keyof typeof descriptions, tier: TierId) =>
  screen === "tt05" && tier === "XA" ? "Xem số xã báo cáo theo quý, so với trạm y tế, bệnh viện và kiểm tra số liệu." : descriptions[screen];

// Mỗi dòng là một điều kiện. Các nguồn trong cùng dòng thay thế được nhau.
export function requirements(screen: Target, tier: TierId): DatasetKind[][] {
  switch (screen) {
    case "epi": case "quality": case "issues": return [["hivinfo"]];
    case "hmed": return [["hmed"]];
    case "tt05": return [["tt05"]];
    case "tt05year": return [["tt05year"]];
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
  // Báo cáo năm chỉ bổ sung cho Thông tư 05, không có màn riêng.
  have.delete("tt05year");
  // ID tăng theo lần nạp trong hồ sơ, kể cả hai tệp có cùng giờ lưu.
  const last = data.datasets.filter(d => d.active && have.has(d.kind)).sort((a,b) => b.id - a.id)[0];
  return last?.kind === "tt05" || last?.kind === "hmed" ? last.kind : "sources";
}
