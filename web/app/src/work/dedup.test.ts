import { describe, expect, it } from "vitest";
import {
  applyParams,
  groupAllSelected,
  groupRange,
  importNote,
  pendingCount,
  pendingNote,
  pendingSrcs,
  stepCriteria,
  toggleGroup,
  togglePending,
  type DedupGroup,
  type DedupGroups,
  type DedupPending,
} from "./dedup";

const group: DedupGroup = {
  id: "CCCD|6",
  index: 1,
  step: "CCCD",
  key: "H. T. T. | Nữ | 1995 | ********0005",
  master: 6,
  removed: [7, 9],
  members: [],
};

describe("lựa chọn gỡ trùng", () => {
  it("chọn, bỏ chọn từng dòng và cả nhóm", () => {
    let p: DedupPending = new Map();
    p = togglePending(p, group.id, 9);
    expect(groupAllSelected(p, group)).toBe(false);
    p = toggleGroup(p, group);
    expect(groupAllSelected(p, group)).toBe(true);
    expect(pendingCount(p)).toEqual({ records: 2, groups: 1 });
    expect(applyParams(p)).toEqual({ groups: [{ id: "CCCD|6", srcs: [7, 9] }] });
    p = toggleGroup(p, group);
    expect(p.size).toBe(0);
    p = togglePending(togglePending(p, group.id, 7), group.id, 7);
    expect(p.size).toBe(0);
  });

  it("gom dòng chọn gỡ cho tệp xuất", () => {
    const p = togglePending(togglePending(new Map(), "CMND|20", 31), group.id, 7);
    expect(pendingSrcs(p)).toEqual([7, 31]);
  });

  it("ghi chú theo trạng thái như HEAD 1.0", () => {
    expect(pendingNote(new Map(), 0, 0)).toContain("Áp dụng gỡ trùng");
    expect(pendingNote(new Map(), 3, 4)).toBe(
      "Đã gỡ 3 bản ghi khỏi gộp trùng theo quyết định người dùng. Chưa có lựa chọn gỡ mới chờ áp dụng.",
    );
    expect(pendingNote(new Map(), 0, 4)).toBe("Đang áp dụng 4 cặp loại trừ gộp trùng.");
    expect(pendingNote(togglePending(new Map(), group.id, 7), 3, 4)).toBe("Đã chọn gỡ 1 bản ghi (1 nhóm). Áp dụng thì phân tích chạy lại.");
    expect(importNote({ matched: 1050, unmatched: 2, total: 1052 })).toBe(
      "Đã nạp quyết định gỡ trùng: khớp 1.050 quyết định, không khớp 2 quyết định (tổng 1.052).",
    );
  });

  it("nhãn bước và khoảng nhóm", () => {
    expect(stepCriteria("XNKĐ")).toBe("Họ tên + Giới tính + Năm sinh + Ngày XNKĐ");
    const g = { filtered: 1050, page: 2, steps: { ALL: 1050 } } as DedupGroups;
    expect(groupRange(g)).toBe("Nhóm 21–40 / 1.050");
    expect(groupRange({ ...g, filtered: 0 })).toBe("0 / 1.050 nhóm");
  });
});
