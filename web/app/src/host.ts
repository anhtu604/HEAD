// Nối giao diện với C#. Trong HEAD dùng window.external của Photino; khi chạy `npm run dev` trong trình duyệt thường thì
// dùng máy chủ giả trong bộ nhớ (src/dev/mockHost.ts) để xem và thử giao diện. Bản dựng không chứa máy chủ giả.
import { createBridge, photinoTransport, type Bridge } from "./bridge";

export type HostInfo = {
  appVersion: string;
  copyright?: string;
  authors?: string;
  runtime: string;
  os: string;
  webview: string;
  tempPath: string;
  escapeProbe: string | null;
  selfCheck?: boolean;
  /** custom: giao diện vẽ thanh tiêu đề và nút cửa sổ (Windows); native: thanh tiêu đề của hệ điều hành. */
  frame?: "custom" | "native";
  /** D12: máy chép được ảnh vào bộ nhớ tạm (app.copyImage). Không có hoặc false thì ẩn nút "Chép ảnh". */
  clipboardImage?: boolean;
};

export async function connectHost(): Promise<Bridge | null> {
  const transport = photinoTransport();
  if (transport) return createBridge(transport, 30_000);
  if (import.meta.env.DEV) {
    const { mockTransport } = await import("./dev/mockHost");
    return createBridge(mockTransport(), 30_000);
  }
  return null;
}
