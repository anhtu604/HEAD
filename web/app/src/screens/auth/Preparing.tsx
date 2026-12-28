// Lần đầu mở sau khi cập nhật: HEAD chép dữ liệu và tệp chạy của bản cũ trước khi cho mở khóa (QĐ-T93). Thường xong trong chưa
// đến một giây nên chỉ hiện dòng này khi lâu hơn, tránh nháy màn.
import { useEffect, useState } from "react";
import { AuthHeading, AuthLayout } from "./AuthLayout";

export const PREPARING_DELAY_MS = 1000;

export function Preparing() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setShown(true), PREPARING_DELAY_MS);
    return () => clearTimeout(t);
  }, []);
  if (!shown) return null;
  return (
    <AuthLayout>
      <div role="status">
        <AuthHeading title="Đang lưu bản cũ…" sub="HEAD giữ lại dữ liệu của bản trước rồi mới mở. Không tắt máy lúc này." />
      </div>
    </AuthLayout>
  );
}
