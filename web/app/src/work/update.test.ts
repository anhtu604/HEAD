import { describe, expect, it } from "vitest";
import {
  downloadLine,
  formatCheckTime,
  formatMegabytes,
  formatReleaseDate,
  outdatedText,
  releaseLine,
  updateBlocker,
  updateErrorText,
  updateView,
  type UpdateRelease,
  type UpdateStatus,
} from "./update";

const release: UpdateRelease = {
  version: "2.0.1",
  published: "2026-12-20T03:00:00Z",
  notes: ["Thêm màn Thông tư 05"],
  size: 36_385_587,
  keyRole: "primary",
  keyLabel: "khóa phát hành chính",
};

const idle: UpdateStatus = {
  current: "2.0.0",
  installable: true,
  problem: null,
  hasKeys: true,
  hasSources: true,
  platform: "Windows",
  lastCheck: null,
  latest: null,
  staged: null,
  download: null,
  minimumRequired: null,
  last: null,
  canRollback: false,
};

describe("update", () => {
  it("picks the card state like the concept", () => {
    expect(updateView(idle, false)).toBe("idle");
    expect(updateView({ ...idle, latest: release }, false)).toBe("available");
    expect(updateView({ ...idle, latest: release }, true)).toBe("downloading");
    expect(updateView({ ...idle, latest: release, download: { received: 1, total: 2 } }, false)).toBe("downloading");
    expect(updateView({ ...idle, latest: release, staged: { ...release, origin: "network" } }, true)).toBe("ready");
  });

  it("formats sizes, dates and progress in Vietnamese", () => {
    expect(formatMegabytes(36_385_587)).toBe("34,7 MB");
    expect(formatMegabytes(0)).toBe("0,0 MB");
    expect(downloadLine(13_841_203, 36_385_587)).toBe("13,2 / 34,7 MB");
    expect(formatReleaseDate("2026-12-20T23:30:00Z")).toBe("20/12/2026");
    expect(releaseLine(release, "2.0.0")).toBe("Phát hành 20/12/2026 · 34,7 MB · đang dùng 2.0.0");
    const local = new Date(2026, 11, 15, 9, 2);
    expect(formatCheckTime(local.toISOString())).toBe("09:02, 15/12/2026");
    expect(formatCheckTime("không phải ngày")).toBe("không phải ngày");
  });

  it("explains why this copy cannot update", () => {
    expect(updateBlocker(idle)).toBeNull();
    expect(updateBlocker({ ...idle, installable: false, problem: "Bản dựng phát triển." })).toBe("Bản dựng phát triển.");
    expect(updateBlocker({ ...idle, hasKeys: false })).toContain("chưa có khóa phát hành");
  });

  it("warns only when the publisher requires a newer version", () => {
    expect(outdatedText(idle)).toBeNull();
    expect(outdatedText({ ...idle, minimumRequired: "2.1.0" })).toBe(
      "Bản 2.0.0 cũ hơn bản tối thiểu đơn vị phát hành yêu cầu (2.1.0). Số liệu có thể khác báo cáo của bản mới; nên cập nhật trước khi lập báo cáo.",
    );
  });

  it("keeps the C# wording for package errors", () => {
    expect(updateErrorText("update.network", "x")).toContain("Không kết nối được nguồn cập nhật");
    expect(updateErrorText("update.unpublished", "x")).toContain("chưa có bản phát hành");
    expect(updateErrorText("update.signature", "Chữ ký không hợp lệ.")).toBe("Chữ ký không hợp lệ.");
    expect(updateErrorText("other", "")).toBe("Không cập nhật được. Thử lại.");
  });
});
