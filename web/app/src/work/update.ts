// Cập nhật HEAD (thiết kế 15.1, concept CapNhat): kiểu dữ liệu của update.* và cách hiện trạng thái trong thẻ Cập nhật.
// Cập nhật chỉ khi người dùng bấm; mọi gói đã được C# kiểm tra chữ ký Ed25519 trước khi tới đây.

export type UpdateRelease = {
  version: string;
  published: string;
  notes: string[];
  size: number;
  keyRole: "primary" | "backup";
  keyLabel: string;
  /** Chỉ có ở bản đã tải: lấy từ nguồn mạng hay từ tệp .headupdate. */
  origin?: "network" | "file";
  fileName?: string | null;
};

export type UpdateStatus = {
  current: string;
  /** false: bản dựng phát triển hoặc gói không cập nhật tại chỗ được (problem nói lý do). */
  installable: boolean;
  problem: string | null;
  hasKeys: boolean;
  hasSources: boolean;
  platform: string;
  lastCheck: string | null;
  latest: UpdateRelease | null;
  staged: UpdateRelease | null;
  download: { received: number; total: number } | null;
  minimumRequired: string | null;
  /** Lần cập nhật vừa rồi (đã cài, đã chạy đạt, hoặc đã quay về bản cũ); hiện một lần rồi update.ack. */
  last: { status: "applied" | "confirmed" | "rolledBack"; from: string; to: string; notes: string[] } | null;
  canRollback: boolean;
  /** Việc giữ lại bản cũ (QĐ-T93); null khi không có gì cần báo. */
  archive?: UpdateArchive | null;
};

export type UpdateArchive = {
  /** Thư mục bản lưu vừa tạo. */
  path: string | null;
  /** disk, access, verify, io; null là đã lưu được. */
  error: string | null;
  dataDirectory: string;
  /** Số bản lưu chưa đổi được khóa theo mật khẩu, mã khôi phục mới. */
  keysFailed: number;
};

const ARCHIVE_REASON: Record<string, string> = {
  disk: "ổ đĩa không đủ chỗ trống",
  access: "không có quyền ghi",
  verify: "bản chép không giống bản gốc",
  io: "không chép được tệp",
};

/** Chưa giữ được bản cũ: lý do và thư mục cần chép bằng tay. */
export function archiveErrorText(a: { error: string; dataDirectory: string }): string {
  return `Chưa giữ được bản cũ: ${ARCHIVE_REASON[a.error] ?? ARCHIVE_REASON.io}. HEAD sẽ thử lại ở lần mở sau. Muốn giữ ngay thì đóng HEAD và chép thư mục ${a.dataDirectory} sang nơi khác.`;
}

/** Mật khẩu, mã cũ còn mở được bản lưu; rỗng khi mọi bản đã đổi theo. */
export function archiveKeysText(failed: number): string {
  return failed > 0 ? `Còn ${failed} bản lưu cũ chưa đổi khóa theo nên mật khẩu, mã cũ vẫn mở được. HEAD sẽ thử lại ở lần mở khóa sau.` : "";
}

export type UpdateView = "idle" | "available" | "downloading" | "ready";

/** Ô nào của thẻ Cập nhật (concept, ô 1–4; ô 5 là lỗi mạng hiện kèm ô 1, ô 6 là cảnh báo kèm ô 2). */
export function updateView(s: UpdateStatus, downloading: boolean): UpdateView {
  if (s.staged) return "ready";
  if (downloading || s.download) return "downloading";
  if (s.latest) return "available";
  return "idle";
}

/** Lý do không cập nhật được trên máy này, hoặc null. */
export function updateBlocker(s: UpdateStatus): string | null {
  if (!s.installable) return s.problem ?? "Bản HEAD này không cập nhật tại chỗ được.";
  if (!s.hasKeys) return "Bản HEAD này chưa có khóa phát hành nên chưa nhận bản cập nhật.";
  return null;
}

const MB = new Intl.NumberFormat("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** 36 385 587 byte → "34,7 MB" (MB = 1 048 576 byte, như cỡ tệp hệ điều hành hiện). */
export function formatMegabytes(bytes: number): string {
  return `${MB.format(Math.max(0, bytes) / 1_048_576)} MB`;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "2026-12-15T02:02:00Z" → "09:02, 15/12/2026" theo giờ máy. */
export function formatCheckTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${pad(d.getHours())}:${pad(d.getMinutes())}, ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** Ngày phát hành theo ngày ghi trong tệp mô tả (không đổi múi giờ): "2026-12-20T..." → "20/12/2026". */
export function formatReleaseDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

/** Dòng phụ của bản mới: "Phát hành 20/12/2026 · 34,7 MB · đang dùng 2.0.0". */
export function releaseLine(r: UpdateRelease, current: string): string {
  return `Phát hành ${formatReleaseDate(r.published)} · ${formatMegabytes(r.size)} · đang dùng ${current}`;
}

/** Tiến độ tải: "13,2 / 34,7 MB". */
export function downloadLine(received: number, total: number): string {
  return `${MB.format(received / 1_048_576)} / ${formatMegabytes(total)}`;
}

/** Cảnh báo bản quá cũ (concept ô 6, chọn A: chỉ cảnh báo trong thẻ Cập nhật). */
export function outdatedText(s: UpdateStatus): string | null {
  return s.minimumRequired
    ? `Bản ${s.current} cũ hơn bản tối thiểu đơn vị phát hành yêu cầu (${s.minimumRequired}). Số liệu có thể khác báo cáo của bản mới; nên cập nhật trước khi lập báo cáo.`
    : null;
}

/** Lỗi update.* → câu hiện cho người dùng. C# đã viết sẵn câu cho các lỗi của gói (chữ ký, nền tảng, phiên bản). */
export function updateErrorText(code: string, message: string): string {
  switch (code) {
    case "update.network":
      return "Không kết nối được nguồn cập nhật. Kiểm tra mạng, hoặc cập nhật từ tệp do đơn vị phát hành gửi.";
    case "update.unpublished":
      return "Nguồn cập nhật chưa có bản phát hành nào. Thử lại sau, hoặc cập nhật từ tệp do đơn vị phát hành gửi.";
    case "update.cancelled":
      return "Đã hủy tải.";
    case "timeout":
      return "Ứng dụng không phản hồi. Thử lại.";
    case "locked":
      return "Phiên đang khóa. Mở khóa rồi thử lại.";
    default:
      return message || "Không cập nhật được. Thử lại.";
  }
}
