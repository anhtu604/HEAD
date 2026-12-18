// Tên sản phẩm và thông tin bản quyền dùng chung cho màn chọn tuyến, Cài đặt và thanh điều hướng.
export const PRODUCT_NAME = "HEAD";
/** Tên đầy đủ, viết dưới hoặc cạnh chữ HEAD. */
export const FULL_NAME = "HIV Epidemic Analytics Dashboard";
export const STRAPLINE = "Giám sát dịch HIV";
export const APP_VERSION_FALLBACK = "2.0.3";
export const COPYRIGHT_NOTICE =
  "© 2026 · Bản quyền thuộc Cục Phòng bệnh, với sự tham gia đóng góp của Viện Pasteur Thành phố Hồ Chí Minh, Viện Vệ sinh dịch tễ Trung ương, U.S. CDC tại Việt Nam.";
export const DEVELOPER_CREDIT = "Người phát triển: Vương Đình Anh Tú";

/** Bỏ hậu tố mã commit (+sha) khỏi chuỗi phiên bản .NET khi hiển thị trên giao diện. */
export function displayVersion(appVersion?: string | null): string {
  const clean = (appVersion ?? "").split("+")[0]?.trim();
  return clean || APP_VERSION_FALLBACK;
}

